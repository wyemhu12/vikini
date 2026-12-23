import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ChatControls from "./ChatControls";

const mockInputForm = vi.fn();
const mockActiveStrip = vi.fn();
const mockLeadingControls = vi.fn();

vi.mock("./InputForm", () => ({
  default: (props: {
    activeContextStrip?: React.ReactNode;
    renderLeadingControls?: (api: {
      openFilePicker: () => void;
      attachDisabled: boolean;
    }) => React.ReactNode;
  }) => {
    mockInputForm(props);
    return (
      <div data-testid="mock-input-form">
        {props.activeContextStrip}
        {props.renderLeadingControls?.({ openFilePicker: vi.fn(), attachDisabled: false })}
      </div>
    );
  },
}));

vi.mock("./InputModelControls", () => ({
  default: () => <div data-testid="mock-model-controls" />,
}));

vi.mock("./ComposerLeadingControls", () => ({
  default: (props: { onOpenFiles?: () => void }) => {
    mockLeadingControls(props);
    return (
      <button type="button" data-testid="mock-open-files" onClick={props.onOpenFiles}>
        Open Files
      </button>
    );
  },
}));

vi.mock("./ComposerActiveStrip", () => ({
  default: (props: { filesOpen: boolean }) => {
    mockActiveStrip(props);
    return <div data-testid="mock-active-strip" data-files-open={String(props.filesOpen)} />;
  },
}));

const baseProps = {
  currentModel: "gemini-2.5-flash",
  handleModelChange: vi.fn(),
  isModelAllowed: () => true,
  webSearchEnabled: false,
  toggleWebSearch: vi.fn(),
  alwaysSearch: false,
  toggleAlwaysSearch: vi.fn(),
  thinkingLevel: "off" as const,
  setThinkingLevel: vi.fn(),
  currentGem: null,
  currentPersona: null,
  input: "",
  setInput: vi.fn(),
  handleSend: vi.fn(),
  handleStop: vi.fn(),
  isStreaming: false,
  regenerating: false,
  creatingConversation: false,
  streamingAssistant: null,
  selectedConversationId: "conv-1",
  conversationId: "conv-1",
  fileCount: 2,
  onImageGen: vi.fn(),
};

describe("ChatControls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders a pointer-events-none aria-hidden composer-horizon-glow backdrop in both standard and landing modes (TC-6E-07)", () => {
    const { rerender } = render(<ChatControls {...baseProps} isLanding={false} />);

    const glow = screen.getByTestId("composer-horizon-glow");
    expect(glow).toHaveAttribute("aria-hidden", "true");
    expect(glow.className).toContain("pointer-events-none");
    expect(glow.className).toContain("composer-horizon-glow");

    rerender(<ChatControls {...baseProps} isLanding={true} />);
    const landingGlow = screen.getByTestId("composer-horizon-glow");
    expect(landingGlow).toHaveAttribute("aria-hidden", "true");
    expect(landingGlow.className).toContain("pointer-events-none");
    expect(landingGlow.className).toContain("composer-horizon-glow");
  });

  it("aligns reading column width, mobile padding, and transparent desktop dock with .static-depth-bg (TC-08)", () => {
    const { container, rerender } = render(<ChatControls {...baseProps} isLanding={false} />);
    const root = container.firstElementChild as HTMLElement;

    expect(root.className).toContain("max-w-3xl");
    expect(root.className).toContain("xl:max-w-[50rem]");
    expect(root.className).not.toContain("max-w-5xl");
    expect(root.className).toContain("pl-[calc(1rem+var(--sal,0px))]");
    expect(root.className).toContain("pr-[calc(1rem+var(--sar,0px))]");
    expect(root.className).toContain("md:px-8");
    expect(root.className).toContain("md:bg-transparent");

    rerender(<ChatControls {...baseProps} isLanding={true} />);
    expect(root.className).toContain("px-0");
  });

  it("Negative Probe 5: opens files via onOpenFiles and resets filesOpen when switching conversation or fileCount drops to 0", () => {
    const { rerender } = render(
      <ChatControls
        {...baseProps}
        selectedConversationId="conv-1"
        conversationId="conv-1"
        fileCount={2}
      />
    );

    const strip = () => screen.getByTestId("mock-active-strip");
    expect(strip()).toHaveAttribute("data-files-open", "false");

    fireEvent.click(screen.getByTestId("mock-open-files"));
    expect(strip()).toHaveAttribute("data-files-open", "true");

    // Switching conversation resets filesOpen even if new conversation also has files
    rerender(
      <ChatControls
        {...baseProps}
        selectedConversationId="conv-2"
        conversationId="conv-2"
        fileCount={3}
      />
    );
    expect(strip()).toHaveAttribute("data-files-open", "false");

    // Re-open on conv-2, then remove all files (fileCount -> 0), then re-upload -> stays closed
    fireEvent.click(screen.getByTestId("mock-open-files"));
    expect(strip()).toHaveAttribute("data-files-open", "true");

    rerender(
      <ChatControls
        {...baseProps}
        selectedConversationId="conv-2"
        conversationId="conv-2"
        fileCount={0}
      />
    );
    expect(strip()).toHaveAttribute("data-files-open", "false");

    rerender(
      <ChatControls
        {...baseProps}
        selectedConversationId="conv-2"
        conversationId="conv-2"
        fileCount={1}
      />
    );
    expect(strip()).toHaveAttribute("data-files-open", "false");
  });

  it("TC-W3-14 (A6-12): keeps y=0 on Desktop viewport even when showMobileControls=false and omits inert md:translate-y-0", () => {
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(min-width: 768px)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      const { container } = render(
        <ChatControls {...baseProps} isLanding={false} showMobileControls={false} />
      );
      const root = container.firstElementChild as HTMLElement;
      expect(root.className).not.toContain("md:translate-y-0");
      expect(root.style.transform).not.toContain("translateY(100%)");
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it("wires ChatImageModelSelector and 1500-char limit into InputForm when Image Mode is enabled", () => {
    const onSelectImageModel = vi.fn();
    render(
      <ChatControls
        {...baseProps}
        initialImageMode={true}
        selectedImageModel="qwen-image-3-uncensored"
        onSelectImageModel={onSelectImageModel}
        imageAccessCtx={{ rank: "pro", hasByokKey: false }}
        input="sunset"
      />
    );

    const lastCall = mockInputForm.mock.calls.at(-1)?.[0] as {
      initialImageMode?: boolean;
      imagePromptMaxChars?: number;
      imageModeControls?: React.ReactElement<{ children?: React.ReactNode }>;
    };
    expect(lastCall.initialImageMode).toBe(true);
    expect(lastCall.imagePromptMaxChars).toBe(1500);
    expect(lastCall.imageModeControls).toBeTruthy();
    const { container } = render(<>{lastCall.imageModeControls}</>);
    expect(
      container.querySelector(
        '[aria-label="Prompt Guide & Keywords"], [aria-label="Gợi ý từ khóa & Prompt"]'
      )
    ).not.toBeNull();
  });
});
