import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { useLanguageStore } from "@/lib/store/languageStore";
import { VikiniLiveOverlay } from "./VikiniLiveOverlay";
import type { LiveAutoDisconnectSnapshot } from "../hooks/useVikiniLiveSession";

const connectMock = vi.fn(async () => true);
const disconnectMock = vi.fn(async () => undefined);
const switchContextMock = vi.fn(async () => true);
const confirmMock = vi.fn(async () => true);
let capturedOnAutoDisconnect: ((snapshot: LiveAutoDisconnectSnapshot) => void) | undefined;

let mockSessionState = {
  status: "idle" as "idle" | "connecting" | "connected" | "reconnecting" | "error",
  transportKind: null as "webrtc" | "websocket" | null,
  turns: [] as Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
    timestampMs: number;
  }>,
  isMuted: false,
  videoSource: "none" as "none" | "camera" | "screen",
  isSpeaking: false,
  silenceWarningSeconds: null as number | null,
  remainingSecondsToday: 300 as number | null,
  isByok: false,
  conflictPending: false,
  errorMessage: null as string | null,
  sessionId: null as string | null,
  audioElementRef: { current: null },
};

vi.mock("../hooks/useVikiniLiveSession", () => ({
  useVikiniLiveSession: (opts?: { onAutoDisconnect?: (s: LiveAutoDisconnectSnapshot) => void }) => {
    capturedOnAutoDisconnect = opts?.onAutoDisconnect;
    return {
      ...mockSessionState,
      connect: connectMock,
      disconnect: disconnectMock,
      switchContext: switchContextMock,
      toggleMute: vi.fn(),
      toggleVideoSource: vi.fn(),
    };
  },
}));

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => confirmMock(...(args as [])),
}));

vi.mock("@/lib/store/byokStore", () => ({
  getByokMutationVersion: () => 0,
  useByokStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      configured: false,
      fetchStatus: vi.fn().mockResolvedValue(null),
      syncConfiguredFromServer: vi.fn(),
    }),
}));

const toastSuccessMock = vi.fn();
const toastErrorMock = vi.fn();
vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => toastErrorMock(...args),
    success: (...args: unknown[]) => toastSuccessMock(...args),
    info: vi.fn(),
  },
}));

describe("VikiniLiveOverlay", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnAutoDisconnect = undefined;
    useLanguageStore.setState({ language: "en" });
    mockSessionState = {
      status: "idle",
      transportKind: null,
      turns: [],
      isMuted: false,
      videoSource: "none",
      isSpeaking: false,
      silenceWarningSeconds: null,
      remainingSecondsToday: 300,
      isByok: false,
      conflictPending: false,
      errorMessage: null,
      sessionId: null,
      audioElementRef: { current: null },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          data: {
            currentUser: {
              rank: "basic",
              dailyMessagesUsed: 0,
              liveUsageToday: {
                utcDate: "2026-12-17",
                dictationSeconds: 0,
                live1Seconds: 0,
                liveDuplexSeconds: 0,
              },
            },
            ranks: [
              {
                rank: "basic",
                dailyMessageLimit: 50,
                maxFileSizeMb: 10,
                dailyDictationMinutes: 10,
                dailyLive1Minutes: 5,
                dailyLiveDuplexMinutes: 0,
                features: {
                  web_search: true,
                  unlimited_gems: true,
                  live_voice: true,
                  live_video: false,
                },
                imageBatchLimits: { source: "system_constant", maxBatchSize: 1, quotas: {} },
                allowedModels: [],
              },
            ],
          },
        }),
      }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gates Live Duplex and Camera/Screen controls for Basic non-BYOK users and renders quota badge", async () => {
    mockSessionState.status = "connected";
    render(<VikiniLiveOverlay open onOpenChange={vi.fn()} contextType="chat" />);

    await waitFor(() => {
      expect(screen.getByTestId("live-duplex-option")).toHaveAttribute("aria-disabled", "true");
    });
    expect(screen.getByTestId("live-camera-toggle")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("live-screen-toggle")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("live-quota-badge")).toHaveTextContent("Remaining today: 5 min");
  });

  it("prompts forceTakeover on session conflict and saves transcript once on hangup or auto-disconnect", async () => {
    mockSessionState.conflictPending = true;
    const onSaveTranscript = vi.fn(async () => true);

    const { rerender } = render(
      <VikiniLiveOverlay
        open
        onOpenChange={vi.fn()}
        contextType="chat"
        onSaveTranscript={onSaveTranscript}
      />
    );

    await waitFor(() => expect(confirmMock).toHaveBeenCalled());
    await waitFor(() =>
      expect(connectMock).toHaveBeenCalledWith(expect.objectContaining({ forceTakeover: true }))
    );

    mockSessionState.conflictPending = false;
    mockSessionState.status = "connected";
    mockSessionState.sessionId = "11111111-1111-4111-8111-111111111111";
    mockSessionState.turns = [{ id: "1", role: "user", content: "Hello Vikini", timestampMs: 100 }];
    rerender(
      <VikiniLiveOverlay
        open
        onOpenChange={vi.fn()}
        contextType="chat"
        onSaveTranscript={onSaveTranscript}
      />
    );

    // Auto-disconnect triggers onSaveTranscript once; subsequent hangup with same sessionId is deduped
    capturedOnAutoDisconnect?.({
      sessionId: "11111111-1111-4111-8111-111111111111",
      mode: "live_1",
      isByok: false,
      turns: [{ id: "1", role: "user", content: "Hello Vikini", timestampMs: 100 }],
      reason: "silence",
    });

    await waitFor(() => expect(onSaveTranscript).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toastSuccessMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId("live-end-call"));
    await waitFor(() => expect(disconnectMock).toHaveBeenCalled());
    expect(onSaveTranscript).toHaveBeenCalledTimes(1);
  });

  it("TC-REM-m04: suppresses toast.success when onSaveTranscript returns false", async () => {
    const onSaveTranscript = vi.fn(async () => false);
    render(
      <VikiniLiveOverlay
        open
        onOpenChange={vi.fn()}
        contextType="novelcrafter_workshop"
        onSaveTranscript={onSaveTranscript}
      />
    );

    capturedOnAutoDisconnect?.({
      sessionId: "33333333-3333-4333-8333-333333333333",
      mode: "live_1",
      isByok: false,
      turns: [{ id: "1", role: "assistant", content: "Plot idea", timestampMs: 10 }],
      reason: "quota",
    });

    await waitFor(() => expect(onSaveTranscript).toHaveBeenCalledTimes(1));
    expect(toastSuccessMock).not.toHaveBeenCalled();
  });

  it("D10-F05: renders Art. 50.1 AI voice transparency notice using text-(--muted)", () => {
    render(<VikiniLiveOverlay open onOpenChange={vi.fn()} contextType="chat" />);
    const notice = screen.getByText(/speaking directly with an AI voice assistant/i);
    expect(notice.className).toContain("text-(--muted)");
  });
});
