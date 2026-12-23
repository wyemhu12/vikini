// /lib/features/novelcrafter/helpTopics.test.ts
import { describe, expect, it } from "vitest";
import { translations } from "@/lib/utils/translations";
import {
  NOVELCRAFTER_HELP_TOPICS,
  NOVELCRAFTER_HELP_TOPIC_IDS,
  getNovelcrafterHelpTopic,
  listNovelcrafterHelpTopicsByGroup,
  validateHelpTopicsCatalog,
  type NovelcrafterHelpTopicGroup,
} from "./helpTopics";
import type { NovelcrafterPromptActionKey } from "./promptActions";

describe("helpTopics (Phase 5 TC-H01 & TC-H02)", () => {
  it("exposes 44 unique topic IDs across 6 feature groups with complete VI/EN parity & STE-lite compliance", () => {
    expect(NOVELCRAFTER_HELP_TOPIC_IDS).toHaveLength(44);
    expect(new Set(NOVELCRAFTER_HELP_TOPIC_IDS).size).toBe(44);

    const groups: NovelcrafterHelpTopicGroup[] = [
      "writing",
      "sidepanes",
      "outline",
      "matrix",
      "bible_codex",
      "settings_publish",
    ];
    for (const g of groups) {
      expect(listNovelcrafterHelpTopicsByGroup(g).length).toBeGreaterThanOrEqual(2);
    }

    expect(getNovelcrafterHelpTopic("inline_ai_diff").shortcut).toBe("Tab / Esc");
    expect(getNovelcrafterHelpTopic("find_replace").shortcut).toBe("Ctrl+F / Ctrl+Shift+H");

    const aiTopics = NOVELCRAFTER_HELP_TOPIC_IDS.map((id) => getNovelcrafterHelpTopic(id)).filter(
      (t) => Boolean(t.defaultPromptContext)
    );
    expect(aiTopics.map((t) => t.id)).toEqual([
      "draft_chapter",
      "write_continue",
      "feedback_ai",
      "brainstorm",
      "chapter_beats_card",
      "selection_bubble",
      "freeform_composer",
      "bible_synopsis",
      "bible_outline",
    ]);

    const res = validateHelpTopicsCatalog(
      NOVELCRAFTER_HELP_TOPICS,
      translations.vi,
      translations.en
    );
    expect(res).toEqual({ ok: true, errors: [] });
  });

  it("Negative Probes: rejects missing keys, empty strings, duplicate keys, and glossary/STE-lite violations", () => {
    const missingVi = { ...translations.vi } as Record<string, string>;
    delete missingVi.ncHelpDraftChapterTitle;
    const missingRes = validateHelpTopicsCatalog(
      NOVELCRAFTER_HELP_TOPICS,
      missingVi,
      translations.en
    );
    expect(missingRes.ok).toBe(false);
    expect(missingRes.errors.join("\n")).toContain("ncHelpDraftChapterTitle");

    const emptyVi = { ...translations.vi, ncHelpQuickCheckSummary: "   " };
    const emptyRes = validateHelpTopicsCatalog(NOVELCRAFTER_HELP_TOPICS, emptyVi, translations.en);
    expect(emptyRes.ok).toBe(false);
    expect(emptyRes.errors.join("\n")).toContain("ncHelpQuickCheckSummary");

    const glossaryVi = {
      ...translations.vi,
      ncHelpFocusModeHowTo: "Nhấn nút Huỷ để viết mượt mà hơn.",
    };
    const glossaryRes = validateHelpTopicsCatalog(
      NOVELCRAFTER_HELP_TOPICS,
      glossaryVi,
      translations.en
    );
    expect(glossaryRes.ok).toBe(false);
    expect(glossaryRes.errors.join("\n")).toContain("Huỷ");
    expect(glossaryRes.errors.join("\n")).toContain("fluff");

    const dupCatalog = {
      ...NOVELCRAFTER_HELP_TOPICS,
      brainstorm: {
        ...NOVELCRAFTER_HELP_TOPICS.brainstorm,
        summaryKey: NOVELCRAFTER_HELP_TOPICS.feedback_ai.summaryKey,
      },
    };
    const dupRes = validateHelpTopicsCatalog(dupCatalog, translations.vi, translations.en);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.errors.join("\n")).toContain("Duplicate translation key");

    const invalidCtxCatalog = {
      ...NOVELCRAFTER_HELP_TOPICS,
      draft_chapter: {
        ...NOVELCRAFTER_HELP_TOPICS.draft_chapter,
        defaultPromptContext: {
          actionKey: "write:nonexistent" as NovelcrafterPromptActionKey,
        },
      },
    };
    const invalidCtxRes = validateHelpTopicsCatalog(
      invalidCtxCatalog,
      translations.vi,
      translations.en
    );
    expect(invalidCtxRes.ok).toBe(false);
    expect(invalidCtxRes.errors.join("\n")).toContain("Invalid defaultPromptContext.actionKey");

    // NP-03: Newly added Vietnamese quality guards reject every audited regression phrase
    const regressionCases: ReadonlyArray<{ value: string; expectedLabel: string }> = [
      { value: "Chèn Nhịp cảnh vào chương.", expectedLabel: "Nhịp cảnh" },
      { value: "Bật cuộn máy đánh chữ.", expectedLabel: "cuộn máy đánh chữ" },
      { value: "Chỉ mở mắt khi cần hé lộ.", expectedLabel: "mở mắt" },
      { value: "Chế độ Phóng nét 4K.", expectedLabel: "Phóng nét" },
      { value: "Chọn Bộ mẫu chuẩn.", expectedLabel: "Bộ mẫu" },
      { value: "Vui lòng thử lại sau.", expectedLabel: "Vui lòng" },
    ];
    for (const { value, expectedLabel } of regressionCases) {
      const badVi = { ...translations.vi, ncHelpFocusModeHowTo: value };
      const badRes = validateHelpTopicsCatalog(NOVELCRAFTER_HELP_TOPICS, badVi, translations.en);
      expect(badRes.ok, `Expected rejection for "${value}"`).toBe(false);
      expect(badRes.errors.join("\n")).toContain(expectedLabel);
    }
  });
});
