// /lib/features/novelcrafter/helpTopics.ts
// Type-safe catalog of 44 Novelcrafter contextual help topics with VI/EN parity & glossary validation (Phase 5).

import type { TranslationKey } from "@/lib/utils/translations";
import { isPromptActionKey, type NovelcrafterPromptActionKey } from "./promptActions";
import type { NovelcrafterActionMode, NovelcrafterBibleTarget } from "./types";

export type NovelcrafterHelpTopicGroup =
  | "writing"
  | "sidepanes"
  | "outline"
  | "matrix"
  | "bible_codex"
  | "settings_publish";

export const NOVELCRAFTER_HELP_TOPIC_IDS = [
  // writing (15)
  "draft_chapter",
  "write_continue",
  "feedback_ai",
  "brainstorm",
  "quick_check",
  "format_menu",
  "typography",
  "scene_beats_inline",
  "chapter_beats_card",
  "snapshots",
  "find_replace",
  "goals_sprint",
  "focus_mode",
  "selection_bubble",
  "inline_ai_diff",
  // sidepanes (5)
  "chapter_navigator",
  "history_cards",
  "freeform_composer",
  "workshop_chat",
  "workshop_context",
  // outline (3)
  "outline_board",
  "outline_chapter_detail",
  "outline_ai_context",
  // matrix (2)
  "plot_matrix",
  "plot_matrix_cell",
  // bible_codex (11)
  "bible_braindump",
  "bible_genre",
  "bible_style",
  "bible_synopsis",
  "bible_outline",
  "codex_overview",
  "codex_auto_extract",
  "codex_always_include",
  "codex_relations",
  "codex_private_notes",
  "codex_progressions",
  // settings_publish (8)
  "export_backup",
  "ai_inheritance",
  "prompt_inspector",
  "prompt_studio_directive",
  "prompt_studio_context",
  "prompt_studio_presets",
  "prompt_studio_xml_preview",
  "prompt_studio_test_run",
] as const;

export type NovelcrafterHelpTopicId = (typeof NOVELCRAFTER_HELP_TOPIC_IDS)[number];

export interface HelpPromptContext {
  readonly actionKey: NovelcrafterPromptActionKey;
  readonly actionMode?: NovelcrafterActionMode;
  readonly bibleTarget?: NovelcrafterBibleTarget;
}

export interface NovelcrafterHelpTopic {
  readonly id: NovelcrafterHelpTopicId;
  readonly group: NovelcrafterHelpTopicGroup;
  readonly titleKey: TranslationKey;
  readonly summaryKey: TranslationKey;
  readonly howToUseKey: TranslationKey;
  readonly shortcut?: string;
  readonly defaultPromptContext?: HelpPromptContext;
}

export interface HelpTopicsValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

function topicEntry(
  id: NovelcrafterHelpTopicId,
  group: NovelcrafterHelpTopicGroup,
  titleKey: TranslationKey,
  summaryKey: TranslationKey,
  howToUseKey: TranslationKey,
  shortcut?: string,
  defaultPromptContext?: HelpPromptContext
): NovelcrafterHelpTopic {
  return {
    id,
    group,
    titleKey,
    summaryKey,
    howToUseKey,
    ...(shortcut ? { shortcut } : {}),
    ...(defaultPromptContext ? { defaultPromptContext } : {}),
  };
}

export const NOVELCRAFTER_HELP_TOPICS: Readonly<
  Record<NovelcrafterHelpTopicId, NovelcrafterHelpTopic>
