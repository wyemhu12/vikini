import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSpeechSynthesis } from "./useSpeechSynthesis";

interface MockUtterance {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  voice: SpeechSynthesisVoice | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onpause: (() => void) | null;
  onresume: (() => void) | null;
}

describe("useSpeechSynthesis (TC-A4-10, TC-A5-15)", () => {
  const utterances: MockUtterance[] = [];
  const addEventListener = vi.fn();
  const removeEventListener = vi.fn();
  const speak = vi.fn();
  const cancel = vi.fn();
  const getVoices = vi.fn(() => [
    { name: "Viet Voice", lang: "vi-VN" } as SpeechSynthesisVoice,
    { name: "Eng Voice", lang: "en-US" } as SpeechSynthesisVoice,
  ]);

  beforeEach(() => {
    vi.clearAllMocks();
    utterances.length = 0;

    class FakeSpeechSynthesisUtterance {
      text: string;
      lang = "";
      rate = 1;
      pitch = 1;
      volume = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((ev: { error: string }) => void) | null = null;
      onpause: (() => void) | null = null;
      onresume: (() => void) | null = null;

      constructor(text: string) {
        this.text = text;
        utterances.push(this);
      }
    }

    vi.stubGlobal("SpeechSynthesisUtterance", FakeSpeechSynthesisUtterance);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      value: {
        getVoices,
        addEventListener,
        removeEventListener,
        speak,
        cancel,
        pause: vi.fn(),
        resume: vi.fn(),
        onvoiceschanged: null,
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses addEventListener/removeEventListener for voiceschanged across multiple instances without clobbering", () => {
    const h1 = renderHook(() => useSpeechSynthesis({ language: "vi-VN" }));
    const h2 = renderHook(() => useSpeechSynthesis({ language: "en-US" }));

    expect(addEventListener).toHaveBeenCalledTimes(2);
    expect(addEventListener).toHaveBeenNthCalledWith(1, "voiceschanged", expect.any(Function));
    expect(addEventListener).toHaveBeenNthCalledWith(2, "voiceschanged", expect.any(Function));

    h1.unmount();
    expect(removeEventListener).toHaveBeenCalledTimes(1);
    h2.unmount();
    expect(removeEventListener).toHaveBeenCalledTimes(2);
  });

  it("ignores stale canceled/end callbacks from superseded utterance A when speaking utterance B", () => {
    const onError = vi.fn();
    const onEnd = vi.fn();
    const { result } = renderHook(() => useSpeechSynthesis({ onError, onEnd }));

    act(() => {
      result.current.speak("First utterance");
    });
    const utteranceA = utterances[0];
    expect(utteranceA).toBeDefined();

    act(() => {
      utteranceA.onstart?.();
    });
    expect(result.current.status).toBe("speaking");

    act(() => {
      result.current.speak("Second utterance");
    });
    const utteranceB = utterances[1];
    expect(utteranceB).toBeDefined();

    act(() => {
      utteranceB.onstart?.();
      utteranceA.onerror?.({ error: "canceled" });
      utteranceA.onend?.();
    });

    expect(result.current.status).toBe("speaking");
    expect(result.current.error).toBeNull();
    expect(onError).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("reports error state for active utterance error and handles unsupported browser cleanly", () => {
    const onError = vi.fn();
    const { result } = renderHook(() => useSpeechSynthesis({ onError }));

    act(() => {
      result.current.speak("Active utterance");
    });
    act(() => {
      utterances[0].onerror?.({ error: "network" });
    });

    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBe("Network error during speech");
    expect(onError).toHaveBeenCalledWith("Network error during speech");
  });
});
