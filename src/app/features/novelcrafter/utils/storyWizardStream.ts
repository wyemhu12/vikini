// /app/features/novelcrafter/utils/storyWizardStream.ts
// Lightweight SSE client helper for Style DNA extraction and Guided Story Wizard calls (no history cards).

import {
  ensurePromptStudioHydrated,
  usePromptStudioStore,
} from "@/lib/features/novelcrafter/promptStudioStore";
import { buildNovelcrafterStreamRequestBody } from "@/lib/features/novelcrafter/streamRequestBody";
import type {
  NovelcrafterBibleTarget,
  NovelcrafterFeatureSlot,
  NovelcrafterRoutingConfig,
  NovelcrafterWizardTask,
  NovelcrafterWriteMode,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { parseNovelcrafterSseFrame, readNovelcrafterSseStream } from "./novelcrafterSseParser";
import { parseStreamHttpError } from "./novelcrafterStreamHelpers";

export interface RunWizardStreamParams {
  conversationId: string;
  model: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  storyBible: StoryBible;
  feature?: NovelcrafterFeatureSlot;
  bibleTarget?: NovelcrafterBibleTarget;
  writeMode?: NovelcrafterWriteMode;
  writeLengthWords?: number;
  wizardTask?: NovelcrafterWizardTask;
  chapterTitle?: string;
  chapterScenes?: string;
  chapterProse?: string;
  previousChapterProseTail?: string;
  previousChapterSummaries?: string;
  customInstruction?: string;
  emptyStreamErrorMessage?: string;
  streamErrorFallbackMessage?: string;
  signal?: AbortSignal;
  onToken?: (accumulatedText: string) => void;
  onThinking?: (accumulatedThinking: string) => void;
}

export async function runNovelcrafterWizardStream(params: RunWizardStreamParams): Promise<string> {
  const {
    conversationId,
    model,
    allowedModelIds,
    routing,
    storyBible,
    feature = "bible",
    bibleTarget,
    writeMode,
    writeLengthWords,
    wizardTask,
    chapterTitle = "",
    chapterScenes = "",
    chapterProse = "",
    previousChapterProseTail = "",
    previousChapterSummaries = "",
    customInstruction = "",
    signal,
    onToken,
    onThinking,
  } = params;
  await ensurePromptStudioHydrated();
  const aiOutputLanguage = usePromptStudioStore.getState().settings.aiOutputLanguage;
  const body = buildNovelcrafterStreamRequestBody({
    conversationId,
    options: {
      selectedModel: model,
      allowedModelIds,
      routing,
      storyBible,
      chapterTitle,
      chapterScenes,
      chapterProse,
      previousChapterProseTail,
      previousChapterSummaries,
    },
    params: {
      feature,
      bibleTarget,
      writeMode,
      writeLengthWords,
      wizardTask,
      actionMode: "generate",
      customInstruction,
      aiOutputLanguage,
    },
  });

  const res = await fetch("/api/novelcrafter/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    throw new Error(await parseStreamHttpError(res));
  }

  if (!res.body) {
    throw new Error(params.emptyStreamErrorMessage ?? "Empty SSE response stream");
  }

  let accumulated = "";
  let accumulatedThinking = "";
  let streamError: string | null = null;

  await readNovelcrafterSseStream(res.body, (frame) => {
    const parsed = parseNovelcrafterSseFrame(frame);
    if (!parsed) return;
    if (parsed.eventType === "thinking" && typeof parsed.parsedData.t === "string") {
      accumulatedThinking += parsed.parsedData.t;
      onThinking?.(accumulatedThinking);
    } else if (parsed.eventType === "token" && typeof parsed.parsedData.t === "string") {
      accumulated += parsed.parsedData.t;
      onToken?.(accumulated);
    } else if (parsed.eventType === "error") {
      const msg =
        typeof parsed.parsedData.message === "string"
          ? parsed.parsedData.message
          : typeof parsed.parsedData.error === "string"
            ? parsed.parsedData.error
            : (params.streamErrorFallbackMessage ?? "Stream error");
      streamError = msg;
    }
  });

  if (streamError) {
    throw new Error(streamError);
  }

  return accumulated;
}
