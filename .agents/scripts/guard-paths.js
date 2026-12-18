// @ts-check
/**
 * Path normalisation, symlink canonicalization, and secret-path detection helpers
 * for Code Freeze Guard and governance verification scripts.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Repo root, derived from this file's location (.agents/scripts/guard-paths.js -> repo root). */
export const REPO_ROOT = path.resolve(fileURLToPath(import.meta.url), "..", "..", "..");

/** Windows path separator, built without a literal escape so the source stays lexer-safe. */
export const WINDOWS_SEPARATOR = String.fromCharCode(92);

const MAX_SYMLINK_DEPTH = 10;

/**
 * Rewrites Windows separators as POSIX ones.
 *
 * @param {string} value
 * @returns {string}
 */
export function toPosix(value) {
  return value.split(WINDOWS_SEPARATOR).join("/");
}

/**
 * Normalises a path string to POSIX lower-case for case-insensitive NTFS comparisons.
 *
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function normalizeForCompare(value) {
  if (typeof value !== "string") return "";
  return toPosix(value).trim().toLowerCase();
}

/**
 * Canonicalized repo root (resolves symlinks/junctions on parent folders).
 */
export const REPO_ROOT_REAL = (() => {
  try {
    return fs.realpathSync(REPO_ROOT);
  } catch {
    return REPO_ROOT;
  }
})();

/**
 * Checks whether `candidate` resides inside (or equals) `root` using case-insensitive POSIX comparison.
 *
 * @param {string} candidate
 * @param {string} root
 * @returns {boolean}
 */
function isWithinCanonicalRoot(candidate, root) {
  const c = normalizeForCompare(candidate).replace(/\/+$/, "");
  const r = normalizeForCompare(root).replace(/\/+$/, "");
  if (!c || !r) return false;
  return c === r || c.startsWith(`${r}/`);
}

/**
 * Expands leading `~/` or `~\` to `os.homedir()` and resolves relative to `baseDir`.
 *
 * @param {string} rawPath
 * @param {string} [baseDir]
 * @returns {string | null}
 */
function expandAndResolve(rawPath, baseDir = REPO_ROOT) {
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith(`~${WINDOWS_SEPARATOR}`)) {
    return path.resolve(os.homedir(), toPosix(trimmed.slice(2)));
  }
  return path.resolve(baseDir, toPosix(trimmed));
}

/**
 * Resolves symlinks, Windows NTFS junctions, and dangling/broken symlinks up to MAX_SYMLINK_DEPTH.
 * Returns `{ canonical, errorCode }` so callers can distinguish symlink loops from Windows EINVAL revspecs.
 *
 * @param {string} absPath
 * @param {number} [depth]
 * @returns {{ canonical: string | null, errorCode: string | null }}
 */
function resolveCanonicalFromAbs(absPath, depth = 0) {
  if (depth > MAX_SYMLINK_DEPTH) {
    return { canonical: null, errorCode: "ELOOP" };
  }

  try {
    return { canonical: fs.realpathSync(absPath), errorCode: null };
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code === "EINVAL" || code === "ENAMETOOLONG") {
      return { canonical: null, errorCode: code };
    }
    if (code === "ELOOP") {
      return { canonical: null, errorCode: "ELOOP" };
    }
    if (code !== "ENOENT" && code !== "ENOTDIR") {
      return { canonical: null, errorCode: code || "UNKNOWN" };
    }
  }

  /** @type {string[]} */
  const pending = [];
  let cur = absPath;

  while (true) {
    try {
      const stat = fs.lstatSync(cur);
      if (stat.isSymbolicLink()) {
        const linkTarget = fs.readlinkSync(cur);
        const nextBase = path.resolve(path.dirname(cur), linkTarget);
        const nextAbs = pending.length > 0 ? path.join(nextBase, ...pending) : nextBase;
        return resolveCanonicalFromAbs(nextAbs, depth + 1);
      }
      const realAncestor = fs.realpathSync(cur);
      const combined = pending.length > 0 ? path.join(realAncestor, ...pending) : realAncestor;
      return { canonical: combined, errorCode: null };
    } catch (err) {
      const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
      if (code === "EINVAL" || code === "ENAMETOOLONG") {
        return { canonical: null, errorCode: code };
      }
      if (code === "ELOOP") {
        return { canonical: null, errorCode: "ELOOP" };
      }
      if (code !== "ENOENT" && code !== "ENOTDIR") {
        return { canonical: null, errorCode: code || "UNKNOWN" };
      }
      const parent = path.dirname(cur);
      if (parent === cur) {
        return { canonical: absPath, errorCode: null };
      }
      pending.unshift(path.basename(cur));
      cur = parent;
    }
  }
}

