"use client";

import {
  useNovelcrafterStreamStore,
  type NovelcrafterStreamOutcome,
} from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { useLanguage } from "../../chat/hooks/useLanguage";

export function resolveNovelcrafterStreamAnnouncementKey(
  isStreaming: boolean,
  hasText: boolean,
  hasThinking: boolean,
  lastRunOutcome: NovelcrafterStreamOutcome
):
  | "a11yStreamSent"
  | "a11yStreamThinking"
  | "a11yStreamResponding"
  | "a11yStreamCompleted"
  | "a11yStreamStopped"
  | "a11yStreamError"
  | null {
  if (isStreaming && hasText) return "a11yStreamResponding";
  if (isStreaming && hasThinking && !hasText) return "a11yStreamThinking";
  if (isStreaming) return "a11yStreamSent";
  if (lastRunOutcome === "completed") return "a11yStreamCompleted";
  if (lastRunOutcome === "stopped") return "a11yStreamStopped";
  if (lastRunOutcome === "error") return "a11yStreamError";
  return null;
}

export function NovelcrafterStreamAnnouncer() {
  const { t } = useLanguage();
  const isStreaming = useNovelcrafterStreamStore((s) => s.isStreaming);
  const hasText = useNovelcrafterStreamStore((s) => s.streamingText.length > 0);
  const hasThinking = useNovelcrafterStreamStore((s) => s.streamingThinking.length > 0);
  const lastRunOutcome = useNovelcrafterStreamStore((s) => s.lastRunOutcome);

  const key = resolveNovelcrafterStreamAnnouncementKey(
    isStreaming,
    hasText,
    hasThinking,
    lastRunOutcome
  );
  const message = key ? t(key) : "";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
      data-testid="novelcrafter-stream-announcer"
    >
      {message}
    </div>
  );
}

export default NovelcrafterStreamAnnouncer;
