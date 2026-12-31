// Admin API route - Rank config management
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { runWithRequestContext } from "@/lib/core/requestContext.server";
import {
  invalidateRankConfigsCache,
  normalizeRankConfig,
  type RankConfig,
} from "@/lib/core/limits";
import {
  isNotWhitelistedBatchConfig,
  parseStrictImageBatchLimits,
  type BatchGenLimitConfig,
} from "@/lib/core/imageBatchLimits";
import { canonicalizeAllowedModels } from "@/lib/core/modelAccess";
import { ValidationError, DatabaseError, AppError } from "@/lib/utils/errors";
import { logAuditEvent } from "@/lib/features/admin/auditLog";
import { enforceAdminMutationRateLimit } from "@/lib/features/admin/adminRateLimit.server";
import { success, errorFromAppError, error } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const rankConfigsLogger = logger.withContext("AdminRankConfigs");

// ============================================
// Security: Valid ranks whitelist
// ============================================
const VALID_RANKS = ["not_whitelisted", "basic", "pro", "admin"] as const;
type ValidRank = (typeof VALID_RANKS)[number];

const LIVE_MINUTE_FIELDS = [
  "daily_dictation_minutes",
  "daily_live_1_minutes",
  "daily_live_duplex_minutes",
] as const;
const MAX_LIVE_MINUTES = 1440;

function isValidRank(rank: unknown): rank is ValidRank {
  return typeof rank === "string" && VALID_RANKS.includes(rank as ValidRank);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeRankConfigRow(row: Record<string, unknown>): Record<string, unknown> {
  return normalizeRankConfig(row as unknown as RankConfig) as unknown as Record<string, unknown>;
}

// GET: List all rank configs
export async function GET(req?: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      await requireAdminUser({ req, route: "/api/admin/rank-configs" });

      const supabase = getSupabaseAdmin();
      const { data, error: dbError } = await supabase
        .from("rank_configs")
        .select("*")
        .order("rank");

      if (dbError) throw new DatabaseError(dbError.message);

      const normalized = Array.isArray(data)
        ? data.map((row) => (isPlainObject(row) ? normalizeRankConfigRow(row) : row))
        : data;

      return success({ configs: normalized });
    } catch (err: unknown) {
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to load rank configs", 500);
    }
  });
}

