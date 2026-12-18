// @ts-check
/**
 * Safe, atomic persistence for per-conversation verification state outside the repository.
 * Stores state exclusively inside `<artifactDirectoryPath>/scratch/.verify_state.json`
 * after verifying canonical paths stay inside `allowedRoots` and outside the repo.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  REPO_ROOT,
  inspectTargetPath,
  isSecretPath,
  normalizeForCompare,
  resolveCanonicalPath,
} from "../guard-paths.js";

/**
 * @typedef {{
 *   dirty: boolean,
 *   editedFiles: string[],
 *   lastEditAt: number | null,
 *   verifiedAt: number | null,
 *   remindedEditAt: number | null,
 * }} ConversationVerifyState
 *
 * @typedef {{
 *   allowedRoots?: readonly string[],
 *   repoRoot?: string,
 *   nowMs?: number,
 * }} VerifyStateOptions
 */

export const DEFAULT_ARTIFACT_ROOTS = [
  path.resolve(os.homedir(), ".gemini", "antigravity", "brain"),
  path.resolve(os.homedir(), ".gemini", "antigravity", "artifacts"),
  path.resolve(os.homedir(), ".gemini", "antigravity-cli"),
  path.resolve(os.homedir(), ".gemini", "antigravity-ide"),
];

export const STOP_REMINDER_TTL_MS = 30 * 60 * 1000;
export const MAX_EDITED_FILES_PER_CONVERSATION = 50;
export const MAX_TRACKED_CONVERSATIONS = 20;

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * @param {string} candidate
 * @param {string} root
 * @returns {boolean}
 */
function isWithinRoot(candidate, root) {
  const c = normalizeForCompare(candidate).replace(/\/+$/, "");
  const r = normalizeForCompare(root).replace(/\/+$/, "");
  if (!c || !r) return false;
  return c === r || c.startsWith(`${r}/`);
}

/**
 * @param {readonly string[] | undefined} allowedRoots
 * @returns {string[]}
 */
function getCanonicalAllowedRoots(allowedRoots) {
  const roots =
    Array.isArray(allowedRoots) && allowedRoots.length > 0 ? allowedRoots : DEFAULT_ARTIFACT_ROOTS;
  /** @type {string[]} */
  const out = [];
  for (const root of roots) {
    if (typeof root !== "string" || !path.isAbsolute(root)) continue;
    const canon = resolveCanonicalPath(root, root) ?? path.resolve(root);
    out.push(canon);
  }
  return out;
}

/**
 * @param {string} candidate
 * @param {readonly string[]} canonicalRoots
 * @returns {boolean}
 */
function isWithinAnyAllowedRoot(candidate, canonicalRoots) {
  for (const root of canonicalRoots) {
    if (isWithinRoot(candidate, root)) {
      return true;
    }
  }
  return false;
}

/**
 * @param {string | undefined | null} conversationId
 * @returns {string | null}
 */
