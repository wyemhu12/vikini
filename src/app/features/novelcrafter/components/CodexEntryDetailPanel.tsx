// /app/features/novelcrafter/components/CodexEntryDetailPanel.tsx
"use client";

import React, { useState } from "react";
import {
  ArrowUpRight,
  Eye,
  EyeOff,
  Link2,
  Lock,
  Pin,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import { computeCodexEntityMentions } from "@/lib/features/novelcrafter/characterMentions";
import {
  CODEX_CATEGORIES,
  MAX_CODEX_APPEARANCE_CHARS,
  MAX_CODEX_DESCRIPTION_CHARS,
  MAX_CODEX_PRIVATE_NOTES_CHARS,
  MAX_CODEX_RELATIONS,
  MAX_CODEX_SUMMARY_CHARS,
  MAX_CODEX_TAGS,
  MAX_CODEX_TAG_CHARS,
  type CodexCategory,
  type CodexEntry,
} from "@/lib/features/novelcrafter/codexSchemas";
import {
  MAX_CODEX_ALIASES,
  MAX_CODEX_ALIAS_CHARS,
  type NovelcrafterChapter,
} from "@/lib/features/novelcrafter/types";
import { CODEX_CATEGORY_META } from "./codexCategoryMeta";
import CodexProgressionsSection from "./CodexProgressionsSection";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

interface ChipInputSectionProps {
  label: string;
  placeholder: string;
  chips: readonly string[];
  maxChips: number;
  maxChars: number;
  onChange: (next: string[]) => void;
}

function CodexChipEditor({
  label,
  placeholder,
  chips,
  maxChips,
  maxChars,
  onChange,
}: ChipInputSectionProps) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState("");
  const addChip = () => {
    const clean = draft.trim().slice(0, maxChars).trim();
    if (!clean || chips.length >= maxChips) return;
    const key = clean.normalize("NFC").toLowerCase();
    if (!chips.some((c) => c.normalize("NFC").toLowerCase() === key)) onChange([...chips, clean]);
    setDraft("");
  };

  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-(--muted)">{label}</div>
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
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              addChip();
            }
          }}
          placeholder={placeholder}
          className="flex-1 h-9 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
        />
        <button
          type="button"
          onClick={addChip}
          disabled={!draft.trim() || chips.length >= maxChips}
          aria-label={label}
          className="h-9 px-2.5 rounded-lg border border-(--line) bg-(--raised) hover:bg-(--raised-hover) text-xs text-(--accent) disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export interface CodexEntryDetailPanelProps {
  entry: CodexEntry;
  allEntries: readonly CodexEntry[];
  chapters: readonly NovelcrafterChapter[];
  onUpdateEntry: (patch: Partial<Omit<CodexEntry, "id">>) => void;
  onDeleteEntry: () => void;
  onSelectRelatedEntry?: (entryId: string) => void;
  onOpenChapter?: (chapterId: string) => void;
  onClose?: () => void;
}

const INPUT_CLS =
  "w-full h-9 rounded-lg border border-(--line) bg-(--surface) px-3 text-xs md:text-sm text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none";
const TEXTAREA_CLS =
  "w-full rounded-lg border border-(--line) bg-(--surface) px-3 py-2 text-xs md:text-sm text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none resize-y";

