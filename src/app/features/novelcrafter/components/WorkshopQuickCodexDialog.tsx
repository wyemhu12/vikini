// /app/features/novelcrafter/components/WorkshopQuickCodexDialog.tsx
"use client";

import React, { useEffect, useState } from "react";
import { BookPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CODEX_CATEGORIES,
  MAX_CODEX_DESCRIPTION_CHARS,
  MAX_CODEX_SUMMARY_CHARS,
  type CodexCategory,
  type CodexEntry,
} from "@/lib/features/novelcrafter/codexSchemas";
import { extractCodexDraftFromReply } from "@/lib/features/novelcrafter/workshopChatPrompt";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { CODEX_CATEGORY_META } from "./codexCategoryMeta";

export interface WorkshopQuickCodexDialogProps {
  open: boolean;
  sourceReplyText: string;
  onClose: () => void;
  onSaveEntry: (entry: CodexEntry) => void;
}

export default function WorkshopQuickCodexDialog({
  open,
  sourceReplyText,
  onClose,
  onSaveEntry,
}: WorkshopQuickCodexDialogProps) {
  const { t } = useLanguage();
  const [category, setCategory] = useState<CodexCategory>("lore");
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!open || !sourceReplyText) return;
    const draft = extractCodexDraftFromReply(sourceReplyText);
    setCategory(draft.category);
    setName(draft.name);
    setSummary(draft.summary);
    setDescription(draft.description);
  }, [open, sourceReplyText]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    onSaveEntry({
      id: `codex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category,
      name: cleanName.slice(0, 150),
      role: "",
      summary: summary.trim().slice(0, MAX_CODEX_SUMMARY_CHARS),
      description: description.trim().slice(0, MAX_CODEX_DESCRIPTION_CHARS),
      visibleToAI: true,
    });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md bg-(--surface) border-(--line) text-(--text)">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <BookPlus className="w-4 h-4 text-(--accent)" />
            <span>{t("novelcrafterWorkshopQuickCodexTitle")}</span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t("novelcrafterWorkshopQuickCodexDesc")}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label
              htmlFor="nc-quick-codex-category"
              className="block text-xs font-medium text-(--muted) mb-1"
            >
              {t("novelcrafterCodexFieldCategory")}
            </label>
            <select
              id="nc-quick-codex-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as CodexCategory)}
              className="w-full rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-sm text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              {CODEX_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {t(CODEX_CATEGORY_META[cat].labelKey)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="nc-quick-codex-name"
              className="block text-xs font-medium text-(--muted) mb-1"
            >
              {t("novelcrafterCodexFieldName")}
            </label>
            <input
              id="nc-quick-codex-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={150}
              required
              className="w-full rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-sm text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            />
          </div>

          <div>
            <label
              htmlFor="nc-quick-codex-summary"
              className="block text-xs font-medium text-(--muted) mb-1"
            >
              {t("novelcrafterCodexFieldSummary")}
            </label>
            <input
              id="nc-quick-codex-summary"
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              maxLength={MAX_CODEX_SUMMARY_CHARS}
              placeholder={t("novelcrafterCodexFieldSummaryPlaceholder")}
              className="w-full rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-sm text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            />
          </div>

          <div>
            <label
              htmlFor="nc-quick-codex-desc"
              className="block text-xs font-medium text-(--muted) mb-1"
            >
              {t("novelcrafterCodexFieldDescription")}
            </label>
            <textarea
              id="nc-quick-codex-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={MAX_CODEX_DESCRIPTION_CHARS}
              placeholder={t("novelcrafterCodexFieldDescriptionPlaceholder")}
              className="w-full rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-sm text-(--text) resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-(--line) bg-(--raised) px-3 py-1.5 text-xs font-medium text-(--text) hover:bg-(--raised-hover)"
            >
              {t("cancel")}
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              data-testid="workshop-quick-codex-save"
              className="rounded-lg bg-(--accent) px-3 py-1.5 text-xs font-semibold text-(--on-accent) hover:opacity-90 disabled:opacity-50"
            >
              {t("save")}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
