import OpenAI from "openai";
import { DENTIST_SYSTEM_PROMPT } from "@/lib/system-prompt";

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
      defaultModel: "llama-3.3-70b-versatile",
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
      defaultModel: "llama-3.3-70b-versatile",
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

  const completion = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "system",
        content: DENTIST_SYSTEM_PROMPT,
      },
      ...messages,
    ],
  });

  return (
    completion.choices[0]?.message?.content ||
    "Sorry, I couldn't generate a response."
  );
}