export default function CodexEntryDetailPanel({
  entry,
  allEntries,
  chapters,
  onUpdateEntry,
  onDeleteEntry,
  onSelectRelatedEntry,
  onOpenChapter,
  onClose,
}: CodexEntryDetailPanelProps) {
  const { t } = useLanguage();
  const [relTargetId, setRelTargetId] = useState("");
  const [relLabel, setRelLabel] = useState("");

  const otherEntries = allEntries.filter((other) => other.id !== entry.id);
  const entryNameById = new Map(allEntries.map((item) => [item.id, item.name]));
  const effectiveRelTargetId =
    relTargetId && otherEntries.some((o) => o.id === relTargetId)
      ? relTargetId
      : (otherEntries[0]?.id ?? "");

  const mentions = computeCodexEntityMentions(entry, chapters);
  const privateNotesExposed = entry.privateNotesVisibleToAI === true;

  const handleAddRelation = () => {
    if (!effectiveRelTargetId) return;
    const current = entry.relations ?? [];
    if (current.length >= MAX_CODEX_RELATIONS) return;
    const nextRel = {
      id: `rel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetId: effectiveRelTargetId,
      label: relLabel.trim().slice(0, 120),
    };
    onUpdateEntry({ relations: [...current, nextRel] });
    setRelLabel("");
  };

  return (
    <div className="p-4 space-y-4 text-xs" data-testid={`codex-detail-${entry.id}`}>
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-(--line)">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={entry.category}
            onChange={(e) => onUpdateEntry({ category: e.target.value as CodexCategory })}
            aria-label={t("novelcrafterCodexFieldCategory")}
            className="h-8 rounded-lg border border-(--line) bg-(--raised) px-2.5 text-xs font-medium text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            {CODEX_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t(CODEX_CATEGORY_META[cat].labelKey)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onUpdateEntry({ visibleToAI: !entry.visibleToAI })}
            aria-pressed={entry.visibleToAI}
            className={cn(
              "inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-xs font-medium focus-visible:ring-2 focus-visible:ring-(--ring)",
              entry.visibleToAI
                ? "bg-(--success)/12 text-(--success) border-(--success)/30"
                : "bg-(--raised) text-(--muted) border-(--line)"
            )}
          >
            {entry.visibleToAI ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            <span>
              {entry.visibleToAI ? t("novelcrafterVisibleToAI") : t("novelcrafterHiddenFromAI")}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateEntry({ alwaysInclude: !entry.alwaysInclude })}
            aria-pressed={Boolean(entry.alwaysInclude)}
            className={cn(
              "inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-xs font-medium focus-visible:ring-2 focus-visible:ring-(--ring)",
              entry.alwaysInclude
                ? "bg-(--soft) text-(--accent) border-(--accent)"
                : "bg-(--surface) text-(--muted) border-(--line)"
            )}
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{t("novelcrafterCodexAlwaysInclude")}</span>
          </button>
          <NovelcrafterHelpButton topicId="codex_always_include" side="bottom" align="start" />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onDeleteEntry}
            aria-label={t("delete")}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-(--line) text-(--muted) hover:text-(--danger) hover:bg-(--raised) focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t("close")}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised) focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Group 1: Identity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium text-(--muted)">
            {t("novelcrafterCodexFieldName")}
          </label>
          <input
            type="text"
            value={entry.name}
            onChange={(e) => onUpdateEntry({ name: e.target.value.slice(0, 150) })}
            className={INPUT_CLS}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-(--muted)">
            {t("novelcrafterCodexFieldRole")}
          </label>
          <input
            type="text"
            value={entry.role}
            onChange={(e) => onUpdateEntry({ role: e.target.value.slice(0, 150) })}
            placeholder={t("novelcrafterCodexFieldRolePlaceholder")}
            className={INPUT_CLS}
          />
        </div>
      </div>

      {entry.category === "character" && (
        <label className="inline-flex items-center gap-2 text-xs text-(--text) cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(entry.isPovCharacter)}
            onChange={(e) => onUpdateEntry({ isPovCharacter: e.target.checked })}
            className="rounded border-(--line) accent-(--accent)"
          />
          <span>{t("novelcrafterCodexPovCharacterLabel")}</span>
        </label>
      )}

      <div className="space-y-1">
        <label className="text-xs font-medium text-(--muted)">
          {t("novelcrafterCodexFieldSummary")}
        </label>
        <input
          type="text"
          value={entry.summary}
          onChange={(e) =>
            onUpdateEntry({ summary: e.target.value.slice(0, MAX_CODEX_SUMMARY_CHARS) })
          }
          placeholder={t("novelcrafterCodexFieldSummaryPlaceholder")}
          className={INPUT_CLS}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <CodexChipEditor
          label={t("novelcrafterCodexAliasesLabel")}
          placeholder={t("novelcrafterCodexAddAliasPlaceholder")}
          chips={entry.aliases ?? []}
          maxChips={MAX_CODEX_ALIASES}
          maxChars={MAX_CODEX_ALIAS_CHARS}
          onChange={(next) => onUpdateEntry({ aliases: next.length > 0 ? next : undefined })}
        />
        <CodexChipEditor
          label={t("novelcrafterCodexFieldTags")}
          placeholder={t("novelcrafterCodexFieldTagsPlaceholder")}
          chips={entry.tags ?? []}
          maxChips={MAX_CODEX_TAGS}
          maxChars={MAX_CODEX_TAG_CHARS}
          onChange={(next) => onUpdateEntry({ tags: next.length > 0 ? next : undefined })}
        />
      </div>

      {/* Group 2: Description & Appearance */}
      {(
        [
          {
            key: "description",
            label: t("novelcrafterCodexFieldDescription"),
            placeholder: t("novelcrafterCodexFieldDescriptionPlaceholder"),
            rows: 4,
            maxLen: MAX_CODEX_DESCRIPTION_CHARS,
            value: entry.description,
            visible: entry.descriptionVisibleToAI !== false,
            onToggleVisible: () =>
              onUpdateEntry({ descriptionVisibleToAI: entry.descriptionVisibleToAI === false }),
            onChangeVal: (val: string) => onUpdateEntry({ description: val }),
          },
          {
            key: "appearance",
            label: t("novelcrafterCodexFieldAppearance"),
            placeholder: t("novelcrafterCodexFieldAppearancePlaceholder"),
            rows: 2,
            maxLen: MAX_CODEX_APPEARANCE_CHARS,
            value: entry.appearance ?? "",
            visible: entry.appearanceVisibleToAI !== false,
            onToggleVisible: () =>
              onUpdateEntry({ appearanceVisibleToAI: entry.appearanceVisibleToAI === false }),
            onChangeVal: (val: string) => onUpdateEntry({ appearance: val || undefined }),
          },
        ] as const
      ).map((field) => (
        <div key={field.key} className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-(--muted)">{field.label}</label>
            <button
              type="button"
              onClick={field.onToggleVisible}
              className="inline-flex items-center gap-1 text-xs text-(--muted) hover:text-(--text)"
            >
              {field.visible ? (
                <Eye className="w-3.5 h-3.5 text-(--success)" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <textarea
            rows={field.rows}
            value={field.value}
            onChange={(e) => field.onChangeVal(e.target.value.slice(0, field.maxLen))}
            placeholder={field.placeholder}
            className={TEXTAREA_CLS}
          />
        </div>
      ))}

      {/* Group 3: Structured Relations */}
      <div className="space-y-2 pt-2 border-t border-(--line)">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--text)">
            <Link2 className="w-3.5 h-3.5 text-(--accent)" aria-hidden="true" />
            <span>{t("novelcrafterCodexRelationsLabel")}</span>
            <NovelcrafterHelpButton topicId="codex_relations" side="bottom" align="start" />
          </span>
          <button
            type="button"
            onClick={() =>
              onUpdateEntry({ relationsVisibleToAI: entry.relationsVisibleToAI === false })
            }
            className="inline-flex items-center gap-1 text-xs text-(--muted) hover:text-(--text)"
          >
            {entry.relationsVisibleToAI !== false ? (
              <Eye className="w-3.5 h-3.5 text-(--success)" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {(entry.relations?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {entry.relations?.map((rel) => {
              const targetName = entryNameById.get(rel.targetId) ?? rel.targetId;
              return (
                <span
                  key={rel.id}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-(--raised) border border-(--line) text-xs text-(--text)"
                >
                  <button
                    type="button"
                    onClick={() => onSelectRelatedEntry?.(rel.targetId)}
                    className="font-medium text-(--accent) hover:underline"
                  >
                    {targetName}
                  </button>
                  {rel.label && <span className="text-(--muted)">({rel.label})</span>}
                  <button
                    type="button"
                    aria-label={t("delete")}
                    onClick={() =>
                      onUpdateEntry({
                        relations: (entry.relations ?? []).filter((r) => r.id !== rel.id),
                      })
                    }
                    className="text-(--muted) hover:text-(--danger)"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {otherEntries.length > 0 && (
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={effectiveRelTargetId}
              onChange={(e) => setRelTargetId(e.target.value)}
              aria-label={t("novelcrafterCodexRelationsTargetPlaceholder")}
              className="h-9 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) sm:max-w-[160px]"
            >
              {otherEntries.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={relLabel}
              onChange={(e) => setRelLabel(e.target.value)}
              placeholder={t("novelcrafterCodexRelationsNotePlaceholder")}
              className="flex-1 h-9 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) placeholder:text-(--faint)"
            />
            <button
              type="button"
              onClick={handleAddRelation}
              className="h-9 px-3 rounded-lg border border-(--line) bg-(--soft) text-xs font-medium text-(--accent) hover:bg-(--raised-hover)"
            >
              {t("novelcrafterCodexRelationsAddBtn")}
            </button>
          </div>
        )}
      </div>

      {/* Group 4: Private Notes (Fail-Safe Privacy Guard) */}
      <div className="rounded-xl border border-(--warning)/40 bg-(--warning)/5 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--warning)">
            {privateNotesExposed ? (
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{t("novelcrafterCodexPrivateNotesLabel")}</span>
            <NovelcrafterHelpButton topicId="codex_private_notes" side="bottom" align="start" />
          </span>
          <button
            type="button"
            onClick={() => onUpdateEntry({ privateNotesVisibleToAI: !privateNotesExposed })}
            aria-pressed={privateNotesExposed}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-(--line) bg-(--surface) text-xs text-(--text)"
          >
            {privateNotesExposed ? (
              <Eye className="w-3 h-3 text-(--warning)" />
            ) : (
              <EyeOff className="w-3 h-3 text-(--muted)" />
            )}
            <span>
              {privateNotesExposed ? t("novelcrafterVisibleToAI") : t("novelcrafterHiddenFromAI")}
            </span>
          </button>
        </div>
        <p className="text-xs text-(--muted)">
          {privateNotesExposed
            ? t("novelcrafterCodexPrivateNotesExposedHint")
            : t("novelcrafterCodexPrivateNotesSafeHint")}
        </p>
        <textarea
          rows={2}
          value={entry.privateNotes ?? ""}
          onChange={(e) =>
            onUpdateEntry({
              privateNotes: e.target.value.slice(0, MAX_CODEX_PRIVATE_NOTES_CHARS) || undefined,
            })
          }
          placeholder={t("novelcrafterCodexPrivateNotesPlaceholder")}
          className={TEXTAREA_CLS}
        />
      </div>

      <CodexProgressionsSection
        progressions={entry.progressions ?? []}
        chapters={chapters}
        onChangeProgressions={(next) =>
          onUpdateEntry({ progressions: next.length > 0 ? next : undefined })
        }
      />

      {/* Group 6: Manuscript Appearances */}
      <div className="space-y-2 pt-3 border-t border-(--line)">
        <div className="text-xs font-semibold text-(--text)">
          {t("novelcrafterCharacterMentionsLabel")}
        </div>
        {mentions.items.length === 0 ? (
          <p className="text-xs text-(--muted)">{t("novelcrafterCharacterMentionsEmpty")}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {mentions.items.map((item) => (
              <button
                key={item.chapterId}
                type="button"
                onClick={() => onOpenChapter?.(item.chapterId)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-xs text-(--text)"
              >
                <span>{`Ch.${item.chapterNumber} · ${item.proseCount}×`}</span>
                <ArrowUpRight className="w-3 h-3 text-(--accent)" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
