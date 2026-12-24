import { describe, it, expect } from "vitest";
import {
  DEFAULT_NB2_BACKUP_MODEL,
  DEFAULT_NB3_MODEL,
  LEGACY_NB2_FLASH_MODEL,
} from "./modelCapabilities";
import {
  coerceStudioSettingsForAccess,
  evaluateImageStudioAccess,
  getDisabledAspectRatios,
  validateCustomDimensions,
} from "./studioAccessPolicy";

describe("studioAccessPolicy (TC-PARITY-01, TC-PARITY-02, TC-PARITY-14, NP-07)", () => {
  it("TC-PARITY-01: returns empty disabled aspect ratios for all 3 active models", () => {
    expect(getDisabledAspectRatios(DEFAULT_NB3_MODEL)).toEqual([]);
    expect(getDisabledAspectRatios(DEFAULT_NB2_BACKUP_MODEL)).toEqual([]);
    expect(getDisabledAspectRatios(LEGACY_NB2_FLASH_MODEL)).toEqual([]);
  });

  it("TC-PARITY-02: allows 1:8 on NB3 (Pro) and NB 2.1 (Basic), and rejects invalid ratios", () => {
    expect(
      evaluateImageStudioAccess(
        { rank: "pro", hasByokKey: false },
        { model: DEFAULT_NB3_MODEL, mode: "create", aspectRatio: "1:8" }
      )
    ).toEqual({ allowed: true });

    expect(
      evaluateImageStudioAccess(
        { rank: "basic", hasByokKey: false },
        { model: DEFAULT_NB2_BACKUP_MODEL, mode: "create", aspectRatio: "1:8" }
      )
    ).toEqual({ allowed: true });

    expect(
      evaluateImageStudioAccess(
        { rank: "pro", hasByokKey: false },
        {
          model: DEFAULT_NB3_MODEL,
          mode: "create",
          aspectRatio: "99:1" as unknown as "1:1",
        }
      )
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "UNSUPPORTED_ASPECT_RATIO" });
  });

  it("TC-PARITY-14: gates PDF to NB3 create/edit/svg and Video to create/edit across active models", () => {
    const pro = { rank: "pro" as const, hasByokKey: false };
    const basic = { rank: "basic" as const, hasByokKey: false };

    expect(
      evaluateImageStudioAccess(pro, { model: DEFAULT_NB3_MODEL, mode: "create", pdfCount: 1 })
    ).toEqual({ allowed: true });
    expect(
      evaluateImageStudioAccess(basic, {
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "create",
        pdfCount: 1,
      })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "REQUIRES_NB3_MODEL" });
    expect(
      evaluateImageStudioAccess(pro, { model: DEFAULT_NB3_MODEL, mode: "upscale", pdfCount: 1 })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "MODE_FORBIDS_MEDIA_TYPE" });

    expect(
      evaluateImageStudioAccess(basic, {
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "create",
        videoCount: 1,
      })
    ).toEqual({ allowed: true });
    expect(
      evaluateImageStudioAccess(pro, { model: DEFAULT_NB3_MODEL, mode: "layers", videoCount: 1 })
    ).toMatchObject({ allowed: false, httpStatus: 400, reason: "MODE_FORBIDS_MEDIA_TYPE" });
  });

  it("NP-07: validates custom dimensions bounds/ratio and forbids them in upscale/layers/perception", () => {
    expect(validateCustomDimensions({ width: 1200, height: 630 })).toEqual({ valid: true });
    expect(validateCustomDimensions({ width: 100, height: 630 }).valid).toBe(false);
    expect(validateCustomDimensions({ width: 9000, height: 1000 }).valid).toBe(false);
    expect(validateCustomDimensions({ width: 256, height: 4096 }).valid).toBe(false);

    const pro = { rank: "pro" as const, hasByokKey: false };
    expect(
      evaluateImageStudioAccess(pro, {
        model: DEFAULT_NB3_MODEL,
        mode: "upscale",
        customDimensions: { width: 1200, height: 630 },
      })
    ).toMatchObject({
      allowed: false,
      httpStatus: 400,
      reason: "CUSTOM_DIMENSIONS_MODE_FORBIDDEN",
    });

    const coerced = coerceStudioSettingsForAccess(
      {
        model: DEFAULT_NB3_MODEL,
        mode: "upscale",
        resolution: "2K",
        mimeType: "image/png",
        background: "auto",
        thinkingLevel: "medium",
        searchTypes: [],
        batchSize: 1,
        hasMaskOverlay: false,
        customDimensions: { width: 1200, height: 630 },
      },
      pro
    );
    expect(coerced.customDimensions).toBeNull();
  });

  it("TC-OU-IMG-01 & TC-OU-IMG-02: enforces strict Pro/Admin-only gating and OpenUncensored feature constraints", () => {
    const basicByok = { rank: "basic" as const, hasByokKey: true };
    const notWhitelisted = { rank: "not_whitelisted" as const, hasByokKey: true };
    const pro = { rank: "pro" as const, hasByokKey: false };
    const admin = { rank: "admin" as const, hasByokKey: false };

    for (const model of ["qwen-image-3-uncensored", "chroma", "lustify-v8"] as const) {
      expect(evaluateImageStudioAccess(basicByok, { model, mode: "create" })).toMatchObject({
        allowed: false,
        httpStatus: 403,
        reason: "REQUIRES_PRO_OR_ADMIN_RANK",
      });
      expect(evaluateImageStudioAccess(notWhitelisted, { model, mode: "create" })).toMatchObject({
        allowed: false,
        httpStatus: 403,
      });
      expect(
        evaluateImageStudioAccess(pro, {
          model,
          mode: "create",
          aspectRatio: "16:9",
          resolution: "1K",
        })
      ).toEqual({ allowed: true });
      expect(evaluateImageStudioAccess(admin, { model, mode: "create" })).toEqual({
        allowed: true,
      });

      expect(evaluateImageStudioAccess(pro, { model, mode: "edit_mask" })).toMatchObject({
        allowed: false,
        httpStatus: 400,
        reason: "OPENUNCENSORED_CREATE_ONLY",
      });
      expect(
        evaluateImageStudioAccess(pro, { model, mode: "create", referenceImageCount: 1 })
      ).toMatchObject({
        allowed: false,
        httpStatus: 400,
        reason: "OPENUNCENSORED_NO_REFERENCES",
      });
      expect(
        evaluateImageStudioAccess(pro, { model, mode: "create", aspectRatio: "4:3" })
      ).toMatchObject({
        allowed: false,
        httpStatus: 400,
        reason: "UNSUPPORTED_ASPECT_RATIO",
      });
      expect(
        evaluateImageStudioAccess(pro, { model, mode: "create", resolution: "2K" })
      ).toMatchObject({
        allowed: false,
        httpStatus: 400,
        reason: "UNSUPPORTED_RESOLUTION",
      });
      expect(
        evaluateImageStudioAccess(pro, {
          model,
          mode: "create",
          customDimensions: { width: 1024, height: 1024 },
        })
      ).toMatchObject({
        allowed: false,
        httpStatus: 400,
        reason: "CUSTOM_DIMENSIONS_MODE_FORBIDDEN",
      });
      expect(
        evaluateImageStudioAccess(pro, { model, mode: "create", searchTypes: ["web_search"] })
      ).toMatchObject({
        allowed: false,
        httpStatus: 400,
        reason: "MODE_FORBIDS_GROUNDING",
      });
      expect(
        evaluateImageStudioAccess(pro, { model, mode: "create", background: "transparent" })
      ).toMatchObject({
        allowed: false,
        httpStatus: 400,
        reason: "REQUIRES_NB3_MODEL",
      });
      expect(
        evaluateImageStudioAccess(pro, { model, mode: "create", mimeType: "image/png" })
      ).toMatchObject({
        allowed: false,
        httpStatus: 400,
        reason: "REQUIRES_NB3_MODEL",
      });

      const disabledRatios = getDisabledAspectRatios(model);
      expect(disabledRatios).toContain("4:3");
      expect(disabledRatios).not.toContain("1:1");
      expect(disabledRatios).not.toContain("16:9");

      const coerced = coerceStudioSettingsForAccess(
        {
          model,
          mode: "edit_mask",
          aspectRatio: "4:3",
          resolution: "2K",
          mimeType: "image/png",
          background: "transparent",
          thinkingLevel: "high",
          searchTypes: ["web_search"],
          batchSize: 2,
          hasMaskOverlay: true,
          customDimensions: { width: 1024, height: 1024 },
        },
        pro,
        { userSelectedModel: true }
      );
      expect(coerced).toMatchObject({
        model,
        mode: "create",
        aspectRatio: "1:1",
        resolution: "1K",
        mimeType: "image/jpeg",
        background: "auto",
        searchTypes: [],
        batchSize: 2,
        hasMaskOverlay: false,
        customDimensions: null,
      });
    }

    const legacyPro = coerceStudioSettingsForAccess(
      {
        model: "lustify-v8" as never,
        mode: "edit_mask",
        aspectRatio: "4:3",
        resolution: "2K",
        mimeType: "image/png",
        background: "transparent",
        thinkingLevel: "high",
        searchTypes: ["web_search"],
        batchSize: 2,
        hasMaskOverlay: true,
      },
      pro,
      { userSelectedModel: true }
    );
    expect(legacyPro).toMatchObject({
      model: "lustify-v8",
      mode: "create",
      aspectRatio: "1:1",
      resolution: "1K",
      mimeType: "image/jpeg",
      background: "auto",
      searchTypes: [],
      hasMaskOverlay: false,
    });

    const legacyBasicByok = coerceStudioSettingsForAccess(
      {
        model: "lustify-v8" as never,
        mode: "create",
        aspectRatio: "1:1",
        resolution: "1K",
        mimeType: "image/jpeg",
        background: "auto",
        thinkingLevel: "medium",
        searchTypes: [],
        batchSize: 1,
        hasMaskOverlay: false,
      },
      basicByok,
      { userSelectedModel: true }
    );
    expect(legacyBasicByok.model).toBe(DEFAULT_NB3_MODEL);
  });
});
