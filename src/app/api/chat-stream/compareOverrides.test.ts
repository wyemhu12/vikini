import { describe, it, expect } from "vitest";
import {
  resolveCompareStreamLocks,
  resolveOverrideModelParams,
  validateCompareModelOverride,
} from "./compareOverrides";

describe("compareOverrides", () => {
  it("returns ok without override when undefined", () => {
    expect(validateCompareModelOverride(undefined)).toEqual({ ok: true });
  });

  it("accepts a selectable chat model id", () => {
    const res = validateCompareModelOverride("gemini-4-hydrogen");
    expect(res).toEqual({ ok: true, overrideModel: "gemini-4-hydrogen" });
  });

  it("rejects virtual studio ids, blank strings, and unknown models", () => {
    for (const bad of ["", "   ", "image-studio", "novelcrafter", "nonexistent-model-xyz"]) {
      const res = validateCompareModelOverride(bad);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(400);
        expect(res.code).toBe("VALIDATION_ERROR");
      }
    }
  });

  it("resolves normalized model params for an override", () => {
    const resolved = resolveOverrideModelParams("gemini-4-hydrogen");
    expect(resolved.requestedModel).toBe("gemini-4-hydrogen");
    expect(resolved.model).toBeTruthy();
    expect(resolved.modelLimitTokens).toBeGreaterThan(0);
  });

  it("self-enforces all ephemeral DB locks even when client omits skip flags", () => {
    const locks = resolveCompareStreamLocks({
      ephemeral: true,
      skipSaveUserMessage: false,
      skipTitleGeneration: false,
      autoRoute: true,
      shouldGenerateTitle: true,
      regenerate: false,
    });
    expect(locks).toEqual({
      isEphemeral: true,
      requireExistingConversation: true,
      skipTruncation: true,
      effectiveSkipSaveUserMessage: true,
      effectiveShouldGenerateTitle: false,
      effectiveAutoRoute: false,
    });
  });

  it("disables autoRoute when modelOverride is provided on non-ephemeral calls", () => {
    const locks = resolveCompareStreamLocks({
      overrideModel: "gemini-4-hydrogen",
      autoRoute: true,
      shouldGenerateTitle: true,
    });
    expect(locks.effectiveAutoRoute).toBe(false);
    expect(locks.isEphemeral).toBe(false);
    expect(locks.effectiveShouldGenerateTitle).toBe(true);
  });
});
