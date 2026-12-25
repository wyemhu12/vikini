// /app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, CheckCheck, ShieldCheck, Sparkles, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  ALL_POLISH_LAYERS,
  applyAllPolishEdits,
  applyPolishEditToProse,
  parseChapterPolishOutput,
  type PolishEditItem,
  type PolishLayer,
} from "@/lib/features/novelcrafter/chapterDirectorPrompts";
import {
  analyzeChapterHealth,
  type ChapterHealthReport,
} from "@/lib/features/novelcrafter/chapterHealth";
import { computeWordDiff } from "@/lib/features/novelcrafter/feedbackParser";
import type {
  NovelcrafterChapter,
  NovelcrafterRoutingConfig,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { cn } from "@/lib/utils/cn";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { runNovelcrafterWizardStream } from "../utils/storyWizardStream";

const polishLogger = logger.withContext("ChapterHealthPolishPanel");

const LAYER_LABELS: Record<PolishLayer, TranslationKey> = {
  pacing_emotion: "ncPolishLayerPacing",
  dialogue_show: "ncPolishLayerDialogue",
  anti_slop: "ncPolishLayerAntiSlop",
};

export interface ChapterHealthBarProps {
  report: ChapterHealthReport;
  onOpenPolish: () => void;
  disabled?: boolean;
  className?: string;
}

export function ChapterHealthBar({
  report,
  onOpenPolish,
  disabled = false,
  className,
}: ChapterHealthBarProps) {
  const { t } = useLanguage();
  if (report.score === null && report.cjkLeakCount === 0) return null;

  const scoreTone =
    report.level === "strong"
      ? "border-(--success)/40 bg-(--success)/10 text-(--success)"
      : report.level === "fair"
        ? "border-(--warning)/40 bg-(--warning)/10 text-(--warning)"
        : "border-(--danger)/40 bg-(--danger)/10 text-(--danger)";

  return (
    <div
      data-testid="chapter-health-bar"
      className={cn(
        "rounded-2xl border border-(--line) bg-(--surface)/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {report.score !== null && (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold tabular-nums",
              scoreTone
            )}
          >
            <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <span>{t("ncHealthScoreLabel").replace("{score}", String(report.score))}</span>
          </span>
        )}
        {report.cjkLeakCount > 0 && (
          <span
            data-testid="chapter-health-cjk-badge"
            title={report.cjkLeakSamples.join(", ")}
            className="rounded-full border border-(--danger)/40 bg-(--danger)/10 px-2.5 py-1 font-medium text-(--danger) tabular-nums"
          >
            {t("ncHealthCjkLeakCount").replace("{count}", String(report.cjkLeakCount))}
          </span>
        )}
        {report.clicheCount > 0 && (
          <span className="rounded-full border border-(--warning)/40 bg-(--warning)/10 px-2.5 py-1 font-medium text-(--warning) tabular-nums">
            {t("ncHealthClicheCount").replace("{count}", String(report.clicheCount))}
          </span>
        )}
        {report.score !== null && (
          <span className="rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-(--muted) tabular-nums">
            {t("ncHealthDialoguePct").replace("{pct}", String(report.dialoguePct))}
          </span>
        )}
      </div>

      <Button type="button" size="sm" disabled={disabled} onClick={onOpenPolish}>
        <Sparkles aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
        {t("ncHealthOpenPolishBtn")}
      </Button>
    </div>
  );
}

export interface ChapterPolishSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storyId: string | null;
  ensureStoryConversation?: () => Promise<string | null>;
  chapter: NovelcrafterChapter;
  storyBible: StoryBible;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  getFreshChapterProse: () => string;
  onUpdateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
  onBumpExternalSyncRevision: () => void;
  onCreateSnapshot?: (chapterId: string, label?: string) => void;
}

