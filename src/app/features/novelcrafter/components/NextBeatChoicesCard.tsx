// /app/features/novelcrafter/components/NextBeatChoicesCard.tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import { Compass, Loader2, RefreshCw, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  parseNextBeatChoicesOutput,
  type NextBeatChoice,
  type NextBeatChoiceKind,
} from "@/lib/features/novelcrafter/chapterDirectorPrompts";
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

const choicesLogger = logger.withContext("NextBeatChoicesCard");

const KIND_META: Record<
  NextBeatChoiceKind,
  { labelKey: TranslationKey; dotClass: string; borderHover: string }
> = {
  tension: {
    labelKey: "ncNextChoiceKindTension",
    dotClass: "bg-(--warning)",
    borderHover: "hover:border-(--warning)/60",
  },
  twist: {
    labelKey: "ncNextChoiceKindTwist",
    dotClass: "bg-(--accent)",
    borderHover: "hover:border-(--accent)",
  },
  emotion: {
    labelKey: "ncNextChoiceKindEmotion",
    dotClass: "bg-(--success)",
    borderHover: "hover:border-(--success)/60",
  },
};

export interface NextBeatChoicesCardProps {
  storyId: string | null;
  ensureStoryConversation?: () => Promise<string | null>;
  chapter: NovelcrafterChapter;
  storyBible: StoryBible;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  getFreshChapterProse: () => string;
  onPickChoice: (choice: NextBeatChoice) => void;
  disabled?: boolean;
}

export default function NextBeatChoicesCard({
  storyId,
  ensureStoryConversation,
  chapter,
  storyBible,
  selectedModel,
  allowedModelIds,
  routing,
  getFreshChapterProse,
  onPickChoice,
  disabled = false,
}: NextBeatChoicesCardProps) {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [choices, setChoices] = useState<NextBeatChoice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setIsOpen(false);
    setChoices([]);
    setError(null);
    abortRef.current?.abort();
  }, [storyId, chapter.id]);

  const fetchChoices = async () => {
    if (disabled || isLoading) return;
    setIsOpen(true);
    setError(null);
    setIsLoading(true);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const conversationId = storyId || (await ensureStoryConversation?.());
      if (ac.signal.aborted || !mountedRef.current) return;
      if (!conversationId) {
        const msg = t("novelcrafterCreateStoryError");
        setError(msg);
        toast.error(msg);
        return;
      }

      const freshProse = getFreshChapterProse();
      const raw = await runNovelcrafterWizardStream({
        conversationId,
        model: selectedModel,
        allowedModelIds,
        routing,
        storyBible,
        feature: "bible",
        wizardTask: "next_choices",
        chapterTitle: chapter.title,
        chapterScenes: chapter.scenes,
        chapterProse: freshProse,
        emptyStreamErrorMessage: t("novelcrafterEmptyStreamError"),
        streamErrorFallbackMessage: t("novelcrafterStreamErrorFallback"),
        signal: ac.signal,
      });

      if (ac.signal.aborted || !mountedRef.current) return;
      const parsed = parseNextBeatChoicesOutput(raw);
      if (parsed.length === 0) {
        throw new Error(t("ncNextChoicesEmptyError"));
      }
      setChoices(parsed);
    } catch (err: unknown) {
      if (ac.signal.aborted || !mountedRef.current) return;
      choicesLogger.error("Next beat choices failed:", err);
      const msg = err instanceof Error && err.message ? err.message : t("ncNextChoicesEmptyError");
      setError(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      if (mountedRef.current) setIsLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <div className="flex justify-center pt-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => void fetchChoices()}
          className="inline-flex items-center gap-1.5 rounded-full border border-(--accent)/40 bg-(--soft) hover:bg-(--accent)/20 px-4 py-2 text-xs font-semibold text-(--accent) transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <Compass aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
          <span>{t("ncNextChoicesTriggerBtn")}</span>
        </button>
      </div>
    );
  }

  return (
    <section
      data-testid="next-beat-choices-card"
      aria-label={t("ncNextChoicesTitle")}
      className="rounded-2xl border border-(--line) bg-(--surface)/85 p-3.5 md:p-4 space-y-3 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--text)">
          <Compass aria-hidden="true" className="w-4 h-4 text-(--accent) shrink-0" />
          <span>{t("ncNextChoicesTitle")}</span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          {isLoading ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => abortRef.current?.abort()}
            >
              <Square aria-hidden="true" className="w-3 h-3 fill-current mr-1" />
              {t("stopBtn")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => void fetchChoices()}
            >
              <RefreshCw aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
              {t("ncNextChoicesRefreshBtn")}
            </Button>
          )}
          <button
            type="button"
            aria-label={t("close")}
            onClick={() => {
              abortRef.current?.abort();
              setIsOpen(false);
            }}
            className="rounded-lg p-1.5 text-(--muted) hover:text-(--text) hover:bg-(--raised) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-(--line) bg-(--raised)/50 py-6 text-xs font-medium text-(--accent)">
          <Loader2
            aria-hidden="true"
            className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0"
          />
          <span role="status">{t("ncNextChoicesLoading")}</span>
        </div>
      ) : error ? (
        <p role="alert" className="text-xs font-medium text-(--danger)">
          {error}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {choices.map((choice) => {
            const meta = KIND_META[choice.kind];
            return (
              <button
                key={choice.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setIsOpen(false);
                  onPickChoice(choice);
                }}
                className={cn(
                  "text-left rounded-xl border border-(--line) bg-(--bg) hover:bg-(--raised) p-3.5 space-y-1.5 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  meta.borderHover
                )}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={cn("h-2 w-2 rounded-full shrink-0", meta.dotClass)}
                  />
                  <span className="text-xs font-semibold text-(--text)">{t(meta.labelKey)}</span>
                </div>
                <p className="text-xs font-semibold text-(--accent)">{choice.title}</p>
                <p className="text-xs leading-relaxed text-(--muted) line-clamp-3">
                  {choice.summary}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
