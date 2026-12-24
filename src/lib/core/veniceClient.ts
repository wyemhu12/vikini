import OpenAI from "openai";

export const VENICE_BASE_URL = "https://api.venice.ai/api/v1" as const;

let cachedClient: OpenAI | null = null;
let cachedApiKey = "";

export function getVeniceApiKey(): string {
  const apiKey = process.env.VENICE_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing VENICE_API_KEY environment variable");
  }
  return apiKey;
}

export function getVeniceClient(): OpenAI {
  const apiKey = getVeniceApiKey();

  if (cachedClient && cachedApiKey === apiKey) {
    return cachedClient;
  }

  cachedClient = new OpenAI({
    apiKey,
    baseURL: VENICE_BASE_URL,
  });
  cachedApiKey = apiKey;
  return cachedClient;
}

export function resetVeniceClientForTests(): void {
  cachedClient = null;
  cachedApiKey = "";
}