/**
 * Canonicalizes paths via `fs.realpathSync()`; when `ENOENT` occurs on a segment,
 * probes `fs.lstatSync(cur).isSymbolicLink()` + `fs.readlinkSync(cur)` (`maxDepth=10`)
 * to resolve dangling/broken symlinks and prevent outside-repo or secret escapes.
 * Safely catches Windows `EINVAL`/`ENAMETOOLONG` (e.g. git revspec `HEAD:.env.local`).
 *
 * @param {string | undefined} rawPath
 * @param {string} [baseDir]
 * @returns {string | null}
 */
export function resolveCanonicalPath(rawPath, baseDir = REPO_ROOT) {
  if (typeof rawPath !== "string") return null;
  const abs = expandAndResolve(rawPath, baseDir);
  if (!abs) return null;
  return resolveCanonicalFromAbs(abs).canonical;
}

/**
 * Inspects a target path with full symlink/junction/dangling-symlink resolution.
 *
 * @param {string | undefined} rawPath
 * @param {string} [rootDir]
 * @returns {{ absolute: string, canonical: string, withinRepo: boolean, isSymlinkEscape: boolean, repoRelative: string | null } | null}
 */
export function inspectTargetPath(rawPath, rootDir = REPO_ROOT) {
  if (typeof rawPath !== "string") return null;
  const absolute = expandAndResolve(rawPath, rootDir);
  if (!absolute) return null;

  const rootReal =
    rootDir === REPO_ROOT ? REPO_ROOT_REAL : (resolveCanonicalPath(rootDir, rootDir) ?? rootDir);
  const { canonical, errorCode } = resolveCanonicalFromAbs(absolute);

  if (errorCode === "ELOOP") {
    return {
      absolute,
      canonical: absolute,
      withinRepo: false,
      isSymlinkEscape: true,
      repoRelative: null,
    };
  }

  const effectiveCanonical = canonical ?? absolute;
  const withinRepo = isWithinCanonicalRoot(effectiveCanonical, rootReal);
  const rawWithinRoot =
    isWithinCanonicalRoot(absolute, rootDir) || isWithinCanonicalRoot(absolute, rootReal);
  const isSymlinkEscape = !withinRepo && rawWithinRoot;

  if (!withinRepo) {
    return {
      absolute,
      canonical: effectiveCanonical,
      withinRepo: false,
      isSymlinkEscape,
      repoRelative: null,
    };
  }

  const normCanon = toPosix(effectiveCanonical);
  const normRoot = toPosix(rootReal).replace(/\/+$/, "");
  const repoRelative =
    normCanon.length <= normRoot.length ? null : normCanon.slice(normRoot.length + 1);

  return {
    absolute,
    canonical: effectiveCanonical,
    withinRepo: true,
    isSymlinkEscape: false,
    repoRelative: repoRelative && repoRelative.length > 0 ? repoRelative : null,
  };
}

/**
 * Normalises a tool-supplied path to a repo-relative POSIX path.
 * Resolves symlinks, Windows junctions, and dangling symlinks so outside-repo
 * targets return `null`.
 *
 * @param {string | undefined} targetFile
 * @returns {string | null} repo-relative path, or null when outside the repo
 */
export function toRepoRelative(targetFile) {
  const inspected = inspectTargetPath(targetFile);
  return inspected ? inspected.repoRelative : null;
}

/**
 * Pattern matching any path segment that targets a `.env*` secret file or glob pattern.
 * Matches `.env`, `.env.local`, `.ENV.production`, `.env*`, `.env_test`, `.en[v]`, `.en?`, etc.,
 * while allowing `env.ts`, `environment.md`, `envConfig.ts`.
 */
