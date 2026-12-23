// /lib/features/novelcrafter/workshopHelpers.ts
// Pure Co-Writer helpers for Workshop Chat 2.0: roles, starter cards, @mention parsing, clean excerpt extraction, and side threads.

import { logger } from "@/lib/utils/logger";
import type { CodexEntry, WorkshopChatMessage } from "./codexSchemas";

const helpersLogger = logger.withContext("workshopHelpers");

export const WORKSHOP_ROLE_MODES = ["free", "plotter", "editor", "dialogue"] as const;
export type WorkshopRoleMode = (typeof WORKSHOP_ROLE_MODES)[number];

export const MAIN_WORKSHOP_THREAD_ID = "main" as const;
export const MAX_SIDE_WORKSHOP_THREADS = 6 as const;
export const MAX_SIDE_THREAD_MESSAGES = 40 as const;
export const WORKSHOP_SIDE_THREADS_PREFIX = "vikini:novelcrafter:workshop-threads:" as const;

export interface WorkshopSideThread {
  id: string;
  name: string;
  messages: WorkshopChatMessage[];
  updatedAt: number;
}

export interface WorkshopStarterPrompt {
  id: string;
  labelKey:
    | "ncWorkshopStarterUnblockLabel"
    | "ncWorkshopStarterLogicLabel"
    | "ncWorkshopStarterTwistLabel"
    | "ncWorkshopStarterDialogueLabel"
    | "ncWorkshopStarterHookLabel"
    | "ncWorkshopStarterBeatsLabel"
    | "ncWorkshopStarterConflictLabel"
    | "ncWorkshopStarterCharacterLabel";
  promptKey:
    | "ncWorkshopStarterUnblockPrompt"
    | "ncWorkshopStarterLogicPrompt"
    | "ncWorkshopStarterTwistPrompt"
    | "ncWorkshopStarterDialoguePrompt"
    | "ncWorkshopStarterHookPrompt"
    | "ncWorkshopStarterBeatsPrompt"
    | "ncWorkshopStarterConflictPrompt"
    | "ncWorkshopStarterCharacterPrompt";
  defaultRole: WorkshopRoleMode;
  icon: "sparkles" | "search" | "zap" | "message";
}

export function getWorkshopStarterPrompts(params: {
  hasProse: boolean;
  isOneShot: boolean;
}): WorkshopStarterPrompt[] {
  if (!params.hasProse) {
    return [
      {
        id: "hook",
        labelKey: "ncWorkshopStarterHookLabel",
        promptKey: "ncWorkshopStarterHookPrompt",
        defaultRole: "plotter",
        icon: "sparkles",
      },
      {
        id: "beats",
        labelKey: "ncWorkshopStarterBeatsLabel",
        promptKey: "ncWorkshopStarterBeatsPrompt",
        defaultRole: "plotter",
        icon: "search",
      },
      {
        id: "conflict",
        labelKey: "ncWorkshopStarterConflictLabel",
        promptKey: "ncWorkshopStarterConflictPrompt",
        defaultRole: "plotter",
        icon: "zap",
      },
      {
        id: "character",
        labelKey: "ncWorkshopStarterCharacterLabel",
        promptKey: "ncWorkshopStarterCharacterPrompt",
        defaultRole: "dialogue",
        icon: "message",
      },
    ];
  }

  return [
    {
      id: "unblock",
      labelKey: "ncWorkshopStarterUnblockLabel",
      promptKey: "ncWorkshopStarterUnblockPrompt",
      defaultRole: "plotter",
      icon: "sparkles",
    },
    {
      id: "logic",
      labelKey: "ncWorkshopStarterLogicLabel",
      promptKey: "ncWorkshopStarterLogicPrompt",
      defaultRole: "editor",
      icon: "search",
    },
    {
      id: "twist",
      labelKey: "ncWorkshopStarterTwistLabel",
      promptKey: "ncWorkshopStarterTwistPrompt",
      defaultRole: "plotter",
      icon: "zap",
    },
    {
      id: "dialogue",
      labelKey: "ncWorkshopStarterDialogueLabel",
      promptKey: "ncWorkshopStarterDialoguePrompt",
      defaultRole: "dialogue",
      icon: "message",
    },
  ];
}

export interface ActiveAtMention {
  start: number;
  end: number;
  query: string;
}

