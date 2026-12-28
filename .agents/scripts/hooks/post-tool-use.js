// @ts-check
/* global process */
/**
 * Antigravity 2.0 `PostToolUse` hook.
 * Tracks `src/**` modifications in off-repo `.verify_state.json`, runs Fast Sensors
 * (DLP secrets + AST `DEAD_SHADCN`, `NO_CONSOLE_LOG`, `NO_EXPLICIT_ANY`), and clears
 * `dirty` only when `run_command` finishes a clean unmasked verification command.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findDeadShadcnClasses } from "../../../scripts/vikini-design-lint.mjs";
import { REPO_ROOT, inspectTargetPath, isSecretPath, normalizeForCompare } from "../guard-paths.js";
import { markConversationDirty, markConversationVerified } from "./verify-state.js";

/**
 * @typedef {{ rule: "DLP_SECRET" | "DEAD_SHADCN" | "NO_CONSOLE_LOG" | "NO_EXPLICIT_ANY", line: number, message: string }} SensorViolation
 * @typedef {{
 *   toolName?: string,
 *   targetFile?: string,
 *   command?: string,
 *   error?: string,
 *   conversationId?: string,
 *   artifactDirectoryPath?: string,
 * }} PostToolInput
 * @typedef {typeof import("typescript")} TypeScriptModule
 */

export const MAX_SCAN_FILE_BYTES = 512 * 1024;
export const MAX_OUTPUT_LINES = 20;

const EDIT_TOOLS = new Set([
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
  "write_file",
  "edit_file",
  "Write",
  "Edit",
  "MultiEdit",
]);

/** @type {Array<[string, RegExp]>} */
const DLP_PATTERNS = [
  ["Google API key", /AIzaSy[0-9A-Za-z_-]{20,}/],
  ["Anthropic API key", /sk-ant-[0-9A-Za-z_-]{16,}/],
  ["Groq API key", /gsk_[0-9A-Za-z]{20,}/],
  ["Supabase token", /sbp_[0-9a-fA-F]{20,}/],
  ["Private key block", /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/],
];

const VERIFY_TOKEN_SEQUENCES = [
  ["npm", "run", "verify"],
  ["npm", "run", "type-check"],
  ["npx", "tsc", "--noEmit"],
  ["npm.cmd", "run", "verify"],
  ["npm.cmd", "run", "type-check"],
  ["npx.cmd", "tsc", "--noEmit"],
];

/** @type {TypeScriptModule | null | undefined} */
let cachedTsModule;

/**
 * @returns {TypeScriptModule | null}
 */
function loadTypeScript() {
  if (cachedTsModule !== undefined) return cachedTsModule;
  try {
    const req = createRequire(import.meta.url);
    cachedTsModule = /** @type {TypeScriptModule} */ (req("typescript"));
    return cachedTsModule;
  } catch {
    cachedTsModule = null;
    return null;
  }
}

/**
 * @param {unknown} value
 * @returns {string | undefined}
 */
function unwrapJsonString(value) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    try {
      const inner = JSON.parse(trimmed);
      if (typeof inner === "string" && inner.trim()) {
        return inner;
      }
    } catch {
      return value;
    }
  }
  return value;
}

/**
 * Normalizes Antigravity `PostToolUse` payload fields across tool schemas.
 *
 * @param {unknown} payload
 * @returns {PostToolInput}
 */
export function extractPostToolInput(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {};
  }
  const root = /** @type {Record<string, unknown>} */ (payload);
  const toolCall =
    root.toolCall && typeof root.toolCall === "object" && !Array.isArray(root.toolCall)
      ? /** @type {Record<string, unknown>} */ (root.toolCall)
      : null;

  const toolName =
    typeof toolCall?.name === "string"
      ? toolCall.name
      : typeof root.tool_name === "string"
        ? root.tool_name
        : undefined;

  const rawArgs = toolCall?.args ?? root.tool_input ?? {};
  const args =
    rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
      ? /** @type {Record<string, unknown>} */ (rawArgs)
      : {};

  const targetFile = unwrapJsonString(
    args.TargetFile ??
      args.AbsolutePath ??
      args.Path ??
      args.file_path ??
      args.notebook_path ??
      args.path
  );
  const command = unwrapJsonString(args.CommandLine ?? args.Command ?? args.command);

  let error;
  if (typeof root.error === "string" && root.error.trim().length > 0) {
    error = root.error;
  } else if (root.error && typeof root.error === "object") {
    error = JSON.stringify(root.error);
  } else if (root.error) {
    error = String(root.error);
  }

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

  return { toolName, targetFile, command, error, conversationId, artifactDirectoryPath };
}

/**
 * Checks if `eslint-disable` directives suppress `no-console` at a 1-based line number.
 *
 * @param {string[]} lines
 * @param {number} lineNumber
 * @returns {boolean}
 */
