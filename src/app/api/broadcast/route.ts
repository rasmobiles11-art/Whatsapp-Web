import { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  getWhatsAppTemplateText,
  sendWhatsAppMessage,
  sendWhatsAppTemplate,
} from "@/lib/whatsapp";

interface RecipientInput {
  phone: string;
  name?: string;
}

interface BroadcastRequestBody {
  recipients: RecipientInput[];
  type: "template" | "text";
  templateName?: string;
  templateBody?: string;
  languageCode?: string;
  textBody?: string;
  mode?: "agent" | "human";
}

function cleanPhoneNumber(raw: string): string {
  // Remove spaces, hyphens, parentheses, plus signs
  const digits = raw.replace(/[^0-9]/g, "");
  // If 10-digit number without country code, default to India (+91)
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export async function POST(request: NextRequest) {
  try {
    const body: BroadcastRequestBody = await request.json();
    const {
      recipients,
      type = "template",
      templateName = "hello_world",
      templateBody,
      languageCode = "en_US",
      textBody,
      mode = "agent",
    } = body;

    if (!Array.isArray(recipients) || recipients.length === 0) {
      return Response.json(
        { error: "No recipients provided" },
        { status: 400 }
      );
    }

    if (type === "text" && !textBody?.trim()) {
      return Response.json(
        { error: "textBody is required for text message type" },
        { status: 400 }
      );
    }

    if (type === "template" && !templateName?.trim()) {
      return Response.json(
        { error: "templateName is required for template message type" },
        { status: 400 }
      );
    }

    const resolvedTemplateBody =
      type === "template"
        ? templateBody?.trim() ||
          (await getWhatsAppTemplateText(
            templateName.trim(),
            languageCode.trim()
          )) ||
          ""
        : "";

    const results: Array<{
      phone: string;
      name?: string;
      status: "sent" | "failed";
      error?: string;
      messageId?: string;
    }> = [];

    for (const recipient of recipients) {
      const cleanedPhone = cleanPhoneNumber(recipient.phone || "");

      if (!cleanedPhone || cleanedPhone.length < 8) {
        results.push({
          phone: recipient.phone,
          name: recipient.name,
          status: "failed",
          error: "Invalid phone number format",
        });
        continue;
      }

      try {
        // Send via WhatsApp Cloud API
        let sendRes: any;
        if (type === "template") {
          sendRes = await sendWhatsAppTemplate(
            cleanedPhone,
            templateName.trim(),
            languageCode.trim() || "en_US"
          );
        } else {
          sendRes = await sendWhatsAppMessage(cleanedPhone, textBody!.trim());
        }

        if (sendRes?.error) {
          const errMsg =
            sendRes.error.message ||
            sendRes.error.error_data?.details ||
            "WhatsApp API error";
          results.push({
            phone: cleanedPhone,
            name: recipient.name,
            status: "failed",
            error: errMsg,
          });
          continue;
        }

        const whatsappMsgId = sendRes?.messages?.[0]?.id || null;

        // Upsert conversation in Supabase
        let { data: conversation } = await supabase
          .from("conversations")
          .select("*")
          .eq("phone", cleanedPhone)
          .single();

        if (!conversation) {
          const { data: newConvo } = await supabase
            .from("conversations")
            .insert({
              phone: cleanedPhone,
              name: recipient.name || null,
              mode: mode || "agent",
            })
            .select()
            .single();
          conversation = newConvo;
        } else {
          // If conversation already exists, update name if previously empty
          if (!conversation.name && recipient.name) {
            await supabase
              .from("conversations")
              .update({ name: recipient.name })
              .eq("id", conversation.id);
          }
        }

        if (conversation) {
          // Record outbound message in DB
          const messageContent =
            type === "template"
              ? resolvedTemplateBody || `[Template: ${templateName.trim()}]`
              : textBody!.trim();

          await supabase.from("messages").insert({
            conversation_id: conversation.id,
            role: "assistant",
            content: messageContent,
            whatsapp_msg_id: whatsappMsgId,
          });

          // Update conversation timestamp
          await supabase
            .from("conversations")
            .update({ updated_at: new Date().toISOString() })
            .eq("id", conversation.id);
        }

        results.push({
          phone: cleanedPhone,
          name: recipient.name,
          status: "sent",
          messageId: whatsappMsgId || undefined,
        });
      } catch (err: any) {
        results.push({
          phone: cleanedPhone,
          name: recipient.name,
          status: "failed",
          error: err?.message || "Internal sending error",
        });
      }

      // Small throttling delay to avoid hitting burst rate limits
      await new Promise((resolve) => setTimeout(resolve, 80));
    }

    const sentCount = results.filter((r) => r.status === "sent").length;
    const failedCount = results.filter((r) => r.status === "failed").length;

    return Response.json({
      total: recipients.length,
      sent: sentCount,
      failed: failedCount,
      results,
    });
  } catch (error: any) {
    console.error("Broadcast error:", error);
    return Response.json(
      { error: error?.message || "Failed to process broadcast" },
      { status: 500 }
    );
  }
}
