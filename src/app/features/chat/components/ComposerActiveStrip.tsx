// /app/features/chat/components/ComposerActiveStrip.tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AlertTriangle, Columns2, FolderOpen, Globe, Sparkles, X } from "lucide-react";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { DynamicIcon } from "@/components/ui/DynamicIcon";
import { isStrataLocalModel, modelSupportsWebSearch } from "@/lib/core/modelRegistry";
import {
  clearConversationGem,
  clearConversationPersona,
} from "@/lib/features/chat/gemPersonaActions";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { FileItem } from "@/types/files";
import { useGemStore } from "../../gems/stores/useGemStore";
import { usePersonaStore } from "../../personas/stores/usePersonaStore";
import { useLanguage } from "../hooks/useLanguage";
import { canAlwaysSearch, type ComposerChipInfo } from "./ComposerOptionsSheet";
import { ChatFeatureTooltip } from "./ChatFeatureTooltip";
import FileManagerPanel from "./FileManagerPanel";
import ModelSelector from "./ModelSelector";

const FileLightbox = dynamic(() => import("./FileLightbox"), { ssr: false });

export interface ComposerActiveStripProps {
  currentModel: string;
  webSearchEnabled: boolean;
  toggleWebSearch: () => void;
  alwaysSearch: boolean;
  autoRouterEnabled?: boolean;
  toggleAutoRouter?: () => void;
  compareMode?: boolean;
  compareModelB?: string;
  onSelectCompareModelB?: (id: string) => void;
  toggleCompareMode?: () => void;
  isModelAllowed?: (id: string) => boolean;
  isComparing?: boolean;
  currentGem: ComposerChipInfo | null;
  currentPersona: ComposerChipInfo | null;
  conversationId: string | null;
  fileCount: number;
  fileConversationId: string | null;
  filesOpen: boolean;
  onFilesOpenChange: (open: boolean) => void;
}

const PILL_CLASS =
  "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-(--line) bg-(--soft) px-2.5 text-xs font-medium text-(--text) transition-[background-color,color,border-color] duration-150 ease-out";

const DISMISS_BTN_CLASS =
  "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-(--muted) hover:bg-(--raised-hover) hover:text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) disabled:opacity-45";