export function findActiveAtMention(text: string, cursorPos: number): ActiveAtMention | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safeCursor);
  const atIdx = before.lastIndexOf("@");
  if (atIdx === -1) return null;
  if (atIdx > 0 && !/\s|[([{'"“‘]/.test(before[atIdx - 1])) {
    return null;
  }
  const query = before.slice(atIdx + 1);
  if (query.length > 40 || /\r|\n/.test(query)) return null;
  return { start: atIdx, end: safeCursor, query };
}

export function applyAtMentionSelection(
  text: string,
  mention: ActiveAtMention,
  entryName: string
): { nextText: string; nextCursorPos: number } {
  const cleanName = entryName.trim();
  const inserted = `@${cleanName} `;
  const nextText = text.slice(0, mention.start) + inserted + text.slice(mention.end);
  return {
    nextText,
    nextCursorPos: mention.start + inserted.length,
  };
}

export function extractMentionedCodexIds(
  text: string,
  codexEntries: readonly CodexEntry[]
): string[] {
  if (!text.includes("@") || codexEntries.length === 0) return [];
  const lower = text.toLowerCase();
  const matchedIds: string[] = [];
  const seen = new Set<string>();

  for (const entry of codexEntries) {
    if (!entry.visibleToAI || seen.has(entry.id)) continue;
    const nameLower = entry.name.trim().toLowerCase();
    if (nameLower && lower.includes(`@${nameLower}`)) {
      seen.add(entry.id);
      matchedIds.push(entry.id);
      continue;
    }
    if (entry.aliases) {
      for (const alias of entry.aliases) {
        const aliasLower = alias.trim().toLowerCase();
        if (aliasLower && lower.includes(`@${aliasLower}`)) {
          seen.add(entry.id);
          matchedIds.push(entry.id);
          break;
        }
      }
    }
  }
  return matchedIds;
}

const PREAMBLE_PATTERNS: readonly RegExp[] = [
  /^(?:chào bạn|xin chào|tuyệt vời|được thôi|rất vui|chắc chắn rồi)[^.\n!?:]*[.!?:]\s*/i,
  /^(?:dưới đây là|sau đây là|tôi xin gợi ý|mình gợi ý|đây là)[^\n]*:\s*/i,
  /^(?:sure|great idea|certainly|absolutely|happy to help|of course)[^.\n!?:]*[.!?:]\s*/i,
  /^(?:here(?:'s| is| are))[^\n]*:\s*/i,
];

const TRAILING_OUTRO_PATTERNS: readonly RegExp[] = [
  /\n+(?:bạn có muốn|nếu bạn muốn|bạn thích hướng nào|cho mình biết|hãy cho tôi biết)[\s\S]{0,240}$/i,
  /\n+(?:would you like|let me know|do you want me to|if you'd like|which direction)[\s\S]{0,240}$/i,
];

export function extractCleanWorkshopExcerpt(replyText: string): string {
  const original = replyText.trim();
  if (!original) return "";

  let cleaned = original.replace(/\r\n/g, "\n");
  for (let i = 0; i < 2; i += 1) {
    let changed = false;
    for (const pattern of PREAMBLE_PATTERNS) {
      const next = cleaned.replace(pattern, "").trim();
      if (next !== cleaned) {
        cleaned = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  for (const pattern of TRAILING_OUTRO_PATTERNS) {
    const next = cleaned.replace(pattern, "").trim();
    if (next && next !== cleaned) {
      cleaned = next;
    }
  }

  return cleaned.length > 0 ? cleaned : original;
}

export function getSideWorkshopStorageKey(storyId: string): string {
  return `${WORKSHOP_SIDE_THREADS_PREFIX}${storyId}`;
}

export function loadSideWorkshopThreads(storyId: string | null): WorkshopSideThread[] {
  if (!storyId || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getSideWorkshopStorageKey(storyId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const threads: WorkshopSideThread[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.id !== "string" || !obj.id || obj.id === MAIN_WORKSHOP_THREAD_ID) continue;
      if (typeof obj.name !== "string" || !obj.name.trim()) continue;
      const msgs = Array.isArray(obj.messages) ? obj.messages : [];
      const validMsgs = msgs
        .filter(
          (m): m is WorkshopChatMessage =>
            Boolean(m) &&
            typeof m === "object" &&
            typeof (m as Record<string, unknown>).id === "string" &&
            ((m as Record<string, unknown>).role === "user" ||
              (m as Record<string, unknown>).role === "assistant") &&
            typeof (m as Record<string, unknown>).content === "string"
        )
        .slice(-MAX_SIDE_THREAD_MESSAGES);
      threads.push({
        id: obj.id.slice(0, 80),
        name: obj.name.trim().slice(0, 60),
        messages: validMsgs,
        updatedAt:
          typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0,
      });
      if (threads.length >= MAX_SIDE_WORKSHOP_THREADS) break;
    }
    return threads;
  } catch (err: unknown) {
    helpersLogger.warn("Failed to load Workshop side threads:", err);
    return [];
  }
}

export function saveSideWorkshopThreads(
  storyId: string | null,
  threads: readonly WorkshopSideThread[]
): void {
  if (!storyId || typeof window === "undefined") return;
  try {
    const clamped = threads.slice(0, MAX_SIDE_WORKSHOP_THREADS).map((th) => ({
      ...th,
      messages: th.messages.slice(-MAX_SIDE_THREAD_MESSAGES),
    }));
    window.localStorage.setItem(getSideWorkshopStorageKey(storyId), JSON.stringify(clamped));
  } catch (err: unknown) {
    helpersLogger.warn("Failed to save Workshop side threads:", err);
  }
}
