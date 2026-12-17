import { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";
import { uploadWhatsAppMedia, sendWhatsAppMedia } from "@/lib/whatsapp";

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

    const mimeType = file.type || "application/octet-stream";
    let mediaType: "image" | "document" | "audio" | "video" = "document";
    if (mimeType.startsWith("image/")) mediaType = "image";
    else if (mimeType.startsWith("audio/")) mediaType = "audio";
    else if (mimeType.startsWith("video/")) mediaType = "video";

    const uploadRes = await uploadWhatsAppMedia(file, file.name || "file", mimeType);
    if (!uploadRes.id) {
      return Response.json(
        { error: uploadRes.error?.message || "Failed to upload media to WhatsApp" },
        { status: 500 }
      );
    }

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

    const labelMap = {
      image: `[Image: ${file.name || "photo"}]`,
      audio: `[Voice message]`,
      video: `[Video: ${file.name || "video"}]`,
      document: `[Document: ${file.name || "file"}]`,
    };
    const content = caption.trim()
      ? `${labelMap[mediaType]} ${caption.trim()}`
      : labelMap[mediaType];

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
