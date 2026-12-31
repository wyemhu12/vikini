import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  extractRetryAfterMs,
  isTransientUpstreamStreamError,
  withPreTokenStreamRetry,
} from "./streamRetry";

describe("streamRetry (D7-F04)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("extracts Retry-After seconds, HTTP-date, numeric property, and Gemini message format", () => {
    const now = Date.UTC(2026, 11, 31, 0, 0, 0);
    expect(extractRetryAfterMs({ headers: new Headers({ "Retry-After": "3" }) }, now)).toBe(3000);
    expect(extractRetryAfterMs({ headers: { "retry-after": "2.5" } }, now)).toBe(2500);
    expect(
      extractRetryAfterMs({ headers: { "Retry-After": new Date(now + 4000).toUTCString() } }, now)
    ).toBe(4000);
    expect(extractRetryAfterMs({ retryAfter: 5 }, now)).toBe(5000);
    expect(extractRetryAfterMs({ message: "Please retry in 1.2s." }, now)).toBe(1200);
    expect(extractRetryAfterMs({ message: "plain error" }, now)).toBeUndefined();
  });

  it("classifies retryable 429/502/503/504 and transport codes while rejecting non-retryable errors", () => {
    expect(isTransientUpstreamStreamError({ status: 429 })).toBe(true);
    expect(isTransientUpstreamStreamError({ status: 502 })).toBe(true);
    expect(isTransientUpstreamStreamError({ status: 503 })).toBe(true);
    expect(isTransientUpstreamStreamError({ statusCode: 504 })).toBe(true);
    expect(isTransientUpstreamStreamError({ code: "ECONNRESET" })).toBe(true);
    expect(isTransientUpstreamStreamError({ cause: { code: "ETIMEDOUT" } })).toBe(true);

    // Non-retryable statuses, abort/timeout, quota/billing, or Retry-After > 10s
    expect(isTransientUpstreamStreamError({ status: 400 })).toBe(false);
    expect(isTransientUpstreamStreamError({ status: 401 })).toBe(false);
    expect(isTransientUpstreamStreamError({ status: 402 })).toBe(false);
    expect(isTransientUpstreamStreamError({ status: 403 })).toBe(false);
    expect(isTransientUpstreamStreamError({ status: 404 })).toBe(false);
    expect(isTransientUpstreamStreamError({ status: 500 })).toBe(false);
    expect(isTransientUpstreamStreamError({ name: "AbortError", status: 503 })).toBe(false);
    expect(isTransientUpstreamStreamError({ name: "StreamTimeoutError", status: 503 })).toBe(false);
    expect(
      isTransientUpstreamStreamError({ status: 429, error: { code: "insufficient_quota" } })
    ).toBe(false);
    expect(
      isTransientUpstreamStreamError({
        status: 429,
        message: "Not available on the free tier",
      })
    ).toBe(false);
    expect(isTransientUpstreamStreamError({ status: 429, headers: { "Retry-After": "12" } })).toBe(
      false
    );
  });

  it("retries up to maxRetries with full jitter + Retry-After and succeeds when upstream recovers", async () => {
    const onRetry = vi.fn();
    const op = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce({ status: 503 })
      .mockRejectedValueOnce({ status: 429, headers: { "Retry-After": "1" } })
      .mockResolvedValueOnce("ok");

    const promise = withPreTokenStreamRetry(op, {
      random: () => 0.5,
      baseDelayMs: 400,
      maxDelayMs: 4000,
      onRetry,
    });

    await vi.advanceTimersByTimeAsync(200);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await promise).toBe("ok");
    expect(op).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry.mock.calls[0][0]).toMatchObject({ attempt: 1, delayMs: 200, status: 503 });
    expect(onRetry.mock.calls[1][0]).toMatchObject({ attempt: 2, delayMs: 1000, status: 429 });
  });

  it("never retries once canRetry returns false or Retry-After exceeds maxRetryAfterMs", async () => {
    let emitted = false;
    const opAfterOutput = vi.fn(async () => {
      emitted = true;
      throw { status: 503 };
    });
    await expect(
      withPreTokenStreamRetry(opAfterOutput, { canRetry: () => !emitted })
    ).rejects.toMatchObject({ status: 503 });
    expect(opAfterOutput).toHaveBeenCalledTimes(1);

    const opSlowRetry = vi
      .fn()
      .mockRejectedValue({ status: 429, headers: { "Retry-After": "12" } });
    await expect(withPreTokenStreamRetry(opSlowRetry)).rejects.toMatchObject({ status: 429 });
    expect(opSlowRetry).toHaveBeenCalledTimes(1);
  });

  it("aborts sleep immediately when AbortSignal fires and clears pending timer", async () => {
    const controller = new AbortController();
    const clearSpy = vi.spyOn(globalThis, "clearTimeout");
    const op = vi.fn().mockRejectedValue({ status: 503 });

    const promise = withPreTokenStreamRetry(op, {
      signal: controller.signal,
      random: () => 1,
      baseDelayMs: 2000,
    });
    const caught = expect(promise).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await caught;
    expect(op).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalled();
  });
});
