"use client";

import { useState, useMemo } from "react";
import { ChevronDown, X } from "lucide-react";
import { isStrataLocalModel } from "@/lib/core/modelRegistry";
import { resolveChatModelDisplay } from "@/lib/core/modelPicker";
import { useRecentModelsStore } from "@/lib/store/recentModelsStore";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsDesktop } from "../../layout/hooks/useIsDesktop";
import { useLanguage } from "../hooks/useLanguage";
import { useLocalLlmHealth } from "../hooks/useLocalLlmHealth";
import LocalLlmStatusDot from "./LocalLlmStatusDot";
import ModelComparisonDialog from "./ModelComparisonDialog";
import ModelPickerList from "./ModelPickerList";
import { ChatFeatureTooltip } from "./ChatFeatureTooltip";

interface ModelSelectorProps {
  currentModelId: string;
  onSelectModel: (id: string) => void;
  isModelAllowed: (id: string) => boolean;
  defaultModelId?: string | null;
  effectiveDefaultModelId?: string;
  onSetDefaultModel?: (id: string | null) => Promise<void> | void;
  isSavingDefaultModel?: boolean;
  disabled: boolean;
  /** If true, dropdown expands downward (landing page). Default: upward (chat view). */
  expandDown?: boolean;
  /** Visual variant: "toolbar" (default, top bar / Novelcrafter) or "inline" (inside chat input bar). */
  variant?: "toolbar" | "inline";
  /** Optional parent callback when mounted inside another modal/sheet (avoids nested Radix modals). */
  onOpenComparison?: () => void;
}

