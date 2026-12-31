"use client";

import { useChatStreamStore, type ChatStreamStatus } from "@/lib/features/chat/chatStreamStore";
import type { StreamActivityPhase } from "@/lib/features/chat/streamActivity";
import { useLanguage } from "../hooks/useLanguage";

export function resolveChatStreamAnnouncementKey(
  streamStatus: ChatStreamStatus,
  phase: StreamActivityPhase | null,
  hasStreamingText: boolean
):
  | "a11yStreamSent"
  | "a11yStreamThinking"
  | "a11yStreamResponding"
  | "a11yStreamCompleted"
  | "a11yStreamStopped"
  | "a11yStreamError"
  | null {
  if (streamStatus === "idle") return null;
  if (streamStatus === "completed") return "a11yStreamCompleted";
  if (streamStatus === "stopped") return "a11yStreamStopped";
  if (streamStatus === "error") return "a11yStreamError";
  if (phase === "responding" || hasStreamingText) return "a11yStreamResponding";
  if (phase === "thinking") return "a11yStreamThinking";
  return "a11yStreamSent";
}

export function ChatStreamStatusAnnouncer() {
  const { t } = useLanguage();
  const streamStatus = useChatStreamStore((s) => s.streamStatus);
  const phase = useChatStreamStore((s) => s.streamingActivity?.phase ?? null);
  const hasStreamingText = useChatStreamStore((s) => Boolean(s.streamingAssistant));

  const key = resolveChatStreamAnnouncementKey(streamStatus, phase, hasStreamingText);
  const message = key ? t(key) : "";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
      data-testid="chat-stream-announcer"
    >
      {message}
    </div>
  );
}

export default ChatStreamStatusAnnouncer;
