// /lib/features/novelcrafter/codexExtract.ts
// Auto-Extract Codex schemas, JSON fence extraction, reconciliation & non-destructive proposal application (Phase 4).

import { z } from "zod";
import { UUID_REGEX } from "@/lib/utils/constants";
import {
  CODEX_CATEGORIES,
  MAX_CODEX_APPEARANCE_CHARS,
  MAX_CODEX_DESCRIPTION_CHARS,
  MAX_CODEX_ENTRIES,
  MAX_CODEX_PROGRESSIONS,
  MAX_CODEX_PROGRESSION_NOTE_CHARS,
  MAX_CODEX_SUMMARY_CHARS,
  type CodexCategory,
  type CodexEntry,
} from "./codexSchemas";
import {
  MAX_CHAPTERS,
  MAX_CHAPTER_PROSE_CHARS,
  MAX_CODEX_ALIASES,
  MAX_CODEX_ALIAS_CHARS,
} from "./storyConstants";

export const CodexExtractRequestSchema = z.object({
  conversationId: z.string().regex(UUID_REGEX, "Invalid conversationId"),
  model: z.string().min(1).max(100),
  scope: z.enum(["chapter", "story"]),
  chapters: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        title: z.string().max(200),
        content: z.string().max(MAX_CHAPTER_PROSE_CHARS),
      })
    )
    .min(1)
    .max(MAX_CHAPTERS),
  existingEntries: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        category: z.enum(CODEX_CATEGORIES),
        name: z.string().min(1).max(150),
        aliases: z.array(z.string().max(MAX_CODEX_ALIAS_CHARS)).max(MAX_CODEX_ALIASES).optional(),
        summary: z.string().max(MAX_CODEX_SUMMARY_CHARS).optional(),
      })
    )
    .max(MAX_CODEX_ENTRIES),
});
export type CodexExtractRequest = z.infer<typeof CodexExtractRequestSchema>;

const RawProposalNewEntrySchema = z.object({
  category: z.enum(CODEX_CATEGORIES),
  name: z.string().min(1).max(150),
  role: z.string().max(150).optional().default(""),
  summary: z.string().max(MAX_CODEX_SUMMARY_CHARS).optional().default(""),
  description: z.string().max(MAX_CODEX_DESCRIPTION_CHARS).optional().default(""),
  appearance: z.string().max(MAX_CODEX_APPEARANCE_CHARS).optional(),
  aliases: z.array(z.string().max(MAX_CODEX_ALIAS_CHARS)).max(MAX_CODEX_ALIASES).optional(),
  relations: z
    .array(
      z.object({
        targetName: z.string().min(1).max(150),
        label: z.string().max(120).optional().default(""),
      })
    )
    .max(10)
    .optional(),
});

const RawProposalUpdateSchema = z.object({
  targetEntryId: z.string().min(1).max(100),
  addAliases: z.array(z.string().max(MAX_CODEX_ALIAS_CHARS)).max(MAX_CODEX_ALIASES).optional(),
  summaryUpdate: z.string().max(MAX_CODEX_SUMMARY_CHARS).optional(),
  descriptionAppend: z.string().max(2_000).optional(),
  progression: z
    .object({
      chapterId: z.string().min(1).max(100),
      note: z.string().min(1).max(MAX_CODEX_PROGRESSION_NOTE_CHARS),
    })
    .optional(),
});

const RawExtractResponseSchema = z.object({
  newEntries: z.array(RawProposalNewEntrySchema).max(30).optional().default([]),
  updates: z.array(RawProposalUpdateSchema).max(30).optional().default([]),
});

export interface CodexExtractNewProposal {
  tempId: string;
  category: CodexCategory;
  name: string;
  role: string;
  summary: string;
  description: string;
  appearance?: string;
  aliases?: string[];
  relations?: Array<{ targetName: string; targetId?: string; label: string }>;
}

export interface CodexExtractUpdateProposal {
  proposalId: string;
  targetEntryId: string;
  targetEntryName: string;
  addAliases?: string[];
  summaryUpdate?: string;
  descriptionAppend?: string;
  progression?: { chapterId: string; chapterTitle: string; note: string };
}

