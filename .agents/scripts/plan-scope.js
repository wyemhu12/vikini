// @ts-check
/**
 * Plan approval evaluation, declared-file scope extraction, and 2-step mutation guards.
 */

import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, toRepoRelative, normalizeForCompare } from "./guard-paths.js";

const RANGE_SCOPED_EDIT_TOOLS = new Set([
  "replace_file_content",
  "multi_replace_file_content",
  "edit",
  "multiedit",
]);

/**
 * Checks whether the first 30 lines of a plan file contain an explicit
 * `- **Status**: Approved` or `- **Trạng thái**: Approved` header line.
 *
 * @param {string | undefined} content
 * @returns {boolean}
 */
export function hasApprovedPlanHeader(content) {
  if (typeof content !== "string" || !content.trim()) return false;
  const headerLines = content.split(/\r?\n/).slice(0, 30).join("\n");
  return /^(?:-\s*)?\*\*(?:Status|Trạng thái)\*\*:\s*Approved\s*$/im.test(headerLines);
}

/**
 * Checks whether the first 30 lines of a plan file contain an explicit
 * `- **Status**: Completed` or `- **Trạng thái**: Completed` header line.
 *
 * @param {string | undefined} content
 * @returns {boolean}
 */
export function hasCompletedPlanHeader(content) {
  if (typeof content !== "string" || !content.trim()) return false;
  const headerLines = content.split(/\r?\n/).slice(0, 30).join("\n");
  return /^(?:-\s*)?\*\*(?:Status|Trạng thái)\*\*:\s*Completed\s*$/im.test(headerLines);
}

/**
 * Checks whether the last non-blank line of a plan file strictly equals `"[PLAN_APPROVED]"`.
 *
 * @param {string | undefined} content
 * @returns {boolean}
 */
export function hasApprovedPlanFooter(content) {
  if (typeof content !== "string" || !content.trim()) return false;
  const lines = content.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (trimmed.length > 0) {
      return trimmed === "[PLAN_APPROVED]";
    }
  }
  return false;
}

/**
 * Evaluates raw markdown content of a single plan file in docs/plans/*.md
 * to determine if it is currently in an active Approved state.
 *
 * @param {string | undefined} content
 * @returns {boolean}
 */
export function evaluatePlanApprovalContent(content) {
  return hasApprovedPlanHeader(content) && hasApprovedPlanFooter(content);
}

/**
 * Single-Step Pre-Approved Plan Guard helper: detects whether a full-file write
 * (`write_to_file` / `write_file` / `Write`) targeting `docs/plans/*.md` pre-populates
 * `Status: Approved` in the first 30 lines OR `[PLAN_APPROVED]` on the last non-blank line.
 *
 * @param {string | undefined} newContent
 * @returns {boolean}
 */
export function isSelfForgedPlanWrite(newContent) {
  return hasApprovedPlanHeader(newContent) || hasApprovedPlanFooter(newContent);
}

/**
 * Counts lines in a string across LF and CRLF.
 *
 * @param {string} value
 * @returns {number}
 */
function countTextLines(value) {
  return value.split(/\r?\n/).length;
}

/**
 * Applies structured edits sequentially onto `existingContent` using `split(oldText).join(newText)`
 * (never raw `String.prototype.replace()`, preventing first-match Bypass A and `$&`/`$$` expansion).
 * Fails closed (`{ ok: false }`) if `oldText` is missing/unmatched OR occurs `> 1` times when
 * `toolName` is range-scoped or the replacement alters the line count.
 *
 * @param {string} existingContent
 * @param {Array<{ oldText: string, newText: string }>} edits
 * @param {{ toolName?: string }} [options]
 * @returns {{ ok: true, simulatedContent: string } | { ok: false, reason: string }}
 */
export function applyPlanEdits(existingContent, edits, options = {}) {
  if (typeof existingContent !== "string") {
    return { ok: false, reason: "existing plan content unavailable" };
  }
  if (!Array.isArray(edits) || edits.length === 0) {
    return { ok: false, reason: "missing plan edit operations" };
  }

  const toolKey = typeof options.toolName === "string" ? options.toolName.trim().toLowerCase() : "";
  const isRangeScoped = RANGE_SCOPED_EDIT_TOOLS.has(toolKey);
  let current = existingContent;

  for (const edit of edits) {
    if (!edit || typeof edit.oldText !== "string" || typeof edit.newText !== "string") {
      return { ok: false, reason: "malformed plan edit entry" };
    }
    if (edit.oldText.length === 0) {
      return { ok: false, reason: "empty oldText in plan edit" };
    }
    const parts = current.split(edit.oldText);
    const occurrences = parts.length - 1;
    if (occurrences === 0) {
      return { ok: false, reason: "oldText not found in existing plan" };
    }
    if (
      occurrences > 1 &&
      (isRangeScoped || countTextLines(edit.oldText) !== countTextLines(edit.newText))
    ) {
      return { ok: false, reason: "ambiguous duplicate Target in plan edit" };
    }
    current = parts.join(edit.newText);
  }

  return { ok: true, simulatedContent: current };
}

