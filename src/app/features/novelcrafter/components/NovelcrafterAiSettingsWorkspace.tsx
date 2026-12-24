// /app/features/novelcrafter/components/NovelcrafterAiSettingsWorkspace.tsx
"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Info, KeyRound, Languages } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { PromptStudioPreviewSource } from "@/lib/features/novelcrafter/promptStudioPreview";
import { usePromptStudioStore } from "@/lib/features/novelcrafter/promptStudioStore";
import type { NovelcrafterAiOutputLanguage } from "@/lib/features/novelcrafter/types";
import { useByokStore } from "@/lib/store/byokStore";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { PromptTestRunContext } from "../hooks/usePromptTestRun";
import { usePromptStudioController } from "../hooks/usePromptStudioController";
import { hasActiveOverlayInDom } from "../utils/novelcrafterKeyboard";
import NovelcrafterInheritanceTable, {
  type NovelcrafterInheritanceTableProps,
} from "./NovelcrafterInheritanceTable";
import PromptStudioActionEditor from "./prompt-studio/PromptStudioActionEditor";
import PromptStudioActionList from "./prompt-studio/PromptStudioActionList";
import PromptStudioPresetBar from "./prompt-studio/PromptStudioPresetBar";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

export type NovelcrafterAiSettingsWorkspaceProps = NovelcrafterInheritanceTableProps & {
  onClose?: () => void;
  backHref?: string;
  initialTab?: "defaults" | "studio";
  /** Current story data for the Prompt Studio preview (sample data when omitted). */
  previewSource?: PromptStudioPreviewSource;
  testRunContext?: PromptTestRunContext;
};

type SettingsTab = "defaults" | "studio";

