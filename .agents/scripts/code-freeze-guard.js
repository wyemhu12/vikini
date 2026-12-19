// @ts-check
/**
 * Code Freeze Guard — PreToolUse hook for write_to_file / replace_file_content / run_command / Read / Grep.
 *
 * Policy: V3.1 Ask-Once on Plan Approval (Decided by Product Manager / QA):
 *   - ALLOW writes to the plan/doc surface (docs/*.md and root planning artifacts).
 *   - ALLOW writes to external Antigravity artifacts (~/.gemini/antigravity/brain/).
 *   - ALLOW Fast-Track micro-edits (replace_file_content / edit_file, <= 60 lines) on UI/translation/styling surfaces without an approved plan (excluding side-effect APIs in .tsx).
 *   - Single user force_ask at plan approval (Status: Approved / [PLAN_APPROVED]), listing any declared guarded files upfront.
 *   - Once approved: ALLOW writes to files (including guarded files) explicitly declared with [NEW]/[MODIFY]/[DELETE] in the active approved plan(s) (0 repeat prompts), EXCEPT:
 *     - Secrets (isSecretPath: .env*, *.pem, *.key, *.p12, *.pfx, .npmrc, service-account*.json, ~/.ssh, ~/.aws, ~/.supabase, ~/.kube) -> ALWAYS force_ask.
 *     - Test weakening signals (assessTestIntegrity / disabled modifiers in new test files) -> ALWAYS force_ask.
 *     - Undeclared guarded files or edits without an approved plan -> ALWAYS force_ask.
 *   - ALLOW run_command only for token-validated read-only commands with no shell
 *     chaining, subexpressions, redirection, mutating flags, or .env* secret access.
 *
 * Platform-level enforcement of the Strict Code Freeze rule in .agents/rules/01-workflow.md.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  REPO_ROOT,
  REPO_ROOT_REAL,
  toPosix,
  toRepoRelative,
  normalizeForCompare,
  isEnvSecretPath,
  isSecretPath,
  isSensitiveAuthOrProxyFile,
  inspectTargetPath,
  resolveCanonicalPath,
} from "./guard-paths.js";
import {
  hasApprovedPlanHeader,
  hasCompletedPlanHeader,
  hasApprovedPlanFooter,
  evaluatePlanApprovalContent,
  isSelfForgedPlanWrite,
  evaluateLatestDateGroupPlans,
  extractDeclaredFiles,
  extractDeclaredFilesByTag,
  applyPlanEdits,
  isApprovedToCompletedOnlyTransition,
  evaluatePlanMutation,
  evaluateActiveDirPlans,
  getActiveApprovedPlans,
  getApprovedPlanScope,
} from "./plan-scope.js";
import {
  evaluateCommand,
  commandTargetsSecret,
  SAFE_TOKEN,
  isSafeUnquotedToken,
  tokenizeSegment,
} from "./command-policy.js";
import { evaluateMcpTool, SAFE_MCP_TOOLS } from "./mcp-policy.js";

export {
  REPO_ROOT,
  REPO_ROOT_REAL,
  toPosix,
  toRepoRelative,
  normalizeForCompare,
  isEnvSecretPath,
  isSecretPath,
  isSensitiveAuthOrProxyFile,
  inspectTargetPath,
  resolveCanonicalPath,
  hasApprovedPlanHeader,
  hasCompletedPlanHeader,
  hasApprovedPlanFooter,
  evaluatePlanApprovalContent,
  isSelfForgedPlanWrite,
  evaluateLatestDateGroupPlans,
  extractDeclaredFiles,
  extractDeclaredFilesByTag,
  applyPlanEdits,
  isApprovedToCompletedOnlyTransition,
  evaluatePlanMutation,
  evaluateActiveDirPlans,
  getActiveApprovedPlans,
  getApprovedPlanScope,
  evaluateCommand,
  commandTargetsSecret,
  SAFE_TOKEN,
  isSafeUnquotedToken,
  tokenizeSegment,
  evaluateMcpTool,
  SAFE_MCP_TOOLS,
};

/**
 * @typedef {{ decision: 'allow' | 'deny' | 'ask' | 'force_ask', reason?: string }} GuardDecision
 * @typedef {{
 *   toolName?: string,
 *   targetFile?: string,
 *   searchGlob?: string,
 *   command?: string,
 *   newContent?: string,
 *   oldContent?: string,
 *   hasEmptyEdit?: boolean,
 *   edits?: Array<{ oldText: string, newText: string }>,
 *   hasMalformedEdits?: boolean,
 *   mcpServer?: string,
 *   mcpTool?: string,
 *   mcpArgs?: Record<string, unknown>,
 *   mcpArgsMalformed?: boolean,
 * }} GuardInput
 * @typedef {{ planApproved?: boolean, approvedFiles?: readonly string[], existingPlanContent?: string }} DecideOptions
 */

/** Root directory for Antigravity brain artifacts. */
export const ARTIFACT_ROOT = path.resolve(os.homedir(), ".gemini/antigravity/brain");
export const ARTIFACT_ROOT_REAL =
  resolveCanonicalPath(ARTIFACT_ROOT, ARTIFACT_ROOT) ?? ARTIFACT_ROOT;

/** Directories that remain writable while the code freeze is in effect. */
const UNFROZEN_PREFIXES = ["docs/"];

/** Root-level planning artifacts that remain writable during the freeze. */
const UNFROZEN_FILES = ["implementation_plan.md", "task.md", "walkthrough.md"];

/** Safe extensions permitted in scratch subdirectories within Antigravity brain. */
const SAFE_SCRATCH_EXTENSIONS = [".md", ".json", ".ts", ".js", ".txt", ".csv", ".sql"];

/** Dangerous executable extensions explicitly rejected. */
const DANGEROUS_EXTENSIONS = [".exe", ".dll", ".bat", ".cmd", ".ps1", ".sh", ".vbs"];

/** Config files that decide which tests run and which test modifiers are allowed. */
export const TEST_INFRA_FILES = [
  "vitest.config.ts",
  "eslint.config.mjs",
  "package.json",
  ".husky/pre-commit",
  ".github/workflows/ci.yml",
  "tests/setup.ts",
  "playwright.config.ts",
  "tsconfig.json",
];

