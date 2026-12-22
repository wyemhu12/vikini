import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateProjectModal } from "./CreateProjectModal";
import { useProjectStore } from "@/lib/store/projectStore";
import { useLanguageStore } from "@/lib/store/languageStore";

describe("CreateProjectModal (TC-BTN-06)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "en" });
  });

  afterEach(() => {
    useLanguageStore.setState({ language: "en" });
    vi.restoreAllMocks();
  });

  it("links disabled submit button to projectNameHintRequired in EN/VI, locks close/inputs during submit, and prevents duplicate submission", async () => {
    let resolveCreate!: () => void;
    const createProjectSpy = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveCreate = resolve;
        })
    );
    useProjectStore.setState({
      createProject: createProjectSpy as unknown as ReturnType<
        typeof useProjectStore.getState
      >["createProject"],
    });

    const onClose = vi.fn();
    const { rerender } = render(<CreateProjectModal isOpen={true} onClose={onClose} />);

    // Empty name in EN
    const submitBtnEn = screen.getByRole("button", { name: "Create Project" });
    expect(submitBtnEn).toBeDisabled();
    const hintIdEn = submitBtnEn.getAttribute("aria-describedby");
    expect(hintIdEn).toBeTruthy();
    expect(document.getElementById(hintIdEn as string)).toHaveTextContent(
      "Enter a project name to create."
    );

    // Switch to VI
    act(() => {
      useLanguageStore.setState({ language: "vi" });
    });
    rerender(<CreateProjectModal isOpen={true} onClose={onClose} />);
    const submitBtnVi = screen.getByRole("button", { name: "Tạo dự án" });
    expect(submitBtnVi).toBeDisabled();
    const hintIdVi = submitBtnVi.getAttribute("aria-describedby");
    expect(document.getElementById(hintIdVi as string)).toHaveTextContent("Nhập tên dự án để tạo.");

    // Switch back to EN and type valid name
    act(() => {
      useLanguageStore.setState({ language: "en" });
    });
    const nameInput = screen.getByLabelText("Project Name");
    const descInput = screen.getByLabelText("Description");
    fireEvent.change(nameInput, { target: { value: "Alpha" } });

    const enabledSubmit = screen.getByRole("button", { name: "Create Project" });
    expect(enabledSubmit).toBeEnabled();
    expect(enabledSubmit).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText("Enter a project name to create.")).toBeNull();

    // Submit twice synchronously on the form to verify submittingRef re-entry guard
    const form = nameInput.closest("form") as HTMLFormElement;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    expect(createProjectSpy).toHaveBeenCalledTimes(1);
    expect(enabledSubmit).toBeDisabled();
    expect(enabledSubmit).toHaveAttribute("aria-busy", "true");
    expect(nameInput).toBeDisabled();
    expect(descInput).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    const dialog = screen.getByRole("dialog");
    const headerCloseBtn = dialog.querySelector('button[aria-label="Close"]') as HTMLButtonElement;
    expect(headerCloseBtn).not.toBeNull();
    expect(headerCloseBtn).toBeDisabled();

    // Attempt Escape & Close click while pending
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(headerCloseBtn);
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      resolveCreate();
      await Promise.resolve();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
