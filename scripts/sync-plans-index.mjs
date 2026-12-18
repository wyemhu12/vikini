// @ts-check
/* global Buffer, process, console */
/**
 * Archives completed/historical implementation plans from `docs/plans/` into
 * `docs/plans/archive/YYYY-MM/` using pure `node:fs` operations (zero git mutating)
 * and regenerates `docs/plans/INDEX.md`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATED_PLAN_RE = /^(\d{4}-\d{2}-\d{2})-.+\.md$/i;
const MAX_METADATA_BYTES = 4096;

/**
 * Escapes table pipes, square brackets, and newlines so H1 titles inside
 * `docs/plans/INDEX.md` never break Markdown tables or `verify-docs.mjs` link regex.
 *
 * @param {string} value
 * @returns {string}
 */
export function escapeMarkdownTableCell(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r?\n/g, " ")
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    .replace(/\|/g, "\\|")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Reads the leading 4 KB (<= 30 lines) of a plan file to extract date, month, title, and status.
 *
 * @param {string} absPath
 * @param {string} relPath
 * @returns {{ date: string, month: string, title: string, status: string, relPath: string, filename: string }}
 */
export function parsePlanMetadata(absPath, relPath) {
  const filename = path.basename(absPath);
  const dateMatch = filename.match(DATED_PLAN_RE);
  const date = dateMatch ? dateMatch[1] : "0000-00-00";
  const month = dateMatch ? date.slice(0, 7) : "unknown";

  let headText = "";
  const fd = fs.openSync(absPath, "r");
  try {
    const buffer = Buffer.alloc(MAX_METADATA_BYTES);
    const bytesRead = fs.readSync(fd, buffer, 0, MAX_METADATA_BYTES, 0);
    headText = buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    fs.closeSync(fd);
  }

  const lines = headText.split(/\r?\n/).slice(0, 30);
  let rawTitle = filename.replace(/\.md$/i, "");
  let rawStatus = "Unspecified";

  for (const line of lines) {
    const h1Match = line.match(/^#\s+(.+?)\s*$/);
    if (h1Match && rawTitle === filename.replace(/\.md$/i, "")) {
      rawTitle = h1Match[1];
      continue;
    }
    const statusMatch = line.match(/^(?:-\s*)?\*\*(?:Status|Trạng thái)\*\*:\s*(.+?)\s*$/i);
    if (statusMatch) {
      rawStatus = statusMatch[1];
    }
  }

  return {
    date,
    month,
    title: escapeMarkdownTableCell(rawTitle),
    status: escapeMarkdownTableCell(rawStatus),
    relPath: relPath.replace(/\\/g, "/"),
    filename,
  };
}

/**
 * Moves dated plan files from root `docs/plans/` into `docs/plans/archive/YYYY-MM/`.
 * Throws `ARCHIVE_COLLISION` if destination already exists with differing contents.
 *
 * @param {string} repoRoot
 * @param {{ keep?: string[], dryRun?: boolean }} [options]
 * @returns {{ moved: string[], skipped: string[] }}
 */
export function archiveRootPlans(repoRoot, options = {}) {
  const plansDir = path.join(repoRoot, "docs", "plans");
  if (!fs.existsSync(plansDir)) {
    return { moved: [], skipped: [] };
  }

  const keepSet = new Set(
    (options.keep ?? []).map((name) => path.basename(name).trim().toLowerCase()).filter(Boolean)
  );
  const dryRun = Boolean(options.dryRun);

  /** @type {string[]} */
  const moved = [];
  /** @type {string[]} */
  const skipped = [];

  const entries = fs.readdirSync(plansDir).sort((a, b) => a.localeCompare(b));
  for (const filename of entries) {
    const lower = filename.toLowerCase();
    if (lower === "readme.md" || lower === "index.md") {
      skipped.push(filename);
      continue;
    }
    const match = filename.match(DATED_PLAN_RE);
    if (!match) continue;

    const srcPath = path.join(plansDir, filename);
    if (!fs.statSync(srcPath).isFile()) continue;

    if (keepSet.has(lower)) {
      skipped.push(filename);
      continue;
    }

    const month = match[1].slice(0, 7);
    const destDir = path.join(plansDir, "archive", month);
    const destPath = path.join(destDir, filename);

    if (fs.existsSync(destPath)) {
      const srcBuf = fs.readFileSync(srcPath);
      const dstBuf = fs.readFileSync(destPath);
      if (!srcBuf.equals(dstBuf)) {
        throw new Error(`ARCHIVE_COLLISION: destination differs for ${destPath}`);
      }
      if (!dryRun) {
        fs.unlinkSync(srcPath);
      }
      moved.push(`archive/${month}/${filename}`);
      continue;
    }

    if (!dryRun) {
      fs.mkdirSync(destDir, { recursive: true });
      fs.renameSync(srcPath, destPath);
    }
    moved.push(`archive/${month}/${filename}`);
  }

  return { moved, skipped };
}

/**
 * Collects plan metadata entries from a directory of `.md` files.
 *
 * @param {string} dirAbs
 * @param {string} relPrefix
 * @returns {Array<{ date: string, month: string, title: string, status: string, relPath: string, filename: string }>}
 */
function collectPlansFromDir(dirAbs, relPrefix) {
  if (!fs.existsSync(dirAbs)) return [];
  /** @type {Array<{ date: string, month: string, title: string, status: string, relPath: string, filename: string }>} */
  const items = [];
  for (const entry of fs.readdirSync(dirAbs)) {
    const lower = entry.toLowerCase();
    if (!lower.endsWith(".md") || lower === "readme.md" || lower === "index.md") {
      continue;
    }
    const absPath = path.join(dirAbs, entry);
    if (!fs.statSync(absPath).isFile()) continue;
    items.push(parsePlanMetadata(absPath, `${relPrefix}/${entry}`));
  }
  return items;
}

/**
 * Generates the Markdown contents of `docs/plans/INDEX.md` from current active, root, and archived plans.
 *
 * @param {string} repoRoot
 * @returns {string}
 */
export function generatePlansIndexMarkdown(repoRoot) {
  const plansDir = path.join(repoRoot, "docs", "plans");
  const activeItems = collectPlansFromDir(path.join(plansDir, "active"), "./active");
  const rootItems = collectPlansFromDir(plansDir, ".");

  const archiveDir = path.join(plansDir, "archive");
  /** @type {Array<{ date: string, month: string, title: string, status: string, relPath: string, filename: string }>} */
  const archivedItems = [...collectPlansFromDir(archiveDir, "./archive")];

  if (fs.existsSync(archiveDir)) {
    for (const sub of fs.readdirSync(archiveDir)) {
      const subAbs = path.join(archiveDir, sub);
      if (fs.statSync(subAbs).isDirectory()) {
        archivedItems.push(...collectPlansFromDir(subAbs, `./archive/${sub}`));
      }
    }
  }

  const byNewest = (
    /** @type {{ date: string, filename: string }} */ a,
    /** @type {{ date: string, filename: string }} */ b
  ) => b.date.localeCompare(a.date) || a.filename.localeCompare(b.filename);

  const liveItems = [...activeItems, ...rootItems].sort(byNewest);
  archivedItems.sort(byNewest);

  /** @type {Map<string, number>} */
  const monthCounts = new Map();
  for (const item of archivedItems) {
    monthCounts.set(item.month, (monthCounts.get(item.month) ?? 0) + 1);
  }
  const sortedMonths = Array.from(monthCounts.entries()).sort((a, b) => b[0].localeCompare(a[0]));

  const lines = [
    "# Implementation Plans Index",
    "",
    "> Tự động sinh bởi `scripts/sync-plans-index.mjs` (không sửa tay).",
    "",
    `- **Active / Root Plans**: ${liveItems.length}`,
    `- **Archived Plans**: ${archivedItems.length}`,
    "",
    "## Active & Root Plans",
    "",
    "| Ngày | Kế Hoạch | Trạng Thái | Vị Trí |",
    "| :--- | :--- | :--- | :--- |",
  ];

  if (liveItems.length === 0) {
    lines.push("| — | *(Không có kế hoạch đang mở)* | — | — |");
  } else {
    for (const item of liveItems) {
      lines.push(
        `| ${item.date} | [${item.title}](${item.relPath}) | \`${item.status}\` | \`${item.relPath}\` |`
      );
    }
  }

  lines.push(
    "",
    "## Archive Summary (By Month)",
    "",
    "| Tháng | Số Lượng | Thư Mục |",
    "| :--- | ---: | :--- |"
  );

  if (sortedMonths.length === 0) {
    lines.push("| — | 0 | — |");
  } else {
    for (const [month, count] of sortedMonths) {
      lines.push(`| ${month} | ${count} | \`./archive/${month}/\` |`);
    }
  }

  lines.push("", "## Archived Plans", "", "| Ngày | Kế Hoạch | Trạng Thái |", "| :--- | :--- | :--- |");
  if (archivedItems.length === 0) {
    lines.push("| — | *(Chưa có kế hoạch lưu trữ)* | — |");
  } else {
    for (const item of archivedItems) {
      lines.push(`| ${item.date} | [${item.title}](${item.relPath}) | \`${item.status}\` |`);
    }
  }

  lines.push("");
  return lines.join("\n");
}

/**
 * Optionally archives root plans and writes `docs/plans/INDEX.md`.
 *
 * @param {string} repoRoot
 * @param {{ archive?: boolean, keep?: string[], dryRun?: boolean }} [options]
 * @returns {{ archived: { moved: string[], skipped: string[] }, indexPath: string, markdown: string }}
 */
export function syncPlansIndex(repoRoot, options = {}) {
  const archived = options.archive
    ? archiveRootPlans(repoRoot, { keep: options.keep, dryRun: options.dryRun })
    : { moved: [], skipped: [] };
  const markdown = generatePlansIndexMarkdown(repoRoot);
  const indexPath = path.join(repoRoot, "docs", "plans", "INDEX.md");
  if (!options.dryRun) {
    fs.mkdirSync(path.dirname(indexPath), { recursive: true });
    fs.writeFileSync(indexPath, markdown, "utf8");
  }
  return { archived, indexPath, markdown };
}

/**
 * Checks whether this module was executed directly from the CLI (case-insensitive on Windows).
 *
 * @returns {boolean}
 */
function isMainModule() {
  if (typeof process.argv[1] !== "string" || !process.argv[1]) {
    return false;
  }
  const entry = path.resolve(process.argv[1]);
  const self = fileURLToPath(import.meta.url);
  return process.platform === "win32" ? entry.toLowerCase() === self.toLowerCase() : entry === self;
}

/**
 * Parses CLI flags (`--archive`, `--dry-run`, `--keep <file>`).
 *
 * @param {string[]} argv
 */
function parseCliArgs(argv) {
  let archive = false;
  let dryRun = false;
  /** @type {string[]} */
  const keep = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--archive") {
      archive = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--keep" && argv[i + 1]) {
      keep.push(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith("--keep=")) {
      keep.push(arg.slice("--keep=".length));
    }
  }
  return { archive, dryRun, keep };
}

if (isMainModule()) {
  const opts = parseCliArgs(process.argv.slice(2));
  const res = syncPlansIndex(process.cwd(), opts);
  console.log(
    `SYNC_PLANS_INDEX: moved=${res.archived.moved.length}, skipped=${res.archived.skipped.length}, dryRun=${Boolean(opts.dryRun)}`
  );
}
