// /components/ui/confirm-dialog.test.tsx
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConfirmDialogHost from "./confirm-dialog";
import { confirm, useConfirmStore } from "@/lib/store/confirmStore";
import { useLanguageStore } from "@/lib/store/languageStore";

describe("ConfirmDialogHost (A6-04, TC-W3-12, NP-W3-01)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "en" });
    useConfirmStore.setState({ open: false, loading: false, options: null });
  });

  afterEach(() => {
    useConfirmStore.setState({ open: false, loading: false, options: null });
  });

  it("TC-W3-12 / NP-W3-01: uses role='alertdialog' with z-(--z-popover), avoids DescriptionWarning, and defaults focus to Cancel on variant='danger'", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    render(<ConfirmDialogHost />);

    let resultPromise!: Promise<boolean>;
    act(() => {
      resultPromise = confirm({
        title: "Delete permanent item?",
        variant: "danger",
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
      });
    });

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toBeInTheDocument();
    expect(dialog.className).toContain("z-(--z-popover)");

    // Radix AlertDialog renders description safely without DescriptionWarning
    const descWarnings = warnSpy.mock.calls.filter((c) => String(c[0]).includes("Description"));
    expect(descWarnings).toHaveLength(0);

    // Focus must land on Cancel (NOT the red Delete button)
    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    expect(document.activeElement).toBe(cancelBtn);

    // Pressing Enter while initial focus holds must safely cancel (resolve false)
    fireEvent.click(document.activeElement as HTMLElement);
    await expect(resultPromise).resolves.toBe(false);

    warnSpy.mockRestore();
  });

  it("keeps dialog open during pending async onConfirm and blocks Escape while loading", async () => {
    render(<ConfirmDialogHost />);

    let resolveConfirm!: () => void;
    const asyncConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConfirm = resolve;
        })
    );

    let resultPromise!: Promise<boolean>;
    act(() => {
      resultPromise = confirm({
        title: "Proceed?",
        description: "Async operation in flight",
        onConfirm: asyncConfirm,
      });
    });

    const dialog = screen.getByRole("alertdialog");
    const confirmBtn = screen.getByRole("button", { name: "Confirm" });
    expect(document.activeElement).toBe(confirmBtn);

    act(() => {
      fireEvent.click(confirmBtn);
    });
    expect(useConfirmStore.getState().loading).toBe(true);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    // TC-BTN-05: loading Confirm button keeps its width/accessible name, sets aria-busy, and announces Working… via status region
    const loadingConfirmBtn = screen.getByRole("button", { name: "Confirm" });
    expect(loadingConfirmBtn).toBeDisabled();
    expect(loadingConfirmBtn).toHaveAttribute("aria-busy", "true");
    expect(loadingConfirmBtn).toHaveAttribute("data-loading", "");
    const spinner = loadingConfirmBtn.querySelector("svg");
    expect(spinner).not.toBeNull();
    expect(spinner?.getAttribute("class")).toContain("motion-reduce:animate-none");
    expect(screen.getByRole("status")).toHaveTextContent("Working…");

    // Escape while loading must NOT dismiss dialog
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await act(async () => {
      resolveConfirm();
      await resultPromise;
    });

    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("renders visible custom loadingLabel with motion-safe spinner while loading, blocks re-entrant settle(), and restores sr-only on error", async () => {
    render(<ConfirmDialogHost />);

    let rejectConfirm!: (err: Error) => void;
    const asyncConfirm = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectConfirm = reject;
        })
    );

    act(() => {
      void confirm({
        title: "Delete conversation?",
        variant: "danger",
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
        loadingLabel: "Deleting conversation…",
        onConfirm: asyncConfirm,
      });
    });

    const statusBefore = screen.getByRole("status");
    expect(statusBefore.className).toContain("sr-only");
    expect(statusBefore).toHaveTextContent("");

    const confirmBtn = screen.getByRole("button", { name: "Delete" });
    act(() => {
      fireEvent.click(confirmBtn);
    });

    // Re-entrant programmatic settle while loading must be ignored
    await act(async () => {
      await useConfirmStore.getState().settle(true);
    });
    expect(asyncConfirm).toHaveBeenCalledTimes(1);

    const statusDuring = screen.getByRole("status");
    expect(statusDuring.className).not.toContain("sr-only");
    expect(statusDuring.className).toContain("text-(--muted)");
    expect(statusDuring).toHaveTextContent("Deleting conversation…");
    const statusSpinner = statusDuring.querySelector("svg");
    expect(statusSpinner).not.toBeNull();
    expect(statusSpinner?.getAttribute("class")).toContain("motion-reduce:animate-none");

    // Rejecting onConfirm resets loading, hides visible status row, and keeps dialog open for retry
    await act(async () => {
      rejectConfirm(new Error("network failure"));
      await Promise.resolve();
    });
    expect(useConfirmStore.getState().loading).toBe(false);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByRole("status").className).toContain("sr-only");
    expect(screen.getByRole("status")).toHaveTextContent("");
  });
});
