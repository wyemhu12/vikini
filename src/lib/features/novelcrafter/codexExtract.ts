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

// Kept as type/schema anchor for new/update proposal items.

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

const CATEGORY_ALIASES: Record<string, CodexCategory> = {
  character: "character",
  char: "character",
  person: "character",
  npc: "character",
  location: "location",
  place: "location",
  setting: "location",
  faction: "faction",
  organization: "faction",
  organisation: "faction",
  group: "faction",
  item: "item",
  object: "item",
  artifact: "item",
  weapon: "item",
  lore: "lore",
  world: "lore",
  history: "lore",
  magic: "lore",
  subplot: "subplot",
  plot: "subplot",
  arc: "subplot",
};

function normalizeCategory(raw: unknown): CodexCategory | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim().toLowerCase();
  return CATEGORY_ALIASES[key] ?? null;
}

function clampOptionalString(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function normalizeStringArray(
  raw: unknown,
  maxItems: number,
  maxLen: number
): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
  return out.length > 0 ? out : undefined;
}

function extractFirstBalancedJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function repairCommonLlmJson(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inString = false;
        continue;
      }
      if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      else out += ch;
      continue;
    }
    if (ch === '"') inString = true;
    out += ch;
  }

  let cleaned = "";
  inString = false;
  escaped = false;
  for (let i = 0; i < out.length; i += 1) {
    const ch = out[i];
    if (inString) {
      cleaned += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      cleaned += ch;
      continue;
    }
    if (ch === ",") {
      let j = i + 1;
      while (j < out.length && /\s/.test(out[j])) j += 1;
      if (out[j] === "}" || out[j] === "]") continue;
    }
    cleaned += ch;
  }
  return cleaned;
}

function tryParseWithRepair(candidate: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch {
    try {
      return { ok: true, value: JSON.parse(repairCommonLlmJson(candidate)) };
    } catch {
      return { ok: false };
    }
  }
}

function salvageTruncatedJsonObject(text: string): { ok: true; value: unknown } | { ok: false } {
  const start = text.indexOf("{");
  if (start < 0) return { ok: false };
  const repaired = repairCommonLlmJson(text.slice(start));
  const stack: Array<"{" | "["> = [];
  let inString = false;
  let escaped = false;
  let lastCompleteItemEnd = -1;
  let lastCompleteItemStack: Array<"{" | "["> = [];

  for (let i = 0; i < repaired.length; i += 1) {
    const ch = repaired[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{" || ch === "[") {
      stack.push(ch);
      continue;
    }
    if (ch === "}" || ch === "]") {
      const top = stack[stack.length - 1];
      if ((ch === "}" && top === "{") || (ch === "]" && top === "[")) {
        stack.pop();
        if (
          (ch === "}" && stack.length === 2 && stack[0] === "{" && stack[1] === "[") ||
          (ch === "]" && stack.length === 1 && stack[0] === "{")
        ) {
          lastCompleteItemEnd = i + 1;
          lastCompleteItemStack = [...stack];
        }
      }
    }
  }

  if (lastCompleteItemEnd <= 0) return { ok: false };
  let rebuilt = repaired.slice(0, lastCompleteItemEnd).replace(/,\s*$/, "");
  for (let i = lastCompleteItemStack.length - 1; i >= 0; i -= 1) {
    rebuilt += lastCompleteItemStack[i] === "{" ? "}" : "]";
  }
  return tryParseWithRepair(rebuilt);
}

export function extractJsonObjectFromModelText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Codex extract output did not contain valid JSON");
  }

  const direct = tryParseWithRepair(trimmed);
  if (direct.ok) return direct.value;

  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let fenceMatch: RegExpExecArray | null;
  while ((fenceMatch = fenceRegex.exec(trimmed)) !== null) {
    const body = fenceMatch[1].trim();
    const parsedFence = tryParseWithRepair(body);
    if (parsedFence.ok) return parsedFence.value;
    const balancedInFence = extractFirstBalancedJsonObject(body);
    if (balancedInFence) {
      const parsedBal = tryParseWithRepair(balancedInFence);
      if (parsedBal.ok) return parsedBal.value;
    }
    const salvagedInFence = salvageTruncatedJsonObject(body);
    if (salvagedInFence.ok) return salvagedInFence.value;
  }

  const strippedOuter = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  const balanced = extractFirstBalancedJsonObject(strippedOuter);
  if (balanced) {
    const parsedBal = tryParseWithRepair(balanced);
    if (parsedBal.ok) return parsedBal.value;
  }

  const start = strippedOuter.indexOf("{");
  const end = strippedOuter.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const parsedOuter = tryParseWithRepair(strippedOuter.slice(start, end + 1));
    if (parsedOuter.ok) return parsedOuter.value;
  }

  const salvaged = salvageTruncatedJsonObject(strippedOuter);
  if (salvaged.ok) return salvaged.value;

  throw new Error("Codex extract output did not contain valid JSON");
}

