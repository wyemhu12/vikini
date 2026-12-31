"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { KeyRound, Lock, Radio, Volume2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { getByokMutationVersion, useByokStore } from "@/lib/store/byokStore";
import {
  CURATED_LIVE_VOICES,
  type DynamicFeaturesLimitsResponse,
  type LiveContextType,
  type LiveTranscriptTurn,
  type WorkshopLiveContextInput,
} from "@/lib/features/live/liveTypes";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { LIVE_MODEL_IDS } from "@/lib/utils/constants";
import {
  useVikiniLiveSession,
  type LiveAutoDisconnectSnapshot,
  type StartVikiniLiveParams,
} from "../hooks/useVikiniLiveSession";
import { VikiniLiveControlsBar } from "./VikiniLiveControlsBar";

export interface LiveContextOption {
  id: string;
  name: string;
}

export interface SaveLiveTranscriptPayload {
  sessionId: string;
  model: typeof LIVE_MODEL_IDS.LIVE_1 | typeof LIVE_MODEL_IDS.LIVE_DUPLEX_1;
  durationSec: number;
  isByok: boolean;
  gemId?: string | null;
  personaId?: string | null;
  turns: LiveTranscriptTurn[];
}

export interface VikiniLiveOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contextType: LiveContextType;
  conversationId?: string | null;
  gemId?: string | null;
  personaId?: string | null;
  gems?: readonly LiveContextOption[];
  personas?: readonly LiveContextOption[];
  workshopContext?: WorkshopLiveContextInput;
  onOpenSettings?: () => void;
  onSaveTranscript?: (payload: SaveLiveTranscriptPayload) => Promise<boolean | void>;
}

