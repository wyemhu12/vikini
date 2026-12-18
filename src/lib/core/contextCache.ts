// /lib/core/contextCache.ts
// Explicit Context Caching for Gemini API
//
// Strategy B: Composite Cache - caches system instruction + tools + toolConfig together
// Strategy D: Content Cache - caches large KB/RAG documents for project conversations
//
// Gemini API constraint: cachedContent cannot coexist with system_instruction,
// tools, or tool_config in generateContent requests. ALL must be inside the cache.
//
// @see https://ai.google.dev/gemini-api/docs/caching

import crypto from "crypto";
import { getGenAIClient } from "@/lib/core/genaiClient";
import { logger } from "@/lib/utils/logger";

const cacheLogger = logger.withContext("contextCache");

/**
 * Minimum input token count for explicit caching to be effective.
 * Gemini 2.5+: varies per model, generally ~1024-2048 tokens minimum.
 * Below this threshold, caching overhead exceeds the savings.
 */
const MIN_CACHEABLE_CHARS = 4096; // ~1024 tokens (rough estimate at 4 chars/token)

/**
 * Default TTL for cached content in seconds.
 * GEM personas are typically stable across sessions - 1 hour is a good balance
 * between cost savings and storage fees.
 */
const DEFAULT_CACHE_TTL_SECONDS = 3600; // 1 hour

/**
 * Hard ceiling for in-memory active cache tracking to prevent unbounded RAM growth.
 */
const MAX_ACTIVE_CACHES = 500;

/**
 * In-memory map of cache names keyed by a composite key.
 * Format: `{type}:{userHash}:{model}:{hash}` -> `cachedContents/{id}`
 */
const activeCacheNames = new Map<string, { name: string; expiresAt: number }>();

/**
 * Cryptographic SHA-256 hash (128-bit truncated hex) for collision-resistant cache keys.
 */
function hashString(str: string): string {
  return crypto.createHash("sha256").update(str).digest("hex").slice(0, 32);
}

/**
 * Shared bounded insertion helper for both Composite and KB caches.
 * Lazily evicts expired entries first, then evicts the earliest-expiring entry if still at ceiling.
 */
function setBoundedCache(cacheKey: string, name: string, expiresAt: number, now: number): void {
  if (!activeCacheNames.has(cacheKey) && activeCacheNames.size >= MAX_ACTIVE_CACHES) {
    for (const [k, entry] of activeCacheNames) {
      if (entry.expiresAt <= now) {
        activeCacheNames.delete(k);
      }
    }
  }

  if (!activeCacheNames.has(cacheKey) && activeCacheNames.size >= MAX_ACTIVE_CACHES) {
    let evictKey: string | null = null;
    let earliestExpiry = Infinity;
    for (const [k, entry] of activeCacheNames) {
      if (entry.expiresAt < earliestExpiry) {
        earliestExpiry = entry.expiresAt;
        evictKey = k;
      }
    }
    if (evictKey !== null) {
      activeCacheNames.delete(evictKey);
    }
  }

  activeCacheNames.set(cacheKey, { name, expiresAt });
}

// ============================================
// Strategy B: Composite Cache (SysInstruction + Tools)
// ============================================

/**
 * Configuration for composite cache creation.
 * Includes userId (mandatory tenant isolation), system instruction, tools, and toolConfig -
 * all fields that CANNOT be sent alongside cachedContent in generateContent requests.
 */
export interface CompositeCacheConfig {
  userId: string;
  model: string;
  systemInstruction: string;
  tools?: Array<Record<string, unknown>>;
  toolConfig?: Record<string, unknown>;
}

interface CacheResult {
  /** The cache name to pass to generateContent config */
  cacheName: string;
  /** Whether this was a cache hit (reused) or miss (newly created) */
  cacheHit: boolean;
}

/**
 * Build a tenant-scoped composite cache key from userId + model + system instruction + tools fingerprint.
 * Different users and tool combinations (web search on/off) always produce distinct cache keys.
 */
function buildCompositeCacheKey(config: CompositeCacheConfig): string {
  const userHash = hashString(config.userId);
  const sysHash = hashString(config.systemInstruction);
  const toolsHash = config.tools?.length ? hashString(JSON.stringify(config.tools)) : "nt"; // no-tools
  const toolConfigHash = config.toolConfig ? hashString(JSON.stringify(config.toolConfig)) : "nc"; // no-config
  return `comp:${userHash}:${config.model}:${sysHash}:${toolsHash}:${toolConfigHash}`;
}

