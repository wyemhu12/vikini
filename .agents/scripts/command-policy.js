// @ts-check
/**
 * Token-level command whitelist and secret-argument validator (P0-1, P1-5).
 * Replaces character-blacklist regexes with strict token parsing.
 */

import { isSecretPath } from "./guard-paths.js";

/**
 * @typedef {{ value: string, quote: 'none' | 'single' | 'double', raw: string }} CommandToken
 * @typedef {{ ok: true } | { ok: false, reason: string, secret?: boolean }} CommandVerdict
 */

/**
 * Pre-scans a raw command string across whitespace, newlines, shell delimiters,
 * and Unicode smart quotes to detect whether any token targets a secret path.
 *
 * @param {string} rawCommand
 * @returns {boolean}
 */
export function commandTargetsSecret(rawCommand) {
  if (typeof rawCommand !== "string" || !rawCommand.trim()) return false;
  const parts = rawCommand
    .split(/[\s\r\n|&;<>()=,\u2018-\u201F\u2032-\u2037\u00AB\u00BB]+/)
    .filter(Boolean);
  for (const part of parts) {
    const stripped = part.replace(/^['"]+|['"]+$/g, "");
    if (!stripped) continue;
    if (isSecretPath(stripped)) {
      return true;
    }
    if (/^-[A-Za-z]*f/.test(stripped) && stripped.length > 2 && isSecretPath(stripped.slice(2))) {
      return true;
    }
  }
  return false;
}

/** Control characters (including CR, LF, NUL) and Unicode smart/typographic quotes (A2). */
const FORBIDDEN_GLOBAL_CHARS = /[\x00-\x08\x0A-\x1F\x7F\u2018-\u201F\u2032-\u2037\u00AB\u00BB]/;

/** Unquoted shell operators, subexpression delimiters, and escape characters. */
const SHELL_OPERATOR_CHARS = /[|&<>(){}`$]/;

/** Flags that rewrite files or load external executable configs even when the base command is read-only. */
const MUTATING_TOKEN_PATTERN =
  /^(?:--fix|--write|--force|--output|--outputFile|--config|--root|--dir|--globalSetup|--setupFiles|--extcmd|--update|--coverage)(?:=.*)?$|^-(?:c|u|i)$/;

/** Scoped npm package pattern (`@scope/pkg`), distinct from PowerShell `@splat` variables. */
const SCOPED_NPM_PACKAGE = /^@[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

/**
 * General safe unquoted token pattern:
 * - Must start with an ASCII alphanumeric or path character (`[A-Za-z0-9._/\\-]`), OR be a scoped npm package (`@scope/pkg`).
 * - Subsequent characters are restricted to `[A-Za-z0-9._/\\:=,+~^\[\]-]`.
 */
export const SAFE_TOKEN = /^[A-Za-z0-9._/\\-][A-Za-z0-9._/\\:=,+~^\[\]-]*$/;

/**
 * Checks whether an unquoted token string satisfies strict token safety rules.
 *
 * @param {string} val
 * @returns {boolean}
 */
export function isSafeUnquotedToken(val) {
  if (!val || val === "--%" || val.includes("#")) return false;
  if (val.startsWith("@")) {
    return SCOPED_NPM_PACKAGE.test(val);
  }
  return SAFE_TOKEN.test(val);
}

/**
 * Splits a command string on top-level `;` characters that appear outside single or double quotes.
 *
 * @param {string} command
 * @returns {{ sawSemicolon: boolean, segments: string[] }}
 */
function splitTopLevelSemicolons(command) {
  /** @type {string[]} */
  const segments = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let sawSemicolon = false;

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
    } else if (ch === ";" && !inSingle && !inDouble) {
      sawSemicolon = true;
      segments.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  segments.push(current.trim());
  return { sawSemicolon, segments };
}

/**
 * Tokenises a single command segment (with no top-level `;`) into typed tokens.
 *
 * @param {string} segment
 * @returns {{ ok: true, tokens: CommandToken[] } | { ok: false, kind: 'escape' | 'allowlist' }}
 */
export function tokenizeSegment(segment) {
  /** @type {CommandToken[]} */
  const tokens = [];
  let i = 0;
  const n = segment.length;

  while (i < n) {
    while (i < n && (segment[i] === " " || segment[i] === "\t")) {
      i++;
    }
    if (i >= n) break;

    const start = i;
    const first = segment[i];

    if (first === "'") {
      const closeIdx = segment.indexOf("'", i + 1);
      if (closeIdx === -1) {
        return { ok: false, kind: "allowlist" };
      }
      const nextChar = segment[closeIdx + 1];
      if (nextChar !== undefined && nextChar !== " " && nextChar !== "\t") {
        // Rejects doubled single quotes ('it''s') and adjacent trailing tokens ('a'b)
        return { ok: false, kind: "allowlist" };
      }
      const inner = segment.slice(i + 1, closeIdx);
      if (inner.includes('"') || inner.endsWith("\\")) {
        return { ok: false, kind: "escape" };
      }
      tokens.push({
        value: inner,
        quote: "single",
        raw: segment.slice(start, closeIdx + 1),
      });
      i = closeIdx + 1;
    } else if (first === '"') {
      const closeIdx = segment.indexOf('"', i + 1);
      if (closeIdx === -1) {
        return { ok: false, kind: "allowlist" };
      }
      const nextChar = segment[closeIdx + 1];
      if (nextChar !== undefined && nextChar !== " " && nextChar !== "\t") {
        // Rejects backslash-escaped quotes ("a\"b") and adjacent trailing tokens ("a"b)
        return { ok: false, kind: "allowlist" };
      }
      const inner = segment.slice(i + 1, closeIdx);
      if (inner.includes("$") || inner.includes("`") || inner.endsWith("\\")) {
        return { ok: false, kind: "escape" };
      }
      tokens.push({
        value: inner,
        quote: "double",
        raw: segment.slice(start, closeIdx + 1),
      });
      i = closeIdx + 1;
    } else {
      while (i < n && segment[i] !== " " && segment[i] !== "\t") {
        i++;
      }
      const raw = segment.slice(start, i);
      if (SHELL_OPERATOR_CHARS.test(raw)) {
        return { ok: false, kind: "escape" };
      }
      if (raw.includes("'") || raw.includes('"')) {
        return { ok: false, kind: "allowlist" };
      }
      tokens.push({
        value: raw,
        quote: "none",
        raw,
      });
    }
  }

  if (tokens.length === 0) {
    return { ok: false, kind: "allowlist" };
  }
  return { ok: true, tokens };
}