export function VikiniLiveOverlay({
  open,
  onOpenChange,
  contextType,
  conversationId = null,
  gemId = null,
  personaId = null,
  gems = [],
  personas = [],
  workshopContext,
  onOpenSettings,
  onSaveTranscript,
}: VikiniLiveOverlayProps) {
  const { t, language } = useLanguage();
  const [mode, setMode] = useState<"live_1" | "live_duplex">("live_1");
  const [voiceName, setVoiceName] = useState<string>("Aoede");
  const [thinkingLevel, setThinkingLevel] = useState<"minimal" | "low" | "medium">("minimal");
  const [selectedGemId, setSelectedGemId] = useState<string>(gemId ?? "");
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>(personaId ?? "");
  const [limitsData, setLimitsData] = useState<DynamicFeaturesLimitsResponse | null>(null);
  const hasVaultByok = useByokStore((s) => s.configured);
  const fetchByokStatus = useByokStore((s) => s.fetchStatus);
  const syncConfiguredFromServer = useByokStore((s) => s.syncConfiguredFromServer);

  const startedAtRef = useRef<number | null>(null);
  const conflictPromptedRef = useRef(false);
  const savedSessionIdsRef = useRef<Set<string>>(new Set());

  const persistTranscriptSnapshot = async (snapshot: {
    sessionId: string | null;
    mode: "live_1" | "live_duplex";
    isByok: boolean;
    turns: LiveTranscriptTurn[];
  }) => {
    const sid = snapshot.sessionId;
    if (!sid || snapshot.turns.length === 0 || !onSaveTranscript) return;
    if (savedSessionIdsRef.current.has(sid)) return;
    savedSessionIdsRef.current.add(sid);
    const durationSec = startedAtRef.current
      ? Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
      : 0;
    startedAtRef.current = null;
    try {
      const saved = await onSaveTranscript({
        sessionId: sid,
        model:
          snapshot.mode === "live_duplex" ? LIVE_MODEL_IDS.LIVE_DUPLEX_1 : LIVE_MODEL_IDS.LIVE_1,
        durationSec,
        isByok: snapshot.isByok,
        gemId: selectedGemId || null,
        personaId: selectedPersonaId || null,
        turns: snapshot.turns.map(({ role, content, timestampMs }) => ({
          role,
          content,
          timestampMs,
        })),
      });
      if (saved !== false) {
        toast.success(t("liveTranscriptSaved"));
      }
    } catch {
      savedSessionIdsRef.current.delete(sid);
      toast.error(t("liveTranscriptSaveFailed"));
    }
  };

  const session = useVikiniLiveSession({
    onAutoDisconnect: (snapshot: LiveAutoDisconnectSnapshot) => {
      void persistTranscriptSnapshot({
        sessionId: snapshot.sessionId,
        mode: snapshot.mode,
        isByok: hasVaultByok || snapshot.isByok,
        turns: snapshot.turns,
      });
    },
  });

  useEffect(() => {
    setSelectedGemId(gemId ?? "");
  }, [gemId]);

  useEffect(() => {
    setSelectedPersonaId(personaId ?? "");
  }, [personaId]);

  useEffect(() => {
    if (!open) return;
    void fetchByokStatus();
    const capturedVersion = getByokMutationVersion();
    let active = true;
    void fetch("/api/features/limits", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: DynamicFeaturesLimitsResponse } | null) => {
        if (!active || !json?.data) return;
        setLimitsData(json.data);
        if (typeof json.data.currentUser.hasByok === "boolean") {
          syncConfiguredFromServer(json.data.currentUser.hasByok, capturedVersion);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [fetchByokStatus, open, syncConfiguredFromServer]);

  const currentRank = useMemo(() => {
    if (!limitsData) return null;
    return limitsData.ranks.find((r) => r.rank === limitsData.currentUser.rank) ?? null;
  }, [limitsData]);

  const effectiveByok = hasVaultByok || session.isByok;
  const duplexUnlocked =
    effectiveByok || (currentRank ? currentRank.dailyLiveDuplexMinutes !== 0 : false);
  const videoUnlocked = effectiveByok || Boolean(currentRank?.features.live_video);

  const remainingLabel = useMemo(() => {
    if (effectiveByok) return t("liveQuotaUnlimited");
    if (session.remainingSecondsToday !== null) {
      return t("liveQuotaRemaining").replace(
        "{minutes}",
        String(Math.max(0, Math.ceil(session.remainingSecondsToday / 60)))
      );
    }
    if (!currentRank || !limitsData) return "";
    const limitMin =
      mode === "live_1" ? currentRank.dailyLive1Minutes : currentRank.dailyLiveDuplexMinutes;
    if (limitMin === -1) return t("liveQuotaUnlimited");
    const usedSec =
      mode === "live_1"
        ? limitsData.currentUser.liveUsageToday.live1Seconds
        : limitsData.currentUser.liveUsageToday.liveDuplexSeconds;
    const remMin = Math.max(0, Math.ceil((limitMin * 60 - usedSec) / 60));
    return t("liveQuotaRemaining").replace("{minutes}", String(remMin));
  }, [currentRank, effectiveByok, limitsData, mode, session.remainingSecondsToday, t]);

  const buildStartParams = (forceTakeover = false): StartVikiniLiveParams => ({
    mode,
    contextType,
    conversationId,
    gemId: selectedGemId || null,
    personaId: selectedPersonaId || null,
    voiceName,
    languageCode: language === "en" ? "en-US" : "vi-VN",
    thinkingLevel,
    enableWebSearch: true,
    forceTakeover,
    workshopContext,
  });

  useEffect(() => {
    if (!session.conflictPending || conflictPromptedRef.current) return;
    conflictPromptedRef.current = true;
    void confirm({
      title: t("liveSessionConflictTitle"),
      description: t("liveSessionConflictDesc"),
      confirmLabel: t("liveTakeoverBtn"),
    }).then((ok) => {
      conflictPromptedRef.current = false;
      if (ok) {
        startedAtRef.current = Date.now();
        void session.connect(buildStartParams(true));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.conflictPending]);

  const handleStartCall = async () => {
    if (mode === "live_duplex" && !duplexUnlocked) {
      toast.info(t("liveByokHint"));
      return;
    }
    startedAtRef.current = Date.now();
    await session.connect(buildStartParams(false));
  };

  const handleEndCall = async () => {
    const sid = session.sessionId;
    const turnsSnapshot = [...session.turns];
    await session.disconnect();

    await persistTranscriptSnapshot({
      sessionId: sid,
      mode,
      isByok: effectiveByok,
      turns: turnsSnapshot,
    });
  };

  const handleContextChange = async (nextGemId: string, nextPersonaId: string) => {
    setSelectedGemId(nextGemId);
    setSelectedPersonaId(nextPersonaId);
    if (session.status === "connected" || session.status === "reconnecting") {
      toast.info(t("liveGeminiSwitchNotice"));
      await session.switchContext({ gemId: nextGemId || null, personaId: nextPersonaId || null });
    }
  };

  const statusText =
    session.status === "connecting"
      ? t("liveConnecting")
      : session.status === "reconnecting"
        ? t("liveReconnecting")
        : session.isSpeaking
          ? t("liveSpeaking")
          : session.status === "connected"
            ? t("liveListening")
            : t("liveIdleStatus");

  const isCallActive =
    session.status === "connected" ||
    session.status === "connecting" ||
    session.status === "reconnecting";

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isCallActive) void handleEndCall();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-w-2xl bg-(--surface) border-(--line) text-(--text)">
        <audio ref={session.audioElementRef} autoPlay playsInline className="hidden" />
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-semibold">
                <Radio
                  className={cn(
                    "h-4 w-4",
                    isCallActive ? "text-(--accent) animate-pulse" : "text-(--muted)"
                  )}
                />
                <span>{t("liveVoiceTitle")}</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-(--muted) mt-0.5">
                {t("liveVoiceSubtitle")}
              </DialogDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {remainingLabel && (
                <span
                  data-testid="live-quota-badge"
                  className="rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--muted)"
                >
                  {remainingLabel}
                </span>
              )}
              {!effectiveByok && onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--accent) hover:bg-(--raised-hover)"
                >
                  <KeyRound className="h-3 w-3" />
                  <span>BYOK</span>
                </button>
              )}
            </div>
          </div>
        </DialogHeader>

        {/* Model Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isCallActive}
            onClick={() => setMode("live_1")}
            className={cn(
              "rounded-xl border p-3 text-left transition-colors",
              mode === "live_1"
                ? "border-(--accent) bg-(--soft)"
                : "border-(--line) bg-(--raised) hover:bg-(--raised-hover)"
            )}
          >
            <div className="text-xs font-semibold text-(--text)">{t("liveModeStandardLabel")}</div>
            <div className="text-xs text-(--muted) mt-0.5">{t("liveModeStandardDesc")}</div>
          </button>
          <button
            type="button"
            data-testid="live-duplex-option"
            aria-disabled={!duplexUnlocked}
            disabled={isCallActive}
            onClick={() =>
              duplexUnlocked ? setMode("live_duplex") : toast.info(t("liveByokHint"))
            }
            className={cn(
              "rounded-xl border p-3 text-left transition-colors",
              !duplexUnlocked && "opacity-60",
              mode === "live_duplex"
                ? "border-(--accent) bg-(--soft)"
                : "border-(--line) bg-(--raised) hover:bg-(--raised-hover)"
            )}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-(--text)">
              <span>{t("liveModeDuplexLabel")}</span>
              {!duplexUnlocked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-(--surface) px-2 py-0.5 text-xs text-(--muted) border border-(--line)">
                  <Lock className="h-2.5 w-2.5" />
                  {t("liveModeLockedBadge")}
                </span>
              )}
            </div>
            <div className="text-xs text-(--muted) mt-0.5">{t("liveModeDuplexDesc")}</div>
          </button>
        </div>

        {/* Voice, Thinking, GEM, Persona Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <label className="space-y-1">
            <span className="flex items-center gap-1 text-xs font-medium text-(--muted)">
              <Volume2 className="h-3 w-3" /> {t("liveVoicePresetLabel")}
            </span>
            <select
              disabled={isCallActive}
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full rounded-lg border border-(--line) bg-(--raised) px-2 py-1.5 text-xs text-(--text)"
            >
              {CURATED_LIVE_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-xs font-medium text-(--muted)">
              {t("liveThinkingLabel")}
            </span>
            <select
              disabled={isCallActive}
              value={thinkingLevel}
              onChange={(e) => setThinkingLevel(e.target.value as "minimal" | "low" | "medium")}
              className="w-full rounded-lg border border-(--line) bg-(--raised) px-2 py-1.5 text-xs text-(--text)"
            >
              <option value="minimal">{t("liveThinkingMinimal")}</option>
              <option value="low">{t("liveThinkingLow")}</option>
              <option value="medium">{t("liveThinkingMedium")}</option>
            </select>
          </label>
          {contextType === "chat" && (
            <>
              <label className="space-y-1">
                <span className="block text-xs font-medium text-(--muted)">GEM</span>
                <select
                  value={selectedGemId}
                  onChange={(e) => void handleContextChange(e.target.value, selectedPersonaId)}
                  className="w-full rounded-lg border border-(--line) bg-(--raised) px-2 py-1.5 text-xs text-(--text)"
                >
                  <option value="">--</option>
                  {gems.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block text-xs font-medium text-(--muted)">Persona</span>
                <select
                  value={selectedPersonaId}
                  onChange={(e) => void handleContextChange(selectedGemId, e.target.value)}
                  className="w-full rounded-lg border border-(--line) bg-(--raised) px-2 py-1.5 text-xs text-(--text)"
                >
                  <option value="">--</option>
                  {personas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>

        {/* Status & Live Captions */}
        <div className="rounded-xl border border-(--line) bg-(--raised) p-3 space-y-2">
          <p className="text-xs text-(--muted)">{t("aiNoticeLiveVoice")}</p>
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-(--accent)">{statusText}</span>
            {session.transportKind === "websocket" && (
              <span className="text-xs text-(--muted)">{t("liveWebRtcFallbackNotice")}</span>
            )}
          </div>
          {session.errorMessage && (
            <p className="text-xs text-(--danger)">{session.errorMessage}</p>
          )}
          <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
            {session.turns.length === 0 ? (
              <p className="text-(--muted) italic">
                {contextType === "novelcrafter_workshop"
                  ? t("liveBrainstormDesc")
                  : t("liveVoiceSubtitle")}
              </p>
            ) : (
              session.turns.map((turn) => (
                <div
                  key={turn.id}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5",
                    turn.role === "user"
                      ? "bg-(--surface) text-(--text)"
                      : "bg-(--soft) text-(--text)"
                  )}
                >
                  <span className="font-semibold mr-1.5">
                    {turn.role === "user" ? "You:" : "Vikini:"}
                  </span>
                  <span>{turn.content}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <VikiniLiveControlsBar
          status={session.status}
          isMuted={session.isMuted}
          videoSource={session.videoSource}
          videoUnlocked={videoUnlocked}
          silenceWarningSeconds={session.silenceWarningSeconds}
          onStartCall={() => void handleStartCall()}
          onEndCall={() => void handleEndCall()}
          onToggleMute={session.toggleMute}
          onToggleVideo={(target) => void session.toggleVideoSource(target)}
          onBlockedVideoHint={() => toast.info(t("liveByokHint"))}
        />
      </DialogContent>
    </Dialog>
  );
}
