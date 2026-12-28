// /lib/features/novelcrafter/streamQuotaGuard.server.ts
// Unified atomic PostgreSQL daily message quota reservation (Reserve-Then-Refund, single-flight release).

import { tryConsumeDailyMessageQuota, type UserLimits } from "@/lib/core/limits";
import { AccessPendingError } from "@/lib/utils/errors";

/** Retained as a no-op for test harness compatibility after retiring Redis nc-stream-inflight. */
export function resetLocalInFlightQuotaForTests(): void {}

export type StreamQuotaReservationResult =
  | {
      allowed: false;
      count: number;
      limit: number;
    }
  | {
      allowed: true;
      count: number;
      limit: number;
      onFirstModelOutput: () => void;
      releaseReservation: () => Promise<void>;
    };

export async function reserveNovelcrafterStreamQuota(
  userId: string,
  preloadedLimits?: UserLimits
): Promise<StreamQuotaReservationResult> {
  const quota = await tryConsumeDailyMessageQuota(userId, preloadedLimits);

  if (quota.rank === "not_whitelisted") {
    throw new AccessPendingError();
  }

  if (!quota.allowed) {
    return {
      allowed: false,
      count: quota.count,
      limit: quota.limit,
    };
  }

  let committed = false;
  let releasePromise: Promise<void> | null = null;

  return {
    allowed: true,
    count: quota.count,
    limit: quota.limit,
    onFirstModelOutput: () => {
      if (!releasePromise) {
        committed = true;
      }
    },
    releaseReservation: () => {
      if (committed) {
        return Promise.resolve();
      }
      if (!releasePromise) {
        releasePromise = quota.release();
      }
      return releasePromise;
    },
  };
}
