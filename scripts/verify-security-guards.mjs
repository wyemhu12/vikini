// @ts-check
/* global process, console */
/**
 * Deterministic security & supply-chain guards for Vikini (SG-01..SG-11).
 *
 * Usage:
 *   node scripts/verify-security-guards.mjs                # Static + Migrations + allowScripts (SG-01..SG-09)
 *   node scripts/verify-security-guards.mjs --check-bundle # Also scans .next/static/ (SG-10..SG-11)
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
/** @type {typeof import("typescript")} */
const ts = require("typescript");

export const APPROVED_ALLOW_SCRIPTS = Object.freeze(
  new Set(["@google/genai", "esbuild", "fsevents", "protobufjs", "unrs-resolver"])
);

export const ALLOWED_DANGEROUS_HTML_PATHS = Object.freeze(
  new Map([["src/app/layout.tsx", "LANGUAGE_BOOTSTRAP_SCRIPT"]])
);

export const BUNDLE_CHUNK_WARN_BYTES = 512 * 1024;
export const BUNDLE_CHUNK_MAX_BYTES = 1536 * 1024;

const REPO_ROOT = process.cwd();
const SRC_FILE_EXT_RE = /\.(?:ts|tsx|js|jsx)$/i;
const TEST_OR_DTS_RE = /\.(?:test|spec)\.(?:ts|tsx|js|jsx)$|\.d\.ts$/i;
const BUNDLE_SCAN_EXT_RE = /\.(?:js|mjs|css|json)$/i;
const STATIC_KEYWORD_PREFILTER_RE =
  /dangerouslySetInnerHTML|\beval\b|\bFunction\b|rejectUnauthorized|NODE_TLS_REJECT_UNAUTHORIZED|NEXT_PUBLIC_/;

const SECRET_PATTERNS = Object.freeze([
  { name: "Google API key", regex: /AIzaSy[0-9A-Za-z_-]{20,}/g },
  { name: "Anthropic API key", regex: /sk-ant-[0-9A-Za-z_-]{16,}/g },
  { name: "Groq API key", regex: /gsk_[0-9A-Za-z]{20,}/g },
  { name: "Supabase personal access token", regex: /sbp_[0-9a-fA-F]{20,}/g },
  { name: "Supabase secret key", regex: /sb_secret_[0-9A-Za-z_-]{16,}/g },
  { name: "PEM private key block", regex: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g },
]);

const BUNDLE_SERVER_IDENTIFIERS = Object.freeze([
  { name: "SUPABASE_SERVICE_ROLE_KEY", regex: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: "sb_secret_", regex: /sb_secret_/ },
  { name: "AUTH_SECRET", regex: /AUTH_SECRET/ },
  { name: "NEXTAUTH_SECRET", regex: /NEXTAUTH_SECRET/ },
  { name: "DATA_ENCRYPTION_KEY", regex: /DATA_ENCRYPTION_KEY/ },
  { name: "GEMINI_API_KEY", regex: /GEMINI_API_KEY/ },
  { name: "service_role", regex: /\bservice_role\b/ },
]);

/**
 * @typedef {{ rule: string, file: string, line?: number, message: string, severity: "error" | "warn" }} SecurityFinding
 * @typedef {{ errors: SecurityFinding[], warnings: SecurityFinding[], filesScanned: number }} GuardCheckResult
 * @typedef {{ file: string, bytes: number }} BundleChunkInfo
 */

/**
 * Computes 1-based line number for a character index in `text`.
 *
 * @param {string} text
 * @param {number} index
 * @returns {number}
 */
