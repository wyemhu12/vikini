// src/app/features/chat/components/MessageActions.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import MessageActions from "./MessageActions";

// Mock useLanguage hook
vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        copy: "Copy",
        copied: "Copied",
        edit: "Edit",
        regenerate: "Regenerate",
        delete: "Delete",
        stopSpeaking: "Stop",
        readAloud: "Read aloud",
        branchInNewChat: "Branch in new chat",
        branching: "Branching...",
        messageMoreActions: "More actions",
        continue: "Continue",
      };
      return dict[key] || key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

describe("MessageActions", () => {
  describe("Copy button", () => {
    it("renders copy button for bot message and triggers onCopy when clicked", () => {
      const onCopy = vi.fn();
      render(<MessageActions isBot={true} copied={false} onCopy={onCopy} />);

      const copyBtn = screen.getByRole("button", { name: /copy/i });
      expect(copyBtn).toBeInTheDocument();
      expect(copyBtn).toHaveAttribute("title", "Copy");
      fireEvent.click(copyBtn);
      expect(onCopy).toHaveBeenCalledTimes(1);
    });

    it("displays copied state when copied is true", () => {
      render(<MessageActions isBot={true} copied={true} onCopy={vi.fn()} />);

      const copiedBtn = screen.getByRole("button", { name: /copied/i });
      expect(copiedBtn).toBeInTheDocument();
      expect(copiedBtn).toHaveAttribute("title", "Copied");
      expect(screen.getByText("Copied")).toBeInTheDocument();
    });
  });

  describe("Edit button", () => {
    it("renders and triggers onEdit for user message", () => {
      const onEdit = vi.fn();
      render(<MessageActions isBot={false} copied={false} onCopy={vi.fn()} onEdit={onEdit} />);

      const editBtn = screen.getByRole("button", { name: /edit/i });
      expect(editBtn).toBeInTheDocument();
      expect(editBtn).toHaveAttribute("title", "Edit");
      fireEvent.click(editBtn);
      expect(onEdit).toHaveBeenCalledTimes(1);
    });

    it("does not render edit button for bot message", () => {
      render(<MessageActions isBot={true} copied={false} onCopy={vi.fn()} onEdit={vi.fn()} />);

      expect(screen.queryByRole("button", { name: /edit/i })).not.toBeInTheDocument();
    });

    it("does not render edit button when onEdit is not provided", () => {
      render(<MessageActions isBot={false} copied={false} onCopy={vi.fn()} />);

      expect(screen.queryByRole("button", { name: /edit/i })).not.toBeInTheDocument();
    });
  });

  describe("Regenerate button", () => {
    it("renders regenerate button for assistant message when canRegenerate is true", () => {
      const onRegenerate = vi.fn();
      render(
        <MessageActions
          isBot={true}
          copied={false}
          canRegenerate={true}
          onCopy={vi.fn()}
          onRegenerate={onRegenerate}
        />
      );

      const regenBtn = screen.getByRole("button", { name: /regenerate/i });
      expect(regenBtn).toBeInTheDocument();
      expect(regenBtn).toHaveAttribute("title", "Regenerate");
      fireEvent.click(regenBtn);
      expect(onRegenerate).toHaveBeenCalledTimes(1);
    });

    it("does not render regenerate button for user message", () => {
      render(
        <MessageActions
          isBot={false}
          copied={false}
          canRegenerate={true}
          onCopy={vi.fn()}
          onRegenerate={vi.fn()}
        />
      );

      expect(screen.queryByRole("button", { name: /regenerate/i })).not.toBeInTheDocument();
    });

    it("does not render regenerate button when canRegenerate is falsy", () => {
      render(
        <MessageActions
          isBot={true}
          copied={false}
          canRegenerate={false}
          onCopy={vi.fn()}
          onRegenerate={vi.fn()}
        />
      );

      expect(screen.queryByRole("button", { name: /regenerate/i })).not.toBeInTheDocument();
    });

    it("disables regenerate button when regenerating is true", () => {
      render(
        <MessageActions
          isBot={true}
          copied={false}
          canRegenerate={true}
          regenerating={true}
          onCopy={vi.fn()}
          onRegenerate={vi.fn()}
        />
      );

      const regenBtn = screen.getByRole("button", { name: /regenerate/i });
      expect(regenBtn).toBeDisabled();
    });
  });

  describe("TTS Speak button", () => {
    it("renders TTS button for bot message and triggers onSpeak when clicked", () => {
      const onSpeak = vi.fn();
      render(<MessageActions isBot={true} copied={false} onCopy={vi.fn()} onSpeak={onSpeak} />);

      const speakBtn = screen.getByRole("button", { name: /read aloud/i });
      expect(speakBtn).toBeInTheDocument();
      expect(speakBtn).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(speakBtn);
      expect(onSpeak).toHaveBeenCalledTimes(1);
    });

    it("shows active speaking state when isSpeaking is true", () => {
      render(
        <MessageActions
          isBot={true}
          copied={false}
          isSpeaking={true}
          onCopy={vi.fn()}
          onSpeak={vi.fn()}
        />
      );

      const speakBtn = screen.getByRole("button", { name: /stop/i });
      expect(speakBtn).toBeInTheDocument();
      expect(speakBtn).toHaveAttribute("aria-pressed", "true");
    });

    it("does not render TTS button for user message", () => {
      render(<MessageActions isBot={false} copied={false} onCopy={vi.fn()} onSpeak={vi.fn()} />);

      expect(screen.queryByRole("button", { name: /read aloud|stop/i })).not.toBeInTheDocument();
    });
  });

  describe("Delete button", () => {
    it("TC-05: puts Delete in the More actions menu and calls onDelete with messageId", () => {
      const onDelete = vi.fn();
      render(
        <MessageActions
          isBot={true}
          messageId="msg-123"
          copied={false}
          onCopy={vi.fn()}
          onDelete={onDelete}
        />
      );

      expect(screen.queryByRole("button", { name: /^delete$/i })).not.toBeInTheDocument();
      const more = screen.getByRole("button", { name: "More actions" });
      expect(more).toHaveAttribute("title", "More actions");
      fireEvent.pointerDown(more, { button: 0, ctrlKey: false });
      fireEvent.click(screen.getByRole("menuitem", { name: /delete/i }));
      expect(onDelete).toHaveBeenCalledTimes(1);
      expect(onDelete).toHaveBeenCalledWith("msg-123");
    });

    it("TC-06: renders no More actions menu when messageId or onDelete is missing", () => {
      render(<MessageActions isBot={true} copied={false} onCopy={vi.fn()} onDelete={vi.fn()} />);
      expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    });
  });

  describe("Branch in new chat button", () => {
    it("renders branch button and calls onBranch with messageId when clicked", () => {
      const onBranch = vi.fn();
      render(
        <MessageActions
          isBot={true}
          messageId="msg-123"
          copied={false}
          onCopy={vi.fn()}
          onBranch={onBranch}
        />
      );

      const branchBtn = screen.getByRole("button", { name: /branch in new chat/i });
      expect(branchBtn).toBeInTheDocument();
      expect(branchBtn).not.toBeDisabled();
      fireEvent.click(branchBtn);
      expect(onBranch).toHaveBeenCalledWith("msg-123");
    });

    it("renders branch button for user messages as well", () => {
      const onBranch = vi.fn();
      render(
        <MessageActions
          isBot={false}
          messageId="msg-user-456"
          copied={false}
          onCopy={vi.fn()}
          onBranch={onBranch}
        />
      );

      const branchBtn = screen.getByRole("button", { name: /branch in new chat/i });
      expect(branchBtn).toBeInTheDocument();
      fireEvent.click(branchBtn);
      expect(onBranch).toHaveBeenCalledWith("msg-user-456");
    });

    it("disables branch button and shows branching label when isBranching is true", () => {
      render(
        <MessageActions
          isBot={true}
          messageId="msg-123"
          copied={false}
          isBranching={true}
          onCopy={vi.fn()}
          onBranch={vi.fn()}
        />
      );

      const branchBtn = screen.getByRole("button", { name: /branching/i });
      expect(branchBtn).toBeDisabled();
    });

    it("does not render branch button when onBranch or messageId is missing", () => {
      render(<MessageActions isBot={true} copied={false} onCopy={vi.fn()} />);
      expect(screen.queryByRole("button", { name: /branch/i })).not.toBeInTheDocument();
    });
  });

  describe("Floating Glass Dock styling, tokens, and touch targets", () => {
    it("TC-07: hides on desktop until hover/focus/open unless alwaysVisible", () => {
      const { container, rerender } = render(
        <MessageActions isBot={true} copied={false} onCopy={vi.fn()} />
      );
      const bar = container.firstChild as HTMLElement;
      expect(bar).toHaveClass(
        "md:opacity-0",
        "md:group-hover:opacity-100",
        "md:group-focus-within:opacity-100",
        "md:has-[[data-state=open]]:opacity-100"
      );

      rerender(<MessageActions isBot={true} copied={false} onCopy={vi.fn()} alwaysVisible />);
      expect(container.firstChild as HTMLElement).not.toHaveClass("md:opacity-0");
    });

    it("TC-06: aligns trailingSlot on the right side of assistant actions row", () => {
      const { container } = render(
        <MessageActions
          isBot={true}
          copied={false}
          onCopy={vi.fn()}
          trailingSlot={<span data-testid="trailing-token">1.5K tokens</span>}
        />
      );
      const bar = container.firstChild as HTMLElement;
      expect(bar).toHaveClass("w-full", "justify-between", "md:inset-x-0");
      expect(screen.getByTestId("trailing-token")).toBeInTheDocument();
    });

    it("aligns the bar to the message side (user messages to the right)", () => {
      const { container } = render(
        <MessageActions isBot={false} copied={false} onCopy={vi.fn()} />
      );
      expect(container.firstChild as HTMLElement).toHaveClass("justify-end");
    });

    it("TC-04: is icon-only with accessible names and no uppercase labels", () => {
      const { container } = render(
        <MessageActions
          isBot={true}
          messageId="m1"
          copied={false}
          canRegenerate={true}
          onCopy={vi.fn()}
          onRegenerate={vi.fn()}
          onSpeak={vi.fn()}
          onBranch={vi.fn()}
          onDelete={vi.fn()}
        />
      );
      for (const btn of screen.getAllByRole("button")) {
        expect(btn.getAttribute("aria-label")).toBeTruthy();
      }
      expect(container.innerHTML).not.toMatch(/\buppercase\b/);
      expect(screen.queryByText("Copy")).toBeNull();
      expect(screen.queryByText("Regenerate")).toBeNull();
    });

    it("ensures all buttons have type='button', >= 28px touch targets, and active micro-interactions", () => {
      const { container } = render(
        <MessageActions
          isBot={true}
          messageId="msg-1"
          copied={false}
          canRegenerate={true}
          onCopy={vi.fn()}
          onRegenerate={vi.fn()}
          onDelete={vi.fn()}
          onSpeak={vi.fn()}
        />
      );

      const buttons = container.querySelectorAll("button");
      expect(buttons.length).toBeGreaterThan(0);

      buttons.forEach((btn) => {
        // type="button" attribute
        expect(btn).toHaveAttribute("type", "button");

        // Touch target >= 36px on mobile, 32px on desktop (Loại C — TC-W3-07)
        expect(btn).toHaveClass("min-h-9", "min-w-9", "md:min-h-8", "md:min-w-8");

        // Micro-interactions and focus rings (Loại C — Wave 1 P1 approved plan)
        expect(btn).toHaveClass(
          "touch-target-44",
          "active:scale-[0.92]",
          "motion-reduce:active:scale-100",
          "transition-[background-color,color,transform]",
          "duration-150",
          "ease-[cubic-bezier(0.23,1,0.32,1)]",
          "focus-visible:ring-2",
          "focus-visible:ring-(--ring)",
          "focus-visible:outline-none"
        );

        // No dead tokens
        expect(btn).not.toHaveClass("text-secondary");

        // No sub-12px font sizes
        expect(btn).not.toHaveClass("text-[10px]");
      });
    });

    it("TC-A1-02: hides Branch and Delete actions when messageId is an optimistic temp-* ID", () => {
      render(
        <MessageActions
          isBot={true}
          messageId="temp-1700000000"
          copied={false}
          onCopy={vi.fn()}
          onBranch={vi.fn()}
          onDelete={vi.fn()}
        />
      );

      expect(screen.queryByRole("button", { name: /branch/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
    });

    it("TC-A1-02: shows Branch (and overflow Delete) for persisted non-temp messageId", () => {
      render(
        <MessageActions
          isBot={true}
          messageId="123e4567-e89b-12d3-a456-426614174000"
          copied={false}
          onCopy={vi.fn()}
          onBranch={vi.fn()}
          onDelete={vi.fn()}
        />
      );

      expect(screen.getByRole("button", { name: /branch in new chat/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /more actions/i })).toBeInTheDocument();
    });
  });
});
