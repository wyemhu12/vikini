import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useLanguageStore } from "@/lib/store/languageStore";
import { translations } from "@/lib/utils/translations";
import { StudioComposer } from "./StudioComposer";

let capturedStart: (() => void) | undefined;
let capturedInterim: ((text: string) => void) | undefined;
let capturedFinal: ((text: string) => void) | undefined;

vi.mock("../../live/components/SmartDictationButton", () => ({
  SmartDictationButton: ({
    onStart,
    onInterimTranscript,
    onFinalTranscript,
    disabled,
  }: {
    onStart?: () => void;
    onInterimTranscript?: (text: string) => void;
    onFinalTranscript?: (text: string) => void;
    disabled?: boolean;
  }) => {
    capturedStart = onStart;
    capturedInterim = onInterimTranscript;
    capturedFinal = onFinalTranscript;
    return (
      <button
        type="button"
        data-testid="smart-dictation-button"
        disabled={disabled}
        onClick={() => onStart?.()}
      >
        Mic
      </button>
    );
  },
}));

describe("StudioComposer (TC-REM-B03, TC-PARITY, TC-IMG-01 / NP-06, TC-MW-01)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "en" });
    capturedStart = undefined;
    capturedInterim = undefined;
    capturedFinal = undefined;
  });

  it("greys out NB3 specialized modes when nb3Unlocked=false and enables promptless upscale when unlocked", () => {
    const en = translations.en;
    const onModeChange = vi.fn();
    const { rerender } = render(
      <StudioComposer
        mode="create"
        onModeChange={onModeChange}
        model="gemini-nano-banana-2.1"
        nb3Unlocked={false}
        prompt=""
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByRole("tab", { name: en.studioModeCreate })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: en.studioModeEditMask })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: en.studioModeUpscale })).toBeDisabled();
    expect(screen.getByRole("tab", { name: en.studioModeSvgLayering })).toBeDisabled();
    expect(screen.getByRole("button", { name: en.studioGenerateAction })).toBeDisabled();

    rerender(
      <StudioComposer
        mode="upscale"
        onModeChange={onModeChange}
        model="gemini-nano-banana-3"
        nb3Unlocked={true}
        prompt=""
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={true}
        sourcePreviewUrl="https://cdn/base.png"
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByRole("tab", { name: en.studioModeUpscale })).not.toBeDisabled();
    // Prompt is optional in upscale mode when active source image exists
    expect(screen.getByRole("button", { name: en.studioGenerateAction })).not.toBeDisabled();
    expect(screen.getByText(`0/14 ${en.studioRefsCount}`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: en.studioPromptTools }));
    expect(screen.getByLabelText(en.studioNegativePrompt)).toBeInTheDocument();
  });

  it("TC-PARITY: renders PDF/Video reference chips, applies reservedSlots, and shows batch upscale queue badge", () => {
    const en = translations.en;
    const pdfFile = new File(["%PDF"], "brief.pdf", { type: "application/pdf" });
    const mp4File = new File(["mp4"], "motion.mp4", { type: "video/mp4" });

    const { rerender } = render(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="gemini-nano-banana-3"
        nb3Unlocked={true}
        prompt="Poster"
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[pdfFile, mp4File]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        reservedSlots={2}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByText("brief.pdf")).toBeInTheDocument();
    expect(screen.getByText("motion.mp4")).toBeInTheDocument();
    expect(screen.getByText(`2/12 ${en.studioRefsCount}`)).toBeInTheDocument();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).toContain("application/pdf");
    expect(fileInput.accept).toContain("video/mp4");

    rerender(
      <StudioComposer
        mode="upscale"
        onModeChange={vi.fn()}
        model="gemini-nano-banana-3"
        nb3Unlocked={true}
        prompt=""
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[
          new File(["a"], "1.png", { type: "image/png" }),
          new File(["b"], "2.png", { type: "image/png" }),
        ]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={true}
        sourcePreviewUrl="https://cdn/base.png"
        reservedSlots={1}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByText("Upscale queue: 3 images")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upscale 3 Images" })).toBeInTheDocument();
  });

  it("renders Smart Dictation mic only (no Live voice trigger) and merges dictated text into prompt", () => {
    const onPromptChange = vi.fn();

    render(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="gemini-nano-banana-3"
        nb3Unlocked
        prompt="Cyberpunk cat"
        onPromptChange={onPromptChange}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByTestId("smart-dictation-button")).toBeInTheDocument();
    expect(screen.queryByTestId("live-voice-trigger")).toBeNull();

    fireEvent.click(screen.getByTestId("smart-dictation-button"));
    expect(capturedStart).toBeDefined();
    capturedInterim?.("in neon rain");
    expect(onPromptChange).toHaveBeenLastCalledWith("Cyberpunk cat in neon rain");

    capturedFinal?.("wearing sunglasses");
    expect(onPromptChange).toHaveBeenLastCalledWith("Cyberpunk cat wearing sunglasses");
  });

  it("TC-MW-01: ignores Enter during IME composition (isComposing / keyCode 229) and submits on normal Enter", () => {
    const onSubmit = vi.fn();

    render(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="gemini-nano-banana-3"
        nb3Unlocked
        prompt="Sunset portrait"
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={onSubmit}
      />
    );

    const textarea = screen.getByLabelText("Describe the image you want");

    const composingEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    textarea.dispatchEvent(composingEvent);
    expect(composingEvent.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();

    const keyCode229Event = new KeyboardEvent("keydown", {
      key: "Enter",
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    textarea.dispatchEvent(keyCode229Event);
    expect(keyCode229Event.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();

    const normalEnterEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    textarea.dispatchEvent(normalEnterEvent);
    expect(normalEnterEvent.defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("TC-OU-IMG-06: locks non-create tabs, reference attach (0/0), and blocks >1500 char buildFinalPrompt on OpenUncensored", () => {
    const en = translations.en;
    render(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="qwen-image-3-uncensored"
        nb3Unlocked
        prompt={"a".repeat(1490)}
        onPromptChange={vi.fn()}
        negativePrompt="watermark"
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByRole("tab", { name: en.studioModeCreate })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: en.studioModeEditMask })).toBeDisabled();
    expect(screen.getByRole("button", { name: en.studioAddRefImage })).toBeDisabled();
    expect(screen.getByText(`0/0 ${en.studioRefsCount}`)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("/1500");
    expect(screen.getByRole("button", { name: en.studioGenerateAction })).toBeDisabled();
    expect(screen.getByRole("button", { name: en.uncensoredGuideTrigger })).toBeInTheDocument();
  });

  it("TC-UPG-04: hides uncensored prompt guide trigger on Gemini models", () => {
    const en = translations.en;
    render(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="gemini-nano-banana-3"
        nb3Unlocked
        prompt="cat"
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: en.uncensoredGuideTrigger })).toBeNull();
  });

  it("TC-UPG-05: uses cap.maxReferenceImages for attach tooltip, trims counter length, and subtracts negativePrompt budget from guide", () => {
    const en = translations.en;
    const { rerender } = render(
      <StudioComposer
        mode="layers"
        onModeChange={vi.fn()}
        model="gemini-nano-banana-3"
        nb3Unlocked
        prompt="Layered poster   "
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        reservedSlots={14}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    const attachBtn = screen.getByRole("button", { name: en.studioAddRefImage });
    expect(attachBtn).toBeDisabled();
    expect(attachBtn).not.toHaveAttribute("title", en.studioOpenUncensoredNoRefs);

    const neg = "watermark, blurry";
    const overhead = `\nDo NOT include: ${neg}`.length;
    const promptNearBudget = "a".repeat(1495 - overhead);
    rerender(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="qwen-image-3-uncensored"
        nb3Unlocked
        prompt={promptNearBudget}
        onPromptChange={vi.fn()}
        negativePrompt={neg}
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: en.studioAddRefImage })).toHaveAttribute(
      "title",
      en.studioOpenUncensoredNoRefs
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("1495/1500")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: en.uncensoredGuideTrigger }));
    expect(screen.getByText(`${1495 - overhead}/${1500 - overhead}`)).toBeInTheDocument();

    // Trailing spaces with empty negativePrompt are trimmed in both counter and limit check
    rerender(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="qwen-image-3-uncensored"
        nb3Unlocked
        prompt={`${"a".repeat(1500)}   `}
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByText("1500/1500").length).toBeGreaterThanOrEqual(1);
  });

  it("gates lustify-v8 to Create mode, disables refs, and shows 1500-char limit", async () => {
    const { en } = await import("@/lib/utils/translations/en");
    render(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="lustify-v8"
        nb3Unlocked
        prompt="Editorial portrait"
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );
    expect(screen.getByRole("tab", { name: en.studioModeEditMask })).toBeDisabled();
    expect(screen.getByRole("button", { name: en.studioAddRefImage })).toHaveAttribute(
      "title",
      en.studioOpenUncensoredNoRefs
    );
    expect(screen.getByText("18/1500")).toBeInTheDocument();
    const notice = screen.getByText(en.aiNoticeImageStudio);
    expect(notice.className).toContain("text-(--muted)");
  });
});