/** Harness, build, and hook configuration files that must always require confirmation (P0-3). */
export const PROTECTED_INFRA_FILES = [
  "scripts/code-freeze-guard.js",
  ".husky/install.mjs",
  "next.config.ts",
  "package-lock.json",
  ".npmrc",
  "AGENTS.md",
];

/** Directory prefixes that belong to protected harness/hook infrastructure (P0-3). */
export const PROTECTED_INFRA_PREFIXES = [".husky/"];

/**
 * Checks if targetFile is a valid Antigravity artifact path outside the repo
 * with full symlink canonicalization and secret rejection.
 *
 * @param {string | undefined} targetFile
 * @returns {boolean}
 */
export function isAntigravityArtifact(targetFile) {
  if (typeof targetFile !== "string") return false;
  if (!path.isAbsolute(targetFile)) return false;

  const repoInspected = inspectTargetPath(targetFile);
  if (repoInspected && (repoInspected.withinRepo || repoInspected.isSymlinkEscape)) {
    return false;
  }

  const canonical = resolveCanonicalPath(targetFile, ARTIFACT_ROOT_REAL);
  if (!canonical) return false;
  if (isSecretPath(canonical) || isSecretPath(targetFile)) return false;

  const normCanon = normalizeForCompare(canonical).replace(/\/+$/, "");
  const normRoot = normalizeForCompare(ARTIFACT_ROOT_REAL).replace(/\/+$/, "");
  if (!normCanon.startsWith(`${normRoot}/`)) {
    return false;
  }

  const canonPosix = toPosix(canonical);
  const rootPosix = toPosix(ARTIFACT_ROOT_REAL).replace(/\/+$/, "");
  const rel = canonPosix.slice(rootPosix.length + 1);
  if (!rel || rel.startsWith("../") || path.isAbsolute(rel)) {
    return false;
  }

  const ext = path.extname(canonical).toLowerCase();
  if (DANGEROUS_EXTENSIONS.includes(ext)) {
    return false;
  }

  if (ext === ".md" || ext === ".json") {
    return true;
  }

  const parts = rel.split("/");
  if (parts.includes("scratch") && SAFE_SCRATCH_EXTENSIONS.includes(ext)) {
    return true;
  }

  return false;
}

/**
 * Checks whether an active approved implementation plan exists in `docs/plans/*.md`
 * (Single Source of Truth — preserves `export function isPlanApproved()` signature).
 *
 * @returns {boolean}
 */
export function isPlanApproved() {
  return getApprovedPlanScope().approved;
}

/**
 * Determines whether a repo-relative path points to a test file.
 *
 * @param {string | null | undefined} relative
 * @returns {boolean}
 */
export function isTestFile(relative) {
  if (!relative) return false;
  const norm = normalizeForCompare(relative);
  return (
    /\.test\.(ts|tsx)$/i.test(norm) ||
    /\.spec\.(ts|tsx)$/i.test(norm) ||
    /(?:^|\/)__tests__\//i.test(norm) ||
    /(?:^|\/)tests\//i.test(norm)
  );
}

/**
 * Checks if a path points to a sensitive server file (*.server.ts).
 *
 * @param {string | null | undefined} relative
 * @returns {boolean}
 */
export function isSensitiveServerFile(relative) {
  if (!relative) return false;
  const norm = normalizeForCompare(relative);
  return (
    /\.server\.(ts|tsx|js|jsx)$/i.test(norm) ||
    /(?:^|\/)src\/lib\/core\/supabase\.server\.ts$/i.test(norm)
  );
}

/**
 * Checks if a path points to a database migration file.
 *
 * @param {string | null | undefined} relative
 * @returns {boolean}
 */
export function isMigrationFile(relative) {
  if (!relative) return false;
  const norm = normalizeForCompare(relative);
  return (
    /(?:^|\/)supabase\/migrations\//i.test(norm) ||
    /(?:^|\/)database-migrations\//i.test(norm) ||
    /\.sql$/i.test(norm)
  );
}

/**
 * Checks if a path points to agent governance files (.agents/).
 *
 * @param {string | null | undefined} relative
 * @returns {boolean}
 */
export function isGovernanceFile(relative) {
  if (!relative) return false;
  return normalizeForCompare(relative).startsWith(".agents/");
}

/**
 * Checks if a path points to protected harness/infrastructure files (P0-3).
 *
 * @param {string | null | undefined} relative
 * @returns {boolean}
 */