// PATCH: Update rank configs (2-phase: validate all upfront, then write with guaranteed cache invalidation)
export async function PATCH(req: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      const admin = await requireAdminUser({ req, route: "/api/admin/rank-configs" });
      const rl = await enforceAdminMutationRateLimit(admin.userId, "rank-configs");
      if (rl) return rl;

      let body: { configs?: unknown };
      try {
        body = (await req.json()) as { configs?: unknown };
      } catch {
        throw new ValidationError("Invalid JSON body");
      }

      const { configs } = body;
      if (!Array.isArray(configs)) {
        throw new ValidationError("Invalid configs format - expected array");
      }

      const MAX_INT4 = 2147483647;
      const seenRanks = new Set<ValidRank>();
      const validatedUpdates: Array<{ rank: ValidRank; payload: Record<string, unknown> }> = [];

      // Phase 1: Validate every item upfront before performing any DB writes
      for (const config of configs) {
        if (!isPlainObject(config)) {
          throw new ValidationError("Each config entry must be a plain object");
        }

        // SECURITY: Validate rank is in allowed list (prevents SQL injection)
        if (!isValidRank(config.rank)) {
          throw new ValidationError(
            `Invalid rank: ${String(config.rank)}. Must be one of: ${VALID_RANKS.join(", ")}`
          );
        }

        if (seenRanks.has(config.rank)) {
          throw new ValidationError(`Duplicate rank in configs: ${config.rank}`);
        }
        seenRanks.add(config.rank);

        // Validate daily_message_limit: must be integer within [0, 2147483647]
        if (
          typeof config.daily_message_limit !== "number" ||
          !Number.isInteger(config.daily_message_limit) ||
          config.daily_message_limit < 0 ||
          config.daily_message_limit > MAX_INT4
        ) {
          throw new ValidationError(
            "daily_message_limit must be an integer between 0 and 2147483647"
          );
        }

        // Validate max_file_size_mb: must be integer within [0, 2147483647]
        if (
          typeof config.max_file_size_mb !== "number" ||
          !Number.isInteger(config.max_file_size_mb) ||
          config.max_file_size_mb < 0 ||
          config.max_file_size_mb > MAX_INT4
        ) {
          throw new ValidationError("max_file_size_mb must be an integer between 0 and 2147483647");
        }

        // Validate allowed_models when explicitly provided (undefined defaults to [])
        if (
          config.allowed_models !== undefined &&
          (!Array.isArray(config.allowed_models) ||
            !config.allowed_models.every((m) => typeof m === "string"))
        ) {
          throw new ValidationError("allowed_models must be an array of strings");
        }

        // Validate features when explicitly provided
        if (config.features !== undefined && !isPlainObject(config.features)) {
          throw new ValidationError("features must be a plain object");
        }

        // Validate Tier B Live minute fields when explicitly provided (undefined preserves existing DB values)
        const liveMinutesPayload: Record<string, number> = {};
        for (const field of LIVE_MINUTE_FIELDS) {
          const val = config[field];
          if (val !== undefined) {
            if (
              typeof val !== "number" ||
              !Number.isInteger(val) ||
              val < -1 ||
              val > MAX_LIVE_MINUTES
            ) {
              throw new ValidationError(
                `${field} must be an integer between -1 (unlimited) and ${MAX_LIVE_MINUTES}`
              );
            }
            liveMinutesPayload[field] = val;
          }
        }

        // Validate image_batch_limits when explicitly provided (undefined preserves existing DB value)
        let validatedImageBatchLimits: BatchGenLimitConfig | undefined;
        if (config.image_batch_limits !== undefined) {
          const parsedBatch = parseStrictImageBatchLimits(config.image_batch_limits);
          if (!parsedBatch.ok) {
            throw new ValidationError(parsedBatch.error);
          }
          validatedImageBatchLimits = parsedBatch.value;
        }

        // Enforce fail-closed zero limits & disabled features/models for not_whitelisted
        if (config.rank === "not_whitelisted") {
          if (
            config.daily_message_limit !== 0 ||
            config.max_file_size_mb !== 0 ||
            Object.values(liveMinutesPayload).some((v) => v !== 0)
          ) {
            throw new ValidationError("not_whitelisted rank limits must remain 0");
          }
          // Check non-empty BEFORE canonicalizing so garbage model IDs are rejected with 400
          if (Array.isArray(config.allowed_models) && config.allowed_models.length > 0) {
            throw new ValidationError("not_whitelisted rank cannot have allowed_models");
          }
          if (
            isPlainObject(config.features) &&
            Object.values(config.features).some((v) => v !== false)
          ) {
            throw new ValidationError("not_whitelisted rank features must remain disabled");
          }
          if (
            validatedImageBatchLimits !== undefined &&
            !isNotWhitelistedBatchConfig(validatedImageBatchLimits)
          ) {
            throw new ValidationError(
              "not_whitelisted rank image_batch_limits must remain { maxBatchSize: 1, quotas: {} }"
            );
          }
        }

        const canonicalModels = canonicalizeAllowedModels(
          (config.allowed_models as unknown[] | undefined) ?? []
        );

        validatedUpdates.push({
          rank: config.rank,
          payload: {
            daily_message_limit: config.daily_message_limit,
            max_file_size_mb: config.max_file_size_mb,
            ...liveMinutesPayload,
            ...(validatedImageBatchLimits !== undefined
              ? { image_batch_limits: validatedImageBatchLimits }
              : {}),
            features: config.features,
            allowed_models: canonicalModels,
          },
        });
      }

      const supabase = getSupabaseAdmin();
      const beforeByRank: Record<string, unknown> = {};
      const targetRanks = new Set(validatedUpdates.map((u) => u.rank));
      const beforeRes = (await supabase.from("rank_configs").select("*").order("rank")) as
        | { data?: unknown[] | null; error?: { message: string } | null }
        | undefined;
      if (beforeRes?.error) {
        throw new DatabaseError(beforeRes.error.message);
      }
      if (beforeRes && Array.isArray(beforeRes.data)) {
        for (const row of beforeRes.data) {
          if (
            isPlainObject(row) &&
            typeof row.rank === "string" &&
            targetRanks.has(row.rank as ValidRank)
          ) {
            beforeByRank[row.rank] = row;
          }
        }
      }
      const afterByRank: Record<string, unknown> = {};
      for (const { rank, payload } of validatedUpdates) {
        afterByRank[rank] = payload;
      }

      let anyWritten = false;

      // Phase 2: Write validated configs and guarantee cache invalidation on any write
      try {
        for (const { rank, payload } of validatedUpdates) {
          const { error: dbError } = await supabase
            .from("rank_configs")
            .update(payload)
            .eq("rank", rank);

          if (dbError) throw new DatabaseError(dbError.message);
          anyWritten = true;
        }
      } finally {
        if (anyWritten) {
          await invalidateRankConfigsCache().catch((cacheErr: unknown) => {
            rankConfigsLogger.warn("Failed to invalidate rank configs cache:", cacheErr);
          });
        }
      }

      await logAuditEvent({
        action: "UPDATE_RANK_CONFIG",
        adminId: admin.userId,
        adminEmail: admin.userId,
        req,
        details: {
          ranks: validatedUpdates.map((u) => u.rank),
          before: beforeByRank,
          after: afterByRank,
        },
      });

      return success({ updated: true });
    } catch (err: unknown) {
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to update rank configs", 500);
    }
  });
}
