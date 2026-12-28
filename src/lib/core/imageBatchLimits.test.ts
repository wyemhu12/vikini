import { describe, expect, it } from "vitest";
import {
  DEFAULT_IMAGE_BATCH_LIMITS,
  isNotWhitelistedBatchConfig,
  normalizeImageBatchLimits,
  parseStrictImageBatchLimits,
} from "./imageBatchLimits";

describe("imageBatchLimits", () => {
  it("TC-IBL-01: accepts valid image_batch_limits payloads", () => {
    expect(parseStrictImageBatchLimits({ maxBatchSize: 3, quotas: { 2: 15, 3: 5 } })).toEqual({
      ok: true,
      value: { maxBatchSize: 3, quotas: { 2: 15, 3: 5 } },
    });

    expect(parseStrictImageBatchLimits({ maxBatchSize: 1, quotas: {} })).toEqual({
      ok: true,
      value: { maxBatchSize: 1, quotas: {} },
    });

    expect(parseStrictImageBatchLimits({ maxBatchSize: 4, quotas: { 2: 0, 4: 9999 } })).toEqual({
      ok: true,
      value: { maxBatchSize: 4, quotas: { 2: 0, 4: 9999 } },
    });
  });

  it("TC-IBL-NP: rejects invalid types, ranges, floats, out-of-range keys, and prototype keys", () => {
    const invalidInputs: unknown[] = [
      null,
      undefined,
      [],
      "invalid",
      { maxBatchSize: 0, quotas: {} },
      { maxBatchSize: 5, quotas: {} },
      { maxBatchSize: 2.5, quotas: {} },
      { maxBatchSize: 2, quotas: [] },
      { maxBatchSize: 2, quotas: { 4: 10 } },
      { maxBatchSize: 2, quotas: { 1: 10 } },
      { maxBatchSize: 2, quotas: { 2: -1 } },
      { maxBatchSize: 2, quotas: { 2: 10000 } },
      { maxBatchSize: 2, quotas: { 2: 1.5 } },
      { maxBatchSize: 2, quotas: { 2: "10" } },
      JSON.parse('{"maxBatchSize": 2, "quotas": {"__proto__": 10}}'),
      { maxBatchSize: 2, quotas: { constructor: 10 } },
    ];

    for (const input of invalidInputs) {
      expect(parseStrictImageBatchLimits(input).ok).toBe(false);
    }
  });

  it("fails closed for not_whitelisted and unknown ranks and normalizes valid rank defaults", () => {
    expect(
      normalizeImageBatchLimits({ maxBatchSize: 4, quotas: { 2: 999 } }, "not_whitelisted")
    ).toEqual({
      maxBatchSize: 1,
      quotas: {},
    });
    expect(normalizeImageBatchLimits({ maxBatchSize: 4, quotas: { 2: 999 } }, "unknown")).toEqual({
      maxBatchSize: 1,
      quotas: {},
    });
    expect(normalizeImageBatchLimits(null, "pro")).toEqual(DEFAULT_IMAGE_BATCH_LIMITS.pro);
    expect(
      normalizeImageBatchLimits({ maxBatchSize: 2, quotas: { 2: 7, 3: 5, 9: 10 } }, "basic")
    ).toEqual({
      maxBatchSize: 2,
      quotas: { 2: 7 },
    });
    expect(isNotWhitelistedBatchConfig({ maxBatchSize: 1, quotas: {} })).toBe(true);
    expect(isNotWhitelistedBatchConfig({ maxBatchSize: 2, quotas: {} })).toBe(false);
  });

  it("TC-P21-01: populates quotas from rank fallback when raw quotas are missing", () => {
    expect(normalizeImageBatchLimits({ maxBatchSize: 3 }, "pro")).toEqual({
      maxBatchSize: 3,
      quotas: { 2: 10, 3: 10 },
    });
  });
});
