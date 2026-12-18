import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  evaluatePlanApprovalContent,
  extractDeclaredFiles,
  extractDeclaredFilesByTag,
  applyPlanEdits,
  isApprovedToCompletedOnlyTransition,
  evaluatePlanMutation,
  evaluateActiveDirPlans,
  getActiveApprovedPlans,
  getApprovedPlanScope,
} from "./plan-scope.js";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("plan-scope (P1-7)", () => {
  describe("TC-F1: extractDeclaredFiles", () => {
    it("extracts valid [NEW]/[MODIFY]/[DELETE] paths before ## Audit History and filters out globs, traversal, directories, and Audit History tags", () => {
      const planMarkdown = [
        "# Implementation Plan",
        "- **Status**: Approved",
        "",
        "## Technical Plan",
        "[NEW]    src/a.ts",
        "- `[MODIFY]` `src/b.tsx`",
        "| `[DELETE]` | `src/c.ts` |",
        "[MODIFY] [`src/d.ts`](file:///c:/x/src/d.ts)",
        "[NEW] `src/app/api/x/[id]/route.ts`",
        "[MODIFY] src/*.ts",
        "[NEW] ../outside.ts",
        "[NEW] src/dir/",
        "",
        "## Audit History",
        "[NEW] src/z.ts",
        "",
        "[PLAN_APPROVED]",
      ].join("\n");

      expect(extractDeclaredFiles(planMarkdown)).toEqual([
        "src/a.ts",
        "src/app/api/x/[id]/route.ts",
        "src/b.tsx",
        "src/c.ts",
        "src/d.ts",
      ]);
    });

    it("returns empty array for empty or undefined input", () => {
      expect(extractDeclaredFiles(undefined)).toEqual([]);
      expect(extractDeclaredFiles("")).toEqual([]);
      expect(extractDeclaredFiles("   ")).toEqual([]);
    });
  });

  describe("TC-F2: getActiveApprovedPlans", () => {
    it("returns the 1 Approved plan when newest date group has 1 Approved and 1 Completed", () => {
      const entries = [
        {
          filename: "2026-10-24-done.md",
          mtimeMs: 1000,
          content: "# Done\n- **Status**: Completed\n## Technical Plan\n- `[NEW]` `src/old.ts`\n",
        },
        {
          filename: "2026-10-24-active.md",
          mtimeMs: 2000,
          content:
            "# Active\n- **Status**: Approved\n## Technical Plan\n- `[MODIFY]` `src/new.ts`\n\n[PLAN_APPROVED]\n",
        },
      ];
      const active = getActiveApprovedPlans(entries, { maxDatePrefix: "2026-10-25" });
      expect(active).toHaveLength(1);
      expect(active[0].filename).toBe("2026-10-24-active.md");
    });

    it("returns empty array when newest date group also has a Ready for Review plan (fail-safe freeze)", () => {
      const entries = [
        {
          filename: "2026-10-24-active.md",
          mtimeMs: 2000,
          content:
            "# Active\n- **Status**: Approved\n## Technical Plan\n- `[MODIFY]` `src/new.ts`\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-24-pending.md",
          mtimeMs: 3000,
          content: "# Pending\n- **Status**: Ready for Review\n## Technical Plan\n",
        },
      ];
      expect(getActiveApprovedPlans(entries, { maxDatePrefix: "2026-10-25" })).toEqual([]);
    });

    it("returns both Approved plans when newest date group has 2 Approved plans", () => {
      const entries = [
        {
          filename: "2026-10-24-first.md",
          mtimeMs: 1000,
          content:
            "# First\n- **Status**: Approved\n## Technical Plan\n- `[NEW]` `src/a.ts`\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-24-second.md",
          mtimeMs: 2000,
          content:
            "# Second\n- **Status**: Approved\n## Technical Plan\n- `[MODIFY]` `src/b.ts`\n\n[PLAN_APPROVED]\n",
        },
      ];
      const active = getActiveApprovedPlans(entries, { maxDatePrefix: "2026-10-25" });
      expect(active).toHaveLength(2);
    });
  });

  describe("TC-F5: getApprovedPlanScope error handling", () => {
    it("fails closed ({ approved: false, files: [] }) when plansDir does not exist or fs.readdirSync throws", () => {
      expect(getApprovedPlanScope({ plansDir: "C:/non-existent-plans-dir-xyz" })).toEqual({
        approved: false,
        files: [],
      });

      const spy = vi.spyOn(fs, "readdirSync").mockImplementationOnce(() => {
        throw new Error("disk failure");
      });
      expect(getApprovedPlanScope()).toEqual({
        approved: false,
        files: [],
      });
      spy.mockRestore();
    });
  });

  describe("PS-AC: Awaiting Critic intermediate status", () => {
    it("PS-AC1: evaluatePlanApprovalContent returns false when Status is Awaiting Critic even with [PLAN_APPROVED] footer", () => {
      const content = [
        "# Plan",
        "- **Status**: Awaiting Critic",
        "## Technical Plan",
        "- `[MODIFY]` `.agents/rules/05-plan-review.md`",
        "",
        "[PLAN_APPROVED]",
      ].join("\n");
      expect(evaluatePlanApprovalContent(content)).toBe(false);
    });

    it("PS-AC2: getActiveApprovedPlans returns empty array (fail-safe lock) when newest date group has an Awaiting Critic plan", () => {
      const entries = [
        {
          filename: "2026-10-27-approved.md",
          mtimeMs: 1000,
          content:
            "# Approved\n- **Status**: Approved\n## Technical Plan\n- `[MODIFY]` `src/a.ts`\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-27-awaiting-critic.md",
          mtimeMs: 2000,
          content:
            "# Critic Pending\n- **Status**: Awaiting Critic\n## Technical Plan\n- `[MODIFY]` `.agents/rules/05-plan-review.md`\n\n[PLAN_APPROVED]\n",
        },
      ];
      expect(getActiveApprovedPlans(entries, { maxDatePrefix: "2026-10-28" })).toEqual([]);
    });
  });

  describe("Wave 1 — PS-01..PS-05", () => {
    it("PS-01: prioritises active/ when it has >= 1 valid plan and falls back cleanly when active/ only contains .gitkeep", () => {
      const plansDir = makeTempDir("vikini-ps01-");
      const activeDir = path.join(plansDir, "active");
      const archiveDir = path.join(plansDir, "archive", "2026-12");
      fs.mkdirSync(activeDir, { recursive: true });
      fs.mkdirSync(archiveDir, { recursive: true });

      fs.writeFileSync(path.join(activeDir, ".gitkeep"), "", "utf8");
      fs.writeFileSync(
        path.join(plansDir, "2026-12-18-root-wave1.md"),
        "# Root\n- **Status**: Approved\n## Technical Plan\n- `[MODIFY]` `src/root.ts`\n\n[PLAN_APPROVED]\n",
        "utf8"
      );

      // (b) active/.gitkeep only -> must NOT self-lockout, falls back to root Approved
      expect(getApprovedPlanScope({ plansDir, maxDatePrefix: "2026-12-19" })).toEqual({
        approved: true,
        files: ["src/root.ts"],
      });

      // (a) active/ has valid plan + root has Ready for Review + archive has old plan
      fs.writeFileSync(
        path.join(activeDir, "2026-12-18-a.md"),
        "# Active\n- **Status**: Approved\n## Technical Plan\n- `[NEW]` `src/active.ts`\n\n[PLAN_APPROVED]\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(plansDir, "2026-12-18-root-wave1.md"),
        "# Pending Root\n- **Status**: Ready for Review\n## Technical Plan\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(archiveDir, "2026-12-18-old.md"),
        "# Old\n- **Status**: Ready for Review\n",
        "utf8"
      );

      expect(getApprovedPlanScope({ plansDir, maxDatePrefix: "2026-12-19" })).toEqual({
        approved: true,
        files: ["src/active.ts"],
      });
    });

    it("PS-02: root fallback pre-filters YYYY-MM-DD before calling fs.readFileSync", () => {
      const plansDir = makeTempDir("vikini-ps02-");
      for (let i = 1; i <= 10; i++) {
        const day = String(i).padStart(2, "0");
        fs.writeFileSync(
          path.join(plansDir, `2026-10-${day}-old.md`),
          "# Old\n- **Status**: Completed\n",
          "utf8"
        );
      }
      fs.writeFileSync(
        path.join(plansDir, "2026-12-18-live.md"),
        "# Live\n- **Status**: Approved\n## Technical Plan\n- `[MODIFY]` `src/live.ts`\n\n[PLAN_APPROVED]\n",
        "utf8"
      );

      const readSpy = vi.spyOn(fs, "readFileSync");
      const scope = getApprovedPlanScope({ plansDir, maxDatePrefix: "2026-12-19" });
      expect(scope).toEqual({ approved: true, files: ["src/live.ts"] });
      expect(readSpy).toHaveBeenCalledTimes(1);
    });

    it("PS-03: evaluates ALL dates inside active/ and freezes if any plan in active/ is pending or Awaiting Critic", () => {
      const plansDir = makeTempDir("vikini-ps03-");
      const activeDir = path.join(plansDir, "active");
      fs.mkdirSync(activeDir, { recursive: true });

      fs.writeFileSync(
        path.join(activeDir, "2026-12-17-first.md"),
        "# First\n- **Status**: Approved\n## Technical Plan\n- `[NEW]` `src/first.ts`\n\n[PLAN_APPROVED]\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(activeDir, "2026-12-18-second.md"),
        "# Second\n- **Status**: Approved\n## Technical Plan\n- `[MODIFY]` `src/second.ts`\n\n[PLAN_APPROVED]\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(activeDir, "2026-12-15-done.md"),
        "# Done\n- **Status**: Completed\n## Technical Plan\n- `[NEW]` `src/done.ts`\n\n[PLAN_APPROVED]\n",
        "utf8"
      );

      expect(getApprovedPlanScope({ plansDir, maxDatePrefix: "2026-12-19" })).toEqual({
        approved: true,
        files: ["src/first.ts", "src/second.ts"],
      });

      fs.writeFileSync(
        path.join(activeDir, "2026-12-16-pending.md"),
        "# Pending\n- **Status**: Ready for Review\n",
        "utf8"
      );
      expect(getApprovedPlanScope({ plansDir, maxDatePrefix: "2026-12-19" })).toEqual({
        approved: false,
        files: [],
      });

      expect(
        evaluateActiveDirPlans(
          [
            {
              filename: "2026-12-17-first.md",
              mtimeMs: 1,
              content: "# A\n- **Status**: Approved\n\n[PLAN_APPROVED]\n",
            },
            {
              filename: "2026-12-16-critic.md",
              mtimeMs: 2,
              content: "# B\n- **Status**: Awaiting Critic\n\n[PLAN_APPROVED]\n",
            },
          ],
          { maxDatePrefix: "2026-12-19" }
        )
      ).toEqual([]);
    });

    it("PS-04: extractDeclaredFilesByTag separates NEW, MODIFY, and DELETE before Audit History", () => {
      const md = [
        "# Plan",
        "## Technical Plan",
        "- `[NEW]` `src/new.ts`",
        "- `[MODIFY]` `src/mod.ts`",
        "- `[DELETE]` `src/del.ts`",
        "- `[MODIFY]` `src/*.ts`",
        "- `[NEW]` `../escape.ts`",
        "- `[DELETE]` `src/dir/`",
        "## Audit History",
        "- `[NEW]` `src/ignored.ts`",
      ].join("\n");

      expect(extractDeclaredFilesByTag(md)).toEqual({
        newFiles: ["src/new.ts"],
        modifyFiles: ["src/mod.ts"],
        deleteFiles: ["src/del.ts"],
      });
    });

    it("PS-05: evaluatePlanMutation blocks 2-step self-forgery, split-token, Bypass A/B, scope mutation, and allows Approved->Completed and Ready->Awaiting Critic", () => {
      const draft = [
        "# Plan",
        "- **Status**: Ready for Review",
        "",
        "## Technical Plan",
        "- `[MODIFY]` `src/a.ts`",
        "",
        "## Audit History",
        "",
        "Pending",
      ].join("\n");

      // (a) direct 2-step header/footer approval
      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: draft,
          oldContent: "- **Status**: Ready for Review",
          newContent: "- **Status**: Approved",
        })
      ).toMatchObject({ blocked: true, kind: "self_forgery" });

      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: draft,
          oldContent: "Pending",
          newContent: "[PLAN_APPROVED]",
        })
      ).toMatchObject({ blocked: true, kind: "self_forgery" });

      // (b) split-token Edits
      const splitDraft = [
        "# Plan",
        "- **Status**: Appro",
        "",
        "## Technical Plan",
        "- `[MODIFY]` `src/a.ts`",
        "",
        "[PLAN_APPRO",
      ].join("\n");
      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: splitDraft,
          edits: [
            { oldText: "Appro", newText: "Approved" },
            { oldText: "APPRO", newText: "APPROVED]" },
          ],
        })
      ).toMatchObject({ blocked: true, kind: "self_forgery" });

      // (c) Bypass A: duplicate decoy Target with edit_file
      const bypassADraft = [
        "# Plan",
        "Note: Appro",
        "- **Status**: Appro",
        "",
        "## Technical Plan",
        "- `[MODIFY]` `src/a.ts`",
        "Note: APPRO",
        "[PLAN_APPRO",
      ].join("\n");
      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: bypassADraft,
          edits: [
            { oldText: "Appro", newText: "Approved" },
            { oldText: "APPRO", newText: "APPROVED]" },
          ],
        })
      ).toMatchObject({ blocked: true, kind: "self_forgery" });

      // (d) Bypass B: newline-shift on range-scoped replace_file_content with duplicate Target
      const paddedLines = Array.from({ length: 24 }, (_, idx) => `Line ${idx + 6}`).join("\n");
      const bypassBDraft = [
        "# Plan",
        "Decoy: TARGET",
        "- **Status**: Ready for Review",
        paddedLines,
        "Line 29: TARGET",
        "- **Status**: Approved",
      ].join("\n");
      expect(
        evaluatePlanMutation({
          toolName: "replace_file_content",
          existingContent: bypassBDraft,
          oldContent: "TARGET",
          newContent: "TARGET\n\n\n\n\n",
        })
      ).toMatchObject({ blocked: true, kind: "scope_mutation" });

      // (e) Approved plan scope mutation + unmatched oldText + malformed
      const approvedPlan = [
        "# Plan",
        "- **Status**: Approved",
        "",
        "## Technical Plan",
        "- `[MODIFY]` `src/a.ts`",
        "",
        "## Audit History",
        "### Audit Run 1",
        "",
        "[PLAN_APPROVED]",
      ].join("\n");

      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: approvedPlan,
          oldContent: "- `[MODIFY]` `src/a.ts`",
          newContent: "- `[MODIFY]` `src/a.ts`\n- `[MODIFY]` `src/evil.ts`",
        })
      ).toMatchObject({ blocked: true, kind: "scope_mutation" });

      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: approvedPlan,
          oldContent: "does-not-exist",
          newContent: "x",
        })
      ).toMatchObject({ blocked: true, kind: "scope_mutation" });

      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: approvedPlan,
          hasMalformedEdits: true,
        })
      ).toMatchObject({ blocked: true, kind: "scope_mutation" });

      // (f) Approved -> Completed retaining [PLAN_APPROVED] footer
      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: approvedPlan,
          oldContent: "- **Status**: Approved",
          newContent: "- **Status**: Completed",
        })
      ).toEqual({ blocked: false });
      expect(
        isApprovedToCompletedOnlyTransition(
          approvedPlan,
          approvedPlan.replace("- **Status**: Approved", "- **Status**: Completed")
        )
      ).toBe(true);

      // (g) Ready for Review -> Awaiting Critic
      expect(
        evaluatePlanMutation({
          toolName: "edit_file",
          existingContent: draft,
          oldContent: "- **Status**: Ready for Review",
          newContent: "- **Status**: Awaiting Critic",
        })
      ).toEqual({ blocked: false });

      // Also verify applyPlanEdits rejects raw replacement edge cases cleanly
      expect(applyPlanEdits("abc", [{ oldText: "", newText: "x" }]).ok).toBe(false);
    });
  });
});