> = {
  // writing (15)
  draft_chapter: topicEntry(
    "draft_chapter",
    "writing",
    "ncHelpDraftChapterTitle",
    "ncHelpDraftChapterSummary",
    "ncHelpDraftChapterHowTo",
    undefined,
    { actionKey: "bible:draft", actionMode: "generate", bibleTarget: "draft" }
  ),
  write_continue: topicEntry(
    "write_continue",
    "writing",
    "ncHelpWriteContinueTitle",
    "ncHelpWriteContinueSummary",
    "ncHelpWriteContinueHowTo",
    undefined,
    { actionKey: "write:auto" }
  ),
  feedback_ai: topicEntry(
    "feedback_ai",
    "writing",
    "ncHelpFeedbackAiTitle",
    "ncHelpFeedbackAiSummary",
    "ncHelpFeedbackAiHowTo",
    undefined,
    { actionKey: "feedback:developmental" }
  ),
  brainstorm: topicEntry(
    "brainstorm",
    "writing",
    "ncHelpBrainstormTitle",
    "ncHelpBrainstormSummary",
    "ncHelpBrainstormHowTo",
    undefined,
    { actionKey: "brainstorm:plot_twists" }
  ),
  quick_check: topicEntry(
    "quick_check",
    "writing",
    "ncHelpQuickCheckTitle",
    "ncHelpQuickCheckSummary",
    "ncHelpQuickCheckHowTo"
  ),
  format_menu: topicEntry(
    "format_menu",
    "writing",
    "ncHelpFormatMenuTitle",
    "ncHelpFormatMenuSummary",
    "ncHelpFormatMenuHowTo"
  ),
  typography: topicEntry(
    "typography",
    "writing",
    "ncHelpTypographyTitle",
    "ncHelpTypographySummary",
    "ncHelpTypographyHowTo"
  ),
  scene_beats_inline: topicEntry(
    "scene_beats_inline",
    "writing",
    "ncHelpSceneBeatsInlineTitle",
    "ncHelpSceneBeatsInlineSummary",
    "ncHelpSceneBeatsInlineHowTo",
    "/ · Ctrl+Enter"
  ),
  chapter_beats_card: topicEntry(
    "chapter_beats_card",
    "writing",
    "ncHelpChapterBeatsCardTitle",
    "ncHelpChapterBeatsCardSummary",
    "ncHelpChapterBeatsCardHowTo",
    undefined,
    { actionKey: "bible:scenes", actionMode: "generate", bibleTarget: "scenes" }
  ),
  snapshots: topicEntry(
    "snapshots",
    "writing",
    "ncHelpSnapshotsTitle",
    "ncHelpSnapshotsSummary",
    "ncHelpSnapshotsHowTo"
  ),
  find_replace: topicEntry(
    "find_replace",
    "writing",
    "ncHelpFindReplaceTitle",
    "ncHelpFindReplaceSummary",
    "ncHelpFindReplaceHowTo",
    "Ctrl+F / Ctrl+Shift+H"
  ),
  goals_sprint: topicEntry(
    "goals_sprint",
    "writing",
    "ncHelpGoalsSprintTitle",
    "ncHelpGoalsSprintSummary",
    "ncHelpGoalsSprintHowTo"
  ),
  focus_mode: topicEntry(
    "focus_mode",
    "writing",
    "ncHelpFocusModeTitle",
    "ncHelpFocusModeSummary",
    "ncHelpFocusModeHowTo",
    "Ctrl+Shift+F"
  ),
  selection_bubble: topicEntry(
    "selection_bubble",
    "writing",
    "ncHelpSelectionBubbleTitle",
    "ncHelpSelectionBubbleSummary",
    "ncHelpSelectionBubbleHowTo",
    "Ctrl+K",
    { actionKey: "rewrite:rephrase" }
  ),
  inline_ai_diff: topicEntry(
    "inline_ai_diff",
    "writing",
    "ncHelpInlineAiDiffTitle",
    "ncHelpInlineAiDiffSummary",
    "ncHelpInlineAiDiffHowTo",
    "Tab / Esc"
  ),

  // sidepanes (5)
  chapter_navigator: topicEntry(
    "chapter_navigator",
    "sidepanes",
    "ncHelpChapterNavigatorTitle",
    "ncHelpChapterNavigatorSummary",
    "ncHelpChapterNavigatorHowTo"
  ),
  history_cards: topicEntry(
    "history_cards",
    "sidepanes",
    "ncHelpHistoryCardsTitle",
    "ncHelpHistoryCardsSummary",
    "ncHelpHistoryCardsHowTo"
  ),
  freeform_composer: topicEntry(
    "freeform_composer",
    "sidepanes",
    "ncHelpFreeformComposerTitle",
    "ncHelpFreeformComposerSummary",
    "ncHelpFreeformComposerHowTo",
    undefined,
    { actionKey: "write:guided" }
  ),
  workshop_chat: topicEntry(
    "workshop_chat",
    "sidepanes",
    "ncHelpWorkshopChatTitle",
    "ncHelpWorkshopChatSummary",
    "ncHelpWorkshopChatHowTo"
  ),
  workshop_context: topicEntry(
    "workshop_context",
    "sidepanes",
    "ncHelpWorkshopContextTitle",
    "ncHelpWorkshopContextSummary",
    "ncHelpWorkshopContextHowTo"
  ),

  // outline (3)
  outline_board: topicEntry(
    "outline_board",
    "outline",
    "ncHelpOutlineBoardTitle",
    "ncHelpOutlineBoardSummary",
    "ncHelpOutlineBoardHowTo"
  ),
  outline_chapter_detail: topicEntry(
    "outline_chapter_detail",
    "outline",
    "ncHelpOutlineChapterDetailTitle",
    "ncHelpOutlineChapterDetailSummary",
    "ncHelpOutlineChapterDetailHowTo"
  ),
  outline_ai_context: topicEntry(
    "outline_ai_context",
    "outline",
    "ncHelpOutlineAiContextTitle",
    "ncHelpOutlineAiContextSummary",
    "ncHelpOutlineAiContextHowTo"
  ),

  // matrix (2)
  plot_matrix: topicEntry(
    "plot_matrix",
    "matrix",
    "ncHelpPlotMatrixTitle",
    "ncHelpPlotMatrixSummary",
    "ncHelpPlotMatrixHowTo"
  ),
  plot_matrix_cell: topicEntry(
    "plot_matrix_cell",
    "matrix",
    "ncHelpPlotMatrixCellTitle",
    "ncHelpPlotMatrixCellSummary",
    "ncHelpPlotMatrixCellHowTo"
  ),

  // bible_codex (11)
  bible_braindump: topicEntry(
    "bible_braindump",
    "bible_codex",
    "ncHelpBibleBraindumpTitle",
    "ncHelpBibleBraindumpSummary",
    "ncHelpBibleBraindumpHowTo"
  ),
  bible_genre: topicEntry(
    "bible_genre",
    "bible_codex",
    "ncHelpBibleGenreTitle",
    "ncHelpBibleGenreSummary",
    "ncHelpBibleGenreHowTo"
  ),
  bible_style: topicEntry(
    "bible_style",
    "bible_codex",
    "ncHelpBibleStyleTitle",
    "ncHelpBibleStyleSummary",
    "ncHelpBibleStyleHowTo"
  ),
  bible_synopsis: topicEntry(
    "bible_synopsis",
    "bible_codex",
    "ncHelpBibleSynopsisTitle",
    "ncHelpBibleSynopsisSummary",
    "ncHelpBibleSynopsisHowTo",
    undefined,
    { actionKey: "bible:synopsis", actionMode: "generate", bibleTarget: "synopsis" }
  ),
  bible_outline: topicEntry(
    "bible_outline",
    "bible_codex",
    "ncHelpBibleOutlineTitle",
    "ncHelpBibleOutlineSummary",
    "ncHelpBibleOutlineHowTo",
    undefined,
    { actionKey: "bible:outline", actionMode: "generate", bibleTarget: "outline" }
  ),
  codex_overview: topicEntry(
    "codex_overview",
    "bible_codex",
    "ncHelpCodexOverviewTitle",
    "ncHelpCodexOverviewSummary",
    "ncHelpCodexOverviewHowTo"
  ),
  codex_auto_extract: topicEntry(
    "codex_auto_extract",
    "bible_codex",
    "ncHelpCodexAutoExtractTitle",
    "ncHelpCodexAutoExtractSummary",
    "ncHelpCodexAutoExtractHowTo"
  ),
  codex_always_include: topicEntry(
    "codex_always_include",
    "bible_codex",
    "ncHelpCodexAlwaysIncludeTitle",
    "ncHelpCodexAlwaysIncludeSummary",
    "ncHelpCodexAlwaysIncludeHowTo"
  ),
  codex_relations: topicEntry(
    "codex_relations",
    "bible_codex",
    "ncHelpCodexRelationsTitle",
    "ncHelpCodexRelationsSummary",
    "ncHelpCodexRelationsHowTo"
  ),
  codex_private_notes: topicEntry(
    "codex_private_notes",
    "bible_codex",
    "ncHelpCodexPrivateNotesTitle",
    "ncHelpCodexPrivateNotesSummary",
    "ncHelpCodexPrivateNotesHowTo"
  ),
  codex_progressions: topicEntry(
    "codex_progressions",
    "bible_codex",
    "ncHelpCodexProgressionsTitle",
    "ncHelpCodexProgressionsSummary",
    "ncHelpCodexProgressionsHowTo"
  ),

  // settings_publish (8)
  export_backup: topicEntry(
    "export_backup",
    "settings_publish",
    "ncHelpExportBackupTitle",
    "ncHelpExportBackupSummary",
    "ncHelpExportBackupHowTo"
  ),
  ai_inheritance: topicEntry(
    "ai_inheritance",
    "settings_publish",
    "ncHelpAiInheritanceTitle",
    "ncHelpAiInheritanceSummary",
    "ncHelpAiInheritanceHowTo"
  ),
  prompt_inspector: topicEntry(
    "prompt_inspector",
    "settings_publish",
    "ncHelpPromptInspectorTitle",
    "ncHelpPromptInspectorSummary",
    "ncHelpPromptInspectorHowTo"
  ),
  prompt_studio_directive: topicEntry(
    "prompt_studio_directive",
    "settings_publish",
    "ncHelpPromptStudioDirectiveTitle",
    "ncHelpPromptStudioDirectiveSummary",
    "ncHelpPromptStudioDirectiveHowTo"
  ),
  prompt_studio_context: topicEntry(
    "prompt_studio_context",
    "settings_publish",
    "ncHelpPromptStudioContextTitle",
    "ncHelpPromptStudioContextSummary",
    "ncHelpPromptStudioContextHowTo"
  ),
  prompt_studio_presets: topicEntry(
    "prompt_studio_presets",
    "settings_publish",
    "ncHelpPromptStudioPresetsTitle",
    "ncHelpPromptStudioPresetsSummary",
    "ncHelpPromptStudioPresetsHowTo"
  ),
  prompt_studio_xml_preview: topicEntry(
    "prompt_studio_xml_preview",
    "settings_publish",
    "ncHelpPromptStudioXmlPreviewTitle",
    "ncHelpPromptStudioXmlPreviewSummary",
    "ncHelpPromptStudioXmlPreviewHowTo"
  ),
  prompt_studio_test_run: topicEntry(
    "prompt_studio_test_run",
    "settings_publish",
    "ncHelpPromptStudioTestRunTitle",
    "ncHelpPromptStudioTestRunSummary",
    "ncHelpPromptStudioTestRunHowTo"
  ),
};

