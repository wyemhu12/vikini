// src/app/features/chat/components/ComposerOptionsSheet.test.tsx
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ComposerOptionsSheet, { type ComposerOptionsSheetProps } from "./ComposerOptionsSheet";

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        composerOptions: "Tùy chọn",
        done: "Xong",
        webSearchToggle: "Tìm web",
        webSearchDesc: "AI tự quyết khi nào cần tra cứu",
        webSearchNotSupported: "Model này không hỗ trợ tìm kiếm web",
        alwaysSearch: "Luôn tìm kiếm",
        alwaysSearchDesc: "Tra cứu ở mọi tin nhắn",
        autoRouterTitle: "Tự chọn Model (Auto Router)",
        autoRouterDesc: "Tự chọn model phù hợp bằng Decisions API",
        autoRouterDisabledLocal: "Tắt tự động trên Strata cục bộ",
        thinkingLevel: "Suy luận",
        thinkingOff: "Tắt",
        thinkingLevelLow: "Nhanh",
        thinkingLevelMedium: "Vừa",
        thinkingLevelHigh: "Sâu",
        thinkingLevelMinimal: "Tối thiểu",
        gemChip: "Gem",
        personaChip: "Persona",
        attachFileOrImage: "Đính kèm ảnh hoặc tệp",
        conflictWarning: "Đang bật cả Gem và Persona.",
        localSamplingTitle: "Thông số sáng tạo",
        composerModelLabel: "Model",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

const mockGemSwitch = vi.fn();
const mockPersonaSwitch = vi.fn();
const mockModelSelector = vi.fn();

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
vi.mock("./ModelSelector", () => ({
  default: (props: Record<string, unknown>) => {
    mockModelSelector(props);
    return <div data-testid="model-selector" />;
  },
}));
vi.mock("./LocalSamplingSettings", () => ({
  default: () => <div data-testid="local-sampling" />,
}));

function makeProps(overrides: Partial<ComposerOptionsSheetProps> = {}): ComposerOptionsSheetProps {
  return {
    open: true,
    onOpenChange: vi.fn(),
    currentModel: "gemini-3.5-flash-lite",
    webSearchEnabled: true,
    toggleWebSearch: vi.fn(),
    alwaysSearch: false,
    toggleAlwaysSearch: vi.fn(),
    thinkingLevel: "medium",
    setThinkingLevel: vi.fn(),
    currentGem: null,
    currentPersona: null,
    conversationId: "c1",
    onSelectModel: vi.fn(),
    isModelAllowed: () => true,
    onAttach: vi.fn(),
    attachDisabled: false,
    localSamplingDisabled: false,
    ...overrides,
  };
}

