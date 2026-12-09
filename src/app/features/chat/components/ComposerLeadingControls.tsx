// /app/features/chat/components/ComposerLeadingControls.tsx
"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  FolderOpen,
  Globe,
  Search,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import type { FileItem } from "@/types/files";
import { modelSupportsWebSearch, isStrataLocalModel } from "@/lib/core/modelRegistry";
import { useRecentModelsStore } from "@/lib/store/recentModelsStore";
import { useLanguage } from "../hooks/useLanguage";
import { useLocalLlmHealth } from "../hooks/useLocalLlmHealth";
import GemQuickSwitch from "../../gems/components/GemQuickSwitch";
import PersonaQuickSwitch from "../../personas/components/PersonaQuickSwitch";
import LocalSamplingSettings from "./LocalSamplingSettings";
import FileManagerPanel from "./FileManagerPanel";
import ModelComparisonDialog from "./ModelComparisonDialog";
import { ComposerChip } from "./ComposerChip";
import ComposerOptionsSheet, {
  canAlwaysSearch,
  type ComposerOptionsState,
} from "./ComposerOptionsSheet";
import { getEffectiveThinkingLevel, modelSupportsThinkingUI } from "./hooks/useThinkingLevel";

const FileLightbox = dynamic(() => import("./FileLightbox"), { ssr: false });

export interface ComposerLeadingControlsProps extends ComposerOptionsState {
  /** Unsent files in the composer; shows the "Tệp (n)" chip when > 0. */
  fileCount: number;
  /** Conversation whose files the file manager lists. */
  fileConversationId: string | null;
}

type ActiveOptionsInput = Pick<
  ComposerOptionsState,
  | "currentModel"
  | "webSearchEnabled"
  | "alwaysSearch"
  | "autoRouterEnabled"
  | "thinkingLevel"
  | "currentGem"
  | "currentPersona"
>;

/** Number of options currently on, using the effective thinking level for the model. */
export function countActiveComposerOptions(o: ActiveOptionsInput): number {
  const web = modelSupportsWebSearch(o.currentModel) && o.webSearchEnabled;
  const always = web && canAlwaysSearch(o.currentModel) && o.alwaysSearch;
  const autoRoute = !isStrataLocalModel(o.currentModel) && Boolean(o.autoRouterEnabled);
  const thinking =
    modelSupportsThinkingUI(o.currentModel) &&
    getEffectiveThinkingLevel(o.currentModel, o.thinkingLevel) !== "off";
  return [
    web,
    always,
    autoRoute,
    thinking,
    Boolean(o.currentGem),
    Boolean(o.currentPersona),
  ].filter(Boolean).length;
}