export function isProtectedInfraFile(relative) {
  if (!relative) return false;
  const norm = normalizeForCompare(relative);
  if (!norm) return false;
  if (/(?:^|\/)agents\.md$/i.test(norm)) {
    return true;
  }
  if (PROTECTED_INFRA_FILES.some((f) => normalizeForCompare(f) === norm)) {
    return true;
  }
  return PROTECTED_INFRA_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/**
 * Classifies a repo-relative path into its guarded file category, or `null` if non-guarded.
 * Checked in exact gate priority order (excluding secret paths, which are always blocked at Gate 2).
 *
 * @param {string | null | undefined} relative
 * @returns {"test_infra" | "protected_infra" | "test_file" | "sensitive_server" | "auth_proxy" | "migration" | "governance" | null}
 */
export function getGuardedFileCategory(relative) {
  if (!relative) return null;
  const norm = normalizeForCompare(relative);
  if (!norm) return null;
  if (TEST_INFRA_FILES.some((f) => normalizeForCompare(f) === norm)) return "test_infra";
  if (isProtectedInfraFile(relative)) return "protected_infra";
  if (isTestFile(relative)) return "test_file";
  if (isSensitiveServerFile(relative)) return "sensitive_server";
  if (isSensitiveAuthOrProxyFile(relative)) return "auth_proxy";
  if (isMigrationFile(relative)) return "migration";
  if (isGovernanceFile(relative)) return "governance";
  return null;
}

/**
 * Extracts all declared `[NEW]`/`[MODIFY]`/`[DELETE]` files from plan markdown that fall into a guarded category.
 *
 * @param {string | undefined} planContent
 * @returns {Array<{ file: string, category: string }>}
 */
export function extractGuardedDeclaredFiles(planContent) {
  if (typeof planContent !== "string" || !planContent.trim()) return [];
  /** @type {Array<{ file: string, category: string }>} */
  const guarded = [];
  for (const file of extractDeclaredFiles(planContent)) {
    const category = getGuardedFileCategory(file);
    if (category !== null) {
      guarded.push({ file, category });
    }
  }
  return guarded;
}

/**
 * Formats guarded declared files for display in the single Plan Approval Gate prompt.
 *
 * @param {Array<{ file: string, category: string }>} guarded
 * @returns {string}
 */
function formatGuardedSummary(guarded) {
  return guarded.map((g) => `- [${g.category}] ${g.file}`).join("\n");
}

/**
 * Checks brand-new test file content for disabled/focused test modifiers only.
 * Does NOT flag `expect()` count or `try/catch`.
 *
 * @param {string | undefined} newContent
 * @returns {string[]}
 */
export function assessNewTestContent(newContent) {
  if (typeof newContent !== "string") return [];
  /** @type {string[]} */
  const disabledAdditions = [];
  if (/\.(skip)\b/.test(newContent)) disabledAdditions.push(".skip");
  if (/\.(only)\b/.test(newContent)) disabledAdditions.push(".only");
  if (/\.(todo)\b/.test(newContent)) disabledAdditions.push(".todo");
  if (/\b(xit|xtest|xdescribe)\s*\(/.test(newContent)) disabledAdditions.push("xit");
  if (/\b(fit|fdescribe)\s*\(/.test(newContent)) disabledAdditions.push("fit");
  if (/\.(skipIf|runIf)\b/.test(newContent)) disabledAdditions.push(".skipIf/.runIf");
  if (/\.fails\b/.test(newContent)) disabledAdditions.push(".fails");
  return disabledAdditions.length > 0 ? [`adds ${disabledAdditions.join("/")}`] : [];
}

/**
 * Heuristically assesses whether test modifications weaken test assertions.
 *
 * @param {string | undefined} oldContent
 * @param {string | undefined} newContent
 * @returns {string[]} List of weakening signals detected
 */
export function assessTestIntegrity(oldContent, newContent) {
  if (oldContent === undefined || newContent === undefined) {
    return ["unavailable (payload carried partial or missing content)"];
  }

  const oldText = oldContent;
  const newText = newContent;
  const signals = [];

  /** @type {(str: string, regex: RegExp) => number} */
  const countMatches = (str, regex) => (str.match(regex) ?? []).length;

  const oldExpects = countMatches(oldText, /\bexpect\s*\(/g);
  const newExpects = countMatches(newText, /\bexpect\s*\(/g);
  const expectDelta = newExpects - oldExpects;
  if (expectDelta < 0) {
    const diff = Math.abs(expectDelta);
    signals.push(`${diff} fewer expect() call${diff === 1 ? "" : "s"}`);
  }

  const disabledAdditions = [];
  if (countMatches(newText, /\.(skip)\b/g) > countMatches(oldText, /\.(skip)\b/g)) {
    disabledAdditions.push(".skip");
  }
  if (countMatches(newText, /\.(only)\b/g) > countMatches(oldText, /\.(only)\b/g)) {
    disabledAdditions.push(".only");
  }
  if (countMatches(newText, /\.(todo)\b/g) > countMatches(oldText, /\.(todo)\b/g)) {
    disabledAdditions.push(".todo");
  }
  if (
    countMatches(newText, /\b(xit|xtest|xdescribe)\s*\(/g) >
    countMatches(oldText, /\b(xit|xtest|xdescribe)\s*\(/g)
  ) {
    disabledAdditions.push("xit");
  }
  if (
    countMatches(newText, /\b(fit|fdescribe)\s*\(/g) >
    countMatches(oldText, /\b(fit|fdescribe)\s*\(/g)
  ) {
    disabledAdditions.push("fit");
  }
  if (countMatches(newText, /\.(skipIf|runIf)\b/g) > countMatches(oldText, /\.(skipIf|runIf)\b/g)) {
    disabledAdditions.push(".skipIf/.runIf");
  }
  if (countMatches(newText, /\.fails\b/g) > countMatches(oldText, /\.fails\b/g)) {
    disabledAdditions.push(".fails");
  }
  if (disabledAdditions.length > 0) {
    signals.push(`adds ${disabledAdditions.join("/")}`);
  }

  const oldStrict = countMatches(oldText, /\.(?:toBe|toEqual|toStrictEqual)\s*\(/g);
  const newStrict = countMatches(newText, /\.(?:toBe|toEqual|toStrictEqual)\s*\(/g);
  const oldLoose = countMatches(
    oldText,
    /\.(?:toBeDefined|toBeTruthy|toBeFalsy)\s*\(|\bexpect\.anything\(\)/g
  );
  const newLoose = countMatches(
    newText,
    /\.(?:toBeDefined|toBeTruthy|toBeFalsy)\s*\(|\bexpect\.anything\(\)/g
  );
  if (newStrict < oldStrict && newLoose > oldLoose) {
    signals.push("relaxes matcher strength");
  }

  const oldTry = countMatches(oldText, /\btry\s*\{/g);
  const newTry = countMatches(newText, /\btry\s*\{/g);
  if (newTry > oldTry) {
    signals.push("adds try/catch block");
  }

  return signals;
}

/** Maximum lines on either side of a Fast-Track edit. */
export const FAST_TRACK_MAX_LINES = 60;

/** Reason returned when a Fast-Track micro-edit is allowed without an approved plan. */
const FAST_TRACK_REASON =
  "Fast-Track Mode: micro-edit (<= 60 lines) on UI/translation/styling surface.";

/** Pure UI / translation / styling surfaces eligible for Fast-Track Mode. */
const FAST_TRACK_PATHS = [
  /^src\/lib\/utils\/translations\/(?:vi|en)\.ts$/,
  /^src\/app\/styles\/.+\.css$/,
  /^src\/(?:app\/(?!api\/)|components\/).+\.tsx$/,
];

/** Defence in depth: test/spec/server components are blocked by earlier gates too. */
const FAST_TRACK_EXCLUDED_PATHS = /\.(?:test|spec|server)\.tsx$/i;

/** Content that must never ride the Fast-Track lane on any surface. */
const FAST_TRACK_FORBIDDEN_CONTENT = /["']use server["']|\bprocess\.env\b|\.server["']/;

/** Side-effect APIs (network, storage, dynamic eval, raw HTML) forbidden in Fast-Track .tsx edits (P2). */
export const FAST_TRACK_FORBIDDEN_CONTENT_TSX =
  /\bfetch\b|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bnavigator\.sendBeacon\b|\beval\b|\bFunction\s*\(|\bnew\s+Function\b|\b(?:localStorage|sessionStorage|indexedDB)\b|\bdocument\.cookie\b|\bcookieStore\b|\bwindow\.location\b|\blocation\.(?:href|assign|replace)\b|\bimport\s*\(|dangerouslySetInnerHTML|\b(?:window|globalThis|self)\s*\[/;

/** External CSS imports or remote url() calls forbidden in Fast-Track .css edits. */
export const FAST_TRACK_FORBIDDEN_CONTENT_CSS = /@import\b|url\s*\(\s*["']?\s*(?:https?:|\/\/)/i;

/**
 * Counts lines the way editors do for a replacement chunk.
 * @param {string} value
 * @returns {number}
 */
export function countLines(value) {
  return value.split(/\r?\n/).length;
}

/**
 * Fast-Track Mode: a small replace_file_content edit on a pure UI surface may
 * proceed without [PLAN_APPROVED]. Must run AFTER every Scoped Protection gate.
 * @param {string} relative repo-relative POSIX path
 * @param {GuardInput} input
 * @returns {boolean}
 */
export function isFastTrackEligible(relative, input) {
  if (input.toolName !== "replace_file_content" && input.toolName !== "edit_file") return false;
  if (FAST_TRACK_EXCLUDED_PATHS.test(relative)) return false;
  if (!FAST_TRACK_PATHS.some((pattern) => pattern.test(relative))) return false;
  const { oldContent, newContent, hasEmptyEdit } = input;
  if (typeof oldContent !== "string" || typeof newContent !== "string") return false;
  if (hasEmptyEdit) return false;
  if (oldContent === "" || newContent === "") return false;
  if (countLines(oldContent) > FAST_TRACK_MAX_LINES) return false;
  if (countLines(newContent) > FAST_TRACK_MAX_LINES) return false;
  if (FAST_TRACK_FORBIDDEN_CONTENT.test(newContent)) return false;
  const lowerRel = relative.toLowerCase();
  if (lowerRel.endsWith(".tsx") && FAST_TRACK_FORBIDDEN_CONTENT_TSX.test(newContent)) {
    return false;
  }
  if (lowerRel.endsWith(".css") && FAST_TRACK_FORBIDDEN_CONTENT_CSS.test(newContent)) {
    return false;
  }
  return true;
}

/**
 * Resolves the effective plan approval and declared-file scope from DecideOptions or disk.
 *
 * @param {DecideOptions} options
 * @returns {{ approved: boolean, files: readonly string[] }}
 */
function resolvePlanScope(options) {
  if (options.planApproved === false) {
    return { approved: false, files: [] };
  }
  if (options.approvedFiles !== undefined) {
    return {
      approved: true,
      files: options.approvedFiles,
    };
  }
  if (options.planApproved === true) {
    return { approved: true, files: [] };
  }
  return getApprovedPlanScope();
}

/**
 * Reads an existing plan file safely via its canonical path when `existingPlanContent`
 * override was not supplied in `options`.
 *
 * @param {string} canonicalPath
 * @param {string | undefined} overrideContent
 * @returns {string | undefined}
 */
function readExistingPlanContent(canonicalPath, overrideContent) {
  if (overrideContent !== undefined) {
    return overrideContent;
  }
  try {
    if (fs.existsSync(canonicalPath) && fs.statSync(canonicalPath).isFile()) {
      return fs.readFileSync(canonicalPath, "utf8");
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Decides whether a tool call may proceed without user confirmation.
 * Implements Option 2 (Scoped Protection), Symlink/Secret Hardening, MCP Guard & Plan Scope Guard.
 *
 * @param {GuardInput} input
 * @param {DecideOptions} [options]
 * @returns {GuardDecision}
 */
export function decide(input, options = {}) {
  const ask = (/** @type {string} */ reason) => ({
    decision: /** @type {const} */ ("ask"),
    reason,
  });
  const forceAsk = (/** @type {string} */ reason) => ({
    decision: /** @type {const} */ ("force_ask"),
    reason,
  });
  const deny = (/** @type {string} */ reason) => ({
    decision: /** @type {const} */ ("deny"),
    reason,
  });

  // Gate 0: MCP tools
  if (input.toolName === "call_mcp_tool") {
    return evaluateMcpTool(input);
  }

  // Gate 1: Read tools (block secret reads with force_ask)
  const isReadTool =
    input.toolName === "Read" ||
    input.toolName === "read_file" ||
    input.toolName === "view_file" ||
    input.toolName === "Grep";

  if (isReadTool && (input.targetFile || input.searchGlob)) {
    if (isSecretPath(input.targetFile) || isSecretPath(input.searchGlob)) {
      const targetDesc = input.searchGlob ?? input.targetFile ?? ".env";
      if (isEnvSecretPath(input.targetFile) || isEnvSecretPath(input.searchGlob)) {
        return forceAsk(
          `\u26a0\ufe0f Code Freeze Guard: reading .env* secret files is prohibited (${targetDesc}).`
        );
      }
      return forceAsk(
        `\u26a0\ufe0f Code Freeze Guard: reading secret files is prohibited (${targetDesc}).`
      );
    }
    return { decision: "allow" };
  }

  if (input.targetFile) {
    // Gate 2: Boundary, symlink/dangling-symlink escape, .git/.gemini & secret writes
    const inspected = inspectTargetPath(input.targetFile);
    if (!inspected) {
      return deny(`Security Guard: invalid target path: ${input.targetFile}`);
    }
    if (inspected.isSymlinkEscape) {
      return deny(
        `Security Guard: symlink/junction escape outside repository is denied: ${input.targetFile}`
      );
    }
    if (!inspected.withinRepo || inspected.repoRelative === null) {
      if (isAntigravityArtifact(input.targetFile)) {
        return { decision: "allow" };
      }
      return deny(
        `Security Guard: write targets a path outside the repository: ${input.targetFile}`
      );
    }

    const relative = inspected.repoRelative;
    const norm = normalizeForCompare(relative);

    /** @type {{ approved: boolean, files: readonly string[] } | null} */
    let cachedScope = null;
    const getScope = () => {
      if (!cachedScope) cachedScope = resolvePlanScope(options);
      return cachedScope;
    };
    const isDeclaredInApprovedPlan = () => {
      const scope = getScope();
      return scope.approved && scope.files.some((f) => normalizeForCompare(f) === norm);
    };

    if (
      norm.includes(".gemini/") ||
      norm === ".git" ||
      norm.startsWith(".git/") ||
      norm.includes("/.git/")
    ) {
      return deny(`Security Guard: write targets a prohibited path: ${relative}`);
    }

    if (
      isSecretPath(relative) ||
      isSecretPath(inspected.canonical) ||
      isSecretPath(input.targetFile)
    ) {
      return forceAsk(`Security Guard: write targets a prohibited secret path: ${relative}`);
    }

    // Gate 3: Test Infrastructure Guard (checked BEFORE isProtectedInfraFile and Unfrozen docs/ gate)
    if (TEST_INFRA_FILES.some((f) => normalizeForCompare(f) === norm)) {
      if (isDeclaredInApprovedPlan()) {
        return {
          decision: "allow",
          reason: `Approved plan scope includes guarded file (test_infra): ${relative}`,
        };
      }
      return forceAsk(
        [
          "\u26a0\ufe0f Test Infrastructure Guard: this edit changes test configuration.",
          `Path: ${relative}`,
          "Before approving, ask the agent whether it narrows which tests run, relaxes the lint gate or weakens a CI/pre-commit step, and why.",
        ].join("\n")
      );
    }

    // Gate 4: Protected Harness & Infrastructure Guard (P0-3; before Unfrozen docs/ so docs/**/AGENTS.md cannot bypass)
    if (isProtectedInfraFile(relative)) {
      if (isDeclaredInApprovedPlan()) {
        return {
          decision: "allow",
          reason: `Approved plan scope includes guarded file (protected_infra): ${relative}`,
        };
      }
      return forceAsk(
        [
          "\u26a0\ufe0f Infrastructure Guard: write targets protected harness/infra file.",
          `Path: ${relative}`,
          "Approve only if you explicitly intended to modify agent harness or build infrastructure.",
        ].join("\n")
      );
    }

    // Gate 5: Unfrozen paths (docs/ and root planning artifacts)
    const unfrozen =
      UNFROZEN_PREFIXES.some((prefix) => norm.startsWith(prefix)) ||
      UNFROZEN_FILES.some((f) => normalizeForCompare(f) === norm);
    if (unfrozen) {
      if (!norm.endsWith(".md")) {
        return ask(
          `\u26a0\ufe0f Code Freeze Guard: only .md files are allowed inside unfrozen documentation paths (${relative}).`
        );
      }

      const isPlanDoc =
        (norm === "docs/plans" || norm.startsWith("docs/plans/")) &&
        norm !== "docs/plans/readme.md" &&
        norm !== "docs/plans/index.md";

      if (isPlanDoc) {
        const isFullWriteTool =
          input.toolName === "write_to_file" ||
          input.toolName === "write_file" ||
          input.toolName === "Write";
        const isEditTool =
          input.toolName === "edit_file" ||
          input.toolName === "replace_file_content" ||
          input.toolName === "multi_replace_file_content" ||
          input.toolName === "Edit" ||
          input.toolName === "MultiEdit";

        if (isFullWriteTool) {
          if (isSelfForgedPlanWrite(input.newContent)) {
            const guarded = extractGuardedDeclaredFiles(input.newContent);
            const baseMsg = `\u26a0\ufe0f Plan Self-Forgery Guard (Single-Step Pre-Approved Plan Guard): Không được phép dùng ${input.toolName} để tạo mới hoặc ghi đè file kế hoạch (${relative}) đã gắn sẵn 'Status: Approved' hoặc thẻ '[PLAN_APPROVED]' ở dòng cuối. Kế hoạch mới phải có 'Status: Ready for Review' và chỉ được phê duyệt qua replace_file_content/edit_file bởi Lead Reviewer.`;
            if (guarded.length > 0) {
              return forceAsk(
                `${baseMsg}\nDeclared guarded files (${guarded.length}):\n${formatGuardedSummary(guarded)}`
              );
            }
            return forceAsk(baseMsg);
          }
          const existing = readExistingPlanContent(
            inspected.canonical,
            options.existingPlanContent
          );
          if (existing !== undefined && hasApprovedPlanHeader(existing)) {
            return forceAsk(
              `\u26a0\ufe0f Plan Scope Mutation Guard: overwriting an Approved plan (${relative}) via ${input.toolName} requires explicit approval.`
            );
          }
          return { decision: "allow" };
        }

        if (
          isEditTool ||
          input.edits ||
          input.oldContent !== undefined ||
          input.newContent !== undefined ||
          input.hasMalformedEdits
        ) {
          const existingContent = readExistingPlanContent(
            inspected.canonical,
            options.existingPlanContent
          );
          const mutation = evaluatePlanMutation({
            toolName: input.toolName,
            existingContent,
            edits: input.edits,
            oldContent: input.oldContent,
            newContent: input.newContent,
            hasMalformedEdits: input.hasMalformedEdits,
          });
          if (mutation.blocked) {
            if (mutation.kind === "self_forgery") {
              const guarded = extractGuardedDeclaredFiles(mutation.simulatedContent);
              if (guarded.length > 0) {
                return forceAsk(
                  [
                    `\u26a0\ufe0f Plan Approval Gate (Guarded Files) / ${mutation.reason} (${relative}).`,
                    `Approving this plan authorizes ${guarded.length} guarded file(s) in scope (no further prompts per edit):`,
                    formatGuardedSummary(guarded),
                  ].join("\n")
                );
              }
            }
            return forceAsk(`\u26a0\ufe0f ${mutation.reason} (${relative}).`);
          }
          return { decision: "allow" };
        }
      }

      return { decision: "allow" };
    }

    // Gate 6: Test Integrity Guard for test files
    if (isTestFile(relative)) {
      const isFullWriteTool =
        input.toolName === "write_to_file" ||
        input.toolName === "write_file" ||
        input.toolName === "Write";
      const isNewTestFileWrite =
        isFullWriteTool &&
        input.oldContent === undefined &&
        typeof input.newContent === "string" &&
        !fs.existsSync(inspected.canonical);

      let signals = [];
      if (isNewTestFileWrite) {
        signals = assessNewTestContent(input.newContent);
        if (signals.length === 0 && isDeclaredInApprovedPlan()) {
          return {
            decision: "allow",
            reason: `Approved plan scope includes new test file: ${relative}`,
          };
        }
      } else {
        try {
          signals = assessTestIntegrity(input.oldContent, input.newContent);
        } catch {
          signals = ["unavailable (payload carried no content)"];
        }
        if (signals.length === 0 && isDeclaredInApprovedPlan()) {
          return {
            decision: "allow",
            reason: `Approved plan scope includes clean test edit: ${relative}`,
          };
        }
      }

      const signalText = signals.length > 0 ? signals.join("; ") : "none detected";
      const header = "\u26a0\ufe0f Test Integrity Guard: this edit modifies a TEST file.";
      const body = [
        header,
        `Path: ${relative}`,
        `Signals: ${signalText}`,
        "Before approving, ask the agent: is this failure type A (code bug), B (test harness) or C (approved spec change)?",
      ].join("\n");
      return signals.length > 0 ? forceAsk(body) : ask(body);
    }

    // Gate 7: Sensitive server files (*.server.*) & Auth/Proxy/Middleware
    if (isSensitiveServerFile(relative)) {
      if (isDeclaredInApprovedPlan()) {
        return {
          decision: "allow",
          reason: `Approved plan scope includes guarded file (sensitive_server): ${relative}`,
        };
      }
      return forceAsk(
        [
          "\u26a0\ufe0f Scoped Protection Guard: write targets a sensitive server file (*.server.ts).",
          `Path: ${relative}`,
          "Approve only if you intended to modify server-only core secrets/auth handlers.",
        ].join("\n")
      );
    }

    if (isSensitiveAuthOrProxyFile(relative)) {
      if (isDeclaredInApprovedPlan()) {
        return {
          decision: "allow",
          reason: `Approved plan scope includes guarded file (auth_proxy): ${relative}`,
        };
      }
      return forceAsk(
        [
          "\u26a0\ufe0f Scoped Protection Guard: write targets a sensitive auth, proxy, or middleware file.",
          `Path: ${relative}`,
          "Approve only if you intended to modify authentication or routing boundaries.",
        ].join("\n")
      );
    }

    // Gate 8: Database migration files
    if (isMigrationFile(relative)) {
      if (isDeclaredInApprovedPlan()) {
        return {
          decision: "allow",
          reason: `Approved plan scope includes guarded file (migration): ${relative}`,
        };
      }
      return forceAsk(
        [
          "\u26a0\ufe0f Scoped Protection Guard: write targets a database migration file.",
          `Path: ${relative}`,
          "Approve only if you intended to modify the database schema or migration scripts.",
        ].join("\n")
      );
    }

    // Gate 9: Governance files (.agents/)
    if (isGovernanceFile(relative)) {
      if (isDeclaredInApprovedPlan()) {
        return {
          decision: "allow",
          reason: `Approved plan scope includes guarded file (governance): ${relative}`,
        };
      }
      return forceAsk(
        [
          "\u26a0\ufe0f Code Freeze Guard: write targets a governance file in .agents/.",
          `Path: ${relative}`,
          "Approve only if you intended to modify agent rules or scripts.",
        ].join("\n")
      );
    }

    // Gate 10: Fast-Track Mode: micro UI / translation / styling edits
    if (isFastTrackEligible(relative, input)) {
      return { decision: "allow", reason: FAST_TRACK_REASON };
    }

    // Gate 11: Plan Scope Guard (P1-7): only allow files declared in active approved plan(s)
    const scope = getScope();
    if (!scope.approved) {
      return ask(
        [
          "\u26a0\ufe0f Code Freeze Guard: write targets a frozen path.",
          `Path: ${relative}`,
          "Approve only if [PLAN_APPROVED] has been granted by Lead Reviewer (@reviewer).",
        ].join("\n")
      );
    }

    const isDeclared = scope.files.some((f) => normalizeForCompare(f) === norm);
    if (isDeclared) {
      return { decision: "allow" };
    }

    return ask(
      [
        `\u26a0\ufe0f Plan Scope Guard: ${relative} is not declared with [NEW]/[MODIFY]/[DELETE] in the active approved plan(s).`,
        `Path: ${relative}`,
        "Approve only if this file belongs to the current task scope.",
      ].join("\n")
    );
  }

  // Gate 12: Shell commands
  if (input.command) {
    const verdict = evaluateCommand(input.command);
    if (verdict.ok) {
      return { decision: "allow" };
    }
    if (verdict.secret) {
      return forceAsk(verdict.reason);
    }
    return ask(verdict.reason);
  }

  return ask(
    "\u26a0\ufe0f Code Freeze Guard: tool call carries no recognisable target \u2014 failing closed."
  );
}

/**
 * Antigravity serialises some tool arguments as JSON string literals.
 * Decodes one such layer so the allowlist matches the real command.
 *
 * @param {unknown} value
 * @returns {unknown}
 */
export function unwrapJsonString(value) {
  if (
    typeof value !== "string" ||
    value.length < 2 ||
    !value.startsWith('"') ||
    !value.endsWith('"')
  ) {
    return value;
  }
  try {
    const decoded = JSON.parse(value);
    return typeof decoded === "string" ? decoded : value;
  } catch {
    return value;
  }
}

/**
 * Strictly extracts old/new text across multi-edit arrays (all-or-nothing).
 * Returns structured `edits` alongside concatenated `oldContent`/`newContent`.
 *
 * @param {unknown[]} items
 * @param {(item: Record<string, unknown>) => unknown} getOld
 * @param {(item: Record<string, unknown>) => unknown} getNew
 * @returns {{
 *   oldContent: string | undefined,
 *   newContent: string | undefined,
 *   hasEmptyEdit: boolean,
 *   edits: Array<{ oldText: string, newText: string }> | undefined,
 *   hasMalformedEdits: boolean,
 * }}
 */
function extractMultiEditParts(items, getOld, getNew) {
  const oldParts = [];
  const newParts = [];
  /** @type {Array<{ oldText: string, newText: string }>} */
  const edits = [];
  let hasEmptyEdit = false;

  for (const item of items) {
    if (!item || typeof item !== "object") {
      return {
        oldContent: undefined,
        newContent: undefined,
        hasEmptyEdit: false,
        edits: undefined,
        hasMalformedEdits: true,
      };
    }
    const rec = /** @type {Record<string, unknown>} */ (item);
    const oldVal = getOld(rec);
    const newVal = getNew(rec);
    if (typeof oldVal !== "string" || typeof newVal !== "string") {
      return {
        oldContent: undefined,
        newContent: undefined,
        hasEmptyEdit: false,
        edits: undefined,
        hasMalformedEdits: true,
      };
    }
    if (oldVal === "" || newVal === "") {
      hasEmptyEdit = true;
    }
    oldParts.push(oldVal);
    newParts.push(newVal);
    edits.push({ oldText: oldVal, newText: newVal });
  }

  return {
    oldContent: oldParts.join("\n"),
    newContent: newParts.join("\n"),
    hasEmptyEdit,
    edits,
    hasMalformedEdits: false,
  };
}

/**
 * Extracts MCP server, tool name, and arguments from `call_mcp_tool` payloads.
 *
 * @param {Record<string, any>} args
 * @returns {{ mcpServer?: string, mcpTool?: string, mcpArgs?: Record<string, unknown>, mcpArgsMalformed?: boolean }}
 */
function extractMcpInput(args) {
  const rawServer = unwrapJsonString(args.ServerName ?? args.serverName ?? args.server_name);
  const mcpServer = typeof rawServer === "string" ? rawServer : undefined;

  const rawTool = unwrapJsonString(args.ToolName ?? args.toolName ?? args.tool_name);
  const mcpTool = typeof rawTool === "string" ? rawTool : undefined;

  const rawMcpArgs = args.Arguments ?? args.arguments ?? args.args;
  /** @type {Record<string, unknown> | undefined} */
  let mcpArgs;
  let mcpArgsMalformed = false;

  if (rawMcpArgs !== undefined) {
    if (typeof rawMcpArgs === "string") {
      try {
        const parsed = JSON.parse(rawMcpArgs);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          mcpArgs = /** @type {Record<string, unknown>} */ (parsed);
        } else {
          mcpArgsMalformed = true;
        }
      } catch {
        mcpArgsMalformed = true;
      }
    } else if (rawMcpArgs && typeof rawMcpArgs === "object" && !Array.isArray(rawMcpArgs)) {
      mcpArgs = /** @type {Record<string, unknown>} */ (rawMcpArgs);
    } else {
      mcpArgsMalformed = true;
    }
  }

  return {
    ...(mcpServer !== undefined ? { mcpServer } : {}),
    ...(mcpTool !== undefined ? { mcpTool } : {}),
    ...(mcpArgs !== undefined ? { mcpArgs } : {}),
    ...(mcpArgsMalformed ? { mcpArgsMalformed: true } : {}),
  };
}

/**
 * Extracts the guard input from a PreToolUse payload, tolerating field-name drift
 * across platform versions.
 *
 * @param {unknown} payload
 * @returns {GuardInput}
 */
export function extractInput(payload) {
  const root = /** @type {Record<string, any>} */ (payload ?? {});
  const args = root.toolCall?.args ?? root.tool_input ?? {};
  const toolName =
    typeof root.toolCall?.name === "string"
      ? root.toolCall.name
      : typeof root.tool_name === "string"
        ? root.tool_name
        : undefined;

  if (toolName === "call_mcp_tool") {
    return {
      toolName,
      ...extractMcpInput(args),
    };
  }

  const rawTarget = unwrapJsonString(
    args.TargetFile ??
      args.AbsolutePath ??
      args.Path ??
      args.file_path ??
      args.notebook_path ??
      args.path
  );
  let targetFile = typeof rawTarget === "string" ? rawTarget : undefined;

  const rawGlob = unwrapJsonString(args.glob ?? args.Glob ?? args.Include);
  const searchGlob = typeof rawGlob === "string" ? rawGlob : undefined;

  if (toolName === "Grep" && targetFile === undefined && searchGlob !== undefined) {
    targetFile = ".";
  }

  const rawCommand = unwrapJsonString(args.CommandLine ?? args.Command ?? args.command);
  const command = typeof rawCommand === "string" ? rawCommand : undefined;

  let newContent;
  let oldContent;
  let hasEmptyEdit = false;
  /** @type {Array<{ oldText: string, newText: string }> | undefined} */
  let edits;
  let hasMalformedEdits = false;

  if (Array.isArray(args.ReplacementChunks) && args.ReplacementChunks.length > 0) {
    const extracted = extractMultiEditParts(
      args.ReplacementChunks,
      (c) => c.TargetContent,
      (c) => c.ReplacementContent
    );
    oldContent = extracted.oldContent;
    newContent = extracted.newContent;
    hasEmptyEdit = extracted.hasEmptyEdit;
    edits = extracted.edits;
    hasMalformedEdits = extracted.hasMalformedEdits;
  } else if (Array.isArray(args.Edits) && args.Edits.length > 0) {
    const extracted = extractMultiEditParts(
      args.Edits,
      (e) => e.Target ?? e.TargetContent ?? e.old_string,
      (e) => e.Replacement ?? e.ReplacementContent ?? e.new_string
    );
    oldContent = extracted.oldContent;
    newContent = extracted.newContent;
    hasEmptyEdit = extracted.hasEmptyEdit;
    edits = extracted.edits;
    hasMalformedEdits = extracted.hasMalformedEdits;
  } else if (Array.isArray(args.edits) && args.edits.length > 0) {
    const extracted = extractMultiEditParts(
      args.edits,
      (e) => e.old_string,
      (e) => e.new_string
    );
    oldContent = extracted.oldContent;
    newContent = extracted.newContent;
    hasEmptyEdit = extracted.hasEmptyEdit;
    edits = extracted.edits;
    hasMalformedEdits = extracted.hasMalformedEdits;
  } else {
    const rawNew =
      args.CodeContent ??
      args.Content ??
      args.ReplacementContent ??
      args.Replacement ??
      args.content ??
      args.new_string ??
      args.new_content ??
      args.replacement_content;
    newContent = typeof rawNew === "string" ? rawNew : undefined;

    const rawOld =
      args.TargetContent ??
      args.Target ??
      args.old_string ??
      args.old_content ??
      args.target_content;
    oldContent = typeof rawOld === "string" ? rawOld : undefined;

    if (typeof oldContent === "string" && typeof newContent === "string") {
      edits = [{ oldText: oldContent, newText: newContent }];
    }
  }

  if (
    (toolName === "write_to_file" || toolName === "write_file" || toolName === "Write") &&
    oldContent === undefined &&
    targetFile
  ) {
    try {
      const inspected = inspectTargetPath(targetFile);
      const safeToRead =
        inspected &&
        inspected.withinRepo &&
        !inspected.isSymlinkEscape &&
        inspected.repoRelative !== null &&
        !isSecretPath(inspected.repoRelative) &&
        !isSecretPath(inspected.canonical) &&
        (isTestFile(inspected.repoRelative) ||
          normalizeForCompare(inspected.repoRelative).startsWith("docs/plans/"));
      if (
        safeToRead &&
        fs.existsSync(inspected.canonical) &&
        fs.statSync(inspected.canonical).isFile()
      ) {
        oldContent = fs.readFileSync(inspected.canonical, "utf8");
      }
    } catch {
      oldContent = undefined;
    }
  }

  return {
    toolName,
    targetFile,
    ...(searchGlob !== undefined ? { searchGlob } : {}),
    command,
    newContent,
    oldContent,
    ...(hasEmptyEdit ? { hasEmptyEdit: true } : {}),
    ...(edits !== undefined ? { edits } : {}),
    ...(hasMalformedEdits ? { hasMalformedEdits: true } : {}),
  };
}

/**
 * Formats the guard decision for Google Antigravity hooks (`{ decision, reason }`)
 * or generic `PreToolUse` hook protocols (`{ hookSpecificOutput }` or `null` on allow).
 *
 * @param {GuardDecision} result
 * @param {unknown} rawPayload
 * @returns {Record<string, unknown> | null}
 */
export function formatHookOutput(result, rawPayload) {
  const root = /** @type {Record<string, any>} */ (rawPayload ?? {});
  if (root.hook_event_name === "PreToolUse") {
    if (result.decision === "allow") {
      return null;
    }
    const permissionDecision =
      result.decision === "deny" ? "deny" : root.permission_mode === "dontAsk" ? "deny" : "ask";
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision,
        ...(result.reason ? { permissionDecisionReason: result.reason } : {}),
      },
    };
  }
  return result;
}

/**
 * Safely formats a fail-closed fallback decision without throwing if `formatFn` fails or returns null.
 *
 * @param {typeof formatHookOutput} formatFn
 * @param {GuardDecision} fallbackDecision
 * @param {unknown} rawPayload
 * @returns {Record<string, unknown>}
 */
function safeFormatFallback(formatFn, fallbackDecision, rawPayload) {
  try {
    const formatted = formatFn(fallbackDecision, rawPayload);
    if (formatted !== null && typeof formatted === "object") {
      return formatted;
    }
  } catch {
    // Fall back to raw fail-closed decision
  }
  return fallbackDecision;
}

/**
 * Pure, testable hook execution entry helper (P2).
 * Always exits with code 0 and emits a fail-closed JSON decision on stdout
 * so Antigravity 2.0 does not fail-open on non-zero hook exit codes.
 *
 * @param {string} raw
 * @param {{ decide?: typeof decide, extractInput?: typeof extractInput, formatHookOutput?: typeof formatHookOutput }} [deps]
 * @returns {{ stdout: string, stderr: string, exitCode: 0 }}
 */
export function runHook(raw, deps = {}) {
  const decideFn = deps.decide ?? decide;
  const extractFn = deps.extractInput ?? extractInput;
  const formatFn = deps.formatHookOutput ?? formatHookOutput;

  /** @type {unknown} */
  let parsedPayload;
  try {
    parsedPayload = JSON.parse(raw);
  } catch {
    const fallbackResult = /** @type {GuardDecision} */ ({
      decision: "ask",
      reason: "\u26a0\ufe0f Code Freeze Guard: payload could not be parsed \u2014 failing closed.",
    });
    const out = safeFormatFallback(formatFn, fallbackResult, undefined);
    return {
      stdout: JSON.stringify(out),
      stderr: "",
      exitCode: 0,
    };
  }

  try {
    const result = decideFn(extractFn(parsedPayload));
    const output = formatFn(result, parsedPayload);
    return {
      stdout: output !== null ? JSON.stringify(output) : "",
      stderr: "",
      exitCode: 0,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const reason = `\u26a0\ufe0f Code Freeze Guard: internal error (${msg}) \u2014 failing closed.`;
    const out = safeFormatFallback(formatFn, { decision: "ask", reason }, parsedPayload);
    return {
      stdout: JSON.stringify(out),
      stderr: `${reason}\n`,
      exitCode: 0,
    };
  }
}

/** Installs process-level crash handlers so uncaught errors exit with code 0 and fail-closed stdout JSON. */
function installCrashHandlers() {
  const failClosed = (/** @type {unknown} */ err) => {
    const msg = err instanceof Error ? err.message : String(err);
    const reason = `\u26a0\ufe0f Code Freeze Guard: uncaught error (${msg}) \u2014 failing closed.`;
    try {
      fs.writeSync(1, JSON.stringify({ decision: "ask", reason }));
    } catch {
      // ignore stdout write errors during crash
    }
    try {
      fs.writeSync(2, `${reason}\n`);
    } catch {
      // ignore stderr write errors during crash
    }
    process.exit(0);
  };
  process.on("uncaughtException", failClosed);
  process.on("unhandledRejection", failClosed);
}

/** Reads the payload from stdin and writes the formatted decision to stdout. */
function main() {
  installCrashHandlers();
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    raw += chunk;
  });
  process.stdin.on("end", () => {
    const { stdout, stderr, exitCode } = runHook(raw);
    if (stderr) {
      process.stderr.write(stderr);
    }
    if (stdout) {
      process.stdout.write(stdout);
    }
    process.exitCode = exitCode;
  });
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith("code-freeze-guard.js")) {
  main();
}
