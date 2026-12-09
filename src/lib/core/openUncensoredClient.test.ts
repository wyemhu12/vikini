import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockOpenAICtor } = vi.hoisted(() => ({
  mockOpenAICtor: vi.fn(),
}));

vi.mock("openai", () => ({
  default: class MockOpenAI {
    options: Record<string, unknown>;
    constructor(options: Record<string, unknown>) {
      this.options = options;
      mockOpenAICtor(options);
    }
  },
}));

import { getOpenUncensoredClient, resetOpenUncensoredClientForTests } from "./openUncensoredClient";

describe("openUncensoredClient (TC-OU-01, NP-10)", () => {
  const originalKey = process.env.OPENUNCENSORED_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    resetOpenUncensoredClientForTests();
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.OPENUNCENSORED_API_KEY;
    } else {
      process.env.OPENUNCENSORED_API_KEY = originalKey;
    }
    resetOpenUncensoredClientForTests();
  });

  it("creates a cached singleton with trimmed key, primary api baseURL, and Vikini attribution headers", () => {
    process.env.OPENUNCENSORED_API_KEY = "  ou-test-123  ";

    const first = getOpenUncensoredClient();
    const second = getOpenUncensoredClient();

    expect(first).toBe(second);
    expect(mockOpenAICtor).toHaveBeenCalledTimes(1);
    expect(mockOpenAICtor).toHaveBeenCalledWith({
      apiKey: "ou-test-123",
      baseURL: "https://api.openuncensored.com/v1",
      defaultHeaders: {
        "HTTP-Referer": "https://vikini.app",
        "X-Title": "Vikini",
      },
    });
  });

  it("recreates the singleton after resetOpenUncensoredClientForTests or key rotation", () => {
    process.env.OPENUNCENSORED_API_KEY = "ou-first-key";
    const first = getOpenUncensoredClient();

    resetOpenUncensoredClientForTests();
    const afterReset = getOpenUncensoredClient();
    expect(afterReset).not.toBe(first);

    process.env.OPENUNCENSORED_API_KEY = "ou-rotated-key";
    const afterRotate = getOpenUncensoredClient();
    expect(afterRotate).not.toBe(afterReset);
    expect(mockOpenAICtor).toHaveBeenCalledTimes(3);
  });

  it("NP-10: throws a clear error when OPENUNCENSORED_API_KEY is missing or whitespace-only", () => {
    delete process.env.OPENUNCENSORED_API_KEY;
    expect(() => getOpenUncensoredClient()).toThrow(
      "Missing OPENUNCENSORED_API_KEY environment variable"
    );

    process.env.OPENUNCENSORED_API_KEY = "   ";
    expect(() => getOpenUncensoredClient()).toThrow(
      "Missing OPENUNCENSORED_API_KEY environment variable"
    );
    expect(mockOpenAICtor).not.toHaveBeenCalled();
  });
});
