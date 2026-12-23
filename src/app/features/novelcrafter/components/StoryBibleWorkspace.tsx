// /app/features/novelcrafter/components/StoryBibleWorkspace.tsx
"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import { Loader2, Square } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { countWrittenChapters } from "@/lib/features/novelcrafter/writtenChaptersContext";
import {
  NOVELCRAFTER_POV_OPTIONS,
  NOVELCRAFTER_STYLE_MODES,
  NOVELCRAFTER_TENSE_OPTIONS,
  type NovelcrafterActionMode,
  type NovelcrafterChapter,
  type NovelcrafterPovOption,
  type NovelcrafterTenseOption,
  type StoryBible,
} from "@/lib/features/novelcrafter/types";
import { countChapterWords } from "@/lib/features/novelcrafter/draftStorage";
import type { TriggerNovelcrafterStreamParams } from "../hooks/useNovelcrafterStream";
import type { NovelcrafterBibleSectionId } from "./NovelcrafterLeftNavigator";
import StoryBibleSectionCard, { type BibleAiSection } from "./StoryBibleSectionCard";
import { StoryBibleOutlineItemsList } from "./StoryBibleStructuredCards";
import StoryBibleTocSidebar, { isBibleSectionVisibleToAi } from "./StoryBibleTocSidebar";
import UnifiedCodexWorkspace from "./UnifiedCodexWorkspace";
import {
  ALL_BIBLE_SECTIONS,
  BIBLE_TEXTAREA_CLS,
  createAllBibleSectionsOpenState,
  POV_LABELS,
  STYLE_MODE_LABELS,
  TENSE_LABELS,
  VISIBILITY_PROP_BY_SECTION,
} from "./storyBibleWorkspaceConfig";

export interface StoryBibleWorkspaceProps {
  storyBible: StoryBible;
  onUpdateStoryBible: (patch: Partial<StoryBible>) => void;
  chapters?: readonly NovelcrafterChapter[];
  activeChapterId?: string;
  conversationId?: string | null;
  selectedModel?: string;
  ensureActiveStory?: () => Promise<string | null>;
  onOpenChapter?: (chapterId: string) => void;
  activeSection?: NovelcrafterBibleSectionId;
  jumpRequest?: {
    section: NovelcrafterBibleSectionId;
    entityId?: string | null;
    nonce: number;
  } | null;
  embedded?: boolean;
  onClose?: () => void;
  isStreaming: boolean;
  isLoadLocked?: boolean;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  onStopStream?: () => void;
  onSendOutlineToChapterScenes?: (beats: string) => void;
}

