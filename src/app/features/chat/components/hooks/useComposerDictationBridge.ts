// /app/features/chat/components/hooks/useComposerDictationBridge.ts
"use client";

import { useCallback, useRef, type MutableRefObject } from "react";
import { mergeSmartDictationText } from "@/lib/features/live/liveTypes";

export interface UseComposerDictationBridgeParams {
  inputRef: MutableRefObject<string>;
  cancelPendingSend: () => void;
  onChangeInput: (value: string) => void;
}

export function useComposerDictationBridge({
  inputRef,
  cancelPendingSend,
  onChangeInput,
}: UseComposerDictationBridgeParams) {
  const dictationPrefixRef = useRef("");
  const dictationActiveRef = useRef(false);

  const handleDictationStart = useCallback(() => {
    dictationPrefixRef.current = inputRef.current;
    dictationActiveRef.current = true;
  }, [inputRef]);

  const handleDictationInterim = useCallback(
    (text: string) => {
      cancelPendingSend();
      if (!dictationActiveRef.current) {
        dictationPrefixRef.current = inputRef.current;
        dictationActiveRef.current = true;
      }
      const next = mergeSmartDictationText(dictationPrefixRef.current, text);
      inputRef.current = next;
      onChangeInput(next);
    },
    [cancelPendingSend, inputRef, onChangeInput]
  );

  const handleFinalTranscript = useCallback(
    (text: string) => {
      cancelPendingSend();
      const base = dictationActiveRef.current ? dictationPrefixRef.current : inputRef.current;
      dictationActiveRef.current = false;
      const next = mergeSmartDictationText(base, text);
      inputRef.current = next;
      onChangeInput(next);
    },
    [cancelPendingSend, inputRef, onChangeInput]
  );

  return { handleDictationStart, handleDictationInterim, handleFinalTranscript };
}