/**
 * Get or create a composite cache containing system instruction + tools.
 *
 * Strategy B: By including tools in the cache, we avoid the API conflict
 * where cachedContent + tools in the same request causes 400 error.
 *
 * Flow:
 * 1. Build composite key from model + sysInstruction + tools hash
 * 2. Check in-memory map for active cache
 * 3. If miss, create via `ai.caches.create()` with all fields
 * 4. Store cache name in memory
 *
 * @param config - Model, system instruction, tools, and toolConfig
 * @param ttlSeconds - Time to live in seconds (default: 1 hour)
 * @returns CacheResult with cache name, or null if caching is not applicable
 */
export async function getOrCreateCompositeCache(
  config: CompositeCacheConfig,
  ttlSeconds: number = DEFAULT_CACHE_TTL_SECONDS
): Promise<CacheResult | null> {
  // Fail-closed tenant isolation: never create or share a cache without a valid userId
  if (!config.userId?.trim()) {
    return null;
  }

  // Guard: skip if content is too short for caching to be cost-effective
  if (!config.systemInstruction || config.systemInstruction.length < MIN_CACHEABLE_CHARS) {
    cacheLogger.info(
      `[COMPOSITE] Skipping: content too short (${config.systemInstruction?.length || 0} chars < ${MIN_CACHEABLE_CHARS} min)`
    );
    return null;
  }

  // Guard: only Gemini 2.5 / 3.x models support explicit caching.
  // Gemini 4 Argon uses automatic implicit caching and does not support explicit caches.create().
  if (!config.model.startsWith("gemini-") || config.model.startsWith("gemini-4")) {
    return null;
  }

  const cacheKey = buildCompositeCacheKey(config);
  const now = Date.now();

  // Check in-memory map for active cache
  const existing = activeCacheNames.get(cacheKey);
  if (existing && existing.expiresAt > now) {
    cacheLogger.info(`[COMPOSITE] Cache HIT: ${cacheKey} → ${existing.name}`);
    return { cacheName: existing.name, cacheHit: true };
  }

  // Cache miss - create new
  try {
    const ai = getGenAIClient();

    const cacheConfig: Record<string, unknown> = {
      systemInstruction: config.systemInstruction,
      ttl: `${ttlSeconds}s`,
    };

    // Include tools in cache if provided
    if (config.tools && config.tools.length > 0) {
      cacheConfig.tools = config.tools;
    }

    // Include toolConfig in cache if provided
    if (config.toolConfig) {
      cacheConfig.toolConfig = config.toolConfig;
    }

    const cache = await ai.caches.create({
      model: config.model,
      config: cacheConfig,
    });

    if (!cache?.name) {
      cacheLogger.error("[COMPOSITE] Cache creation returned no name");
      return null;
    }

    // Store in memory with expiration (bounded to MAX_ACTIVE_CACHES)
    const expiresAt = now + ttlSeconds * 1000;
    setBoundedCache(cacheKey, cache.name, expiresAt, now);

    const toolNames = (config.tools || []).map((t) => Object.keys(t).join(",")).join("; ");
    cacheLogger.info(
      `[COMPOSITE] Cache CREATED: ${cacheKey} → ${cache.name} (TTL: ${ttlSeconds}s, chars: ${config.systemInstruction.length}, tools: [${toolNames}])`
    );

    return { cacheName: cache.name, cacheHit: false };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    cacheLogger.error(`[COMPOSITE] Cache creation failed: ${message}`);
    // Non-fatal: fall back to standard (uncached) request
    return null;
  }
}

// ============================================
// Utilities
// ============================================

/**
 * Get cache statistics for monitoring.
 */
export function getCacheStats(): {
  activeCaches: number;
  compositeCaches: number;
  kbCaches: number;
  oldestExpiresIn: number | null;
} {
  const now = Date.now();
  let oldestExpiresIn: number | null = null;
  let compositeCaches = 0;
  let kbCaches = 0;

  for (const [key, entry] of activeCacheNames) {
    const remaining = entry.expiresAt - now;
    if (remaining > 0) {
      if (key.startsWith("comp:")) compositeCaches++;
      if (key.startsWith("kb:")) kbCaches++;
      if (oldestExpiresIn === null || remaining < oldestExpiresIn) {
        oldestExpiresIn = remaining;
      }
    }
  }

  return {
    activeCaches: activeCacheNames.size,
    compositeCaches,
    kbCaches,
    oldestExpiresIn,
  };
}
