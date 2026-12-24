// /app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx
"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, Search, Sparkles } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import {
  CODEX_CATEGORIES,
  MAX_CODEX_ENTRIES,
  type CodexCategory,
  type CodexEntry,
} from "@/lib/features/novelcrafter/codexSchemas";
import { getEffectiveCodexEntries } from "@/lib/features/novelcrafter/codexMigration";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import { useCodexAutoExtract } from "../hooks/useCodexAutoExtract";
import CodexAutoExtractModal from "./CodexAutoExtractModal";
import { CODEX_CATEGORY_META } from "./codexCategoryMeta";
import CodexEntryDetailPanel from "./CodexEntryDetailPanel";
import CodexEntryList from "./CodexEntryList";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

type CodexVisibilityFilter = "all" | "visible" | "hidden" | "always";

export interface UnifiedCodexWorkspaceProps {
  storyBible: StoryBible;
  chapters: readonly NovelcrafterChapter[];
  activeChapterId?: string;
  conversationId?: string | null;
  selectedModel?: string;
  ensureActiveStory?: () => Promise<string | null>;
  initialSelectedEntryId?: string | null;
  codexJumpNonce?: number;
  embedded?: boolean;
  onUpdateStoryBible: (patch: Partial<StoryBible>) => void;
  onOpenChapter?: (chapterId: string) => void;
  onArchiveCodexToTrash?: (entry: CodexEntry) => Promise<boolean>;
  isLoadLocked?: boolean;
}

