// @ts-check
/* global Buffer, process */
/**
 * Antigravity 2.0 `SessionStart` hook.
 * Reads at most 4 KB per open plan in `docs/plans/active/` (with root fallback)
 * and injects a compact (<= 5 lines, <= 360 chars) summary when plans are open.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT } from "../guard-paths.js";

/**
 * @typedef {{
 *   relativePath: string,
 *   status: string,
 *   datePrefix: string,
 *   isStaleApproved: boolean,
 * }} OpenPlanSummary
 */

export const PLAN_HEADER_READ_BYTES = 4096;
export const STALE_APPROVED_DAYS = 3;
export const MAX_INJECTED_LINES = 5;

const MAX_INJECTED_CHARS = 360;
const MS_PER_DAY = 86_400_000;
const DATED_PLAN_RE = /^(\d{4}-\d{2}-\d{2})-.+\.md$/i;
const STATUS_LINE_RE =
  /^\s*(?:[-*]\s*)?\*{0,2}(?:Status|Trạng thái)\*{0,2}\s*:\s*\*{0,2}([^\r\n*]+?)\*{0,2}\s*$/i;

/**
 * Reads up to `maxBytes` from the head of a plan file without loading the full body.
 *
 * @param {string} absPath
 * @param {number} [maxBytes]
 * @returns {string}
 */
export function readPlanHead(absPath, maxBytes = PLAN_HEADER_READ_BYTES) {
  let fd = null;
  try {
    fd = fs.openSync(absPath, "r");
    const size = Math.max(0, Math.min(maxBytes, 64 * 1024));
    const buf = Buffer.alloc(size);
    const bytesRead = fs.readSync(fd, buf, 0, size, 0);
    return buf.subarray(0, bytesRead).toString("utf8");
  } catch {
    return "";
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close error.
      }
    }
  }
}

/**
 * Parses plan status from the first 30 lines (supports both `Status` and `Trạng thái`).
 *
 * @param {string} headContent
 * @returns {string}
 */
export function parsePlanStatus(headContent) {
  if (typeof headContent !== "string" || !headContent) return "Unknown";
  const lines = headContent
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .slice(0, 30);
  for (const line of lines) {
    const match = line.match(STATUS_LINE_RE);
    if (match && match[1]) {
      const cleaned = match[1].replace(/\*{1,2}/g, "").trim();
      if (cleaned) return cleaned;
    }
  }
  return "Unknown";
}

/**
 * @param {string} datePrefix
 * @returns {number | null}
 */
function parseUtcDateMs(datePrefix) {
  const m = datePrefix.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * @param {string} dirAbs
 * @param {string} relPrefix
 * @returns {Array<{ absPath: string, relativePath: string, datePrefix: string, mtimeMs: number }>}
 */
function collectDatedPlanFiles(dirAbs, relPrefix) {
  try {
    if (!fs.existsSync(dirAbs)) return [];
    const entries = fs.readdirSync(dirAbs).sort((a, b) => b.localeCompare(a));
    /** @type {Array<{ absPath: string, relativePath: string, datePrefix: string, mtimeMs: number }>} */
    const out = [];
    for (const entry of entries) {
      const lower = entry.toLowerCase();
      if (lower === "readme.md" || lower === "index.md" || lower === ".gitkeep") continue;
      const match = entry.match(DATED_PLAN_RE);
      if (!match) continue;
      const absPath = path.join(dirAbs, entry);
      const stat = fs.statSync(absPath);
      if (!stat.isFile()) continue;
      out.push({
        absPath,
        relativePath: `${relPrefix}/${entry}`.replace(/\\/g, "/"),
        datePrefix: match[1],
        mtimeMs: stat.mtimeMs,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Scans `docs/plans/active/` first (with fallback to root `docs/plans/`) for non-completed plans.
 *
 * @param {{ plansDir?: string, nowMs?: number }} [options]
 * @returns {OpenPlanSummary[]}
 */
export function scanOpenPlans(options = {}) {
  const plansDir = options.plansDir ?? path.join(REPO_ROOT, "docs", "plans");
  const nowMs = options.nowMs ?? Date.now();
  const staleWindowMs = STALE_APPROVED_DAYS * MS_PER_DAY;

  const activeDir = path.join(plansDir, "active");
  const activeCandidates = collectDatedPlanFiles(activeDir, "docs/plans/active");
  const candidates =
    activeCandidates.length > 0 ? activeCandidates : collectDatedPlanFiles(plansDir, "docs/plans");

  /** @type {OpenPlanSummary[]} */
  const open = [];
  for (const item of candidates) {
    const head = readPlanHead(item.absPath, PLAN_HEADER_READ_BYTES);
    const status = parsePlanStatus(head);
    if (status.toLowerCase() === "completed") continue;

    const dateMs = parseUtcDateMs(item.datePrefix);
    const isOldDate = dateMs !== null && nowMs - dateMs > staleWindowMs;
    const isOldMtime = nowMs - item.mtimeMs > staleWindowMs;
    const isStaleApproved = status.toLowerCase() === "approved" && (isOldDate || isOldMtime);

    open.push({
      relativePath: item.relativePath,
      status,
      datePrefix: item.datePrefix,
      isStaleApproved,
    });
  }
  return open;
}

/**
 * @param {string} relPath
 * @param {number} maxLen
 * @returns {string}
 */
function compactPath(relPath, maxLen) {
  if (relPath.length <= maxLen) return relPath;
  if (maxLen <= 12) return relPath.slice(-maxLen);
  return `...${relPath.slice(-(maxLen - 3))}`;
}

/**
 * Builds the strict Antigravity 2.0 `SessionStart` protojson payload.
 *
 * @param {OpenPlanSummary[]} openPlans
 * @returns {Record<string, unknown>}
 */
export function buildSessionStartOutput(openPlans) {
  if (!Array.isArray(openPlans) || openPlans.length === 0) {
    return {};
  }

  const maxListed = openPlans.length > 3 ? 3 : openPlans.length;
  const lines = [`[Vikini] Open plans (${openPlans.length}):`];
  for (let i = 0; i < maxListed; i += 1) {
    const plan = openPlans[i];
    const staleTag = plan.isStaleApproved ? " (stale >3d)" : "";
    const budgetForPath = Math.max(24, 96 - plan.status.length - staleTag.length);
    const displayPath = compactPath(plan.relativePath, budgetForPath);
    lines.push(`- ${displayPath} [${plan.status}]${staleTag}`);
  }
  if (openPlans.length > 3) {
    lines.push(`(+${openPlans.length - 3} more)`);
  }

  let message = lines.slice(0, MAX_INJECTED_LINES).join("\n");
  if (message.length > MAX_INJECTED_CHARS) {
    message = `${message.slice(0, MAX_INJECTED_CHARS - 3)}...`;
  }

  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: message,
        },
      },
    ],
  };
}

/**
 * Executes the `SessionStart` hook handler. Always fails open with `exitCode: 0`.
 *
 * @param {string} rawStdin
 * @param {{ plansDir?: string, nowMs?: number }} [options]
 * @returns {{ stdout: string, exitCode: 0 }}
 */
export function runSessionStartHook(rawStdin, options = {}) {
  try {
    if (typeof rawStdin === "string" && rawStdin.trim().length > 0) {
      JSON.parse(rawStdin);
    }
    const openPlans = scanOpenPlans(options);
    const payload = buildSessionStartOutput(openPlans);
    return { stdout: JSON.stringify(payload), exitCode: 0 };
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
  const result = runSessionStartHook(raw);
  process.stdout.write(result.stdout);
  process.exitCode = result.exitCode;
}
