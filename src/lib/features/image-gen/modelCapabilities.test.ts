import { describe, it, expect } from "vitest";
import {
  ACTIVE_IMAGE_MODEL_IDS,
  ALL_ASPECT_RATIOS,
  DEFAULT_NB2_BACKUP_MODEL,
  DEFAULT_NB3_MODEL,
  LEGACY_NB2_FLASH_MODEL,
  coerceSelectableStudioModel,
  isActiveImageModelId,
  isLegacyImageModel,
  isOpenUncensoredImageModel,
  isUncensoredImageModel,
  isVeniceImageModel,
  resolveDefaultStudioModel,
  resolveImageModelDisplay,
  resolveRetiredImageModelReplacement,
  type StudioSettingsSnapshot,
} from "./modelCapabilities";
import { coerceStudioSettingsForAccess, evaluateImageStudioAccess } from "./studioAccessPolicy";

const BASE_PRO_SNAPSHOT: StudioSettingsSnapshot = {
  model: DEFAULT_NB3_MODEL,
  mode: "layers",
  resolution: "8K",
  mimeType: "image/png",
  background: "transparent",
  thinkingLevel: "minimal",
  searchTypes: ["web_search"],
  batchSize: 1,
  hasMaskOverlay: false,
};

describe("modelCapabilities (TC-NB3-01..03, TC-NB3-15..17)", () => {
  it("registers the exact 6 active models and 14 aspect ratios", () => {
    expect(ACTIVE_IMAGE_MODEL_IDS).toEqual([
      "gemini-nano-banana-3",
      "gemini-nano-banana-2.1",
      "gemini-3.1-flash-image",
      "qwen-image-3-uncensored",
      "chroma",
      "lustify-v8",
    ]);
    expect(ALL_ASPECT_RATIOS).toHaveLength(14);
    expect(isActiveImageModelId("gemini-3-pro-image")).toBe(false);
    expect(isActiveImageModelId("lustify-v8")).toBe(true);
    expect(isActiveImageModelId("qwen-image-3-uncensored")).toBe(true);
    expect(isActiveImageModelId("chroma")).toBe(true);
    expect(isVeniceImageModel("lustify-v8")).toBe(true);
    expect(isOpenUncensoredImageModel("lustify-v8")).toBe(false);
    expect(isUncensoredImageModel("lustify-v8")).toBe(true);
    expect(isLegacyImageModel("gpt-image-2")).toBe(true);
    expect(isLegacyImageModel("lustify-v8")).toBe(false);
    expect(isLegacyImageModel(undefined)).toBe(true);
    expect(isLegacyImageModel(DEFAULT_NB3_MODEL)).toBe(false);
    expect(isLegacyImageModel("qwen-image-3-uncensored")).toBe(false);
    expect(isLegacyImageModel("chroma")).toBe(false);
    expect(resolveImageModelDisplay(DEFAULT_NB3_MODEL)).toEqual({
      label: "Nano Banana 3",
      isLegacy: false,
    });
    expect(resolveImageModelDisplay("qwen-image-3-uncensored")).toEqual({
      label: "Qwen Image 3 Uncensored",
      isLegacy: false,
    });
    expect(resolveImageModelDisplay("lustify-v8")).toEqual({
      label: "Lustify v8",
      isLegacy: false,
    });
    expect(resolveImageModelDisplay("chroma")).toEqual({
      label: "Chroma",
      isLegacy: false,
    });
    expect(resolveImageModelDisplay("black-forest-labs/flux-schnell")).toEqual({
      label: "Flux Schnell (Legacy)",
      isLegacy: true,
    });
    for (const protoKey of ["toString", "constructor", "__proto__"]) {
      expect(resolveImageModelDisplay(protoKey)).toEqual({
        label: `${protoKey} (Legacy)`,
        isLegacy: true,
      });
      expect(resolveRetiredImageModelReplacement(protoKey)).toBeNull();
    }
    expect(resolveRetiredImageModelReplacement("lustify-v8")).toBeNull();
    expect(resolveRetiredImageModelReplacement("qwen-image-3-uncensored")).toBeNull();
  });

  it("TC-NB3-01: blocks basic users without BYOK from NB3, 4K, 8K, PNG, transparent, and NB3 tools (403)", () => {
    const basic = { rank: "basic" as const, hasByokKey: false };
    expect(resolveDefaultStudioModel(basic)).toBe(DEFAULT_NB2_BACKUP_MODEL);

    expect(
      evaluateImageStudioAccess(basic, { model: DEFAULT_NB3_MODEL, mode: "create" })
    ).toMatchObject({ allowed: false, httpStatus: 403, reason: "REQUIRES_PRO_OR_BYOK" });

    expect(
      evaluateImageStudioAccess(basic, {
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "create",
        resolution: "4K",
      })
    ).toMatchObject({ allowed: false, httpStatus: 403, reason: "REQUIRES_PRO_OR_BYOK" });

    expect(
      evaluateImageStudioAccess(basic, {
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "create",
        mimeType: "image/png",
      })
    ).toMatchObject({ allowed: false, httpStatus: 403, reason: "REQUIRES_PRO_OR_BYOK" });

    expect(
      evaluateImageStudioAccess(basic, {
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "edit_mask",
        useHardMask: false,
      })
    ).toEqual({ allowed: true });

    expect(
      evaluateImageStudioAccess(basic, {
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "edit_mask",
        useHardMask: true,
      })
    ).toMatchObject({ allowed: false, httpStatus: 403, reason: "REQUIRES_PRO_OR_BYOK" });
  });

  it("TC-NB3-02: unlocks NB3 for basic with BYOK, pro, and admin, while blocking not_whitelisted", () => {
    const basicByok = { rank: "basic" as const, hasByokKey: true };
    const pro = { rank: "pro" as const, hasByokKey: false };
    const blocked = { rank: "not_whitelisted" as const, hasByokKey: true };

    expect(resolveDefaultStudioModel(basicByok)).toBe(DEFAULT_NB3_MODEL);
    expect(
      evaluateImageStudioAccess(basicByok, {
        model: DEFAULT_NB3_MODEL,
        mode: "svg_layering",
        resolution: "8K",
        mimeType: "image/png",
        thinkingLevel: "high",
      })
    ).toEqual({ allowed: true });

    expect(
      evaluateImageStudioAccess(pro, {
        model: DEFAULT_NB3_MODEL,
        mode: "layers",
        background: "transparent",
        mimeType: "image/png",
      })
    ).toEqual({ allowed: true });

    expect(
      evaluateImageStudioAccess(blocked, { model: DEFAULT_NB3_MODEL, mode: "create" })
    ).toMatchObject({ allowed: false, httpStatus: 403 });
  });

  it("TC-NB3-03 & TC-NB3-15: enforces model capability matrix and batchSize === 1 lock on specialized modes", () => {
    const pro = { rank: "pro" as const, hasByokKey: false };

    expect(
      evaluateImageStudioAccess(pro, {
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "upscale",
      })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "REQUIRES_NB3_MODEL" });

    expect(
      evaluateImageStudioAccess(pro, {
        model: DEFAULT_NB3_MODEL,
        mode: "create",
        resolution: "0.5K",
      })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "REQUIRES_NB2_FLASH_MODEL" });

    expect(
      evaluateImageStudioAccess(pro, {
        model: LEGACY_NB2_FLASH_MODEL,
        mode: "create",
        resolution: "0.5K",
      })
    ).toEqual({ allowed: true });

    expect(
      evaluateImageStudioAccess(pro, {
        model: DEFAULT_NB3_MODEL,
        mode: "create",
        background: "transparent",
        mimeType: "image/jpeg",
      })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "TRANSPARENT_REQUIRES_PNG" });

    expect(
      evaluateImageStudioAccess(pro, {
        model: DEFAULT_NB3_MODEL,
        mode: "svg_layering",
        thinkingLevel: "minimal",
      })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "SVG_MIN_THINKING_MEDIUM" });

    expect(
      evaluateImageStudioAccess(pro, {
        model: DEFAULT_NB3_MODEL,
        mode: "upscale",
        searchTypes: ["web_search"],
      })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "MODE_FORBIDS_GROUNDING" });

    expect(
      evaluateImageStudioAccess(pro, {
        model: DEFAULT_NB3_MODEL,
        mode: "upscale",
        batchSize: 2,
      })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "MODE_FORBIDS_BATCH" });
  });

  it("TC-NB3-16: coerces settings deterministically and preserves manual backup model on quota resolve", () => {
    // 1. Removing BYOK on basic user downgrades NB3 + 8K + transparent + layers safely
    const coercedBasic = coerceStudioSettingsForAccess(
      BASE_PRO_SNAPSHOT,
      { rank: "basic", hasByokKey: false },
      { userSelectedModel: true }
    );
    expect(coercedBasic).toEqual({
      model: DEFAULT_NB2_BACKUP_MODEL,
      mode: "create",
      resolution: "2K",
      mimeType: "image/jpeg",
      background: "auto",
      thinkingLevel: "minimal",
      searchTypes: ["web_search"],
      batchSize: 1,
      hasMaskOverlay: false,
    });

    // 2. Preserves user's manual backup model choice when rank resolves asynchronously to pro
    const preservedManual = coerceStudioSettingsForAccess(
      {
        ...BASE_PRO_SNAPSHOT,
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "create",
        resolution: "2K",
        mimeType: "image/jpeg",
        background: "auto",
      },
      { rank: "pro", hasByokKey: false },
      { userSelectedModel: true }
    );
    expect(preservedManual.model).toBe(DEFAULT_NB2_BACKUP_MODEL);

    // 3. Auto-upgrades to NB3 when user did not manually pick backup model
    const autoUpgraded = coerceStudioSettingsForAccess(
      {
        ...BASE_PRO_SNAPSHOT,
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "create",
        resolution: "2K",
        mimeType: "image/jpeg",
        background: "auto",
      },
      { rank: "pro", hasByokKey: false },
      { userSelectedModel: false }
    );
    expect(autoUpgraded.model).toBe(DEFAULT_NB3_MODEL);

    // 4. SVG layering coerces minimal -> medium and clears grounding & batch
    const svgCoerced = coerceStudioSettingsForAccess(
      { ...BASE_PRO_SNAPSHOT, mode: "svg_layering", batchSize: 3 },
      { rank: "pro", hasByokKey: false },
      { userSelectedModel: true }
    );
    expect(svgCoerced.thinkingLevel).toBe("medium");
    expect(svgCoerced.searchTypes).toEqual([]);
    expect(svgCoerced.batchSize).toBe(1);

    expect(coerceSelectableStudioModel("dall-e-3", { rank: "basic", hasByokKey: false })).toBe(
      DEFAULT_NB2_BACKUP_MODEL
    );
    expect(coerceSelectableStudioModel("lustify-v8", { rank: "pro", hasByokKey: false })).toBe(
      "lustify-v8"
    );
    expect(coerceSelectableStudioModel("lustify-v8", { rank: "admin", hasByokKey: false })).toBe(
      "lustify-v8"
    );
    expect(coerceSelectableStudioModel("lustify-v8", { rank: "basic", hasByokKey: true })).toBe(
      DEFAULT_NB3_MODEL
    );
    expect(coerceSelectableStudioModel("lustify-v8", { rank: "basic", hasByokKey: false })).toBe(
      DEFAULT_NB2_BACKUP_MODEL
    );
    for (const protoKey of ["toString", "constructor", "__proto__"]) {
      expect(coerceSelectableStudioModel(protoKey, { rank: "pro", hasByokKey: false })).toBe(
        DEFAULT_NB3_MODEL
      );
    }
  });

  it("TC-PARITY-01 & F5: exposes 14 aspect ratios on Gemini models and 5 aspect ratios on OpenUncensored", () => {
    const pro = { rank: "pro" as const, hasByokKey: false };
    for (const id of ACTIVE_IMAGE_MODEL_IDS) {
      expect(ALL_ASPECT_RATIOS).toHaveLength(14);
      const isOu = id === "qwen-image-3-uncensored" || id === "chroma" || id === "lustify-v8";
      expect(
        evaluateImageStudioAccess(pro, { model: id, mode: "create", aspectRatio: "8:1" })
      ).toEqual(
        isOu
          ? expect.objectContaining({
              allowed: false,
              httpStatus: 400,
              reason: "UNSUPPORTED_ASPECT_RATIO",
            })
          : { allowed: true }
      );
    }
  });
});
