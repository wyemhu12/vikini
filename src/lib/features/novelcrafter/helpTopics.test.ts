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
  });
});
