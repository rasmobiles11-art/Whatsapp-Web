import OpenAI from "openai";
import { DENTIST_SYSTEM_PROMPT } from "@/lib/system-prompt";

function getAIClientConfig(): {
  baseURL: string;
  apiKey: string | undefined;
  defaultModel: string;
} {
  if (process.env.GROQ_API_KEY) {
    return {
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: process.env.GROQ_API_KEY,
      defaultModel: "llama-3.3-70b-versatile",
    };
  }

  if (process.env.XAI_API_KEY || process.env.GROK_API_KEY) {
    return {
      baseURL: "https://api.x.ai/v1",
      apiKey: process.env.XAI_API_KEY || process.env.GROK_API_KEY,
      defaultModel: "grok-3-mini",
    };
  }

  return {
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY,
    defaultModel: "anthropic/claude-sonnet-4-20250514",
  };
}

export async function getAIResponse(
  messages: { role: "user" | "assistant"; content: string }[]
) {
  const { baseURL, apiKey, defaultModel } = getAIClientConfig();

  if (!apiKey) {
    throw new Error(
      "Missing AI API key. Set GROQ_API_KEY, XAI_API_KEY, or OPENROUTER_API_KEY."
    );
  }

  const client = new OpenAI({ baseURL, apiKey });

  const completion = await client.chat.completions.create({
    model: process.env.AI_MODEL || defaultModel,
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
