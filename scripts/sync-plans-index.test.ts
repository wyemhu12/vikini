import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  archiveRootPlans,
  escapeMarkdownTableCell,
  generatePlansIndexMarkdown,
  parsePlanMetadata,
  syncPlansIndex,
} from "./sync-plans-index.mjs";

const REPO_ROOT = process.cwd();
const SCRIPT_ABS = path.join(REPO_ROOT, "scripts", "sync-plans-index.mjs");
const tmpDirs: string[] = [];

function createTmpRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vikini-sync-plans-"));
  tmpDirs.push(dir);
  return dir;
}

function writeFile(root: string, rel: string, content: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, "utf8");
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("scripts/sync-plans-index.mjs (SP-01..SP-04)", () => {
  it("SP-01: archives historical root plans into archive/YYYY-MM/ while keeping --keep files untouched", () => {
    const root = createTmpRepo();
    writeFile(root, "docs/plans/2026-10-24-old.md", "# Old Plan\n- **Status**: Completed\n");
    writeFile(root, "docs/plans/2026-12-18-active.md", "# Active Plan\n- **Status**: Approved\n");
    writeFile(root, "docs/plans/README.md", "# Readme\n");

    const res = syncPlansIndex(root, {
      archive: true,
      keep: ["2026-12-18-active.md"],
    });

    expect(res.archived.moved).toEqual(["archive/2026-10/2026-10-24-old.md"]);
    expect(fs.existsSync(path.join(root, "docs/plans/archive/2026-10/2026-10-24-old.md"))).toBe(
      true
    );
    expect(fs.existsSync(path.join(root, "docs/plans/2026-10-24-old.md"))).toBe(false);
    expect(fs.existsSync(path.join(root, "docs/plans/2026-12-18-active.md"))).toBe(true);
    expect(fs.existsSync(path.join(root, "docs/plans/README.md"))).toBe(true);
    expect(fs.existsSync(path.join(root, "docs/plans/INDEX.md"))).toBe(true);

    // Idempotent re-run succeeds without error
    const rerun = syncPlansIndex(root, {
      archive: true,
      keep: ["2026-12-18-active.md"],
    });
    expect(rerun.archived.moved).toEqual([]);
  });

  it("SP-02: throws ARCHIVE_COLLISION when destination exists with differing content and respects dryRun", () => {
    const root = createTmpRepo();
    writeFile(root, "docs/plans/2026-11-01-dup.md", "# Version A\n");
    writeFile(root, "docs/plans/archive/2026-11/2026-11-01-dup.md", "# Version B\n");

    expect(() => archiveRootPlans(root)).toThrow(/ARCHIVE_COLLISION/);

    const dryRoot = createTmpRepo();
    writeFile(dryRoot, "docs/plans/2026-11-01-x.md", "# Dry Plan\n- **Status**: Completed\n");
    const dryRes = syncPlansIndex(dryRoot, { archive: true, dryRun: true });
    expect(dryRes.archived.moved).toEqual(["archive/2026-11/2026-11-01-x.md"]);
    expect(fs.existsSync(path.join(dryRoot, "docs/plans/2026-11-01-x.md"))).toBe(true);
    expect(fs.existsSync(path.join(dryRoot, "docs/plans/INDEX.md"))).toBe(false);
  });

  it("SP-03: escapes pipes, brackets, and newlines in H1 titles so verify-docs.mjs linkRegex stays intact", () => {
    const root = createTmpRepo();
    writeFile(
      root,
      "docs/plans/archive/2026-12/2026-12-17-minor.md",
      "# Wave 3 | Polish [MINOR] & Audit\n- **Status**: Completed\n"
    );

    expect(escapeMarkdownTableCell("A | B [MINOR]\nLine2")).toBe("A \\| B (MINOR) Line2");

    const meta = parsePlanMetadata(
      path.join(root, "docs/plans/archive/2026-12/2026-12-17-minor.md"),
      "./archive/2026-12/2026-12-17-minor.md"
    );
    expect(meta.title).toBe("Wave 3 \\| Polish (MINOR) & Audit");
    expect(meta.status).toBe("Completed");

    const indexMd = generatePlansIndexMarkdown(root);
    writeFile(root, "docs/plans/INDEX.md", indexMd);
    expect(indexMd).toContain(
      "[Wave 3 \\| Polish (MINOR) & Audit](./archive/2026-12/2026-12-17-minor.md)"
    );

    const verifyDocsRun = spawnSync(
      process.execPath,
      [path.join(REPO_ROOT, "scripts", "verify-docs.mjs")],
      { cwd: root, encoding: "utf8" }
    );
    expect(verifyDocsRun.status).toBe(0);
  });

  it("SP-04: dynamic ESM import produces zero CLI side-effects", () => {
    const importRun = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `await import(${JSON.stringify(pathToFileURL(SCRIPT_ABS).href)})`,
      ],
      { cwd: REPO_ROOT, encoding: "utf8" }
    );
    expect(importRun.status).toBe(0);
    expect(importRun.stdout).toBe("");
    expect(importRun.stderr).toBe("");
  });
});