export default function UnifiedCodexWorkspace({
  storyBible,
  chapters,
  activeChapterId = chapters[0]?.id ?? "ch-1",
  conversationId = null,
  selectedModel = "gemini-2.5-flash",
  ensureActiveStory = async () => null,
  initialSelectedEntryId = null,
  codexJumpNonce = 0,
  embedded = false,
  onUpdateStoryBible,
  onOpenChapter,
  onArchiveCodexToTrash,
  isLoadLocked = false,
}: UnifiedCodexWorkspaceProps) {
  const { t } = useLanguage();
  const safeUpdateStoryBible = React.useCallback(
    (patch: Partial<StoryBible>) => {
      if (isLoadLocked) return;
      onUpdateStoryBible(patch);
    },
    [isLoadLocked, onUpdateStoryBible]
  );
  const entries = useMemo(() => getEffectiveCodexEntries(storyBible), [storyBible]);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CodexCategory | "all">("all");
  const [visibilityFilter, setVisibilityFilter] = useState<CodexVisibilityFilter>("all");
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(initialSelectedEntryId);
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktopLg(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (initialSelectedEntryId && codexJumpNonce > 0) {
      setSelectedEntryId(initialSelectedEntryId);
      setCategoryFilter("all");
      setVisibilityFilter("all");
      setSearchQuery("");
    }
  }, [codexJumpNonce, initialSelectedEntryId]);

  const commitEntries = (next: CodexEntry[]) => {
    safeUpdateStoryBible({
      codexEntries: next,
      codexMigrated: true,
      characterCards: [],
      worldElements: [],
      characters: "",
      worldbuilding: "",
    });
  };

  const autoExtract = useCodexAutoExtract({
    conversationId,
    ensureActiveStory,
    model: selectedModel,
    activeChapterId,
    chapters,
    existingEntries: entries,
    onCommitEntries: commitEntries,
    successMessageTemplate: (count) =>
      t("novelcrafterCodexAutoExtractSuccess").replace("{count}", String(count)),
    invalidJsonErrorMessage: t("novelcrafterCodexAutoExtractInvalidJson"),
    fallbackErrorMessage: t("novelcrafterStreamFailed"),
  });

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().normalize("NFC").toLowerCase();
    return entries.filter((entry) => {
      if (categoryFilter !== "all" && entry.category !== categoryFilter) return false;
      if (visibilityFilter === "visible" && entry.visibleToAI === false) return false;
      if (visibilityFilter === "hidden" && entry.visibleToAI !== false) return false;
      if (visibilityFilter === "always" && entry.alwaysInclude !== true) return false;
      if (!q) return true;
      const haystack = [
        entry.name,
        entry.role,
        entry.summary,
        ...(entry.aliases ?? []),
        ...(entry.tags ?? []),
      ]
        .join(" ")
        .normalize("NFC")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [categoryFilter, entries, searchQuery, visibilityFilter]);

  const effectiveSelectedId =
    selectedEntryId && entries.some((e) => e.id === selectedEntryId) ? selectedEntryId : null;
  const selectedEntry = effectiveSelectedId
    ? (entries.find((e) => e.id === effectiveSelectedId) ?? null)
    : null;

  const handleAddEntry = () => {
    if (isLoadLocked) return;
    if (entries.length >= MAX_CODEX_ENTRIES) {
      toast.error(t("limitReached"));
      return;
    }
    const cat: CodexCategory = categoryFilter === "all" ? "character" : categoryFilter;
    const id = `codex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextEntry: CodexEntry = {
      id,
      category: cat,
      name: `${t("novelcrafterCodexNewEntryName")} ${entries.length + 1}`,
      role: "",
      summary: "",
      description: "",
      visibleToAI: true,
    };
    commitEntries([...entries, nextEntry]);
    setSelectedEntryId(id);
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (isLoadLocked) return;
    const confirmed = await confirm({
      title: t("novelcrafterDeleteCodexConfirmTitle"),
      description: t("novelcrafterDeleteCodexConfirmDesc"),
      variant: "danger",
    });
    if (!confirmed) return;
    const targetEntry = entries.find((e) => e.id === entryId);
    if (targetEntry && onArchiveCodexToTrash) {
      const archived = await onArchiveCodexToTrash(targetEntry);
      if (!archived) return;
    }
    commitEntries(
      entries
        .filter((e) => e.id !== entryId)
        .map((e) =>
          e.relations ? { ...e, relations: e.relations.filter((r) => r.targetId !== entryId) } : e
        )
    );
    setSelectedEntryId(null);
  };

  return (
    <section
      id="bible-section-codex"
      className="rounded-2xl border border-(--line) bg-(--surface)/40 p-4 md:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-(--text) flex items-center gap-2">
            <span>{t("novelcrafterCodexTitle")}</span>
            <span className="text-xs font-normal text-(--muted) tabular-nums">
              ({entries.length}/{MAX_CODEX_ENTRIES})
            </span>
            <NovelcrafterHelpButton topicId="codex_overview" side="bottom" align="start" />
          </h3>
          <p className="text-xs text-(--muted) mt-0.5">{t("novelcrafterCodexSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1">
            <NovelcrafterActionTooltip content={t("ncTipCodexAutoExtract")} side="bottom">
              <button
                type="button"
                disabled={isLoadLocked}
                onClick={() => autoExtract.openModal()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-(--line) bg-(--raised) hover:bg-(--raised-hover) disabled:opacity-50 disabled:cursor-not-allowed text-xs font-medium text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <Sparkles className="w-3.5 h-3.5 text-(--accent)" />
                <span>{t("novelcrafterCodexAutoExtractBtn")}</span>
              </button>
            </NovelcrafterActionTooltip>
            <NovelcrafterHelpButton topicId="codex_auto_extract" side="bottom" align="end" />
          </div>
          <NovelcrafterActionTooltip content={t("ncTipCodexAddEntry")} side="bottom">
            <button
              type="button"
              disabled={isLoadLocked}
              onClick={handleAddEntry}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-(--accent) text-(--on-accent) disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t("novelcrafterCodexAddBtn")}</span>
            </button>
          </NovelcrafterActionTooltip>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search
              className="w-3.5 h-3.5 text-(--faint) absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("novelcrafterCodexSearchPlaceholder")}
              aria-label={t("novelcrafterCodexSearchPlaceholder")}
              className="w-full h-9 rounded-xl border border-(--line) bg-(--surface) pl-8 pr-3 text-xs text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            />
          </div>

          <select
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value as CodexVisibilityFilter)}
            aria-label={t("novelcrafterCodexFilterAll")}
            className="h-9 rounded-xl border border-(--line) bg-(--surface) px-3 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <option value="all">{t("novelcrafterCodexFilterAll")}</option>
            <option value="visible">{t("novelcrafterCodexFilterVisible")}</option>
            <option value="hidden">{t("novelcrafterCodexFilterHidden")}</option>
            <option value="always">{t("novelcrafterCodexFilterAlways")}</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-testid="codex-filter-all"
            aria-pressed={categoryFilter === "all"}
            onClick={() => setCategoryFilter("all")}
            className={cn(
              "h-8 px-3 rounded-full border text-xs font-medium transition-colors",
              categoryFilter === "all"
                ? "bg-(--soft) border-(--accent) text-(--accent)"
                : "bg-(--surface) border-(--line) text-(--muted) hover:text-(--text)"
            )}
          >
            {`${t("novelcrafterCodexCatAll")} (${entries.length})`}
          </button>
          {CODEX_CATEGORIES.map((cat) => {
            const meta = CODEX_CATEGORY_META[cat];
            const count = entries.filter((e) => e.category === cat).length;
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                data-testid={`codex-filter-${cat}`}
                aria-pressed={active}
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors",
                  active
                    ? "bg-(--soft) border-(--accent) text-(--accent)"
                    : "bg-(--surface) border-(--line) text-(--muted) hover:text-(--text)"
                )}
              >
                <span>{t(meta.labelKey)}</span>
                <span className="tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Split Master-Detail */}
      <div
        className={cn(
          "grid gap-4",
          !embedded && isDesktopLg && "lg:grid-cols-[minmax(0,300px)_1fr]"
        )}
      >
        <div className="min-w-0">
          <CodexEntryList
            entries={filteredEntries}
            chapters={chapters}
            selectedEntryId={effectiveSelectedId}
            onSelectEntry={(id) => setSelectedEntryId(id)}
          />
        </div>

        {!embedded && isDesktopLg && (
          <div className="rounded-2xl border border-(--line) bg-(--surface) min-h-[260px]">
            {selectedEntry ? (
              <CodexEntryDetailPanel
                entry={selectedEntry}
                allEntries={entries}
                chapters={chapters}
                onUpdateEntry={(patch) =>
                  commitEntries(
                    entries.map((e) => (e.id === selectedEntry.id ? { ...e, ...patch } : e))
                  )
                }
                onDeleteEntry={() => void handleDeleteEntry(selectedEntry.id)}
                onSelectRelatedEntry={(id) => setSelectedEntryId(id)}
                onOpenChapter={onOpenChapter}
                onClose={() => setSelectedEntryId(null)}
              />
            ) : (
              <div className="h-full min-h-[260px] flex items-center justify-center p-6 text-xs text-(--muted) text-center">
                {t("novelcrafterCodexSelectHint")}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile / Embedded Sheet Detail */}
      {(embedded || !isDesktopLg) && selectedEntry && (
        <Sheet
          open={Boolean(selectedEntry)}
          onOpenChange={(open) => {
            if (!open) setSelectedEntryId(null);
          }}
        >
          <SheetContent side="responsive" size="full" className="p-0 overflow-hidden">
            <SheetHeader className="sr-only">
              <SheetTitle>{selectedEntry.name}</SheetTitle>
              <SheetDescription>{t("novelcrafterCodexTitle")}</SheetDescription>
            </SheetHeader>
            <div className="flex-1 min-h-0 overflow-y-auto">
              <CodexEntryDetailPanel
                entry={selectedEntry}
                allEntries={entries}
                chapters={chapters}
                onUpdateEntry={(patch) =>
                  commitEntries(
                    entries.map((e) => (e.id === selectedEntry.id ? { ...e, ...patch } : e))
                  )
                }
                onDeleteEntry={() => void handleDeleteEntry(selectedEntry.id)}
                onSelectRelatedEntry={(id) => setSelectedEntryId(id)}
                onOpenChapter={onOpenChapter}
                onClose={() => setSelectedEntryId(null)}
                isInSheet
              />
            </div>
          </SheetContent>
        </Sheet>
      )}

      <CodexAutoExtractModal
        isOpen={autoExtract.isOpen}
        scope={autoExtract.scope}
        isScanning={autoExtract.isScanning}
        proposals={autoExtract.proposals}
        truncatedChaptersCount={autoExtract.truncatedChaptersCount}
        errorMessage={autoExtract.errorMessage}
        selectedNewIds={autoExtract.selectedNewIds}
        selectedUpdateIds={autoExtract.selectedUpdateIds}
        onClose={autoExtract.closeModal}
        onRunScan={(sc) => void autoExtract.runScan(sc)}
        onToggleNewId={autoExtract.toggleNewId}
        onToggleUpdateId={autoExtract.toggleUpdateId}
        onApplySelected={autoExtract.applySelected}
      />
    </section>
  );
}