export function getNovelcrafterHelpTopic(id: NovelcrafterHelpTopicId): NovelcrafterHelpTopic {
  return NOVELCRAFTER_HELP_TOPICS[id];
}

export function listNovelcrafterHelpTopicsByGroup(
  group: NovelcrafterHelpTopicGroup
): readonly NovelcrafterHelpTopic[] {
  return NOVELCRAFTER_HELP_TOPIC_IDS.map((id) => NOVELCRAFTER_HELP_TOPICS[id]).filter(
    (topic) => topic.group === group
  );
}

const BANNED_VI_PATTERNS: ReadonlyArray<{ regex: RegExp; label: string }> = [
  { regex: /Huỷ/u, label: "Huỷ (must be Hủy)" },
  { regex: /Mô hình/iu, label: "Mô hình (must be Model)" },
  {
    regex: /cơ sở kiến thức|cơ sở tri thức/iu,
    label: "cơ sở kiến/tri thức (must be Kho kiến thức)",
  },
  {
    regex: /(?<![\p{L}\p{N}_])(?:mượt mà|mạnh mẽ|toàn diện)(?![\p{L}\p{N}_])/iu,
    label: "STE-lite banned VI fluff",
  },
  { regex: /Nhịp cảnh/iu, label: "Nhịp cảnh (must be Phân cảnh)" },
  { regex: /cuộn máy đánh chữ/iu, label: "cuộn máy đánh chữ (awkward calque)" },
  { regex: /mở mắt/iu, label: "mở mắt (colloquial idiom)" },
  { regex: /Phóng nét/iu, label: "Phóng nét (must be Nâng độ phân giải)" },
  { regex: /Bộ mẫu/iu, label: "Bộ mẫu (must be Preset)" },
  { regex: /Vui lòng/iu, label: "Vui lòng (must be Hãy)" },
];

