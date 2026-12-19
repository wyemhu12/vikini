// /app/features/chat/components/ComposerToolsPopover.tsx
"use client";

import React, { useId, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronRight,
  Columns2,
  FolderOpen,
  Globe,
  Search,
  SlidersHorizontal,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { isStrataLocalModel, modelSupportsWebSearch } from "@/lib/core/modelRegistry";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../hooks/useLanguage";
import GemQuickSwitch from "../../gems/components/GemQuickSwitch";
import PersonaQuickSwitch from "../../personas/components/PersonaQuickSwitch";
import LocalSamplingSettings from "./LocalSamplingSettings";
import { ComposerChip } from "./ComposerChip";
import { ChatFeatureTooltip } from "./ChatFeatureTooltip";
import { canAlwaysSearch, type ComposerOptionsState } from "./ComposerOptionsSheet";

export interface ComposerToolsPopoverProps extends ComposerOptionsState {
  fileCount: number;
  activeCount: number;
  onOpenFiles: () => void;
}

interface ToolsSwitchRowProps extends React.HTMLAttributes<HTMLDivElement> {
  icon: LucideIcon;
  title: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  indented?: boolean;
  onToggle: () => void;
}

const ToolsSwitchRow = React.forwardRef<HTMLDivElement, ToolsSwitchRowProps>(
  function ToolsSwitchRow(
    {
      icon: Icon,
      title,
      description,
      checked,
      disabled = false,
      indented = false,
      onToggle,
      className,
      ...rest
    },
    ref
  ) {
    const descId = useId();
    return (
      <div
        ref={ref}
        className={cn(
          "flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-(--raised)",
          indented && "pl-7",
          className
        )}
        {...rest}
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <Icon
            aria-hidden="true"
            className={cn("mt-0.5 h-4 w-4 shrink-0", checked ? "text-(--text)" : "text-(--muted)")}
          />
          <div className="min-w-0">
            <div className="text-[13px] font-medium leading-5 text-(--text)">{title}</div>
            {description && (
              <div id={descId} className="text-xs leading-4 text-(--muted)">
                {description}
              </div>
            )}
          </div>
        </div>
        <Switch
          aria-label={title}
          aria-describedby={description ? descId : undefined}
          checked={checked}
          disabled={disabled}
          onCheckedChange={() => onToggle()}
        />
      </div>
    );
  }
);

/**
 * Desktop "Công cụ" / "Tools" Popover consolidating Web Search, Always Search,
 * Auto Router, Local Sampling, Gem, Persona, conflict warning, and Files trigger.
 */
export default function ComposerToolsPopover(props: ComposerToolsPopoverProps) {
  const { currentModel, currentGem, currentPersona, conversationId, fileCount, activeCount } =
    props;
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const suppressCloseFocusRef = useRef(false);

  const canWebSearch = modelSupportsWebSearch(currentModel);
  const isLocal = isStrataLocalModel(currentModel);
  const canAutoRoute = !isLocal && typeof props.toggleAutoRouter === "function";
  const showAlwaysSearch = canAlwaysSearch(currentModel) && props.webSearchEnabled;

  const toolsAriaLabel =
    activeCount > 0
      ? `${t("composerTools")} · ${t("composerToolsActive").replace("{n}", String(activeCount))}`
      : t("composerTools");

  const handleBeforeOpenModal = () => {
    suppressCloseFocusRef.current = true;
    setOpen(false);
  };

  const handleOpenFiles = () => {
    suppressCloseFocusRef.current = true;
    setOpen(false);
    props.onOpenFiles();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ChatFeatureTooltip id="tools" disabled={open}>
        <PopoverTrigger asChild>
          <ComposerChip
            icon={SlidersHorizontal}
            active={activeCount > 0}
            aria-haspopup="dialog"
            aria-label={toolsAriaLabel}
            className="hidden @xl/chat:inline-flex"
          >
            <span>{t("composerTools")}</span>
            {activeCount > 0 && (
              <span
                aria-hidden="true"
                className="flex h-4 min-w-4 items-center justify-center rounded-full bg-(--accent) px-1 text-xs font-semibold text-(--on-accent)"
              >
                {activeCount}
              </span>
            )}
          </ComposerChip>
        </PopoverTrigger>
      </ChatFeatureTooltip>
      <PopoverContent
        side={props.expandDown ? "bottom" : "top"}
        align="start"
        sideOffset={8}
        collisionPadding={8}
        onCloseAutoFocus={(e) => {
          if (suppressCloseFocusRef.current) {
            e.preventDefault();
            suppressCloseFocusRef.current = false;
          }
        }}
        className="w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-(--line) bg-(--surface) p-2 shadow-(--shadow-elevated)"
      >
        <div className="flex flex-col gap-0.5">
          <ChatFeatureTooltip id="webSearch" side="right">
            <ToolsSwitchRow
              icon={Globe}
              title={t("webSearchToggle")}
              description={!canWebSearch ? t("webSearchNotSupported") : undefined}
              checked={canWebSearch && props.webSearchEnabled}
              disabled={!canWebSearch}
              onToggle={props.toggleWebSearch}
            />
          </ChatFeatureTooltip>
          {showAlwaysSearch && (
            <ChatFeatureTooltip id="alwaysSearch" side="right">
              <ToolsSwitchRow
                icon={Search}
                title={t("alwaysSearch")}
                checked={props.alwaysSearch}
                indented
                onToggle={props.toggleAlwaysSearch}
              />
            </ChatFeatureTooltip>
          )}
          <ChatFeatureTooltip id="autoRouter" side="right">
            <ToolsSwitchRow
              icon={Sparkles}
              title={t("autoRouterTitle")}
              description={
                isLocal
                  ? t("autoRouterDisabledLocal")
                  : props.compareMode
                    ? t("compareChatAutoRouterPaused")
                    : t("composerAutoRouterShortDesc")
              }
              checked={canAutoRoute && !props.compareMode && Boolean(props.autoRouterEnabled)}
              disabled={!canAutoRoute || Boolean(props.compareMode)}
              onToggle={() => props.toggleAutoRouter?.()}
            />
          </ChatFeatureTooltip>
          {typeof props.toggleCompareMode === "function" && (
            <ToolsSwitchRow
              icon={Columns2}
              title={t("compareChatToggle")}
              description={t("compareChatToggleDesc")}
              checked={Boolean(props.compareMode)}
              disabled={props.localSamplingDisabled || Boolean(props.isComparing)}
              onToggle={props.toggleCompareMode}
            />
          )}
        </div>

        {isLocal && (
          <div className="mt-1 flex items-center justify-between gap-2 border-t border-(--line)/70 px-2.5 pt-2 pb-1">
            <span className="text-[13px] font-medium text-(--text)">{t("localSamplingTitle")}</span>
            <LocalSamplingSettings
              currentModel={currentModel}
              thinkingLevel={props.thinkingLevel}
              disabled={props.localSamplingDisabled}
            />
          </div>
        )}

        <div className="my-1.5 border-t border-(--line)/70" />

        <div className="flex flex-col gap-1">
          <ChatFeatureTooltip id="gem" side="right">
            <div className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5">
              <span className="text-[13px] font-medium text-(--text)">{t("gemChip")}</span>
              <GemQuickSwitch
                currentGem={currentGem}
                conversationId={conversationId}
                ensureConversationId={props.ensureConversationId}
                onBeforeOpenModal={handleBeforeOpenModal}
                showPrefix={false}
              />
            </div>
          </ChatFeatureTooltip>
          <ChatFeatureTooltip id="persona" side="right">
            <div className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5">
              <span className="text-[13px] font-medium text-(--text)">{t("personaChip")}</span>
              <PersonaQuickSwitch
                currentPersona={currentPersona}
                conversationId={conversationId}
                ensureConversationId={props.ensureConversationId}
                onBeforeOpenModal={handleBeforeOpenModal}
                showPrefix={false}
              />
            </div>
          </ChatFeatureTooltip>
        </div>

        {currentGem && currentPersona && (
          <div
            role="status"
            className="mt-1.5 flex items-start gap-2 rounded-xl border border-(--warning)/30 bg-(--warning)/10 px-2.5 py-2 text-xs text-(--warning)"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{t("conflictWarning")}</span>
          </div>
        )}

        {fileCount > 0 && (
          <>
            <div className="my-1.5 border-t border-(--line)/70" />
            <ChatFeatureTooltip id="attach" side="right">
              <button
                type="button"
                onClick={handleOpenFiles}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-(--text) transition-colors hover:bg-(--raised) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <span className="flex items-center gap-2.5">
                  <FolderOpen aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                  <span>{t("composerConversationFiles")}</span>
                </span>
                <span className="flex items-center gap-1 text-xs text-(--muted)">
                  <span>{t("composerAttachedCount").replace("{n}", String(fileCount))}</span>
                  <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
                </span>
              </button>
            </ChatFeatureTooltip>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