export default function StoryBibleWorkspace({
  storyBible,
  onUpdateStoryBible,
  chapters = [],
  activeChapterId,
  conversationId = null,
  selectedModel = "gemini-2.5-flash",
  ensureActiveStory,
  onOpenChapter,
  activeSection,
  jumpRequest,
  embedded = false,
  onClose,
  isStreaming,
  isLoadLocked = false,
  onTriggerStream,
  onStopStream,
  onSendOutlineToChapterScenes,
}: StoryBibleWorkspaceProps) {
  const { t } = useLanguage();
  const povSelectId = useId();
  const tenseSelectId = useId();
  const sectionHeadingLevel: 2 | 3 = 3;
  const aiDisabled = isStreaming || Boolean(isLoadLocked);
  const activeBibleTarget = useNovelcrafterStreamStore((s) =>
    s.isStreaming && s.streamingMeta?.feature === "bible"
      ? (s.streamingMeta.bibleTarget ?? null)
      : null
  );
  const activeBibleActionMode = useNovelcrafterStreamStore((s) =>
    s.isStreaming && s.streamingMeta?.feature === "bible"
      ? (s.streamingMeta.actionMode ?? null)
      : null
  );
  const activeStreamLabel = useNovelcrafterStreamStore((s) =>
    s.isStreaming ? (s.streamingMeta?.subLabel ?? null) : null
  );
  const writtenChaptersCount = useMemo(() => countWrittenChapters(chapters), [chapters]);
  const [currentSection, setCurrentSection] = useState<NovelcrafterBibleSectionId>(
    activeSection ?? "braindump"
  );
  const [openSections, setOpenSections] = useState<Record<NovelcrafterBibleSectionId, boolean>>(
    () => createAllBibleSectionsOpenState(true)
  );

  useEffect(() => {
    if (activeBibleTarget === "synopsis" || activeBibleTarget === "outline") {
      setOpenSections((prev) =>
        prev[activeBibleTarget] ? prev : { ...prev, [activeBibleTarget]: true }
      );
    }
  }, [activeBibleTarget]);

  const scrollToSection = (target: NovelcrafterBibleSectionId) => {
    setCurrentSection(target);
    setOpenSections((prev) => ({ ...prev, [target]: true }));
    setTimeout(() => {
      const el = document.getElementById(`bible-section-${target}`);
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  };

  useEffect(() => {
    if (!jumpRequest?.section) return;
    scrollToSection(jumpRequest.section);
  }, [jumpRequest]);

  const toggleSection = (id: NovelcrafterBibleSectionId) =>
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));

  const toggleExpandAll = () =>
    setOpenSections(
      createAllBibleSectionsOpenState(!ALL_BIBLE_SECTIONS.every((s) => openSections[s]))
    );

  const sectionCardCommon = (id: NovelcrafterBibleSectionId) => {
    const vis = isBibleSectionVisibleToAi(storyBible, id);
    const prop = VISIBILITY_PROP_BY_SECTION[id];
    return {
      id,
      isOpen: openSections[id],
      onToggle: () => toggleSection(id),
      visibleToAi: vis,
      onToggleVisibleToAi: () => onUpdateStoryBible({ [prop]: !vis } as Partial<StoryBible>),
      headingLevel: sectionHeadingLevel,
    };
  };

  const handleRunAi = (
    target: BibleAiSection,
    mode: NovelcrafterActionMode,
    label: string,
    customInstruction?: string
  ) => {
    if (aiDisabled) return;
    void onTriggerStream({
      feature: "bible",
      bibleTarget: target,
      actionMode: mode,
      subLabel: label,
      customInstruction: customInstruction || "",
    });
  };

  const povOptions = NOVELCRAFTER_POV_OPTIONS.map((pov) => (
    <option key={pov} value={pov} className="bg-(--raised)">
      {t(POV_LABELS[pov])}
    </option>
  ));
  const tenseOptions = NOVELCRAFTER_TENSE_OPTIONS.map((tense) => (
    <option key={tense} value={tense} className="bg-(--raised)">
      {t(TENSE_LABELS[tense])}
    </option>
  ));

  const sectionsContent = (
    <div className={cn("space-y-4", embedded ? "w-full" : "max-w-[980px] mx-auto")}>
      <StoryBibleSectionCard
        {...sectionCardCommon("braindump")}
        titleKey="novelcrafterBraindumpLabel"
        subtitleKey="novelcrafterBraindumpDesc"
        wordCount={countChapterWords(storyBible.braindump)}
        helpTopicId="bible_braindump"
      >
        <textarea
          rows={4}
          value={storyBible.braindump}
          onChange={(e) => onUpdateStoryBible({ braindump: e.target.value })}
          placeholder={t("novelcrafterBraindumpPlaceholder")}
          aria-label={t("novelcrafterBraindumpLabel")}
          className={BIBLE_TEXTAREA_CLS}
        />
      </StoryBibleSectionCard>

      <StoryBibleSectionCard
        {...sectionCardCommon("genre")}
        titleKey="novelcrafterGenreLabel"
        subtitleKey="novelcrafterGenreDesc"
        helpTopicId="bible_genre"
      >
        <input
          type="text"
          value={storyBible.genre}
          onChange={(e) => onUpdateStoryBible({ genre: e.target.value })}
          placeholder={t("novelcrafterGenrePlaceholder")}
          aria-label={t("novelcrafterGenreLabel")}
          className="w-full h-10 rounded-xl border border-(--line) bg-(--surface) px-4 text-xs md:text-sm text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
        />
      </StoryBibleSectionCard>

      <StoryBibleSectionCard
        {...sectionCardCommon("style")}
        titleKey="novelcrafterStyleLabel"
        subtitleKey="novelcrafterStyleDesc"
        helpTopicId="bible_style"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {NOVELCRAFTER_STYLE_MODES.map((mode) => {
              const active = storyBible.styleMode === mode;
              const meta = STYLE_MODE_LABELS[mode];
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateStoryBible({ styleMode: mode })}
                  aria-pressed={active}
                  className={cn(
                    "text-left p-3 rounded-xl border transition-[background-color,border-color,color] flex flex-col justify-between gap-1",
                    active
                      ? "bg-(--soft) border-(--accent) text-(--accent)"
                      : "bg-(--surface) border-(--line) text-(--text) hover:border-(--muted)"
                  )}
                >
                  <span className="text-xs font-semibold">{t(meta.title)}</span>
                  <span className="text-xs text-(--muted) leading-tight">{t(meta.desc)}</span>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor={povSelectId} className="text-xs font-medium text-(--muted)">
                {t("novelcrafterPovLabel")}
              </label>
              <select
                id={povSelectId}
                value={storyBible.pov}
                onChange={(e) =>
                  onUpdateStoryBible({ pov: e.target.value as NovelcrafterPovOption })
                }
                className="w-full h-9 rounded-xl border border-(--line) bg-(--surface) px-3 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                {povOptions}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor={tenseSelectId} className="text-xs font-medium text-(--muted)">
                {t("novelcrafterTenseLabel")}
              </label>
              <select
                id={tenseSelectId}
                value={storyBible.tense}
                onChange={(e) =>
                  onUpdateStoryBible({ tense: e.target.value as NovelcrafterTenseOption })
                }
                className="w-full h-9 rounded-xl border border-(--line) bg-(--surface) px-3 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                {tenseOptions}
              </select>
            </div>
          </div>
          <textarea
            rows={3}
            value={storyBible.style}
            onChange={(e) => onUpdateStoryBible({ style: e.target.value })}
            placeholder={t("novelcrafterStyleCustomPlaceholder")}
            aria-label={t("novelcrafterStyleCustomPlaceholder")}
            className={BIBLE_TEXTAREA_CLS}
          />
        </div>
      </StoryBibleSectionCard>

      <StoryBibleSectionCard
        {...sectionCardCommon("synopsis")}
        titleKey="novelcrafterSynopsisLabel"
        subtitleKey="novelcrafterSynopsisDesc"
        wordCount={countChapterWords(storyBible.synopsis)}
        aiTarget="synopsis"
        isStreaming={aiDisabled}
        isActiveSectionStreaming={activeBibleTarget === "synopsis"}
        activeActionMode={activeBibleTarget === "synopsis" ? activeBibleActionMode : null}
        writtenChaptersCount={writtenChaptersCount}
        onStopStream={onStopStream}
        onRunAiAction={handleRunAi}
        helpTopicId="bible_synopsis"
      >
        <textarea
          rows={5}
          value={storyBible.synopsis}
          readOnly={activeBibleTarget === "synopsis"}
          aria-busy={activeBibleTarget === "synopsis" || undefined}
          onChange={(e) => onUpdateStoryBible({ synopsis: e.target.value })}
          placeholder={t("novelcrafterSynopsisPlaceholder")}
          aria-label={t("novelcrafterSynopsisLabel")}
          className={BIBLE_TEXTAREA_CLS}
        />
      </StoryBibleSectionCard>

      <StoryBibleSectionCard
        {...sectionCardCommon("outline")}
        titleKey="novelcrafterOutlineLabel"
        subtitleKey="novelcrafterOutlineDesc"
        wordCount={countChapterWords(storyBible.outline)}
        aiTarget="outline"
        isStreaming={aiDisabled}
        isActiveSectionStreaming={activeBibleTarget === "outline"}
        activeActionMode={activeBibleTarget === "outline" ? activeBibleActionMode : null}
        writtenChaptersCount={writtenChaptersCount}
        onStopStream={onStopStream}
        onRunAiAction={handleRunAi}
        helpTopicId="bible_outline"
      >
        <div className="space-y-3">
          <textarea
            rows={4}
            value={storyBible.outline}
            readOnly={activeBibleTarget === "outline"}
            aria-busy={activeBibleTarget === "outline" || undefined}
            onChange={(e) => onUpdateStoryBible({ outline: e.target.value })}
            placeholder={t("novelcrafterOutlinePlaceholder")}
            aria-label={t("novelcrafterOutlineLabel")}
            className={BIBLE_TEXTAREA_CLS}
          />
          <StoryBibleOutlineItemsList
            storyBible={storyBible}
            onUpdateStoryBible={onUpdateStoryBible}
            onSendToChapterScenes={onSendOutlineToChapterScenes}
          />
        </div>
      </StoryBibleSectionCard>

      <UnifiedCodexWorkspace
        storyBible={storyBible}
        chapters={chapters}
        activeChapterId={activeChapterId}
        conversationId={conversationId}
        selectedModel={selectedModel}
        ensureActiveStory={ensureActiveStory}
        initialSelectedEntryId={jumpRequest?.entityId ?? null}
        codexJumpNonce={jumpRequest?.nonce ?? 0}
        embedded={embedded}
        onUpdateStoryBible={onUpdateStoryBible}
        onOpenChapter={onOpenChapter}
      />
    </div>
  );

  if (embedded) {
    return <div className="w-full">{sectionsContent}</div>;
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden bg-(--bg)">
      <StoryBibleTocSidebar
        storyBible={storyBible}
        activeSection={currentSection}
        allExpanded={ALL_BIBLE_SECTIONS.every((s) => openSections[s])}
        onSelectSection={scrollToSection}
        onToggleExpandAll={toggleExpandAll}
        onClose={onClose}
      />
      <div className="flex-1 min-h-0 flex flex-col">
        {isStreaming && Boolean(onStopStream) && (
          <div
            data-testid="bible-pinned-streaming-banner"
            className="shrink-0 border-b border-(--accent)/30 bg-(--surface) px-4 md:px-8 py-2.5"
          >
            <div className="max-w-[980px] mx-auto flex items-center justify-between gap-2 text-xs font-medium text-(--accent)">
              <span className="inline-flex items-center gap-2 min-w-0">
                <Loader2
                  aria-hidden="true"
                  className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none shrink-0"
                />
                <span className="truncate">
                  {activeStreamLabel || t("novelcrafterBibleStreamingBanner")}
                </span>
              </span>
              <button
                type="button"
                onClick={onStopStream}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover) font-semibold shrink-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                <Square aria-hidden="true" className="w-3 h-3 fill-current" />
                <span>{t("stopBtn")}</span>
              </button>
            </div>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 py-6 custom-scrollbar">
          {sectionsContent}
        </div>
      </div>
    </div>
  );
}