/**
 * Validates arguments after `npx vitest run|list` or `npm run test:run --`.
 *
 * @param {CommandToken[]} rest
 * @param {number} minRest
 * @returns {{ ok: true } | { ok: false, kind: 'escape' | 'env' | 'allowlist' }}
 */
function validateVitestArgs(rest, minRest) {
  if (rest.length < minRest) return { ok: false, kind: "allowlist" };
  for (const t of rest) {
    if (isSecretPath(t.value)) {
      return { ok: false, kind: "env" };
    }
    if (t.quote !== "none") {
      if (t.value.startsWith("-") || !/^[A-Za-z0-9._/\\\[\]-]+$/.test(t.value)) {
        return { ok: false, kind: "allowlist" };
      }
      continue;
    }
    if (!isSafeUnquotedToken(t.value) || t.value.includes(",") || t.value.includes("^")) {
      return { ok: false, kind: "allowlist" };
    }
    if (
      /^--reporter=[\w-]+$/.test(t.value) ||
      t.value === "--filesOnly" ||
      !t.value.startsWith("-")
    ) {
      continue;
    }
    return { ok: false, kind: "allowlist" };
  }
  return { ok: true };
}

/**
 * Validates arguments after `git status|diff|log|show|blame`.
 *
 * @param {CommandToken[]} rest
 * @returns {{ ok: true } | { ok: false, kind: 'escape' | 'env' | 'allowlist' }}
 */
