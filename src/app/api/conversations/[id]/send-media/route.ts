import { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";
import { uploadWhatsAppMedia, sendWhatsAppMedia } from "@/lib/whatsapp";

const BUCKET = "whatsapp-media";

async function ensureMediaBucket() {
  const { data: buckets } = await supabase.storage.listBuckets();
  if (!buckets?.some((b) => b.name === BUCKET)) {
    await supabase.storage.createBucket(BUCKET, { public: true });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const caption = (formData.get("caption") as string | null) || "";

    if (!file) {
      return Response.json({ error: "File is required" }, { status: 400 });
    }

    const { data: conversation, error: convoError } = await supabase
      .from("conversations")
      .select("phone")
      .eq("id", id)
      .single();

    if (convoError || !conversation) {
      return Response.json({ error: "Conversation not found" }, { status: 404 });
    }

    let mimeType = file.type || "application/octet-stream";
    let uploadFilename = file.name || "file";
    let uploadBlob: Blob = file;
    if (mimeType.includes("webm") && mimeType.startsWith("audio/")) {
      mimeType = "audio/ogg";
      uploadFilename = uploadFilename.replace(/\.webm$/i, ".ogg");
      const buf = await file.arrayBuffer();
      uploadBlob = new Blob([buf], { type: "audio/ogg" });
    }

    let mediaType: "image" | "document" | "audio" | "video" = "document";
    if (mimeType.startsWith("image/")) mediaType = "image";
    else if (mimeType.startsWith("audio/")) mediaType = "audio";
    else if (mimeType.startsWith("video/")) mediaType = "video";

    // 1. Upload to Meta WhatsApp Cloud API
    const uploadRes = await uploadWhatsAppMedia(uploadBlob, uploadFilename, mimeType);
    if (!uploadRes.id) {
      return Response.json(
        { error: uploadRes.error?.message || "Failed to upload media to WhatsApp" },
        { status: 500 }
      );
    }

    // 2. Send via WhatsApp Cloud API
    const sendRes = await sendWhatsAppMedia(
      conversation.phone,
      uploadRes.id,
      mediaType,
      caption.trim() || undefined,
      file.name
    );

    if (sendRes?.error) {
      return Response.json(
        { error: sendRes.error.message || "Failed to send media message" },
        { status: 500 }
      );
    }

    // 3. Persist file in Supabase Storage so it renders in chat
    let mediaUrl: string | null = null;
    try {
      await ensureMediaBucket();
      const safeName = (file.name || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${id}/${Date.now()}-${safeName}`;
      const arrayBuffer = await file.arrayBuffer();
      const { error: storageErr } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, arrayBuffer, { contentType: mimeType, upsert: false });

      if (!storageErr) {
        const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
        mediaUrl = pub?.publicUrl || null;
      }
    } catch {
      // Non-fatal: fallback to text label if storage upload fails
    }

    const content = mediaUrl
      ? `__MEDIA__:${JSON.stringify({
          type: mediaType,
          url: mediaUrl,
          name: file.name || "file",
          caption: caption.trim() || undefined,
        })}`
      : `[${mediaType.toUpperCase()}: ${file.name || "file"}]`;

    const { data: msg, error: msgError } = await supabase
      .from("messages")
      .insert({
        conversation_id: id,
        role: "assistant",
        content,
        whatsapp_msg_id: sendRes?.messages?.[0]?.id || null,
      })
      .select()
      .single();

    if (msgError) {
      return Response.json({ error: msgError.message }, { status: 500 });
    }

    await supabase
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", id);

    return Response.json(msg);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to send media";
    return Response.json({ error: msg }, { status: 500 });
  }
}
