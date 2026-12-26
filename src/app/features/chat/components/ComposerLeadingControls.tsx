// /app/features/chat/components/ComposerLeadingControls.tsx
"use client";

import React, { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { modelSupportsWebSearch, isStrataLocalModel } from "@/lib/core/modelRegistry";
import { useRecentModelsStore } from "@/lib/store/recentModelsStore";
import { useLanguage } from "../hooks/useLanguage";
import { useLocalLlmHealth } from "../hooks/useLocalLlmHealth";
import ModelComparisonDialog from "./ModelComparisonDialog";
import { ComposerChip } from "./ComposerChip";
import { ChatFeatureTooltip } from "./ChatFeatureTooltip";
import ComposerToolsPopover from "./ComposerToolsPopover";
import ComposerOptionsSheet, {
  canAlwaysSearch,
  type ComposerOptionsState,
} from "./ComposerOptionsSheet";
import { getEffectiveThinkingLevel, modelSupportsThinkingUI } from "./hooks/useThinkingLevel";

export interface ComposerLeadingControlsProps extends ComposerOptionsState {
  /** Unsent files in the composer; counted in the active Tools badge and sheet. */
  fileCount: number;
  /** Conversation whose files the file manager lists. */
  fileConversationId: string | null;
  /** Opens the FileManagerPanel anchored on the active strip's Files pill. */
  onOpenFiles?: () => void;
}

type ActiveOptionsInput = Pick<
  ComposerOptionsState,
  | "currentModel"
  | "webSearchEnabled"
  | "alwaysSearch"
  | "autoRouterEnabled"
  | "compareMode"
  | "thinkingLevel"
  | "currentGem"
  | "currentPersona"
>;

/** Number of options currently on, using the effective thinking level for the model (mobile sheet). */
export function countActiveComposerOptions(o: ActiveOptionsInput): number {
  const web = modelSupportsWebSearch(o.currentModel) && o.webSearchEnabled;
  const always = web && canAlwaysSearch(o.currentModel) && o.alwaysSearch;
  const autoRoute =
    !isStrataLocalModel(o.currentModel) && !o.compareMode && Boolean(o.autoRouterEnabled);
  const thinking =
    modelSupportsThinkingUI(o.currentModel) &&
    getEffectiveThinkingLevel(o.currentModel, o.thinkingLevel) !== "off";
  return [
    web,
    always,
    autoRoute,
    Boolean(o.compareMode),
    thinking,
    Boolean(o.currentGem),
    Boolean(o.currentPersona),
  ].filter(Boolean).length;
}

/**
 * Number of active desktop tools matching 1:1 with ComposerActiveStrip chips:
 * Web Search (1 even with Always Search), Auto Router, Gem, Persona, and attached files.
 */
export function countActiveDesktopTools(
  o: Pick<
    ComposerLeadingControlsProps,
    | "currentModel"
    | "webSearchEnabled"
    | "autoRouterEnabled"
    | "compareMode"
    | "currentGem"
    | "currentPersona"
    | "fileCount"
  > & { alwaysSearch?: boolean }
): number {
  const web = modelSupportsWebSearch(o.currentModel) && o.webSearchEnabled;
  const autoRoute =
    !isStrataLocalModel(o.currentModel) && !o.compareMode && Boolean(o.autoRouterEnabled);
  return [
    web,
    autoRoute,
    Boolean(o.compareMode),
    Boolean(o.currentGem),
    Boolean(o.currentPersona),
    Boolean(o.fileCount > 0),
  ].filter(Boolean).length;
}

/**
 * Left side of the composer's bottom row (Option 1).
 * Desktop (`>= @xl/chat`): single "Công cụ" popover trigger.
 * Narrow/Mobile (`< @xl/chat`): single "Tùy chọn" button opening ComposerOptionsSheet.
 */
export default function ComposerLeadingControls(props: ComposerLeadingControlsProps) {
  const { currentModel, fileCount } = props;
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

  const activeCount = countActiveComposerOptions(props);
  const desktopToolsCount = countActiveDesktopTools(props);
  const optionsLabel =
    activeCount > 0
      ? `${t("composerOptions")} · ${t("composerOptionsActive").replace("{n}", String(activeCount))}`
      : t("composerOptions");

  return (
    <div className="flex min-w-0 shrink-0 items-center self-center">
      <ComposerToolsPopover
        {...props}
        fileCount={fileCount}
        activeCount={desktopToolsCount}
        onOpenFiles={() => props.onOpenFiles?.()}
      />

      <ChatFeatureTooltip id="optionsMobile" disabled={sheetOpen}>
        <ComposerChip
          icon={SlidersHorizontal}
          active={activeCount > 0}
          aria-haspopup="dialog"
          aria-label={optionsLabel}
          onClick={() => setSheetOpen(true)}
          className="h-9 md:h-8 @xl/chat:hidden"
        >
          <span className="hidden sm:inline">{t("composerOptions")}</span>
          {activeCount > 0 && (
            <span
              aria-hidden="true"
              className="flex h-4 min-w-4 items-center justify-center rounded-full bg-(--accent) px-1 text-xs font-semibold text-(--on-accent)"
            >
              {activeCount}
            </span>
          )}
        </ComposerChip>
      </ChatFeatureTooltip>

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
