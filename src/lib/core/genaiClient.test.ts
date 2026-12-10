import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const googleGenAIMock = vi.fn();

vi.mock("@/lib/env", () => ({}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    public apiKey: string;
    public apiVersion?: string;
    public httpOptions?: { apiVersion?: string; timeout?: number };
    constructor(opts: {
      apiKey: string;
      apiVersion?: string;
      httpOptions?: { apiVersion?: string; timeout?: number };
    }) {
      googleGenAIMock(opts);
      this.apiKey = opts.apiKey;
      this.apiVersion = opts.apiVersion;
      this.httpOptions = opts.httpOptions;
    }
  },
}));

describe("genaiClient", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalGoogleKey = process.env.GOOGLE_API_KEY;

  beforeEach(() => {
    vi.resetModules();
    googleGenAIMock.mockClear();
  });

  afterEach(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    if (originalGoogleKey === undefined) {
      delete process.env.GOOGLE_API_KEY;
    } else {
      process.env.GOOGLE_API_KEY = originalGoogleKey;
    }
  });

  it("caches client instance when GEMINI_API_KEY is unchanged (T7b)", async () => {
    process.env.GEMINI_API_KEY = "k";
    delete process.env.GOOGLE_API_KEY;

    const mod = await import("./genaiClient");
    const first = mod.getGenAIClient();
    const second = mod.getGenAIClient();

    expect(first).toBe(second);
    expect(googleGenAIMock).toHaveBeenCalledTimes(1);
    expect(googleGenAIMock).toHaveBeenCalledWith({ apiKey: "k", apiVersion: "v1beta" });

    const info = mod.getGenAIClientInfo();
    expect(info.cached).toBe(true);
    expect(info.createdAt).toBeGreaterThan(0);
  });

  it("createGenAIClient pins top-level apiVersion to v1beta (TC-G4-01)", async () => {
    const mod = await import("./genaiClient");
    expect(mod.GEMINI_API_VERSION).toBe("v1beta");

    const clientA = mod.createGenAIClient("byok-key-1");
    const clientB = mod.createGenAIClient("byok-key-1");

    expect(clientA).not.toBe(clientB);
    expect(googleGenAIMock).toHaveBeenCalledTimes(2);
    expect(googleGenAIMock).toHaveBeenNthCalledWith(1, {
      apiKey: "byok-key-1",
      apiVersion: "v1beta",
    });
  });

  it("throws generic error without leaking env var names when keys are missing (T7c)", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    const mod = await import("./genaiClient");
    expect(() => mod.getGenAIClient()).toThrow("AI service configuration is missing");
  });

  it("does not export legacy interaction helpers (T7d)", async () => {
    const mod = await import("./genaiClient");
    const createKey = ["create", "Research", "Interaction"].join("");
    const getKey = ["get", "Research", "Interaction"].join("");
    expect(createKey in mod).toBe(false);
    expect(getKey in mod).toBe(false);
  });

  it("passes httpOptions.timeout when timeoutMs is provided and respects BYOK in getGenAIInteractionsClient", async () => {
    process.env.GEMINI_API_KEY = "server-key";
    const mod = await import("./genaiClient");

    mod.createGenAIClient("k-1", { timeoutMs: 300_000 });
    expect(googleGenAIMock).toHaveBeenCalledWith({
      apiKey: "k-1",
      apiVersion: "v1beta",
      httpOptions: { apiVersion: "v1beta", timeout: 300_000 },
    });

    googleGenAIMock.mockClear();
    mod.getGenAIInteractionsClient("  byok-user-key  ");
    expect(googleGenAIMock).toHaveBeenCalledWith({
      apiKey: "byok-user-key",
      apiVersion: "v1beta",
      httpOptions: { apiVersion: "v1beta", timeout: 300_000 },
    });

    googleGenAIMock.mockClear();
    mod.getGenAIInteractionsClient("   ", 450_000);
    expect(googleGenAIMock).toHaveBeenCalledWith({
      apiKey: "server-key",
      apiVersion: "v1beta",
      httpOptions: { apiVersion: "v1beta", timeout: 450_000 },
    });
  });
});
