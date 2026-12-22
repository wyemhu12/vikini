import { create } from "zustand";

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  duration?: number;
  action?: ToastAction;
}

export type ToastDurationOrOptions = number | ToastOptions;

export interface Toast {
  id: string;
  message: string;
  type: ToastType;
  duration?: number;
  action?: ToastAction;
  count?: number;
}

export const MAX_VISIBLE_TOASTS = 3;
export const TOAST_BASE_DURATION_MS = 4000;
export const TOAST_MS_PER_10_WORDS = 1000;
export const TOAST_ERROR_BONUS_MS = 1000;
export const TOAST_ACTION_MIN_DURATION_MS = 7000;
export const TOAST_MAX_AUTO_DURATION_MS = 10_000;
export const TOAST_EXIT_DURATION_MS = 120;

interface ToastTimerEntry {
  timerId: ReturnType<typeof setTimeout> | null;
  startedAt: number | null;
  remainingMs: number;
  hoverPaused: boolean;
}

interface ToastStore {
  toasts: Toast[];
  addToast: (
    message: string,
    type: ToastType,
    durationOrOptions?: ToastDurationOrOptions
  ) => string;
  removeToast: (id: string) => void;
  pauseToast: (id: string) => void;
  resumeToast: (id: string) => void;
  setVisibilityPaused: (paused: boolean) => void;
  clearAllToasts: () => void;
}

const timers = new Map<string, ToastTimerEntry>();
let visibilityPaused = false;
let nextToastSeq = 0;

function normalizeToastOptions(durationOrOptions?: ToastDurationOrOptions): ToastOptions {
  if (typeof durationOrOptions === "number") {
    return { duration: durationOrOptions };
  }
  return durationOrOptions ?? {};
}

export function computeToastDuration(
  message: string,
  type: ToastType,
  options?: ToastOptions
): number {
  if (typeof options?.duration === "number" && Number.isFinite(options.duration)) {
    return options.duration;
  }

  const trimmed = message.trim();
  const wordCount = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
  const readingMs = TOAST_BASE_DURATION_MS + Math.floor(wordCount / 10) * TOAST_MS_PER_10_WORDS;
  const typeAdjustedMs = type === "error" ? readingMs + TOAST_ERROR_BONUS_MS : readingMs;
  const actionAdjustedMs = options?.action
    ? Math.max(typeAdjustedMs, TOAST_ACTION_MIN_DURATION_MS)
    : typeAdjustedMs;

  return Math.min(actionAdjustedMs, TOAST_MAX_AUTO_DURATION_MS);
}

function pickEvictionIndex(toasts: readonly Toast[]): number {
  const nonStickyUnpausedIdx = toasts.findIndex(
    (t) => (t.duration ?? 1) > 0 && !timers.get(t.id)?.hoverPaused
  );
  if (nonStickyUnpausedIdx !== -1) return nonStickyUnpausedIdx;

  const nonStickyIdx = toasts.findIndex((t) => (t.duration ?? 1) > 0);
  if (nonStickyIdx !== -1) return nonStickyIdx;

  return 0;
}

function clearEntryTimeout(entry: ToastTimerEntry): void {
  if (entry.timerId !== null) {
    clearTimeout(entry.timerId);
    if (entry.startedAt !== null) {
      entry.remainingMs = Math.max(0, entry.remainingMs - (Date.now() - entry.startedAt));
    }
    entry.timerId = null;
    entry.startedAt = null;
  }
}

function deleteTimer(id: string): void {
  const entry = timers.get(id);
  if (entry) {
    clearEntryTimeout(entry);
    timers.delete(id);
  }
}

