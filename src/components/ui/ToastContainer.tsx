"use client";

import { useEffect, useRef, useState } from "react";
import { TOAST_EXIT_DURATION_MS, useToastStore, type Toast } from "@/lib/store/toastStore";
import { X, CheckCircle, AlertCircle, Info, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/lib/store/languageStore";

const SWIPE_START_THRESHOLD_PX = 8;
const SWIPE_DISMISS_DISTANCE_PX = 80;
const SWIPE_FLICK_DISTANCE_PX = 48;
const SWIPE_FLICK_MAX_MS = 200;
const SWIPE_MAX_LEFT_PX = 24;
const OPEN_OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [data-state="open"]';

interface DragState {
  pointerId: number | null;
  startX: number;
  startY: number;
  startTime: number;
  active: boolean;
  lastDx: number;
}

const INITIAL_DRAG_STATE: DragState = {
  pointerId: null,
  startX: 0,
  startY: 0,
  startTime: 0,
  active: false,
  lastDx: 0,
};

export default function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);
  const pauseToast = useToastStore((s) => s.pauseToast);
  const resumeToast = useToastStore((s) => s.resumeToast);
  const setVisibilityPaused = useToastStore((s) => s.setVisibilityPaused);
  const { t } = useLanguage();

  const [exitingToasts, setExitingToasts] = useState<Toast[]>([]);
  const prevToastsRef = useRef<Toast[]>(toasts);
  const exitTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    setVisibilityPaused(document.hidden);
    const onVisibilityChange = () => {
      setVisibilityPaused(document.hidden);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      setVisibilityPaused(false);
    };
  }, [setVisibilityPaused]);

  // Preserve removed toasts for the 120ms CSS exit transition without delaying store removal.
  useEffect(() => {
    const activeIds = new Set(toasts.map((item) => item.id));
    const newlyRemoved = prevToastsRef.current.filter((item) => !activeIds.has(item.id));
    prevToastsRef.current = toasts;

    if (newlyRemoved.length > 0) {
      setExitingToasts((prev) => {
        const existingIds = new Set(prev.map((item) => item.id));
        const additions = newlyRemoved.filter((item) => !existingIds.has(item.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });

      for (const removed of newlyRemoved) {
        if (exitTimersRef.current.has(removed.id)) continue;
        const timerId = setTimeout(() => {
          exitTimersRef.current.delete(removed.id);
          setExitingToasts((prev) => prev.filter((item) => item.id !== removed.id));
        }, TOAST_EXIT_DURATION_MS);
        exitTimersRef.current.set(removed.id, timerId);
      }
    }

    // If a toast ID ever reappears as active, cancel any stale exit timer for it.
    for (const activeId of activeIds) {
      const pendingTimer = exitTimersRef.current.get(activeId);
      if (pendingTimer !== undefined) {
        clearTimeout(pendingTimer);
        exitTimersRef.current.delete(activeId);
        setExitingToasts((prev) => prev.filter((item) => item.id !== activeId));
      }
    }
  }, [toasts]);

  useEffect(() => {
    const timersMap = exitTimersRef.current;
    return () => {
      for (const timerId of timersMap.values()) {
        clearTimeout(timerId);
      }
      timersMap.clear();
    };
  }, []);

  // Dismiss the most recent toast on Escape only when no overlay dialog/popover is open.
  useEffect(() => {
    if (toasts.length === 0) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(OPEN_OVERLAY_SELECTOR)) return;
      const latest = toasts[toasts.length - 1];
      if (latest) {
        removeToast(latest.id);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toasts, removeToast]);

  const activeIdSet = new Set(toasts.map((item) => item.id));
  const renderedToasts: Array<{ toast: Toast; isExiting: boolean }> = [
    ...toasts.map((item) => ({ toast: item, isExiting: false })),
    ...exitingToasts
      .filter((item) => !activeIdSet.has(item.id))
      .map((item) => ({ toast: item, isExiting: true })),
  ];

  return (
    <div
      className="fixed top-[calc(1rem+var(--sat,0px))] right-[calc(1rem+var(--sar,0px))] z-(--z-toast) flex flex-col gap-2 pointer-events-none"
      role="region"
      aria-label={t("notifications")}
    >
      {renderedToasts.map(({ toast: item, isExiting }) => (
        <ToastItem
          key={item.id}
          toast={item}
          isExiting={isExiting}
          onRemove={removeToast}
          onPause={pauseToast}
          onResume={resumeToast}
        />
      ))}
    </div>
  );
}

interface ToastItemProps {
  toast: Toast;
  isExiting: boolean;
  onRemove: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
}

function ToastItem({ toast, isExiting, onRemove, onPause, onResume }: ToastItemProps) {
  const { t } = useLanguage();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState>({ ...INITIAL_DRAG_STATE });

  const icons = {
    success: <CheckCircle aria-hidden className="w-5 h-5 shrink-0 text-(--success)" />,
    error: <AlertCircle aria-hidden className="w-5 h-5 shrink-0 text-(--danger)" />,
    info: <Info aria-hidden className="w-5 h-5 shrink-0 text-(--accent)" />,
    warning: <AlertTriangle aria-hidden className="w-5 h-5 shrink-0 text-(--warning)" />,
  };

  const borders = {
    success: "border-(--success)/40",
    error: "border-(--danger)/40",
    info: "border-(--accent)/40",
    warning: "border-(--warning)/40",
  };

  const isAssertive = toast.type === "error" || toast.type === "warning";
  const repeatCount = toast.count ?? 1;

  const resetDrag = (el: HTMLDivElement | null, pointerId: number | null) => {
    if (el) {
      el.removeAttribute("data-dragging");
      el.style.removeProperty("transform");
      if (pointerId !== null && el.hasPointerCapture?.(pointerId)) {
        el.releasePointerCapture(pointerId);
      }
    }
    dragRef.current = { ...INITIAL_DRAG_STATE };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isExiting) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest("button")) return;

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      active: false,
      lastDx: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (isExiting || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.active) {
      if (Math.abs(dx) < SWIPE_START_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) return;
      drag.active = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      onPause(toast.id);
      cardRef.current?.setAttribute("data-dragging", "true");
    }

    const visualDx = dx >= 0 ? dx : Math.max(-SWIPE_MAX_LEFT_PX, dx * 0.2);
    drag.lastDx = dx;
    if (cardRef.current) {
      cardRef.current.style.transform = `translate3d(${visualDx}px, 0, 0)`;
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (drag.pointerId !== e.pointerId) return;

    const wasActive = drag.active;
    const dx = drag.lastDx;
    const elapsed = Date.now() - drag.startTime;
    resetDrag(cardRef.current, drag.pointerId);

    if (!wasActive) return;

    const shouldDismiss =
      !cancelled &&
      (dx >= SWIPE_DISMISS_DISTANCE_PX ||
        (dx >= SWIPE_FLICK_DISTANCE_PX && elapsed <= SWIPE_FLICK_MAX_MS));

    if (shouldDismiss) {
      onRemove(toast.id);
    } else {
      onResume(toast.id);
    }
  };

  const ariaProps = isExiting
    ? { "aria-hidden": true as const }
    : {
        role: isAssertive ? ("alert" as const) : ("status" as const),
        "aria-live": isAssertive ? ("assertive" as const) : ("polite" as const),
        "aria-atomic": true as const,
      };

  return (
    <div
      ref={cardRef}
      {...ariaProps}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (!isExiting && e.key === "Escape") {
          e.stopPropagation();
          onRemove(toast.id);
        }
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      onMouseEnter={() => {
        if (!isExiting) onPause(toast.id);
      }}
      onMouseLeave={() => {
        if (!isExiting) onResume(toast.id);
      }}
      onFocus={() => {
        if (!isExiting) onPause(toast.id);
      }}
      onBlur={(e) => {
        if (!isExiting && !e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onResume(toast.id);
        }
      }}
      className={`toast-enter ${isExiting ? "toast-exit pointer-events-none" : "pointer-events-auto"} touch-pan-y flex items-start gap-3 p-4 rounded-xl border bg-(--surface) text-(--text) shadow-(--shadow-elevated) w-[min(24rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] ${borders[toast.type]}`}
    >
      <div className="mt-0.5">{icons[toast.type]}</div>
      <div className="flex-1 min-w-0">
        <div className="break-words text-sm font-medium leading-relaxed">
          {toast.message}
          {repeatCount > 1 && (
            <span
              aria-label={`×${repeatCount}`}
              className="ml-1.5 inline-flex items-center rounded-full border border-(--line) bg-(--raised) px-1.5 py-0.5 align-middle text-xs font-semibold tabular-nums text-(--muted)"
            >
              ×{repeatCount}
            </span>
          )}
        </div>
        {toast.action && (
          <button
            type="button"
            disabled={isExiting}
            tabIndex={isExiting ? -1 : undefined}
            onClick={() => {
              onRemove(toast.id);
              toast.action?.onClick();
            }}
            className="mt-2 inline-flex items-center rounded-lg border border-(--line) bg-(--raised) px-3 py-1 text-xs font-semibold text-(--text) hover:bg-(--soft) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        disabled={isExiting}
        tabIndex={isExiting ? -1 : undefined}
        onClick={() => onRemove(toast.id)}
        aria-label={t("dismissNotification")}
        className="touch-target-44 mt-0.5 p-1 -mr-1 text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 rounded-md focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
      >
        <X aria-hidden className="w-4 h-4" />
      </button>
    </div>
  );
}