/**
 * Returns true ONLY when replacing the single Status Approved header line (first 30 lines)
 * in `existingContent` with Completed yields byte-for-byte `simulatedContent` (while retaining
 * existing `[PLAN_APPROVED]` footer untouched).
 *
 * @param {string | undefined} existingContent
 * @param {string | undefined} simulatedContent
 * @returns {boolean}
 */
export function isApprovedToCompletedOnlyTransition(existingContent, simulatedContent) {
  if (typeof existingContent !== "string" || typeof simulatedContent !== "string") {
    return false;
  }
  if (!hasApprovedPlanHeader(existingContent)) {
    return false;
  }
  const lineMatches = existingContent.match(/[^\r\n]*(?:\r?\n|$)/g) ?? [];
  const headerSlice = lineMatches.slice(0, 30);
  const tailSlice = lineMatches.slice(30);

  let replaced = 0;
  const updatedHeader = headerSlice.map((line) => {
    const lineEndMatch = line.match(/(\r?\n)$/);
    const eol = lineEndMatch ? lineEndMatch[1] : "";
    const body = eol ? line.slice(0, -eol.length) : line;
    const statusMatch = body.match(/^((?:-\s*)?\*\*(?:Status|Trạng thái)\*\*:\s*)Approved(\s*)$/i);
    if (statusMatch) {
      replaced += 1;
      return `${statusMatch[1]}Completed${statusMatch[2]}${eol}`;
    }
    return line;
  });

  if (replaced !== 1) {
    return false;
  }
  const expected = updatedHeader.join("") + tailSlice.join("");
  return expected === simulatedContent;
}

/**
 * Simulates post-edit document (`simulatedContent`) and evaluates in strict order:
 * 1. If `existingContent` is Approved: check `isApprovedToCompletedOnlyTransition()` FIRST -> `{ blocked: false }`;
 *    otherwise -> `scope_mutation`.
 * 2. Otherwise check self-forgery on `simulatedContent` vs `existingContent` -> `self_forgery`.
 *
 * @param {{
 *   toolName?: string,
 *   existingContent?: string,
 *   edits?: Array<{ oldText: string, newText: string }>,
 *   oldContent?: string,
 *   newContent?: string,
 *   hasMalformedEdits?: boolean,
 * }} params
 * @returns {{ blocked: false } | { blocked: true, kind: "self_forgery" | "scope_mutation", reason: string, simulatedContent?: string }}
 */
export function evaluatePlanMutation(params) {
  if (!params || params.hasMalformedEdits) {
    return {
      blocked: true,
      kind: "scope_mutation",
      reason: "Plan Scope Mutation Guard: malformed plan edit payload",
    };
  }

  /** @type {Array<{ oldText: string, newText: string }>} */
  let editList = [];
  if (Array.isArray(params.edits) && params.edits.length > 0) {
    editList = params.edits;
  } else if (typeof params.oldContent === "string" && typeof params.newContent === "string") {
    editList = [{ oldText: params.oldContent, newText: params.newContent }];
  } else {
    return {
      blocked: true,
      kind: "scope_mutation",
      reason: "Plan Scope Mutation Guard: missing edit diff for plan file",
    };
  }

  if (typeof params.existingContent !== "string") {
    return {
      blocked: true,
      kind: "scope_mutation",
      reason: "Plan Scope Mutation Guard: existing plan content unavailable",
    };
  }

  const applied = applyPlanEdits(params.existingContent, editList, { toolName: params.toolName });
  if (!applied.ok) {
    return {
      blocked: true,
      kind: "scope_mutation",
      reason: `Plan Scope Mutation Guard: ${applied.reason}`,
    };
  }

  const { simulatedContent } = applied;

  if (hasApprovedPlanHeader(params.existingContent)) {
    if (isApprovedToCompletedOnlyTransition(params.existingContent, simulatedContent)) {
      return { blocked: false };
    }
    return {
      blocked: true,
      kind: "scope_mutation",
      reason:
        "Plan Scope Mutation Guard: modifying an Approved plan other than closing Status: Approved -> Completed requires explicit approval",
    };
  }

  const introducedHeader =
    !hasApprovedPlanHeader(params.existingContent) && hasApprovedPlanHeader(simulatedContent);
  const introducedFooter =
    !hasApprovedPlanFooter(params.existingContent) && hasApprovedPlanFooter(simulatedContent);

  if (introducedHeader || introducedFooter) {
    return {
      blocked: true,
      kind: "self_forgery",
      reason:
        "Plan Self-Forgery Guard: 2-step approval or [PLAN_APPROVED] insertion requires explicit approval",
      simulatedContent,
    };
  }

  return { blocked: false };
}

