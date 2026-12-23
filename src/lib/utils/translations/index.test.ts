import { describe, it, expect } from "vitest";
import { vi as viDict } from "./vi";
import { en as enDict } from "./en";
import { translations, tVi, tEn, type TranslationKey } from "./index";

describe("Translations Core Parity & Quality (TC-I18N-01)", () => {
  it("should have 100% exact key parity between vi and en dictionaries", () => {
    const viKeys = Object.keys(viDict).sort();
    const enKeys = Object.keys(enDict).sort();

    expect(viKeys.length).toBeGreaterThan(0);
    expect(enKeys.length).toBeGreaterThan(0);
    expect(viKeys).toEqual(enKeys);
  });

  it("should not contain any undefined, null, or empty string values in vi dictionary", () => {
    for (const [key, value] of Object.entries(viDict)) {
      expect(value, `vi key '${key}' should be a non-empty string`).toBeDefined();
      expect(typeof value).toBe("string");
      expect(value.trim().length, `vi key '${key}' must not be empty`).toBeGreaterThan(0);
    }
  });

  it("should not contain any undefined, null, or empty string values in en dictionary", () => {
    for (const [key, value] of Object.entries(enDict)) {
      expect(value, `en key '${key}' should be a non-empty string`).toBeDefined();
      expect(typeof value).toBe("string");
      expect(value.trim().length, `en key '${key}' must not be empty`).toBeGreaterThan(0);
    }
  });

  it("should contain all critical keys added during Phase 4 audit remediation", () => {
    const criticalKeys: readonly TranslationKey[] = [
      "language",
      "themes",
      "loadingConfigs",
      "adminManagement",
      "clearIcon",
      "failedUpdateUser",
      "icon",
      "dismissNotification",
      "notifications",
      "chat",
      "imageStudio",
      "gallery",
    ] as const;

    for (const key of criticalKeys) {
      expect(viDict[key]).toBeDefined();
      expect(enDict[key]).toBeDefined();
    }
  });

  it("should properly export translations, tVi and tEn objects matching the dictionaries", () => {
    expect(translations.vi).toBe(viDict);
    expect(translations.en).toBe(enDict);
    expect(tVi).toBe(viDict);
    expect(tEn).toBe(enDict);
  });

  it("should verify 100% of referenced UI translation keys exist and are non-empty", () => {
    const referencedKeys: readonly TranslationKey[] = [
      "adminManagement",
      "signOut",
      "navigation",
      "closeSidebar",
      "chat",
      "imageStudio",
      "gallery",
      "noProjects",
      "createProjectHint",
      "startChatHint",
      "gemsDesc",
      "renameFallbackToast",
      "deleteFallbackToast",
      "downloadComplete",
      "downloadFailed",
      "conversationOptions",
      "optionsFor",
      "exportTxt",
      "downloading",
      "rename",
      "delete",
      "icon",
      "clearIcon",
      "selectIcon",
      "theme",
      "themeMode",
      "themeModeDark",
      "themeModeLight",
      "refresh",
      "kbDeleteConfirm",
      "kbDeleteConfirmDesc",
      "uploadFailed",
      "deleteFailed",
      "failedFetchUsers",
      "failedLoadUsers",
      "failedUpdateUser",
      "failedUpdateUsers",
      "userDetailAria",
      "toneDefault",
      "toneDefaultDesc",
      "toneProfessional",
      "toneProfessionalDesc",
      "toneFriendly",
      "toneFriendlyDesc",
      "toneCandid",
      "toneCandidDesc",
      "toneQuirky",
      "toneQuirkyDesc",
      "toneEfficient",
      "toneEfficientDesc",
      "toneCynical",
      "toneCynicalDesc",
      "toneLawyer",
      "toneLawyerDesc",
      "close",
      "expand",
      "collapse",
      "dismissNotification",
      "notifications",
    ] as const;

    expect(referencedKeys.length).toBe(59);

    for (const key of referencedKeys) {
      expect(viDict[key], `Referenced key '${key}' missing in vi.ts`).toBeDefined();
      expect(
        viDict[key].trim().length,
        `Referenced key '${key}' is empty in vi.ts`
      ).toBeGreaterThan(0);
      expect(enDict[key], `Referenced key '${key}' missing in en.ts`).toBeDefined();
      expect(
        enDict[key].trim().length,
        `Referenced key '${key}' is empty in en.ts`
      ).toBeGreaterThan(0);
    }
  });

  it("should contain all A6-01 bilingual keys and enforce TranslationKey compile gate (NP-01)", () => {
    const wave1AKeys: readonly TranslationKey[] = [
      "renamePlaceholder",
      "projectDescription",
      "projectDescriptionPlaceholder",
      "novelcrafterChapterScenesLabel",
      "failedDeleteGem",
      "failedSaveGem",
      "userUpdated",
      "user",
      "cancel",
      "close",
      "gemDeleteWarning",
      "expandCode",
      "collapseCode",
    ] as const;

    for (const key of wave1AKeys) {
      expect(viDict[key]?.trim().length, `Missing vi value for ${key}`).toBeGreaterThan(0);
      expect(enDict[key]?.trim().length, `Missing en value for ${key}`).toBeGreaterThan(0);
    }

    const strictT = (key: TranslationKey): string => enDict[key];
    // @ts-expect-error invalid key must be rejected by TranslationKey
    expect(strictT("invalidNonExistentWave1AKey")).toBeUndefined();
  });

  it("should contain all Wave 3 bilingual keys symmetrically in vi and en (A6-05, A6-10, A6-13, A6-15)", () => {
    const wave3Keys: readonly TranslationKey[] = [
      "galleryNoFavorites",
      "galleryShowAllImages",
      "readOnly",
      "noInstructions",
      "noCustomInstructions",
      "personaPreviewEmojisOn",
      "personaPreviewEmojisOff",
      "personaPreviewHeadersOff",
      "iconPickerEmojis",
      "compareSliderLabel",
      "compareVs",
      "breadcrumbAria",
    ] as const;

    for (const key of wave3Keys) {
      expect(viDict[key]?.trim().length, `Missing vi value for ${key}`).toBeGreaterThan(0);
      expect(enDict[key]?.trim().length, `Missing en value for ${key}`).toBeGreaterThan(0);
    }
  });

  it("should enforce canonical audited Vietnamese terminology across vi.ts", () => {
    expect(viDict.userRank).toBe("Hạng tài khoản");
    expect(viDict.studioModeUpscale).toBe("Nâng độ phân giải");
    expect(viDict.studioLayerOpacity).toBe("Độ mờ đục");
    expect(viDict.novelcrafterPromptStudioPresetLabel).toBe("Preset");
    expect(viDict.novelcrafterPromptStudioPresetMenuBtn).toBe("Preset: {preset}");
    expect(viDict.novelcrafterCodexFieldTags).toBe("Nhãn phân loại");
    expect(viDict.ncWorkshopMentionEmpty).toContain("thẻ Codex");
    expect(viDict.projectEmbeddingModel).toBe("Model Embedding");
    expect(viDict.thinking).toBe("Đang suy luận...");
    expect(viDict.chatHeaderMore).toBe("Tùy chọn cuộc trò chuyện");
    expect(viDict.novelcrafterPromptStudioActionsAria).toBe("Công cụ AI");
  });

  it("NP-01: should contain zero banned Vietnamese calques, slang, coined terms, or consistency regressions", () => {
    const bannedPatterns: ReadonlyArray<{ regex: RegExp; label: string }> = [
      { regex: /Xếp hạng/iu, label: "Xếp hạng (use Hạng tài khoản)" },
      { regex: /Phóng nét/iu, label: "Phóng nét (use Nâng độ phân giải)" },
      { regex: /Nhịp cảnh/iu, label: "Nhịp cảnh (use Phân cảnh)" },
      { regex: /Bộ mẫu/iu, label: "Bộ mẫu (use Preset)" },
      { regex: /bộ Preset/iu, label: "bộ Preset (use Preset)" },
      { regex: /\bpreset\b/, label: "lowercase preset (use Preset)" },
      { regex: /Vui lòng/iu, label: "Vui lòng (use Hãy)" },
      { regex: /hàng ngày/iu, label: "hàng ngày (use hằng ngày)" },
      { regex: /nhảy (?:tới|về|sang|nhanh)/iu, label: "nhảy tới/về/sang/nhanh" },
      { regex: /đẩy (?:sang|vào|thẳng)/iu, label: "đẩy sang/vào/thẳng" },
      { regex: /cuộn máy đánh chữ/iu, label: "cuộn máy đánh chữ" },
      { regex: /mở mắt/iu, label: "mở mắt" },
      { regex: /nhà Claude/iu, label: "nhà Claude" },
      { regex: /Đã chép/iu, label: "Đã chép (use Đã sao chép)" },
      { regex: /thẻ lịch sử/iu, label: "thẻ lịch sử (use thẻ kết quả AI)" },
      { regex: /mục Codex/iu, label: "mục Codex (use thẻ Codex)" },
      { regex: /30p\b/iu, label: "30p (use 30 phút)" },
      { regex: /vd:/, label: "lowercase vd: (use VD:)" },
      { regex: /(?<![\p{L}\p{N}_])soi(?![\p{L}\p{N}_])/iu, label: "colloquial soi" },
      { regex: /hội thoại/iu, label: "hội thoại" },
      { regex: /đoạn chat/iu, label: "đoạn chat (use cuộc trò chuyện)" },
      { regex: /mục (?:từ|khỏi) thùng rác/iu, label: "missing determiner mục này" },
      {
        regex: /Đã (?:cập nhật|tạo ảnh|phân tích|dựng|viết|tóm tắt) xong/iu,
        label: "redundant xong after Đã ...",
      },
      {
        regex: /Đã (?:nâng độ phân giải|phóng nét) hoàn tất/iu,
        label: "redundant hoàn tất after Đã ...",
      },
      { regex: /Đã nhập .+ thành công/iu, label: "redundant thành công after Đã nhập" },
    ];

    const violations: string[] = [];
    for (const [key, value] of Object.entries(viDict)) {
      const stripped = value.replace(/\{\{?[a-zA-Z0-9_]+\}?\}/g, "");
      for (const { regex, label } of bannedPatterns) {
        if (regex.test(stripped)) {
          violations.push(`${key}: matched ${label} in "${value}"`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("NP-02: should keep 100% interpolation placeholder parity between en and vi dictionaries", () => {
    const placeholderRegex = /\{\{[a-zA-Z0-9_]+\}\}|\{[a-zA-Z0-9_]+\}/g;
    const mismatches: string[] = [];

    for (const key of Object.keys(enDict) as TranslationKey[]) {
      const enVars = (enDict[key].match(placeholderRegex) ?? []).sort();
      const viVars = (viDict[key].match(placeholderRegex) ?? []).sort();
      if (enVars.join(",") !== viVars.join(",")) {
        mismatches.push(`${key}: en=[${enVars.join(",")}] vs vi=[${viVars.join(",")}]`);
      }
    }

    expect(mismatches).toEqual([]);
  });
});
