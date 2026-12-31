import OpenAI from "openai";
import { PHONE_KING_SYSTEM_PROMPT } from "@/lib/system-prompt";

function getAIClientConfig(): {
  baseURL: string;
  apiKey: string | undefined;
  defaultModel: string;
  provider: "groq" | "xai" | "openrouter";
} {
  const explicitGroq = process.env.GROQ_API_KEY;
  if (explicitGroq) {
    return {
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: explicitGroq,
      defaultModel: "llama-3.1-8b-instant",
      provider: "groq",
    };
  }

  const explicitXai = process.env.XAI_API_KEY || process.env.GROK_API_KEY;
  if (explicitXai) {
    return {
      baseURL: "https://api.x.ai/v1",
      apiKey: explicitXai,
      defaultModel: "grok-3-mini",
      provider: "xai",
    };
  }

  const fallbackKey =
    process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY;

  // Auto-detect provider if a Groq (gsk_) or xAI Grok (xai-) key was placed in OPENROUTER_API_KEY
  if (fallbackKey?.startsWith("gsk_")) {
    return {
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: fallbackKey,
      defaultModel: "llama-3.1-8b-instant",
      provider: "groq",
    };
  }

  if (fallbackKey?.startsWith("xai-")) {
    return {
      baseURL: "https://api.x.ai/v1",
      apiKey: fallbackKey,
      defaultModel: "grok-3-mini",
      provider: "xai",
    };
  }

  return {
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: fallbackKey,
    defaultModel: "anthropic/claude-sonnet-4-20250514",
    provider: "openrouter",
  };
}

async function resolveFallbackGroqModel(client: OpenAI): Promise<string | null> {
  try {
    const list = await client.models.list();
    const ids = list.data.map((m) => m.id).filter(Boolean);
    const preferred = [
      "llama-3.1-8b-instant",
      "llama-3.3-70b-versatile",
      "openai/gpt-oss-20b",
      "qwen/qwen3-32b",
      "gemma2-9b-it",
      "mixtral-8x7b-32768",
    ];
    for (const candidate of preferred) {
      if (ids.includes(candidate)) return candidate;
    }
    const chatModel = ids.find(
      (id) => !id.includes("whisper") && !id.includes("guard") && !id.includes("tts")
    );
    return chatModel || ids[0] || null;
  } catch {
    return null;
  }
}

export async function getAIResponse(
  messages: { role: "user" | "assistant"; content: string }[]
) {
  const { baseURL, apiKey, defaultModel, provider } = getAIClientConfig();

  if (!apiKey) {
    throw new Error(
      "Missing AI API key. Set GROQ_API_KEY, XAI_API_KEY, or OPENROUTER_API_KEY."
    );
  }

  // Avoid passing OpenRouter-prefixed models (e.g. anthropic/...) to Groq or xAI directly
  const envModel = process.env.AI_MODEL?.trim();
  const model =
    envModel && (provider === "openrouter" || !envModel.includes("/"))
      ? envModel
      : defaultModel;

  const client = new OpenAI({ baseURL, apiKey });
  const chatMessages = [
    {
      role: "system" as const,
      content: PHONE_KING_SYSTEM_PROMPT,
    },
    ...messages,
  ];

  try {
    const completion = await client.chat.completions.create({
      model,
      messages: chatMessages,
    });

    return (
      completion.choices[0]?.message?.content ||
      "Sorry, I couldn't generate a response."
    );
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if (provider === "groq" && status === 404) {
      const fallbackModel = await resolveFallbackGroqModel(client);
      if (fallbackModel && fallbackModel !== model) {
        const retry = await client.chat.completions.create({
          model: fallbackModel,
          messages: chatMessages,
        });
        return (
          retry.choices[0]?.message?.content ||
          "Sorry, I couldn't generate a response."
        );
      }
    }
    throw err;
  }
}
