// src/app/features/chat/components/ComposerLeadingControls.test.tsx
import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ComposerLeadingControls, {
  countActiveComposerOptions,
  countActiveDesktopTools,
} from "./ComposerLeadingControls";
import type { ComposerOptionsSheetProps } from "./ComposerOptionsSheet";

const mockSheet = vi.fn();
const mockGemSwitch = vi.fn();
const mockPersonaSwitch = vi.fn();
const mockUseLocalLlmHealth = vi.fn(() => ({ status: "hidden" as const }));

vi.mock("../hooks/useLocalLlmHealth", () => ({
  useLocalLlmHealth: (...args: unknown[]) => mockUseLocalLlmHealth(...(args as [])),
}));

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        composerOptions: "Tùy chọn",
        composerOptionsActive: "{n} tùy chọn đang bật",
        composerTools: "Công cụ",
        composerToolsActive: "{n} công cụ đang bật",
        webSearchToggle: "Tìm web",
        webSearchNotSupported: "Model này không hỗ trợ tìm kiếm web",
        alwaysSearch: "Luôn tìm kiếm",
        alwaysSearchTooltip: "AI luôn tìm kiếm web",
        autoRouterTitle: "Tự chọn Model (Auto Router)",
        autoRouterToggle: "Auto",
        composerAutoRouterShortDesc: "Tự chọn model phù hợp",
        autoRouterDesc: "Tự chọn model và mức suy luận bằng Gemini Decisions API",
        autoRouterDisabledLocal: "Tắt tự động trên Strata cục bộ",
        conflictWarning: "Đang bật cả Gem và Persona.",
        composerConversationFiles: "Tệp cuộc trò chuyện",
        composerAttachedCount: "{n} tệp đính kèm",
        files: "Tệp",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("../../gems/components/GemQuickSwitch", () => ({
  default: (props: Record<string, unknown>) => {
    mockGemSwitch(props);
    return <div data-testid="gem-switch" />;
  },
}));
vi.mock("../../personas/components/PersonaQuickSwitch", () => ({
  default: (props: Record<string, unknown>) => {
    mockPersonaSwitch(props);
    return <div data-testid="persona-switch" />;
  },
}));
vi.mock("./LocalSamplingSettings", () => ({
  default: () => <div data-testid="local-sampling" />,
}));
vi.mock("./FileManagerPanel", () => ({
  default: () => <div data-testid="file-manager" />,
}));
vi.mock("./ComposerOptionsSheet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ComposerOptionsSheet")>()),
  default: (props: ComposerOptionsSheetProps) => {
    mockSheet(props);
    return props.open ? <div data-testid="options-sheet" /> : null;
  },
}));

type Props = React.ComponentProps<typeof ComposerLeadingControls>;

function makeProps(overrides: Partial<Props> = {}): Props {
  return {
    currentModel: "gemini-3.5-flash-lite",
    webSearchEnabled: true,
    toggleWebSearch: vi.fn(),
    alwaysSearch: false,
    toggleAlwaysSearch: vi.fn(),
    thinkingLevel: "off",
    setThinkingLevel: vi.fn(),
    currentGem: null,
    currentPersona: null,
    conversationId: "c1",
    fileCount: 0,
    fileConversationId: "c1",
    onSelectModel: vi.fn(),
    isModelAllowed: () => true,
    onAttach: vi.fn(),
    attachDisabled: false,
    localSamplingDisabled: false,
    onOpenFiles: vi.fn(),
    ...overrides,
  };
}