const BANNED_EN_PATTERNS: ReadonlyArray<{ regex: RegExp; label: string }> = [
  { regex: /\bseamlessly\b|\brobust\b|\bcrucial\b/i, label: "STE-lite banned EN fluff" },
];

export function validateHelpTopicsCatalog(
  topics: Readonly<Record<string, Omit<NovelcrafterHelpTopic, "id"> & { id: string }>>,
  viDict: Readonly<Record<string, string>>,
  enDict: Readonly<Record<string, string>>
): HelpTopicsValidationResult {
  const errors: string[] = [];
  const usedKeys = new Map<string, string>();

  for (const expectedId of NOVELCRAFTER_HELP_TOPIC_IDS) {
    if (!topics[expectedId]) {
      errors.push(`Missing catalog entry for topicId: ${expectedId}`);
    }
  }

  for (const [entryKey, topic] of Object.entries(topics)) {
    if (topic.id !== entryKey) {
      errors.push(`Topic ${entryKey} has mismatched id "${topic.id}"`);
    }
    if (topic.defaultPromptContext && !isPromptActionKey(topic.defaultPromptContext.actionKey)) {
      errors.push(
        `Invalid defaultPromptContext.actionKey "${String(topic.defaultPromptContext.actionKey)}" on ${topic.id}`
      );
    }
    const keyFields = [
      ["titleKey", topic.titleKey],
      ["summaryKey", topic.summaryKey],
      ["howToUseKey", topic.howToUseKey],
    ] as const;

    for (const [fieldName, trKey] of keyFields) {
      const prevOwner = usedKeys.get(trKey);
      if (prevOwner) {
        errors.push(
          `Duplicate translation key "${trKey}" on ${topic.id}.${fieldName} (already used by ${prevOwner})`
        );
      } else {
        usedKeys.set(trKey, `${topic.id}.${fieldName}`);
      }

      const viVal = viDict[trKey];
      const enVal = enDict[trKey];
      if (typeof viVal !== "string" || !viVal.trim()) {
        errors.push(`Missing or empty VI value for ${topic.id}.${fieldName} (${trKey})`);
      } else {
        for (const rule of BANNED_VI_PATTERNS) {
          if (rule.regex.test(viVal)) {
            errors.push(`VI violation (${rule.label}) in ${topic.id}.${fieldName} (${trKey})`);
          }
        }
      }

      if (typeof enVal !== "string" || !enVal.trim()) {
        errors.push(`Missing or empty EN value for ${topic.id}.${fieldName} (${trKey})`);
      } else {
        for (const rule of BANNED_EN_PATTERNS) {
          if (rule.regex.test(enVal)) {
            errors.push(`EN violation (${rule.label}) in ${topic.id}.${fieldName} (${trKey})`);
          }
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
  };
}