export function isConsoleLogDisabledAtLine(lines, lineNumber) {
  let blockDisabled = false;
  const maxIdx = Math.min(lineNumber, lines.length);

  for (let i = 0; i < maxIdx; i += 1) {
    const line = lines[i];
    const blockMatches = line.matchAll(/\/\*\s*eslint-(disable|enable)(?:\s+([^*]*?))?\*\//g);
    for (const m of blockMatches) {
      const kind = m[1];
      const rulesRaw = (m[2] ?? "").split("--")[0].trim();
      const targetsAllOrConsole =
        rulesRaw.length === 0 ||
        rulesRaw
          .split(",")
          .map((r) => r.trim())
          .includes("no-console");
      if (targetsAllOrConsole) {
        blockDisabled = kind === "disable";
      }
    }
  }
  if (blockDisabled) return true;

  const prevLine = lineNumber >= 2 ? (lines[lineNumber - 2] ?? "") : "";
  const prevMatch = prevLine.match(/eslint-disable-next-line(?:\s+([^\r\n*]+?))?(?:\*\/|--|$)/);
  if (prevMatch) {
    const rules = (prevMatch[1] ?? "").trim();
    if (
      !rules ||
      rules
        .split(",")
        .map((r) => r.trim())
        .includes("no-console")
    ) {
      return true;
    }
  }

  const currLine = lines[lineNumber - 1] ?? "";
  const currMatch = currLine.match(/eslint-disable-line(?:\s+([^\r\n*]+?))?(?:\*\/|--|$)/);
  if (currMatch) {
    const rules = (currMatch[1] ?? "").trim();
    if (
      !rules ||
      rules
        .split(",")
        .map((r) => r.trim())
        .includes("no-console")
    ) {
      return true;
    }
  }

  return false;
}

/**
 * @param {string} repoRelative
 * @returns {boolean}
 */
function isTestSourceFile(repoRelative) {
  const norm = repoRelative.replace(/\\/g, "/");
  return (
    /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mts|cts)$/i.test(norm) || /(?:^|\/)__tests__\//i.test(norm)
  );
}

/**
 * @param {TypeScriptModule} ts
 * @param {import("typescript").Node} node
 * @returns {boolean}
 */
function isConsoleLogCallee(ts, node) {
  if (ts.isPropertyAccessExpression(node)) {
    return (
      ts.isIdentifier(node.expression) &&
      node.expression.text === "console" &&
      node.name.text === "log"
    );
  }
  if (ts.isElementAccessExpression(node)) {
    return (
      ts.isIdentifier(node.expression) &&
      node.expression.text === "console" &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      node.argumentExpression.text === "log"
    );
  }
  return false;
}

/**
 * Scans non-test `src/**` content using line DLP checks plus lazy-loaded TS AST checks.
 *
 * @param {string} repoRelative
 * @param {string} content
 * @returns {SensorViolation[]}
 */
export function scanSourceContent(repoRelative, content) {
  const norm = repoRelative.replace(/\\/g, "/");
  if (isTestSourceFile(norm) || typeof content !== "string" || !content) {
    return [];
  }

  /** @type {SensorViolation[]} */
  const violations = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const lineText = lines[i];
    for (const [label, regex] of DLP_PATTERNS) {
      if (regex.test(lineText)) {
        violations.push({
          rule: "DLP_SECRET",
          line: i + 1,
          message: `Potential ${label} detected (value redacted)`,
        });
      }
    }
  }

  if (!/\.(?:ts|tsx|mts|cts)$/i.test(norm)) {
    return violations;
  }

  const ts = loadTypeScript();
  if (!ts) return violations;

  const scriptKind = norm.toLowerCase().endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(norm, content, ts.ScriptTarget.Latest, true, scriptKind);
  const skipAny = normalizeForCompare(norm) === "src/types/database.types.ts";

  /** @param {import("typescript").Node} node */
  function visit(node) {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      const parent = node.parent;
      const isModuleSpec =
        ts.isStringLiteral(node) &&
        parent &&
        ((ts.isImportDeclaration(parent) && parent.moduleSpecifier === node) ||
          (ts.isExportDeclaration(parent) && parent.moduleSpecifier === node));
      if (!isModuleSpec) {
        const hits = findDeadShadcnClasses(node.text);
        if (hits.length > 0) {
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          for (const hit of hits) {
            violations.push({ rule: "DEAD_SHADCN", line, message: `Dead shadcn token '${hit}'` });
          }
        }
      }
    } else if (ts.isCallExpression(node) && isConsoleLogCallee(ts, node.expression)) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      if (!isConsoleLogDisabledAtLine(lines, line)) {
        violations.push({
          rule: "NO_CONSOLE_LOG",
          line,
          message: "console.log() is banned in src/",
        });
      }
    } else if (!skipAny && node.kind === ts.SyntaxKind.AnyKeyword) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      violations.push({
        rule: "NO_EXPLICIT_ANY",
        line,
        message: "Explicit 'any' is banned; use 'unknown' with narrowing",
      });
    }
    ts.forEachChild(node, visit);
  }

  ts.forEachChild(sf, visit);
  return violations;
}

/**
 * Checks whether a `run_command` invocation safely ends with a clean verification command.
 * Only inspects the final `;` segment to prevent Windows PowerShell 5.1 exit-code masking.
 *
 * @param {string | undefined} rawCommand
 * @returns {boolean}
 */
