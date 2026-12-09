import { isExecutionAborted, type MutableRefBox } from "@/lib/features/chat/streamProtocol";

export interface EnsureStreamConversationParams {
  controller: AbortController;
  selectedConversationId: string | null;
  activeConvIdRef: MutableRefBox<string | null>;
  prevConversationIdRef: MutableRefBox<string | null>;
  isUnmountedRef: MutableRefBox<boolean>;
  abortControllerRef: MutableRefBox<AbortController | null>;
  setCreatingConversation: (creating: boolean) => void;
  setSelectedConversationId?: (id: string | null) => void;
  createConversation?: (options?: {
    onBeforeActivate?: (conversationId: string) => boolean | void;
  }) => Promise<{ id: string; [key: string]: unknown } | null>;
}

/**
 * Ensures an active conversation exists before starting a chat stream.
 * Guards activation against unmount or superseding stream abort controllers.
 */
export async function ensureStreamConversation(
  params: EnsureStreamConversationParams
): Promise<string | null> {
  const {
    controller,
    selectedConversationId,
    activeConvIdRef,
    prevConversationIdRef,
    isUnmountedRef,
    abortControllerRef,
    setCreatingConversation,
    setSelectedConversationId,
    createConversation,
  } = params;

  if (selectedConversationId) {
    activeConvIdRef.current = selectedConversationId;
    prevConversationIdRef.current = selectedConversationId;
    return selectedConversationId;
  }

  setCreatingConversation(true);
  try {
    const conv = await createConversation?.({
      onBeforeActivate: (convId: string) => {
        if (isExecutionAborted(isUnmountedRef, abortControllerRef, controller)) {
          return false;
        }
        activeConvIdRef.current = convId;
        prevConversationIdRef.current = convId;
        return true;
      },
    });
    if (isExecutionAborted(isUnmountedRef, abortControllerRef, controller)) {
      return null;
    }
    const convId = conv?.id || null;
    if (convId) {
      activeConvIdRef.current = convId;
      prevConversationIdRef.current = convId;
      setSelectedConversationId?.(convId);
    }
    return convId;
  } finally {
    if (!isUnmountedRef.current) setCreatingConversation(false);
  }
}
