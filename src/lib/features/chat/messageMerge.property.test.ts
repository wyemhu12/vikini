import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { mergeMessages, type ReconcilableMessage } from "./messageMerge";

const roleArb = fc.constantFrom("user", "assistant");

const msgMetaExtraArb = fc.oneof(fc.constant(undefined), fc.constant(true), fc.constant(false));

const messageListsArb = fc
  .record({
    remoteCount: fc.integer({ min: 0, max: 6 }),
    remoteSpecs: fc.array(
      fc.record({
        role: roleArb,
        content: fc.string({ unit: "binary", maxLength: 40 }),
        isPartial: msgMetaExtraArb,
      }),
      { minLength: 6, maxLength: 6 }
    ),
    localSpecs: fc.array(
      fc.record({
        source: fc.constantFrom("remote_match", "unsynced", "temp_no_client"),
        remoteIdx: fc.nat({ max: 5 }),
        useTempId: fc.boolean(),
        role: roleArb,
        content: fc.string({ unit: "binary", maxLength: 40 }),
        isPartial: msgMetaExtraArb,
      }),
      { maxLength: 8 }
    ),
  })
  .map(({ remoteCount, remoteSpecs, localSpecs }) => {
    const remote: ReconcilableMessage[] = remoteSpecs.slice(0, remoteCount).map((s, i) => ({
      id: `real-${i}`,
      role: s.role,
      content: s.content,
      meta: {
        clientMessageId: `cid-r-${i}`,
        ...(s.isPartial !== undefined ? { isPartial: s.isPartial } : {}),
      },
    }));

    const usedClientIds = new Set<string>();
    const local: ReconcilableMessage[] = [];
    for (let i = 0; i < localSpecs.length; i++) {
      const spec = localSpecs[i];
      if (spec.source === "temp_no_client") {
        local.push({
          id: `temp-nocid-${i}`,
          role: spec.role,
          content: spec.content,
          meta: spec.isPartial !== undefined ? { isPartial: spec.isPartial } : undefined,
        });
        continue;
      }

      const cid =
        spec.source === "remote_match" && remote.length > 0
          ? `cid-r-${spec.remoteIdx % remote.length}`
          : `cid-l-${i}`;

      if (usedClientIds.has(cid)) {
        continue;
      }
      usedClientIds.add(cid);

      local.push({
        id: spec.useTempId ? `temp-l-${i}` : `local-real-${i}`,
        role: spec.role,
        content: spec.content,
        meta: {
          clientMessageId: cid,
          ...(spec.isPartial !== undefined ? { isPartial: spec.isPartial } : {}),
        },
      });
    }

    return { remote, local };
  });

describe("messageMerge property invariants", () => {
  it("preserves uniqueness, remote records, completeness, and idempotence across repeated merges", async () => {
    await fc.assert(
      fc.property(messageListsArb, ({ remote, local }) => {
        const merged = mergeMessages(remote, local);

        // 1. No duplicate clientMessageId in merged output
        const seenClientIds = new Set<string>();
        for (const msg of merged) {
          const cid = msg.meta?.clientMessageId;
          if (typeof cid === "string") {
            expect(seenClientIds.has(cid)).toBe(false);
            seenClientIds.add(cid);
          }
        }

        // 2. Every remote record is preserved (by id or clientMessageId)
        const mergedIds = new Set(merged.map((m) => m.id).filter(Boolean));
        for (const r of remote) {
          const cid = r.meta?.clientMessageId;
          const preservedById = Boolean(r.id && mergedIds.has(r.id));
          const preservedByCid = typeof cid === "string" && seenClientIds.has(cid);
          expect(preservedById || preservedByCid).toBe(true);
        }

        // 3. Complete messages sharing a clientMessageId are never downgraded to partial
        const completeClientIds = new Set<string>();
        for (const msg of [...remote, ...local]) {
          const cid = msg.meta?.clientMessageId;
          if (typeof cid === "string" && msg.meta?.isPartial !== true) {
            completeClientIds.add(cid);
          }
        }
        for (const msg of merged) {
          const cid = msg.meta?.clientMessageId;
          if (typeof cid === "string" && completeClientIds.has(cid)) {
            expect(msg.meta?.isPartial).not.toBe(true);
          }
        }

        // 4. Idempotence under repeated SWR merges
        const mergedAgain = mergeMessages(remote, merged);
        expect(mergedAgain).toEqual(merged);
      }),
      { numRuns: 100 }
    );
  });
});
