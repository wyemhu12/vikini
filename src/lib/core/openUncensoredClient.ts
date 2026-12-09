import OpenAI from "openai";

const OPENUNCENSORED_BASE_URL = "https://api.openuncensored.com/v1";

let cachedClient: OpenAI | null = null;
let cachedApiKey = "";

export function getOpenUncensoredClient(): OpenAI {
  const apiKey = process.env.OPENUNCENSORED_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing OPENUNCENSORED_API_KEY environment variable");
  }

  if (cachedClient && cachedApiKey === apiKey) {
    return cachedClient;
  }

  cachedClient = new OpenAI({
    apiKey,
    baseURL: OPENUNCENSORED_BASE_URL,
    defaultHeaders: {
      "HTTP-Referer": "https://vikini.app",
      "X-Title": "Vikini",
    },
  });
  cachedApiKey = apiKey;
  return cachedClient;
}

export function resetOpenUncensoredClientForTests(): void {
  cachedClient = null;
  cachedApiKey = "";
}
