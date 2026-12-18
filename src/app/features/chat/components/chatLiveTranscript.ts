// /app/features/chat/components/chatLiveTranscript.ts
// Persists Vikini Live transcripts to Chat conversations with verified PATCH feedback.

import type { SaveLiveTranscriptPayload } from "@/app/features/live/components/VikiniLiveOverlay";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";

const transcriptLogger = logger.withContext("chatLiveTranscript");

export async function saveChatLiveTranscript(params: {
  payload: SaveLiveTranscriptPayload;
  selectedConversationId: string | null;
  ensureConversationId: () => Promise<string>;
  refreshConversations: () => Promise<void>;
  onSelectConversation: (id: string | null) => Promise<void>;
  patchErrorMessage: string;
}): Promise<boolean> {
  const {
    payload,
    selectedConversationId,
    ensureConversationId,
    refreshConversations,
    onSelectConversation,
    patchErrorMessage,
  } = params;

  const targetConvId = selectedConversationId ?? (await ensureConversationId());
  let patchFailed = false;

  if (payload.gemId || payload.personaId) {
    try {
      const patchRes = await fetch("/api/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: targetConvId,
          ...(payload.gemId ? { gemId: payload.gemId } : {}),
          ...(payload.personaId ? { personaId: payload.personaId } : {}),
        }),
      });
      if (!patchRes.ok) {
        patchFailed = true;
        transcriptLogger.error("Failed to attach GEM/Persona to Live conversation", {
          status: patchRes.status,
          conversationId: targetConvId,
        });
        toast.error(patchErrorMessage);
      }
    } catch (err: unknown) {
      patchFailed = true;
      transcriptLogger.error("Failed to attach GEM/Persona to Live conversation:", err);
      toast.error(patchErrorMessage);
    }
  }

  const res = await fetch("/api/live/transcript", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      conversationId: targetConvId,
      sessionId: payload.sessionId,
      model: payload.model,
      durationSec: payload.durationSec,
      isByok: payload.isByok,
      turns: payload.turns,
    }),
  });
  if (!res.ok) {
    throw new Error("Failed to save transcript");
  }

  await refreshConversations();
  await onSelectConversation(targetConvId);
  return !patchFailed;
}
