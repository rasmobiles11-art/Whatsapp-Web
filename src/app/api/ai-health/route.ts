import { getAIResponse } from "@/lib/ai";

export async function GET() {
  const hasGroq = Boolean(process.env.GROQ_API_KEY);
  const hasXai = Boolean(process.env.XAI_API_KEY || process.env.GROK_API_KEY);
  const openrouterKey = process.env.OPENROUTER_API_KEY || "";
  const detectedPrefix = openrouterKey.startsWith("gsk_")
    ? "groq(gsk_)"
    : openrouterKey.startsWith("xai-")
    ? "xai(xai-)"
    : openrouterKey
    ? "openrouter"
    : "none";

  try {
    const reply = await getAIResponse([
      { role: "user", content: "Reply with just: OK" },
    ]);
    return Response.json({
      ok: true,
      hasGroq,
      hasXai,
      openrouterKeyType: detectedPrefix,
      envAiModel: process.env.AI_MODEL || null,
      sampleReply: reply.slice(0, 60),
    });
  } catch (err: unknown) {
    return Response.json(
      {
        ok: false,
        hasGroq,
        hasXai,
        openrouterKeyType: detectedPrefix,
        envAiModel: process.env.AI_MODEL || null,
        error: err instanceof Error ? err.message : "AI test failed",
      },
      { status: 500 }
    );
  }
}