function validateGitArgs(rest) {
  for (const t of rest) {
    if (
      t.value === "--no-index" ||
      t.value.startsWith("--no-index=") ||
      isSecretPath(t.value) ||
      /[*?\[\]]/.test(t.value)
    ) {
      return { ok: false, kind: "env" };
    }
    if (t.quote !== "none") {
      return { ok: false, kind: "allowlist" };
    }
    if (!isSafeUnquotedToken(t.value) || t.value.startsWith("@")) {
      return { ok: false, kind: "allowlist" };
    }
    if (t.value === "--ext-diff" || t.value.startsWith("--output") || /^-[cC]$/.test(t.value)) {
      return { ok: false, kind: "escape" };
    }
    if (t.value.includes(",") && !/^\d+,\d+$/.test(t.value)) {
      return { ok: false, kind: "allowlist" };
    }
  }
  return { ok: true };
}

/** Strict POSIX repo-relative pathspec for `git grep` and `git ls-files`. */
const SAFE_GIT_PATHSPEC = /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/;

const SAFE_GIT_GREP_FLAGS = new Set([
  "-n",
  "--line-number",
  "--ignore-case",
  "-F",
  "--fixed-strings",
  "-E",
  "--extended-regexp",
  "-w",
  "--word-regexp",
  "-l",
  "--files-with-matches",
  "--count",
  "-I",
]);

const SAFE_GIT_LS_FILES_FLAGS = new Set(["--cached", "--modified", "--"]);

const SAFE_NPM_LS_FLAGS = new Set([
  "--all",
  "-a",
  "--json",
  "--long",
  "-l",
  "--parseable",
  "-p",
  "--package-lock-only",
  "--prod",
  "--dev",
]);

const SAFE_NPM_VIEW_FLAGS = new Set(["--json"]);

/** Registry-only lowercase npm package name (`pkg` or `@scope/pkg`, guarantees `npa(pkg).registry === true` — `fromRegistry` only). */
const SAFE_NPM_VIEW_PACKAGE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

/** Read-only `npm view <pkg> <field>` path (allows camelCase fields like `peerDependencies` and `versions[0]`). */
const SAFE_NPM_VIEW_FIELD = /^[A-Za-z0-9][A-Za-z0-9._\[\]-]*$/;

/** Archive extensions that `npm-package-arg` resolves as local tarballs (`FileFetcher`) instead of registry packages. */
const NPM_ARCHIVE_EXT = /\.(?:tgz|tar\.gz|tar)$/i;

/**
 * Checks whether a quoted search pattern in `git grep` is safe and bounded.
 *
 * @param {string} val
 * @returns {boolean}
 */