function normalizeRawNewEntries(raw: unknown): Array<z.infer<typeof RawProposalNewEntrySchema>> {
  if (!Array.isArray(raw)) return [];
  const results: Array<z.infer<typeof RawProposalNewEntrySchema>> = [];
  for (const item of raw) {
    if (results.length >= 30) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const category = normalizeCategory(obj.category);
    const name = clampOptionalString(obj.name, 150);
    if (!category || !name) continue;
    const rawRelations = Array.isArray(obj.relations)
      ? obj.relations
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
          .map((r) => {
            const targetName = clampOptionalString(r.targetName, 150);
            if (!targetName) return null;
            return {
              targetName,
              label: clampOptionalString(r.label, 120) ?? "",
            };
          })
          .filter((r): r is { targetName: string; label: string } => r !== null)
          .slice(0, 10)
      : undefined;

    const parsed = RawProposalNewEntrySchema.safeParse({
      category,
      name,
      role: clampOptionalString(obj.role, 150) ?? "",
      summary: clampOptionalString(obj.summary, MAX_CODEX_SUMMARY_CHARS) ?? "",
      description: clampOptionalString(obj.description, MAX_CODEX_DESCRIPTION_CHARS) ?? "",
      appearance: clampOptionalString(obj.appearance, MAX_CODEX_APPEARANCE_CHARS),
      aliases: normalizeStringArray(obj.aliases, MAX_CODEX_ALIASES, MAX_CODEX_ALIAS_CHARS),
      relations: rawRelations && rawRelations.length > 0 ? rawRelations : undefined,
    });
    if (parsed.success) results.push(parsed.data);
  }
  return results;
}

function normalizeRawUpdates(raw: unknown): Array<z.infer<typeof RawProposalUpdateSchema>> {
  if (!Array.isArray(raw)) return [];
  const results: Array<z.infer<typeof RawProposalUpdateSchema>> = [];
  for (const item of raw) {
    if (results.length >= 30) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const targetEntryId = clampOptionalString(obj.targetEntryId, 100);
    if (!targetEntryId) continue;

    let progression: { chapterId: string; note: string } | undefined;
    if (obj.progression && typeof obj.progression === "object" && !Array.isArray(obj.progression)) {
      const p = obj.progression as Record<string, unknown>;
      const chapterId = clampOptionalString(p.chapterId, 100);
      const note = clampOptionalString(p.note, MAX_CODEX_PROGRESSION_NOTE_CHARS);
      if (chapterId && note) progression = { chapterId, note };
    }

    const parsed = RawProposalUpdateSchema.safeParse({
      targetEntryId,
      addAliases: normalizeStringArray(obj.addAliases, MAX_CODEX_ALIASES, MAX_CODEX_ALIAS_CHARS),
      summaryUpdate: clampOptionalString(obj.summaryUpdate, MAX_CODEX_SUMMARY_CHARS),
      descriptionAppend: clampOptionalString(obj.descriptionAppend, 2_000),
      progression,
    });
    if (parsed.success) results.push(parsed.data);
  }
  return results;
}

export function reconcileCodexExtractProposals(
  rawJson: unknown,
  existingEntries: readonly Pick<CodexEntry, "id" | "category" | "name" | "aliases">[],
  validChapters: readonly { id: string; title: string }[]
): CodexExtractProposals {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return { newEntries: [], updates: [] };
  }
  const root = rawJson as Record<string, unknown>;
  const parsed = {
    data: {
      newEntries: normalizeRawNewEntries(root.newEntries),
      updates: normalizeRawUpdates(root.updates),
    },
  };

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
  const validExistingIds = new Set(params.existingEntries.map((entry) => entry.id));
  const usedIds = new Set(validExistingIds);
  const tempToRealId = new Map<string, string>();
  const acceptedNew = params.proposals.newEntries.filter((p) =>
    params.selectedNewIds.has(p.tempId)
  );

  acceptedNew.forEach((p, idx) => {
    let seq = idx + 1;
    let candidate = `codex-ext-${now}-${seq}`;
    while (usedIds.has(candidate)) {
      seq += 1;
      candidate = `codex-ext-${now}-${seq}`;
    }
    usedIds.add(candidate);
    tempToRealId.set(p.tempId, candidate);
  });

  for (const p of acceptedNew) {
    if (nextEntries.length >= MAX_CODEX_ENTRIES) break;
    const realId = tempToRealId.get(p.tempId) ?? `codex-ext-${now}-${p.tempId}`;
    const relations = (p.relations ?? [])
      .map((r, rIdx) => {
        // Avoid dangling temporary IDs when a related proposed entry was deselected.
        const mappedId = r.targetId
          ? (tempToRealId.get(r.targetId) ??
            (validExistingIds.has(r.targetId) ? r.targetId : undefined))
          : undefined;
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
