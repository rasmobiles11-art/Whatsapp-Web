export interface TemplateComponent {
  type: "header" | "body" | "button";
  sub_type?: "quick_reply" | "url";
  index?: string;
  parameters: Array<{
    type: "text" | "currency" | "date_time" | "image" | "document" | "video";
    text?: string;
    [key: string]: unknown;
  }>;
}

export async function sendWhatsAppMessage(to: string, body: string) {
  const res = await fetch(
    `https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body },
      }),
    }
  );
  return res.json();
}

export async function sendWhatsAppTemplate(
  to: string,
  templateName: string,
  languageCode: string = "en_US",
  components?: TemplateComponent[]
) {
  const payload: Record<string, unknown> = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: templateName,
      language: {
        code: languageCode,
      },
    },
  };

  if (components && components.length > 0) {
    (payload.template as Record<string, unknown>).components = components;
  }

  const res = await fetch(
    `https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  );
  return res.json();
}

export async function uploadWhatsAppMedia(
  file: Blob,
  filename: string,
  mimeType: string
): Promise<{ id?: string; error?: { message?: string } }> {
  const formData = new FormData();
  formData.append("messaging_product", "whatsapp");
  formData.append("type", mimeType);
  formData.append("file", file, filename);

  const res = await fetch(
    `https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/media`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      },
      body: formData,
    }
  );
  return res.json();
}

export async function sendWhatsAppMedia(
  to: string,
  mediaId: string,
  mediaType: "image" | "document" | "audio" | "video",
  caption?: string,
  filename?: string
) {
  const mediaPayload: Record<string, unknown> = { id: mediaId };
  if (caption && (mediaType === "image" || mediaType === "video" || mediaType === "document")) {
    mediaPayload.caption = caption;
  }
  if (filename && mediaType === "document") {
    mediaPayload.filename = filename;
  }

  const res = await fetch(
    `https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: mediaType,
        [mediaType]: mediaPayload,
      }),
    }
  );
  return res.json();
}

/**
 * Fetch the rendered text (HEADER + BODY + FOOTER) of a Meta WhatsApp template
 * so outbound template messages store the real message text instead of a placeholder.
 */
export async function getWhatsAppTemplateText(
  templateName: string,
  languageCode?: string
): Promise<string | null> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token || !templateName) return null;

  let wabaId =
    process.env.WHATSAPP_WABA_ID || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;

  // Fallback: resolve WABA ID from phone number ID if env var is not configured
  if (!wabaId && process.env.WHATSAPP_PHONE_NUMBER_ID) {
    try {
      const phoneRes = await fetch(
        `https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}?fields=whatsapp_business_account`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        }
      );
      if (phoneRes.ok) {
        const phoneData = await phoneRes.json();
        wabaId = phoneData?.whatsapp_business_account?.id;
      }
    } catch {
      return null;
    }
  }

  if (!wabaId) return null;

  try {
    const res = await fetch(
      `https://graph.facebook.com/v22.0/${wabaId}/message_templates?name=${encodeURIComponent(templateName)}&fields=name,language,status,components&limit=20`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );
    if (!res.ok) return null;

    const data = await res.json();
    const list: Array<{
      name: string;
      language: string;
      components?: Array<{ type: string; format?: string; text?: string }>;
    }> = data?.data || [];

    const exact =
      list.find(
        (t) =>
          t.name === templateName &&
          (!languageCode || t.language === languageCode)
      ) || list.find((t) => t.name === templateName);

    if (!exact?.components?.length) return null;

    const header = exact.components.find(
      (c) => c.type === "HEADER" && c.format === "TEXT" && c.text
    )?.text;
    const body = exact.components.find((c) => c.type === "BODY" && c.text)?.text;
    const footer = exact.components.find(
      (c) => c.type === "FOOTER" && c.text
    )?.text;

    const parts = [header, body, footer].filter(
      (part): part is string => Boolean(part && part.trim())
    );
    return parts.length > 0 ? parts.join("\n\n") : null;
  } catch {
    return null;
  }
}
