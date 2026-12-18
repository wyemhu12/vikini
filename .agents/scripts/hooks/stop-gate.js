// @ts-check
/* global process */
/**
 * Antigravity 2.0 `Stop` hook.
 * Reminds the agent once per edit batch to run verification (`npm run type-check` / `npm run verify`)
 * before ending, while strictly preventing infinite continuation loops or cross-turn nagging.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  STOP_REMINDER_TTL_MS,
  markConversationReminded,
  readConversationVerifyState,
} from "./verify-state.js";

export const MAX_STOP_REASON_LINES = 5;

/**
 * @param {string[]} editedFiles
 * @returns {string}
 */
function formatStopReason(editedFiles) {
  const listed = editedFiles.slice(0, 3);
  const extra = editedFiles.length > 3 ? ` (+${editedFiles.length - 3} more)` : "";
  const lines = [
    `[Vikini Stop Gate] Unverified edits detected in src/ (${editedFiles.length} file(s)):`,
    `- ${listed.join(", ")}${extra}`,
    "Run `npm run type-check` or `npm run verify` before finishing this task.",
  ];
  return lines.slice(0, MAX_STOP_REASON_LINES).join("\n");
}

/**
 * Evaluates the 6 strict gate conditions for `Stop`.
 *
 * @param {unknown} payload
 * @param {{ allowedRoots?: readonly string[], repoRoot?: string, nowMs?: number }} [options]
 * @returns {{} | { decision: "continue", reason: string }}
 */
export function evaluateStopGate(payload, options = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {};
  }
  const root = /** @type {Record<string, unknown>} */ (payload);

  if (root.terminationReason !== "NO_TOOL_CALL") return {};
  if (root.continuationActive === true) return {};
  if (root.fullyIdle === false) return {};

  const conversationId =
    typeof root.conversationId === "string"
      ? root.conversationId
      : typeof root.conversation_id === "string"
        ? root.conversation_id
        : undefined;
  const artifactDirectoryPath =
    typeof root.artifactDirectoryPath === "string"
      ? root.artifactDirectoryPath
      : typeof root.artifact_directory_path === "string"
        ? root.artifact_directory_path
        : undefined;

  const state = readConversationVerifyState(artifactDirectoryPath, conversationId, options);
  if (
    !state ||
    !state.dirty ||
    !Array.isArray(state.editedFiles) ||
    state.editedFiles.length === 0
  ) {
    return {};
  }
  if (typeof state.lastEditAt !== "number" || !Number.isFinite(state.lastEditAt)) {
    return {};
  }
  if (state.remindedEditAt === state.lastEditAt) {
    return {};
  }

  const nowMs = options.nowMs ?? Date.now();
  if (nowMs - state.lastEditAt > STOP_REMINDER_TTL_MS) {
    return {};
  }

  markConversationReminded(artifactDirectoryPath, conversationId, state.lastEditAt, options);
  return {
    decision: "continue",
    reason: formatStopReason(state.editedFiles),
  };
}

/**
 * Executes the `Stop` hook handler. Always fails open with `exitCode: 0`.
 *
 * @param {string} rawStdin
 * @param {{ allowedRoots?: readonly string[], repoRoot?: string, nowMs?: number }} [options]
 * @returns {{ stdout: string, exitCode: 0 }}
 */
export function runStopGateHook(rawStdin, options = {}) {
  try {
    if (typeof rawStdin !== "string" || !rawStdin.trim()) {
      return { stdout: "{}", exitCode: 0 };
    }
    const payload = JSON.parse(rawStdin);
    const out = evaluateStopGate(payload, options);
    return { stdout: JSON.stringify(out), exitCode: 0 };
  } catch {
    return { stdout: "{}", exitCode: 0 };
  }
}

const isMainModule =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  let raw = "";
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch {
    raw = "";
  }
  const result = runStopGateHook(raw);
  process.stdout.write(result.stdout);
  process.exitCode = result.exitCode;
}