function FilesStripChip({
  fileCount,
  conversationId,
  open,
  onOpenChange,
}: {
  fileCount: number;
  conversationId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLanguage();
  const [lightboxFile, setLightboxFile] = useState<FileItem | null>(null);
  const [lightboxFiles, setLightboxFiles] = useState<FileItem[]>([]);
  const [lightboxMounted, setLightboxMounted] = useState(false);

  useEffect(() => {
    if (lightboxFile) setLightboxMounted(true);
  }, [lightboxFile]);

  return (
    <div className="relative shrink-0">
      <Popover open={open} onOpenChange={onOpenChange}>
        <ChatFeatureTooltip id="attach" disabled={open}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={`${PILL_CLASS} hover:bg-(--raised-hover) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)`}
            >
              <FolderOpen aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-(--muted)" />
              <span>{`${t("files")} (${fileCount})`}</span>
            </button>
          </PopoverTrigger>
        </ChatFeatureTooltip>
        {conversationId && (
          <FileManagerPanel
            conversationId={conversationId}
            isOpen={open}
            onClose={() => onOpenChange(false)}
            onPreviewFile={(file, files) => {
              onOpenChange(false);
              setLightboxFiles(files);
              setLightboxFile(file);
            }}
          />
        )}
      </Popover>

      {lightboxMounted && (
        <FileLightbox
          file={lightboxFile}
          files={lightboxFiles}
          onClose={() => setLightboxFile(null)}
          onNavigate={setLightboxFile}
        />
      )}
    </div>
  );
}

/**
 * Compact status strip above the composer textarea displaying active tools/context
 * with one-click dismiss buttons (`×`) and attached files trigger.
 */
export default function ComposerActiveStrip(props: ComposerActiveStripProps) {
  const {
    currentModel,
    webSearchEnabled,
    toggleWebSearch,
    alwaysSearch,
    autoRouterEnabled,
    toggleAutoRouter,
    compareMode,
    compareModelB,
    onSelectCompareModelB,
    toggleCompareMode,
    isModelAllowed,
    isComparing,
    currentGem,
    currentPersona,
    conversationId,
    fileCount,
    fileConversationId,
    filesOpen,
    onFilesOpenChange,
  } = props;
  const { t } = useLanguage();

  const [removingGem, setRemovingGem] = useState(false);
  const [removingPersona, setRemovingPersona] = useState(false);
  const removingGemRef = useRef(false);
  const removingPersonaRef = useRef(false);
  const isMountedRef = useRef(true);
  const onFilesOpenChangeRef = useRef(onFilesOpenChange);

  useEffect(() => {
    onFilesOpenChangeRef.current = onFilesOpenChange;
  }, [onFilesOpenChange]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      onFilesOpenChangeRef.current(false);
    };
  }, []);

  const showWeb = modelSupportsWebSearch(currentModel) && webSearchEnabled;
  const showAlways = showWeb && canAlwaysSearch(currentModel) && alwaysSearch;
  const showAuto =
    !isStrataLocalModel(currentModel) &&
    !compareMode &&
    typeof toggleAutoRouter === "function" &&
    Boolean(autoRouterEnabled);
  const showCompare = Boolean(compareMode && typeof toggleCompareMode === "function");
  const showFiles = fileCount > 0;

  if (!showWeb && !showAuto && !showCompare && !currentGem && !currentPersona && !showFiles) {
    return null;
  }

  const handleClearGem = async () => {
    if (removingGemRef.current) return;
    if (!conversationId) {
      logger.error("[ComposerActiveStrip] Cannot remove Gem without conversationId");
      toast.error(t("gemApplyFailed"));
      return;
    }
    removingGemRef.current = true;
    setRemovingGem(true);
    try {
      await clearConversationGem(conversationId);
      useGemStore.getState().triggerGemApplied(conversationId, null);
    } catch (error: unknown) {
      logger.error("[ComposerActiveStrip] Failed to remove Gem:", error);
      toast.error(t("gemApplyFailed"));
    } finally {
      removingGemRef.current = false;
      if (isMountedRef.current) setRemovingGem(false);
    }
  };

  const handleClearPersona = async () => {
    if (removingPersonaRef.current) return;
    if (!conversationId) {
      logger.error("[ComposerActiveStrip] Cannot remove Persona without conversationId");
      toast.error(t("personaApplyFailed"));
      return;
    }
    removingPersonaRef.current = true;
    setRemovingPersona(true);
    try {
      await clearConversationPersona(conversationId);
      usePersonaStore.getState().triggerPersonaApplied(conversationId, null);
    } catch (error: unknown) {
      logger.error("[ComposerActiveStrip] Failed to remove Persona:", error);
      toast.error(t("personaApplyFailed"));
    } finally {
      removingPersonaRef.current = false;
      if (isMountedRef.current) setRemovingPersona(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={t("composerActiveStripLabel")}
      className="flex flex-wrap items-center gap-1.5 border-b border-(--line)/50 px-3.5 py-2"
    >
      {showWeb && (
        <ChatFeatureTooltip id={showAlways ? "alwaysSearch" : "webSearch"}>
          <span className={PILL_CLASS}>
            <Globe aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-(--muted)" />
            <span>
              {showAlways
                ? `${t("webSearchToggle")} · ${t("alwaysSearchShort")}`
                : t("webSearchToggle")}
            </span>
            <button
              type="button"
              onClick={toggleWebSearch}
              aria-label={t("composerTurnOffWebSearch")}
              title={t("composerTurnOffWebSearch")}
              className={DISMISS_BTN_CLASS}
            >
              <X aria-hidden="true" className="h-3 w-3" />
            </button>
          </span>
        </ChatFeatureTooltip>
      )}

      {showAuto && (
        <ChatFeatureTooltip id="autoRouter">
          <span className={PILL_CLASS}>
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-(--muted)" />
            <span>{t("autoRouterToggle")}</span>
            <button
              type="button"
              onClick={toggleAutoRouter}
              aria-label={t("composerTurnOffAutoRouter")}
              title={t("composerTurnOffAutoRouter")}
              className={DISMISS_BTN_CLASS}
            >
              <X aria-hidden="true" className="h-3 w-3" />
            </button>
          </span>
        </ChatFeatureTooltip>
      )}

      {currentGem && (
        <ChatFeatureTooltip id="gem">
          <span className={PILL_CLASS}>
            <DynamicIcon name={currentGem.icon} className="h-3.5 w-3.5 shrink-0 text-(--muted)" />
            <span className="max-w-[9rem] truncate">{`${t("gemChip")}: ${currentGem.name}`}</span>
            <button
              type="button"
              disabled={removingGem}
              onClick={() => void handleClearGem()}
              aria-label={`${t("gemRemove")}: ${currentGem.name}`}
              title={t("gemRemove")}
              className={DISMISS_BTN_CLASS}
            >
              <X aria-hidden="true" className="h-3 w-3" />
            </button>
          </span>
        </ChatFeatureTooltip>
      )}

      {currentGem && currentPersona && (
        <span
          role="img"
          aria-label={t("conflictWarning")}
          title={t("conflictWarning")}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-(--warning)/25 bg-(--warning)/10 text-(--warning)"
        >
          <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
        </span>
      )}

      {currentPersona && (
        <ChatFeatureTooltip id="persona">
          <span className={PILL_CLASS}>
            <DynamicIcon
              name={currentPersona.icon}
              className="h-3.5 w-3.5 shrink-0 text-(--muted)"
            />
            <span className="max-w-[9rem] truncate">
              {`${t("personaChip")}: ${currentPersona.name}`}
            </span>
            <button
              type="button"
              disabled={removingPersona}
              onClick={() => void handleClearPersona()}
              aria-label={`${t("personaRemove")}: ${currentPersona.name}`}
              title={t("personaRemove")}
              className={DISMISS_BTN_CLASS}
            >
              <X aria-hidden="true" className="h-3 w-3" />
            </button>
          </span>
        </ChatFeatureTooltip>
      )}

      {showCompare && (
        <span
          className={`${PILL_CLASS} h-auto min-h-7 max-w-full flex-nowrap py-0.5`}
          data-testid="compare-active-pill"
        >
          <Columns2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-(--accent)" />
          <span className="shrink-0 whitespace-nowrap">{t("compareChatPillLabel")}</span>
          {compareModelB && onSelectCompareModelB && isModelAllowed && (
            <div className="min-w-0 max-w-[9.5rem] truncate">
              <ModelSelector
                variant="inline"
                currentModelId={compareModelB}
                onSelectModel={onSelectCompareModelB}
                isModelAllowed={isModelAllowed}
                disabled={Boolean(isComparing)}
              />
            </div>
          )}
          <button
            type="button"
            disabled={Boolean(isComparing)}
            onClick={toggleCompareMode}
            aria-label={t("compareChatDisableTooltip")}
            title={t("compareChatDisableTooltip")}
            className={DISMISS_BTN_CLASS}
          >
            <X aria-hidden="true" className="h-3 w-3" />
          </button>
        </span>
      )}

      {showFiles && (
        <FilesStripChip
          fileCount={fileCount}
          conversationId={fileConversationId}
          open={filesOpen}
          onOpenChange={onFilesOpenChange}
        />
      )}
    </div>
  );
}
