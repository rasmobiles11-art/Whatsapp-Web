import { NextResponse } from "next/server";

export interface WhatsAppTemplateItem {
  name: string;
  language: string;
  status: string;
  category: string;
  body?: string;
}

const FALLBACK_TEMPLATES: WhatsAppTemplateItem[] = [
  {
    name: "hello_world",
    language: "en_US",
    status: "APPROVED",
    category: "UTILITY",
    body: "Welcome and congratulations!! This message demonstrates your ability to send a WhatsApp message notification from the Cloud API, hosted by Meta.",
  },
];

export async function GET() {
  const wabaId =
    process.env.WHATSAPP_WABA_ID || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;

  if (!wabaId || !token) {
    return NextResponse.json({
      templates: FALLBACK_TEMPLATES,
      source: "fallback",
      note: "Set WHATSAPP_WABA_ID in .env to auto-load your Meta templates.",
    });
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v22.0/${wabaId}/message_templates?fields=name,status,language,category,components&limit=100`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      }
    );

    const data = await res.json();

    if (!res.ok || data.error) {
      return NextResponse.json({
        templates: FALLBACK_TEMPLATES,
        source: "fallback",
        note: data?.error?.message || "Failed to fetch templates from Meta.",
      });
    }

    const templates: WhatsAppTemplateItem[] = (data.data || []).map(
      (t: {
        name: string;
        language: string;
        status: string;
        category: string;
        components?: Array<{ type: string; text?: string }>;
      }) => {
        const bodyComp = t.components?.find((c) => c.type === "BODY");
        return {
          name: t.name,
          language: t.language,
          status: t.status,
          category: t.category,
          body: bodyComp?.text,
        };
      }
    );

    return NextResponse.json({
      templates: templates.length > 0 ? templates : FALLBACK_TEMPLATES,
      source: templates.length > 0 ? "meta" : "fallback",
    });
  } catch {
    return NextResponse.json({
      templates: FALLBACK_TEMPLATES,
      source: "fallback",
      note: "Error connecting to Meta Graph API.",
    });
  }
}
