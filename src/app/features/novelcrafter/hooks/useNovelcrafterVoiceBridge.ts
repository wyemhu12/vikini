// /app/features/novelcrafter/hooks/useNovelcrafterVoiceBridge.ts
// Bridges Tiptap Smart Dictation span anchor and Workshop Live Brainstorm with strict story-switch & privateNotes guards.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SaveLiveTranscriptPayload } from "@/app/features/live/components/VikiniLiveOverlay";
import type { WorkshopLiveContextInput } from "@/lib/features/live/liveTypes";
import { serializeUnifiedCodexEntries } from "@/lib/features/novelcrafter/codexContextEngine";
import { getEffectiveCodexEntries } from "@/lib/features/novelcrafter/codexMigration";
import {
  MAX_WORKSHOP_MESSAGE_CHARS,
  type WorkshopChatMessage,
} from "@/lib/features/novelcrafter/codexSchemas";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import { stripInlineBeatBlocks } from "@/lib/features/novelcrafter/tiptapMarkdown";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import type { ManuscriptEditorHandle } from "../components/ChapterManuscriptEditor";

export interface UseNovelcrafterVoiceBridgeParams {
  storyId: string;
  validStoryId: string | null;
  chapters: readonly NovelcrafterChapter[];
  activeChapter: NovelcrafterChapter;
  storyBible: StoryBible;
  editorHandleRef: React.RefObject<ManuscriptEditorHandle | null>;
  latestStateRef: React.MutableRefObject<StoryScopedState>;
  isLoadLocked: boolean;
  onAppendWorkshopMessage: (msg: WorkshopChatMessage) => void;
}

export function buildNovelcrafterWorkshopLiveContext(params: {
  storyId: string;
  chapters: readonly NovelcrafterChapter[];
  activeChapter: NovelcrafterChapter;
  storyBible: StoryBible;
}): WorkshopLiveContextInput {
  const { storyBible, activeChapter, chapters } = params;
  const serialized = serializeUnifiedCodexEntries(storyBible, {
    activeChapterId: activeChapter.id,
    chapterIdsOrder: chapters.map((c) => c.id),
    mode: "ai",
  });

  const bibleParts: string[] = [];
  if (storyBible.genre.trim() && storyBible.genreVisibleToAI !== false) {
    bibleParts.push(`Genre: ${storyBible.genre.trim()}`);
  }
  if (storyBible.synopsis.trim() && storyBible.synopsisVisibleToAI !== false) {
    bibleParts.push(`Synopsis: ${storyBible.synopsis.trim()}`);
  }
  if (serialized.charactersText) bibleParts.push(serialized.charactersText);
  if (serialized.worldbuildingText) bibleParts.push(serialized.worldbuildingText);

  const visibleLabels = getEffectiveCodexEntries(storyBible)
    .filter((entry) => entry.visibleToAI !== false)
    .slice(0, 12)
    .map((entry) => entry.name);

  return {
    storyId: params.storyId,
    chapterTitle: activeChapter.title.slice(0, 300),
    chapterProse: stripInlineBeatBlocks(activeChapter.content).slice(0, 18000),
    storyBibleSummary: bibleParts.join("\n\n").slice(0, 16000),
    selectedCodexLabels: visibleLabels,
  };
}

export function useNovelcrafterVoiceBridge({
  storyId,
  validStoryId,
  chapters,
  activeChapter,
  storyBible,
  editorHandleRef,
  latestStateRef,
  isLoadLocked,
  onAppendWorkshopMessage,
}: UseNovelcrafterVoiceBridgeParams) {
  const [liveBrainstormOpen, setLiveBrainstormOpen] = useState(false);

  const dictationAnchorRef = useRef<{ from: number; to: number } | null>(null);
  const dictationPrevLenRef = useRef(0);
  const activeCallStoryIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (activeCallStoryIdRef.current && activeCallStoryIdRef.current !== storyId) {
      activeCallStoryIdRef.current = null;
      setLiveBrainstormOpen(false);
    }
  }, [storyId]);

  const openLiveBrainstorm = useCallback(() => {
    activeCallStoryIdRef.current = storyId;
    setLiveBrainstormOpen(true);
  }, [storyId]);

  const handleLiveOpenChange = useCallback(
    (open: boolean) => {
      if (open) activeCallStoryIdRef.current = storyId;
      else activeCallStoryIdRef.current = null;
      setLiveBrainstormOpen(open);
    },
    [storyId]
  );

  const dictationControls = useMemo(
    () => ({
      disabled: isLoadLocked,
      onStart: () => {
        dictationAnchorRef.current = editorHandleRef.current?.beginDictationAnchor() ?? null;
        dictationPrevLenRef.current = 0;
      },
      onInterim: (text: string) => {
        if (!dictationAnchorRef.current) {
          dictationAnchorRef.current = editorHandleRef.current?.beginDictationAnchor() ?? null;
        }
        if (!dictationAnchorRef.current || !editorHandleRef.current) return;
        dictationPrevLenRef.current = editorHandleRef.current.applyDictationText(
          dictationAnchorRef.current,
          dictationPrevLenRef.current,
          text,
          false
        );
      },
      onFinal: (text: string) => {
        if (!dictationAnchorRef.current) {
          dictationAnchorRef.current = editorHandleRef.current?.beginDictationAnchor() ?? null;
        }
        if (dictationAnchorRef.current && editorHandleRef.current) {
          editorHandleRef.current.applyDictationText(
            dictationAnchorRef.current,
            dictationPrevLenRef.current,
            text,
            true
          );
        }
        dictationAnchorRef.current = null;
        dictationPrevLenRef.current = 0;
      },
    }),
    [editorHandleRef, isLoadLocked]
  );

  const workshopContext = useMemo(
    () =>
      buildNovelcrafterWorkshopLiveContext({
        storyId,
        chapters,
        activeChapter,
        storyBible,
      }),
    [activeChapter, chapters, storyBible, storyId]
  );

  const handleSaveWorkshopTranscript = useCallback(
    async (payload: SaveLiveTranscriptPayload): Promise<boolean> => {
      const currentOwner = latestStateRef.current.ownerStoryId;
      const expectedOwner = validStoryId ?? storyId;
      if (currentOwner !== expectedOwner) return false;
      if (activeCallStoryIdRef.current && activeCallStoryIdRef.current !== storyId) return false;

      payload.turns.forEach((turn, idx) => {
        onAppendWorkshopMessage({
          id: `live-${payload.sessionId}-${idx}`.slice(0, 100),
          role: turn.role,
          content: turn.content.slice(0, MAX_WORKSHOP_MESSAGE_CHARS),
          createdAt: turn.timestampMs ?? Date.now() + idx,
        });
      });
      return true;
    },
    [latestStateRef, onAppendWorkshopMessage, storyId, validStoryId]
  );

  return {
    dictationControls,
    liveBrainstormOpen,
    openLiveBrainstorm,
    handleLiveOpenChange,
    workshopContext,
    handleSaveWorkshopTranscript,
  };
}
