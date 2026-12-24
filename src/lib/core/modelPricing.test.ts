import { describe, it, expect } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";
import { SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { vi } from "@/lib/utils/translations/vi";
import { en } from "@/lib/utils/translations/en";
import {
  MODEL_PRICING_MAP,
  PRICING_LAST_UPDATED,
  filterAndSortComparisonModels,
  formatUsdPerMillion,
  resolveModelComparisonEntries,
  type ModelComparisonEntry,
} from "./modelPricing";

describe("modelPricing SSOT (TC-CMP-01, TC-CMP-02, WP-03, NP-05)", () => {
  it("TC-CMP-01 & WP-03: maps 100% of SELECTABLE_MODELS 1:1 with zero orphan keys and valid bilingual keys", () => {
    const entries = resolveModelComparisonEntries();
    expect(entries).toHaveLength(SELECTABLE_MODELS.length);
    expect(Object.keys(MODEL_PRICING_MAP)).toHaveLength(SELECTABLE_MODELS.length);
    expect(PRICING_LAST_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const selectableIds = new Set(SELECTABLE_MODELS.map((m) => m.id));
    for (const key of Object.keys(MODEL_PRICING_MAP)) {
      expect(selectableIds.has(key)).toBe(true);
    }

    for (const entry of entries) {
      const { model, pricing } = entry;
      expect(pricing.inputPer1M).toBeGreaterThanOrEqual(0);
      expect(pricing.outputPer1M).toBeGreaterThanOrEqual(0);
      if (pricing.cacheReadPer1M !== null) {
        expect(pricing.cacheReadPer1M).toBeGreaterThanOrEqual(0);
      }

      const isZeroPrice = pricing.inputPer1M === 0 && pricing.outputPer1M === 0;
      expect(model.isFree).toBe(isZeroPrice);

      // Verify all referenced translation keys exist in BOTH vi and en
      expect(vi[pricing.providerRouteKey]).toBeTruthy();
      expect(en[pricing.providerRouteKey]).toBeTruthy();
      expect(vi[pricing.bestForKey]).toBeTruthy();
      expect(en[pricing.bestForKey]).toBeTruthy();
      if (pricing.noteKey) {
        expect(vi[pricing.noteKey]).toBeTruthy();
        expect(en[pricing.noteKey]).toBeTruthy();
      }
    }
  });

  it("TC-CMP-01: verifies exact 2026 pricing, starting-rate flags, tiered Haiku 5.5, and 14-model thinking.mode table", () => {
    const entries = resolveModelComparisonEntries();
    const byId = new Map<string, ModelComparisonEntry>(entries.map((e) => [e.model.id, e]));

    // Verified spot checks
    expect(byId.get("gemini-4-neon")?.pricing).toMatchObject({
      inputPer1M: 3.0,
      outputPer1M: 15.0,
      cacheReadPer1M: 0.15,
    });
    expect(byId.get(MODEL_IDS.GEMINI_4_HYDROGEN)?.pricing).toMatchObject({
      inputPer1M: 1.5,
      outputPer1M: 7.5,
      cacheReadPer1M: 0.075,
    });
    expect(byId.get(MODEL_IDS.CLAUDE_HAIKU_55)?.pricing.longContext).toEqual({
      thresholdTokens: 100_000,
      inputPer1M: 0.5,
      outputPer1M: 2.5,
      cacheReadPer1M: 0.05,
    });
    expect(byId.get(MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED)?.pricing).toMatchObject({
      inputPer1M: 0.33,
      outputPer1M: 1.32,
      cacheReadPer1M: 0.015,
    });
    expect(byId.get(MODEL_IDS.QWEN4_35B_A3B_UNCENSORED)?.pricing.cacheReadPer1M).toBe(0.024);
    expect(byId.get(MODEL_IDS.MIMO_V26_FLASH_UNCENSORED)?.pricing).toMatchObject({
      inputPer1M: 0.462,
      outputPer1M: 1.5,
      cacheReadPer1M: 0.15,
      isStartingRate: true,
    });
    expect(byId.get(MODEL_IDS.MIMO_V26_FLASH_UNCENSORED)?.priceTier).toBe("standard");
    expect(byId.get(MODEL_IDS.KIMI_K31_PRO_UNCENSORED)?.pricing.isStartingRate).toBe(true);
    expect(byId.get(MODEL_IDS.GLM_53_UNCENSORED)?.pricing.isStartingRate).toBe(true);
    expect(byId.get(MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2)?.pricing).toMatchObject({
      inputPer1M: 0.2,
      outputPer1M: 0.9,
      cacheReadPer1M: null,
    });
    expect(byId.get(MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2)?.priceTier).toBe("budget");
    expect(byId.get(MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2)?.capabilities.isUncensored).toBe(true);

    // Explicit 14-model thinking.mode & defaultLevel table
    const expectedThinking: Record<string, { mode: string; defaultLevel: string | null }> = {
      "gemini-3.5-flash-lite": { mode: "configurable", defaultLevel: "off" },
      [MODEL_IDS.GEMINI_4_HYDROGEN]: { mode: "always-on", defaultLevel: "high" },
      [MODEL_IDS.GEMINI_4_NEON]: { mode: "always-on", defaultLevel: "high" },
      [MODEL_IDS.CLAUDE_HAIKU_55]: { mode: "configurable", defaultLevel: "off" },
      [MODEL_IDS.CLAUDE_SONNET_55]: { mode: "configurable", defaultLevel: "off" },
      [MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED]: { mode: "configurable", defaultLevel: "high" },
      [MODEL_IDS.KIMI_K31_PRO_UNCENSORED]: { mode: "built-in", defaultLevel: null },
      [MODEL_IDS.QWEN4_35B_A3B_UNCENSORED]: { mode: "configurable", defaultLevel: "off" },
      [MODEL_IDS.MIMO_V26_FLASH_UNCENSORED]: { mode: "built-in", defaultLevel: null },
      [MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2]: { mode: "none", defaultLevel: null },
      [MODEL_IDS.GROK_47]: { mode: "built-in", defaultLevel: null },
      [MODEL_IDS.GLM_52]: { mode: "configurable", defaultLevel: "off" },
      [MODEL_IDS.GLM_53_UNCENSORED]: { mode: "built-in", defaultLevel: null },
      [MODEL_IDS.GROQ_GPT_OSS_120B]: { mode: "built-in", defaultLevel: null },
      [MODEL_IDS.STRATA_LOCAL]: { mode: "configurable", defaultLevel: "off" },
    };

    for (const [id, expected] of Object.entries(expectedThinking)) {
      const entry = byId.get(id);
      expect(entry?.capabilities.thinking.mode).toBe(expected.mode);
      expect(entry?.capabilities.thinking.defaultLevel).toBe(expected.defaultLevel);
    }

    // Native PDF: exact 5 models (3 Gemini + 2 Claude)
    const nativePdfIds = entries
      .filter((e) => e.capabilities.supportsNativePdf)
      .map((e) => e.model.id);
    expect(nativePdfIds).toHaveLength(5);
  });

  it("TC-CMP-02 & NP-05: filters cleanly across 6 filters, respects isLocalVisible, and performs diacritic-insensitive search without mutating input", () => {
    const entries = resolveModelComparisonEntries();
    const snapshot = entries.map((e) => e.model.id);
    const describeEntry = (entry: ModelComparisonEntry) => vi[entry.pricing.bestForKey];

    // Vision filter: exact 9 models
    const visionModels = filterAndSortComparisonModels(entries, {
      query: "",
      filter: "vision",
      sort: "default",
      isLocalVisible: true,
      describe: describeEntry,
    });
    expect(visionModels).toHaveLength(9);

    // Free filter respects isLocalVisible
    const freeHiddenLocal = filterAndSortComparisonModels(entries, {
      query: "",
      filter: "free",
      sort: "default",
      isLocalVisible: false,
      describe: describeEntry,
    });
    expect(freeHiddenLocal.map((e) => e.model.id)).toEqual([MODEL_IDS.GROQ_GPT_OSS_120B]);

    const freeVisibleLocal = filterAndSortComparisonModels(entries, {
      query: "",
      filter: "free",
      sort: "default",
      isLocalVisible: true,
      describe: describeEntry,
    });
    expect(freeVisibleLocal.map((e) => e.model.id)).toEqual([
      MODEL_IDS.GROQ_GPT_OSS_120B,
      MODEL_IDS.STRATA_LOCAL,
    ]);

    // Uncensored filter hides strata-local when isLocalVisible is false (NP-05)
    const uncensoredNoLocal = filterAndSortComparisonModels(entries, {
      query: "",
      filter: "uncensored",
      sort: "default",
      isLocalVisible: false,
      describe: describeEntry,
    });
    expect(uncensoredNoLocal.some((e) => e.model.id === MODEL_IDS.STRATA_LOCAL)).toBe(false);
    expect(uncensoredNoLocal).toHaveLength(6);

    // Diacritic-insensitive search
    const geminiSearch = filterAndSortComparisonModels(entries, {
      query: "gémini",
      filter: "all",
      sort: "default",
      isLocalVisible: false,
      describe: describeEntry,
    });
    expect(geminiSearch).toHaveLength(3);

    // Unmatched query returns empty array
    const emptySearch = filterAndSortComparisonModels(entries, {
      query: "nonexistent-xyz-999",
      filter: "all",
      sort: "default",
      isLocalVisible: true,
      describe: describeEntry,
    });
    expect(emptySearch).toEqual([]);

    // Input array is never mutated
    expect(entries.map((e) => e.model.id)).toEqual(snapshot);
  });

  it("TC-CMP-02: sorts by input-asc, output-asc, and context-desc deterministically without mutating input", () => {
    const entries = resolveModelComparisonEntries();
    const snapshot = entries.map((e) => e.model.id);
    const describeEntry = (entry: ModelComparisonEntry) => vi[entry.pricing.bestForKey];

    const byInput = filterAndSortComparisonModels(entries, {
      query: "",
      filter: "all",
      sort: "input-asc",
      isLocalVisible: false,
      describe: describeEntry,
    });
    expect(byInput[0]?.model.id).toBe(MODEL_IDS.GROQ_GPT_OSS_120B);
    expect(byInput.at(-1)?.model.id).toBe(MODEL_IDS.GEMINI_4_NEON);

    const byOutput = filterAndSortComparisonModels(entries, {
      query: "",
      filter: "all",
      sort: "output-asc",
      isLocalVisible: false,
      describe: describeEntry,
    });
    expect(byOutput[0]?.model.id).toBe(MODEL_IDS.GROQ_GPT_OSS_120B);
    expect(byOutput.at(-1)?.model.id).toBe(MODEL_IDS.GEMINI_4_NEON);

    const byContext = filterAndSortComparisonModels(entries, {
      query: "",
      filter: "all",
      sort: "context-desc",
      isLocalVisible: true,
      describe: describeEntry,
    });
    expect(byContext[0]?.model.contextWindow).toBe(1_048_576);
    expect(byContext.at(-1)?.model.id).toBe(MODEL_IDS.STRATA_LOCAL);
    expect(entries.map((e) => e.model.id)).toEqual(snapshot);
  });

  it("TC-CMP-02: formatUsdPerMillion handles sub-cent precision ($0.007, $0.024, $0.075), 2 decimals, $0, and null", () => {
    expect(formatUsdPerMillion(0, "Miễn phí")).toBe("Miễn phí");
    expect(formatUsdPerMillion(null, "Miễn phí")).toBe("—");
    expect(formatUsdPerMillion(0.007, "Free")).toBe("$0.007");
    expect(formatUsdPerMillion(0.024, "Free")).toBe("$0.024");
    expect(formatUsdPerMillion(0.075, "Free")).toBe("$0.075");
    expect(formatUsdPerMillion(0.462, "Free")).toBe("$0.462");
    expect(formatUsdPerMillion(0.1, "Free")).toBe("$0.10");
    expect(formatUsdPerMillion(3, "Free")).toBe("$3.00");
    expect(formatUsdPerMillion(15, "Free")).toBe("$15.00");
  });

  it("TC-A4-08: web-search filter returns only the 6 Gemini + Claude + Venice models", () => {
    const entries = resolveModelComparisonEntries();
    const describeEntry = (entry: ModelComparisonEntry) => vi[entry.pricing.bestForKey];
    const webSearchModels = filterAndSortComparisonModels(entries, {
      query: "",
      filter: "webSearch",
      sort: "default",
      isLocalVisible: true,
      describe: describeEntry,
    });
    expect(webSearchModels).toHaveLength(6);
    expect(
      webSearchModels.every(
        (e) =>
          e.model.providerId === "gemini" ||
          e.model.providerId === "anthropic" ||
          e.model.providerId === "venice"
      )
    ).toBe(true);
  });
});
