import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { beforeEach, describe, it, expect, vi } from "vitest";
import PersonaEditor from "./PersonaEditor";
import { usePersonaStore } from "../stores/usePersonaStore";
import type { PersonaForUI } from "./PersonaPreview";

vi.mock("@/components/ui/IconPicker", () => ({
  default: ({ id, value }: { id?: string; value: string }) => (
    <button id={id} type="button" data-testid="icon-picker">
      {value}
    </button>
  ),
}));

const basePersona: PersonaForUI = {
  id: "persona-1",
  name: "Editor Alpha",
  description: "Original description",
  tone: "professional",
  useEmojis: false,
  useHeadersLists: true,
  userContext: "Frontend dev",
  customInstructions: "Keep code concise",
  icon: "Sparkles",
  color: "#d97757",
};

describe("PersonaEditor draft preservation (TC-6E-05)", () => {
  beforeEach(() => {
    usePersonaStore.setState({ hasDirtyEditor: false });
  });

  it("preserves in-progress edits when parent re-renders with a cloned persona sharing the same id, and reloads when id changes", () => {
    const onSave = vi.fn();
    const { rerender } = render(<PersonaEditor persona={basePersona} onSave={onSave} />);

    const nameInput = screen.getByDisplayValue("Editor Alpha");
    fireEvent.change(nameInput, { target: { value: "Editor Alpha (Edited)" } });
    expect(screen.getByDisplayValue("Editor Alpha (Edited)")).toBeInTheDocument();

    // Re-render with a fresh object reference that still has id="persona-1"
    rerender(
      <PersonaEditor
        persona={{ ...basePersona, description: "Parent clone should not clobber draft" }}
        onSave={onSave}
      />
    );
    expect(screen.getByDisplayValue("Editor Alpha (Edited)")).toBeInTheDocument();

    // Switch to a different persona id -> loads all 10 fields cleanly
    const secondPersona: PersonaForUI = {
      id: "persona-2",
      name: "Lawyer Beta",
      description: "Legal counsel",
      tone: "lawyer",
      useEmojis: true,
      useHeadersLists: false,
      userContext: "Contract review",
      customInstructions: "Cite clauses",
      icon: "Shield",
      color: "#6b7280",
    };
    rerender(<PersonaEditor persona={secondPersona} onSave={onSave} />);
    expect(screen.getByDisplayValue("Lawyer Beta")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Legal counsel")).toBeInTheDocument();
  });

  it("TC-W3-11 / TC-W3-13 (A6-02, A6-08): binds htmlFor labels, sets aria-pressed on tone buttons, and resets hasDirtyEditor on unmount", () => {
    const { unmount } = render(<PersonaEditor persona={basePersona} onSave={vi.fn()} />);

    expect(screen.getByLabelText("Persona Name")).toBeInTheDocument();
    expect(screen.getByTestId("icon-picker").id).toBeTruthy();
    expect(screen.getByLabelText("Description")).toBeInTheDocument();

    const toneBtns = screen
      .getByRole("group", { name: "Base Style & Tone" })
      .querySelectorAll("button");
    expect(toneBtns).toHaveLength(8);
    expect(toneBtns[1]).toHaveAttribute("aria-pressed", "true");
    expect(toneBtns[0]).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toneBtns[0]);
    expect(usePersonaStore.getState().hasDirtyEditor).toBe(true);

    unmount();
    expect(usePersonaStore.getState().hasDirtyEditor).toBe(false);
  });

  it("TC-BTN-09: explains both disabled save reasons via aria-describedby (!dirty vs !name.trim()) and enables Save on valid dirty edit", () => {
    const onSave = vi.fn();
    render(<PersonaEditor persona={basePersona} onSave={onSave} />);

    const saveBtn = screen.getByRole("button", { name: "Save Persona" });
    expect(saveBtn).toBeDisabled();
    const cleanHintId = saveBtn.getAttribute("aria-describedby");
    expect(cleanHintId).toBeTruthy();
    expect(document.getElementById(cleanHintId as string)).toHaveTextContent(
      "Edit a field to enable saving."
    );

    const nameInput = screen.getByLabelText("Persona Name");
    fireEvent.change(nameInput, { target: { value: "   " } });
    expect(saveBtn).toBeDisabled();
    const nameHintId = saveBtn.getAttribute("aria-describedby");
    expect(document.getElementById(nameHintId as string)).toHaveTextContent(
      "Enter a Persona name to save."
    );

    fireEvent.change(nameInput, { target: { value: "Editor Beta" } });
    expect(saveBtn).toBeEnabled();
    expect(saveBtn).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText("Enter a Persona name to save.")).toBeNull();

    fireEvent.click(saveBtn);
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
