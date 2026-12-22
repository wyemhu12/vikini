// /app/features/novelcrafter/components/CodexChipEditor.tsx
"use client";

import React, { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface CodexChipEditorProps {
  label: string;
  placeholder: string;
  chips: readonly string[];
  maxChips: number;
  maxChars: number;
  onChange: (next: string[]) => void;
}

export default function CodexChipEditor({
  label,
  placeholder,
  chips,
  maxChips,
  maxChars,
  onChange,
}: CodexChipEditorProps) {
  const { t } = useLanguage();
  const inputId = useId();
  const [draft, setDraft] = useState("");

  const addChip = () => {
    const clean = draft.trim().slice(0, maxChars).trim();
    if (!clean || chips.length >= maxChips) {
      return;
    }
    const key = clean.normalize("NFC").toLowerCase();
    if (!chips.some((c) => c.normalize("NFC").toLowerCase() === key)) {
      onChange([...chips, clean]);
    }
    setDraft("");
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-medium text-(--muted)">
        {label}
      </label>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <span
              key={chip}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-(--raised) border border-(--line) text-xs text-(--text)"
            >
              <span>{chip}</span>
              <button
                type="button"
                aria-label={`${t("delete")} ${chip}`}
                onClick={() => onChange(chips.filter((c) => c !== chip))}
                className="text-(--muted) hover:text-(--danger) focus-visible:ring-2 focus-visible:ring-(--ring) rounded-full"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-1.5">
        <input
          id={inputId}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              addChip();
            }
          }}
          placeholder={placeholder}
          className="flex-1 h-9 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
        />
        <NovelcrafterActionTooltip content={t("ncTipCodexChipAdd")} side="top">
          <button
            type="button"
            onClick={addChip}
            disabled={!draft.trim() || chips.length >= maxChips}
            aria-label={`${t("ncTipCodexChipAdd")}: ${label}`}
            className="h-9 px-2.5 rounded-lg border border-(--line) bg-(--raised) hover:bg-(--raised-hover) text-xs text-(--accent) disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </NovelcrafterActionTooltip>
      </div>
    </div>
  );
}