export interface CodexExtractProposals {
  newEntries: CodexExtractNewProposal[];
  updates: CodexExtractUpdateProposal[];
}

export function extractJsonObjectFromModelText(rawText: string): unknown {
  const trimmed = rawText.trim();
  const strippedFence = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(strippedFence);
  } catch {
    // Retry by extracting the outermost {...} JSON block when the model wraps output in prose.
    const start = strippedFence.indexOf("{");
    const end = strippedFence.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(strippedFence.slice(start, end + 1));
      } catch {
        throw new Error("Codex extract output did not contain valid JSON");
      }
    }
    throw new Error("Codex extract output did not contain valid JSON");
  }
}

export function reconcileCodexExtractProposals(
  rawJson: unknown,
  existingEntries: readonly Pick<CodexEntry, "id" | "category" | "name" | "aliases">[],
  validChapters: readonly { id: string; title: string }[]
): CodexExtractProposals {
  const parsed = RawExtractResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    return { newEntries: [], updates: [] };
  }

  const chapterMap = new Map(validChapters.map((ch) => [ch.id, ch.title]));
  const existingById = new Map(existingEntries.map((e) => [e.id, e]));
  const knownTerms = new Set<string>();
  const idByNormalizedName = new Map<string, string>();
  for (const e of existingEntries) {
    const normName = e.name.trim().normalize("NFC").toLowerCase();
    knownTerms.add(normName);
    idByNormalizedName.set(normName, e.id);
    for (const a of e.aliases ?? []) {
      knownTerms.add(a.trim().normalize("NFC").toLowerCase());
    }
  }

  const newEntries: CodexExtractNewProposal[] = [];
  const seenNew = new Set<string>();
  for (let i = 0; i < parsed.data.newEntries.length; i += 1) {
    const item = parsed.data.newEntries[i];
    const name = item.name.trim();
    const norm = name.normalize("NFC").toLowerCase();
    if (!name || knownTerms.has(norm) || seenNew.has(norm)) continue;
    seenNew.add(norm);
    const tempId = `extract-new-${i + 1}`;
    idByNormalizedName.set(norm, tempId);
    newEntries.push({
      tempId,
      category: item.category,
      name,
      role: item.role.trim(),
      summary: item.summary.trim(),
      description: item.description.trim(),
      ...(item.appearance?.trim() ? { appearance: item.appearance.trim() } : {}),
      ...(item.aliases && item.aliases.length > 0
        ? { aliases: item.aliases.map((a) => a.trim()).filter(Boolean) }
        : {}),
      ...(item.relations && item.relations.length > 0
        ? {
            relations: item.relations.map((r) => ({
              targetName: r.targetName.trim(),
              label: r.label.trim(),
            })),
          }
        : {}),
    });
  }

  for (const entry of newEntries) {
    if (!entry.relations) continue;
    entry.relations = entry.relations.map((rel) => {
      const targetId = idByNormalizedName.get(rel.targetName.normalize("NFC").toLowerCase());
      return targetId ? { ...rel, targetId } : rel;
    });
  }

  const updates: CodexExtractUpdateProposal[] = [];
  for (let i = 0; i < parsed.data.updates.length; i += 1) {
    const u = parsed.data.updates[i];
    const target = existingById.get(u.targetEntryId);
    if (!target) continue;
    const validProg =
      u.progression && chapterMap.has(u.progression.chapterId)
        ? {
            chapterId: u.progression.chapterId,
            chapterTitle: chapterMap.get(u.progression.chapterId) ?? u.progression.chapterId,
            note: u.progression.note.trim(),
          }
        : undefined;
    const aliases = (u.addAliases ?? [])
      .map((a) => a.trim())
      .filter((a) => a.length > 0 && !knownTerms.has(a.normalize("NFC").toLowerCase()));

    if (!aliases.length && !u.summaryUpdate?.trim() && !u.descriptionAppend?.trim() && !validProg) {
      continue;
    }
    updates.push({
      proposalId: `extract-upd-${i + 1}`,
      targetEntryId: target.id,
      targetEntryName: target.name,
      ...(aliases.length > 0 ? { addAliases: aliases } : {}),
      ...(u.summaryUpdate?.trim() ? { summaryUpdate: u.summaryUpdate.trim() } : {}),
      ...(u.descriptionAppend?.trim() ? { descriptionAppend: u.descriptionAppend.trim() } : {}),
      ...(validProg ? { progression: validProg } : {}),
    });
  }

  return { newEntries, updates };
}

