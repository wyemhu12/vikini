"use client";

import React from "react";
import { Camera, CameraOff, Mic, MicOff, Monitor, MonitorOff, Phone, PhoneOff } from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import type { VikiniLiveStatus } from "../hooks/useVikiniLiveSession";

export interface VikiniLiveControlsBarProps {
  status: VikiniLiveStatus;
  isMuted: boolean;
  videoSource: "none" | "camera" | "screen";
  videoUnlocked: boolean;
  silenceWarningSeconds: number | null;
  onStartCall: () => void;
  onEndCall: () => void;
  onToggleMute: () => void;
  onToggleVideo: (target: "camera" | "screen") => void;
  onBlockedVideoHint: () => void;
}

export function VikiniLiveControlsBar({
  status,
  isMuted,
  videoSource,
  videoUnlocked,
  silenceWarningSeconds,
  onStartCall,
  onEndCall,
  onToggleMute,
  onToggleVideo,
  onBlockedVideoHint,
}: VikiniLiveControlsBarProps) {
  const { t } = useLanguage();
  const isActive = status === "connected" || status === "connecting" || status === "reconnecting";

  const ctrlBtnCls = (active: boolean, disabled = false) =>
    cn(
      "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
      disabled && "opacity-45 cursor-not-allowed",
      active
        ? "border-(--accent) bg-(--soft) text-(--accent)"
        : "border-(--line) bg-(--raised) text-(--text) hover:bg-(--raised-hover)"
    );

  return (
    <div className="space-y-2 border-t border-(--line) pt-3">
      {silenceWarningSeconds !== null && (
        <p role="status" className="text-xs font-medium text-(--warning) text-center">
          {t("liveSilenceWarning").replace("{seconds}", String(silenceWarningSeconds))}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {isActive ? (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={isMuted}
              aria-label={isMuted ? t("liveMicUnmute") : t("liveMicMute")}
              className={ctrlBtnCls(isMuted)}
            >
              {isMuted ? (
                <MicOff className="h-4 w-4 text-(--danger)" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              <span>{isMuted ? t("liveMicUnmute") : t("liveMicMute")}</span>
            </button>

            <button
              type="button"
              data-testid="live-camera-toggle"
              aria-pressed={videoSource === "camera"}
              aria-disabled={!videoUnlocked}
              onClick={() => (videoUnlocked ? onToggleVideo("camera") : onBlockedVideoHint())}
              className={ctrlBtnCls(videoSource === "camera", !videoUnlocked)}
            >
              {videoSource === "camera" ? (
                <CameraOff className="h-4 w-4" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              <span>{t("liveCameraToggle")}</span>
            </button>

            <button
              type="button"
              data-testid="live-screen-toggle"
              aria-pressed={videoSource === "screen"}
              aria-disabled={!videoUnlocked}
              onClick={() => (videoUnlocked ? onToggleVideo("screen") : onBlockedVideoHint())}
              className={ctrlBtnCls(videoSource === "screen", !videoUnlocked)}
            >
              {videoSource === "screen" ? (
                <MonitorOff className="h-4 w-4" />
              ) : (
                <Monitor className="h-4 w-4" />
              )}
              <span>{t("liveScreenShareToggle")}</span>
            </button>

            <button
              type="button"
              data-testid="live-end-call"
              onClick={onEndCall}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-(--danger) px-4 text-xs font-semibold text-(--danger-foreground) hover:bg-(--danger-hover) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <PhoneOff className="h-4 w-4" />
              <span>{t("liveEndCall")}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            data-testid="live-start-call"
            onClick={onStartCall}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--accent) px-5 text-xs font-semibold text-(--on-accent) hover:brightness-110 transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Phone className="h-4 w-4" />
            <span>{t("liveStartCall")}</span>
          </button>
        )}
      </div>
    </div>
  );
}
