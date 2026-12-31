// src/app/api/chat-stream/chatStreamQuotaLifecycle.ts
// Monotonic pre-token daily message quota refund guard for /api/chat-stream SSE responses.

export interface ChatQuotaCommitGuard {
  onFirstModelOutput: () => void;
  releaseIfUncommitted: () => Promise<void>;
  isCommitted: () => boolean;
}

const MODEL_OUTPUT_META_TYPES = new Set([
  "functionCall",
  "generatedImage",
  "imageGenStatus",
  "codeExecutionStatus",
  "webSearchStatus",
  "webFetchStatus",
  "safety",
  "sources",
]);

/**
 * Tracks whether a streaming turn has produced any model output or tool invocation.
 * Releases reserved quota at most once when settled before the first model output.
 */
export function createChatQuotaCommitGuard(
  release: () => Promise<void>,
  onReleaseError?: (err: unknown) => void
): ChatQuotaCommitGuard {
  let committed = false;
  let releasePromise: Promise<void> | null = null;

  return {
    onFirstModelOutput: () => {
      if (releasePromise !== null) return;
      committed = true;
    },
    releaseIfUncommitted: () => {
      if (committed) return Promise.resolve();
      if (!releasePromise) {
        releasePromise = Promise.resolve()
          .then(() => release())
          .catch((err: unknown) => {
            onReleaseError?.(err);
          });
      }
      return releasePromise;
    },
    isCommitted: () => committed,
  };
}

function isModelOutputSseFrame(rawFrame: string): boolean {
  let eventName = "";
  const dataLines: string[] = [];

  for (const rawLine of rawFrame.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith(":")) continue;
    if (rawLine.startsWith("event:")) {
      eventName = rawLine.slice(6).trim();
    } else if (rawLine.startsWith("data:")) {
      dataLines.push(rawLine.slice(5).trimStart());
    }
  }

  if (eventName === "token" || eventName === "thinking") return true;
  if (dataLines.length === 0) return false;

  const dataStr = dataLines.join("\n").trim();
  if (!dataStr || dataStr === "[DONE]") return false;

  try {
    const parsed = JSON.parse(dataStr) as { type?: unknown };
    if (parsed && typeof parsed === "object" && typeof parsed.type === "string") {
      if (parsed.type === "token" || parsed.type === "thinking") return true;
      if (eventName === "meta" || eventName === "") {
        return MODEL_OUTPUT_META_TYPES.has(parsed.type);
      }
    }
  } catch {
    // Incomplete or non-JSON data payload cannot prove model output
  }
  return false;
}

export interface ChatStreamTelemetrySummary {
  firstOutputAtMs: number | null;
  settledAtMs: number;
  responseModel?: string;
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
  outputChars: number;
  hasErrorFrame: boolean;
}

function parseSseTelemetryFrame(
  rawFrame: string,
  state: {
    responseModel?: string;
    inputTokens?: number;
    outputTokens?: number;
    cachedInputTokens?: number;
    outputChars: number;
    hasErrorFrame: boolean;
  }
): boolean {
  let eventName = "";
  const dataLines: string[] = [];

  for (const rawLine of rawFrame.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith(":")) continue;
    if (rawLine.startsWith("event:")) {
      eventName = rawLine.slice(6).trim();
    } else if (rawLine.startsWith("data:")) {
      dataLines.push(rawLine.slice(5).trimStart());
    }
  }

  if (eventName === "error") {
    state.hasErrorFrame = true;
    return false;
  }
  const isNamedOutput = eventName === "token" || eventName === "thinking";
  if (dataLines.length === 0) return isNamedOutput;

  const dataStr = dataLines.join("\n").trim();
  if (!dataStr || dataStr === "[DONE]") return isNamedOutput;

  try {
    const parsed = JSON.parse(dataStr) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return isNamedOutput;

    if (eventName === "done" && parsed.ok === false) {
      state.hasErrorFrame = true;
      return false;
    }

    if (eventName === "token" || parsed.type === "token") {
      const tokenStr =
        typeof parsed.t === "string"
          ? parsed.t
          : typeof parsed.token === "string"
            ? parsed.token
            : "";
      state.outputChars += tokenStr.length;
      return true;
    }

    if (eventName === "thinking" || parsed.type === "thinking") {
      const thinkStr =
        typeof parsed.thinking === "string"
          ? parsed.thinking
          : typeof parsed.t === "string"
            ? parsed.t
            : typeof parsed.content === "string"
              ? parsed.content
              : "";
      state.outputChars += thinkStr.length;
      return true;
    }

    if (parsed.type === "model" && typeof parsed.model === "string" && parsed.model.trim()) {
      state.responseModel = parsed.model.trim();
      return false;
    }

    if (parsed.type === "usageMetadata") {
      const pCount = parsed.promptTokenCount;
      const cCount = parsed.candidatesTokenCount;
      const tCount = parsed.thoughtsTokenCount;
      const cachedCount = parsed.cachedContentTokenCount;
      if (typeof pCount === "number" && Number.isFinite(pCount)) {
        state.inputTokens = Math.max(0, Math.floor(pCount));
      }
      const outSum =
        (typeof cCount === "number" && Number.isFinite(cCount)
          ? Math.max(0, Math.floor(cCount))
          : 0) +
        (typeof tCount === "number" && Number.isFinite(tCount)
          ? Math.max(0, Math.floor(tCount))
          : 0);
      if (outSum > 0 || (typeof cCount === "number" && Number.isFinite(cCount))) {
        state.outputTokens = outSum;
      }
      if (typeof cachedCount === "number" && Number.isFinite(cachedCount)) {
        state.cachedInputTokens = Math.max(0, Math.floor(cachedCount));
      }
      return false;
    }

    if (typeof parsed.type === "string" && (eventName === "meta" || eventName === "")) {
      return MODEL_OUTPUT_META_TYPES.has(parsed.type);
    }
  } catch {
    // Incomplete or non-JSON data payload cannot prove model output
  }
  return isNamedOutput;
}

