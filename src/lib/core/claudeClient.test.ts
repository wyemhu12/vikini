import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const AnthropicMock = vi.fn(function MockAnthropic(
  this: { apiKey?: string },
  opts: { apiKey?: string }
) {
  this.apiKey = opts.apiKey;
});

vi.mock("@/lib/env", () => ({}));
vi.mock("@anthropic-ai/sdk", () => ({
  default: AnthropicMock,
}));

describe("claudeClient (D5-F06)", () => {
  const originalKey = process.env.ANTHROPIC_API_KEY;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = originalKey;
  });

  it("throws when ANTHROPIC_API_KEY is missing", async () => {
    const { getClaudeClient } = await import("./claudeClient");
    expect(() => getClaudeClient()).toThrow("ANTHROPIC_API_KEY");
  });

  it("caches client instance for same key and rotates when key changes", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-key-1";
    const { getClaudeClient } = await import("./claudeClient");

    const first = getClaudeClient();
    const second = getClaudeClient();
    expect(first).toBe(second);
    expect(AnthropicMock).toHaveBeenCalledTimes(1);
    expect(AnthropicMock).toHaveBeenCalledWith({ apiKey: "sk-ant-key-1" });

    process.env.ANTHROPIC_API_KEY = "sk-ant-key-2";
    const third = getClaudeClient();
    expect(third).not.toBe(first);
    expect(AnthropicMock).toHaveBeenCalledTimes(2);
    expect(AnthropicMock).toHaveBeenLastCalledWith({ apiKey: "sk-ant-key-2" });
  });
});