describe("ComposerOptionsSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders a titled dialog with described web search switch (TC-09)", () => {
    const props = makeProps();
    render(<ComposerOptionsSheet {...props} />);

    expect(screen.getByRole("dialog", { name: "Tùy chọn" })).toBeInTheDocument();
    expect(screen.getAllByTestId("sheet-drag-handle")).toHaveLength(1);
    const web = screen.getByRole("switch", { name: "Tìm web" });
    expect(web).toHaveAttribute("aria-checked", "true");
    expect(web).toHaveAccessibleDescription("AI tự quyết khi nào cần tra cứu");

    fireEvent.click(web);
    expect(props.toggleWebSearch).toHaveBeenCalledTimes(1);

    const always = screen.getByRole("switch", { name: "Luôn tìm kiếm" });
    expect(always).toHaveAttribute("aria-checked", "false");
    fireEvent.click(always);
    expect(props.toggleAlwaysSearch).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId("gem-switch")).toBeInTheDocument();
    expect(screen.getByTestId("persona-switch")).toBeInTheDocument();
    expect(screen.getByTestId("model-selector")).toBeInTheDocument();
    expect(screen.getByText("Model")).toBeInTheDocument();
  });

  it("shows the thinking level radiogroup with the effective level checked (TC-10)", () => {
    const props = makeProps();
    render(<ComposerOptionsSheet {...props} />);

    const group = screen.getByRole("radiogroup", { name: "Suy luận" });
    expect(within(group).getByRole("radio", { name: "Vừa" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(within(group).getByRole("radio", { name: "Tắt" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
    fireEvent.click(within(group).getByRole("radio", { name: "Sâu" }));
    expect(props.setThinkingLevel).toHaveBeenCalledWith("high");
  });

  it("hides thinking and always-search rows for unsupported models (TC-11)", () => {
    render(<ComposerOptionsSheet {...makeProps({ currentModel: "gpt-unknown-model" })} />);

    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByRole("switch", { name: "Luôn tìm kiếm" })).toBeNull();
    expect(screen.getByRole("switch", { name: "Tìm web" })).toBeInTheDocument();
  });

  it("disables web search with an explanation when the model cannot search and forwards default-model props", () => {
    const onSetDefaultModel = vi.fn();
    const props = makeProps({
      currentModel: "kimi-k3.1-pro-uncensored",
      defaultModelId: "glm-5.3-uncensored",
      effectiveDefaultModelId: "glm-5.3-uncensored",
      onSetDefaultModel,
      isSavingDefaultModel: true,
    });
    render(<ComposerOptionsSheet {...props} />);

    const web = screen.getByRole("switch", { name: "Tìm web" });
    expect(web).toBeDisabled();
    expect(web).toHaveAttribute("aria-checked", "false");
    expect(web).toHaveAccessibleDescription("Model này không hỗ trợ tìm kiếm web");
    expect(mockModelSelector).toHaveBeenLastCalledWith(
      expect.objectContaining({
        defaultModelId: "glm-5.3-uncensored",
        effectiveDefaultModelId: "glm-5.3-uncensored",
        onSetDefaultModel,
        isSavingDefaultModel: true,
      })
    );
  });

  it("closes before opening the file picker and closes on Done (TC-12)", () => {
    const calls: string[] = [];
    const props = makeProps({
      onOpenChange: vi.fn((open: boolean) => calls.push(`open:${open}`)),
      onAttach: vi.fn(() => calls.push("attach")),
    });
    render(<ComposerOptionsSheet {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Đính kèm ảnh hoặc tệp" }));
    expect(calls).toEqual(["open:false", "attach"]);
    expect(props.onAttach).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Xong" }));
    expect(props.onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("shows the conflict note and local sampling row when relevant", () => {
    render(
      <ComposerOptionsSheet
        {...makeProps({
          currentModel: "strata-local",
          currentGem: { name: "Coder" },
          currentPersona: { name: "Mentor", icon: null, color: null },
        })}
      />
    );
    expect(screen.getByText("Đang bật cả Gem và Persona.")).toBeInTheDocument();
    expect(screen.getByTestId("local-sampling")).toBeInTheDocument();
  });

  it("TC-GEM-08: forwards ensureConversationId and onBeforeOpenModal to GemQuickSwitch and PersonaQuickSwitch and closes sheet before opening modals", () => {
    const ensureConversationId = vi.fn().mockResolvedValue("c-draft");
    const onOpenChange = vi.fn();
    render(
      <ComposerOptionsSheet
        {...makeProps({ conversationId: null, ensureConversationId, onOpenChange })}
      />
    );

    const gemProps = mockGemSwitch.mock.calls.at(-1)?.[0] as {
      conversationId: string | null;
      ensureConversationId?: () => Promise<string>;
      onBeforeOpenModal?: () => void;
    };
    const personaProps = mockPersonaSwitch.mock.calls.at(-1)?.[0] as {
      conversationId: string | null;
      ensureConversationId?: () => Promise<string>;
      onBeforeOpenModal?: () => void;
    };

    expect(gemProps.conversationId).toBeNull();
    expect(gemProps.ensureConversationId).toBe(ensureConversationId);
    expect(typeof gemProps.onBeforeOpenModal).toBe("function");

    expect(personaProps.conversationId).toBeNull();
    expect(personaProps.ensureConversationId).toBe(ensureConversationId);
    expect(typeof personaProps.onBeforeOpenModal).toBe("function");

    gemProps.onBeforeOpenModal?.();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);

    personaProps.onBeforeOpenModal?.();
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("TC-UI-03: hides Always Search switch row when webSearchEnabled is false and shows it when true", () => {
    const { rerender } = render(
      <ComposerOptionsSheet
        {...makeProps({
          currentModel: "gemini-3.5-flash-lite",
          webSearchEnabled: false,
          alwaysSearch: false,
        })}
      />
    );

    const web = screen.getByRole("switch", { name: "Tìm web" });
    expect(web).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByRole("switch", { name: "Luôn tìm kiếm" })).toBeNull();

    rerender(
      <ComposerOptionsSheet
        {...makeProps({
          currentModel: "gemini-3.5-flash-lite",
          webSearchEnabled: true,
          alwaysSearch: false,
        })}
      />
    );
    expect(screen.getByRole("switch", { name: "Tìm web" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Luôn tìm kiếm" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
  });

  it("renders Auto Router switch row, triggers toggle on cloud models, and disables on strata-local", () => {
    const toggleAutoRouter = vi.fn();
    const { rerender } = render(
      <ComposerOptionsSheet
        {...makeProps({
          currentModel: "gemini-3.5-flash-lite",
          autoRouterEnabled: true,
          toggleAutoRouter,
        })}
      />
    );

    const autoSwitch = screen.getByRole("switch", { name: "Tự chọn Model (Auto Router)" });
    expect(autoSwitch).toHaveAttribute("aria-checked", "true");
    expect(autoSwitch).not.toBeDisabled();
    fireEvent.click(autoSwitch);
    expect(toggleAutoRouter).toHaveBeenCalledTimes(1);

    rerender(
      <ComposerOptionsSheet
        {...makeProps({
          currentModel: "strata-local",
          autoRouterEnabled: true,
          toggleAutoRouter,
        })}
      />
    );
    const localSwitch = screen.getByRole("switch", { name: "Tự chọn Model (Auto Router)" });
    expect(localSwitch).toBeDisabled();
    expect(localSwitch).toHaveAttribute("aria-checked", "false");
  });

  it("TC-CMP-04: forwards onOpenModelComparison to ModelSelector as onOpenComparison", () => {
    const onOpenModelComparison = vi.fn();
    render(<ComposerOptionsSheet {...makeProps({ onOpenModelComparison })} />);

    expect(mockModelSelector).toHaveBeenLastCalledWith(
      expect.objectContaining({
        onOpenComparison: onOpenModelComparison,
      })
    );
  });
});