export function applySelectedCodexProposals(params: {
  existingEntries: readonly CodexEntry[];
  proposals: CodexExtractProposals;
  selectedNewIds: ReadonlySet<string>;
  selectedUpdateIds: ReadonlySet<string>;
  nowMs?: number;
}): CodexEntry[] {
  const now = params.nowMs ?? Date.now();
  const nextEntries = params.existingEntries.map((entry) => ({ ...entry }));
  const tempToRealId = new Map<string, string>();
  const acceptedNew = params.proposals.newEntries.filter((p) =>
    params.selectedNewIds.has(p.tempId)
  );

  acceptedNew.forEach((p, idx) => {
    tempToRealId.set(p.tempId, `codex-ext-${now}-${idx + 1}`);
  });

  for (const p of acceptedNew) {
    if (nextEntries.length >= MAX_CODEX_ENTRIES) break;
    const realId = tempToRealId.get(p.tempId) ?? `codex-ext-${now}-${p.tempId}`;
    const relations = (p.relations ?? [])
      .map((r, rIdx) => {
        const mappedId = r.targetId ? (tempToRealId.get(r.targetId) ?? r.targetId) : undefined;
        return mappedId ? { id: `rel-${now}-${rIdx}`, targetId: mappedId, label: r.label } : null;
      })
      .filter((r): r is { id: string; targetId: string; label: string } => r !== null);

    nextEntries.push({
      id: realId,
      category: p.category,
      name: p.name,
      role: p.role,
      summary: p.summary,
      description: p.description,
      ...(p.appearance ? { appearance: p.appearance } : {}),
      ...(p.aliases && p.aliases.length > 0 ? { aliases: [...p.aliases] } : {}),
      ...(relations.length > 0 ? { relations } : {}),
      visibleToAI: true,
    });
  }

  for (const u of params.proposals.updates) {
    if (!params.selectedUpdateIds.has(u.proposalId)) continue;
    const targetIdx = nextEntries.findIndex((e) => e.id === u.targetEntryId);
    if (targetIdx === -1) continue;
    const target = nextEntries[targetIdx];
    const nextAliases = [...(target.aliases ?? [])];
    const seenAliases = new Set(nextAliases.map((a) => a.normalize("NFC").toLowerCase()));
    for (const a of u.addAliases ?? []) {
      const key = a.normalize("NFC").toLowerCase();
      if (!seenAliases.has(key) && nextAliases.length < MAX_CODEX_ALIASES) {
        seenAliases.add(key);
        nextAliases.push(a);
      }
    }
    const nextProgressions = [...(target.progressions ?? [])];
    if (u.progression && nextProgressions.length < MAX_CODEX_PROGRESSIONS) {
      nextProgressions.push({
        id: `prog-${now}-${nextProgressions.length + 1}`,
        chapterId: u.progression.chapterId,
        note: u.progression.note,
        createdAt: now,
      });
    }
    const nextDescription = u.descriptionAppend
      ? [target.description.trim(), u.descriptionAppend.trim()]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, MAX_CODEX_DESCRIPTION_CHARS)
      : target.description;

    nextEntries[targetIdx] = {
      ...target,
      ...(nextAliases.length > 0 ? { aliases: nextAliases } : {}),
      summary: !target.summary.trim() && u.summaryUpdate ? u.summaryUpdate : target.summary,
      description: nextDescription,
      ...(nextProgressions.length > 0 ? { progressions: nextProgressions } : {}),
    };
  }

  return nextEntries;
}
