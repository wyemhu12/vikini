// /lib/features/novelcrafter/storySyncCoordinator.ts
// Single-flight save coordinator with dirty-scope merging, per-chapter version sync, and conflict recovery lock.

import {
  MAX_CONSECUTIVE_CONFLICT_RECOVERIES,
  mergeSaveDirtyScopes,
  type SaveDirtyScope,
  type SaveExecutionOutcome,
  type SaveTransportResult,
  type ServerStoryMeta,
} from "./storySyncProtocol";
import type { NovelcrafterChapter, NovelcrafterStoryState } from "./types";

export * from "./storySyncProtocol";

interface QueuedSaveEntry {
  state: NovelcrafterStoryState;
  epoch: number;
  scope: SaveDirtyScope;
  allowDestructive?: boolean;
}

export type DispatchSaveFn = (
  storyId: string,
  preparedState: NovelcrafterStoryState,
  scope: SaveDirtyScope,
  dispatchOptions?: { allowDestructive?: boolean }
) => Promise<SaveTransportResult>;

export class NovelcrafterSyncCoordinator {
  private readonly metaByStory = new Map<string, ServerStoryMeta>();
  private readonly chapterVersionByStory = new Map<string, Map<string, number>>();
  private readonly inFlightByStory = new Map<string, Promise<SaveExecutionOutcome>>();
  private readonly queuedByStory = new Map<string, QueuedSaveEntry>();
  private readonly epochByStory = new Map<string, number>();
  private readonly recoveringByStory = new Map<string, Promise<unknown>>();
  private readonly consecutiveRecoveriesByStory = new Map<string, number>();
  private readonly skipInitialGetIds = new Set<string>();

  private creatingStoryPromise: Promise<string | null> | null = null;
  private creatingStoryInFlight = false;
  private knownStoryIdsAtCreateStart = new Set<string>();

  seedChapterVersions(
    storyId: string,
    chapters?: ReadonlyArray<Pick<NovelcrafterChapter, "id" | "version">>
  ): void {
    if (!chapters || chapters.length === 0) return;
    let map = this.chapterVersionByStory.get(storyId);
    if (!map) {
      map = new Map<string, number>();
      this.chapterVersionByStory.set(storyId, map);
    }
    for (const ch of chapters) {
      if (typeof ch.version === "number" && Number.isFinite(ch.version) && ch.version >= 1) {
        const nextVer = Math.floor(ch.version);
        const existing = map.get(ch.id) ?? 0;
        map.set(ch.id, Math.max(existing, nextVer));
      }
    }
  }

  setChapterVersion(storyId: string, chapterId: string, version: number): void {
    let map = this.chapterVersionByStory.get(storyId);
    if (!map) {
      map = new Map<string, number>();
      this.chapterVersionByStory.set(storyId, map);
    }
    const valid = Math.max(1, Math.floor(version));
    map.set(chapterId, Math.max(map.get(chapterId) ?? 0, valid));
  }

  getChapterVersion(storyId: string, chapterId: string): number | undefined {
    return this.chapterVersionByStory.get(storyId)?.get(chapterId);
  }

  getChapterVersionRecord(storyId: string): Record<string, number> {
    const map = this.chapterVersionByStory.get(storyId);
    if (!map) return {};
    return Object.fromEntries(map.entries());
  }

  seedServerMeta(
    storyId: string,
    meta: ServerStoryMeta,
    chapters?: ReadonlyArray<Pick<NovelcrafterChapter, "id" | "version">>
  ): void {
    const existing = this.metaByStory.get(storyId);
    if (!existing) {
      this.metaByStory.set(storyId, {
        version: Math.max(1, meta.version),
        updatedAt: Math.max(0, meta.updatedAt),
      });
    } else {
      this.metaByStory.set(storyId, {
        version: Math.max(existing.version, meta.version),
        updatedAt: Math.max(existing.updatedAt, meta.updatedAt),
      });
    }
    this.seedChapterVersions(storyId, chapters);
  }

  replaceServerMetaFromConflict(
    storyId: string,
    meta: ServerStoryMeta,
    chapters?: ReadonlyArray<Pick<NovelcrafterChapter, "id" | "version">>
  ): void {
    this.metaByStory.set(storyId, {
      version: Math.max(1, meta.version),
      updatedAt: Math.max(0, meta.updatedAt),
    });
    if (chapters) {
      this.seedChapterVersions(storyId, chapters);
    }
  }

  getServerMeta(storyId: string): ServerStoryMeta | undefined {
    const meta = this.metaByStory.get(storyId);
    return meta ? { ...meta } : undefined;
  }

  getConfirmedVersion(storyId: string): number {
    return this.metaByStory.get(storyId)?.version ?? 1;
  }

  advanceConfirmedVersion(storyId: string, version: number, updatedAt = Date.now()): void {
    this.seedServerMeta(storyId, { version, updatedAt });
  }

  getEpoch(storyId: string): number {
    return this.epochByStory.get(storyId) ?? 0;
  }

  bumpEpoch(storyId: string): number {
    const next = this.getEpoch(storyId) + 1;
    this.epochByStory.set(storyId, next);
    this.queuedByStory.delete(storyId);
    return next;
  }