export interface WrapChatStreamQuotaHooks {
  signal?: AbortSignal;
  onFirstModelOutput?: () => void;
  onStreamSettled?: () => Promise<void>;
  onTelemetrySummary?: (summary: ChatStreamTelemetrySummary) => void;
}

/**
 * Wraps an SSE ReadableStream using lazy pull() backpressure so pre-output aborts or errors
 * settle quota refunds safely without overtaking already-buffered model output chunks.
 * Passively collects TTFT, output char count, usageMetadata, and error flags when `onTelemetrySummary` is set.
 */
export function wrapChatStreamForQuotaLifecycle(
  source: ReadableStream<Uint8Array>,
  hooks: WrapChatStreamQuotaHooks
): ReadableStream<Uint8Array> {
  const { signal, onFirstModelOutput, onStreamSettled, onTelemetrySummary } = hooks;
  const reader = source.getReader();
  void reader.closed.catch(() => undefined);

  const decoder = new TextDecoder("utf-8");
  let sseBuffer = "";
  let firstOutputSeen = false;
  let firstOutputAtMs: number | null = null;
  let settled = false;
  let settlePromise: Promise<void> | null = null;
  let pullInFlight = false;
  let abortRequested = false;
  const telemetryState: {
    responseModel?: string;
    inputTokens?: number;
    outputTokens?: number;
    cachedInputTokens?: number;
    outputChars: number;
    hasErrorFrame: boolean;
  } = {
    outputChars: 0,
    hasErrorFrame: false,
  };

  const shouldParseFrames = () => !firstOutputSeen || Boolean(onTelemetrySummary);

  const markOutputSeen = () => {
    if (firstOutputSeen) return;
    firstOutputSeen = true;
    firstOutputAtMs = Date.now();
    if (!onTelemetrySummary) {
      sseBuffer = "";
    }
    onFirstModelOutput?.();
  };

  const scanText = (chunkText: string, flush = false) => {
    if (!shouldParseFrames()) return;
    sseBuffer += chunkText;
    const parts = sseBuffer.split(/\r?\n\r?\n/);
    if (flush) {
      sseBuffer = "";
      for (const frame of parts) {
        if (!frame) continue;
        if (onTelemetrySummary) {
          if (parseSseTelemetryFrame(frame, telemetryState)) {
            markOutputSeen();
          }
        } else if (!firstOutputSeen && isModelOutputSseFrame(frame)) {
          markOutputSeen();
          return;
        }
      }
      return;
    }
    sseBuffer = parts.pop() ?? "";
    for (const frame of parts) {
      if (!frame) continue;
      if (onTelemetrySummary) {
        if (parseSseTelemetryFrame(frame, telemetryState)) {
          markOutputSeen();
        }
      } else if (!firstOutputSeen && isModelOutputSseFrame(frame)) {
        markOutputSeen();
        return;
      }
    }
  };

  const onAbort = () => {
    abortRequested = true;
    void reader.cancel(signal?.reason).catch(() => undefined);
    if (!pullInFlight) {
      void settleOnce();
    }
  };

  const settleOnce = (): Promise<void> => {
    if (!settled) {
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      if (onTelemetrySummary) {
        try {
          onTelemetrySummary({
            firstOutputAtMs,
            settledAtMs: Date.now(),
            responseModel: telemetryState.responseModel,
            inputTokens: telemetryState.inputTokens,
            outputTokens: telemetryState.outputTokens,
            cachedInputTokens: telemetryState.cachedInputTokens,
            outputChars: telemetryState.outputChars,
            hasErrorFrame: telemetryState.hasErrorFrame,
          });
        } catch {
          // Telemetry callbacks must never break stream settlement
        }
      }
      settlePromise = Promise.resolve().then(() => onStreamSettled?.());
    }
    return settlePromise ?? Promise.resolve();
  };

  if (signal) {
    if (signal.aborted) {
      onAbort();
    } else {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  }

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (settled) {
        try {
          controller.close();
        } catch {
          // Stream already closed or cancelled
        }
        return;
      }

      pullInFlight = true;
      try {
        const { done, value } = await reader.read();
        if (done) {
          scanText(decoder.decode(), true);
          await settleOnce();
          try {
            controller.close();
          } catch {
            // Stream already closed or cancelled
          }
          return;
        }

        if (shouldParseFrames()) {
          scanText(decoder.decode(value, { stream: true }), false);
        }
        controller.enqueue(value);

        if (abortRequested) {
          scanText(decoder.decode(), true);
          await settleOnce();
          try {
            controller.close();
          } catch {
            // Stream already closed or cancelled
          }
        }
      } catch (err: unknown) {
        telemetryState.hasErrorFrame = true;
        scanText(decoder.decode(), true);
        await settleOnce();
        try {
          controller.error(err);
        } catch {
          // Downstream already cancelled
        }
      } finally {
        pullInFlight = false;
      }
    },
    async cancel(reason) {
      abortRequested = true;
      await reader.cancel(reason).catch(() => undefined);
      await settleOnce();
    },
  });
}