export default function ModelSelector({
  currentModelId,
  onSelectModel,
  isModelAllowed,
  defaultModelId,
  effectiveDefaultModelId,
  onSetDefaultModel,
  isSavingDefaultModel,
  disabled,
  expandDown = false,
  variant = "toolbar",
  onOpenComparison,
}: ModelSelectorProps) {
  const { t } = useLanguage();
  const isDesktop = useIsDesktop();
  const [isOpen, setIsOpen] = useState(false);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const pushRecentModel = useRecentModelsStore((s) => s.pushRecentModel);

  // Reset modal state immediately when disabled (e.g. stream starts) so it never re-opens after stream ends
  if (disabled && isCompareOpen) {
    setIsCompareOpen(false);
  }
  if (disabled && isOpen) {
    setIsOpen(false);
  }

  const modelDisplayName = useMemo(
    () => resolveChatModelDisplay(currentModelId).name,
    [currentModelId]
  );

  const isCurrentLocal = isStrataLocalModel(currentModelId);
  const { status: localStatus } = useLocalLlmHealth({
    active: isCurrentLocal || isOpen || (!onOpenComparison && isCompareOpen),
  });
  const isLocalVisible =
    localStatus === "online" || localStatus === "busy" || localStatus === "offline";

  const isInline = variant === "inline";

  if (disabled) {
    if (isInline) {
      return (
        <div className="h-9 sm:h-10 inline-flex min-w-0 max-w-full overflow-hidden items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-3 text-xs font-semibold text-(--muted) opacity-50 cursor-not-allowed">
          {isCurrentLocal && <LocalLlmStatusDot status={localStatus} />}
          <span className="truncate max-w-[10.5rem] @sm/chat:max-w-[12rem]">
            {modelDisplayName}
          </span>
        </div>
      );
    }
    return (
      <div className="flex items-center rounded-full bg-(--raised) border border-(--line) md:bg-transparent md:border-0 p-1 px-4 py-1.5 opacity-50 cursor-not-allowed">
        <span className="text-xs font-bold text-(--muted)">{modelDisplayName}</span>
      </div>
    );
  }

  const triggerButton = isInline ? (
    <button
      type="button"
      aria-label={`${t("selectModel")}: ${modelDisplayName}`}
      className="h-9 sm:h-10 inline-flex min-w-0 max-w-full overflow-hidden items-center gap-1 sm:gap-1.5 rounded-full px-1.5 sm:px-3 text-xs font-semibold text-(--muted) hover:bg-(--raised-hover) hover:text-(--text) transition-[background-color,color,scale] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none active:scale-[0.97] motion-reduce:active:scale-100"
    >
      {isCurrentLocal && <LocalLlmStatusDot status={localStatus} />}
      <span className="truncate max-w-[10.5rem] @sm/chat:max-w-[12rem]">{modelDisplayName}</span>
      <ChevronDown
        className={`w-3.5 h-3.5 shrink-0 text-(--muted) transition-transform motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
      />
    </button>
  ) : (
    <button
      type="button"
      aria-label={`${t("selectModel")}: ${modelDisplayName}`}
      className="touch-target-44 flex items-center gap-2 rounded-full bg-(--raised) border border-(--line) md:bg-transparent md:border-0 hover:bg-(--raised-hover) p-1 px-4 py-1.5 transition-[background-color,color,scale] duration-150 ease-out md:shadow-none shadow-sm group text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none active:scale-[0.97] motion-reduce:active:scale-100"
    >
      {isCurrentLocal && <LocalLlmStatusDot status={localStatus} />}
      <span className="text-xs font-bold text-(--muted) group-hover:text-(--text) transition-colors">
        {modelDisplayName}
      </span>
      <ChevronDown
        className={`w-3 h-3 text-(--muted) transition-transform motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
      />
    </button>
  );

  const handleSelectAndRecord = (id: string) => {
    onSelectModel(id);
    pushRecentModel(id);
    setIsOpen(false);
  };

  const handleOpenComparison = () => {
    setIsOpen(false);
    if (onOpenComparison) {
      onOpenComparison();
    } else {
      setIsCompareOpen(true);
    }
  };

  const list = (
    <ModelPickerList
      className="flex-1"
      currentModelId={currentModelId}
      isModelAllowed={isModelAllowed}
      defaultModelId={defaultModelId}
      effectiveDefaultModelId={effectiveDefaultModelId}
      onSetDefaultModel={onSetDefaultModel}
      isSavingDefaultModel={isSavingDefaultModel}
      isLocalVisible={isLocalVisible}
      localStatus={localStatus}
      onClose={() => setIsOpen(false)}
      onOpenComparison={handleOpenComparison}
      onSelect={handleSelectAndRecord}
    />
  );

  const comparisonDialog = !onOpenComparison ? (
    <ModelComparisonDialog
      open={isCompareOpen}
      onOpenChange={setIsCompareOpen}
      currentModelId={currentModelId}
      isModelAllowed={isModelAllowed}
      isLocalVisible={isLocalVisible}
      localStatus={localStatus}
      onSelectModel={handleSelectAndRecord}
    />
  ) : null;

  if (!isDesktop) {
    return (
      <>
        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <ChatFeatureTooltip id="modelSelector" disabled={isOpen}>
            <SheetTrigger asChild>{triggerButton}</SheetTrigger>
          </ChatFeatureTooltip>
          <SheetContent
            side="bottom"
            size="full"
            hideCloseButton
            aria-describedby={undefined}
            className="p-0 overflow-hidden"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-(--line) px-4 pb-2.5">
              <SheetTitle className="text-base font-semibold text-(--text)">
                {t("modelPickerTitle")}
              </SheetTitle>
              <SheetClose
                aria-label={t("close")}
                className="touch-target-44 inline-flex h-8 w-8 items-center justify-center rounded-lg text-(--muted) transition-[background-color,color,scale] duration-150 ease-out hover:bg-(--raised) hover:text-(--text) active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </SheetClose>
            </div>
            {list}
          </SheetContent>
        </Sheet>
        {comparisonDialog}
      </>
    );
  }

  return (
    <>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <ChatFeatureTooltip id="modelSelector" disabled={isOpen}>
          <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
        </ChatFeatureTooltip>
        <PopoverContent
          side={expandDown ? "bottom" : "top"}
          align={isInline ? "end" : "start"}
          collisionPadding={12}
          sideOffset={8}
          aria-label={t("modelPickerTitle")}
          className="flex max-h-[min(480px,var(--radix-popover-content-available-height,480px))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-(--line) bg-(--surface) p-0 shadow-(--shadow-elevated)"
        >
          {list}
        </PopoverContent>
      </Popover>
      {comparisonDialog}
    </>
  );
}
