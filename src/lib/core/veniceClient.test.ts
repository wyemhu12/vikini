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

import {
  VENICE_BASE_URL,
  getVeniceApiKey,
  getVeniceClient,
  resetVeniceClientForTests,
} from "./veniceClient";

describe("veniceClient (TC-VN-01)", () => {
  const originalKey = process.env.VENICE_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    resetVeniceClientForTests();
  });

  afterEach(() => {
    resetVeniceClientForTests();
    if (originalKey === undefined) {
      delete process.env.VENICE_API_KEY;
    } else {
      process.env.VENICE_API_KEY = originalKey;
    }
  });

  it("throws when VENICE_API_KEY is missing or whitespace", () => {
    delete process.env.VENICE_API_KEY;
    expect(() => getVeniceApiKey()).toThrow("Missing VENICE_API_KEY environment variable");
    expect(() => getVeniceClient()).toThrow("Missing VENICE_API_KEY environment variable");

    process.env.VENICE_API_KEY = "   ";
    expect(() => getVeniceApiKey()).toThrow("Missing VENICE_API_KEY environment variable");
    expect(mockOpenAICtor).not.toHaveBeenCalled();
  });

  it("creates an OpenAI client pointed at Venice AI and caches per trimmed key", () => {
    process.env.VENICE_API_KEY = "  VENICE-test-key-12345  ";
    const first = getVeniceClient();
    const second = getVeniceClient();

    expect(first).toBe(second);
    expect(mockOpenAICtor).toHaveBeenCalledTimes(1);
    expect(mockOpenAICtor).toHaveBeenCalledWith({
      apiKey: "VENICE-test-key-12345",
      baseURL: VENICE_BASE_URL,
    });

    process.env.VENICE_API_KEY = "VENICE-test-key-67890";
    const rotated = getVeniceClient();
    expect(rotated).not.toBe(first);
    expect(mockOpenAICtor).toHaveBeenCalledTimes(2);
    expect(mockOpenAICtor).toHaveBeenLastCalledWith({
      apiKey: "VENICE-test-key-67890",
      baseURL: VENICE_BASE_URL,
    });
  });
});