const ENV_SEGMENT_PATTERN = /^\.env(?:$|[.\-_*?\[])|^\.en(?:\[[^\]]*\]|\?)/i;

const SECRET_FILENAME_PATTERNS = [
  ENV_SEGMENT_PATTERN,
  /\.(?:pem|key|p12|pfx)$/i,
  /^\.npmrc(?:\..*)?$/i,
  /^service-account.*\.json$/i,
];

const SECRET_DIR_SEGMENTS = new Set([".ssh", ".aws", ".supabase", ".kube"]);

/**
 * Strips outer quotes and trailing NTFS dots/spaces per segment for secret matching.
 *
 * @param {string} raw
 * @returns {string[]}
 */
function extractNormalizedSegments(raw) {
  const posix = toPosix(raw);
  return posix
    .split(/[/:]+/)
    .map((segment) => segment.replace(/[. ]+$/, ""))
    .filter(Boolean);
}

/**
 * Determines whether a file path, git `<rev>:<path>` spec, or glob pattern
 * targets a `.env*` secret file (including via symlinks).
 *
 * @param {string | null | undefined} rawPath
 * @returns {boolean}
 */
export function isEnvSecretPath(rawPath) {
  if (typeof rawPath !== "string") return false;
  const trimmed = rawPath.trim().replace(/^['"]+|['"]+$/g, "");
  if (!trimmed) return false;

  for (const segment of extractNormalizedSegments(trimmed)) {
    if (ENV_SEGMENT_PATTERN.test(segment)) {
      return true;
    }
  }

  const canonical = resolveCanonicalPath(trimmed);
  if (canonical) {
    for (const segment of extractNormalizedSegments(canonical)) {
      if (ENV_SEGMENT_PATTERN.test(segment)) {
        return true;
      }
    }
  }

  const rel = toRepoRelative(trimmed);
  if (rel !== null) {
    for (const segment of extractNormalizedSegments(rel)) {
      if (ENV_SEGMENT_PATTERN.test(segment)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Checks whether any segment in a string matches expanded secret paths
 * (`.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `.npmrc`, `service-account*.json`,
 * or `~/.ssh`, `~/.aws`, `~/.supabase`, `~/.kube`).
 *
 * @param {string} value
 * @returns {boolean}
 */
function matchesSecretSegments(value) {
  const segments = extractNormalizedSegments(value);
  for (const segment of segments) {
    const lower = segment.toLowerCase();
    if (SECRET_DIR_SEGMENTS.has(lower)) {
      return true;
    }
    for (const pattern of SECRET_FILENAME_PATTERNS) {
      if (pattern.test(segment)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Determines whether a path, git revspec, or glob targets any secret file or credential store.
 *
 * @param {string | null | undefined} rawPath
 * @returns {boolean}
 */
export function isSecretPath(rawPath) {
  if (typeof rawPath !== "string") return false;
  const trimmed = rawPath.trim().replace(/^['"]+|['"]+$/g, "");
  if (!trimmed) return false;

  if (matchesSecretSegments(trimmed)) {
    return true;
  }

  const canonical = resolveCanonicalPath(trimmed);
  if (canonical && matchesSecretSegments(canonical)) {
    return true;
  }

  const rel = toRepoRelative(trimmed);
  if (rel !== null && matchesSecretSegments(rel)) {
    return true;
  }

  return false;
}

/**
 * Determines whether a repo-relative path belongs to auth, proxy, or middleware surfaces.
 *
 * @param {string | null | undefined} relative
 * @returns {boolean}
 */
export function isSensitiveAuthOrProxyFile(relative) {
  const norm = normalizeForCompare(relative);
  if (!norm) return false;
  if (norm === "src/proxy.ts" || norm === "src/middleware.ts") {
    return true;
  }
  if (norm.startsWith("src/app/api/auth/")) {
    return true;
  }
  if (norm.startsWith("src/lib/core/auth")) {
    return true;
  }
  if (norm.startsWith("src/lib/features/auth/")) {
    return true;
  }
  return false;
}
