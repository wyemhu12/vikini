import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { TypingDots, TypingCursor, ThinkingBlock } from "./BubbleHelpers";

describe("BubbleHelpers", () => {
  describe("TypingDots", () => {
    it("renders loading dots container and 3 dots with correct design tokens", () => {
      const { container } = render(<TypingDots />);

      const dotsContainer = container.querySelector(".typing-dots");
      expect(dotsContainer).toBeInTheDocument();
      expect(dotsContainer).toHaveClass("flex", "items-center", "gap-1.5");

      const dots = dotsContainer?.querySelectorAll("span");
      expect(dots?.length).toBe(3);

      dots?.forEach((dot) => {
        expect(dot).toHaveClass("w-1.5", "h-1.5", "bg-(--accent)", "rounded-full");
        expect(dot).not.toHaveClass("bg-secondary");
      });
    });
  });

  describe("TypingCursor", () => {
    it("renders with aria-hidden and anti-orphan inline-block classes", () => {
      const { container } = render(<TypingCursor />);

      const cursor = container.querySelector("span");
      expect(cursor).toBeInTheDocument();
      expect(cursor).toHaveAttribute("aria-hidden", "true");
      expect(cursor).toHaveClass(
        "inline-block",
        "whitespace-nowrap",
        "ml-1",
        "align-middle",
        "w-0.5",
        "h-4",
        "bg-(--accent)",
        "rounded-sm"
      );
    });
  });

  describe("ThinkingBlock", () => {
    const mockT = vi.fn((key: string) => {
      if (key === "thinkingProcess") return "Thinking Process";
      if (key === "thinkingLiveStats") return "Thinking · ≈{tokens} tokens · {seconds}s";
      if (key === "thinkingDoneStats") return "Thought · ≈{tokens} tokens · {seconds}s";
      return key;
    });

    const originalMatchMedia = window.matchMedia;

    afterEach(() => {
      vi.restoreAllMocks();
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: originalMatchMedia,
      });
    });

    it("renders collapsed by default with aria-expanded=false, stable pill trigger, and proper design tokens (TC-02)", () => {
      render(<ThinkingBlock content="This is reasoning steps." t={mockT} />);

      const button = screen.getByRole("button", { name: /thinking process/i });
      expect(button).toBeInTheDocument();
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(button.getAttribute("aria-controls")).toBeNull();

      // Verify a11y focus, press feedback, pointer-fine hover gating, and reduced-motion classes
      expect(button).toHaveClass(
        "inline-flex",
        "max-w-full",
        "rounded-full",
        "border",
        "border-(--line)",
        "transition-[background-color,color,border-color,scale,transform]",
        "active:scale-[0.97]",
        "motion-reduce:transition-[background-color,color,border-color]",
        "motion-reduce:active:scale-100",
        "pointer-fine:hover:text-(--text)",
        "pointer-fine:hover:bg-(--raised-hover)",
        "focus-visible:ring-2",
        "focus-visible:ring-(--ring)",
        "focus-visible:outline-none",
        "bg-(--raised)",
        "text-(--muted)"
      );
      expect(button).not.toHaveClass(
        "w-full",
        "transition-all",
        "active:scale-[0.98]",
        "text-secondary"
      );

      // Content should not be visible when collapsed
      expect(screen.queryByText("This is reasoning steps.")).not.toBeInTheDocument();
    });

    it("toggles content, aria-expanded, aria-controls, and CSS chevron rotation cleanly (TC-02, TC-03, NP-2)", () => {
      const contentText = "First step: analyze user query.\nSecond step: solve problem.";
      render(<ThinkingBlock content={contentText} t={mockT} />);

      const button = screen.getByRole("button", { name: /thinking process/i });
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(button.getAttribute("aria-controls")).toBeNull();

      // Chevron must be a direct SVG child of the trigger button (no motion.div ml-auto wrapper)
      const directSvgs = Array.from(button.children).filter(
        (el) => el.tagName.toLowerCase() === "svg"
      );
      expect(directSvgs).toHaveLength(2);
      const chevron = directSvgs[1] as SVGElement;
      expect(chevron).toHaveAttribute("aria-hidden", "true");
      expect(chevron).toHaveClass(
        "origin-center",
        "transition-[rotate,transform,opacity]",
        "motion-reduce:transition-opacity",
        "-rotate-90",
        "opacity-60"
      );
      expect(chevron).not.toHaveClass("ml-auto");

      // Click to expand
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-expanded", "true");
      expect(button).toHaveClass("bg-(--raised-hover)", "text-(--text)");
      expect(chevron).toHaveClass("rotate-0", "opacity-85");
      expect(chevron).not.toHaveClass("-rotate-90");

      const content = screen.getByText(/analyze user query/i);
      expect(content).toBeInTheDocument();
      expect(content).toHaveClass("text-(--muted)");
      expect(content).not.toHaveClass("text-secondary");

      // WAI-ARIA aria-controls points to the mounted content element
      const panelId = button.getAttribute("aria-controls");
      expect(panelId).toBeTruthy();
      expect(content.id).toBe(panelId);

      // Spacing pt-2 sits inside the height-animated wrapper around the rounded-xl card
      const card = content.parentElement as HTMLElement;
      expect(card).toHaveClass("rounded-xl", "border", "border-(--line)", "bg-(--raised)/60");
      const spacingWrapper = card.parentElement as HTMLElement;
      expect(spacingWrapper).toHaveClass("pt-2");

      // Click to collapse
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(button.getAttribute("aria-controls")).toBeNull();
      expect(chevron).toHaveClass("-rotate-90", "opacity-60");
    });

    it("keeps outer wrapper geometry decoupled from pill trigger in both collapsed and expanded states (TC-02, NP-2)", () => {
      const { container } = render(<ThinkingBlock content="Test content" t={mockT} />);

      const wrapper = container.firstChild as HTMLElement;
      expect(wrapper).toHaveClass("mb-4", "w-full", "min-w-0");
      expect(wrapper).not.toHaveClass(
        "w-fit",
        "rounded-full",
        "rounded-xl",
        "border",
        "bg-(--raised)"
      );

      const button = screen.getByRole("button", { name: /thinking process/i });
      expect(button).toHaveClass("rounded-full", "inline-flex");

      fireEvent.click(button);
      expect(wrapper).toHaveClass("mb-4", "w-full", "min-w-0");
      expect(wrapper).not.toHaveClass(
        "w-fit",
        "rounded-full",
        "rounded-xl",
        "border",
        "bg-(--raised)"
      );
      expect(button).toHaveClass("rounded-full", "inline-flex");
      expect(button).not.toHaveClass("w-full");
    });

    it("uses fallback text if translation returns empty", () => {
      render(<ThinkingBlock content="Test content" t={() => ""} />);
      expect(screen.getByText("Thinking Process")).toBeInTheDocument();
    });

    it("displays localized translation string when provided", () => {
      render(<ThinkingBlock content="Test content" t={() => "Quá trình suy nghĩ"} />);
      expect(screen.getByText("Quá trình suy nghĩ")).toBeInTheDocument();
    });

    it("formats live and done thinking stats with truncated label (TC-04)", () => {
      const formattedTokens = (1234).toLocaleString();
      const { rerender } = render(
        <ThinkingBlock
          content="Step 1"
          t={mockT}
          stats={{ tokens: 1234, elapsedMs: 3450, live: true }}
        />
      );
      const liveLabel = screen.getByText(`Thinking · ≈${formattedTokens} tokens · 3.5s`);
      expect(liveLabel).toHaveClass("truncate");

      rerender(
        <ThinkingBlock
          content="Step 1 done"
          t={mockT}
          stats={{ tokens: 1234, elapsedMs: 3450, live: false }}
        />
      );
      expect(screen.getByText(`Thought · ≈${formattedTokens} tokens · 3.5s`)).toBeInTheDocument();
    });

    it("auto-scrolls content container when streaming content updates while expanded (TC-04)", () => {
      const { rerender } = render(<ThinkingBlock content="Initial chunk" t={mockT} />);
      fireEvent.click(screen.getByRole("button", { name: /thinking process/i }));

      const contentEl = screen.getByText("Initial chunk") as HTMLDivElement;
      Object.defineProperty(contentEl, "scrollHeight", { value: 420, configurable: true });
      contentEl.scrollTop = 0;

      rerender(<ThinkingBlock content="Initial chunk\nMore streaming reasoning..." t={mockT} />);
      expect(contentEl.scrollTop).toBe(420);
    });

    it("respects prefers-reduced-motion via matchMedia and preserves accessible toggle behavior (TC-04)", () => {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: query.includes("prefers-reduced-motion"),
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });
      render(<ThinkingBlock content="Reduced motion reasoning" t={mockT} />);

      const button = screen.getByRole("button", { name: /thinking process/i });
      expect(button).toHaveClass(
        "motion-reduce:transition-[background-color,color,border-color]",
        "motion-reduce:active:scale-100"
      );

      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByText("Reduced motion reasoning")).toBeInTheDocument();
    });

    it("TC-UB-07: wraps long unbroken URLs inside expanded thinking content without horizontal overflow (TC-05)", () => {
      const longUrlThought =
        "Inspecting URL: https://www.amazon.com/dp/B07G3663HD/ref=sr_1_1_sspa?dib=" +
        "Z".repeat(180);
      const { container } = render(<ThinkingBlock content={longUrlThought} t={mockT} />);

      const wrapper = container.firstChild as HTMLElement;
      expect(wrapper).toHaveClass("w-full", "min-w-0");
      expect(wrapper).not.toHaveClass("w-fit", "rounded-full", "rounded-xl");

      fireEvent.click(screen.getByRole("button", { name: /thinking process/i }));

      const content = screen.getByText(longUrlThought);
      expect(content).toHaveClass(
        "whitespace-pre-wrap",
        "wrap-anywhere",
        "max-h-96",
        "overflow-y-auto",
        "overflow-x-hidden",
        "custom-scrollbar",
        "text-(--muted)"
      );
    });
  });
});
