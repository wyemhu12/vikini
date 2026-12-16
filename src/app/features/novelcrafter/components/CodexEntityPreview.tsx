// /app/features/novelcrafter/components/CodexEntityPreview.tsx
"use client";

import React from "react";
import { ArrowUpRight, Eye, EyeOff } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { CodexMentionEntityKind } from "@/lib/features/novelcrafter/codexMatcher";
import { getEffectiveCodexEntries } from "@/lib/features/novelcrafter/codexMigration";
import type { StoryBible } from "@/lib/features/novelcrafter/types";
import { getCodexCategoryMeta } from "./codexCategoryMeta";

interface CodexEntityPreviewProps {
  entityId: string;
  entityKind: CodexMentionEntityKind;
  storyBible: StoryBible;
  onOpenInBible: (kind: CodexMentionEntityKind, entityId: string) => void;
}

export default function CodexEntityPreview({
  entityId,
  entityKind,
  storyBible,
  onOpenInBible,
}: CodexEntityPreviewProps) {
  const { t } = useLanguage();
  const entries = getEffectiveCodexEntries(storyBible);
  const entity = entries.find((item) => item.id === entityId);
  if (!entity) return null;

  const meta = getCodexCategoryMeta(entity.category || entityKind);
  const CategoryIcon = meta.Icon;
  const aliases = entity.aliases ?? [];
  const visibleToAI = entity.visibleToAI;
  const body = entity.summary || entity.description;

  return (
    <div data-testid="codex-entity-preview" className="space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-(--accent)">
          <CategoryIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t(meta.labelKey)}</span>
        </span>

        <span
          className={
            visibleToAI
              ? "inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-(--success)/15 text-(--success) font-medium"
              : "inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-(--raised) text-(--muted) font-medium"
          }
        >
          {visibleToAI ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
          <span>{visibleToAI ? t("novelcrafterVisibleToAI") : t("novelcrafterHiddenFromAI")}</span>
        </span>
      </div>

      <div>
        <div className="text-sm font-semibold text-(--text)">{entity.name}</div>
        {entity.role && <div className="text-xs text-(--muted) mt-0.5">{entity.role}</div>}
      </div>

      {aliases.length > 0 && (
        <div className="text-xs text-(--muted)">
          <span className="font-medium text-(--text)">{t("novelcrafterCodexAliasesLabel")}: </span>
          <span>{aliases.join(", ")}</span>
        </div>
      )}

      {body && (
        <p className="text-xs text-(--muted) leading-relaxed line-clamp-4 whitespace-pre-wrap">
          {body}
        </p>
      )}

      <div className="pt-1 border-t border-(--line)/60 flex justify-end">
        <button
          type="button"
          onClick={() => onOpenInBible(entityKind, entity.id)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-xs font-medium text-(--text) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
        >
          <span>{t("novelcrafterCodexJumpToBible")}</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-(--accent)" />
        </button>
      </div>
    </div>
  );
}
