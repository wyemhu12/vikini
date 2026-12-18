import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  AGENT_MAX_CHARS,
  ALWAYS_ON_MAX_CHARS,
  LESSONS_STUB_MAX_BYTES,
  MEMORY_INDEX_MAX_BYTES,
  PROGRESSIVE_SKILL_CAPS,
  PROGRESSIVE_SKILL_DEFAULT_MAX_BYTES,
  REVIEWER_AGENT_MAX_CHARS,
  RULE_MAX_BYTES,
  RULE_MAX_CHARS,
  checkGovernanceLimits,
  checkMemoryAndSkillBudgets,
  hasMarkdownTable,
  isAlwaysOnRule,
} from "./verify-docs.mjs";

const REPO_ROOT = process.cwd();
const SCRIPT_ABS = path.join(REPO_ROOT, "scripts", "verify-docs.mjs");
const ALWAYS_ON_HEADER = "---\ntrigger: always_on\n---\n";
const MODEL_DECISION_HEADER = "---\ntrigger: model_decision\n---\n";

const tmpRoots: string[] = [];

function createTmpRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vikini-verify-docs-"));
  tmpRoots.push(dir);
  return dir;
}

function writeFile(root: string, relPath: string, content: string): void {
  const fullPath = path.join(root, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, "utf8");
}

