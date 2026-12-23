// /app/features/novelcrafter/components/CodexAutoExtractModal.tsx
"use client";

import React from "react";
import { Check, Loader2, Sparkles, TriangleAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import type { CodexExtractProposals } from "@/lib/features/novelcrafter/codexExtract";
import { CODEX_CATEGORY_META } from "./codexCategoryMeta";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

interface CodexAutoExtractModalProps {
  isOpen: boolean;
  scope: "chapter" | "story";
  isScanning: boolean;
  proposals: CodexExtractProposals | null;
  truncatedChaptersCount: number;
  errorMessage?: string | null;
  selectedNewIds: ReadonlySet<string>;
  selectedUpdateIds: ReadonlySet<string>;
  onClose: () => void;
  onRunScan: (scope: "chapter" | "story") => void;
  onToggleNewId: (id: string) => void;
  onToggleUpdateId: (id: string) => void;
  onApplySelected: () => void;
}

export default function CodexAutoExtractModal({
  isOpen,
  scope,
  isScanning,
  proposals,
  truncatedChaptersCount,
  errorMessage = null,
  selectedNewIds,
  selectedUpdateIds,
  onClose,
  onRunScan,
  onToggleNewId,
  onToggleUpdateId,
  onApplySelected,
}: CodexAutoExtractModalProps) {
  const { t } = useLanguage();
  const totalSelected = selectedNewIds.size + selectedUpdateIds.size;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85dvh] flex flex-col">
        <DialogHeader>
          <div className="flex items-center gap-2 min-w-0 pr-8">
            <DialogTitle className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-(--accent) shrink-0" aria-hidden="true" />
              <span className="truncate">{t("novelcrafterCodexAutoExtractTitle")}</span>
            </DialogTitle>
            <NovelcrafterHelpButton topicId="codex_auto_extract" side="bottom" align="start" />
          </div>
          <DialogDescription>{t("novelcrafterCodexAutoExtractDesc")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-y border-(--line)">
          <div className="inline-flex rounded-xl border border-(--line) bg-(--surface) p-1 gap-1">
            {(["chapter", "story"] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                aria-pressed={scope === sc}
                disabled={isScanning}
                onClick={() => onRunScan(sc)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors",
                  scope === sc
                    ? "bg-(--soft) text-(--accent)"
                    : "text-(--muted) hover:text-(--text)"
                )}
              >
                {sc === "chapter"
                  ? t("novelcrafterCodexAutoExtractScopeChapter")
                  : t("novelcrafterCodexAutoExtractScopeStory")}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => onRunScan(scope)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-(--accent) text-(--on-accent) text-xs font-semibold disabled:opacity-50"
          >
            {isScanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{t("novelcrafterCodexAutoExtractScanBtn")}</span>
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-4 py-2 custom-scrollbar">
          {truncatedChaptersCount > 0 && (
            <div className="rounded-xl border border-(--warning)/40 bg-(--warning)/10 px-3 py-2 text-xs text-(--warning) flex items-center gap-2">
              <TriangleAlert className="w-4 h-4 shrink-0" />
              <span>
                {t("novelcrafterCodexAutoExtractTruncatedWarn").replace(
                  "{count}",
                  String(truncatedChaptersCount)
                )}
              </span>
            </div>
          )}

          {!isScanning && errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-(--danger)/30 bg-(--danger)/10 px-3 py-2.5 text-xs text-(--danger) flex items-start gap-2"
            >
              <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {isScanning && (
            <div className="space-y-2 py-4">
              <div className="h-14 rounded-xl bg-(--raised) animate-pulse" />
              <div className="h-14 rounded-xl bg-(--raised) animate-pulse" />
              <div className="h-14 rounded-xl bg-(--raised) animate-pulse" />
            </div>
          )}

          {!isScanning && !proposals && (
            <p className="text-xs text-(--muted) text-center py-8">
              {t("novelcrafterCodexAutoExtractEmpty")}
            </p>
          )}

          {!isScanning && proposals && (
            <>
              {proposals.newEntries.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-(--text)">
                    {t("novelcrafterCodexAutoExtractNewGroup").replace(
                      "{count}",
                      String(proposals.newEntries.length)
                    )}
                  </h4>
                  {proposals.newEntries.map((item) => {
                    const checked = selectedNewIds.has(item.tempId);
                    const meta = CODEX_CATEGORY_META[item.category];
                    return (
                      <label
                        key={item.tempId}
                        className={cn(
                          "flex items-start gap-3 rounded-xl border p-3 cursor-pointer text-xs",
                          checked
                            ? "border-(--accent) bg-(--soft)/60"
                            : "border-(--line) bg-(--surface)"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleNewId(item.tempId)}
                          className="mt-0.5 accent-(--accent)"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-(--text)">{item.name}</span>
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-full border text-xs",
                                meta.badgeClass
                              )}
                            >
                              {t(meta.labelKey)}
                            </span>
                            {item.role && <span className="text-(--muted)">· {item.role}</span>}
                          </div>
                          {item.summary && <p className="text-(--muted)">{item.summary}</p>}
                          {item.description && (
                            <p className="text-(--muted) line-clamp-2">{item.description}</p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              {proposals.updates.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-(--text)">
                    {t("novelcrafterCodexAutoExtractUpdatesGroup").replace(
                      "{count}",
                      String(proposals.updates.length)
                    )}
                  </h4>
                  {proposals.updates.map((u) => {
                    const checked = selectedUpdateIds.has(u.proposalId);
                    return (
                      <label
                        key={u.proposalId}
                        className={cn(
                          "flex items-start gap-3 rounded-xl border p-3 cursor-pointer text-xs",
                          checked
                            ? "border-(--accent) bg-(--soft)/60"
                            : "border-(--line) bg-(--surface)"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleUpdateId(u.proposalId)}
                          className="mt-0.5 accent-(--accent)"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-semibold text-(--text)">{u.targetEntryName}</div>
                          {u.addAliases && u.addAliases.length > 0 && (
                            <p className="text-(--muted)">
                              {`+ ${t("novelcrafterCodexAliasesLabel")}: ${u.addAliases.join(", ")}`}
                            </p>
                          )}
                          {u.descriptionAppend && (
                            <p className="text-(--muted)">+ {u.descriptionAppend}</p>
                          )}
                          {u.progression && (
                            <p className="text-(--accent)">
                              {`[${u.progression.chapterTitle}] ${u.progression.note}`}
                            </p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              {proposals.newEntries.length === 0 && proposals.updates.length === 0 && (
                <p className="text-xs text-(--muted) text-center py-6">
                  {t("novelcrafterCodexAutoExtractEmpty")}
                </p>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-(--line) bg-(--surface) text-xs font-medium text-(--text)"
          >
            {t("cancel")}
          </button>
          <button
            type="button"
            disabled={totalSelected === 0 || isScanning}
            onClick={onApplySelected}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-(--accent) text-(--on-accent) text-xs font-semibold disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {t("novelcrafterCodexAutoExtractApplyBtn").replace("{count}", String(totalSelected))}
            </span>
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