function lineAtIndex(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

/**
 * Replaces every non-newline character in `segment` with a space, preserving line numbers.
 *
 * @param {string} segment
 * @returns {string}
 */
function blankPreservingNewlines(segment) {
  return segment.replace(/[^\n]/g, " ");
}

/**
 * Normalizes a SQL identifier by stripping wrapping quotes and an optional `public.` schema prefix.
 *
 * @param {string} rawName
 * @returns {string}
 */
function normalizeSqlIdent(rawName) {
  return rawName
    .trim()
    .replace(/^"?public"?\./i, "")
    .replace(/^"|"$/g, "")
    .toLowerCase();
}

/**
 * Recursively collects files under `dir` matching `includeFile(fullPath, entryName)`.
 *
 * @param {string} dir
 * @param {(fullPath: string, entryName: string) => boolean} includeFile
 * @returns {string[]}
 */
function walkFiles(dir, includeFile) {
  if (!fs.existsSync(dir)) return [];
  /** @type {string[]} */
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      results.push(...walkFiles(fullPath, includeFile));
    } else if (entry.isFile() && includeFile(fullPath, entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Converts an absolute path to repo-relative POSIX format.
 *
 * @param {string} repoRoot
 * @param {string} absPath
 * @returns {string}
 */
function toRelPosix(repoRoot, absPath) {
  return path.relative(repoRoot, absPath).replace(/\\/g, "/");
}

/**
 * Strips JavaScript/TypeScript/JSX comments via the TypeScript AST (`ts.createSourceFile`)
 * while preserving `\n` line numbers, string literals, template tails after `${...}`,
 * regex literals, and JSX live expressions following `{/* ... *\/}`.
 *
 * @param {string} source
 * @param {string} [fileName]
 * @returns {string}
 */
export function stripJsComments(source, fileName = "file.tsx") {
  if (typeof source !== "string" || !source) return "";
  const isJsx = /\.[jt]sx$/i.test(fileName);
  const sf = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    isJsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  /** @type {Map<string, { pos: number, end: number }>} */
  const rangeMap = new Map();

  /**
   * @param {readonly import("typescript").CommentRange[] | undefined} ranges
   */
  const recordRanges = (ranges) => {
    if (!ranges) return;
    for (const r of ranges) {
      const key = `${r.pos}:${r.end}`;
      if (!rangeMap.has(key)) {
        rangeMap.set(key, { pos: r.pos, end: r.end });
      }
    }
  };

  /**
   * @param {import("typescript").Node} node
   */
  const visit = (node) => {
    recordRanges(ts.getLeadingCommentRanges(source, node.pos));
    recordRanges(ts.getTrailingCommentRanges(source, node.end));
    for (const child of node.getChildren(sf)) {
      visit(child);
    }
  };

  visit(sf);
  if (rangeMap.size === 0) return source;

  const chars = source.split("");
  for (const { pos, end } of rangeMap.values()) {
    for (let i = pos; i < end && i < chars.length; i++) {
      if (chars[i] !== "\n") {
        chars[i] = " ";
      }
    }
  }
  return chars.join("");
}

/**
 * Single left-to-right SQL lexer pass that masks comments and/or quoted literals/bodies
 * while preserving `\n` characters and PostgreSQL dollar-quote rules
 * (`\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$`).
 *
 * @param {string} source
 * @param {{ stripComments: boolean, maskQuoted: boolean }} mode
 * @returns {string}
 */
function lexSql(source, mode) {
  if (typeof source !== "string" || !source) return "";
  const len = source.length;
  /** @type {string[]} */
  const out = [];
  let i = 0;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Line comment: -- ... \n
    if (ch === "-" && next === "-") {
      const start = i;
      i += 2;
      while (i < len && source[i] !== "\n") i += 1;
      const chunk = source.slice(start, i);
      out.push(mode.stripComments ? blankPreservingNewlines(chunk) : chunk);
      continue;
    }

    // Block comment: /* ... */
    if (ch === "/" && next === "*") {
      const start = i;
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      if (i < len) i += 2;
      const chunk = source.slice(start, i);
      out.push(mode.stripComments ? blankPreservingNewlines(chunk) : chunk);
      continue;
    }

    // Single-quoted string: '...' (with '' escape)
    if (ch === "'") {
      const start = i;
      i += 1;
      while (i < len) {
        if (source[i] === "'") {
          if (source[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      const chunk = source.slice(start, i);
      out.push(mode.maskQuoted ? blankPreservingNewlines(chunk) : chunk);
      continue;
    }

    // PostgreSQL dollar-quoted string: $(?:[A-Za-z_][A-Za-z0-9_]*)?$ ... matching tag
    if (ch === "$") {
      const tagMatch = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(source.slice(i));
      if (tagMatch) {
        const tag = tagMatch[0];
        const closeIdx = source.indexOf(tag, i + tag.length);
        const end = closeIdx >= 0 ? closeIdx + tag.length : len;
        const chunk = source.slice(i, end);
        out.push(mode.maskQuoted ? blankPreservingNewlines(chunk) : chunk);
        i = end;
        continue;
      }
    }

    out.push(ch);
    i += 1;
  }

  return out.join("");
}

/**
 * Masks SQL `--` and `/* ... *\/` comments outside single-quoted and dollar-quoted bodies.
 *
 * @param {string} source
 * @returns {string}
 */
export function stripSqlComments(source) {
  return lexSql(source, { stripComments: true, maskQuoted: false });
}

/**
 * Masks SQL dollar-quoted bodies (`$tag$...$tag$`) and single-quoted string literals (`'...'`)
 * while preserving `\n`, in a single left-to-right lexical pass.
 *
 * @param {string} source
 * @returns {string}
 */
export function maskSqlQuotedBodies(source) {
  return lexSql(source, { stripComments: false, maskQuoted: true });
}

/**
 * Scans a balanced PostgreSQL function parameter list starting at `(` (`startIdx`).
 * Supports nested type parentheses such as `VECTOR(3072)`, `NUMERIC(10, 2)`, or `VARCHAR(64)`.
 * Returns `{ arity, closeIdx }`, or `null` when parentheses are unbalanced.
 *
 * @param {string} stmt
 * @param {number} startIdx
 * @returns {{ arity: number, closeIdx: number } | null}
 */
export function parseSqlFunctionSignature(stmt, startIdx) {
  if (typeof stmt !== "string" || stmt[startIdx] !== "(") return null;
  let depth = 0;
  let topLevelCommas = 0;
  let hasContent = false;

  for (let i = startIdx; i < stmt.length; i++) {
    const ch = stmt[i];
    if (ch === "(") {
      depth += 1;
      continue;
    }
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        const arity = hasContent ? topLevelCommas + 1 : 0;
        return { arity, closeIdx: i };
      }
      continue;
    }
    if (depth === 1) {
      if (ch === ",") {
        topLevelCommas += 1;
      } else if (!/\s/.test(ch)) {
        hasContent = true;
      }
    }
  }
  return null;
}

/**
 * Splits masked SQL text into statements terminated by `;`, preserving starting offsets.
 *
 * @param {string} maskedSql
 * @returns {Array<{ text: string, startOffset: number }>}
 */
function splitSqlStatements(maskedSql) {
  /** @type {Array<{ text: string, startOffset: number }>} */
  const statements = [];
  let start = 0;
  for (let i = 0; i < maskedSql.length; i++) {
    if (maskedSql[i] === ";") {
      const text = maskedSql.slice(start, i + 1);
      if (text.trim()) {
        statements.push({ text, startOffset: start });
      }
      start = i + 1;
    }
  }
  const tail = maskedSql.slice(start);
  if (tail.trim()) {
    statements.push({ text: tail, startOffset: start });
  }
  return statements;
}

/**
 * Checks production source files under `src/` for SG-01..SG-05.
 *
 * @param {string} repoRoot
 * @returns {GuardCheckResult}
 */
export function checkStaticSourceSecurity(repoRoot = REPO_ROOT) {
  const srcDir = path.join(repoRoot, "src");
  const files = walkFiles(
    srcDir,
    (_full, name) => SRC_FILE_EXT_RE.test(name) && !TEST_OR_DTS_RE.test(name)
  );
  /** @type {SecurityFinding[]} */
  const errors = [];
  /** @type {SecurityFinding[]} */
  const warnings = [];

  for (const absPath of files) {
    const rel = toRelPosix(repoRoot, absPath);
    const raw = fs.readFileSync(absPath, "utf8");

    // SG-05: scan raw source (including strings and comments) for real-length secrets (redacted output)
    for (const pat of SECRET_PATTERNS) {
      pat.regex.lastIndex = 0;
      const match = pat.regex.exec(raw);
      if (match) {
        errors.push({
          rule: "SG-05",
          file: rel,
          line: lineAtIndex(raw, match.index),
          message: `Hardcoded ${pat.name} detected (value redacted)`,
          severity: "error",
        });
      }
    }

    if (!STATIC_KEYWORD_PREFILTER_RE.test(raw)) {
      continue;
    }

    const code = stripJsComments(raw, rel);

    // SG-01: per-occurrence dangerouslySetInnerHTML validation
    const allowedExpr = ALLOWED_DANGEROUS_HTML_PATHS.get(rel);
    const dangerousRe = /\bdangerouslySetInnerHTML\b/g;
    /** @type {RegExpExecArray | null} */
    let m;
    while ((m = dangerousRe.exec(code)) !== null) {
      const slice = code.slice(m.index);
      const isAllowedOccurrence =
        allowedExpr !== undefined &&
        new RegExp(`^dangerouslySetInnerHTML\\s*=\\s*\\{\\{\\s*__html\\s*:\\s*${allowedExpr}\\s*\\}\\}`).test(
          slice
        );
      if (!isAllowedOccurrence) {
        errors.push({
          rule: "SG-01",
          file: rel,
          line: lineAtIndex(code, m.index),
          message: "Disallowed dangerouslySetInnerHTML occurrence detected",
          severity: "error",
        });
      }
    }

    // SG-02: eval() (excluding Redis .eval()) and new Function()
    const evalRe = /(?<![.\w$])eval\s*\(/g;
    while ((m = evalRe.exec(code)) !== null) {
      errors.push({
        rule: "SG-02",
        file: rel,
        line: lineAtIndex(code, m.index),
        message: "Dynamic code execution via eval() is prohibited",
        severity: "error",
      });
    }
    const newFnRe = /\bnew\s+Function\s*\(/g;
    while ((m = newFnRe.exec(code)) !== null) {
      errors.push({
        rule: "SG-02",
        file: rel,
        line: lineAtIndex(code, m.index),
        message: "Dynamic code execution via new Function() is prohibited",
        severity: "error",
      });
    }

    // SG-03: insecure TLS configuration
    const rejectTlsRe = /\brejectUnauthorized\s*:\s*false\b/g;
    while ((m = rejectTlsRe.exec(code)) !== null) {
      errors.push({
        rule: "SG-03",
        file: rel,
        line: lineAtIndex(code, m.index),
        message: "Insecure TLS option rejectUnauthorized: false is prohibited",
        severity: "error",
      });
    }
    const nodeTlsRe = /\bNODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0["']?/g;
    while ((m = nodeTlsRe.exec(code)) !== null) {
      errors.push({
        rule: "SG-03",
        file: rel,
        line: lineAtIndex(code, m.index),
        message: "NODE_TLS_REJECT_UNAUTHORIZED=0 is prohibited",
        severity: "error",
      });
    }

    // SG-04: NEXT_PUBLIC_* secret-looking env vars
    const pubSecretRe =
      /\bNEXT_PUBLIC_[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PRIVATE|CREDENTIAL|SERVICE_ROLE)\b/g;
    while ((m = pubSecretRe.exec(code)) !== null) {
      errors.push({
        rule: "SG-04",
        file: rel,
        line: lineAtIndex(code, m.index),
        message: `Client-exposed secret environment variable ${m[0]} is prohibited`,
        severity: "error",
      });
    }
  }

  return { errors, warnings, filesScanned: files.length };
}

/**
 * Checks Supabase SQL migrations in chronological (ASCII) order for SG-06..SG-08.
 *
 * @param {string} repoRoot
 * @returns {GuardCheckResult}
 */
export function checkMigrationSecurity(repoRoot = REPO_ROOT) {
  const migrationsDir = path.join(repoRoot, "supabase", "migrations");
  if (!fs.existsSync(migrationsDir)) {
    return { errors: [], warnings: [], filesScanned: 0 };
  }

  const sqlFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.toLowerCase().endsWith(".sql"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  /** @type {SecurityFinding[]} */
  const errors = [];
  /** @type {SecurityFinding[]} */
  const warnings = [];

  /** @type {Map<string, { hasSearchPath: boolean, file: string, line: number }>} */
  const definerFns = new Map();
  /** @type {Set<string>} */
  const serviceRoleOnlyPolicies = new Set();
  /** @type {Map<string, { file: string, line: number, message: string }>} */
  const violatingPolicies = new Map();

  for (const filename of sqlFiles) {
    const absPath = path.join(migrationsDir, filename);
    if (!fs.statSync(absPath).isFile()) continue;
    const rel = `supabase/migrations/${filename}`;
    const raw = fs.readFileSync(absPath, "utf8");
    const masked = lexSql(raw, { stripComments: true, maskQuoted: true });

    // SG-06: DISABLE ROW LEVEL SECURITY and CREATE TABLE without ENABLE RLS in same file
    const disableRe = /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+DISABLE\s+ROW\s+LEVEL\s+SECURITY\b/gi;
    /** @type {RegExpExecArray | null} */
    let m;
    while ((m = disableRe.exec(masked)) !== null) {
      errors.push({
        rule: "SG-06",
        file: rel,
        line: lineAtIndex(masked, m.index),
        message: `Table "${normalizeSqlIdent(m[1])}" explicitly disables Row Level Security`,
        severity: "error",
      });
    }

    /** @type {Map<string, number>} */
    const createdTables = new Map();
    const createTableRe =
      /\bCREATE\s+(?:(?:GLOBAL|LOCAL)\s+)?(?:TEMP(?:ORARY)?\s+|UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?([a-zA-Z_][a-zA-Z0-9_]*)"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
    while ((m = createTableRe.exec(masked)) !== null) {
      const schema = m[1] ? m[1].toLowerCase() : "public";
      if (schema !== "public") continue;
      const tbl = normalizeSqlIdent(m[2]);
      if (!createdTables.has(tbl)) {
        createdTables.set(tbl, lineAtIndex(masked, m.index));
      }
    }

    /** @type {Set<string>} */
    const enabledTables = new Set();
    const enableRlsRe =
      /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\b/gi;
    while ((m = enableRlsRe.exec(masked)) !== null) {
      enabledTables.add(normalizeSqlIdent(m[1]));
    }

    for (const [tbl, line] of createdTables.entries()) {
      if (!enabledTables.has(tbl)) {
        errors.push({
          rule: "SG-06",
          file: rel,
          line,
          message: `Table "${tbl}" created without ENABLE ROW LEVEL SECURITY in the same migration`,
          severity: "error",
        });
      }
    }

    // Statement-level cumulative analysis for SG-07 and SG-08
    const statements = splitSqlStatements(masked);
    for (const { text: stmt, startOffset } of statements) {
      const stmtLine = lineAtIndex(masked, startOffset);

      // SG-07: CREATE [OR REPLACE] FUNCTION ...
      const createFnMatch =
        /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:"?([a-zA-Z_][a-zA-Z0-9_]*)"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(/i.exec(
          stmt
        );
      if (createFnMatch) {
        const schema = createFnMatch[1] ? createFnMatch[1].toLowerCase() : "public";
        if (schema === "public") {
          const fnName = normalizeSqlIdent(createFnMatch[2]);
          const openIdx = createFnMatch[0].length - 1;
          const sig = parseSqlFunctionSignature(stmt, openIdx);
          if (sig) {
            const sigKey = `${fnName}/${sig.arity}`;
            const tail = stmt.slice(sig.closeIdx + 1);
            if (/\bSECURITY\s+DEFINER\b/i.test(tail)) {
              const hasSearchPath = /\bSET\s+search_path\s*(?:=|\bTO\b)/i.test(tail);
              definerFns.set(sigKey, { hasSearchPath, file: rel, line: stmtLine });
            } else {
              definerFns.delete(sigKey);
            }
          }
        }
        continue;
      }

      // SG-07: ALTER FUNCTION ...
      const alterFnMatch =
        /^\s*ALTER\s+FUNCTION\s+(?:"?([a-zA-Z_][a-zA-Z0-9_]*)"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*(\(|(?=\s))/i.exec(
          stmt
        );
      if (alterFnMatch) {
        const schema = alterFnMatch[1] ? alterFnMatch[1].toLowerCase() : "public";
        if (schema === "public") {
          const fnName = normalizeSqlIdent(alterFnMatch[2]);
          /** @type {string[]} */
          let targetKeys = [];
          let tail = "";

          if (alterFnMatch[3] === "(") {
            const openIdx = alterFnMatch[0].length - 1;
            const sig = parseSqlFunctionSignature(stmt, openIdx);
            if (sig) {
              targetKeys = [`${fnName}/${sig.arity}`];
              tail = stmt.slice(sig.closeIdx + 1);
            }
          } else {
            // Paren-less ALTER FUNCTION fallback: unambiguous single tracked overload
            const matches = [...definerFns.keys()].filter((k) => k.startsWith(`${fnName}/`));
            if (matches.length === 1) {
              targetKeys = matches;
              tail = stmt.slice(alterFnMatch[0].length);
            }
          }

          for (const sigKey of targetKeys) {
            const prev = definerFns.get(sigKey);
            if (/\bSECURITY\s+INVOKER\b/i.test(tail)) {
              definerFns.delete(sigKey);
              continue;
            }
            const setsSearchPath = /\bSET\s+search_path\s*(?:=|\bTO\b)/i.test(tail);
            const resetsSearchPath = /\bRESET\s+(?:search_path|ALL)\b/i.test(tail);

            if (/\bSECURITY\s+DEFINER\b/i.test(tail)) {
              const hasSearchPath = !resetsSearchPath && (setsSearchPath || prev?.hasSearchPath === true);
              definerFns.set(sigKey, { hasSearchPath, file: rel, line: stmtLine });
            } else if (prev) {
              if (resetsSearchPath) {
                definerFns.set(sigKey, { hasSearchPath: false, file: rel, line: stmtLine });
              } else if (setsSearchPath) {
                definerFns.set(sigKey, { hasSearchPath: true, file: prev.file, line: prev.line });
              }
            }
          }
        }
        continue;
      }

      // SG-07: DROP FUNCTION [IF EXISTS] ...
      const dropFnMatch =
        /^\s*DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:"?([a-zA-Z_][a-zA-Z0-9_]*)"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*(\(?)/i.exec(
          stmt
        );
      if (dropFnMatch) {
        const schema = dropFnMatch[1] ? dropFnMatch[1].toLowerCase() : "public";
        if (schema === "public") {
          const fnName = normalizeSqlIdent(dropFnMatch[2]);
          if (dropFnMatch[3] === "(") {
            const openIdx = dropFnMatch[0].length - 1;
            const sig = parseSqlFunctionSignature(stmt, openIdx);
            if (sig) {
              definerFns.delete(`${fnName}/${sig.arity}`);
            }
          } else {
            for (const key of [...definerFns.keys()]) {
              if (key.startsWith(`${fnName}/`)) {
                definerFns.delete(key);
              }
            }
          }
        }
        continue;
      }

      // SG-08: CREATE POLICY / ALTER POLICY / DROP POLICY
      const rawStmt = raw.slice(startOffset, startOffset + stmt.length);
      const rawNoComments = stripSqlComments(rawStmt);

      const createPolicyMatch =
        /^\s*CREATE\s+POLICY\s+(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*))\s+ON\s+(?:"?[a-zA-Z_][a-zA-Z0-9_]*"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/i.exec(
          rawNoComments
        );
      if (createPolicyMatch) {
        const policyName = (createPolicyMatch[1] || createPolicyMatch[2]).toLowerCase();
        const tableName = normalizeSqlIdent(createPolicyMatch[3]);
        const policyKey = `${tableName}::${policyName}`;
        const isServiceRoleOnly = /\bTO\s+service_role(?=\s+(?:USING|WITH\s+CHECK)\b|\s*;|$)/i.test(
          stmt
        );
        if (isServiceRoleOnly) {
          serviceRoleOnlyPolicies.add(policyKey);
          violatingPolicies.delete(policyKey);
        } else {
          serviceRoleOnlyPolicies.delete(policyKey);
          if (/\b(?:USING|WITH\s+CHECK)\s*\(\s*true\s*\)/i.test(stmt)) {
            violatingPolicies.set(policyKey, {
              file: rel,
              line: stmtLine,
              message: `Wildcard RLS policy "${policyName}" on "${tableName}" permits USING/WITH CHECK (true) outside sole service_role scope`,
            });
          } else {
            violatingPolicies.delete(policyKey);
          }
        }
        continue;
      }

      const alterPolicyMatch =
        /^\s*ALTER\s+POLICY\s+(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*))\s+ON\s+(?:"?[a-zA-Z_][a-zA-Z0-9_]*"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/i.exec(
          rawNoComments
        );
      if (alterPolicyMatch) {
        const policyName = (alterPolicyMatch[1] || alterPolicyMatch[2]).toLowerCase();
        const tableName = normalizeSqlIdent(alterPolicyMatch[3]);
        const policyKey = `${tableName}::${policyName}`;
        const hasToClause = /\bTO\s+/i.test(stmt);
        const isSoleServiceRole = /\bTO\s+service_role(?=\s+(?:USING|WITH\s+CHECK)\b|\s*;|$)/i.test(
          stmt
        );
        if (hasToClause) {
          if (isSoleServiceRole) {
            serviceRoleOnlyPolicies.add(policyKey);
          } else {
            serviceRoleOnlyPolicies.delete(policyKey);
          }
        }
        const effectiveServiceRoleOnly = hasToClause
          ? isSoleServiceRole
          : serviceRoleOnlyPolicies.has(policyKey);
        if (/\b(?:USING|WITH\s+CHECK)\s*\(\s*true\s*\)/i.test(stmt) && !effectiveServiceRoleOnly) {
          violatingPolicies.set(policyKey, {
            file: rel,
            line: stmtLine,
            message: `ALTER POLICY "${policyName}" on "${tableName}" sets USING/WITH CHECK (true) outside sole service_role scope`,
          });
        } else if (effectiveServiceRoleOnly) {
          violatingPolicies.delete(policyKey);
        }
        continue;
      }

      const dropPolicyMatch =
        /^\s*DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*))\s+ON\s+(?:"?[a-zA-Z_][a-zA-Z0-9_]*"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/i.exec(
          rawNoComments
        );
      if (dropPolicyMatch) {
        const policyName = (dropPolicyMatch[1] || dropPolicyMatch[2]).toLowerCase();
        const tableName = normalizeSqlIdent(dropPolicyMatch[3]);
        const policyKey = `${tableName}::${policyName}`;
        serviceRoleOnlyPolicies.delete(policyKey);
        violatingPolicies.delete(policyKey);
      }
    }
  }

  for (const [sigKey, info] of definerFns.entries()) {
    if (!info.hasSearchPath) {
      errors.push({
        rule: "SG-07",
        file: info.file,
        line: info.line,
        message: `SECURITY DEFINER function "${sigKey}" lacks pinned SET search_path`,
        severity: "error",
      });
    }
  }

  for (const info of violatingPolicies.values()) {
    errors.push({
      rule: "SG-08",
      file: info.file,
      line: info.line,
      message: info.message,
      severity: "error",
    });
  }

  return { errors, warnings, filesScanned: sqlFiles.length };
}

/**
 * Checks `.npmrc` for active `ignore-scripts=true` and absence of `audit=false` / `ignore-scripts=false`.
 *
 * @param {string} repoRoot
 * @param {SecurityFinding[]} errors
 * @returns {number}
 */
function checkNpmrcSupplyChain(repoRoot, errors) {
  const npmrcPath = path.join(repoRoot, ".npmrc");
  if (!fs.existsSync(npmrcPath)) {
    errors.push({
      rule: "SG-09",
      file: ".npmrc",
      message: ".npmrc not found (must configure ignore-scripts=true)",
      severity: "error",
    });
    return 0;
  }

  const lines = fs.readFileSync(npmrcPath, "utf8").split(/\r?\n/);
  let hasIgnoreScriptsTrue = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = (lines[i] ?? "").trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith(";")) {
      continue;
    }
    if (/^ignore-scripts\s*=\s*true$/i.test(trimmed)) {
      hasIgnoreScriptsTrue = true;
    } else if (/^ignore-scripts\s*=\s*false$/i.test(trimmed)) {
      errors.push({
        rule: "SG-09",
        file: ".npmrc",
        line: i + 1,
        message: ".npmrc must not set ignore-scripts=false",
        severity: "error",
      });
    } else if (/^foreground-scripts\s*=\s*true$/i.test(trimmed)) {
      errors.push({
        rule: "SG-09",
        file: ".npmrc",
        line: i + 1,
        message: ".npmrc must not set foreground-scripts=true",
        severity: "error",
      });
    } else if (/^audit\s*=\s*false$/i.test(trimmed)) {
      errors.push({
        rule: "SG-09",
        file: ".npmrc",
        line: i + 1,
        message: ".npmrc must not disable npm audit (audit=false)",
        severity: "error",
      });
    }
  }

  if (!hasIgnoreScriptsTrue) {
    errors.push({
      rule: "SG-09",
      file: ".npmrc",
      message: ".npmrc must contain an active ignore-scripts=true directive",
      severity: "error",
    });
  }
  return 1;
}

const OPENGREP_ALLOWED_SEVERITIES = new Set(["INFO", "WARNING", "ERROR"]);
const CI_SEVERITY_TOKEN_RE = /(?<![\w-])--severity(?=$|[\s=\\#'"])/g;
const CI_SEVERITY_ARG_RE = /^(?:=|\s+)(?:"([^"\\]*)"|'([^']*)'|([^\s\\#'"]+))(?=$|[\s\\])/;

/**
 * Strips an unquoted YAML / POSIX-shell trailing `#` comment on a single line.
 * Tracks single/double quote state (and `\` escapes outside `'...'`) so `#` inside quotes
 * is preserved, and only truncates `#` outside quotes when at index 0 or preceded by whitespace
 * (preventing POSIX mid-word `--severity=ERROR#CRITICAL` from being truncated into `ERROR`).
 *
 * @param {string} line
 * @returns {string}
 */
function stripUnquotedInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let idx = 0; idx < line.length; idx++) {
    const ch = line[idx];
    if (ch === "\\" && !inSingle) {
      idx += 1;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (ch === "#" && !inSingle && !inDouble && (idx === 0 || /\s/.test(line[idx - 1] ?? ""))) {
      return line.slice(0, idx).trimEnd();
    }
  }
  return line;
}

/**
 * Checks `.github/workflows/ci.yml` for `--ignore-scripts=false` bypasses,
 * Opengrep v2.2.0 `--severity` enum compliance (`INFO | WARNING | ERROR`),
 * and verifies every remote `uses:` reference is pinned to a 40-char commit SHA.
 *
 * @param {string} repoRoot
 * @param {SecurityFinding[]} errors
 * @returns {number}
 */
function checkCiWorkflowSupplyChain(repoRoot, errors) {
  const ciPath = path.join(repoRoot, ".github", "workflows", "ci.yml");
  if (!fs.existsSync(ciPath)) {
    return 0;
  }

  const lines = fs.readFileSync(ciPath, "utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = (lines[i] ?? "").trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    if (/(?:--no-ignore-scripts|--foreground-scripts|--ignore-scripts\s*=\s*false)\b/i.test(trimmed)) {
      errors.push({
        rule: "SG-09",
        file: ".github/workflows/ci.yml",
        line: i + 1,
        message:
          "ci.yml must not bypass ignore-scripts via --ignore-scripts=false, --no-ignore-scripts, or --foreground-scripts",
        severity: "error",
      });
    }
    const codeWithoutComment = stripUnquotedInlineComment(trimmed);
    for (const match of codeWithoutComment.matchAll(CI_SEVERITY_TOKEN_RE)) {
      const matchIdx = match.index ?? 0;
      const tail = codeWithoutComment.slice(matchIdx + "--severity".length);
      const argMatch = CI_SEVERITY_ARG_RE.exec(tail);
      if (!argMatch) {
        errors.push({
          rule: "SG-09",
          file: ".github/workflows/ci.yml",
          line: i + 1,
          message:
            "Malformed or empty --severity argument in ci.yml (Opengrep v2.2.0 allows only INFO, WARNING, or ERROR)",
          severity: "error",
        });
        continue;
      }
      const value = argMatch[1] ?? argMatch[2] ?? argMatch[3] ?? "";
      if (!OPENGREP_ALLOWED_SEVERITIES.has(value)) {
        errors.push({
          rule: "SG-09",
          file: ".github/workflows/ci.yml",
          line: i + 1,
          message: `Unsupported --severity value "${value || "<empty>"}" in ci.yml (Opengrep v2.2.0 allows only INFO, WARNING, or ERROR)`,
          severity: "error",
        });
      }
    }
    const usesMatch = /(?:^|-\s+)uses:\s*['"]?([^'"\s#]+)['"]?/.exec(trimmed);
    if (usesMatch && usesMatch[1]) {
      const ref = usesMatch[1];
      if (!ref.startsWith("./") && !ref.startsWith("docker://") && !/@[0-9a-f]{40}\b/.test(ref)) {
        errors.push({
          rule: "SG-09",
          file: ".github/workflows/ci.yml",
          line: i + 1,
          message: `Action "${ref}" must be pinned to a 40-character commit SHA`,
          severity: "error",
        });
      }
    }
  }
  return 1;
}

/**
 * Verifies `package.json` `allowScripts`, `.npmrc`, `scripts["rebuild:allowed"]`,
 * and `.github/workflows/ci.yml` supply-chain integrity (SG-09).
 *
 * @param {string} repoRoot
 * @returns {GuardCheckResult}
 */
export function checkAllowScriptsIntegrity(repoRoot = REPO_ROOT) {
  const pkgPath = path.join(repoRoot, "package.json");
  /** @type {SecurityFinding[]} */
  const errors = [];
  let filesScanned = 0;

  filesScanned += checkNpmrcSupplyChain(repoRoot, errors);
  filesScanned += checkCiWorkflowSupplyChain(repoRoot, errors);

  if (!fs.existsSync(pkgPath)) {
    errors.push({
      rule: "SG-09",
      file: "package.json",
      message: "package.json not found",
      severity: "error",
    });
    return { errors, warnings: [], filesScanned };
  }

  filesScanned += 1;
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  } catch (err) {
    errors.push({
      rule: "SG-09",
      file: "package.json",
      message: `Failed to parse package.json: ${err instanceof Error ? err.message : "unknown error"}`,
      severity: "error",
    });
    return { errors, warnings: [], filesScanned };
  }

  const allowScripts =
    parsed && typeof parsed === "object" && "allowScripts" in parsed
      ? /** @type {{ allowScripts?: unknown }} */ (parsed).allowScripts
      : undefined;

  if (!allowScripts || typeof allowScripts !== "object" || Array.isArray(allowScripts)) {
    errors.push({
      rule: "SG-09",
      file: "package.json",
      message: "allowScripts must be a plain object allowlist",
      severity: "error",
    });
    return { errors, warnings: [], filesScanned };
  }

  /** @type {string[]} */
  const enabledPackages = [];
  let allowScriptsValid = true;
  for (const [pkg, val] of Object.entries(allowScripts)) {
    if (pkg.includes("*")) {
      allowScriptsValid = false;
      errors.push({
        rule: "SG-09",
        file: "package.json",
        message: `Wildcard key "${pkg}" is prohibited in allowScripts`,
        severity: "error",
      });
      continue;
    }
    if (typeof val !== "boolean") {
      allowScriptsValid = false;
      errors.push({
        rule: "SG-09",
        file: "package.json",
        message: `allowScripts["${pkg}"] must be a boolean`,
        severity: "error",
      });
      continue;
    }
    if (val === true) {
      if (!APPROVED_ALLOW_SCRIPTS.has(pkg)) {
        allowScriptsValid = false;
        errors.push({
          rule: "SG-09",
          file: "package.json",
          message: `Unapproved package "${pkg}" enabled in allowScripts`,
          severity: "error",
        });
      } else {
        enabledPackages.push(pkg);
      }
    }
  }

  if (allowScriptsValid) {
    const scripts =
      parsed && typeof parsed === "object" && "scripts" in parsed
        ? /** @type {{ scripts?: unknown }} */ (parsed).scripts
        : undefined;
    if (scripts && typeof scripts === "object" && !Array.isArray(scripts)) {
      for (const [scriptName, scriptVal] of Object.entries(
        /** @type {Record<string, unknown>} */ (scripts)
      )) {
        if (scriptName === "rebuild:allowed" || typeof scriptVal !== "string") continue;
        if (
          /(?:--no-ignore-scripts|--foreground-scripts|--ignore-scripts\s*=\s*false)\b/i.test(
            scriptVal
          )
        ) {
          errors.push({
            rule: "SG-09",
            file: "package.json",
            message: `scripts["${scriptName}"] must not bypass ignore-scripts via --no-ignore-scripts, --foreground-scripts, or --ignore-scripts=false`,
            severity: "error",
          });
        }
      }
    }
    const rebuildScript =
      scripts &&
      typeof scripts === "object" &&
      !Array.isArray(scripts) &&
      "rebuild:allowed" in scripts &&
      typeof /** @type {Record<string, unknown>} */ (scripts)["rebuild:allowed"] === "string"
        ? /** @type {Record<string, string>} */ (scripts)["rebuild:allowed"].trim()
        : undefined;

    if (!rebuildScript) {
      errors.push({
        rule: "SG-09",
        file: "package.json",
        message: 'scripts["rebuild:allowed"] is required to rebuild approved allowScripts packages',
        severity: "error",
      });
    } else {
      const rebuildMatch = /^npm\s+rebuild\s+(.+?)\s+--ignore-scripts=false$/.exec(rebuildScript);
      if (!rebuildMatch || !rebuildMatch[1] || /[;&|<>`$()]/.test(rebuildScript)) {
        errors.push({
          rule: "SG-09",
          file: "package.json",
          message:
            'scripts["rebuild:allowed"] must run "npm rebuild <packages> --ignore-scripts=false" without shell operators or extra flags',
          severity: "error",
        });
      } else {
        const scriptPackages = rebuildMatch[1].trim().split(/\s+/);
        const hasUnsafeToken = scriptPackages.some(
          (tok) => !tok || tok.startsWith("-") || !/^[A-Za-z0-9@._/-]+$/.test(tok)
        );
        const expectedSorted = [...enabledPackages].sort();
        const actualSorted = [...new Set(scriptPackages)].sort();
        const matchesExact =
          !hasUnsafeToken &&
          scriptPackages.length === actualSorted.length &&
          actualSorted.length === expectedSorted.length &&
          actualSorted.every((pkg, idx) => pkg === expectedSorted[idx]);

        if (!matchesExact) {
          errors.push({
            rule: "SG-09",
            file: "package.json",
            message:
              'scripts["rebuild:allowed"] packages must match package.json allowScripts entries enabled as true',
            severity: "error",
          });
        }
      }
    }
  }

  return { errors, warnings: [], filesScanned };
}

/**
 * Scans built client assets under `.next/static/` for secret/server leaks (SG-10)
 * and JS chunk size budgets under `.next/static/chunks/` (SG-11).
 *
 * @param {string} repoRoot
 * @param {{ warnBytes?: number, maxBytes?: number }} [options]
 * @returns {GuardCheckResult & { totalChunkBytes: number, topChunks: BundleChunkInfo[] }}
 */
export function checkBundleSecurity(repoRoot = REPO_ROOT, options = {}) {
  const warnBytes = options.warnBytes ?? BUNDLE_CHUNK_WARN_BYTES;
  const maxBytes = options.maxBytes ?? BUNDLE_CHUNK_MAX_BYTES;
  const staticDir = path.join(repoRoot, ".next", "static");

  /** @type {SecurityFinding[]} */
  const errors = [];
  /** @type {SecurityFinding[]} */
  const warnings = [];

  if (!fs.existsSync(staticDir)) {
    errors.push({
      rule: "SG-10",
      file: ".next/static",
      message: "Missing .next/static directory (run npm run build before --check-bundle)",
      severity: "error",
    });
    return { errors, warnings, filesScanned: 0, totalChunkBytes: 0, topChunks: [] };
  }

  const staticFiles = walkFiles(staticDir, (_full, name) => BUNDLE_SCAN_EXT_RE.test(name));
  const hasJsAsset = staticFiles.some((f) => /\.js$/i.test(f));
  if (!hasJsAsset) {
    errors.push({
      rule: "SG-10",
      file: ".next/static",
      message: "No .js assets found under .next/static (incomplete build)",
      severity: "error",
    });
    return { errors, warnings, filesScanned: staticFiles.length, totalChunkBytes: 0, topChunks: [] };
  }

  for (const absPath of staticFiles) {
    const rel = toRelPosix(repoRoot, absPath);
    const content = fs.readFileSync(absPath, "utf8");

    for (const id of BUNDLE_SERVER_IDENTIFIERS) {
      if (id.regex.test(content)) {
        errors.push({
          rule: "SG-10",
          file: rel,
          message: `Server-only/secret identifier "${id.name}" leaked into client bundle`,
          severity: "error",
        });
      }
    }

    for (const pat of SECRET_PATTERNS) {
      pat.regex.lastIndex = 0;
      if (pat.regex.test(content)) {
        errors.push({
          rule: "SG-10",
          file: rel,
          message: `Hardcoded ${pat.name} leaked into client bundle (value redacted)`,
          severity: "error",
        });
      }
    }
  }

  const chunksDir = path.join(staticDir, "chunks");
  const chunkFiles = walkFiles(chunksDir, (_full, name) => /\.js$/i.test(name));
  /** @type {BundleChunkInfo[]} */
  const chunks = [];
  let totalChunkBytes = 0;

  for (const absPath of chunkFiles) {
    const bytes = fs.statSync(absPath).size;
    const rel = toRelPosix(repoRoot, absPath);
    totalChunkBytes += bytes;
    chunks.push({ file: rel, bytes });

    const kb = (bytes / 1024).toFixed(1);
    if (bytes > maxBytes) {
      errors.push({
        rule: "SG-11",
        file: rel,
        message: `JS chunk size ${kb} KB exceeds hard ceiling ${(maxBytes / 1024).toFixed(0)} KB`,
        severity: "error",
      });
    } else if (bytes > warnBytes) {
      warnings.push({
        rule: "SG-11",
        file: rel,
        message: `JS chunk size ${kb} KB exceeds advisory threshold ${(warnBytes / 1024).toFixed(0)} KB`,
        severity: "warn",
      });
    }
  }

  chunks.sort((a, b) => b.bytes - a.bytes);
  return {
    errors,
    warnings,
    filesScanned: staticFiles.length,
    totalChunkBytes,
    topChunks: chunks.slice(0, 5),
  };
}

/**
 * Runs all requested Vikini security guards and returns a structured report + exit code.
 *
 * @param {string} [repoRoot]
 * @param {{ checkBundle?: boolean, warnBytes?: number, maxBytes?: number }} [options]
 * @returns {{
 *   exitCode: 0 | 1,
 *   errors: SecurityFinding[],
 *   warnings: SecurityFinding[],
 *   summary: {
 *     staticFiles: number,
 *     migrations: number,
 *     bundleFiles: number,
 *     totalChunkBytes: number,
 *     topChunks: BundleChunkInfo[],
 *   }
 * }}
 */
export function runSecurityGuards(repoRoot = REPO_ROOT, options = {}) {
  const staticRes = checkStaticSourceSecurity(repoRoot);
  const migRes = checkMigrationSecurity(repoRoot);
  const allowRes = checkAllowScriptsIntegrity(repoRoot);

  /** @type {SecurityFinding[]} */
  const errors = [...staticRes.errors, ...migRes.errors, ...allowRes.errors];
  /** @type {SecurityFinding[]} */
  const warnings = [...staticRes.warnings, ...migRes.warnings, ...allowRes.warnings];

  let bundleFiles = 0;
  let totalChunkBytes = 0;
  /** @type {BundleChunkInfo[]} */
  let topChunks = [];

  if (options.checkBundle) {
    const bundleRes = checkBundleSecurity(repoRoot, {
      warnBytes: options.warnBytes,
      maxBytes: options.maxBytes,
    });
    errors.push(...bundleRes.errors);
    warnings.push(...bundleRes.warnings);
    bundleFiles = bundleRes.filesScanned;
    totalChunkBytes = bundleRes.totalChunkBytes;
    topChunks = bundleRes.topChunks;
  }

  return {
    exitCode: errors.length > 0 ? 1 : 0,
    errors,
    warnings,
    summary: {
      staticFiles: staticRes.filesScanned,
      migrations: migRes.filesScanned,
      bundleFiles,
      totalChunkBytes,
      topChunks,
    },
  };
}

function isMainModule() {
  if (typeof process.argv[1] !== "string" || !process.argv[1]) return false;
  const entry = path.resolve(process.argv[1]);
  const self = fileURLToPath(import.meta.url);
  return process.platform === "win32" ? entry.toLowerCase() === self.toLowerCase() : entry === self;
}

function runCli() {
  const checkBundle = process.argv.includes("--check-bundle");
  const result = runSecurityGuards(process.cwd(), { checkBundle });

  console.log("==================================================");
  console.log(" Vikini Deterministic Security Guards (SG-01..11) ");
  console.log("==================================================");
  console.log(
    `Scanned: ${result.summary.staticFiles} src files, ${result.summary.migrations} migrations` +
      (checkBundle ? `, ${result.summary.bundleFiles} bundle assets` : "")
  );

  if (checkBundle && result.summary.topChunks.length > 0) {
    console.log(
      `Client JS chunks total: ${(result.summary.totalChunkBytes / 1024).toFixed(1)} KB (top ${result.summary.topChunks.length}):`
    );
    for (const c of result.summary.topChunks) {
      console.log(`  - ${(c.bytes / 1024).toFixed(1)} KB  ${c.file}`);
    }
  }

  for (const w of result.warnings) {
    console.warn(`[WARN] ${w.rule} ${w.file}${w.line ? `:${w.line}` : ""} — ${w.message}`);
  }

  if (result.errors.length > 0) {
    for (const e of result.errors) {
      console.error(`[FAIL] ${e.rule} ${e.file}${e.line ? `:${e.line}` : ""} — ${e.message}`);
    }
    console.error(
      `SECURITY_GUARDS: FAIL (${result.errors.length} errors, ${result.warnings.length} warnings)`
    );
    process.exit(1);
  }

  console.log(
    `SECURITY_GUARDS: PASS (0 errors, ${result.warnings.length} warnings)`
  );
}

if (isMainModule()) {
  runCli();
}