afterEach(() => {
  while (tmpRoots.length > 0) {
    const dir = tmpRoots.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("verify-docs.mjs — Governance Character & UTF-8 Byte Limits (VD-01..VD-06)", () => {
  it("VD-01: accepts exact upper boundaries for chars, UTF-8 bytes, always_on total, reviewer, and AGENTS.md", () => {
    expect(RULE_MAX_CHARS).toBe(16000);
    expect(RULE_MAX_BYTES).toBe(24000);
    expect(ALWAYS_ON_MAX_CHARS).toBe(6000);
    expect(AGENT_MAX_CHARS).toBe(10000);
    expect(REVIEWER_AGENT_MAX_CHARS).toBe(3800);

    const tmpRoot = createTmpRoot();
    const ruleA = ALWAYS_ON_HEADER + "a".repeat(2500 - ALWAYS_ON_HEADER.length);
    const ruleB = ALWAYS_ON_HEADER + "b".repeat(3500 - ALWAYS_ON_HEADER.length);
    const ruleExactChars =
      MODEL_DECISION_HEADER + "m".repeat(RULE_MAX_CHARS - MODEL_DECISION_HEADER.length);
    const ruleGlobUtf8 = MODEL_DECISION_HEADER + "ệ".repeat(7989) + "a";
    const reviewerContent = "r".repeat(REVIEWER_AGENT_MAX_CHARS);
    const plannerContent = "p".repeat(AGENT_MAX_CHARS);
    const subAgentsMd = "# Subtree Guide\n\n" + "ệ".repeat(7990) + "a";

    expect(ruleA.length + ruleB.length).toBe(ALWAYS_ON_MAX_CHARS);
    expect(ruleExactChars.length).toBe(RULE_MAX_CHARS);
    expect(ruleGlobUtf8.length).toBeLessThanOrEqual(RULE_MAX_CHARS);
    expect(Buffer.byteLength(ruleGlobUtf8, "utf8")).toBe(RULE_MAX_BYTES);
    expect(Buffer.byteLength(subAgentsMd, "utf8")).toBeLessThanOrEqual(RULE_MAX_BYTES);

    writeFile(tmpRoot, ".agents/rules/00-core.md", ruleA);
    writeFile(tmpRoot, ".agents/rules/01-workflow.md", ruleB);
    writeFile(tmpRoot, ".agents/rules/02-exact-chars.md", ruleExactChars);
    writeFile(tmpRoot, ".agents/rules/03-vi-exact.md", ruleGlobUtf8);
    writeFile(tmpRoot, ".agents/agents/reviewer/agent.md", reviewerContent);
    writeFile(tmpRoot, ".agents/agents/planner/agent.md", plannerContent);
    writeFile(tmpRoot, "src/lib/AGENTS.md", subAgentsMd);

    const report = checkGovernanceLimits(tmpRoot);
    expect(report.errors).toEqual([]);
    expect(report.ruleCount).toBe(4);
    expect(report.alwaysOnChars).toBe(ALWAYS_ON_MAX_CHARS);
    expect(report.agentCount).toBe(2);
  });

  it("VD-02 (NP): flags a rule exceeding 16,000 chars while under 24,000 UTF-8 bytes", () => {
    const tmpRoot = createTmpRoot();
    const overChars = "x".repeat(RULE_MAX_CHARS + 1);
    expect(Buffer.byteLength(overChars, "utf8")).toBeLessThanOrEqual(RULE_MAX_BYTES);

    writeFile(tmpRoot, ".agents/rules/over-chars.md", overChars);

    const report = checkGovernanceLimits(tmpRoot);
    expect(report.errors).toEqual([".agents/rules/over-chars.md has 16001 chars (limit 16,000)"]);
    expect(report.errors.some((e) => e.includes("UTF-8 bytes"))).toBe(false);
  });

  it("VD-03 (NP): flags a multi-byte Vietnamese rule exceeding 24,000 UTF-8 bytes despite <= 16,000 chars", () => {
    const tmpRoot = createTmpRoot();
    const overBytes = MODEL_DECISION_HEADER + "ệ".repeat(7989) + "aa";

    expect(overBytes.length).toBe(8023);
    expect(overBytes.length).toBeLessThanOrEqual(RULE_MAX_CHARS);
    expect(Buffer.byteLength(overBytes, "utf8")).toBe(RULE_MAX_BYTES + 1);

    writeFile(tmpRoot, ".agents/rules/vi-bytes.md", overBytes);

    const report = checkGovernanceLimits(tmpRoot);
    expect(report.errors).toEqual([
      ".agents/rules/vi-bytes.md has 24001 UTF-8 bytes (limit 24,000)",
    ]);
    expect(report.errors.some((e) => e.includes("limit 16,000"))).toBe(false);
  });

  it("VD-04 (NP): flags always_on total > 6,000 and scopes always_on detection strictly to YAML frontmatter", () => {
    const tmpRoot = createTmpRoot();
    const alwaysOnRule = ALWAYS_ON_HEADER + "a".repeat(3001 - ALWAYS_ON_HEADER.length);
    writeFile(tmpRoot, ".agents/rules/00-first.md", alwaysOnRule);
    writeFile(tmpRoot, ".agents/rules/01-second.md", alwaysOnRule);

    const overReport = checkGovernanceLimits(tmpRoot);
    expect(overReport.alwaysOnChars).toBe(6002);
    expect(overReport.errors).toContain("always_on rules total 6002 chars (limit 6,000)");

    const globWithBodyExample =
      MODEL_DECISION_HEADER +
      "\nExample snippet:\n```yaml\ntrigger: always_on\n```\n" +
      "b".repeat(5000);
    expect(isAlwaysOnRule(globWithBodyExample)).toBe(false);
    expect(globWithBodyExample.length).toBeLessThanOrEqual(RULE_MAX_CHARS);

    writeFile(tmpRoot, ".agents/rules/01-second.md", globWithBodyExample);
    const scopedReport = checkGovernanceLimits(tmpRoot);
    expect(scopedReport.errors).toEqual([]);
    expect(scopedReport.alwaysOnChars).toBe(3001);
  });

  it("VD-05 (NP): preserves the 10,000-char limit for agent.md files", () => {
    const tmpRoot = createTmpRoot();
    writeFile(tmpRoot, ".agents/agents/sample/agent.md", "z".repeat(AGENT_MAX_CHARS + 1));

    const report = checkGovernanceLimits(tmpRoot);
    expect(report.errors).toEqual([
      ".agents/agents/sample/agent.md has 10001 chars (limit 10,000)",
    ]);
  });

  it("VD-06 (WP): verifies CLI exit codes (0 vs 1) and zero side-effects on dynamic ESM import", () => {
    // (a) Compliant tmpRoot -> exit 0
    const okRoot = createTmpRoot();
    writeFile(okRoot, ".agents/rules/00-core.md", ALWAYS_ON_HEADER + "# Core\n");
    writeFile(okRoot, ".agents/agents/planner/agent.md", "# Planner\n");

    const okRun = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: okRoot,
      encoding: "utf8",
    });
    expect(okRun.status).toBe(0);
    expect(okRun.stdout).toContain(
      "PASS: All rules <= 16,000 chars & <= 24,000 UTF-8 bytes, always_on <= 6,000 chars (0 tables), all agents <= 10,000 chars (reviewer <= 3,800), and all AGENTS.md <= 24,000 bytes."
    );

    // (b) Over-byte tmpRoot -> exit 1
    const failRoot = createTmpRoot();
    writeFile(failRoot, ".agents/rules/vi-bytes.md", MODEL_DECISION_HEADER + "ệ".repeat(7990));

    const failRun = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: failRoot,
      encoding: "utf8",
    });
    expect(failRun.status).toBe(1);
    expect(failRun.stderr).toContain("UTF-8 bytes (limit 24,000)");

    // (c) Dynamic ESM import has zero CLI side-effects
    const importRun = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `await import(${JSON.stringify(pathToFileURL(SCRIPT_ABS).href)})`,
      ],
      {
        cwd: REPO_ROOT,
        encoding: "utf8",
      }
    );
    expect(importRun.status).toBe(0);
    expect(importRun.stdout).toBe("");
    expect(importRun.stderr).toBe("");
  });

  it("VD-07: verifies Markdown link integrity for docs/plans/INDEX.md while passing valid archive links", () => {
    const okRoot = createTmpRoot();
    writeFile(okRoot, "docs/plans/archive/2026-12/2026-12-18-ok.md", "# Ok\n");
    writeFile(
      okRoot,
      "docs/plans/INDEX.md",
      "# Plans Index\n\n| File | Status |\n| --- | --- |\n| [Ok](./archive/2026-12/2026-12-18-ok.md) | Completed |\n"
    );

    const okRun = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: okRoot,
      encoding: "utf8",
    });
    expect(okRun.status).toBe(0);
    expect(okRun.stdout).toContain("Zero broken links found.");

    const badRoot = createTmpRoot();
    writeFile(
      badRoot,
      "docs/plans/INDEX.md",
      "# Plans Index\n\n- [Missing](./archive/2026-12/missing.md)\n"
    );
    const badRun = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: badRoot,
      encoding: "utf8",
    });
    expect(badRun.status).toBe(1);
    expect(badRun.stderr).toContain("Found broken links");
  });

  it("VD-08 (NP-1, NP-2): rejects reviewer > 3,800, AGENTS.md > 24,000 bytes, and GFM tables in always_on while allowing tables in fenced blocks or model_decision", () => {
    const tmpRoot = createTmpRoot();
    writeFile(
      tmpRoot,
      ".agents/rules/00-core.md",
      `${ALWAYS_ON_HEADER}| Col A | Col B |\n| :--- | :---: |\n| 1 | 2 |\n`
    );
    writeFile(
      tmpRoot,
      ".agents/rules/01-workflow.md",
      `${ALWAYS_ON_HEADER}| A | B |\n| --- | ---: |\n| x | y |\n`
    );
    writeFile(
      tmpRoot,
      ".agents/rules/02-bilingual.md",
      `${MODEL_DECISION_HEADER}| EN | VI |\n| --- | --- |\n| Save | Lưu |\n`
    );
    writeFile(
      tmpRoot,
      ".agents/agents/reviewer/agent.md",
      "r".repeat(REVIEWER_AGENT_MAX_CHARS + 1)
    );
    writeFile(tmpRoot, "docs/Agents.md", "ệ".repeat(8001));

    expect(hasMarkdownTable("```md\n| A | B |\n| --- | --- |\n```\n")).toBe(false);
    expect(hasMarkdownTable("| A | B |\n| --- | --- |\n")).toBe(true);

    const report = checkGovernanceLimits(tmpRoot);
    expect(report.errors).toContain(
      ".agents/rules/00-core.md contains a Markdown table (forbidden in always_on rules)"
    );
    expect(report.errors).toContain(
      ".agents/rules/01-workflow.md contains a Markdown table (forbidden in always_on rules)"
    );
    expect(report.errors.some((e) => e.includes("02-bilingual.md"))).toBe(false);
    expect(report.errors).toContain(
      ".agents/agents/reviewer/agent.md has 3801 chars (limit 3,800)"
    );
    expect(report.errors).toContain("docs/Agents.md has 24003 UTF-8 bytes (limit 24,000)");
  });

  it("VD-09 (NP-3): flags deleted V2 governance references in active hubs while tolerating historical prose in docs/lessons-learned.md", () => {
    const badRoot = createTmpRoot();
    writeFile(badRoot, ".agents/skills/demo/SKILL.md", "See .agents/rules/01-coding.md\n");
    const badRun = spawnSync(process.execPath, [SCRIPT_ABS], { cwd: badRoot, encoding: "utf8" });
    expect(badRun.status).toBe(1);
    expect(badRun.stderr).toContain("01-coding.md (deleted V2 rule)");

    const okRoot = createTmpRoot();
    writeFile(
      okRoot,
      "docs/lessons-learned.md",
      "### Historical Note\n- **Prevention Rule**: Previously referenced `01-coding.md` and `mental-simulation.md`.\n"
    );
    const okRun = spawnSync(process.execPath, [SCRIPT_ABS], { cwd: okRoot, encoding: "utf8" });
    expect(okRun.status).toBe(0);
  });

  it("VD-10 (WP + NP): enforces CoALA memory budgets (INDEX <= 8,192B, stub <= 2,048B), active links, and archive exclusion", () => {
    // (a) Real REPO_ROOT wiring verification
    const realReport = checkMemoryAndSkillBudgets(REPO_ROOT);
    expect(realReport.errors).toEqual([]);
    expect(realReport.memoryIndexBytes).not.toBeNull();
    expect(realReport.memoryIndexBytes!).toBeLessThanOrEqual(MEMORY_INDEX_MAX_BYTES);
    expect(realReport.lessonsStubBytes).not.toBeNull();
    expect(realReport.lessonsStubBytes!).toBeLessThanOrEqual(LESSONS_STUB_MAX_BYTES);
    const archiveBytes = fs.statSync(
      path.join(REPO_ROOT, "docs", "memory", "archive", "lessons-learned-v1-v2.md")
    ).size;
    expect(archiveBytes).toBeGreaterThanOrEqual(170000);
    for (const ep of [
      "chat-streaming.md",
      "ui-tokens.md",
      "supabase-rls.md",
      "novelcrafter.md",
      "media-images.md",
      "governance.md",
    ]) {
      expect(fs.existsSync(path.join(REPO_ROOT, "docs", "memory", "episodes", ep))).toBe(true);
    }
    for (const adr of [
      "0001-governance-v3-architecture.md",
      "0002-vikini-3-design-tokens.md",
      "0003-live-voice-and-streaming-boundaries.md",
    ]) {
      expect(fs.existsSync(path.join(REPO_ROOT, "docs", "memory", "adr", adr))).toBe(true);
    }

    // (b) Exact upper boundaries 8,192B INDEX + 2,048B stub pass
    const exactRoot = createTmpRoot();
    writeFile(exactRoot, "docs/memory/INDEX.md", "a".repeat(MEMORY_INDEX_MAX_BYTES));
    writeFile(exactRoot, "docs/lessons-learned.md", "b".repeat(LESSONS_STUB_MAX_BYTES));
    const exactReport = checkMemoryAndSkillBudgets(exactRoot);
    expect(exactReport.errors).toEqual([]);

    // (c) INDEX 8,193B fails unit + CLI
    const overIndexRoot = createTmpRoot();
    writeFile(overIndexRoot, "docs/memory/INDEX.md", "a".repeat(MEMORY_INDEX_MAX_BYTES + 1));
    expect(checkMemoryAndSkillBudgets(overIndexRoot).errors).toContain(
      "docs/memory/INDEX.md has 8193 UTF-8 bytes (limit 8,192)"
    );
    const overIndexCli = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: overIndexRoot,
      encoding: "utf8",
    });
    expect(overIndexCli.status).toBe(1);
    expect(overIndexCli.stderr).toContain("limit 8,192");

    // (d) docs/memory/episodes/x.md without INDEX.md fails
    const missingIndexRoot = createTmpRoot();
    writeFile(missingIndexRoot, "docs/memory/episodes/x.md", "# Episode\n");
    expect(checkMemoryAndSkillBudgets(missingIndexRoot).errors).toContain(
      "docs/memory/INDEX.md is missing"
    );

    // (e) Stub 2,049B fails when INDEX.md exists
    const overStubRoot = createTmpRoot();
    writeFile(overStubRoot, "docs/memory/INDEX.md", "# Index\n");
    writeFile(overStubRoot, "docs/lessons-learned.md", "b".repeat(LESSONS_STUB_MAX_BYTES + 1));
    expect(checkMemoryAndSkillBudgets(overStubRoot).errors).toContain(
      "docs/lessons-learned.md stub has 2049 UTF-8 bytes (limit 2,048)"
    );

    // (f) Active INDEX.md broken link fails CLI, whereas archive/ relative link tolerates CLI pass
    const brokenIndexRoot = createTmpRoot();
    writeFile(brokenIndexRoot, "docs/memory/INDEX.md", "[Missing](./episodes/missing.md)\n");
    const brokenCli = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: brokenIndexRoot,
      encoding: "utf8",
    });
    expect(brokenCli.status).toBe(1);
    expect(brokenCli.stderr).toContain("Found broken links");

    const archiveOkRoot = createTmpRoot();
    writeFile(archiveOkRoot, "docs/memory/INDEX.md", "# Index\n");
    writeFile(
      archiveOkRoot,
      "docs/memory/archive/lessons-learned-v1-v2.md",
      "Historical [Rule](../src/lib/AGENTS.md) and `.agents/rules/01-coding.md`.\n"
    );
    const archiveOkCli = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: archiveOkRoot,
      encoding: "utf8",
    });
    expect(archiveOkCli.status).toBe(0);
  });

  it("VD-11 (WP + NP): enforces Progressive Disclosure skill budgets, non-empty references/, and zero legacy tool drift", () => {
    // (a) Real REPO_ROOT skills & zero legacy tool drift across .agents/skills/**/*.md
    const realReport = checkMemoryAndSkillBudgets(REPO_ROOT);
    expect(realReport.errors).toEqual([]);
    expect(realReport.progressiveSkillsChecked).toBeGreaterThanOrEqual(2);
    expect(PROGRESSIVE_SKILL_CAPS["emil-design-eng"]).toBe(4096);
    expect(PROGRESSIVE_SKILL_CAPS["animation-vocabulary"]).toBe(3072);
    expect(PROGRESSIVE_SKILL_DEFAULT_MAX_BYTES).toBe(4096);

    const legacyToolRe = /\b(?:grep_search|replace_file_content|view_file|find_by_name)\b/;
    const walkSkills = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkSkills(full));
        else if (entry.name.toLowerCase().endsWith(".md")) out.push(full);
      }
      return out;
    };
    for (const mdFile of walkSkills(path.join(REPO_ROOT, ".agents", "skills"))) {
      const text = fs.readFileSync(mdFile, "utf8");
      expect(text, mdFile).not.toMatch(legacyToolRe);
    }

    // (b) Over-budget SKILL.md for emil-design-eng (4,097B) and animation-vocabulary (3,073B) -> FAIL + CLI exit 1
    const overEmilRoot = createTmpRoot();
    writeFile(overEmilRoot, ".agents/skills/emil-design-eng/SKILL.md", "e".repeat(4097));
    writeFile(overEmilRoot, ".agents/skills/emil-design-eng/references/a.md", "# Ref\n");
    writeFile(overEmilRoot, ".agents/skills/animation-vocabulary/SKILL.md", "a".repeat(3073));
    writeFile(overEmilRoot, ".agents/skills/animation-vocabulary/references/glossary.md", "# Gl\n");
    const overSkillReport = checkMemoryAndSkillBudgets(overEmilRoot);
    expect(overSkillReport.errors).toContain(
      ".agents/skills/emil-design-eng/SKILL.md has 4097 UTF-8 bytes (limit 4,096)"
    );
    expect(overSkillReport.errors).toContain(
      ".agents/skills/animation-vocabulary/SKILL.md has 3073 UTF-8 bytes (limit 3,072)"
    );
    const overSkillCli = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: overEmilRoot,
      encoding: "utf8",
    });
    expect(overSkillCli.status).toBe(1);

    // (c) Missing or empty references/ -> FAIL
    const emptyRefsRoot = createTmpRoot();
    writeFile(emptyRefsRoot, ".agents/skills/emil-design-eng/SKILL.md", "# Small\n");
    fs.mkdirSync(path.join(emptyRefsRoot, ".agents", "skills", "emil-design-eng", "references"), {
      recursive: true,
    });
    expect(checkMemoryAndSkillBudgets(emptyRefsRoot).errors).toContain(
      ".agents/skills/emil-design-eng/references/ is missing .md reference files"
    );

    // (d) Generic skill with references/ exceeding 4,096B -> FAIL
    const customSkillRoot = createTmpRoot();
    writeFile(customSkillRoot, ".agents/skills/custom-skill/SKILL.md", "c".repeat(4097));
    writeFile(customSkillRoot, ".agents/skills/custom-skill/references/guide.md", "# Guide\n");
    expect(checkMemoryAndSkillBudgets(customSkillRoot).errors).toContain(
      ".agents/skills/custom-skill/SKILL.md has 4097 UTF-8 bytes (limit 4,096)"
    );

    // (e) Deleted V2 reference inside docs/memory/INDEX.md -> CLI exit 1
    const legacyIndexRoot = createTmpRoot();
    writeFile(
      legacyIndexRoot,
      "docs/memory/INDEX.md",
      "# Memory Index\n\nSee 01-coding.md for rules.\n"
    );
    const legacyCli = spawnSync(process.execPath, [SCRIPT_ABS], {
      cwd: legacyIndexRoot,
      encoding: "utf8",
    });
    expect(legacyCli.status).toBe(1);
    expect(legacyCli.stderr).toContain("01-coding.md (deleted V2 rule)");
  });
});