  resetConsecutiveRecoveries(storyId: string): void {
    this.consecutiveRecoveriesByStory.set(storyId, 0);
  }

  isRecovering(storyId: string): boolean {
    return this.recoveringByStory.has(storyId);
  }

  async runConflictRecovery<T>(storyId: string, recoveryStepFn: () => Promise<T>): Promise<T> {
    const existing = this.recoveringByStory.get(storyId);
    if (existing) return existing as Promise<T>;
    const promise = (async () => {
      try {
        return await recoveryStepFn();
      } finally {
        this.recoveringByStory.delete(storyId);
      }
    })();
    this.recoveringByStory.set(storyId, promise);
    return promise;
  }

  hasInFlightSave(storyId: string): boolean {
    return this.inFlightByStory.has(storyId);
  }

  isCreatingStory(): boolean {
    return this.creatingStoryInFlight;
  }

  isCandidateNewStoryId(storyId: string): boolean {
    if (!storyId || !this.creatingStoryInFlight) return false;
    return !this.knownStoryIdsAtCreateStart.has(storyId);
  }

  markSkipInitialGet(storyId: string): void {
    if (storyId) this.skipInitialGetIds.add(storyId);
  }

  consumeSkipInitialGet(storyId: string): boolean {
    if (!storyId || !this.skipInitialGetIds.has(storyId)) return false;
    this.skipInitialGetIds.delete(storyId);
    return true;
  }

  async ensureStory(
    knownStoryIds: Iterable<string>,
    createFn: () => Promise<string | null>
  ): Promise<string | null> {
    if (this.creatingStoryPromise) return this.creatingStoryPromise;
    this.knownStoryIdsAtCreateStart = new Set(knownStoryIds);
    this.creatingStoryInFlight = true;
    const promise = (async () => {
      try {
        return await createFn();
      } finally {
        this.creatingStoryInFlight = false;
        this.creatingStoryPromise = null;
        this.knownStoryIdsAtCreateStart.clear();
      }
    })();
    this.creatingStoryPromise = promise;
    return promise;
  }

  private stampStateForPut(storyId: string, state: NovelcrafterStoryState): NovelcrafterStoryState {
    const meta = this.metaByStory.get(storyId);
    const chVerMap = this.chapterVersionByStory.get(storyId);
    const stampedChapters = chVerMap
      ? state.chapters.map((ch) => {
          const confirmedChVer = chVerMap.get(ch.id);
          return confirmedChVer !== undefined
            ? { ...ch, version: confirmedChVer }
            : ch.version !== undefined
              ? ch
              : { ...ch, version: 1 };
        })
      : state.chapters;
    if (!meta) {
      return stampedChapters === state.chapters ? state : { ...state, chapters: stampedChapters };
    }
    return {
      ...state,
      version: meta.version,
      updatedAt: Math.max(state.updatedAt, meta.updatedAt + 1),
      chapters: stampedChapters,
    };
  }

