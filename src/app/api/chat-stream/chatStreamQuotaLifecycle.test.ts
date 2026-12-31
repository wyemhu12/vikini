import { describe, expect, it, vi } from "vitest";
import {
  createChatQuotaCommitGuard,
  wrapChatStreamForQuotaLifecycle,
} from "./chatStreamQuotaLifecycle";

const encoder = new TextEncoder();

async function drainStream(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

describe("chatStreamQuotaLifecycle (D7-F06)", () => {
  it("releases quota exactly once before first output and locks permanently after first output", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const guard = createChatQuotaCommitGuard(release);

    await guard.releaseIfUncommitted();
    await guard.releaseIfUncommitted();
    expect(release).toHaveBeenCalledTimes(1);
    expect(guard.isCommitted()).toBe(false);

    // Late output after release started does not flip committed
    guard.onFirstModelOutput();
    expect(guard.isCommitted()).toBe(false);

    // Committed guard never releases
    const release2 = vi.fn().mockResolvedValue(undefined);
    const guard2 = createChatQuotaCommitGuard(release2);
    guard2.onFirstModelOutput();
    expect(guard2.isCommitted()).toBe(true);
    await guard2.releaseIfUncommitted();
    expect(release2).not.toHaveBeenCalled();
  });

  it("swallows and reports release errors safely without unhandled rejections", async () => {
    const onReleaseError = vi.fn();
    const release = vi.fn().mockRejectedValue(new Error("DB down"));
    const guard = createChatQuotaCommitGuard(release, onReleaseError);

    await expect(guard.releaseIfUncommitted()).resolves.toBeUndefined();
    expect(onReleaseError).toHaveBeenCalledTimes(1);
  });

  it("refunds quota when stream emits only initial metadata/error or aborts before model output", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const guard = createChatQuotaCommitGuard(release);
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(': keepalive\n\nevent: meta\ndata: {"type":"init"}\n\n'));
        controller.enqueue(
          encoder.encode('event: error\ndata: {"message":"Upstream down","code":"ERR"}\n\n')
        );
        controller.close();
      },
    });

    const wrapped = wrapChatStreamForQuotaLifecycle(source, {
      onFirstModelOutput: guard.onFirstModelOutput,
      onStreamSettled: guard.releaseIfUncommitted,
    });
    const text = await drainStream(wrapped);
    expect(text).toContain("Upstream down");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("commits quota across split multi-byte UTF-8 and TCP chunks for token, thinking, and model meta events", async () => {
    const cases = [
      'event: token\ndata: {"token":"Xin chào"}\n\n',
      'event: thinking\ndata: {"content":"Step 1"}\n\n',
      'event: meta\ndata: {"type":"functionCall","name":"get_weather"}\n\n',
      'event: meta\ndata: {"type":"generatedImage","image":{}}\n\n',
      'data: {"type":"token","data":{"token":"bare"}}\n\n',
    ];

    for (const payload of cases) {
      const release = vi.fn().mockResolvedValue(undefined);
      const guard = createChatQuotaCommitGuard(release);
      const bytes = encoder.encode(payload);
      const mid = Math.floor(bytes.length / 2);
      const source = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes.subarray(0, mid));
          controller.enqueue(bytes.subarray(mid));
          controller.close();
        },
      });

      const wrapped = wrapChatStreamForQuotaLifecycle(source, {
        onFirstModelOutput: guard.onFirstModelOutput,
        onStreamSettled: guard.releaseIfUncommitted,
      });
      expect(await drainStream(wrapped)).toBe(payload);
      expect(guard.isCommitted()).toBe(true);
      expect(release).not.toHaveBeenCalled();
    }
  });

  it("handles synthetic errored stream and AbortSignal cancel without deadlock or unhandled rejection", async () => {
    const releaseErr = vi.fn().mockResolvedValue(undefined);
    const guardErr = createChatQuotaCommitGuard(releaseErr);
    const erroredSource = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("Synthetic failure"));
      },
    });
    const wrappedErr = wrapChatStreamForQuotaLifecycle(erroredSource, {
      onFirstModelOutput: guardErr.onFirstModelOutput,
      onStreamSettled: guardErr.releaseIfUncommitted,
    });
    await expect(drainStream(wrappedErr)).rejects.toThrow("Synthetic failure");
    expect(releaseErr).toHaveBeenCalledTimes(1);

    const ac = new AbortController();
    const releaseAbort = vi.fn().mockResolvedValue(undefined);
    const guardAbort = createChatQuotaCommitGuard(releaseAbort);
    const hangingSource = new ReadableStream<Uint8Array>({
      start() {
        // Intentionally never emits until cancelled
      },
    });
    const wrappedAbort = wrapChatStreamForQuotaLifecycle(hangingSource, {
      signal: ac.signal,
      onFirstModelOutput: guardAbort.onFirstModelOutput,
      onStreamSettled: guardAbort.releaseIfUncommitted,
    });
    const readPromise = drainStream(wrappedAbort);
    ac.abort();
    await readPromise;
    expect(releaseAbort).toHaveBeenCalledTimes(1);
  });

  it("D9-F01: passively collects responseModel, usageMetadata, outputChars, TTFT, and error frames", async () => {
    const onTelemetrySummary = vi.fn();
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('event: meta\ndata: {"type":"model","model":"gemini-4-hydrogen"}\n\n')
        );
        controller.enqueue(encoder.encode('event: token\ndata: {"t":"Hello world"}\n\n'));
        controller.enqueue(
          encoder.encode(
            'event: meta\ndata: {"type":"usageMetadata","promptTokenCount":120,"candidatesTokenCount":50,"thoughtsTokenCount":10,"cachedContentTokenCount":20}\n\n'
          )
        );
        controller.enqueue(encoder.encode('event: done\ndata: {"ok":false}\n\n'));
        controller.close();
      },
    });

    const wrapped = wrapChatStreamForQuotaLifecycle(source, {
      onTelemetrySummary,
    });
    await drainStream(wrapped);

    expect(onTelemetrySummary).toHaveBeenCalledTimes(1);
    const summary = onTelemetrySummary.mock.calls[0]?.[0] as {
      firstOutputAtMs: number | null;
      responseModel?: string;
      inputTokens?: number;
      outputTokens?: number;
      cachedInputTokens?: number;
      outputChars: number;
      hasErrorFrame: boolean;
    };
    expect(summary.firstOutputAtMs).not.toBeNull();
    expect(summary.responseModel).toBe("gemini-4-hydrogen");
    expect(summary.inputTokens).toBe(120);
    expect(summary.outputTokens).toBe(60);
    expect(summary.cachedInputTokens).toBe(20);
    expect(summary.outputChars).toBe(11);
    expect(summary.hasErrorFrame).toBe(true);
  });

  it("MINOR-06: counts parsed.thinking payload characters in telemetry outputChars", async () => {
    const onTelemetrySummary = vi.fn();
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: thinking\ndata: {"thinking":"Step 1"}\n\n'));
        controller.enqueue(encoder.encode('event: token\ndata: {"t":"Done"}\n\n'));
        controller.close();
      },
    });

    const wrapped = wrapChatStreamForQuotaLifecycle(source, { onTelemetrySummary });
    await drainStream(wrapped);

    expect(onTelemetrySummary).toHaveBeenCalledTimes(1);
    const summary = onTelemetrySummary.mock.calls[0]?.[0] as { outputChars: number };
    expect(summary.outputChars).toBe(10); // "Step 1" (6) + "Done" (4)
  });
});
