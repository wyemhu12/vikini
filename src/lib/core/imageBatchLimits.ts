// /lib/core/imageBatchLimits.ts
// Pure, client-safe types, defaults, normalization, and strict validation for rank-based image batch limits.

export const MIN_IMAGE_BATCH_SIZE = 1;
export const MAX_IMAGE_BATCH_SIZE = 4;
export const MAX_IMAGE_BATCH_QUOTA = 9999;

export interface BatchGenLimitConfig {
  maxBatchSize: number;
  quotas: Record<number, number>;
}

const FAIL_CLOSED_BATCH_LIMIT: BatchGenLimitConfig = {
  maxBatchSize: 1,
  quotas: {},
};

export const DEFAULT_IMAGE_BATCH_LIMITS: Record<string, BatchGenLimitConfig> = {
  not_whitelisted: { maxBatchSize: 1, quotas: {} },
  basic: { maxBatchSize: 2, quotas: { 2: 10 } },
  pro: { maxBatchSize: 3, quotas: { 2: 10, 3: 10 } },
  admin: { maxBatchSize: 4, quotas: { 2: 999, 3: 999, 4: 999 } },
};

const VALID_QUOTA_KEY_RE = /^[2-4]$/;
const APPROVED_BATCH_RANKS: ReadonlySet<string> = new Set(["basic", "pro", "admin"]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneBatchConfig(cfg: BatchGenLimitConfig): BatchGenLimitConfig {
  return {
    maxBatchSize: cfg.maxBatchSize,
    quotas: { ...cfg.quotas },
  };
}

/**
 * Strictly validates an untrusted image_batch_limits payload (e.g. from Admin PATCH requests).
 * Rejects non-objects, arrays, floats, keys outside 2..maxBatchSize, negative/oversized quotas,
 * and prototype-like keys.
 */
export function parseStrictImageBatchLimits(
  raw: unknown
): { ok: true; value: BatchGenLimitConfig } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: "image_batch_limits must be a plain object" };
  }

  const maxBatchSize = raw.maxBatchSize;
  if (
    typeof maxBatchSize !== "number" ||
    !Number.isInteger(maxBatchSize) ||
    maxBatchSize < MIN_IMAGE_BATCH_SIZE ||
    maxBatchSize > MAX_IMAGE_BATCH_SIZE
  ) {
    return {
      ok: false,
      error: `image_batch_limits.maxBatchSize must be an integer between ${MIN_IMAGE_BATCH_SIZE} and ${MAX_IMAGE_BATCH_SIZE}`,
    };
  }

  if (!isPlainRecord(raw.quotas)) {
    return { ok: false, error: "image_batch_limits.quotas must be a plain object" };
  }

  const normalizedQuotas: Record<number, number> = {};
  for (const key of Object.keys(raw.quotas)) {
    if (!VALID_QUOTA_KEY_RE.test(key)) {
      return {
        ok: false,
        error: `image_batch_limits.quotas contains invalid batch size key "${key}"`,
      };
    }
    const size = Number(key);
    if (size > maxBatchSize) {
      return {
        ok: false,
        error: `image_batch_limits.quotas key "${key}" exceeds maxBatchSize ${maxBatchSize}`,
      };
    }
    const quota = raw.quotas[key];
    if (
      typeof quota !== "number" ||
      !Number.isInteger(quota) ||
      quota < 0 ||
      quota > MAX_IMAGE_BATCH_QUOTA
    ) {
      return {
        ok: false,
        error: `image_batch_limits.quotas["${key}"] must be an integer between 0 and ${MAX_IMAGE_BATCH_QUOTA}`,
      };
    }
    normalizedQuotas[size] = quota;
  }

  return {
    ok: true,
    value: {
      maxBatchSize,
      quotas: normalizedQuotas,
    },
  };
}

/**
 * Normalizes a stored or cached image_batch_limits value for a given rank.
 * Always fails closed to { maxBatchSize: 1, quotas: {} } for not_whitelisted or unknown ranks.
 */
export function normalizeImageBatchLimits(raw: unknown, rank: string): BatchGenLimitConfig {
  if (!APPROVED_BATCH_RANKS.has(rank)) {
    return cloneBatchConfig(FAIL_CLOSED_BATCH_LIMIT);
  }

  const fallback = DEFAULT_IMAGE_BATCH_LIMITS[rank] ?? FAIL_CLOSED_BATCH_LIMIT;
  if (!isPlainRecord(raw)) {
    return cloneBatchConfig(fallback);
  }

  const rawMax = raw.maxBatchSize;
  const maxBatchSize =
    typeof rawMax === "number" &&
    Number.isInteger(rawMax) &&
    rawMax >= MIN_IMAGE_BATCH_SIZE &&
    rawMax <= MAX_IMAGE_BATCH_SIZE
      ? rawMax
      : fallback.maxBatchSize;

  const quotas: Record<number, number> = {};
  if (isPlainRecord(raw.quotas)) {
    for (const key of Object.keys(raw.quotas)) {
      if (!VALID_QUOTA_KEY_RE.test(key)) continue;
      const size = Number(key);
      if (size > maxBatchSize) continue;
      const value = raw.quotas[key];
      if (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 0 &&
        value <= MAX_IMAGE_BATCH_QUOTA
      ) {
        quotas[size] = value;
      }
    }
  } else {
    for (let size = 2; size <= maxBatchSize; size += 1) {
      if (typeof fallback.quotas[size] === "number") {
        quotas[size] = fallback.quotas[size];
      }
    }
  }

  return { maxBatchSize, quotas };
}

/**
 * Returns true when a raw config matches the fail-closed not_whitelisted batch limit.
 */
export function isNotWhitelistedBatchConfig(raw: BatchGenLimitConfig): boolean {
  return raw.maxBatchSize === 1 && Object.keys(raw.quotas).length === 0;
}