/**
 * Parses a candidate path token immediately after `[NEW]`, `[MODIFY]`, or `[DELETE]`.
 *
 * @param {string} cleaned
 * @returns {string | undefined}
 */
function parseCandidatePathToken(cleaned) {
  const mdBacktickMatch = cleaned.match(/^\[`([^`]+)`\]\([^)]*\)/);
  if (mdBacktickMatch) return mdBacktickMatch[1];

  const mdPlainMatch = cleaned.match(/^\[([^\]]+)\]\([^)]*\)/);
  if (mdPlainMatch) return mdPlainMatch[1];

  const backtickMatch = cleaned.match(/^`([^`]+)`/);
  if (backtickMatch) return backtickMatch[1];

  const tokenMatch = cleaned.match(/^([^\s|]+?)(?:[:;,]|$|\s)/);
  return tokenMatch ? tokenMatch[1] : undefined;
}

/**
 * Extracts repo-relative POSIX paths grouped by `[NEW]`, `[MODIFY]`, and `[DELETE]`
 * inside `## Technical Plan` (strictly before `## Audit History`).
 * Rejects globs (`*`, `?`), directory paths (ending with `/` or `\`), and traversal (`..`).
 *
 * @param {string | undefined} content
 * @returns {{ newFiles: string[], modifyFiles: string[], deleteFiles: string[] }}
 */
export function extractDeclaredFilesByTag(content) {
  if (typeof content !== "string" || !content.trim()) {
    return { newFiles: [], modifyFiles: [], deleteFiles: [] };
  }

  const lines = content.split(/\r?\n/);
  const hasTechPlanHeading = lines.some((l) => /^##\s+Technical Plan\b/i.test(l.trim()));
  let inTechPlan = !hasTechPlanHeading;

  /** @type {Record<"NEW" | "MODIFY" | "DELETE", Map<string, string>>} */
  const buckets = {
    NEW: new Map(),
    MODIFY: new Map(),
    DELETE: new Map(),
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^##\s+Audit History\b/i.test(trimmed)) break;
    if (/^##\s+Technical Plan\b/i.test(trimmed)) {
      inTechPlan = true;
      continue;
    }
    if (!inTechPlan) continue;
    if (/^#{1,6}\s+/.test(trimmed)) continue;

    const tagMatch = rawLine.match(/`?\[(NEW|MODIFY|DELETE)\]`?/);
    if (!tagMatch || tagMatch.index === undefined) continue;

    const tag = /** @type {"NEW" | "MODIFY" | "DELETE"} */ (tagMatch[1]);
    const afterTag = rawLine.slice(tagMatch.index + tagMatch[0].length);
    const cleaned = afterTag.replace(/^[\s|\-:]+/, "");
    if (!cleaned) continue;

    const candidate = parseCandidatePathToken(cleaned);
    if (!candidate) continue;

    const rawPath = candidate.trim();
    if (!rawPath) continue;
    if (
      rawPath.startsWith("(") ||
      (!rawPath.includes("/") && !rawPath.includes("\\") && !rawPath.includes("."))
    ) {
      continue;
    }
    if (rawPath.includes("*") || rawPath.includes("?")) continue;
    if (rawPath.endsWith("/") || rawPath.endsWith("\\")) continue;
    if (/(?:^|[/\\])\.\.(?:[/\\]|$)/.test(rawPath)) continue;

    const rel = toRepoRelative(rawPath);
    if (!rel) continue;

    const norm = normalizeForCompare(rel);
    if (norm && !buckets[tag].has(norm)) {
      buckets[tag].set(norm, rel);
    }
  }

  const sortValues = (/** @type {Map<string, string>} */ m) =>
    Array.from(m.values()).sort((a, b) => a.localeCompare(b));

  return {
    newFiles: sortValues(buckets.NEW),
    modifyFiles: sortValues(buckets.MODIFY),
    deleteFiles: sortValues(buckets.DELETE),
  };
}

/**
 * Extracts repo-relative POSIX paths declared with `[NEW]`, `[MODIFY]`, or `[DELETE]`
 * inside the `## Technical Plan` section (strictly before `## Audit History`).
 *
 * @param {string | undefined} content
 * @returns {string[]} Sorted list of repo-relative POSIX file paths
 */
export function extractDeclaredFiles(content) {
  const { newFiles, modifyFiles, deleteFiles } = extractDeclaredFilesByTag(content);
  /** @type {Map<string, string>} */
  const union = new Map();
  for (const file of [...newFiles, ...modifyFiles, ...deleteFiles]) {
    const norm = normalizeForCompare(file);
    if (norm && !union.has(norm)) {
      union.set(norm, file);
    }
  }
  return Array.from(union.values()).sort((a, b) => a.localeCompare(b));
}

/**
 * Resolves `maxDatePrefix` for spoofed future-date filtering.
 *
 * @param {{ maxDatePrefix?: string }} [options]
 * @returns {string}
 */
function resolveMaxDatePrefix(options = {}) {
  return typeof options.maxDatePrefix === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.maxDatePrefix)
    ? options.maxDatePrefix
    : new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
}

/**
 * Extracts the `YYYY-MM-DD` date prefix from a dated plan filename.
 *
 * @param {string} filename
 * @returns {string}
 */
function extractDatedPlanPrefix(filename) {
  const base = path.basename(filename);
  if (!/\.md$/i.test(base)) return "";
  const match = base.match(/^(\d{4}-\d{2}-\d{2})-/);
  return match ? match[1] : "";
}

/**
 * Returns all active Approved plan entries from the newest valid `YYYY-MM-DD` date group
 * (used for flat root `docs/plans/` fallback).
 * If ANY plan in the newest date group is pending (neither Approved nor Completed),
 * returns `[]` (fail-safe freeze).
 *
 * @param {Array<{ filename: string, mtimeMs: number, content: string }>} planEntries
 * @param {{ maxDatePrefix?: string }} [options]
 * @returns {Array<{ filename: string, mtimeMs: number, content: string }>}
 */
export function getActiveApprovedPlans(planEntries, options = {}) {
  if (!Array.isArray(planEntries) || planEntries.length === 0) return [];

  const maxDatePrefix = resolveMaxDatePrefix(options);

  const withPrefix = planEntries
    .map((entry) => ({
      ...entry,
      datePrefix: extractDatedPlanPrefix(entry.filename),
    }))
    .filter((item) => item.datePrefix !== "" && item.datePrefix <= maxDatePrefix);

  if (withPrefix.length === 0) return [];

  withPrefix.sort((a, b) => {
    if (a.datePrefix !== b.datePrefix) {
      return b.datePrefix.localeCompare(a.datePrefix);
    }
    return b.mtimeMs - a.mtimeMs;
  });

  const latestDatePrefix = withPrefix[0].datePrefix;
  const latestGroup = withPrefix.filter((item) => item.datePrefix === latestDatePrefix);

  /** @type {Array<{ filename: string, mtimeMs: number, content: string }>} */
  const approvedPlans = [];
  for (const plan of latestGroup) {
    if (evaluatePlanApprovalContent(plan.content)) {
      approvedPlans.push(plan);
    } else if (!hasCompletedPlanHeader(plan.content)) {
      return [];
    }
  }

  return approvedPlans;
}

/**
 * Evaluates ALL valid dated `.md` plans inside `docs/plans/active/` across ALL dates:
 * - If ANY plan in `active/` is neither Approved nor Completed -> returns `[]` (fail-safe freeze).
 * - Otherwise returns all Approved plans in `active/` for scope union.
 *
 * @param {Array<{ filename: string, mtimeMs: number, content: string }>} planEntries
 * @param {{ maxDatePrefix?: string }} [options]
 * @returns {Array<{ filename: string, mtimeMs: number, content: string }>}
 */
export function evaluateActiveDirPlans(planEntries, options = {}) {
  if (!Array.isArray(planEntries) || planEntries.length === 0) return [];
  const maxDatePrefix = resolveMaxDatePrefix(options);

  const validDated = planEntries.filter((entry) => {
    const prefix = extractDatedPlanPrefix(entry.filename);
    return prefix !== "" && prefix <= maxDatePrefix;
  });

  if (validDated.length === 0) return [];

  /** @type {Array<{ filename: string, mtimeMs: number, content: string }>} */
  const approvedPlans = [];
  for (const plan of validDated) {
    if (evaluatePlanApprovalContent(plan.content)) {
      approvedPlans.push(plan);
    } else if (!hasCompletedPlanHeader(plan.content)) {
      return [];
    }
  }

  return approvedPlans;
}

/**
 * Evaluates all plan files in `docs/plans/` deterministically to check whether the
 * newest date group has at least one Approved plan and no pending plans.
 *
 * @param {Array<{ filename: string, mtimeMs: number, content: string }>} planEntries
 * @param {{ maxDatePrefix?: string }} [options]
 * @returns {boolean}
 */
export function evaluateLatestDateGroupPlans(planEntries, options = {}) {
  return getActiveApprovedPlans(planEntries, options).length > 0;
}

/**
 * Reads `docs/plans/active/*.md` first (ONLY when `active/` has >= 1 valid dated `.md` plan,
 * ignoring `.gitkeep`, `README.md`, `INDEX.md`, and subdirs). Falls back to root `docs/plans/*.md`
 * and filters `YYYY-MM-DD` prefixes BEFORE calling `fs.statSync`/`fs.readFileSync`.
 * Fails closed (`{ approved: false, files: [] }`) on any filesystem error.
 *
 * @param {{ plansDir?: string, maxDatePrefix?: string }} [options]
 * @returns {{ approved: boolean, files: string[] }}
 */
export function getApprovedPlanScope(options = {}) {
  try {
    const plansDir = options.plansDir ?? path.join(REPO_ROOT, "docs", "plans");
    if (!fs.existsSync(plansDir)) {
      return { approved: false, files: [] };
    }

    const maxDatePrefix = resolveMaxDatePrefix(options);
    const activeDir = path.join(plansDir, "active");

    /** @type {Array<{ filename: string, mtimeMs: number, content: string }>} */
    let activePlans = [];

    const activeFilenames = fs.existsSync(activeDir)
      ? fs.readdirSync(activeDir).filter((f) => {
          const prefix = extractDatedPlanPrefix(f);
          if (!prefix || prefix > maxDatePrefix) return false;
          return fs.statSync(path.join(activeDir, f)).isFile();
        })
      : [];

    if (activeFilenames.length > 0) {
      const activeEntries = activeFilenames.map((f) => {
        const fullPath = path.join(activeDir, f);
        return {
          filename: f,
          mtimeMs: fs.statSync(fullPath).mtimeMs,
          content: fs.readFileSync(fullPath, "utf8"),
        };
      });
      activePlans = evaluateActiveDirPlans(activeEntries, options);
    } else {
      const datedFilenames = fs
        .readdirSync(plansDir)
        .map((f) => ({ filename: f, datePrefix: extractDatedPlanPrefix(f) }))
        .filter((item) => item.datePrefix !== "" && item.datePrefix <= maxDatePrefix);

      if (datedFilenames.length === 0) {
        return { approved: false, files: [] };
      }

      datedFilenames.sort((a, b) => b.datePrefix.localeCompare(a.datePrefix));
      const latestDatePrefix = datedFilenames[0].datePrefix;
      const latestEntries = datedFilenames
        .filter((item) => item.datePrefix === latestDatePrefix)
        .map((item) => {
          const fullPath = path.join(plansDir, item.filename);
          return {
            filename: item.filename,
            mtimeMs: fs.statSync(fullPath).mtimeMs,
            content: fs.readFileSync(fullPath, "utf8"),
          };
        });

      activePlans = getActiveApprovedPlans(latestEntries, options);
    }

    if (activePlans.length === 0) {
      return { approved: false, files: [] };
    }

    /** @type {Map<string, string>} */
    const union = new Map();
    for (const plan of activePlans) {
      for (const file of extractDeclaredFiles(plan.content)) {
        const norm = normalizeForCompare(file);
        if (norm && !union.has(norm)) {
          union.set(norm, file);
        }
      }
    }

    return {
      approved: true,
      files: Array.from(union.values()).sort((a, b) => a.localeCompare(b)),
    };
  } catch {
    return { approved: false, files: [] };
  }
}
