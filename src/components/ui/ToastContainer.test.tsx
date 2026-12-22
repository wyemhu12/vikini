import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import ToastContainer from "./ToastContainer";
import { useToastStore } from "@/lib/store/toastStore";

vi.mock("@/lib/store/languageStore", () => ({
  useLanguage: () => ({
    t: (key: string) => key,
    language: "vi",
  }),
}));

describe("ToastContainer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useToastStore.getState().clearAllToasts();
  });

  afterEach(() => {
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    useToastStore.getState().clearAllToasts();
    vi.useRealTimers();
  });

  it("renders opaque bg-(--surface) toasts constrained for 375px mobile", () => {
    useToastStore.getState().addToast("Operation failed", "error", 5000);
    render(<ToastContainer />);

    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("bg-(--surface)");
    expect(alert.className).not.toContain("bg-(--danger)/10");
    expect(alert.className).toContain("max-w-[calc(100vw-2rem)]");
    expect(alert.className).toContain("toast-enter");
    expect(screen.getByText("Operation failed")).toBeInTheDocument();
  });

  it("pauses dismissal on hover and ignores internal blur within the same toast", () => {
    useToastStore.getState().addToast("Hover me", "info", 3000);
    render(<ToastContainer />);

    const status = screen.getByRole("status");
    const dismissBtn = screen.getByRole("button", { name: "dismissNotification" });

    fireEvent.focus(status);
    // Internal focus move to child button must NOT resume timer
    fireEvent.blur(status, { relatedTarget: dismissBtn });

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    // Blur outside toast resumes dismissal
    fireEvent.blur(status, { relatedTarget: document.body });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("dismisses when close button is clicked and syncs visibilitychange", () => {
    useToastStore.getState().addToast("Closable", "success", 5000);
    render(<ToastContainer />);

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    fireEvent.click(screen.getByRole("button", { name: "dismissNotification" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("splits ARIA roles between alert (error/warning) and status (success/info)", () => {
    useToastStore.getState().addToast("Error msg", "error", 5000);
    useToastStore.getState().addToast("Warn msg", "warning", 5000);
    useToastStore.getState().addToast("Info msg", "info", 5000);
    render(<ToastContainer />);

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(2);
    for (const alert of alerts) {
      expect(alert).toHaveAttribute("aria-live", "assertive");
      expect(alert).toHaveAttribute("aria-atomic", "true");
    }

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveAttribute("aria-atomic", "true");

    const region = screen.getByRole("region", { name: "notifications" });
    expect(region).not.toHaveAttribute("aria-live");
  });

  it("syncs initial document.hidden=true on mount without requiring a visibilitychange event", () => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    render(<ToastContainer />);

    act(() => {
      useToastStore.getState().addToast("Mounted hidden", "error", 4000);
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(4000);
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders action button, removes toast before invoking callback, and allows follow-up toast", () => {
    const onUndo = vi.fn(() => {
      useToastStore.getState().addToast("Restored", "success", 4000);
    });
    useToastStore.getState().addToast("Deleted", "info", {
      action: { label: "Undo", onClick: onUndo },
    });
    render(<ToastContainer />);

    const undoBtn = screen.getByRole("button", { name: "Undo" });
    fireEvent.click(undoBtn);

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Restored");

    // Exiting toast stays aria-hidden during 120ms exit transition, then unmounts.
    const exitingNode = screen.getByText("Deleted").closest(".toast-exit");
    expect(exitingNode).toHaveAttribute("aria-hidden", "true");

    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.queryByText("Deleted")).toBeNull();
  });

  it("renders repeat count badge only when deduplicated count > 1", () => {
    useToastStore.getState().addToast("Rate limited", "error");
    render(<ToastContainer />);

    expect(screen.queryByText(/^×/)).toBeNull();

    act(() => {
      useToastStore.getState().addToast("Rate limited", "error");
    });
    expect(screen.getByText("×2")).toBeInTheDocument();

    act(() => {
      useToastStore.getState().addToast("Rate limited", "error");
    });
    expect(screen.getByText("×3")).toBeInTheDocument();
  });

  it("runs 120ms exit transition without keeping ARIA role active", () => {
    const id = useToastStore.getState().addToast("Goodbye", "info", 5000);
    render(<ToastContainer />);

    expect(screen.getByRole("status")).toBeInTheDocument();

    act(() => {
      useToastStore.getState().removeToast(id);
    });

    expect(screen.queryByRole("status")).toBeNull();
    const exiting = screen.getByText("Goodbye").closest(".toast-exit");
    expect(exiting).not.toBeNull();
    expect(exiting).toHaveAttribute("aria-hidden", "true");

    act(() => {
      vi.advanceTimersByTime(119);
    });
    expect(screen.getByText("Goodbye")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText("Goodbye")).toBeNull();
  });

  it("dismisses focused toast on Escape and respects open dialogs on global Escape", () => {
    useToastStore.getState().addToast("Older", "info", 5000);
    useToastStore.getState().addToast("Newer", "warning", 5000);
    render(<ToastContainer />);

    // Focused toast dismisses itself and stops propagation
    const older = screen.getByRole("status");
    const keyEvent = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    const stopSpy = vi.spyOn(keyEvent, "stopPropagation");
    act(() => {
      older.dispatchEvent(keyEvent);
    });
    expect(stopSpy).toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Newer");

    // Global Escape does NOT dismiss while a dialog is open
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("alert")).toHaveTextContent("Newer");
    dialog.remove();

    // Global Escape dismisses the latest toast once no dialog is open
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("supports pointer swipe-to-dismiss, snaps back short drags, and ignores drags from buttons", () => {
    useToastStore.getState().addToast("Swipe me", "info", 5000);
    render(<ToastContainer />);

    const card = screen.getByRole("status");

    // Pointer down on child button must NOT start swipe
    const dismissBtn = screen.getByRole("button", { name: "dismissNotification" });
    fireEvent.pointerDown(dismissBtn, { pointerId: 1, button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(dismissBtn, { pointerId: 1, clientX: 120, clientY: 0 });
    fireEvent.pointerUp(dismissBtn, { pointerId: 1, clientX: 120, clientY: 0 });
    expect(screen.getByRole("status")).toBeInTheDocument();

    // Short slow drag (< 80px) snaps back without dismissing and resumes timer
    fireEvent.pointerDown(card, { pointerId: 2, button: 0, clientX: 100, clientY: 20 });
    fireEvent.pointerMove(card, { pointerId: 2, clientX: 130, clientY: 20 });
    expect(card).toHaveAttribute("data-dragging", "true");
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.pointerUp(card, { pointerId: 2, clientX: 130, clientY: 20 });
    expect(card).not.toHaveAttribute("data-dragging");
    expect(screen.getByRole("status")).toBeInTheDocument();

    // Drag >= 80px dismisses
    fireEvent.pointerDown(card, { pointerId: 3, button: 0, clientX: 100, clientY: 20 });
    fireEvent.pointerMove(card, { pointerId: 3, clientX: 200, clientY: 20 });
    fireEvent.pointerUp(card, { pointerId: 3, clientX: 200, clientY: 20 });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
