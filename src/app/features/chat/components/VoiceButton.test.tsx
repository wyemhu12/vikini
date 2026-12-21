import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { VoiceButton } from "./VoiceButton";
import { useLanguageStore } from "@/lib/store/languageStore";
import { toast } from "@/lib/store/toastStore";
import type { SpeechErrorCode } from "@/lib/features/voice";

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@radix-ui/react-tooltip", () => ({
  Portal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="tooltip-content">{children}</div>
  ),
}));

const mockToggleListening = vi.fn();
const mockStopListening = vi.fn();
const mockStartListening = vi.fn();
const mockResetTranscript = vi.fn();
const mockSpeak = vi.fn();
const mockStopSpeaking = vi.fn();
let capturedOnError: ((error: string, errorCode: SpeechErrorCode) => void) | undefined;
let capturedOnFinal: ((text: string) => void) | undefined;
let capturedOnInterim: ((text: string) => void) | undefined;

let sttState = {
  isListening: false,
  isConnecting: false,
  isSupported: true,
  transcript: "",
  engine: "smart" as "smart" | "fallback",
  rmsLevel: 0,
  error: null as string | null,
  errorCode: null as SpeechErrorCode | null,
};

let ttsState = {
  isSpeaking: false,
  isSupported: true,
  error: null as string | null,
};

vi.mock("@/lib/features/voice", () => ({
  useSmartDictation: (opts?: {
    onError?: (err: string, code: SpeechErrorCode) => void;
    onInterimTranscript?: (text: string) => void;
    onFinalTranscript?: (text: string) => void;
  }) => {
    capturedOnError = opts?.onError;
    capturedOnInterim = opts?.onInterimTranscript;
    capturedOnFinal = opts?.onFinalTranscript;
    return {
      ...sttState,
      startListening: mockStartListening,
      toggleListening: mockToggleListening,
      stopListening: mockStopListening,
      resetTranscript: mockResetTranscript,
    };
  },
  useSpeechSynthesis: () => ({
    ...ttsState,
    speak: mockSpeak,
    stop: mockStopSpeaking,
  }),
}));

describe("VoiceButton (CT-6B-02 / Smart Dictation)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "en" });
    sttState = {
      isListening: false,
      isConnecting: false,
      isSupported: true,
      transcript: "",
      engine: "smart",
      rmsLevel: 0,
      error: null,
      errorCode: null,
    };
    ttsState = { isSpeaking: false, isSupported: true, error: null };
    capturedOnError = undefined;
    capturedOnInterim = undefined;
    capturedOnFinal = undefined;
    mockStartListening.mockReset();
    mockToggleListening.mockReset();
    mockStopListening.mockReset();
    mockResetTranscript.mockReset();
    mockSpeak.mockReset();
    mockStopSpeaking.mockReset();
    vi.mocked(toast.error).mockReset();
  });

  afterEach(() => {
    useLanguageStore.setState({ language: "en" });
    vi.restoreAllMocks();
  });

  it("renders bilingual aria-label when STT is not supported without t prop", () => {
    sttState.isSupported = false;
    const { rerender } = render(<VoiceButton onTranscript={vi.fn()} />);

    const enBtn = screen.getByRole("button", {
      name: "Voice input not supported in this browser",
    });
    expect(enBtn).toBeDisabled();

    useLanguageStore.setState({ language: "vi" });
    rerender(<VoiceButton onTranscript={vi.fn()} />);

    expect(
      screen.getByRole("button", { name: "Trình duyệt này không hỗ trợ nhập giọng nói" })
    ).toBeDisabled();
  });

  it("toggles listening, announces interpolated transcript, and stops TTS when speaking", () => {
    sttState.isListening = true;
    sttState.transcript = "xin chào";
    ttsState.isSpeaking = true;

    render(<VoiceButton onTranscript={vi.fn()} />);

    expect(screen.getByRole("status")).toHaveTextContent("Listening: xin chào");

    const sttBtn = screen.getByRole("button", { name: "Stop voice input" });
    fireEvent.click(sttBtn);
    expect(mockStopSpeaking).toHaveBeenCalledTimes(1);
    expect(mockToggleListening).toHaveBeenCalledTimes(1);

    const stopTtsBtn = screen.getByRole("button", { name: "Stop speaking" });
    fireEvent.click(stopTtsBtn);
    expect(mockStopSpeaking).toHaveBeenCalledTimes(2);
  });

  it("announces localized Vietnamese transcript in aria-live status", () => {
    useLanguageStore.setState({ language: "vi" });
    sttState.isListening = true;
    sttState.transcript = "kiểm thử";

    render(<VoiceButton onTranscript={vi.fn()} />);

    expect(screen.getByRole("status")).toHaveTextContent("Đang nghe: kiểm thử");
  });

  it("TC-W2B-09 / NP-6: translates errorCode into localized Vietnamese for BOTH toast.error and tooltip (no raw English sttError)", () => {
    useLanguageStore.setState({ language: "vi" });
    sttState.error = "Microphone access denied. Please allow microphone access.";
    sttState.errorCode = "not-allowed";

    render(<VoiceButton />);

    const tooltip = screen.getByTestId("tooltip-content");
    expect(tooltip).toHaveTextContent(
      "Trình duyệt đang chặn quyền micro. Hãy bật lại trong cài đặt trình duyệt."
    );
    expect(tooltip.textContent).not.toContain("Microphone access denied");

    // Firing onError callback shows localized toast (and skips 'aborted')
    capturedOnError?.("Microphone access denied. Please allow microphone access.", "not-allowed");
    expect(toast.error).toHaveBeenCalledWith(
      "Trình duyệt đang chặn quyền micro. Hãy bật lại trong cài đặt trình duyệt."
    );

    vi.mocked(toast.error).mockReset();
    capturedOnError?.("Recognition was aborted.", "aborted");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("renders ChatFeatureTooltip content when healthy and forwards Smart Dictation final transcript", () => {
    const onFinal = vi.fn();
    sttState.engine = "fallback";
    render(<VoiceButton onFinalTranscript={onFinal} />);

    expect(screen.getByTestId("tooltip-content")).toHaveTextContent("Smart Dictation");
    capturedOnFinal?.("Xin chào từ fallback");
    expect(onFinal).toHaveBeenCalledWith("Xin chào từ fallback");
  });

  it("shows connecting aria-busy spinner and forwards onStart and onInterimTranscript", () => {
    const onStart = vi.fn();
    const onInterim = vi.fn();
    sttState.isConnecting = true;
    render(<VoiceButton onStart={onStart} onInterimTranscript={onInterim} />);

    const btn = screen.getByRole("button", { name: "Stop voice input" });
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(btn).toHaveAttribute("aria-pressed", "true");
    capturedOnInterim?.("Đang nói...");
    expect(onInterim).toHaveBeenCalledWith("Đang nói...");
    fireEvent.click(btn);
    expect(onStart).not.toHaveBeenCalled();
  });
});
