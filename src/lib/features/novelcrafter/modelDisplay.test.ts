// /lib/features/novelcrafter/modelDisplay.test.ts
import { describe, expect, it, vi } from "vitest";
import { normalizeModelForApi } from "@/lib/core/modelRegistry";
import { resolveModelDisplayInfo } from "./modelDisplay";

vi.mock("@/lib/core/modelRegistry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/modelRegistry")>();
  return {
    ...actual,
    normalizeModelForApi: vi.fn(actual.normalizeModelForApi),
  };
});

describe("modelDisplay", () => {
  it("TC-12: resolves known model display info and routedModel fallback metadata", () => {
    const geminiInfo = resolveModelDisplayInfo("gemini-4-neon");
    expect(geminiInfo.id).toBe("gemini-4-neon");
    expect(geminiInfo.providerId).toBe("gemini");
    expect(geminiInfo.displayName.length).toBeGreaterThan(0);
    expect(geminiInfo.routedVia).toBeUndefined();

    const claudeRouted = resolveModelDisplayInfo(
      "claude-sonnet-5-5",
      "anthropic/claude-sonnet-5.5"
    );
    expect(claudeRouted.providerId).toBe("anthropic");
    expect(claudeRouted.routedVia).toBe("anthropic/claude-sonnet-5.5");
  });

  it("handles unknown or legacy model IDs gracefully without throwing", () => {
    const unknownInfo = resolveModelDisplayInfo("custom-provider/experimental-v9");
    expect(unknownInfo.providerId).toBe("custom");
    expect(unknownInfo.displayName).toBe("custom-provider/experimental-v9");
    expect(unknownInfo.id).toBe("custom-provider/experimental-v9");
  });

  it("TC-MD-01: resolves registered legacy Gemini 2.5 aliases symmetrically to their replacement models", () => {
    const flash25 = resolveModelDisplayInfo("gemini-2.5-flash");
    expect(flash25.id).toBe("gemini-3.5-flash-lite");
    expect(flash25.providerId).toBe("gemini");
    expect(flash25.displayName).toBe("Gemini 3.5 Flash-Lite");

    const pro25 = resolveModelDisplayInfo("gemini-2.5-pro");
    expect(pro25.id).toBe("gemini-4-hydrogen");
    expect(pro25.providerId).toBe("gemini");
    expect(pro25.displayName).toBe("Gemini 4 Hydrogen");
  });

  it.each(["gemini-unknown-xyz", "constructor", "__proto__", "toString"])(
    "TC-MD-02: keeps unknown ID or prototype key %s as Custom and passes string argument to normalizeModelForApi",
    (key) => {
      const info = resolveModelDisplayInfo(key);
      expect(info.providerId).toBe("custom");
      expect(info.id).toBe(key);
      expect(info.displayName).toBe(key);
      expect(typeof info.id).toBe("string");
      expect(typeof info.displayName).toBe("string");
      expect(normalizeModelForApi).toHaveBeenLastCalledWith(key);
    }
  );

  it("resolves all 5 OpenUncensored models with providerLabel OpenUncensored and legacy DeepSeek aliases", () => {
    for (const id of [
      "deepseek-v4.1-flash-1214-uncensored-thinking",
      "glm-5.3-uncensored",
      "kimi-k3.1-pro-uncensored",
      "qwen4-35b-a3b-uncensored",
      "mimo-v2.6-flash-uncensored-thinking",
    ]) {
      const info = resolveModelDisplayInfo(id);
      expect(info.providerId).toBe("openuncensored");
      expect(info.providerLabel).toBe("OpenUncensored");
      expect(info.displayName).toContain("Uncensored");
    }

    const legacy1017 = resolveModelDisplayInfo("deepseek-v4.1-flash-1017-uncensored-thinking");
    expect(legacy1017.id).toBe("deepseek-v4.1-flash-1214-uncensored-thinking");
    expect(legacy1017.providerId).toBe("openuncensored");

    const legacyV4Pro = resolveModelDisplayInfo("deepseek/deepseek-v4-pro");
    expect(legacyV4Pro.id).toBe("kimi-k3.1-pro-uncensored");
    expect(legacyV4Pro.displayName).toBe("Kimi K3.1 Pro Uncensored");

    const venice = resolveModelDisplayInfo("venice-uncensored-1-2");
    expect(venice.providerId).toBe("venice");
    expect(venice.providerLabel).toBe("Venice AI");
    expect(venice.displayName).toBe("Mistral Uncensored 1.2");

    const veniceAlias = resolveModelDisplayInfo("mistralai/mistral-uncensored-1.2");
    expect(veniceAlias.id).toBe("venice-uncensored-1-2");
    expect(veniceAlias.providerId).toBe("venice");
  });
});