function FilesChip({
  fileCount,
  conversationId,
}: {
  fileCount: number;
  conversationId: string | null;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [lightboxFile, setLightboxFile] = useState<FileItem | null>(null);
  const [lightboxFiles, setLightboxFiles] = useState<FileItem[]>([]);

  return (
    <div className="relative shrink-0">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <ComposerChip icon={FolderOpen} active={open}>
            {`${t("files")} (${fileCount})`}
          </ComposerChip>
        </PopoverTrigger>
        {conversationId && (
          <FileManagerPanel
            conversationId={conversationId}
            isOpen={open}
            onClose={() => setOpen(false)}
            onPreviewFile={(file, files) => {
              setOpen(false);
              setLightboxFiles(files);
              setLightboxFile(file);
            }}
          />
        )}
      </Popover>

      {lightboxFile && (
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
 * Left side of the composer's bottom row (Vikini 3.0, H2).
 * Desktop: labelled toggles + chips. Mobile: one "Tùy chọn" button opening a bottom sheet.
 */
export default function ComposerLeadingControls(props: ComposerLeadingControlsProps) {
  const { currentModel, currentGem, currentPersona, conversationId } = props;
  const { t } = useLanguage();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const pushRecentModel = useRecentModelsStore((s) => s.pushRecentModel);

  // Reset lifted dialog state when streaming locks controls so it never re-opens after stream ends
  if (props.localSamplingDisabled && compareOpen) {
    setCompareOpen(false);
  }

  const { status: localStatus } = useLocalLlmHealth({ active: compareOpen });
  const isLocalVisible =
    localStatus === "online" || localStatus === "busy" || localStatus === "offline";

  const canWebSearch = modelSupportsWebSearch(currentModel);
  const isLocal = isStrataLocalModel(currentModel);
  const canAutoRoute = !isLocal && typeof props.toggleAutoRouter === "function";
  const showAlwaysSearch = canAlwaysSearch(currentModel) && props.webSearchEnabled;
  const activeCount = countActiveComposerOptions(props);
  const optionsLabel =
    activeCount > 0
      ? `${t("composerOptions")} · ${t("composerOptionsActive").replace("{n}", String(activeCount))}`
      : t("composerOptions");

  return (
    <div
      className={`flex min-w-0 shrink-0 @3xl/chat:flex-1 flex-wrap items-center gap-1.5 self-center ${
        props.fileCount > 0 ? "max-w-[52%] @3xl/chat:max-w-none" : ""
      }`}
    >
      <div
        data-composer-group="desktop"
        className="hidden flex-wrap items-center gap-1.5 @3xl/chat:flex"
      >
        <ComposerChip
          icon={Globe}
          pressed={canWebSearch && props.webSearchEnabled}
          disabled={!canWebSearch}
          title={!canWebSearch ? t("webSearchNotSupported") : undefined}
          onClick={props.toggleWebSearch}
        >
          {t("webSearchToggle")}
        </ComposerChip>
        {showAlwaysSearch && (
          <ComposerChip
            icon={Search}
            pressed={props.alwaysSearch}
            title={t("alwaysSearchTooltip")}
            onClick={props.toggleAlwaysSearch}
          >
            {t("alwaysSearch")}
          </ComposerChip>
        )}
        <ComposerChip
          icon={Sparkles}
          pressed={canAutoRoute && Boolean(props.autoRouterEnabled)}
          disabled={!canAutoRoute}
          title={isLocal ? t("autoRouterDisabledLocal") : t("autoRouterDesc")}
          onClick={() => props.toggleAutoRouter?.()}
        >
          {t("autoRouterToggle")}
        </ComposerChip>
        {isStrataLocalModel(currentModel) && (
          <LocalSamplingSettings
            currentModel={currentModel}
            thinkingLevel={props.thinkingLevel}
            disabled={props.localSamplingDisabled}
          />
        )}
        <GemQuickSwitch
          currentGem={currentGem}
          conversationId={conversationId}
          ensureConversationId={props.ensureConversationId}
        />
        <PersonaQuickSwitch
          currentPersona={currentPersona}
          conversationId={conversationId}
          ensureConversationId={props.ensureConversationId}
        />
        {currentGem && currentPersona && (
          <span
            role="img"
            aria-label={t("conflictWarning")}
            title={t("conflictWarning")}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-(--warning)/10 text-(--warning)"
          >
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      <ComposerChip
        icon={SlidersHorizontal}
        active={activeCount > 0}
        aria-haspopup="dialog"
        aria-label={optionsLabel}
        onClick={() => setSheetOpen(true)}
        className="h-9 md:h-8 @3xl/chat:hidden"
      >
        {t("composerOptions")}
        {activeCount > 0 && (
          <span
            aria-hidden="true"
            className="flex h-4 min-w-4 items-center justify-center rounded-full bg-(--accent) px-1 text-xs font-semibold text-(--on-accent)"
          >
            {activeCount}
          </span>
        )}
      </ComposerChip>

      {props.fileCount > 0 && (
        <FilesChip fileCount={props.fileCount} conversationId={props.fileConversationId} />
      )}

      <ComposerOptionsSheet
        {...props}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onOpenModelComparison={() => {
          setSheetOpen(false);
          setCompareOpen(true);
        }}
      />

      <ModelComparisonDialog
        open={compareOpen && !props.localSamplingDisabled}
        onOpenChange={setCompareOpen}
        currentModelId={currentModel}
        isModelAllowed={props.isModelAllowed}
        isLocalVisible={isLocalVisible}
        localStatus={localStatus}
        onSelectModel={(id) => {
          props.onSelectModel(id);
          pushRecentModel(id);
        }}
      />
    </div>
  );
}
