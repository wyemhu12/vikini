// /app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { translations } from "@/lib/utils/translations";
import EditorSlashMenu from "./EditorSlashMenu";
import StoryBibleSectionCard from "./StoryBibleSectionCard";
import { NovelcrafterHelpButton, NovelcrafterInlineHelpRow } from "./NovelcrafterHelpButton";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: keyof typeof translations.vi) => translations.vi[key] ?? key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("NovelcrafterHelpButton & NovelcrafterInlineHelpRow (Phase 5 TC-H03..H05)", () => {
  it("TC-H03: opens Popover on click with summary, howTo, shortcut <kbd>, zero headings, and restores focus on Escape", () => {
    render(<NovelcrafterHelpButton topicId="inline_ai_diff" />);

    const trigger = screen.getByTestId("nc-help-btn-inline_ai_diff");
    expect(trigger).toHaveAttribute("aria-label", expect.stringContaining("Duyệt diff AI tại chỗ"));

    fireEvent.click(trigger);
    const popover = screen.getByTestId("nc-help-popover-inline_ai_diff");
    expect(popover).toBeInTheDocument();
    expect(popover.querySelectorAll("h1, h2, h3, h4, h5, h6")).toHaveLength(0);
    expect(popover.querySelector("kbd")?.textContent).toBe("Tab / Esc");
    expect(popover).toHaveTextContent("Cách sử dụng:");

    trigger.focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByTestId("nc-help-popover-inline_ai_diff")).toBeNull();
  });

  it("TC-H04: isolates click & pointerDown propagation from parent wrapper and preserves focus when preserveFocus=true", () => {
    const parentClick = vi.fn();
    render(
      <div>
        <input data-testid="editor-focus-holder" />
        <div onClick={parentClick}>
          <NovelcrafterHelpButton topicId="selection_bubble" preserveFocus />
        </div>
      </div>
    );

    const holder = screen.getByTestId("editor-focus-holder");
    holder.focus();
    expect(document.activeElement).toBe(holder);

    const btn = screen.getByTestId("nc-help-btn-selection_bubble");
    const mouseDownNotCanceled = fireEvent.mouseDown(btn);
    expect(mouseDownNotCanceled).toBe(false);
    fireEvent.pointerDown(btn);
    fireEvent.click(btn);

    expect(parentClick).not.toHaveBeenCalled();
    expect(screen.getByTestId("nc-help-popover-selection_bubble")).toBeInTheDocument();
  });

  it("TC-H05 & Negative Probe 3: capture-phase Escape inside Radix DropdownMenu & Popover closes only inline help first, then closes parent, and cleans up listener", () => {
    const removeSpy = vi.spyOn(window, "removeEventListener");

    // Case A: Inside real Radix DropdownMenu
    const { unmount: unmountMenu } = render(
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger asChild>
          <button type="button">Menu Trigger</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <NovelcrafterInlineHelpRow topicId="export_backup" />
          <DropdownMenuItem>Xuất Word</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );

    const menuHelpBtn = screen.getByTestId("nc-help-btn-export_backup");
    fireEvent.click(menuHelpBtn);
    expect(screen.getByTestId("nc-help-panel-export_backup")).toBeInTheDocument();
    expect(screen.getByText("Xuất Word")).toBeInTheDocument();

    // First Escape closes ONLY the inline help panel; parent DropdownMenu stays open
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("nc-help-panel-export_backup")).toBeNull();
    expect(screen.getByText("Xuất Word")).toBeInTheDocument();

    // Second Escape closes parent DropdownMenu
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByText("Xuất Word")).toBeNull();
    unmountMenu();

    // Case B: Inside real Radix Popover + unmount listener cleanup check
    const { unmount: unmountPopover } = render(
      <Popover defaultOpen>
        <PopoverTrigger asChild>
          <button type="button">Goals Trigger</button>
        </PopoverTrigger>
        <PopoverContent>
          <NovelcrafterInlineHelpRow topicId="goals_sprint" />
          <div data-testid="goals-inner-content">Sprint Body</div>
        </PopoverContent>
      </Popover>
    );

    fireEvent.click(screen.getByTestId("nc-help-btn-goals_sprint"));
    expect(screen.getByTestId("nc-help-panel-goals_sprint")).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("nc-help-panel-goals_sprint")).toBeNull();
    expect(screen.getByTestId("goals-inner-content")).toBeInTheDocument();

    // Re-open and unmount to ensure cleanup removes capture listener
    fireEvent.click(screen.getByTestId("nc-help-btn-goals_sprint"));
    unmountPopover();
    expect(removeSpy).toHaveBeenCalledWith("keydown", expect.any(Function), { capture: true });
    removeSpy.mockRestore();
  });

  it("keeps role='listbox' containing only role='option' children in EditorSlashMenu while rendering scene_beats_inline help outside listbox", () => {
    render(
      <EditorSlashMenu
        slashState={{ active: true, query: "", range: { from: 0, to: 1 } }}
        anchorCoords={{ top: 100, left: 100 }}
        selectedIndex={0}
        onSelectCommand={vi.fn()}
        onHoverIndex={vi.fn()}
      />
    );

    const slashMenu = screen.getByTestId("editor-slash-menu");
    const listbox = screen.getByRole("listbox");
    const helpBtn = screen.getByTestId("nc-help-btn-scene_beats_inline");
    expect(slashMenu).toContainElement(helpBtn);
    expect(listbox).not.toContainElement(helpBtn);

    const directChildren = Array.from(listbox.children);
    expect(directChildren.length).toBeGreaterThan(0);
    for (const child of directChildren) {
      expect(child).toHaveAttribute("role", "option");
    }

    fireEvent.click(helpBtn);
    expect(screen.getByTestId("nc-help-panel-scene_beats_inline")).toBeInTheDocument();
  });

  it("Negative Probe 2: keeps NovelcrafterHelpButton as sibling outside collapse <button> in StoryBibleSectionCard without triggering onToggle", () => {
    const onToggle = vi.fn();
    const { container } = render(
      <StoryBibleSectionCard
        id="braindump"
        titleKey="novelcrafterBraindumpLabel"
        subtitleKey="novelcrafterBraindumpDesc"
        isOpen={true}
        onToggle={onToggle}
        helpTopicId="bible_braindump"
      >
        <div>Body</div>
      </StoryBibleSectionCard>
    );

    expect(container.querySelectorAll("button button")).toHaveLength(0);
    const helpBtn = screen.getByTestId("nc-help-btn-bible_braindump");
    fireEvent.click(helpBtn);
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByTestId("nc-help-popover-bible_braindump")).toBeInTheDocument();
  });
});