function isSafeQuotedPattern(val) {
  if (!val || val.length > 200) return false;
  if (/[\\"']/.test(val) || val.includes("$") || val.includes("`")) return false;
  return true;
}

/**
 * Checks whether a pathspec token is an unquoted safe POSIX path without traversal or .env access.
 *
 * @param {CommandToken} tok
 * @returns {boolean}
 */
function isSafeGitPathspecToken(tok) {
  if (tok.quote !== "none") return false;
  if (tok.value.includes("..") || isSecretPath(tok.value)) return false;
  return SAFE_GIT_PATHSPEC.test(tok.value);
}

/**
 * Validates arguments after `git grep`.
 *
 * @param {CommandToken[]} rest
 * @returns {{ ok: true } | { ok: false, kind: 'escape' | 'env' | 'allowlist' }}
 */
function validateGitGrepArgs(rest) {
  let hasPattern = false;
  let expectPatternNext = false;
  let afterDoubleDash = false;

  for (const t of rest) {
    if (
      t.quote === "none" &&
      (t.value.includes(",") || t.value.includes("\\") || /[\[\]]/.test(t.value))
    ) {
      return { ok: false, kind: "escape" };
    }

    if (expectPatternNext) {
      if (isSecretPath(t.value)) return { ok: false, kind: "env" };
      if (t.quote !== "none") {
        if (!isSafeQuotedPattern(t.value)) return { ok: false, kind: "escape" };
      } else if (!isSafeUnquotedToken(t.value)) {
        return { ok: false, kind: "allowlist" };
      }
      hasPattern = true;
      expectPatternNext = false;
      continue;
    }

    if (afterDoubleDash) {
      if (isSecretPath(t.value) || /[*?\[\]]/.test(t.value)) {
        return { ok: false, kind: "env" };
      }
      if (!isSafeGitPathspecToken(t)) return { ok: false, kind: "allowlist" };
      continue;
    }

    if (
      isSecretPath(t.value) ||
      /^--(?:no-index|untracked|no-exclude-standard|exclude-standard|exclude-from|file)(?:=.*)?$/i.test(
        t.value
      ) ||
      /^-[A-Za-z]*f/.test(t.value)
    ) {
      return { ok: false, kind: "env" };
    }

    if (
      /^--(?:open-files-in-pager|ext-diff|textconv|output|recurse-submodules)(?:=.*)?$/i.test(
        t.value
      ) ||
      /^-[A-Za-z]*O/.test(t.value) ||
      /^-C/.test(t.value)
    ) {
      return { ok: false, kind: "escape" };
    }

    if (t.value.startsWith("-")) {
      if (t.quote !== "none") return { ok: false, kind: "allowlist" };
      if (t.value === "--") {
        afterDoubleDash = true;
        continue;
      }
      if (t.value === "-e") {
        expectPatternNext = true;
        continue;
      }
      if (SAFE_GIT_GREP_FLAGS.has(t.value)) continue;
      return { ok: false, kind: "allowlist" };
    }

    if (!hasPattern) {
      if (t.quote !== "none") {
        if (!isSafeQuotedPattern(t.value)) return { ok: false, kind: "escape" };
      } else if (!isSafeUnquotedToken(t.value)) {
        return { ok: false, kind: "allowlist" };
      }
      hasPattern = true;
    } else if (!isSafeGitPathspecToken(t)) {
      return { ok: false, kind: "allowlist" };
    }
  }

  return expectPatternNext || !hasPattern ? { ok: false, kind: "allowlist" } : { ok: true };
}

/**
 * Validates arguments after `git ls-files`.
 *
 * @param {CommandToken[]} rest
 * @returns {{ ok: true } | { ok: false, kind: 'escape' | 'env' | 'allowlist' }}
 */
function validateGitLsFilesArgs(rest) {
  let afterDoubleDash = false;

  for (const t of rest) {
    if (
      t.quote === "none" &&
      (t.value.includes(",") || t.value.includes("\\") || /[\[\]]/.test(t.value))
    ) {
      return { ok: false, kind: "escape" };
    }

    if (
      isSecretPath(t.value) ||
      /^--(?:others|ignored|no-index|no-standard-filters|exclude|exclude-from|exclude-per-directory|exclude-standard)(?:=.*)?$/i.test(
        t.value
      ) ||
      /^-[A-Za-z]*[oxX]/.test(t.value)
    ) {
      return { ok: false, kind: "env" };
    }

    if (/^--(?:ext-diff|output)(?:=.*)?$/i.test(t.value) || /^-C/.test(t.value)) {
      return { ok: false, kind: "escape" };
    }

    if (t.quote !== "none") return { ok: false, kind: "allowlist" };

    if (!afterDoubleDash && t.value === "--") {
      afterDoubleDash = true;
      continue;
    }

    if (!afterDoubleDash && t.value.startsWith("-")) {
      if (SAFE_GIT_LS_FILES_FLAGS.has(t.value)) continue;
      return { ok: false, kind: "allowlist" };
    }

    if (!isSafeGitPathspecToken(t)) return { ok: false, kind: "allowlist" };
  }

  return { ok: true };
}

/**
 * Shared validator for `docs/plans/<name>.md` and `docs/plans/active/<name>.md` tokens
 * (used by verify-plan.mjs). Rejects `README.md` and `INDEX.md`.
 *
 * @param {CommandToken | undefined} tok
 * @param {{ requireUnquoted?: boolean }} [options]
 * @returns {{ ok: true } | { ok: false, kind: 'env' | 'allowlist' }}
 */
function validatePlanPathToken(tok, options = {}) {
  if (!tok) return { ok: false, kind: "allowlist" };
  if (options.requireUnquoted && tok.quote !== "none") {
    return { ok: false, kind: "allowlist" };
  }
  if (isSecretPath(tok.value)) return { ok: false, kind: "env" };
  if (
    tok.value.includes("..") ||
    !/^docs[/\\]plans[/\\](?:active[/\\])?[A-Za-z0-9._-]+\.md$/i.test(tok.value)
  ) {
    return { ok: false, kind: "allowlist" };
  }
  const baseName = tok.value.split(/[/\\]/).pop()?.toLowerCase() ?? "";
  if (baseName === "readme.md" || baseName === "index.md") {
    return { ok: false, kind: "allowlist" };
  }
  return { ok: true };
}

/**
 * Evaluates a single command segment (without top-level `;`).
 *
 * @param {string} segment
 * @returns {{ ok: true } | { ok: false, kind: 'escape' | 'env' | 'allowlist' }}
 */
function evaluateSingleSegment(segment) {
  const tokenized = tokenizeSegment(segment);
  if (!tokenized.ok) {
    return tokenized;
  }

  const { tokens } = tokenized;

  // Check mutating flags and `tee` across all unquoted tokens
  for (const t of tokens) {
    if (t.quote === "none") {
      if (t.value === "tee" || MUTATING_TOKEN_PATTERN.test(t.value)) {
        return { ok: false, kind: "escape" };
      }
    }
  }

  const t0 = tokens[0];
  const t1 = tokens[1];
  const t2 = tokens[2];
  const t3 = tokens[3];

  if (t0.quote !== "none") {
    return { ok: false, kind: "allowlist" };
  }

  // 1. npm / npm.cmd run ... / ls ... / view ...
  if ((t0.value === "npm" || t0.value === "npm.cmd") && t1 && t1.quote === "none") {
    if (t1.value === "run" && t2 && t2.quote === "none") {
      if (
        tokens.length === 3 &&
        /^(?:type-check|type-check:core|lint|test:run|verify)$/.test(t2.value)
      ) {
        return { ok: true };
      }
      if (t2.value === "test:run" && t3 && t3.quote === "none" && t3.value === "--") {
        return validateVitestArgs(tokens.slice(4), 1);
      }
      return { ok: false, kind: "allowlist" };
    }

    if (t1.value === "ls") {
      const rest = tokens.slice(2);
      for (const tok of rest) {
        if (isSecretPath(tok.value)) return { ok: false, kind: "env" };
        if (
          tok.quote !== "none" ||
          !isSafeUnquotedToken(tok.value) ||
          tok.value.includes(",") ||
          tok.value.includes("^")
        ) {
          return { ok: false, kind: "allowlist" };
        }
        if (tok.value.startsWith("-")) {
          if (
            SAFE_NPM_LS_FLAGS.has(tok.value) ||
            /^--depth=\d+$/.test(tok.value) ||
            /^--(?:omit|include)=(?:dev|optional|peer|prod)$/.test(tok.value)
          ) {
            continue;
          }
          return { ok: false, kind: "allowlist" };
        }
      }
      return { ok: true };
    }

    if (t1.value === "view") {
      const rest = tokens.slice(2);
      if (rest.length < 1) return { ok: false, kind: "allowlist" };
      let hasPackageArg = false;
      for (const tok of rest) {
        if (isSecretPath(tok.value)) return { ok: false, kind: "env" };
        if (
          tok.quote !== "none" ||
          !isSafeUnquotedToken(tok.value) ||
          tok.value.includes(",") ||
          tok.value.includes("^")
        ) {
          return { ok: false, kind: "allowlist" };
        }
        if (tok.value.startsWith("-")) {
          if (SAFE_NPM_VIEW_FLAGS.has(tok.value)) {
            continue;
          }
          return { ok: false, kind: "allowlist" };
        }
        if (!hasPackageArg) {
          if (
            !SAFE_NPM_VIEW_PACKAGE.test(tok.value) ||
            tok.value.includes("..") ||
            NPM_ARCHIVE_EXT.test(tok.value)
          ) {
            return { ok: false, kind: "allowlist" };
          }
          hasPackageArg = true;
          continue;
        }
        if (!SAFE_NPM_VIEW_FIELD.test(tok.value) || tok.value.includes("..")) {
          return { ok: false, kind: "allowlist" };
        }
      }
      return hasPackageArg ? { ok: true } : { ok: false, kind: "allowlist" };
    }

    return { ok: false, kind: "allowlist" };
  }

  // 2. npx / npx.cmd vitest | tsc | eslint
  if ((t0.value === "npx" || t0.value === "npx.cmd") && t1 && t1.quote === "none") {
    if (t1.value === "vitest" && t2 && t2.quote === "none" && /^(?:run|list)$/.test(t2.value)) {
      return validateVitestArgs(tokens.slice(3), 0);
    }

    if (
      t1.value === "tsc" &&
      tokens.length === 3 &&
      t2 &&
      t2.quote === "none" &&
      /^--(?:noEmit|showConfig)$/.test(t2.value)
    ) {
      return { ok: true };
    }

    if (
      t1.value === "eslint" &&
      tokens.length === 4 &&
      t2 &&
      t2.quote === "none" &&
      t2.value === "--print-config" &&
      t3
    ) {
      if (isSecretPath(t3.value)) return { ok: false, kind: "env" };
      if (
        t3.quote !== "none" ||
        !isSafeUnquotedToken(t3.value) ||
        t3.value.startsWith("-") ||
        t3.value.includes(",") ||
        t3.value.includes("^")
      ) {
        return { ok: false, kind: "allowlist" };
      }
      return { ok: true };
    }

    return { ok: false, kind: "allowlist" };
  }

  // 3. git status|diff|log|show|blame|grep|ls-files
  if (t0.value === "git" && t1 && t1.quote === "none") {
    if (/^(?:status|diff|log|show|blame)$/.test(t1.value)) {
      return validateGitArgs(tokens.slice(2));
    }
    if (t1.value === "grep") {
      return validateGitGrepArgs(tokens.slice(2));
    }
    if (t1.value === "ls-files") {
      return validateGitLsFilesArgs(tokens.slice(2));
    }
    return { ok: false, kind: "allowlist" };
  }

  // 4. node scripts/verify-docs.mjs
  if (t0.value === "node" && t1 && /^(?:\.[/\\])?scripts[/\\]verify-docs\.mjs$/.test(t1.value)) {
    const rest = tokens.slice(2);
    for (const tok of rest) {
      if (isSecretPath(tok.value)) return { ok: false, kind: "env" };
      if (
        tok.quote !== "none" ||
        !/^(?:--strict-shorthand|--expected-headings=\d+)$/.test(tok.value)
      ) {
        return { ok: false, kind: "allowlist" };
      }
    }
    return { ok: true };
  }

  // 7. node scripts/verify-plan.mjs <docs/plans/*.md>
  if (t0.value === "node" && t1 && /^(?:\.[/\\])?scripts[/\\]verify-plan\.mjs$/.test(t1.value)) {
    const rest = tokens.slice(2);
    if (rest.length !== 1) return { ok: false, kind: "allowlist" };
    return validatePlanPathToken(rest[0], { requireUnquoted: true });
  }

  return { ok: false, kind: "allowlist" };
}

/**
 * Builds the canonical fail-closed verdict when a command targets `.env*` or secret files.
 *
 * @param {string} command
 * @returns {{ ok: false, secret: true, reason: string }}
 */
function buildSecretTargetFailure(command) {
  return {
    ok: false,
    secret: true,
    reason: [
      "\u26a0\ufe0f Code Freeze Guard: command targets .env* secret files or uses disallowed git pathspec/flags (--no-index, globs) that can expose .env*.",
      `Command: ${command}`,
    ].join("\n"),
  };
}

/**
 * Evaluates a shell command string against the token-level allowlist and secret-path rules.
 *
 * @param {string} rawCommand
 * @returns {CommandVerdict}
 */
export function evaluateCommand(rawCommand) {
  const command = typeof rawCommand === "string" ? rawCommand.trim() : "";
  if (!command) {
    return {
      ok: false,
      reason: [
        "\u26a0\ufe0f Code Freeze Guard: command is outside the read-only ALLOWLIST.",
        `Command: ${rawCommand ?? ""}`,
      ].join("\n"),
    };
  }

  const rawTargetsSecret = commandTargetsSecret(command);

  if (FORBIDDEN_GLOBAL_CHARS.test(command)) {
    return {
      ok: false,
      ...(rawTargetsSecret ? { secret: true } : {}),
      reason: [
        "\u26a0\ufe0f Code Freeze Guard: command contains control characters, newlines, or smart quotes outside the read-only ALLOWLIST.",
        `Command: ${command}`,
      ].join("\n"),
    };
  }

  const { sawSemicolon, segments } = splitTopLevelSemicolons(command);
  if (sawSemicolon) {
    if (segments.some((s) => !s)) {
      return {
        ok: false,
        ...(rawTargetsSecret ? { secret: true } : {}),
        reason: [
          "\u26a0\ufe0f Code Freeze Guard: command chain contains a segment outside the read-only ALLOWLIST.",
          `Command: ${command}`,
        ].join("\n"),
      };
    }

    let sawEnvFailure = false;
    let sawNonEnvFailure = false;
    for (const seg of segments) {
      const res = evaluateSingleSegment(seg);
      if (!res.ok) {
        if (res.kind === "env") {
          sawEnvFailure = true;
        } else {
          sawNonEnvFailure = true;
        }
      }
    }
    if (sawEnvFailure || sawNonEnvFailure) {
      return {
        ok: false,
        ...(rawTargetsSecret || sawEnvFailure ? { secret: true } : {}),
        reason: [
          "\u26a0\ufe0f Code Freeze Guard: command chain contains a segment outside the read-only ALLOWLIST.",
          `Command: ${command}`,
        ].join("\n"),
      };
    }
    if (rawTargetsSecret) {
      return buildSecretTargetFailure(command);
    }
    return { ok: true };
  }

  const res = evaluateSingleSegment(command);
  if (res.ok) {
    if (rawTargetsSecret) {
      return buildSecretTargetFailure(command);
    }
    return { ok: true };
  }

  if (res.kind === "env") {
    return buildSecretTargetFailure(command);
  }

  if (res.kind === "escape") {
    return {
      ok: false,
      ...(rawTargetsSecret ? { secret: true } : {}),
      reason: [
        "\u26a0\ufe0f Code Freeze Guard: command contains redirection, chaining or a mutating flag.",
        `Command: ${command}`,
      ].join("\n"),
    };
  }

  return {
    ok: false,
    ...(rawTargetsSecret ? { secret: true } : {}),
    reason: [
      "\u26a0\ufe0f Code Freeze Guard: command is outside the read-only ALLOWLIST.",
      `Command: ${command}`,
    ].join("\n"),
  };
}
