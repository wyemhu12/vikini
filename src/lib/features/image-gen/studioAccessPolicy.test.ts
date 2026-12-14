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
});