export const useToastStore = create<ToastStore>((set, get) => {
  const syncTimer = (id: string) => {
    const entry = timers.get(id);
    if (!entry) return;

    if (entry.hoverPaused || visibilityPaused) {
      clearEntryTimeout(entry);
      return;
    }

    if (entry.timerId !== null) return;

    if (entry.remainingMs <= 0) {
      get().removeToast(id);
      return;
    }

    entry.startedAt = Date.now();
    entry.timerId = setTimeout(() => {
      get().removeToast(id);
    }, entry.remainingMs);
  };

  return {
    toasts: [],
    addToast: (message, type, durationOrOptions) => {
      const options = normalizeToastOptions(durationOrOptions);
      const duration = computeToastDuration(message, type, options);
      const currentToasts = get().toasts;

      // Dedupe identical non-action toasts in place to avoid stacking duplicates
      // without clobbering distinct Undo/Retry callbacks.
      if (!options.action) {
        const existing = currentToasts.find(
          (t) => t.type === type && t.message === message && !t.action
        );
        if (existing) {
          const existingEntry = timers.get(existing.id);
          const hoverPaused = existingEntry?.hoverPaused ?? false;
          if (existingEntry) {
            clearEntryTimeout(existingEntry);
          }

          set((state) => ({
            toasts: state.toasts.map((t) =>
              t.id === existing.id ? { ...t, duration, count: (t.count ?? 1) + 1 } : t
            ),
          }));

          // Sticky toasts (duration <= 0) are never tracked in the timers Map
          if (duration > 0) {
            timers.set(existing.id, {
              timerId: null,
              startedAt: null,
              remainingMs: duration,
              hoverPaused,
            });
            syncTimer(existing.id);
          } else {
            timers.delete(existing.id);
          }

          return existing.id;
        }
      }

      const id = `toast-${++nextToastSeq}-${Math.random().toString(36).substring(2, 7)}`;
      const nextToasts = [...currentToasts];
      while (nextToasts.length >= MAX_VISIBLE_TOASTS) {
        const evictIdx = pickEvictionIndex(nextToasts);
        const [evicted] = nextToasts.splice(evictIdx, 1);
        if (evicted) {
          deleteTimer(evicted.id);
        }
      }

      const newToast: Toast = options.action
        ? { id, message, type, duration, action: options.action, count: 1 }
        : { id, message, type, duration, count: 1 };
      nextToasts.push(newToast);

      set({ toasts: nextToasts });

      // Sticky toasts (duration <= 0) are never tracked in the timers Map
      if (duration > 0) {
        timers.set(id, {
          timerId: null,
          startedAt: null,
          remainingMs: duration,
          hoverPaused: false,
        });
        syncTimer(id);
      }

      return id;
    },
    removeToast: (id) => {
      deleteTimer(id);
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }));
    },
    pauseToast: (id) => {
      const entry = timers.get(id);
      if (!entry) return;
      entry.hoverPaused = true;
      syncTimer(id);
    },
    resumeToast: (id) => {
      const entry = timers.get(id);
      if (!entry) return;
      entry.hoverPaused = false;
      syncTimer(id);
    },
    setVisibilityPaused: (paused) => {
      if (visibilityPaused === paused) return;
      visibilityPaused = paused;
      for (const id of Array.from(timers.keys())) {
        syncTimer(id);
      }
    },
    clearAllToasts: () => {
      for (const entry of timers.values()) {
        clearEntryTimeout(entry);
      }
      timers.clear();
      visibilityPaused = false;
      set({ toasts: [] });
    },
  };
});

export const toast = {
  success: (msg: string, durationOrOptions?: ToastDurationOrOptions) =>
    useToastStore.getState().addToast(msg, "success", durationOrOptions),
  error: (msg: string, durationOrOptions?: ToastDurationOrOptions) =>
    useToastStore.getState().addToast(msg, "error", durationOrOptions),
  info: (msg: string, durationOrOptions?: ToastDurationOrOptions) =>
    useToastStore.getState().addToast(msg, "info", durationOrOptions),
  warning: (msg: string, durationOrOptions?: ToastDurationOrOptions) =>
    useToastStore.getState().addToast(msg, "warning", durationOrOptions),
};
