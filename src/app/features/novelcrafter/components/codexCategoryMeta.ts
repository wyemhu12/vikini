// /app/features/novelcrafter/components/codexCategoryMeta.ts
import type { ComponentType } from "react";
import { BookOpen, GitBranch, KeyRound, MapPin, Shield, Users } from "lucide-react";
import type { CodexCategory } from "@/lib/features/novelcrafter/codexSchemas";
import type { CodexMentionEntityKind } from "@/lib/features/novelcrafter/codexMatcher";
import type { TranslationKey } from "@/lib/utils/translations";

export interface CodexCategoryMeta {
  id: CodexCategory;
  labelKey: TranslationKey;
  Icon: ComponentType<{ className?: string }>;
  badgeClass: string;
}

export const CODEX_CATEGORY_META: Record<CodexCategory, CodexCategoryMeta> = {
  character: {
    id: "character",
    labelKey: "novelcrafterCodexCatCharacter",
    Icon: Users,
    badgeClass: "bg-(--accent)/12 text-(--accent) border-(--accent)/30",
  },
  location: {
    id: "location",
    labelKey: "novelcrafterCodexCatLocation",
    Icon: MapPin,
    badgeClass: "bg-(--success)/12 text-(--success) border-(--success)/30",
  },
  faction: {
    id: "faction",
    labelKey: "novelcrafterCodexCatFaction",
    Icon: Shield,
    badgeClass: "bg-(--warning)/12 text-(--warning) border-(--warning)/30",
  },
  item: {
    id: "item",
    labelKey: "novelcrafterCodexCatItem",
    Icon: KeyRound,
    badgeClass: "bg-(--soft) text-(--text) border-(--line)",
  },
  lore: {
    id: "lore",
    labelKey: "novelcrafterCodexCatLore",
    Icon: BookOpen,
    badgeClass: "bg-(--raised) text-(--muted) border-(--line)",
  },
  subplot: {
    id: "subplot",
    labelKey: "novelcrafterCodexCatSubplot",
    Icon: GitBranch,
    badgeClass: "bg-(--danger)/10 text-(--danger) border-(--danger)/25",
  },
};

export function getCodexCategoryMeta(kind: CodexMentionEntityKind): CodexCategoryMeta {
  if (kind === "world") return CODEX_CATEGORY_META.lore;
  return CODEX_CATEGORY_META[kind] ?? CODEX_CATEGORY_META.lore;
}
