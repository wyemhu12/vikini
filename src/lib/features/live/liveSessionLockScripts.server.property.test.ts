import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  LIVE_ACTIVE_TTL_SECONDS,
  LIVE_PENDING_TTL_SECONDS,
  computeClaimedSeconds,
  runMemoryLiveClaim,
  type ActiveLiveSessionRecord,
  type LiveClaimAction,
  type PendingLiveSessionRecord,
} from "./liveSessionLockScripts.server";

describe("liveSessionLockScripts.server property invariants", () => {
  it("computeClaimedSeconds stays an integer within [0, max(0, maxDurationSeconds - totalClaimedSeconds)]", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_900_000_000_000 }),
        fc.integer({ min: 1, max: 1_900_000_000_000 }),
        fc.integer({ min: 1, max: 1800 }),
        fc.nat({ max: 1800 }),
        fc.integer({ min: 0, max: 2_000_000_000_000 }),
        (startedAtMs, lastAccountedAtMs, maxDurationSeconds, rawClaimed, nowMs) => {
          const totalClaimedSeconds = Math.min(rawClaimed, maxDurationSeconds);
          const pending: PendingLiveSessionRecord = {
            sessionId: "s-1",
            mode: "live_1",
            startedAtMs,
            lastAccountedAtMs,
            totalClaimedSeconds,
            maxDurationSeconds,
            isByok: false,
            utcDate: "2026-12-28",
          };

          const claimed = computeClaimedSeconds(pending, nowMs);
          expect(Number.isInteger(claimed)).toBe(true);
          expect(claimed).toBeGreaterThanOrEqual(0);
          expect(claimed).toBeLessThanOrEqual(
            Math.max(0, maxDurationSeconds - totalClaimedSeconds)
          );
        }
      ),
      { numRuns: 100 }
    );
  });

  it("runMemoryLiveClaim never exceeds maxDurationSeconds and obeys mismatch/post-finalize contracts", async () => {
    const actionArb: fc.Arbitrary<LiveClaimAction> = fc.constantFrom(
      "heartbeat",
      "finalize",
      "reconcile",
      "reconcile_orphan"
    );

    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1800 }),
        fc.array(
          fc.record({
            action: actionArb,
            sessionId: fc.constantFrom("s-owner", "s-other"),
            deltaMs: fc.integer({ min: 0, max: 60_000 }),
          }),
          { maxLength: 25 }
        ),
        (maxDurationSeconds, steps) => {
          const userId = "u@test.com";
          const baseMs = 1_700_000_000_000;
          let nowMs = baseMs;

          const memActive = new Map<
            string,
            { record: ActiveLiveSessionRecord; expiresAt: number }
          >();
          const memPending = new Map<
            string,
            { record: PendingLiveSessionRecord; expiresAt: number }
          >();

          memActive.set(userId, {
            record: { sessionId: "s-owner", mode: "live_1", startedAtMs: baseMs },
            expiresAt: baseMs + LIVE_ACTIVE_TTL_SECONDS * 1000,
          });
          memPending.set(userId, {
            record: {
              sessionId: "s-owner",
              mode: "live_1",
              startedAtMs: baseMs,
              lastAccountedAtMs: baseMs,
              totalClaimedSeconds: 0,
              maxDurationSeconds,
              isByok: false,
              utcDate: "2026-12-28",
            },
            expiresAt: baseMs + LIVE_PENDING_TTL_SECONDS * 1000,
          });

          let totalClaimed = 0;
          let terminalReached = false;

          for (const step of steps) {
            nowMs += step.deltaMs;
            const pendingBefore = memPending.get(userId);
            const pendingValidBefore = Boolean(pendingBefore && pendingBefore.expiresAt > nowMs);

            const res = runMemoryLiveClaim(
              memActive,
              memPending,
              userId,
              step.action,
              step.sessionId,
              nowMs
            );

            totalClaimed += res.claimedSeconds;
            expect(totalClaimed).toBeLessThanOrEqual(maxDurationSeconds);

            if (
              pendingValidBefore &&
              (step.action === "heartbeat" || step.action === "finalize") &&
              step.sessionId !== "s-owner"
            ) {
              expect(res.status).toBe("mismatch");
              expect(res.claimedSeconds).toBe(0);
              expect(memPending.get(userId)).toEqual(pendingBefore);
            }

            if (terminalReached) {
              expect(res.claimedSeconds).toBe(0);
              const activeStillOther = memActive.get(userId);
              if (
                step.action === "reconcile_orphan" &&
                activeStillOther &&
                activeStillOther.expiresAt > nowMs
              ) {
                expect(res.status).toBe("active_conflict");
              } else {
                expect(res.status).toBe("missing");
              }
            }

            if (
              res.status === "ok" &&
              (step.action === "finalize" ||
                step.action === "reconcile" ||
                step.action === "reconcile_orphan")
            ) {
              terminalReached = true;
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