function sanitizeConversationId(conversationId) {
  if (typeof conversationId !== "string") return null;
  const trimmed = conversationId.trim();
  if (!trimmed || trimmed.length > 128 || UNSAFE_KEYS.has(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Resolves and validates `<artifactDirectoryPath>/scratch/.verify_state.json`.
 * Returns `null` when the path is invalid, inside the repository, a symlink escape,
 * a secret path, or outside `allowedRoots`.
 *
 * @param {string | undefined | null} artifactDirectoryPath
 * @param {VerifyStateOptions} [options]
 * @returns {string | null}
 */
export function resolveSafeVerifyStatePath(artifactDirectoryPath, options = {}) {
  if (typeof artifactDirectoryPath !== "string") return null;
  const trimmed = artifactDirectoryPath.trim();
  if (!trimmed || !path.isAbsolute(trimmed)) return null;

  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const inspectedDir = inspectTargetPath(trimmed, repoRoot);
  if (!inspectedDir || inspectedDir.withinRepo || inspectedDir.isSymlinkEscape) {
    return null;
  }
  if (isSecretPath(trimmed) || isSecretPath(inspectedDir.canonical)) {
    return null;
  }

  const canonicalRoots = getCanonicalAllowedRoots(options.allowedRoots);
  if (canonicalRoots.length === 0) return null;

  const canonicalDir = resolveCanonicalPath(trimmed, trimmed);
  if (!canonicalDir || !isWithinAnyAllowedRoot(canonicalDir, canonicalRoots)) {
    return null;
  }

  const scratchDir = path.join(canonicalDir, "scratch");
  const inspectedScratch = inspectTargetPath(scratchDir, repoRoot);
  if (!inspectedScratch || inspectedScratch.withinRepo || inspectedScratch.isSymlinkEscape) {
    return null;
  }
  if (
    isSecretPath(scratchDir) ||
    isSecretPath(inspectedScratch.canonical) ||
    !isWithinAnyAllowedRoot(inspectedScratch.canonical, canonicalRoots)
  ) {
    return null;
  }

  const stateFile = path.join(inspectedScratch.canonical, ".verify_state.json");
  const inspectedState = inspectTargetPath(stateFile, repoRoot);
  if (!inspectedState || inspectedState.withinRepo || inspectedState.isSymlinkEscape) {
    return null;
  }
  if (
    isSecretPath(stateFile) ||
    isSecretPath(inspectedState.canonical) ||
    !isWithinAnyAllowedRoot(inspectedState.canonical, canonicalRoots)
  ) {
    return null;
  }

  return inspectedState.canonical;
}

/**
 * @param {unknown} raw
 * @returns {ConversationVerifyState | null}
 */
function normalizeEntry(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = /** @type {Record<string, unknown>} */ (raw);
  const dirty = Boolean(record.dirty);
  const editedFiles = Array.isArray(record.editedFiles)
    ? record.editedFiles
        .filter((f) => typeof f === "string" && f.length > 0)
        .slice(0, MAX_EDITED_FILES_PER_CONVERSATION)
    : [];
  const lastEditAt =
    typeof record.lastEditAt === "number" && Number.isFinite(record.lastEditAt)
      ? record.lastEditAt
      : null;
  const verifiedAt =
    typeof record.verifiedAt === "number" && Number.isFinite(record.verifiedAt)
      ? record.verifiedAt
      : null;
  const remindedEditAt =
    typeof record.remindedEditAt === "number" && Number.isFinite(record.remindedEditAt)
      ? record.remindedEditAt
      : null;
  return { dirty, editedFiles, lastEditAt, verifiedAt, remindedEditAt };
}

/**
 * @param {string} stateFile
 * @returns {Record<string, ConversationVerifyState>}
 */
function readAllStatesUnsafe(stateFile) {
  /** @type {Record<string, ConversationVerifyState>} */
  const cleanMap = Object.create(null);
  try {
    if (!fs.existsSync(stateFile)) return cleanMap;
    const rawText = fs.readFileSync(stateFile, "utf8");
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return cleanMap;
    }
    const source = /** @type {Record<string, unknown>} */ (parsed);
    for (const key of Object.keys(source)) {
      if (UNSAFE_KEYS.has(key)) continue;
      const entry = normalizeEntry(source[key]);
      if (entry) {
        cleanMap[key] = entry;
      }
    }
    return cleanMap;
  } catch {
    return cleanMap;
  }
}

/**
 * @param {Record<string, ConversationVerifyState>} states
 * @returns {Record<string, ConversationVerifyState>}
 */
function pruneStates(states) {
  const keys = Object.keys(states);
  if (keys.length <= MAX_TRACKED_CONVERSATIONS) return states;

  const sorted = keys
    .map((key) => ({
      key,
      ts: Math.max(states[key].lastEditAt ?? 0, states[key].verifiedAt ?? 0),
    }))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, MAX_TRACKED_CONVERSATIONS);

  /** @type {Record<string, ConversationVerifyState>} */
  const next = Object.create(null);
  for (const item of sorted) {
    next[item.key] = states[item.key];
  }
  return next;
}

/**
 * @param {string} stateFile
 * @param {Record<string, ConversationVerifyState>} states
 * @returns {boolean}
 */
function writeAllStatesAtomic(stateFile, states) {
  const scratchDir = path.dirname(stateFile);
  const rand = Math.random().toString(16).slice(2, 8);
  const tmpFile = `${stateFile}.${process.pid}.${Date.now()}.${rand}.tmp`;
  try {
    fs.mkdirSync(scratchDir, { recursive: true });
    const pruned = pruneStates(states);
    fs.writeFileSync(tmpFile, JSON.stringify(pruned, null, 2), "utf8");
    fs.renameSync(tmpFile, stateFile);
    return true;
  } catch {
    try {
      if (fs.existsSync(tmpFile)) {
        fs.unlinkSync(tmpFile);
      }
    } catch {
      // Ignore cleanup failure on fail-safe path.
    }
    return false;
  }
}

/**
 * Reads the verification state for a conversation. Fails safe with `null` on missing or corrupt state.
 *
 * @param {string | undefined | null} artifactDirectoryPath
 * @param {string | undefined | null} conversationId
 * @param {VerifyStateOptions} [options]
 * @returns {ConversationVerifyState | null}
 */
export function readConversationVerifyState(artifactDirectoryPath, conversationId, options = {}) {
  const convId = sanitizeConversationId(conversationId);
  if (!convId) return null;
  const stateFile = resolveSafeVerifyStatePath(artifactDirectoryPath, options);
  if (!stateFile) return null;
  const all = readAllStatesUnsafe(stateFile);
  return Object.hasOwn(all, convId) ? all[convId] : null;
}

/**
 * Marks a conversation dirty after a `src/**` modification.
 * Monotonically advances `lastEditAt` and resets `remindedEditAt` to `null`.
 *
 * @param {string | undefined | null} artifactDirectoryPath
 * @param {string | undefined | null} conversationId
 * @param {string} repoRelativeFile
 * @param {VerifyStateOptions} [options]
 * @returns {boolean}
 */
export function markConversationDirty(
  artifactDirectoryPath,
  conversationId,
  repoRelativeFile,
  options = {}
) {
  const convId = sanitizeConversationId(conversationId);
  if (!convId || typeof repoRelativeFile !== "string" || !repoRelativeFile.trim()) {
    return false;
  }
  const stateFile = resolveSafeVerifyStatePath(artifactDirectoryPath, options);
  if (!stateFile) return false;

  const nowMs = options.nowMs ?? Date.now();
  const all = readAllStatesUnsafe(stateFile);
  const prev = Object.hasOwn(all, convId) ? all[convId] : null;
  const nextEditAt = Math.max(nowMs, (prev?.lastEditAt ?? 0) + 1);

  const normalizedFile = repoRelativeFile.trim();
  const prevFiles = prev ? prev.editedFiles.filter((f) => f !== normalizedFile) : [];
  const editedFiles = [...prevFiles, normalizedFile].slice(-MAX_EDITED_FILES_PER_CONVERSATION);

  all[convId] = {
    dirty: true,
    editedFiles,
    lastEditAt: nextEditAt,
    verifiedAt: prev?.verifiedAt ?? null,
    remindedEditAt: null,
  };

  return writeAllStatesAtomic(stateFile, all);
}

/**
 * Clears the dirty flag for a conversation after a clean verification command.
 *
 * @param {string | undefined | null} artifactDirectoryPath
 * @param {string | undefined | null} conversationId
 * @param {VerifyStateOptions} [options]
 * @returns {boolean}
 */
export function markConversationVerified(artifactDirectoryPath, conversationId, options = {}) {
  const convId = sanitizeConversationId(conversationId);
  if (!convId) return false;
  const stateFile = resolveSafeVerifyStatePath(artifactDirectoryPath, options);
  if (!stateFile) return false;

  const nowMs = options.nowMs ?? Date.now();
  const all = readAllStatesUnsafe(stateFile);
  const prev = Object.hasOwn(all, convId) ? all[convId] : null;

  all[convId] = {
    dirty: false,
    editedFiles: [],
    lastEditAt: prev?.lastEditAt ?? null,
    verifiedAt: nowMs,
    remindedEditAt: null,
  };

  return writeAllStatesAtomic(stateFile, all);
}

/**
 * Records that the Stop hook reminded the agent for a specific edit timestamp.
 *
 * @param {string | undefined | null} artifactDirectoryPath
 * @param {string | undefined | null} conversationId
 * @param {number} editTimestamp
 * @param {VerifyStateOptions} [options]
 * @returns {boolean}
 */
export function markConversationReminded(
  artifactDirectoryPath,
  conversationId,
  editTimestamp,
  options = {}
) {
  const convId = sanitizeConversationId(conversationId);
  if (!convId || typeof editTimestamp !== "number" || !Number.isFinite(editTimestamp)) {
    return false;
  }
  const stateFile = resolveSafeVerifyStatePath(artifactDirectoryPath, options);
  if (!stateFile) return false;

  const all = readAllStatesUnsafe(stateFile);
  if (!Object.hasOwn(all, convId)) return false;

  all[convId] = {
    ...all[convId],
    remindedEditAt: editTimestamp,
  };

  return writeAllStatesAtomic(stateFile, all);
}
