import { describe, expect, it } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";
import { DEFAULT_MODEL } from "./modelRegistry";
import { resolveEffectiveDefaultModel, resolveLandingModelOnLoad } from "./defaultModel";

describe("defaultModel helpers (TC-DM-03)", () => {
  const proAllowed = new Set<string>([
    MODEL_IDS.GROQ_GPT_OSS_120B,
    "gemini-3.5-flash-lite",
    MODEL_IDS.GLM_53_UNCENSORED,
    MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  ]);
  const basicAllowed = new Set<string>([MODEL_IDS.GROQ_GPT_OSS_120B, "gemini-3.5-flash-lite"]);

  describe("resolveEffectiveDefaultModel", () => {
    it("returns userDefaultModel when selectable and allowed by rank", () => {
      expect(resolveEffectiveDefaultModel(MODEL_IDS.GLM_53_UNCENSORED, proAllowed, true)).toBe(
        MODEL_IDS.GLM_53_UNCENSORED
      );
    });

    it("falls back to DEFAULT_MODEL (openai/gpt-oss-120b) when userDefaultModel is null or disallowed after rank downgrade", () => {
      expect(resolveEffectiveDefaultModel(null, basicAllowed, true)).toBe(DEFAULT_MODEL);
      expect(resolveEffectiveDefaultModel(MODEL_IDS.GLM_53_UNCENSORED, basicAllowed, true)).toBe(
        DEFAULT_MODEL
      );
    });

    it("rejects virtual studio IDs and legacy aliases as userDefaultModel", () => {
      expect(resolveEffectiveDefaultModel(MODEL_IDS.IMAGE_STUDIO, proAllowed, true)).toBe(
        DEFAULT_MODEL
      );
      expect(resolveEffectiveDefaultModel(MODEL_IDS.NOVELCRAFTER, proAllowed, true)).toBe(
        DEFAULT_MODEL
      );
      expect(resolveEffectiveDefaultModel("deepseek/deepseek-v4-pro", proAllowed, true)).toBe(
        DEFAULT_MODEL
      );
    });

    it("selects the first allowed selectable model when DEFAULT_MODEL itself is not in allowedModelIds", () => {
      const restricted = new Set<string>(["gemini-3.5-flash-lite"]);
      expect(resolveEffectiveDefaultModel(null, restricted, true)).toBe("gemini-3.5-flash-lite");
    });

    it("respects userDefaultModel before permissions finish resolving", () => {
      expect(resolveEffectiveDefaultModel(MODEL_IDS.GLM_53_UNCENSORED, new Set(), false)).toBe(
        MODEL_IDS.GLM_53_UNCENSORED
      );
    });
  });

  describe("resolveLandingModelOnLoad", () => {
    it("prefers a valid allowed in-session manualOverrideModel over userDefaultModel", () => {
      expect(
        resolveLandingModelOnLoad({
          userDefaultModel: MODEL_IDS.GLM_53_UNCENSORED,
          allowedModelIds: proAllowed,
          isPermissionsResolved: true,
          manualOverrideModel: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
        })
      ).toBe(MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED);
    });

    it("ignores a disallowed or virtual manualOverrideModel and falls back to effective default", () => {
      expect(
        resolveLandingModelOnLoad({
          userDefaultModel: null,
          allowedModelIds: basicAllowed,
          isPermissionsResolved: true,
          manualOverrideModel: MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
        })
      ).toBe(DEFAULT_MODEL);

      expect(
        resolveLandingModelOnLoad({
          userDefaultModel: MODEL_IDS.GLM_53_UNCENSORED,
          allowedModelIds: proAllowed,
          isPermissionsResolved: true,
          manualOverrideModel: MODEL_IDS.IMAGE_STUDIO,
        })
      ).toBe(MODEL_IDS.GLM_53_UNCENSORED);
    });
  });
});