describe("ComposerLeadingControls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders unified desktop Công cụ trigger and mobile Tùy chọn trigger without inline pills or flex-wrap (TC-02)", () => {
    const props = makeProps({
      webSearchEnabled: true,
      alwaysSearch: true,
      autoRouterEnabled: true,
      currentGem: { name: "Coder" },
      currentPersona: { name: "Mentor", icon: null, color: null },
      fileCount: 3,
      thinkingLevel: "high",
    });
    const { container } = render(<ComposerLeadingControls {...props} />);

    // Wrapper must not have flex-wrap, @3xl/chat:flex-1, or max-w-[52%]
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).not.toContain("flex-wrap");
    expect(wrapper.className).not.toContain("@3xl/chat:flex-1");
    expect(wrapper.className).not.toContain("max-w-[52%]");

    // No inline desktop pills rendered directly on bottom row
    expect(screen.queryByRole("button", { name: "Tìm web" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Luôn tìm kiếm" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Auto" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Tệp \(3\)/ })).toBeNull();

    // Desktop Công cụ button (@xl/chat) shows 5 active tools (web+always counts 1, auto, gem, persona, files)
    const toolsBtn = screen.getByRole("button", { name: "Công cụ · 5 công cụ đang bật" });
    expect(toolsBtn.className).toContain("hidden");
    expect(toolsBtn.className).toContain("@xl/chat:inline-flex");
    expect(toolsBtn).toHaveTextContent("5");

    // Mobile Tùy chọn button (@xl/chat:hidden)
    const optionsBtn = screen.getByRole("button", { name: /^Tùy chọn/ });
    expect(optionsBtn.className).toContain("@xl/chat:hidden");

    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\b(BẬT|TẮT|ON|OFF)\b/);
    expect(container.innerHTML).not.toContain("uppercase");
  });

  it("keeps Công cụ and Tùy chọn usable while a reply is streaming (TC-02)", () => {
    const props = makeProps({ localSamplingDisabled: true });
    render(<ComposerLeadingControls {...props} />);

    const tools = screen.getByRole("button", { name: /^Công cụ/ });
    const options = screen.getByRole("button", { name: /^Tùy chọn/ });
    expect(tools).not.toBeDisabled();
    expect(options).not.toBeDisabled();
    fireEvent.click(tools);
    expect(screen.getByRole("switch", { name: "Tìm web" })).toBeInTheDocument();
  });

  it("counts active options for mobile sheet and desktop tools accurately (TC-02, Negative Probe 2)", () => {
    const base = {
      currentModel: "gemini-3.5-flash-lite",
      webSearchEnabled: false,
      alwaysSearch: false,
      thinkingLevel: "off" as const,
      currentGem: null,
      currentPersona: null,
      fileCount: 0,
    };
    expect(countActiveComposerOptions(base)).toBe(0);
    expect(countActiveDesktopTools(base)).toBe(0);

    // Web + alwaysSearch + autoRouter + thinking + gem + persona + files
    const full = {
      ...base,
      webSearchEnabled: true,
      alwaysSearch: true,
      autoRouterEnabled: true,
      thinkingLevel: "high" as const,
      currentGem: { name: "Coder" },
      currentPersona: { name: "Mentor", icon: null, color: null },
      fileCount: 3,
    };
    expect(countActiveComposerOptions(full)).toBe(6);
    expect(countActiveDesktopTools(full)).toBe(5); // excludes thinking, web+always counts as 1

    // Thinking only on gemini-4-neon does NOT increment desktop tools badge
    expect(countActiveComposerOptions({ ...base, currentModel: "gemini-4-neon" })).toBe(1);
    expect(countActiveDesktopTools({ ...base, currentModel: "gemini-4-neon" })).toBe(0);

    // Stale alwaysSearch=true when webSearchEnabled=false counts 0
    expect(
      countActiveComposerOptions({
        ...base,
        webSearchEnabled: false,
        alwaysSearch: true,
      })
    ).toBe(0);
    expect(
      countActiveDesktopTools({
        ...base,
        webSearchEnabled: false,
        alwaysSearch: true,
      })
    ).toBe(0);

    // Unsupported OpenUncensored / DeepSeek models count 0 for web search
    expect(
      countActiveDesktopTools({
        ...base,
        currentModel: "kimi-k3.1-pro-uncensored",
        webSearchEnabled: true,
      })
    ).toBe(0);
    expect(
      countActiveComposerOptions({
        ...base,
        currentModel: "deepseek/deepseek-v4-pro",
        webSearchEnabled: true,
        alwaysSearch: true,
      })
    ).toBe(0);
  });

  it("opens mobile ComposerOptionsSheet and forwards ensureConversationId (TC-GEM-08)", () => {
    const ensureConversationId = vi.fn().mockResolvedValue("c-draft");
    render(
      <ComposerLeadingControls
        {...makeProps({ conversationId: null, ensureConversationId, thinkingLevel: "high" })}
      />
    );

    const options = screen.getByRole("button", { name: "Tùy chọn · 2 tùy chọn đang bật" });
    expect(options).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByTestId("options-sheet")).toBeNull();

    fireEvent.click(options);
    expect(screen.getByTestId("options-sheet")).toBeInTheDocument();
    expect(mockSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: true, conversationId: null, ensureConversationId })
    );

    // Opening desktop popover forwards ensureConversationId to Gem & Persona pickers
    fireEvent.click(screen.getByRole("button", { name: /^Công cụ/ }));
    expect(mockGemSwitch).toHaveBeenLastCalledWith(
      expect.objectContaining({ conversationId: null, ensureConversationId })
    );
    expect(mockPersonaSwitch).toHaveBeenLastCalledWith(
      expect.objectContaining({ conversationId: null, ensureConversationId })
    );
  });

  it("TC-CMP-04 & NP-09: lifts ModelComparisonDialog outside ComposerOptionsSheet, closes Sheet first, and keeps dialog closed after localSamplingDisabled false -> true -> false", () => {
    const onSelectModel = vi.fn();
    const { rerender } = render(
      <ComposerLeadingControls
        {...makeProps({
          currentModel: "gemini-4-neon",
          onSelectModel,
          localSamplingDisabled: false,
        })}
      />
    );

    expect(mockUseLocalLlmHealth).toHaveBeenLastCalledWith({ active: false });

    fireEvent.click(screen.getByRole("button", { name: /^Tùy chọn/ }));
    expect(screen.getByTestId("options-sheet")).toBeInTheDocument();

    const latestSheetProps = mockSheet.mock.calls.at(-1)?.[0] as ComposerOptionsSheetProps;
    expect(typeof latestSheetProps.onOpenModelComparison).toBe("function");
    act(() => {
      latestSheetProps.onOpenModelComparison?.();
    });

    expect(screen.queryByTestId("options-sheet")).toBeNull();
    expect(screen.getByRole("dialog", { name: "modelCompareTitle" })).toBeInTheDocument();
    expect(mockUseLocalLlmHealth).toHaveBeenLastCalledWith({ active: true });

    rerender(
      <ComposerLeadingControls
        {...makeProps({
          currentModel: "gemini-4-neon",
          onSelectModel,
          localSamplingDisabled: true,
        })}
      />
    );
    expect(screen.queryByRole("dialog", { name: "modelCompareTitle" })).toBeNull();

    rerender(
      <ComposerLeadingControls
        {...makeProps({
          currentModel: "gemini-4-neon",
          onSelectModel,
          localSamplingDisabled: false,
        })}
      />
    );
    expect(screen.queryByRole("dialog", { name: "modelCompareTitle" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Tùy chọn/ }));
    const sheetPropsAgain = mockSheet.mock.calls.at(-1)?.[0] as ComposerOptionsSheetProps;
    act(() => {
      sheetPropsAgain.onOpenModelComparison?.();
    });
    const selectBtns = screen.getAllByRole("button", {
      name: "modelCompareActionSelect: Gemini 4 Hydrogen",
    });
    fireEvent.click(selectBtns[0]);
    expect(onSelectModel).toHaveBeenCalledWith("gemini-4-hydrogen");
    expect(screen.queryByRole("dialog", { name: "modelCompareTitle" })).toBeNull();
  });
});