  async enqueueSave(
    storyId: string,
    state: NovelcrafterStoryState,
    dispatchSave: DispatchSaveFn,
    options?: { epoch?: number; scope?: SaveDirtyScope; allowDestructive?: boolean }
  ): Promise<SaveExecutionOutcome> {
    const currentEpoch = this.getEpoch(storyId);
    const callerEpoch = options?.epoch ?? currentEpoch;
    const incomingScope: SaveDirtyScope = options?.scope ?? { kind: "full" };
    const incomingAllowDestructive = Boolean(options?.allowDestructive);

    if (this.isRecovering(storyId) || callerEpoch !== currentEpoch) {
      return { status: "superseded" };
    }

    const existingInFlight = this.inFlightByStory.get(storyId);
    if (existingInFlight) {
      const prevQueued = this.queuedByStory.get(storyId);
      const mergedScope = prevQueued
        ? mergeSaveDirtyScopes(prevQueued.scope, incomingScope)
        : incomingScope;
      this.queuedByStory.set(storyId, {
        state,
        epoch: callerEpoch,
        scope: mergedScope,
        allowDestructive: Boolean(prevQueued?.allowDestructive || incomingAllowDestructive),
      });
      return existingInFlight;
    }

    const runQueue = async (
      initialState: NovelcrafterStoryState,
      initialEpoch: number,
      initialScope: SaveDirtyScope,
      initialAllowDestructive: boolean
    ): Promise<SaveExecutionOutcome> => {
      let currentCandidate = initialState;
      let candidateEpoch = initialEpoch;
      let currentScope = initialScope;
      let currentAllowDestructive = initialAllowDestructive;
      let lastOutcome: SaveExecutionOutcome = { status: "superseded" };

      while (true) {
        if (this.isRecovering(storyId) || candidateEpoch !== this.getEpoch(storyId)) {
          this.queuedByStory.delete(storyId);
          return { status: "superseded" };
        }

        const ackedSnapshotUpdatedAt = currentCandidate.updatedAt;
        const prepared = this.stampStateForPut(storyId, currentCandidate);
        let transportResult = await dispatchSave(storyId, prepared, currentScope, {
          allowDestructive: currentAllowDestructive,
        });

        if (
          (transportResult.status === "not_found" ||
            transportResult.status === "payload_too_large") &&
          currentScope.kind === "chapter"
        ) {
          currentScope = { kind: "full" };
          transportResult = await dispatchSave(storyId, prepared, currentScope, {
            allowDestructive: currentAllowDestructive,
          });
        }

        if (transportResult.status === "saved") {
          const { version, updatedAt, chapters } = transportResult.savedState;
          this.seedServerMeta(storyId, { version, updatedAt }, chapters);
          this.consecutiveRecoveriesByStory.set(storyId, 0);
          lastOutcome = {
            status: "saved",
            version,
            updatedAt,
            ackedSnapshotUpdatedAt,
            chapterVersions: this.getChapterVersionRecord(storyId),
          };
        } else if (transportResult.status === "chapter_saved") {
          const { chapter, storyVersion, updatedAt } = transportResult;
          const nextChVer = chapter.version ?? 1;
          this.setChapterVersion(storyId, chapter.id, nextChVer);

          const prevConfirmed = this.getConfirmedVersion(storyId);
          if (storyVersion === prevConfirmed + 1) {
            this.seedServerMeta(storyId, { version: storyVersion, updatedAt });
          }

          this.consecutiveRecoveriesByStory.set(storyId, 0);
          lastOutcome = {
            status: "saved",
            version: this.getConfirmedVersion(storyId),
            updatedAt,
            ackedSnapshotUpdatedAt,
            chapterVersions: { [chapter.id]: nextChVer },
          };
        } else if (transportResult.status === "rate_limited") {
          const latestQueued = this.queuedByStory.get(storyId);
          const mergedUnflushed = latestQueued
            ? mergeSaveDirtyScopes(currentScope, latestQueued.scope)
            : currentScope;
          this.queuedByStory.delete(storyId);
          return {
            status: "rate_limited",
            retryAfterMs: Math.max(1000, transportResult.retryAfterSeconds * 1000),
            unflushedScope: mergedUnflushed,
          };
        } else if (transportResult.status === "conflict") {
          const latestQueued = this.queuedByStory.get(storyId);
          const unsavedState = latestQueued ? latestQueued.state : prepared;
          const nextCount = (this.consecutiveRecoveriesByStory.get(storyId) ?? 0) + 1;
          this.consecutiveRecoveriesByStory.set(storyId, nextCount);
          const newEpoch = this.bumpEpoch(storyId);
          return {
            status: "conflict",
            unsavedState,
            newEpoch,
            canAutoRecover: nextCount <= MAX_CONSECUTIVE_CONFLICT_RECOVERIES,
            conflictScope: currentScope.kind === "chapter" ? "chapter" : "story",
            ...(currentScope.kind === "chapter"
              ? { conflictChapterId: currentScope.chapterId }
              : {}),
            ...(transportResult.serverState ? { serverState: transportResult.serverState } : {}),
            ...(transportResult.serverChapter
              ? { serverChapter: transportResult.serverChapter }
              : {}),
            ...(transportResult.serverStoryVersion !== undefined
              ? { serverStoryVersion: transportResult.serverStoryVersion }
              : {}),
          };
        } else if (transportResult.status === "destructive_rejected") {
          const latestQueued = this.queuedByStory.get(storyId);
          const unsavedState = latestQueued ? latestQueued.state : currentCandidate;
          const mergedUnflushed = latestQueued
            ? mergeSaveDirtyScopes(currentScope, latestQueued.scope)
            : currentScope;
          this.queuedByStory.delete(storyId);
          return {
            status: "destructive_rejected",
            previousChars: transportResult.previousChars,
            nextChars: transportResult.nextChars,
            unsavedState,
            unflushedScope: mergedUnflushed,
          };
        } else if (transportResult.status === "payload_too_large") {
          this.queuedByStory.delete(storyId);
          return { status: "payload_too_large" };
        } else {
          const latestQueued = this.queuedByStory.get(storyId);
          const mergedUnflushed = latestQueued
            ? mergeSaveDirtyScopes(currentScope, latestQueued.scope)
            : currentScope;
          this.queuedByStory.delete(storyId);
          return {
            status: "error",
            message:
              transportResult.status === "error" ? transportResult.message : "Failed to save story",
            unflushedScope: mergedUnflushed,
          };
        }

        const nextQueued = this.queuedByStory.get(storyId);
        if (!nextQueued) return lastOutcome;
        this.queuedByStory.delete(storyId);
        currentCandidate = nextQueued.state;
        candidateEpoch = nextQueued.epoch;
        currentScope = nextQueued.scope;
        currentAllowDestructive = Boolean(nextQueued.allowDestructive);
      }
    };

    const flightPromise = (async () => {
      try {
        return await runQueue(state, callerEpoch, incomingScope, incomingAllowDestructive);
      } finally {
        this.inFlightByStory.delete(storyId);
        this.queuedByStory.delete(storyId);
      }
    })();

    this.inFlightByStory.set(storyId, flightPromise);
    return flightPromise;
  }
}