export function isVerificationCommand(rawCommand) {
  if (typeof rawCommand !== "string") return false;
  const trimmed = rawCommand.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) return false;

  /** @type {string[]} */
  const semiSegments = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === "|" || ch === ">" || ch === "<" || ch === "`") return false;
      if (ch === "$" && trimmed[i + 1] === "(") return false;
      if (ch === ";") {
        semiSegments.push(current.trim());
        current = "";
        continue;
      }
    }
    current += ch;
  }
  if (inSingle || inDouble) return false;
  semiSegments.push(current.trim());

  if (semiSegments.some((s) => s.length === 0)) return false;
  const lastSegment = semiSegments[semiSegments.length - 1];

  /** @type {string[]} */
  const andSegments = [];
  let andCur = "";
  for (let i = 0; i < lastSegment.length; i += 1) {
    const ch = lastSegment[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      andCur += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      andCur += ch;
      continue;
    }
    if (!inSingle && !inDouble && ch === "&" && lastSegment[i + 1] === "&") {
      andSegments.push(andCur.trim());
      andCur = "";
      i += 1;
      continue;
    }
    andCur += ch;
  }
  andSegments.push(andCur.trim());
  if (andSegments.some((s) => s.length === 0)) return false;

  return andSegments.some((seg) => {
    const tokens = seg.split(/\s+/).filter(Boolean);
    return VERIFY_TOKEN_SEQUENCES.some(
      (expected) =>
        expected.length === tokens.length && expected.every((tok, idx) => tok === tokens[idx])
    );
  });
}

/**
 * Formats Fast Sensor findings into a <= 20 line `overwriteResult` string.
 * Line 1 explicitly confirms the edit succeeded so agents do not re-run edits unnecessarily.
 *
 * @param {string} repoRelative
 * @param {SensorViolation[]} violations
 * @returns {string}
 */
export function formatSensorOverwriteResult(repoRelative, violations) {
  const header = `Edit saved on ${repoRelative}, but PostToolUse sensor flagged ${violations.length} issue(s):`;
  const lines = [header];
  const maxEntries = MAX_OUTPUT_LINES - 2;
  const visible = violations.slice(0, maxEntries);
  for (const v of visible) {
    lines.push(`- ${v.rule} L${v.line}: ${v.message}`);
  }
  if (violations.length > maxEntries) {
    lines.push(`(+${violations.length - maxEntries} more — fix all flagged lines before stopping)`);
  }
  return lines.slice(0, MAX_OUTPUT_LINES).join("\n");
}

/**
 * Executes the `PostToolUse` hook handler. Always fails open with `exitCode: 0`.
 *
 * @param {string} rawStdin
 * @param {{ repoRoot?: string, allowedRoots?: readonly string[], nowMs?: number }} [options]
 * @returns {{ stdout: string, exitCode: 0 }}
 */
export function runPostToolUseHook(rawStdin, options = {}) {
  try {
    if (typeof rawStdin !== "string" || !rawStdin.trim()) {
      return { stdout: "{}", exitCode: 0 };
    }
    const input = extractPostToolInput(JSON.parse(rawStdin));
    if (input.error) {
      return { stdout: "{}", exitCode: 0 };
    }

    if (input.toolName === "run_command") {
      if (isVerificationCommand(input.command)) {
        markConversationVerified(input.artifactDirectoryPath, input.conversationId, options);
      }
      return { stdout: "{}", exitCode: 0 };
    }

    if (!input.toolName || !EDIT_TOOLS.has(input.toolName) || !input.targetFile) {
      return { stdout: "{}", exitCode: 0 };
    }

    const repoRoot = options.repoRoot ?? REPO_ROOT;
    const inspected = inspectTargetPath(input.targetFile, repoRoot);
    if (
      !inspected ||
      !inspected.withinRepo ||
      inspected.isSymlinkEscape ||
      !inspected.repoRelative
    ) {
      return { stdout: "{}", exitCode: 0 };
    }
    if (
      isSecretPath(input.targetFile) ||
      isSecretPath(inspected.repoRelative) ||
      isSecretPath(inspected.canonical)
    ) {
      return { stdout: "{}", exitCode: 0 };
    }
    if (!normalizeForCompare(inspected.repoRelative).startsWith("src/")) {
      return { stdout: "{}", exitCode: 0 };
    }

    markConversationDirty(
      input.artifactDirectoryPath,
      input.conversationId,
      inspected.repoRelative,
      options
    );

    const stat = fs.statSync(inspected.canonical);
    if (!stat.isFile() || stat.size > MAX_SCAN_FILE_BYTES) {
      return { stdout: "{}", exitCode: 0 };
    }

    const content = fs.readFileSync(inspected.canonical, "utf8");
    const violations = scanSourceContent(inspected.repoRelative, content);
    if (violations.length === 0) {
      return { stdout: "{}", exitCode: 0 };
    }

    return {
      stdout: JSON.stringify({
        overwriteResult: formatSensorOverwriteResult(inspected.repoRelative, violations),
      }),
      exitCode: 0,
    };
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
  const result = runPostToolUseHook(raw);
  process.stdout.write(result.stdout);
  process.exitCode = result.exitCode;
}
