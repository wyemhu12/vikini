import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const OpenAIMock = vi.fn(function MockOpenAI(
  this: { apiKey?: string; baseURL?: string },
  opts: { apiKey?: string; baseURL?: string }
) {
  this.apiKey = opts.apiKey;
  this.baseURL = opts.baseURL;
});

vi.mock("@/lib/env", () => ({}));
vi.mock("openai", () => ({
  default: OpenAIMock,
}));

describe("groqClient (D5-F06)", () => {
  const originalGroq = process.env.GROQ_API_KEY;
  const originalLlama = process.env.LLAMA3_API_KEY;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    delete process.env.GROQ_API_KEY;
    delete process.env.LLAMA3_API_KEY;
  });

  afterEach(() => {
    if (originalGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalGroq;
    if (originalLlama === undefined) delete process.env.LLAMA3_API_KEY;
    else process.env.LLAMA3_API_KEY = originalLlama;
  });

  it("throws when both GROQ_API_KEY and LLAMA3_API_KEY are missing", async () => {
    const { getGroqClient } = await import("./groqClient");
    expect(() => getGroqClient()).toThrow("GROQ_API_KEY or LLAMA3_API_KEY");
  });

  it("caches client, uses Groq baseURL, falls back to LLAMA3_API_KEY, and rotates on key change", async () => {
    process.env.LLAMA3_API_KEY = "llama-fallback-key";
    const { getGroqClient } = await import("./groqClient");

    const first = getGroqClient();
    const second = getGroqClient();
    expect(first).toBe(second);
    expect(OpenAIMock).toHaveBeenCalledTimes(1);
    expect(OpenAIMock).toHaveBeenCalledWith({
      apiKey: "llama-fallback-key",
      baseURL: "https://api.groq.com/openai/v1",
    });

    process.env.GROQ_API_KEY = "groq-primary-key";
    const third = getGroqClient();
    expect(third).not.toBe(first);
    expect(OpenAIMock).toHaveBeenCalledTimes(2);
    expect(OpenAIMock).toHaveBeenLastCalledWith({
      apiKey: "groq-primary-key",
      baseURL: "https://api.groq.com/openai/v1",
    });
  });
});
