// ChatBubble helper components — extracted from ChatBubble.tsx
// Contains TypingDots, TypingCursor, ThinkingBlock animations

"use client";

import React, { useState, useEffect, useRef, useId } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ChevronDown, Brain, Loader2 } from "lucide-react";
import {
  formatThinkingDuration,
  type ThinkingStatsSnapshot,
} from "@/lib/features/chat/thinkingStats";
import { type TranslationKey } from "@/lib/utils/translations";
import { cn } from "@/lib/utils/cn";
import {
  DURATION,
  EASE,
  getDisclosureMotionProps,
  reducedMotionTransition,
  type DisclosureMotionConfig,
} from "@/lib/utils/motion";

// ============================================
// Typing Dots (loading animation)
// ============================================

export const TypingDots = React.memo(function TypingDots({ statusText }: { statusText?: string }) {
  return (
    <div className="typing-dots flex items-center gap-1.5 px-2 py-2">
      {[0, 1, 2].map((i) => (
        <span key={i} className="w-1.5 h-1.5 bg-(--accent) rounded-full" />
      ))}
      {statusText && (
        <span className="text-xs text-(--muted) font-medium ml-1.5">{statusText}</span>
      )}
    </div>
  );
});

// ============================================
// Typing Cursor (blinking during streaming)
// ============================================

export const TypingCursor = React.memo(function TypingCursor() {
  const shouldReduce = useReducedMotion();
  return (
    <motion.span
      initial={{ opacity: 1 }}
      animate={shouldReduce ? { opacity: 1 } : { opacity: [1, 0.3, 1] }}
      transition={reducedMotionTransition(shouldReduce, {
        repeat: Infinity,
        duration: DURATION.AMBIENT_CURSOR,
        ease: EASE.MOVE,
      })}
      className="inline-block whitespace-nowrap ml-1 align-middle w-0.5 h-4 bg-(--accent) rounded-sm"
      aria-hidden="true"
    />
  );
});

// ============================================
// Thinking Block (collapsible reasoning)
// ============================================

function formatThinkingHeaderLabel(
  t: (key: TranslationKey) => string,
  stats?: ThinkingStatsSnapshot | null
): string {
  if (!stats) {
    return t("thinkingProcess") || "Thinking Process";
  }
  const template = stats.live ? t("thinkingLiveStats") : t("thinkingDoneStats");
  return template
    .replace("{tokens}", stats.tokens.toLocaleString())
    .replace("{seconds}", formatThinkingDuration(stats.elapsedMs));
}

function ThinkingTriggerButton({
  isCollapsed,
  panelId,
  headerLabel,
  onToggle,
}: {
  isCollapsed: boolean;
  panelId: string;
  headerLabel: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!isCollapsed}
      aria-controls={!isCollapsed ? panelId : undefined}
      className={cn(
        "inline-flex items-center gap-2 max-w-full rounded-full border border-(--line) px-3 py-1.5 text-xs font-medium cursor-pointer",
        "transition-[background-color,color,border-color,scale,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
        "pointer-fine:hover:text-(--text) pointer-fine:hover:bg-(--raised-hover)",
        "active:scale-[0.97] motion-reduce:transition-[background-color,color,border-color] motion-reduce:active:scale-100",
        "focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
        isCollapsed ? "bg-(--raised) text-(--muted)" : "bg-(--raised-hover) text-(--text)"
      )}
    >
      <Brain aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">{headerLabel}</span>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "w-3.5 h-3.5 shrink-0 origin-center transition-[rotate,transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity",
          isCollapsed ? "-rotate-90 opacity-60" : "rotate-0 opacity-85"
        )}
      />
    </button>
  );
}

function ThinkingPanel({
  panelId,
  content,
  contentRef,
  motionConfig,
}: {
  panelId: string;
  content: string;
  contentRef: React.RefObject<HTMLDivElement | null>;
  motionConfig: DisclosureMotionConfig;
}) {
  return (
    <motion.div
      initial={motionConfig.container.initial}
      animate={motionConfig.container.animate}
      exit={motionConfig.container.exit}
      className="overflow-hidden"
    >
      <div className="pt-2">
        <motion.div
          initial={motionConfig.content.initial}
          animate={motionConfig.content.animate}
          exit={motionConfig.content.exit}
          className="rounded-xl border border-(--line) bg-(--raised)/60 overflow-hidden"
        >
          <div
            id={panelId}
            ref={contentRef}
            className="px-3.5 py-3 text-sm text-(--muted) font-mono leading-relaxed whitespace-pre-wrap wrap-anywhere max-h-96 overflow-y-auto overflow-x-hidden custom-scrollbar"
          >
            {content}
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

export const ThinkingBlock = React.memo(function ThinkingBlock({
  content,
  t,
  stats,
}: {
  content: string;
  t: (key: TranslationKey) => string;
  stats?: ThinkingStatsSnapshot | null;
}) {
  const [isCollapsed, setIsCollapsed] = useState(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const shouldReduce = useReducedMotion();

  // Auto-scroll to bottom when content changes (while expanded)
  useEffect(() => {
    if (!isCollapsed && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [content, isCollapsed]);

  const headerLabel = formatThinkingHeaderLabel(t, stats);
  const disclosureMotion = getDisclosureMotionProps(shouldReduce);

  return (
    <div className="mb-4 w-full min-w-0">
      <ThinkingTriggerButton
        isCollapsed={isCollapsed}
        panelId={panelId}
        headerLabel={headerLabel}
        onToggle={() => setIsCollapsed((prev) => !prev)}
      />
      <AnimatePresence initial={false}>
        {!isCollapsed && (
          <ThinkingPanel
            key="thinking-panel"
            panelId={panelId}
            content={content}
            contentRef={contentRef}
            motionConfig={disclosureMotion}
          />
        )}
      </AnimatePresence>
    </div>
  );
});

// ============================================
// Partial / Interrupted Message Status Badges
// ============================================

export const PartialMessageStatusBadges = React.memo(function PartialMessageStatusBadges({
  status,
  isSaving,
  saveFailed,
  onRetrySave,
  t,
}: {
  status?: string;
  isSaving?: boolean;
  saveFailed?: boolean;
  onRetrySave?: () => void;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div className="mt-2 flex items-center gap-2 text-xs flex-wrap">
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium ${
          status === "error"
            ? "bg-(--danger)/10 text-(--danger) border border-(--danger)/20"
            : "bg-(--raised) text-(--muted) border border-(--line)"
        }`}
      >
        {status === "error" ? t("interrupted") : t("stopped")}
      </span>
      {isSaving && (
        <span className="text-(--muted) flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin text-(--accent)" />
          {t("saving")}
        </span>
      )}
      {saveFailed && (
        <button
          type="button"
          onClick={onRetrySave}
          className="text-(--danger) hover:underline flex items-center gap-1 cursor-pointer font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
        >
          {t("saveFailed")} ({t("retrySave")})
        </button>
      )}
    </div>
  );
});
