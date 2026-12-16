import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ComposerToolsPopover from "./ComposerToolsPopover";

const mockGemSwitch = vi.fn();
const mockPersonaSwitch = vi.fn();

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        composerTools: "Công cụ",
        composerToolsActive: "{n} công cụ đang bật",
        webSearchToggle: "Tìm web",
        webSearchNotSupported: "Model này không hỗ trợ tìm kiếm web",
        alwaysSearch: "Luôn tìm kiếm",
        autoRouterTitle: "Tự chọn Model (Auto Router)",
        composerAutoRouterShortDesc: "Tự chọn model phù hợp",
        autoRouterDisabledLocal: "Tắt tự động trên Strata cục bộ",
        localSamplingTitle: "Thông số sáng tạo (Sampling)",
        gemChip: "Gem",
        personaChip: "Persona",
        conflictWarning: "Đang bật cả Gem và Persona.",
        composerConversationFiles: "Tệp cuộc trò chuyện",
        composerAttachedCount: "{n} tệp đính kèm",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("../../gems/components/GemQuickSwitch", () => ({
  default: (props: Record<string, unknown>) => {
    mockGemSwitch(props);
    return (
      <button
        type="button"
        data-testid="gem-switch"
        onClick={() => (props.onBeforeOpenModal as (() => void) | undefined)?.()}
      >
        Gem
      </button>
    );
  },
}));

vi.mock("../../personas/components/PersonaQuickSwitch", () => ({
  default: (props: Record<string, unknown>) => {
    mockPersonaSwitch(props);
    return (
      <button
        type="button"
        data-testid="persona-switch"
        onClick={() => (props.onBeforeOpenModal as (() => void) | undefined)?.()}
      >
        Persona
      </button>
    );
  },
}));

vi.mock("./LocalSamplingSettings", () => ({
  default: () => <div data-testid="local-sampling" />,
}));

type Props = React.ComponentProps<typeof ComposerToolsPopover>;

function makeProps(overrides: Partial<Props> = {}): Props {
  return {
    currentModel: "gemini-4-neon",
    webSearchEnabled: true,
    toggleWebSearch: vi.fn(),
    alwaysSearch: false,
    toggleAlwaysSearch: vi.fn(),
    autoRouterEnabled: false,
    toggleAutoRouter: vi.fn(),
    thinkingLevel: "medium",
    setThinkingLevel: vi.fn(),
    currentGem: null,
    currentPersona: null,
    conversationId: "conv-1",
    onSelectModel: vi.fn(),
    isModelAllowed: () => true,
    onAttach: vi.fn(),
    attachDisabled: false,
    localSamplingDisabled: false,
    fileCount: 0,
    activeCount: 1,
    onOpenFiles: vi.fn(),
    ...overrides,
  };
}

describe("ComposerToolsPopover", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders desktop trigger hidden below @xl/chat with active badge count", () => {
    render(<ComposerToolsPopover {...makeProps({ activeCount: 3 })} />);

    const trigger = screen.getByRole("button", { name: "Công cụ · 3 công cụ đang bật" });
    expect(trigger.className).toContain("hidden");
    expect(trigger.className).toContain("@xl/chat:inline-flex");
    expect(trigger).toHaveTextContent("Công cụ");
    expect(trigger).toHaveTextContent("3");
  });

  it("toggles Web Search, Always Search, and Auto Router inside popover (TC-03)", () => {
    const props = makeProps({
      webSearchEnabled: true,
      alwaysSearch: false,
      autoRouterEnabled: true,
    });
    render(<ComposerToolsPopover {...props} />);

    fireEvent.click(screen.getByRole("button", { name: /^Công cụ/ }));

    const webSwitch = screen.getByRole("switch", { name: "Tìm web" });
    const alwaysSwitch = screen.getByRole("switch", { name: "Luôn tìm kiếm" });
    const autoSwitch = screen.getByRole("switch", { name: "Tự chọn Model (Auto Router)" });

    expect(webSwitch).toHaveAttribute("aria-checked", "true");
    expect(alwaysSwitch).toHaveAttribute("aria-checked", "false");
    expect(autoSwitch).toHaveAttribute("aria-checked", "true");

    fireEvent.click(webSwitch);
    fireEvent.click(alwaysSwitch);
    fireEvent.click(autoSwitch);

    expect(props.toggleWebSearch).toHaveBeenCalledTimes(1);
    expect(props.toggleAlwaysSearch).toHaveBeenCalledTimes(1);
    expect(props.toggleAutoRouter).toHaveBeenCalledTimes(1);
  });

  it("disables Web Search on unsupported OpenUncensored models and hides Always Search (Negative Probe 2)", () => {
    render(
      <ComposerToolsPopover
        {...makeProps({
          currentModel: "kimi-k3.1-pro-uncensored",
          webSearchEnabled: true,
          alwaysSearch: true,
        })}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Công cụ/ }));

    const webSwitch = screen.getByRole("switch", { name: "Tìm web" });
    expect(webSwitch).toBeDisabled();
    expect(webSwitch).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByRole("switch", { name: "Luôn tìm kiếm" })).toBeNull();
    expect(screen.getByText("Model này không hỗ trợ tìm kiếm web")).toBeInTheDocument();
  });

  it("renders LocalSamplingSettings and disables Auto Router on strata-local", () => {
    render(
      <ComposerToolsPopover
        {...makeProps({
          currentModel: "strata-local",
          autoRouterEnabled: true,
        })}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Công cụ/ }));

    expect(screen.getByTestId("local-sampling")).toBeInTheDocument();
    const autoSwitch = screen.getByRole("switch", { name: "Tự chọn Model (Auto Router)" });
    expect(autoSwitch).toBeDisabled();
    expect(autoSwitch).toHaveAttribute("aria-checked", "false");
  });

  it("shows conflict warning when both Gem and Persona are active", () => {
    render(
      <ComposerToolsPopover
        {...makeProps({
          currentGem: { name: "Coder" },
          currentPersona: { name: "Mentor" },
        })}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Công cụ/ }));
    expect(screen.getByText("Đang bật cả Gem và Persona.")).toBeInTheDocument();
  });

  it("Negative Probe 5: suppresses auto-focus return to Công cụ trigger when opening FileManagerPanel or Gem modal", () => {
    const onOpenFiles = vi.fn();
    render(
      <div>
        <ComposerToolsPopover {...makeProps({ fileCount: 3, onOpenFiles })} />
        <div data-testid="file-panel-target" tabIndex={-1}>
          Panel
        </div>
      </div>
    );

    const trigger = screen.getByRole("button", { name: /^Công cụ/ });
    fireEvent.click(trigger);

    const filesBtn = screen.getByRole("button", { name: /Tệp cuộc trò chuyện/ });
    expect(filesBtn).toHaveTextContent("3 tệp đính kèm");

    // Simulate moving focus into the file panel target on open
    onOpenFiles.mockImplementation(() => {
      screen.getByTestId("file-panel-target").focus();
    });

    fireEvent.click(filesBtn);
    expect(onOpenFiles).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(trigger);

    // Also verify onBeforeOpenModal closes popover without returning focus to trigger
    fireEvent.click(trigger);
    fireEvent.click(screen.getByTestId("gem-switch"));
    expect(screen.queryByRole("switch", { name: "Tìm web" })).toBeNull();
    expect(document.activeElement).not.toBe(trigger);
  });
});