export function ChapterPolishSheet({
  open,
  onOpenChange,
  storyId,
  ensureStoryConversation,
  chapter,
  storyBible,
  selectedModel,
  allowedModelIds,
  routing,
  getFreshChapterProse,
  onUpdateChapter,
  onBumpExternalSyncRevision,
  onCreateSnapshot,
}: ChapterPolishSheetProps) {
  const { t } = useLanguage();
  const [selectedLayers, setSelectedLayers] = useState<PolishLayer[]>([...ALL_POLISH_LAYERS]);
  const [isRunning, setIsRunning] = useState(false);
  const [edits, setEdits] = useState<PolishEditItem[]>([]);
  const [okNote, setOkNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const snapshotCreatedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const health = useMemo(() => analyzeChapterHealth(chapter.content), [chapter.content]);
  const hasCjkLeaks = health.cjkLeakCount > 0;

  useEffect(() => {
    if (!open || !hasCjkLeaks) return;
    setSelectedLayers((prev) => (prev.includes("anti_slop") ? prev : [...prev, "anti_slop"]));
  }, [open, hasCjkLeaks]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setEdits([]);
    setOkNote(null);
    setError(null);
    snapshotCreatedRef.current = false;
    abortRef.current?.abort();
  }, [storyId, chapter.id]);

  const toggleLayer = (layer: PolishLayer) => {
    setSelectedLayers((prev) =>
      prev.includes(layer)
        ? prev.length > 1
          ? prev.filter((l) => l !== layer)
          : prev
        : [...prev, layer]
    );
  };

  const runPolish = async () => {
    if (isRunning) return;
    setError(null);
    setOkNote(null);
    setEdits([]);
    snapshotCreatedRef.current = false;
    setIsRunning(true);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const conversationId = storyId || (await ensureStoryConversation?.());
      if (ac.signal.aborted || !mountedRef.current) return;
      if (!conversationId) {
        const msg = t("ncPolishFailed");
        setError(msg);
        toast.error(msg);
        return;
      }

      const freshProse = getFreshChapterProse();
      if (!freshProse.trim()) {
        throw new Error(t("ncPolishFailed"));
      }

      const raw = await runNovelcrafterWizardStream({
        conversationId,
        model: selectedModel,
        allowedModelIds,
        routing,
        storyBible,
        feature: "bible",
        wizardTask: "polish",
        chapterTitle: chapter.title,
        chapterProse: freshProse,
        customInstruction: selectedLayers.join(","),
        emptyStreamErrorMessage: t("novelcrafterEmptyStreamError"),
        streamErrorFallbackMessage: t("novelcrafterStreamErrorFallback"),
        signal: ac.signal,
      });

      if (ac.signal.aborted || !mountedRef.current) return;
      const parsed = parseChapterPolishOutput(raw, freshProse);
      setEdits(parsed.edits);
      if (parsed.edits.length === 0) {
        setOkNote(parsed.okNote || t("ncPolishOkNote"));
      }
    } catch (err: unknown) {
      if (ac.signal.aborted || !mountedRef.current) return;
      polishLogger.error("Chapter polish failed:", err);
      const msg = err instanceof Error && err.message ? err.message : t("ncPolishFailed");
      setError(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      if (mountedRef.current) setIsRunning(false);
    }
  };

  const ensureBackupSnapshot = () => {
    if (!snapshotCreatedRef.current) {
      onCreateSnapshot?.(chapter.id, t("ncPolishSnapshotLabel"));
      snapshotCreatedRef.current = true;
    }
  };

  const handleAcceptOne = (edit: PolishEditItem) => {
    const freshProse = getFreshChapterProse();
    const res = applyPolishEditToProse(freshProse, edit);
    if (!res.applied) {
      toast.error(t("ncPolishApplySkippedToast"));
      return;
    }
    ensureBackupSnapshot();
    onUpdateChapter(chapter.id, { content: res.nextProse });
    onBumpExternalSyncRevision();
    setEdits((prev) => prev.filter((item) => item.id !== edit.id));
  };

  const handleAcceptAll = () => {
    if (edits.length === 0) return;
    const freshProse = getFreshChapterProse();
    const res = applyAllPolishEdits(freshProse, edits);
    if (res.appliedCount > 0) {
      ensureBackupSnapshot();
      onUpdateChapter(chapter.id, { content: res.nextProse });
      onBumpExternalSyncRevision();
      const appliedMsg = t("ncPolishAppliedToast").replace("{count}", String(res.appliedCount));
      toast.success(appliedMsg);
      setEdits([]);
      setOkNote(appliedMsg);
    } else {
      toast.error(t("ncPolishApplySkippedToast"));
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="responsive" size="full" className="p-0 flex flex-col overflow-hidden">
        <SheetHeader className="shrink-0 border-b border-(--line) px-4 py-3.5 pr-12 text-left">
          <SheetTitle className="flex items-center gap-2 text-sm md:text-base font-semibold text-(--text)">
            <Sparkles aria-hidden="true" className="w-4 h-4 text-(--accent) shrink-0" />
            <span>{t("ncPolishSheetTitle")}</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-(--muted)">
            {t("ncPolishSheetDesc")}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-4">
          {health.cjkLeakSamples.length > 0 && (
            <div className="rounded-xl border border-(--danger)/35 bg-(--danger)/10 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-(--danger)">{t("ncPolishCjkListLabel")}</p>
              <div className="flex flex-wrap gap-1.5">
                {health.cjkLeakSamples.map((sample) => (
                  <span
                    key={sample}
                    className="rounded-full border border-(--danger)/35 bg-(--surface) px-2 py-0.5 text-xs text-(--text)"
                  >
                    {sample}
                  </span>
                ))}
              </div>
            </div>
          )}

          {health.clicheMatches.length > 0 && (
            <div className="rounded-xl border border-(--warning)/35 bg-(--warning)/10 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-(--warning)">
                {t("ncPolishClicheListLabel")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {health.clicheMatches.map((m) => (
                  <span
                    key={m.phrase}
                    className="rounded-full border border-(--warning)/35 bg-(--surface) px-2 py-0.5 text-xs text-(--text)"
                  >
                    “{m.phrase}” ×{m.count}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            {ALL_POLISH_LAYERS.map((layer) => {
              const checked = selectedLayers.includes(layer);
              return (
                <button
                  key={layer}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => toggleLayer(layer)}
                  className={cn(
                    "w-full text-left rounded-xl border px-3 py-2.5 flex items-center gap-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                    checked
                      ? "border-(--accent) bg-(--soft) text-(--text)"
                      : "border-(--line) bg-(--surface) text-(--muted) hover:text-(--text)"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex h-4 w-4 items-center justify-center rounded border shrink-0",
                      checked
                        ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                        : "border-(--line) bg-(--bg)"
                    )}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <span>{t(LAYER_LABELS[layer])}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              loading={isRunning}
              onClick={() => void runPolish()}
              className="flex-1"
            >
              <Sparkles aria-hidden="true" className="w-4 h-4 mr-1.5" />
              {t(isRunning ? "ncPolishRunningBtn" : "ncPolishRunBtn")}
            </Button>
            {isRunning && (
              <Button type="button" variant="destructive" onClick={() => abortRef.current?.abort()}>
                <Square aria-hidden="true" className="w-3.5 h-3.5 fill-current mr-1" />
                {t("stopBtn")}
              </Button>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-(--danger)">
              {error}
            </p>
          )}

          {okNote && (
            <div className="rounded-xl border border-(--success)/35 bg-(--success)/10 p-3.5 text-xs font-medium text-(--success)">
              {okNote}
            </div>
          )}

          {edits.length > 0 && (
            <div className="space-y-3">
              <Button type="button" variant="outline" onClick={handleAcceptAll} className="w-full">
                <CheckCheck aria-hidden="true" className="w-4 h-4 mr-1.5 text-(--success)" />
                {t("ncPolishAcceptAllBtn")}
              </Button>

              {edits.map((edit) => {
                const diff = computeWordDiff(edit.quote, edit.replacement);
                return (
                  <article
                    key={edit.id}
                    className="rounded-xl border border-(--line) bg-(--bg) p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-(--accent)">
                        {t(LAYER_LABELS[edit.layer])}
                      </span>
                    </div>
                    <p className="font-serif text-sm leading-relaxed text-(--text)">
                      {diff.map((seg, idx) =>
                        seg.type === "delete" ? (
                          <del
                            key={idx}
                            className="bg-(--danger)/15 text-(--danger) line-through rounded px-0.5 mr-0.5"
                          >
                            {seg.text}
                          </del>
                        ) : seg.type === "insert" ? (
                          <ins
                            key={idx}
                            className="bg-(--success)/15 text-(--success) no-underline rounded px-0.5 mr-0.5"
                          >
                            {seg.text}
                          </ins>
                        ) : (
                          <span key={idx}>{seg.text}</span>
                        )
                      )}
                    </p>
                    {edit.reason && (
                      <p className="text-xs text-(--muted) leading-snug">{edit.reason}</p>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <Button type="button" size="sm" onClick={() => handleAcceptOne(edit)}>
                        <Check aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
                        {t("ncPolishAcceptBtn")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setEdits((prev) => prev.filter((item) => item.id !== edit.id))
                        }
                      >
                        <X aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
                        {t("ncPolishDismissBtn")}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