/** AI Settings: shared back navigation, preset bar, and 2 full-width tabs (Defaults + Prompt Studio IDE). */
export default function NovelcrafterAiSettingsWorkspace({
  previewSource,
  testRunContext,
  onClose,
  backHref,
  initialTab = "defaults",
  ...inheritanceProps
}: NovelcrafterAiSettingsWorkspaceProps) {
  const { t } = useLanguage();
  const c = usePromptStudioController(previewSource);
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const showPromptInspector = usePromptStudioStore((s) => s.settings.showPromptInspector);
  const setShowPromptInspector = usePromptStudioStore((s) => s.setShowPromptInspector);
  const aiOutputLanguage = usePromptStudioStore((s) => s.settings.aiOutputLanguage);
  const setAiOutputLanguage = usePromptStudioStore((s) => s.setAiOutputLanguage);
  const byokConfigured = useByokStore((s) => s.configured);
  const byokKeyHint = useByokStore((s) => s.keyHint);
  const byokLoading = useByokStore((s) => s.loading);
  const byokLoaded = useByokStore((s) => s.loaded);
  const baseId = useId();
  const { isDirty, confirmDiscardDirtyDraft } = c;

  const requestSwitchTab = useCallback(
    (nextTab: SettingsTab) => {
      if (nextTab === tab) return;
      if (!isDirty) {
        setTab(nextTab);
        return;
      }
      void confirmDiscardDirtyDraft().then((ok) => {
        if (ok) setTab(nextTab);
      });
    },
    [confirmDiscardDirtyDraft, isDirty, tab]
  );

  const requestClose = useCallback(() => {
    if (!onClose) return;
    if (!isDirty) {
      onClose();
      return;
    }
    void confirmDiscardDirtyDraft().then((ok) => {
      if (ok) onClose();
    });
  }, [confirmDiscardDirtyDraft, isDirty, onClose]);

  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || hasActiveOverlayInDom()) {
        return;
      }
      requestClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, requestClose]);

  const tabs: ReadonlyArray<{ id: SettingsTab; label: string }> = [
    { id: "defaults", label: t("novelcrafterAiSettingsTabDefaults") },
    { id: "studio", label: t("novelcrafterAiSettingsTabPromptStudio") },
  ];
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const targetTab = tabs[nextIdx].id;
    requestSwitchTab(targetTab);
    tabRefs.current[nextIdx]?.focus();
  };

  const showUtilityRow = Boolean(onClose || backHref || tab === "studio");

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col bg-(--bg) text-(--text)">
      {showUtilityRow && (
        <div className="shrink-0 px-4 md:px-6 pt-2.5 pb-1 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {onClose ? (
              <button
                type="button"
                onClick={requestClose}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-(--line) bg-(--surface) hover:bg-(--raised) text-xs font-medium text-(--text) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-(--accent)" />
                <span>{t("novelcrafterPromptStudioBack")}</span>
              </button>
            ) : backHref ? (
              <Link
                href={backHref}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-(--line) bg-(--surface) hover:bg-(--raised) text-xs font-medium text-(--text) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-(--accent)" />
                <span>{t("novelcrafterPromptStudioBack")}</span>
              </Link>
            ) : null}

            {tab === "studio" && (
              <span className="hidden sm:inline text-xs sm:text-sm text-(--faint) truncate">
                {inheritanceProps.storyTitle}
              </span>
            )}
          </div>

          {tab === "studio" && c.isHydrated && (
            <PromptStudioPresetBar
              activePresetId={c.settings.activePresetId}
              customPresets={c.settings.customPresets}
              onApplyPreset={c.handleApplyPreset}
              onSaveAsPreset={c.handleSaveAsPreset}
              onDeletePreset={(id) => void c.handleDeletePreset(id)}
              onExportPresetJson={c.handleExportPresetJson}
              onImportPresetJson={(file) => void c.handleImportPresetJson(file)}
              onResetAll={() => void c.handleResetAll()}
            />
          )}
        </div>
      )}

      <div
        role="tablist"
        aria-label={t("novelcrafterRoutingButton")}
        className="shrink-0 flex items-center gap-1 px-4 md:px-6 pt-1 border-b border-(--line)"
      >
        {tabs.map((item, idx) => (
          <button
            key={item.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`${baseId}-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => requestSwitchTab(item.id)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            className={cn(
              "px-3.5 py-2 -mb-px border-b-2 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
              tab === item.id
                ? "border-(--accent) text-(--text)"
                : "border-transparent text-(--muted) hover:text-(--text)"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "defaults" ? (
        <div
          role="tabpanel"
          id={`${baseId}-panel-defaults`}
          aria-labelledby={`${baseId}-tab-defaults`}
          className="flex-1 min-h-0 flex flex-col overflow-y-auto custom-scrollbar"
        >
          <div className="px-4 md:px-6 pt-3 shrink-0 space-y-2.5">
            <div
              data-testid="nc-byok-status-card"
              className="rounded-xl border border-(--line) bg-(--surface) px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--text)">
                  <KeyRound className="w-3.5 h-3.5 text-(--accent) shrink-0" />
                  <span>{t("novelcrafterByokCardTitle")}</span>
                </div>
                <p className="text-xs text-(--muted) mt-0.5">
                  {byokConfigured
                    ? t("novelcrafterByokCardActiveDesc")
                    : t("novelcrafterByokCardInactiveDesc")}
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                {byokLoading && !byokLoaded ? (
                  <Skeleton className="h-6 w-24 rounded-full" />
                ) : byokConfigured ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-(--success)/30 bg-(--success)/10 px-2.5 py-1 text-xs font-medium text-(--success)">
                    <span className="h-1.5 w-1.5 rounded-full bg-(--success)" aria-hidden="true" />
                    <span>
                      {t("novelcrafterByokStatusActive")}
                      {byokKeyHint ? ` (${byokKeyHint})` : ""}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--muted)">
                    {t("novelcrafterByokStatusInactive")}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-(--line) bg-(--surface) px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--text)">
                  <Languages className="w-3.5 h-3.5 text-(--accent) shrink-0" />
                  <span>{t("novelcrafterAiOutputLanguageLabel")}</span>
                </div>
                <p className="text-xs text-(--muted) mt-0.5">
                  {t("novelcrafterAiOutputLanguageDesc")}
                </p>
              </div>
              <div
                role="radiogroup"
                aria-label={t("novelcrafterAiOutputLanguageLabel")}
                data-testid="nc-ai-output-language-group"
                className="self-start sm:self-center inline-flex items-center rounded-lg border border-(--line) bg-(--raised) p-0.5 gap-0.5 shrink-0"
              >
                {(
                  [
                    { id: "off", label: t("novelcrafterAiOutputLanguageOff") },
                    { id: "vi", label: t("novelcrafterAiOutputLanguageVi") },
                    { id: "en", label: t("novelcrafterAiOutputLanguageEn") },
                  ] as const satisfies ReadonlyArray<{
                    id: NovelcrafterAiOutputLanguage;
                    label: string;
                  }>
                ).map((opt) => {
                  const active = aiOutputLanguage === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`nc-ai-output-language-${opt.id}`}
                      onClick={() => setAiOutputLanguage(opt.id)}
                      className={cn(
                        "min-h-8 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                        active
                          ? "bg-(--accent) text-(--on-accent)"
                          : "text-(--muted) hover:text-(--text)"
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-(--line) bg-(--surface) px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--text)">
                  <Info className="w-3.5 h-3.5 text-(--accent) shrink-0" />
                  <span>{t("novelcrafterPromptInspectorToggleLabel")}</span>
                  <NovelcrafterHelpButton topicId="prompt_inspector" side="bottom" align="start" />
                </div>
                <p className="text-xs text-(--muted) mt-0.5">
                  {t("novelcrafterPromptInspectorToggleDesc")}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showPromptInspector}
                aria-label={t("novelcrafterPromptInspectorToggleLabel")}
                data-testid="prompt-inspector-toggle"
                onClick={() => setShowPromptInspector(!showPromptInspector)}
                className={cn(
                  "h-6 w-11 rounded-full p-0.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  showPromptInspector ? "bg-(--accent)" : "bg-(--line)"
                )}
              >
                <span
                  className={cn(
                    "block h-5 w-5 rounded-full bg-(--surface) shadow-xs transition-transform",
                    showPromptInspector ? "translate-x-5" : "translate-x-0"
                  )}
                />
              </button>
            </div>
          </div>
          <NovelcrafterInheritanceTable {...inheritanceProps} />
        </div>
      ) : (
        <section
          role="tabpanel"
          id={`${baseId}-panel-studio`}
          aria-labelledby={`${baseId}-tab-studio`}
          className="flex-1 min-h-0 flex flex-col bg-(--surface) overflow-y-auto md:overflow-hidden"
        >
          <h1 className="sr-only">{t("novelcrafterPromptStudioPaneTitle")}</h1>

          <div className="flex flex-col shrink-0 md:shrink md:flex-1 md:min-h-0 md:flex-row md:overflow-hidden">
            {!c.isHydrated ? (
              <div className="p-4 w-full space-y-3">
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-64 w-full rounded-xl" />
              </div>
            ) : (
              <>
                <PromptStudioActionList
                  selectedKey={c.selectedKey}
                  onSelectKey={(key) => void c.requestSelectKey(key)}
                  isActionCustomized={c.isActionCustomized}
                />

                <PromptStudioActionEditor
                  selectedKey={c.selectedKey}
                  draftDirective={c.draftDirective}
                  onChangeDirective={c.setDraftDirective}
                  draftNodes={c.draftNodes}
                  requiredNodes={c.requiredNodes}
                  onToggleNode={c.toggleNode}
                  isDirty={c.isDirty}
                  isCustomized={c.isActionCustomized(c.selectedKey)}
                  previewResult={c.previewResult}
                  onSave={c.saveDraft}
                  onResetAction={c.resetCurrentAction}
                  testRunContext={testRunContext}
                />
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
