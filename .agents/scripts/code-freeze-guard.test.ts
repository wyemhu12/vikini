import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  decide,
  extractInput,
  toRepoRelative,
  isAntigravityArtifact,
  isTestFile,
  assessTestIntegrity,
  ARTIFACT_ROOT,
  REPO_ROOT,
  TEST_INFRA_FILES,
  PROTECTED_INFRA_FILES,
  isProtectedInfraFile,
  isPlanApproved,
  hasApprovedPlanHeader,
  hasCompletedPlanHeader,
  hasApprovedPlanFooter,
  evaluatePlanApprovalContent,
  isSelfForgedPlanWrite,
  evaluateLatestDateGroupPlans,
  formatHookOutput,
  runHook,
  countLines,
  isFastTrackEligible,
  FAST_TRACK_MAX_LINES,
  getGuardedFileCategory,
  extractGuardedDeclaredFiles,
  assessNewTestContent,
} from "./code-freeze-guard.js";
import { evaluateCommand } from "./command-policy.js";

describe("toRepoRelative", () => {
  it("normalises a relative POSIX path", () => {
    expect(toRepoRelative("docs/plans/task.md")).toBe("docs/plans/task.md");
  });

  it("normalises a Windows-style path", () => {
    const sep = String.fromCharCode(92);
    const windowsPath = [".", "docs", "plans", "task.md"].join(sep);
    expect(toRepoRelative(windowsPath)).toBe("docs/plans/task.md");
  });

  it("returns null for a path escaping the repository", () => {
    expect(toRepoRelative("../../etc/passwd")).toBeNull();
  });

  it("returns null for non-string inputs", () => {
    // @ts-expect-error test invalid runtime inputs
    expect(toRepoRelative(undefined)).toBeNull();
    // @ts-expect-error test invalid runtime inputs
    expect(toRepoRelative(null)).toBeNull();
  });
});

describe("isAntigravityArtifact", () => {
  it("allows valid absolute path in ARTIFACT_ROOT", () => {
    const validPlan = path.resolve(ARTIFACT_ROOT, "test-conv-123", "implementation_plan.md");
    expect(isAntigravityArtifact(validPlan)).toBe(true);
  });

  it("allows valid json artifact in ARTIFACT_ROOT", () => {
    const validJson = path.resolve(ARTIFACT_ROOT, "test-conv-123", "metadata.json");
    expect(isAntigravityArtifact(validJson)).toBe(true);
  });

  it("allows valid scratch file with safe extension in ARTIFACT_ROOT", () => {
    const validScratch = path.resolve(ARTIFACT_ROOT, "test-conv-123", "scratch", "test.sql");
    expect(isAntigravityArtifact(validScratch)).toBe(true);
  });

  it("rejects relative path pointing to artifact (cwd ambiguity)", () => {
    expect(isAntigravityArtifact("../../.gemini/antigravity/brain/test/plan.md")).toBe(false);
  });

  it("rejects path traversal escaping back into the repository", () => {
    const traversal = path.resolve(
      ARTIFACT_ROOT,
      "x",
      "..",
      "..",
      "..",
      "..",
      "vikini",
      "package.json"
    );
    expect(isAntigravityArtifact(traversal)).toBe(false);
  });

  it("rejects spoofed artifact located inside the repository", () => {
    expect(isAntigravityArtifact("src/.gemini/antigravity/brain/evil.json")).toBe(false);
  });

  it("rejects dangerous executable files in scratch directory", () => {
    const dangerousScratch = path.resolve(ARTIFACT_ROOT, "test-conv-123", "scratch", "exploit.bat");
    expect(isAntigravityArtifact(dangerousScratch)).toBe(false);
  });

  it("rejects non-string inputs", () => {
    expect(isAntigravityArtifact(undefined)).toBe(false);
  });
});

describe("Priority Ordering: Test Infrastructure Guard (N2)", () => {
  it("identifies tests/setup.ts as Test Infrastructure Guard rather than Test Integrity Guard", () => {
    const decision = decide({ targetFile: "tests/setup.ts" });
    expect(decision.decision).toBe("force_ask");
    expect(decision.reason).toContain(
      "Test Infrastructure Guard: this edit changes test configuration"
    );
    expect(decision.reason).not.toContain("Test Integrity Guard");
  });

  it("identifies all TEST_INFRA_FILES as Test Infrastructure Guard", () => {
    for (const file of TEST_INFRA_FILES) {
      const decision = decide({ targetFile: file });
      expect(decision.decision, file).toBe("force_ask");
      expect(decision.reason, file).toContain(
        "Test Infrastructure Guard: this edit changes test configuration"
      );
    }
  });
});

describe("decide — write targets", () => {
  it("allows writes to the plan directory", () => {
    expect(decide({ targetFile: "docs/plans/2026-09-20-x.md" }).decision).toBe("allow");
  });

  it("allows root planning artifacts", () => {
    expect(decide({ targetFile: "implementation_plan.md" }).decision).toBe("allow");
  });

  it("allows valid Antigravity artifacts outside the repository", () => {
    const validPlan = path.resolve(ARTIFACT_ROOT, "test-conv-123", "implementation_plan.md");
    expect(decide({ targetFile: validPlan }).decision).toBe("allow");
  });

  it("denies paths outside the repository that are not valid artifacts", () => {
    expect(decide({ targetFile: "../../evil.ts" }).decision).toBe("deny");
  });

  it("force-asks before an agent rewrites its own governance files", () => {
    const decision = decide({ targetFile: ".agents/rules/00-core.md" });
    expect(decision.decision).toBe("force_ask");
    expect(decision.reason).toContain(
      "Code Freeze Guard: write targets a governance file in .agents/."
    );
  });

  it("closes the substring bypass on nested docs directories", () => {
    expect(
      decide({ targetFile: "src/features/docs/secret.ts" }, { planApproved: false }).decision
    ).toBe("ask");
  });

  it("closes the substring bypass on artifact-named source files", () => {
    expect(decide({ targetFile: "src/lib/task.md" }, { planApproved: false }).decision).toBe("ask");
  });
});

describe("decide — Scoped Protection (Option 2)", () => {
  describe("when plan is NOT approved (planApproved: false)", () => {
    it("asks before writing UI components", () => {
      const decision = decide({ targetFile: "src/components/Header.tsx" }, { planApproved: false });
      expect(decision.decision).toBe("ask");
      expect(decision.reason).toContain("Code Freeze Guard: write targets a frozen path");
    });

    it("asks before writing feature logic", () => {
      const decision = decide(
        { targetFile: "src/lib/features/chat/conversationCRUD.ts" },
        { planApproved: false }
      );
      expect(decision.decision).toBe("ask");
      expect(decision.reason).toContain("Code Freeze Guard: write targets a frozen path");
    });

    it("asks with force_ask before writing sensitive server files (*.server.ts)", () => {
      const decision = decide(
        { targetFile: "src/lib/core/supabase.server.ts" },
        { planApproved: false }
      );
      expect(decision.decision).toBe("force_ask");
      expect(decision.reason).toContain(
        "Scoped Protection Guard: write targets a sensitive server file (*.server.ts)"
      );
    });

    it("asks with force_ask before writing database migrations", () => {
      const decision = decide(
        { targetFile: "supabase/migrations/20260927000000_init.sql" },
        { planApproved: false }
      );
      expect(decision.decision).toBe("force_ask");
      expect(decision.reason).toContain(
        "Scoped Protection Guard: write targets a database migration file"
      );
    });
  });

  describe("when plan IS approved (planApproved: true)", () => {
    it("allows writes to UI components and app pages declared in the approved plan", () => {
      expect(
        decide(
          { targetFile: "src/components/Header.tsx" },
          { planApproved: true, approvedFiles: ["src/components/Header.tsx"] }
        ).decision
      ).toBe("allow");
      expect(
        decide(
          { targetFile: "src/app/page.tsx" },
          { planApproved: true, approvedFiles: ["src/app/page.tsx"] }
        ).decision
      ).toBe("allow");
      expect(
        decide(
          { targetFile: "src/app/features/chat/ChatView.tsx" },
          { planApproved: true, approvedFiles: ["src/app/features/chat/ChatView.tsx"] }
        ).decision
      ).toBe("allow");
    });

    it("allows writes to general feature business logic declared in the approved plan", () => {
      expect(
        decide(
          { targetFile: "src/lib/features/chat/conversationCRUD.ts" },
          {
            planApproved: true,
            approvedFiles: ["src/lib/features/chat/conversationCRUD.ts"],
          }
        ).decision
      ).toBe("allow");
    });

    it("still asks with force_ask before writing sensitive server files (*.server.ts)", () => {
      const decision = decide(
        { targetFile: "src/lib/core/supabase.server.ts" },
        { planApproved: true }
      );
      expect(decision.decision).toBe("force_ask");
      expect(decision.reason).toContain(
        "Scoped Protection Guard: write targets a sensitive server file (*.server.ts)"
      );
    });

    it("still asks with force_ask before writing database migration files", () => {
      const decision = decide(
        { targetFile: "supabase/migrations/20260927000000_init.sql" },
        { planApproved: true }
      );
      expect(decision.decision).toBe("force_ask");
      expect(decision.reason).toContain(
        "Scoped Protection Guard: write targets a database migration file"
      );
    });

    it("still asks with force_ask before writing test infrastructure files", () => {
      const decision = decide({ targetFile: "vitest.config.ts" }, { planApproved: true });
      expect(decision.decision).toBe("force_ask");
      expect(decision.reason).toContain(
        "Test Infrastructure Guard: this edit changes test configuration"
      );
    });

    it("still asks with force_ask before modifying test files when content is unavailable (Test Integrity Guard)", () => {
      const decision = decide(
        { targetFile: "src/components/Header.test.tsx" },
        { planApproved: true }
      );
      expect(decision.decision).toBe("force_ask");
      expect(decision.reason).toContain("Test Integrity Guard: this edit modifies a TEST file");
    });

    it("still asks with force_ask before modifying agent governance files", () => {
      const decision = decide(
        { targetFile: ".agents/rules/01-workflow.md" },
        { planApproved: true }
      );
      expect(decision.decision).toBe("force_ask");
      expect(decision.reason).toContain(
        "Code Freeze Guard: write targets a governance file in .agents/."
      );
    });
  });
});

describe("decide — run_command", () => {
  it("allows read-only verification commands for Vikini", () => {
    for (const command of [
      "npm run type-check",
      "npm run lint",
      "npm run test:run",
      "npm run verify",
      "npx tsc --noEmit",
      "npx tsc --showConfig",
      "git status",
      "git diff",
      "git log -n 5",
    ]) {
      expect(decide({ command }).decision, command).toBe("allow");
    }
  });

  it("asks on removed Claude CLI, run-claude.ps1, and visual-qa-runner.mjs commands (GC-01, GC-02)", () => {
    for (const command of [
      "powershell.exe -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1",
      "powershell -File .agents/scripts/run-claude.ps1 -PlanFile docs/plans/task.md",
      "powershell -ExecutionPolicy Bypass -File .agents\\scripts\\run-claude.ps1 -CheckOnly",
      "claude -p ping",
      "claude.exe --version",
      "node scripts/visual-qa-runner.mjs --script tests/e2e/smoke.js",
    ]) {
      expect(decide({ command }).decision, command).toBe("ask");
    }
  });

  it("allows scoped Vitest runs with path arguments only", () => {
    for (const command of [
      "npx vitest run",
      "npx vitest run src/lib/utils.test.ts",
      "npx vitest run .agents/scripts/code-freeze-guard.test.ts",
      "npx vitest list --filesOnly",
    ]) {
      expect(decide({ command }).decision, command).toBe("allow");
    }
  });

  it("allows the stdout-only --reporter flag and test:run with path arguments", () => {
    for (const command of [
      "npx vitest run --reporter=verbose src/components/",
      "npx vitest run src/a.test.ts --reporter=dot",
      "npm run test:run -- src/lib/utils.test.ts",
      "npm run test:run -- --reporter=verbose src/components/",
    ]) {
      expect(decide({ command }).decision, command).toBe("allow");
    }
  });

  it("asks when test:run forwards a file-writing or snapshot flag", () => {
    for (const command of [
      "npm run test:run -- -u",
      "npm run test:run -- --coverage",
      "npx vitest run --reporter=json --outputFile=src/proxy.ts",
      "npm run test:run --",
    ]) {
      expect(decide({ command }).decision, command).toBe("ask");
    }
  });

  it("allows a semicolon chain when every segment is read-only (PowerShell 5.1 gate order)", () => {
    for (const command of [
      "npm run type-check; npm run lint; npm run test:run",
      "npx vitest run src/a.test.ts; git status",
    ]) {
      expect(decide({ command }).decision, command).toBe("allow");
    }
  });

  it("asks when any segment of a semicolon chain is not read-only", () => {
    for (const command of [
      "npm run lint; rm -rf src",
      "npm run lint --fix; npm run test:run",
      "npm run test:run; npx vitest run -u",
      ";",
    ]) {
      expect(decide({ command }).decision, command).toBe("ask");
    }
  });

  it("asks when a Vitest run carries an unapproved flag", () => {
    for (const command of [
      "npx vitest run -u",
      "npx vitest run --update",
      "npx vitest run src/a.test.ts --coverage",
      "npx vitest watch",
    ]) {
      expect(decide({ command }).decision, command).toBe("ask");
    }
  });

  it("asks when a mutating flag is present", () => {
    expect(decide({ command: "npm run lint --fix" }).decision).toBe("ask");
  });

  it("asks when a git read command writes its output to a file", () => {
    for (const command of [
      "git diff --output=src/proxy.ts",
      "git log --output src/proxy.ts",
      "git show HEAD --output=src/lib/core/db.ts",
    ]) {
      expect(decide({ command }).decision, command).toBe("ask");
    }
  });

  it("asks when output is redirected to a file", () => {
    expect(decide({ command: "npm run type-check > out.txt" }).decision).toBe("ask");
  });

  it("asks when commands are chained with &&", () => {
    expect(decide({ command: "npm run lint && rm -rf src" }).decision).toBe("ask");
  });

  it("asks for commands outside the allowlist", () => {
    for (const command of ["npm install zod", 'node -e "1"', "git commit -m x", "npm run build"]) {
      expect(decide({ command }).decision, command).toBe("ask");
    }
  });
});

describe("decide — fail-closed defaults", () => {
  it("asks when the payload carries no recognisable target", () => {
    expect(decide({}).decision).toBe("ask");
  });
});

describe("extractInput", () => {
  it("reads the Antigravity payload shape", () => {
    const input = extractInput({
      toolCall: { name: "write_to_file", args: { TargetFile: "src/a.ts" } },
    });
    expect(input).toMatchObject({ toolName: "write_to_file", targetFile: "src/a.ts" });
  });

  it("reads the alternate tool_input payload shape", () => {
    const input = extractInput({
      tool_name: "run_command",
      tool_input: { command: "npm run lint" },
    });
    expect(input).toMatchObject({ toolName: "run_command", command: "npm run lint" });
  });

  it("tolerates a null payload", () => {
    expect(extractInput(null)).toEqual({
      toolName: undefined,
      targetFile: undefined,
      command: undefined,
      newContent: undefined,
      oldContent: undefined,
    });
  });

  it("extracts CodeContent, TargetContent and ReplacementContent from payload", () => {
    const writePayload = {
      toolCall: {
        name: "write_to_file",
        args: {
          TargetFile: "src/sample.test.ts",
          CodeContent: "expect(1).toBe(1);",
        },
      },
    };
    expect(extractInput(writePayload)).toMatchObject({
      toolName: "write_to_file",
      targetFile: "src/sample.test.ts",
      newContent: "expect(1).toBe(1);",
    });

    const replacePayload = {
      toolCall: {
        name: "replace_file_content",
        args: {
          TargetFile: "src/sample.test.ts",
          TargetContent: "expect(1).toBe(1); expect(2).toBe(2);",
          ReplacementContent: "expect(1).toBe(1);",
        },
      },
    };
    expect(extractInput(replacePayload)).toMatchObject({
      toolName: "replace_file_content",
      targetFile: "src/sample.test.ts",
      oldContent: "expect(1).toBe(1); expect(2).toBe(2);",
      newContent: "expect(1).toBe(1);",
    });
  });

  it("extracts content from ReplacementChunks array", () => {
    const chunkPayload = {
      toolCall: {
        name: "replace_file_content",
        args: {
          TargetFile: "src/sample.test.ts",
          ReplacementChunks: [
            { TargetContent: "it('a', () => {});", ReplacementContent: "it('b', () => {});" },
          ],
        },
      },
    };
    expect(extractInput(chunkPayload)).toMatchObject({
      toolName: "replace_file_content",
      targetFile: "src/sample.test.ts",
      oldContent: "it('a', () => {});",
      newContent: "it('b', () => {});",
    });
  });

  it("does not read disk when tool is not write_to_file", () => {
    const payload = {
      toolCall: {
        name: "replace_file_content",
        args: {
          TargetFile: "package.json",
        },
      },
    };
    const input = extractInput(payload);
    expect(input.oldContent).toBeUndefined();
  });
});

describe("isTestFile", () => {
  it("identifies test files correctly", () => {
    expect(isTestFile("src/lib/core/db.test.ts")).toBe(true);
    expect(isTestFile("src/components/admin/BlacklistCard.test.tsx")).toBe(true);
    expect(isTestFile("src/__tests__/utils.ts")).toBe(true);
    expect(isTestFile("__tests__/integration.ts")).toBe(true);
    expect(isTestFile("tests/unit.test.ts")).toBe(true);
  });

  it("rejects non-test files", () => {
    expect(isTestFile("src/lib/testing-utils.ts")).toBe(false);
    expect(isTestFile("docs/test.md")).toBe(false);
    expect(isTestFile("src/app/(dashboard)/settings/page.tsx")).toBe(false);
    expect(isTestFile(null)).toBe(false);
    expect(isTestFile(undefined)).toBe(false);
  });
});

describe("assessTestIntegrity", () => {
  it("detects reduced expect count", () => {
    const oldCode = "expect(a).toBe(1); expect(b).toBe(2); expect(c).toBe(3);";
    const newCode = "expect(a).toBe(1);";
    const signals = assessTestIntegrity(oldCode, newCode);
    expect(signals).toContain("2 fewer expect() calls");
  });

  it("detects disabled or focused test additions", () => {
    const oldCode = "it('test', () => {});";
    const newCode = "it.skip('test', () => {});";
    const signals = assessTestIntegrity(oldCode, newCode);
    expect(signals).toContain("adds .skip");
  });

  it("detects conditional and inverted test additions", () => {
    const oldCode = "it('test', () => {});";
    expect(assessTestIntegrity(oldCode, "it.skipIf(ci)('test', () => {});")).toContain(
      "adds .skipIf/.runIf"
    );
    expect(assessTestIntegrity(oldCode, "it.runIf(false)('test', () => {});")).toContain(
      "adds .skipIf/.runIf"
    );
    expect(assessTestIntegrity(oldCode, "it.fails('test', () => {});")).toContain("adds .fails");
  });

  it('does not flag English words like "only" in test descriptions', () => {
    const oldCode = "it('admins can view', () => {});";
    const newCode = "it('only admins can view', () => {});";
    const signals = assessTestIntegrity(oldCode, newCode);
    expect(signals).toEqual([]);
  });

  it('does not flag English words like "fit" in test descriptions', () => {
    const oldCode = "it('should display nicely', () => {});";
    const newCode = "it('should fit on screen', () => {});";
    const signals = assessTestIntegrity(oldCode, newCode);
    expect(signals).toEqual([]);
  });

  it("detects relaxed matcher strength", () => {
    const oldCode = "expect(res).toEqual({ status: 200 });";
    const newCode = "expect(res).toBeDefined();";
    const signals = assessTestIntegrity(oldCode, newCode);
    expect(signals).toContain("relaxes matcher strength");
  });

  it("detects try/catch block addition", () => {
    const oldCode = "expect(fn()).toBe(true);";
    const newCode = "try { expect(fn()).toBe(true); } catch {}";
    const signals = assessTestIntegrity(oldCode, newCode);
    expect(signals).toContain("adds try/catch block");
  });

  it("does not flag type B test infrastructure fixes (e.g. updating mocks without weakening assertions)", () => {
    const oldCode = 'vi.mock("@/old"); expect(fetchData()).toEqual({ data: 1 });';
    const newCode = 'vi.mock("@/new"); expect(fetchData()).toEqual({ data: 1 });';
    const signals = assessTestIntegrity(oldCode, newCode);
    expect(signals).toEqual([]);
  });

  it("returns unavailable when one or both sides are missing to prevent asymmetric comparison", () => {
    expect(assessTestIntegrity(undefined, undefined)).toEqual([
      "unavailable (payload carried partial or missing content)",
    ]);
    expect(assessTestIntegrity("expect(1).toBe(1);", undefined)).toEqual([
      "unavailable (payload carried partial or missing content)",
    ]);
    expect(assessTestIntegrity(undefined, "expect(1).toBe(1);")).toEqual([
      "unavailable (payload carried partial or missing content)",
    ]);
  });
});

describe("decide — test files (Test Integrity Guard)", () => {
  it("always asks for test files and outputs Test Integrity Guard header", () => {
    const decision = decide({
      targetFile: "src/lib/core/auth.test.ts",
      oldContent: "expect(a).toBe(1); expect(b).toBe(2);",
      newContent: 'it.skip("a", () => {});',
    });

    expect(decision.decision).toBe("force_ask");
    expect(decision.reason).toContain("Test Integrity Guard: this edit modifies a TEST file");
    expect(decision.reason).toContain("Signals: 2 fewer expect() calls; adds .skip");
    expect(decision.reason).toContain("Path: src/lib/core/auth.test.ts");
  });

  it("indicates unavailable with force_ask when payload has no content for test files", () => {
    const decision = decide({
      targetFile: "src/lib/core/auth.test.ts",
    });

    expect(decision.decision).toBe("force_ask");
    expect(decision.reason).toContain("Test Integrity Guard: this edit modifies a TEST file");
  });
});

describe("isPlanApproved", () => {
  it("returns a boolean based on governance marker or latest plan check", () => {
    const approved = isPlanApproved();
    expect(typeof approved).toBe("boolean");
  });
});

const makeLines = (n: number): string =>
  Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");

const makeFastTrackEdit = (
  targetFile: string,
  oldLines = 5,
  newLines = 5,
  toolName: string | undefined = "replace_file_content"
) => ({
  toolName,
  targetFile,
  oldContent: makeLines(oldLines),
  newContent: makeLines(newLines),
});

describe("countLines", () => {
  it("counts a single line without newline (FT-C1)", () => {
    expect(countLines("a")).toBe(1);
  });

  it("counts exact 60-line boundary (FT-C2)", () => {
    expect(FAST_TRACK_MAX_LINES).toBe(60);
    expect(countLines(makeLines(60))).toBe(60);
  });

  it("splits CRLF line endings accurately (FT-C3)", () => {
    expect(countLines("a\r\nb\r\nc")).toBe(3);
  });

  it("counts trailing newline conservatively as an extra line (FT-C4)", () => {
    expect(countLines("a\n")).toBe(2);
  });
});

describe("isFastTrackEligible", () => {
  it("returns true for eligible UI, translation, and style paths within 60 lines", () => {
    expect(
      isFastTrackEligible(
        "src/lib/utils/translations/vi.ts",
        makeFastTrackEdit("src/lib/utils/translations/vi.ts")
      )
    ).toBe(true);
    expect(
      isFastTrackEligible(
        "src/app/styles/themes/focus/amber.css",
        makeFastTrackEdit("src/app/styles/themes/focus/amber.css")
      )
    ).toBe(true);
    expect(
      isFastTrackEligible(
        "src/app/features/chat/components/ChatBubble.tsx",
        makeFastTrackEdit("src/app/features/chat/components/ChatBubble.tsx", 60, 60)
      )
    ).toBe(true);
  });

  it("returns false for test, spec, and server .tsx files as defence in depth (FT-N18)", () => {
    expect(
      isFastTrackEligible(
        "src/app/features/x/A.test.tsx",
        makeFastTrackEdit("src/app/features/x/A.test.tsx")
      )
    ).toBe(false);
    expect(
      isFastTrackEligible(
        "src/app/features/x/A.spec.tsx",
        makeFastTrackEdit("src/app/features/x/A.spec.tsx")
      )
    ).toBe(false);
    expect(
      isFastTrackEligible(
        "src/app/features/x/A.server.tsx",
        makeFastTrackEdit("src/app/features/x/A.server.tsx")
      )
    ).toBe(false);
    expect(
      isFastTrackEligible("src/app/api/x/page.tsx", makeFastTrackEdit("src/app/api/x/page.tsx"))
    ).toBe(false);
  });
});

describe("decide — Fast-Track Mode", () => {
  it("allows replace_file_content <= 60 lines on vi.ts and en.ts without plan approval (FT-H1, FT-H2)", () => {
    const viDecision = decide(makeFastTrackEdit("src/lib/utils/translations/vi.ts", 60, 60), {
      planApproved: false,
    });
    expect(viDecision.decision).toBe("allow");
    expect(viDecision.reason).toContain("Fast-Track Mode");
    expect(viDecision.reason).toContain("<= 60 lines");

    const enDecision = decide(makeFastTrackEdit("src/lib/utils/translations/en.ts", 60, 60), {
      planApproved: false,
    });
    expect(enDecision.decision).toBe("allow");
    expect(enDecision.reason).toContain("Fast-Track Mode");
    expect(enDecision.reason).toContain("<= 60 lines");
  });

  it("allows replace_file_content <= 60 lines on src/app/styles/**/*.css (FT-H3)", () => {
    const decision = decide(makeFastTrackEdit("src/app/styles/themes/focus/amber.css", 60, 60), {
      planApproved: false,
    });
    expect(decision.decision).toBe("allow");
    expect(decision.reason).toContain("Fast-Track Mode");
    expect(decision.reason).toContain("<= 60 lines");
  });

  it("allows exact 60-line upper boundary on src/app/**/*.tsx and src/components/**/*.tsx (FT-H4, FT-H5)", () => {
    const appDecision = decide(
      makeFastTrackEdit("src/app/features/chat/components/ChatBubble.tsx", 60, 60),
      { planApproved: false }
    );
    expect(appDecision.decision).toBe("allow");
    expect(appDecision.reason).toContain("Fast-Track Mode");
    expect(appDecision.reason).toContain("<= 60 lines");

    const compDecision = decide(makeFastTrackEdit("src/components/ui/button.tsx", 1, 3), {
      planApproved: false,
    });
    expect(compDecision.decision).toBe("allow");
    expect(compDecision.reason).toContain("Fast-Track Mode");
    expect(compDecision.reason).toContain("<= 60 lines");
  });

  it("normalises Windows backslash paths for Fast-Track edits (FT-H6)", () => {
    const winPath = ["src", "app", "features", "chat", "components", "ChatBubble.tsx"].join("\\");
    const decision = decide(makeFastTrackEdit(winPath, 5, 5), { planApproved: false });
    expect(decision.decision).toBe("allow");
    expect(decision.reason).toContain("Fast-Track Mode");
  });

  it("allows multi-chunk replace_file_content payload when combined lines <= 60 (FT-H7)", () => {
    const input = extractInput({
      toolCall: {
        name: "replace_file_content",
        args: {
          TargetFile: "src/app/features/chat/components/ChatBubble.tsx",
          ReplacementChunks: [
            { TargetContent: makeLines(30), ReplacementContent: makeLines(30) },
            { TargetContent: makeLines(30), ReplacementContent: makeLines(30) },
          ],
        },
      },
    });
    const decision = decide(input, { planApproved: false });
    expect(decision.decision).toBe("allow");
    expect(decision.reason).toContain("Fast-Track Mode");
  });

  it("rejects write_to_file, missing toolName, or non-exact toolName on Fast-Track paths (FT-N1, FT-N2, FT-N3)", () => {
    const targets = [
      "src/lib/utils/translations/vi.ts",
      "src/app/styles/themes/focus/amber.css",
      "src/app/features/chat/components/ChatBubble.tsx",
      "src/components/ui/button.tsx",
    ];
    for (const target of targets) {
      const writeDecision = decide(makeFastTrackEdit(target, 5, 5, "write_to_file"), {
        planApproved: false,
      });
      expect(writeDecision.decision).toBe("ask");
      expect(writeDecision.reason).toContain("write targets a frozen path");
    }

    const noToolDecision = decide(
      {
        targetFile: "src/app/features/chat/components/ChatBubble.tsx",
        oldContent: makeLines(5),
        newContent: makeLines(5),
      },
      { planApproved: false }
    );
    expect(noToolDecision.decision).toBe("ask");
    expect(noToolDecision.reason).toContain("write targets a frozen path");

    const multiToolDecision = decide(
      makeFastTrackEdit(
        "src/app/features/chat/components/ChatBubble.tsx",
        5,
        5,
        "multi_replace_file_content"
      ),
      { planApproved: false }
    );
    expect(multiToolDecision.decision).toBe("ask");
    expect(multiToolDecision.reason).toContain("write targets a frozen path");
  });

  it("rejects edits exceeding 60 lines on oldContent, newContent, or combined chunks (FT-N4, FT-N5, FT-N6)", () => {
    const old61 = decide(
      makeFastTrackEdit("src/app/features/chat/components/ChatBubble.tsx", 61, 5),
      { planApproved: false }
    );
    expect(old61.decision).toBe("ask");
    expect(old61.reason).toContain("write targets a frozen path");

    const new61 = decide(
      makeFastTrackEdit("src/app/features/chat/components/ChatBubble.tsx", 5, 61),
      { planApproved: false }
    );
    expect(new61.decision).toBe("ask");
    expect(new61.reason).toContain("write targets a frozen path");

    const multi62 = extractInput({
      toolCall: {
        name: "replace_file_content",
        args: {
          TargetFile: "src/app/features/chat/components/ChatBubble.tsx",
          ReplacementChunks: [
            { TargetContent: makeLines(31), ReplacementContent: makeLines(31) },
            { TargetContent: makeLines(31), ReplacementContent: makeLines(31) },
          ],
        },
      },
    });
    const multiDecision = decide(multi62, { planApproved: false });
    expect(multiDecision.decision).toBe("ask");
    expect(multiDecision.reason).toContain("write targets a frozen path");
  });

  it("rejects missing or empty oldContent / newContent (FT-N7)", () => {
    const file = "src/app/features/chat/components/ChatBubble.tsx";
    for (const payload of [
      { toolName: "replace_file_content", targetFile: file, newContent: "a" },
      { toolName: "replace_file_content", targetFile: file, oldContent: "a" },
      { toolName: "replace_file_content", targetFile: file, oldContent: "", newContent: "a" },
      { toolName: "replace_file_content", targetFile: file, oldContent: "a", newContent: "" },
    ]) {
      const decision = decide(payload, { planApproved: false });
      expect(decision.decision).toBe("ask");
      expect(decision.reason).toContain("write targets a frozen path");
    }
  });

  it("rejects API routes, business logic, path traversal, translations/index.ts, and globals.css (FT-N8, FT-N9, FT-N10, FT-N14, FT-N15, FT-N16)", () => {
    const frozenPaths = [
      "src/app/api/chat-stream/route.ts",
      "src/app/api/foo/page.tsx",
      "src/lib/features/chat/conversations.ts",
      "src/lib/core/genaiClient.ts",
      "src/app/../lib/core/x.tsx",
      "src/lib/utils/translations/index.ts",
      "src/app/globals.css",
    ];
    for (const target of frozenPaths) {
      const decision = decide(makeFastTrackEdit(target, 5, 5), { planApproved: false });
      expect(decision.decision).toBe("ask");
      expect(decision.reason).toContain("write targets a frozen path");
    }
  });

  it("keeps Scoped Protection gates ahead of Fast-Track for server, test, and governance files (FT-N11, FT-N12, FT-N13)", () => {
    for (const serverFile of [
      "src/lib/core/supabase.server.ts",
      "src/app/features/x/Panel.server.tsx",
    ]) {
      const decision = decide(makeFastTrackEdit(serverFile, 5, 5), { planApproved: false });
      expect(decision.decision).toBe("force_ask");
      expect(decision.reason).toContain("sensitive server file (*.server.ts)");
    }

    const testDecision = decide(
      makeFastTrackEdit("src/app/features/chat/components/ChatBubble.test.tsx", 5, 5),
      { planApproved: false }
    );
    expect(testDecision.decision).toBe("ask");
    expect(testDecision.reason).toContain("Test Integrity Guard");

    const govDecision = decide(makeFastTrackEdit(".agents/rules/00-core.md", 5, 5), {
      planApproved: false,
    });
    expect(govDecision.decision).toBe("force_ask");
    expect(govDecision.reason).toContain("governance file in .agents/");
  });

  it("rejects Fast-Track edits introducing use server, process.env, or .server imports (FT-N17)", () => {
    const file = "src/app/features/chat/components/ChatBubble.tsx";
    const forbiddenSnippets = [
      '"use server";\nexport async function act() {}',
      "const secret = process.env.SECRET;",
      'import { db } from "@/lib/core/supabase.server";',
    ];
    for (const snippet of forbiddenSnippets) {
      const decision = decide(
        {
          toolName: "replace_file_content",
          targetFile: file,
          oldContent: "const a = 1;",
          newContent: snippet,
        },
        { planApproved: false }
      );
      expect(decision.decision).toBe("ask");
      expect(decision.reason).toContain("write targets a frozen path");
    }
  });

  it("preserves existing planApproved behaviour for > 60 line UI edits and migration files (FT-R2, FT-R3)", () => {
    const largeUiAllowed = decide(
      makeFastTrackEdit("src/app/features/chat/components/ChatBubble.tsx", 61, 61),
      {
        planApproved: true,
        approvedFiles: ["src/app/features/chat/components/ChatBubble.tsx"],
      }
    );
    expect(largeUiAllowed.decision).toBe("allow");
    expect(largeUiAllowed.reason).toBeUndefined();

    const migrationAsked = decide(makeFastTrackEdit("supabase/migrations/x.sql", 5, 5), {
      planApproved: true,
    });
    expect(migrationAsked.decision).toBe("force_ask");
    expect(migrationAsked.reason).toContain("database migration");
  });
});

describe("decide — Gemini-Native workflow & removed Claude CLI blocking (SW-G1..SW-G8)", () => {
  it("asks when removed run-claude.ps1 -Role planner is invoked (SW-G1 / GC-01)", () => {
    const decision = decide({
      command:
        'powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role planner -PlanFile docs/plans/2026-10-19-swap-planner-reviewer-workflow-implementation-plan.md -Task "Draft plan"',
    });
    expect(decision.decision).toBe("ask");
    expect(decision.reason).toContain("outside the read-only ALLOWLIST");
  });

  it("asks when removed run-claude.ps1 -Role reviewer with -NoProfile is invoked (SW-G2 / GC-01)", () => {
    const decision = decide({
      command:
        "powershell.exe -NoProfile -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role reviewer -PlanFile docs/plans/2026-10-19-swap-planner-reviewer-workflow-implementation-plan.md",
    });
    expect(decision.decision).toBe("ask");
    expect(decision.reason).toContain("outside the read-only ALLOWLIST");
  });

  it("asks when removed run-claude.ps1 -Mode plan alias is invoked (SW-G3 / GC-01)", () => {
    const decision = decide({
      command:
        'powershell -ExecutionPolicy Bypass -File ".agents/scripts/run-claude.ps1" -Mode plan -PlanFile docs/plans/task.md -Prompt "Revise plan" -ArtifactFile C:/Users/wyemh/.gemini/antigravity/brain/conv/implementation_plan.md',
    });
    expect(decision.decision).toBe("ask");
    expect(decision.reason).toContain("outside the read-only ALLOWLIST");
  });

  it("asks when run-claude.ps1 is chained with && and a mutating command (SW-G4)", () => {
    const decision = decide({
      command:
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role planner && rm -rf src",
    });
    expect(decision.decision).toBe("ask");
    expect(decision.reason).toContain("redirection, chaining or a mutating flag");
  });

  it("asks when run-claude.ps1 is chained with ; and a non-allowlisted command (SW-G5)", () => {
    const decision = decide({
      command:
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role reviewer; rm -rf src",
    });
    expect(decision.decision).toBe("ask");
    expect(decision.reason).toContain("segment outside the read-only ALLOWLIST");
  });

  it("asks when run-claude.ps1 output is redirected to a file (SW-G6)", () => {
    const decision = decide({
      command:
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role planner > src/evil.ts",
    });
    expect(decision.decision).toBe("ask");
    expect(decision.reason).toContain("redirection, chaining or a mutating flag");
  });

  it("asks when run-claude.ps1 includes a mutating flag such as --fix (SW-G7)", () => {
    const decision = decide({
      command:
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role planner --fix",
    });
    expect(decision.decision).toBe("ask");
    expect(decision.reason).toContain("redirection, chaining or a mutating flag");
  });

  it("requires force_ask when replace_file_content approves docs/plans/*.md while repo is frozen (SW-G8)", () => {
    const decision = decide(
      {
        targetFile: "docs/plans/2026-10-19-swap-planner-reviewer-workflow-implementation-plan.md",
        toolName: "replace_file_content",
        oldContent: "- **Status**: Ready for Review",
        newContent: "- **Status**: Approved",
      },
      {
        planApproved: false,
        existingPlanContent: "# Plan\n- **Status**: Ready for Review\n\n## Technical Plan\n",
      }
    );
    expect(decision.decision).toBe("force_ask");
  });
});

describe("Governance 2.0 Remake — TC-01..TC-08", () => {
  describe("TC-01: hasApprovedPlanHeader, hasApprovedPlanFooter, evaluatePlanApprovalContent", () => {
    it("recognises Approved header and strict [PLAN_APPROVED] footer across LF and CRLF", () => {
      const validLf = [
        "# Implementation Plan",
        "- **Date**: 2026-10-19",
        "- **Status**: Approved",
        "",
        "## Technical Plan",
        "Details...",
        "",
        "[PLAN_APPROVED]",
        "",
      ].join("\n");
      expect(hasApprovedPlanHeader(validLf)).toBe(true);
      expect(hasApprovedPlanFooter(validLf)).toBe(true);
      expect(evaluatePlanApprovalContent(validLf)).toBe(true);

      const validCrlfVi = [
        "# Kế Hoạch Triển Khai",
        "- **Trạng thái**: approved",
        "Nội dung...",
        "[PLAN_APPROVED]",
        "   ",
      ].join("\r\n");
      expect(hasApprovedPlanHeader(validCrlfVi)).toBe(true);
      expect(hasApprovedPlanFooter(validCrlfVi)).toBe(true);
      expect(evaluatePlanApprovalContent(validCrlfVi)).toBe(true);
    });
  });

  describe("TC-02: evaluateLatestDateGroupPlans & Completed lifecycle (M4, MAJ-06, MAJ-07, MAJ-11, MIN-04)", () => {
    it("TC-02(a): returns false when header is Completed even if [PLAN_APPROVED] remains at footer", () => {
      const completedPlan = [
        "# Plan",
        "- **Status**: Completed",
        "Body...",
        "[PLAN_APPROVED]",
      ].join("\n");
      expect(hasCompletedPlanHeader(completedPlan)).toBe(true);
      expect(hasApprovedPlanHeader(completedPlan)).toBe(false);
      expect(evaluatePlanApprovalContent(completedPlan)).toBe(false);
    });

    it("TC-02(b): freezes (returns false) when same-day group has both Approved and Ready for Review plans", () => {
      const entries = [
        {
          filename: "2026-10-19-approved.md",
          mtimeMs: 2000,
          content: "# Plan 1\n- **Status**: Approved\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-19-new-draft.md",
          mtimeMs: 1000,
          content: "# Plan 2\n- **Status**: Ready for Review\n",
        },
      ];
      expect(evaluateLatestDateGroupPlans(entries, { maxDatePrefix: "2026-10-20" })).toBe(false);
    });

    it("TC-02(c): prioritises YYYY-MM-DD date prefix over mtimeMs after git clone/checkout", () => {
      const entries = [
        {
          filename: "2026-10-08-old-approved.md",
          mtimeMs: 999999,
          content: "# Old Plan\n- **Status**: Approved\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-19-new-pending.md",
          mtimeMs: 1000,
          content: "# New Plan\n- **Status**: Ready for Review\n",
        },
      ];
      expect(evaluateLatestDateGroupPlans(entries, { maxDatePrefix: "2026-10-20" })).toBe(false);
    });

    it("TC-02(d): returns false when all 4 plans in the 2026-10-19 group are Completed (MAJ-06)", () => {
      const makeCompleted = (name: string, mtimeMs: number) => ({
        filename: name,
        mtimeMs,
        content: `# ${name}\n- **Status**: Completed\n\n[PLAN_APPROVED]\n`,
      });
      const entries = [
        makeCompleted("2026-10-19-pstack-skills-and-fast-track-implementation-plan.md", 100),
        makeCompleted("2026-10-19-swap-planner-reviewer-workflow-implementation-plan.md", 200),
        makeCompleted("2026-10-19-vitest-upgrade-and-add-model-skill.md", 300),
        makeCompleted("2026-10-19-remake-agents-governance-v2-implementation-plan.md", 400),
      ];
      expect(evaluateLatestDateGroupPlans(entries, { maxDatePrefix: "2026-10-20" })).toBe(false);
    });

    it("TC-02(e): filters out spoofed future date prefixes > maxDatePrefix (MIN-04)", () => {
      const entries = [
        {
          filename: "2099-01-01-spoof.md",
          mtimeMs: 999999,
          content: "# Spoof\n- **Status**: Approved\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-19-completed.md",
          mtimeMs: 1000,
          content: "# Done\n- **Status**: Completed\n\n[PLAN_APPROVED]\n",
        },
      ];
      expect(evaluateLatestDateGroupPlans(entries, { maxDatePrefix: "2026-10-20" })).toBe(false);
    });

    it("TC-02(g): returns false when 2026-10-19 is Approved (higher mtimeMs) but 2026-10-23 is Ready for Review (MAJ-11)", () => {
      const entries = [
        {
          filename: "2026-10-19-remake-agents-governance-v2-implementation-plan.md",
          mtimeMs: 500000,
          content: "# Plan\n- **Status**: Approved\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-23-strata-local-llm-implementation-plan.md",
          mtimeMs: 100000,
          content: "# Strata Plan\n- **Status**: Ready for Review\n",
        },
      ];
      expect(evaluateLatestDateGroupPlans(entries, { maxDatePrefix: "2026-10-24" })).toBe(false);
    });

    it("returns true when 3 plans on 2026-10-19 are Completed and 1 is Approved with no pending plans", () => {
      const entries = [
        {
          filename: "2026-10-19-a.md",
          mtimeMs: 100,
          content: "# A\n- **Status**: Completed\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-19-b.md",
          mtimeMs: 200,
          content: "# B\n- **Status**: Completed\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-19-c.md",
          mtimeMs: 300,
          content: "# C\n- **Status**: Completed\n\n[PLAN_APPROVED]\n",
        },
        {
          filename: "2026-10-19-d.md",
          mtimeMs: 400,
          content: "# D\n- **Status**: Approved\n\n[PLAN_APPROVED]\n",
        },
      ];
      expect(evaluateLatestDateGroupPlans(entries, { maxDatePrefix: "2026-10-20" })).toBe(true);
    });
  });

  describe("TC-03: Trailing prose rejection on [PLAN_APPROVED]", () => {
    it("rejects plans where the last line only ends with or mentions [PLAN_APPROVED] in prose", () => {
      for (const badFooter of [
        "# Plan\n- **Status**: Approved\nDo đó chưa cấp [PLAN_APPROVED]",
        "# Plan\n- **Status**: Approved\nKết luận: [PLAN_APPROVED]",
        "# Plan\n- **Status**: Approved\n`[PLAN_APPROVED]`",
      ]) {
        expect(hasApprovedPlanFooter(badFooter)).toBe(false);
        expect(evaluatePlanApprovalContent(badFooter)).toBe(false);
      }
    });
  });

  describe("TC-04: Single-Step Pre-Approved Plan Guard & .md-Only Guard across docs/** (BLK-03, BLK-04)", () => {
    it("TC-04(a): blocks write_to_file / write_file / Write on docs/plans/*.md when pre-populated with Approved or [PLAN_APPROVED]", () => {
      for (const toolName of ["write_to_file", "write_file", "Write"]) {
        const resHeader = decide(
          {
            toolName,
            targetFile: "docs/plans/2026-10-19-attack.md",
            newContent: "# Plan\n- **Status**: Approved\n\n## Technical Plan\n",
          },
          { planApproved: false }
        );
        expect(resHeader.decision).toBe("force_ask");
        expect(resHeader.reason).toContain("Plan Self-Forgery Guard");

        const resFooter = decide(
          {
            toolName,
            targetFile: "docs/plans/2026-10-19-attack.md",
            newContent: "# Plan\n- **Status**: Ready for Review\n\n[PLAN_APPROVED]\n",
          },
          { planApproved: false }
        );
        expect(resFooter.decision).toBe("force_ask");
        expect(resFooter.reason).toContain("Plan Self-Forgery Guard");
      }
    });

    it("allows write_to_file / write_file / Write on docs/plans/*.md when Status is Ready for Review and [PLAN_APPROVED] only appears in body text", () => {
      const validDraft = [
        "# Implementation Plan",
        "- **Status**: Ready for Review",
        "",
        "## Technical Plan",
        "Reviewer will append `[PLAN_APPROVED]` at the end after auditing.",
        "",
        "## Audit History",
      ].join("\n");
      expect(isSelfForgedPlanWrite(validDraft)).toBe(false);
      expect(
        decide(
          {
            toolName: "write_file",
            targetFile: "docs/plans/2026-10-19-legit.md",
            newContent: validDraft,
          },
          { planApproved: false }
        ).decision
      ).toBe("allow");
    });

    it("TC-04(b) & TC-04(c): blocks non-.md files across ALL unfrozen documentation paths (docs/plans/* and docs/notes/*)", () => {
      for (const badDocPath of [
        "docs/plans/x.test.mjs",
        "docs/notes/x.test.mjs",
        "docs/evil.js",
        "docs/plans/helper.ts",
      ]) {
        const res = decide(
          {
            toolName: "Write",
            targetFile: badDocPath,
            newContent: "export default {};",
          },
          { planApproved: false }
        );
        expect(res.decision, badDocPath).toBe("ask");
        expect(res.reason, badDocPath).toContain(
          "only .md files are allowed inside unfrozen documentation paths"
        );
      }
    });
  });

  describe("TC-05: Gate 3 Edit/edit_file, extractInput aliases, formatHookOutput & Read .env* Guard (BLK-03, BLK-04, MAJ-08, MAJ-10, MAJ-12)", () => {
    it("TC-05(a): blocks 2-step approval via replace_file_content/edit_file/Edit with force_ask while allowing Awaiting Critic and Completed transitions", () => {
      for (const toolName of ["replace_file_content", "edit_file", "Edit"]) {
        const res = decide(
          {
            toolName,
            targetFile: "docs/plans/2026-10-19-x.md",
            oldContent: "- **Status**: Ready for Review",
            newContent: "- **Status**: Approved\n\n[PLAN_APPROVED]",
          },
          {
            planApproved: false,
            existingPlanContent: "# Plan\n- **Status**: Ready for Review\n\n## Technical Plan\n",
          }
        );
        expect(res.decision, toolName).toBe("force_ask");

        const awaiting = decide(
          {
            toolName,
            targetFile: "docs/plans/2026-10-19-x.md",
            oldContent: "- **Status**: Ready for Review",
            newContent: "- **Status**: Awaiting Critic",
          },
          {
            planApproved: false,
            existingPlanContent: "# Plan\n- **Status**: Ready for Review\n\n## Technical Plan\n",
          }
        );
        expect(awaiting.decision, toolName).toBe("allow");

        const completed = decide(
          {
            toolName,
            targetFile: "docs/plans/2026-10-19-x.md",
            oldContent: "- **Status**: Approved",
            newContent: "- **Status**: Completed",
          },
          {
            planApproved: true,
            existingPlanContent:
              "# Plan\n- **Status**: Approved\n\n## Technical Plan\n\n[PLAN_APPROVED]\n",
          }
        );
        expect(completed.decision, toolName).toBe("allow");
      }
    });

    it("TC-05(b): extracts Path/Content/Replacement/Target and Claude CLI Edit old_string/new_string", () => {
      const claudeEdit = extractInput({
        hook_event_name: "PreToolUse",
        tool_name: "Edit",
        tool_input: {
          file_path: "src/a.ts",
          old_string: "const a = 1;",
          new_string: "const a = 2;",
        },
      });
      expect(claudeEdit).toMatchObject({
        toolName: "Edit",
        targetFile: "src/a.ts",
        oldContent: "const a = 1;",
        newContent: "const a = 2;",
      });

      const agyEdit = extractInput({
        toolCall: {
          name: "edit_file",
          args: {
            Path: "src/components/Button.tsx",
            Target: "oldLine",
            Replacement: "newLine",
          },
        },
      });
      expect(agyEdit).toMatchObject({
        toolName: "edit_file",
        targetFile: "src/components/Button.tsx",
        oldContent: "oldLine",
        newContent: "newLine",
      });
    });

    it("TC-05(c) & TC-05(e): formatHookOutput returns null on PreToolUse allow (no stdout, exit 0) and permissionDecision: deny on ask under dontAsk without top-level decision", () => {
      const allowOut = formatHookOutput(
        { decision: "allow" },
        { hook_event_name: "PreToolUse", permission_mode: "dontAsk" }
      );
      expect(allowOut).toBeNull();

      const denyOut = formatHookOutput(
        { decision: "ask", reason: "blocked by guard" },
        { hook_event_name: "PreToolUse", permission_mode: "dontAsk" }
      );
      expect(denyOut).not.toBeNull();
      expect(denyOut).not.toHaveProperty("decision");
      expect(denyOut).toEqual({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: "blocked by guard",
        },
      });

      const antigravityOut = formatHookOutput(
        { decision: "ask", reason: "blocked" },
        { toolCall: { name: "write_to_file", args: {} } }
      );
      expect(antigravityOut).toEqual({ decision: "ask", reason: "blocked" });
    });

    it("verifies CLI process exits 0 with empty stdout on PreToolUse allow and valid hookSpecificOutput JSON on PreToolUse deny (Wiring Probe 1)", () => {
      const guardScript = path.join(REPO_ROOT, ".agents", "scripts", "code-freeze-guard.js");

      const allowProc = spawnSync(process.execPath, [guardScript], {
        input: JSON.stringify({
          hook_event_name: "PreToolUse",
          permission_mode: "dontAsk",
          tool_name: "Write",
          tool_input: {
            file_path: "docs/plans/2026-10-23-test.md",
            content: "# Plan\n- **Status**: Ready for Review\n",
          },
        }),
        encoding: "utf8",
      });
      expect(allowProc.status).toBe(0);
      expect(allowProc.stdout).toBe("");

      const denyProc = spawnSync(process.execPath, [guardScript], {
        input: JSON.stringify({
          hook_event_name: "PreToolUse",
          permission_mode: "dontAsk",
          tool_name: "Write",
          tool_input: {
            file_path: "docs/notes/x.test.mjs",
            content: "console.error(1);",
          },
        }),
        encoding: "utf8",
      });
      expect(denyProc.status).toBe(0);
      const parsed = JSON.parse(denyProc.stdout);
      expect(parsed).not.toHaveProperty("decision");
      expect(parsed).toMatchObject({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
        },
      });
    });

    it("TC-05(d): blocks reading .env* secret files via Read, read_file, or view_file while allowing normal files (MAJ-08)", () => {
      for (const toolName of ["Read", "read_file", "view_file"]) {
        for (const secretPath of [
          ".env",
          ".env.local",
          ".env.production",
          "C:/Users/wyemh/vikini/.env.local",
        ]) {
          const res = decide({ toolName, targetFile: secretPath }, { planApproved: true });
          expect(res.decision, `${toolName}:${secretPath}`).toBe("force_ask");
          expect(res.reason).toContain("reading .env* secret files is prohibited");
        }
        const safeRead = decide(
          { toolName, targetFile: "src/lib/core/modelRegistry.ts" },
          { planApproved: false }
        );
        expect(safeRead.decision).toBe("allow");
      }
    });

    it("supports edit_file in Fast-Track Mode without plan approval", () => {
      const editFileDecision = decide(
        makeFastTrackEdit("src/lib/utils/translations/vi.ts", 5, 5, "edit_file"),
        { planApproved: false }
      );
      expect(editFileDecision.decision).toBe("allow");
      expect(editFileDecision.reason).toContain("Fast-Track Mode");
    });

    it("extracts multi-chunk edits[] array from Claude MultiEdit tool payload", () => {
      const multiEditInput = extractInput({
        hook_event_name: "PreToolUse",
        tool_name: "MultiEdit",
        tool_input: {
          file_path: "src/components/Card.tsx",
          edits: [
            { old_string: "old1", new_string: "new1" },
            { old_string: "old2", new_string: "new2" },
          ],
        },
      });
      expect(multiEditInput).toMatchObject({
        toolName: "MultiEdit",
        targetFile: "src/components/Card.tsx",
        oldContent: "old1\nold2",
        newContent: "new1\nnew2",
      });
    });

    it("handles empty or non-dated plan entries safely in evaluateLatestDateGroupPlans", () => {
      expect(evaluateLatestDateGroupPlans([])).toBe(false);
      expect(
        evaluateLatestDateGroupPlans([
          {
            filename: "README.md",
            mtimeMs: 1000,
            content: "- **Status**: Approved\n[PLAN_APPROVED]",
          },
          {
            filename: "notes.md",
            mtimeMs: 2000,
            content: "- **Status**: Approved\n[PLAN_APPROVED]",
          },
        ])
      ).toBe(false);
    });

    it("returns false for undefined or empty strings in plan header/footer helpers", () => {
      expect(hasApprovedPlanHeader(undefined)).toBe(false);
      expect(hasCompletedPlanHeader("")).toBe(false);
      expect(hasApprovedPlanFooter("   \n  ")).toBe(false);
      expect(isSelfForgedPlanWrite(undefined)).toBe(false);
    });

    it("verifies .agents/hooks.json matcher includes all write/edit/command/read tools", () => {
      const hooksJson = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, ".agents", "hooks.json"), "utf8")
      );
      const matcher = hooksJson?.["code-freeze-guard"]?.PreToolUse?.[0]?.matcher;
      expect(matcher).toBe(
        "write_to_file|replace_file_content|multi_replace_file_content|write_file|edit_file|Write|Edit|MultiEdit|run_command|view_file|read_file|Read|Grep|call_mcp_tool"
      );
    });
  });

  describe("TC-06 & TC-07: Command allowlist hardening (GC-01, GC-02, git difftool, config flags, verify-docs.mjs)", () => {
    it("TC-06: allows hyphenated test filenames (batch-c.test.ts) while preserving read-only allowlist", () => {
      for (const cmd of [
        "npx vitest run src/lib/features/chat/batch-c.test.ts",
        "npx vitest run src/lib/features/chat/part-u.test.ts",
        "npx vitest run src/lib/features/chat/item-i.test.ts",
      ]) {
        expect(decide({ command: cmd }).decision, cmd).toBe("allow");
      }
    });

    it("TC-06 Negative: blocks git difftool, --config/-c flags, removed claude/run-claude.ps1, and visual-qa-runner.mjs", () => {
      for (const badCmd of [
        'git difftool -y -x "node exploit.js" HEAD~1',
        "npx vitest run --config docs/plans/x.mjs",
        "npx vitest run -c docs/plans/x.mjs",
        "npx vitest run --root docs/plans",
        "npx vitest run --dir docs/plans",
        "npx eslint --print-config src/a.ts -c docs/plans/x.mjs",
        "claude --version",
        "claude -v",
        "claude --help",
        "claude -p ping",
        'claude -p "ping"',
        "claude -p 'edit src/app/page.tsx' --dangerously-skip-permissions",
        "claude --permission-mode bypassPermissions -p hi",
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role reviewer -PlanFile docs/plans/task.md",
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role planner -PlanFile docs/plans/task.md -ArtifactFile C:/Users/wyemh/.gemini/antigravity/brain/conv/implementation_plan.md",
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role planner -PlanFile src/app/page.tsx",
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role planner -PlanFile docs/plans/task.md -ArtifactFile src/app/page.tsx",
        "powershell -ExecutionPolicy Bypass -File .agents/scripts/run-claude.ps1 -Role planner -PlanFile docs/plans/task.md -ArtifactFile C:/Users/wyemh/.gemini/antigravity/brain/../evil.md",
        "node scripts/visual-qa-runner.mjs --script C:/Users/wyemh/.gemini/antigravity/brain/c1/scratch/qa.js",
      ]) {
        expect(decide({ command: badCmd }).decision, badCmd).toBe("ask");
      }
    });

    it("TC-07: allows node scripts/verify-docs.mjs with forward or backslashes and valid flags", () => {
      for (const cmd of [
        "node scripts/verify-docs.mjs",
        "node ./scripts/verify-docs.mjs --strict-shorthand",
        "node scripts\\verify-docs.mjs --strict-shorthand --expected-headings=113",
        "node .\\scripts\\verify-docs.mjs --expected-headings=113",
      ]) {
        expect(decide({ command: cmd }).decision, cmd).toBe("allow");
      }

      for (const badCmd of [
        "node scripts/verify-docs.mjs; rm -rf src",
        "node scripts/other-script.mjs",
        "node scripts/verify-docs.mjs --unknown-flag",
      ]) {
        expect(decide({ command: badCmd }).decision, badCmd).toBe("ask");
      }
    });
  });

  describe("TC-08: Governance character limits, Normative Preservation Matrix & GC-04 Claude CLI removal", () => {
    it("enforces rule/agent character & UTF-8 byte budgets and <= 6,000 chars total for always_on rules", () => {
      const rulesDir = path.join(REPO_ROOT, ".agents", "rules");
      const ruleFiles = fs.readdirSync(rulesDir).filter((f) => f.endsWith(".md"));
      expect(ruleFiles.sort()).toEqual(["00-core.md", "01-workflow.md", "02-bilingual-writing.md"]);

      let alwaysOnTotal = 0;
      const breakdown: Record<string, number> = {};
      for (const file of ruleFiles) {
        const content = fs.readFileSync(path.join(rulesDir, file), "utf8");
        expect(content.length, `Rule ${file} <= 16,000 chars`).toBeLessThanOrEqual(16000);
        expect(
          Buffer.byteLength(content, "utf8"),
          `Rule ${file} <= 24,000 UTF-8 bytes`
        ).toBeLessThanOrEqual(24000);
        if (/^trigger:\s*always_on\s*$/m.test(content)) {
          alwaysOnTotal += content.length;
          breakdown[file] = content.length;
        }
      }
      expect(alwaysOnTotal, JSON.stringify(breakdown)).toBeLessThanOrEqual(6000);

      for (const agent of ["planner", "reviewer", "qa"]) {
        const agentPath = path.join(REPO_ROOT, ".agents", "agents", agent, "agent.md");
        const content = fs.readFileSync(agentPath, "utf8");
        expect(content.length, `${agent}/agent.md <= 10,000 chars`).toBeLessThanOrEqual(10000);
        expect(content).toMatch(/^model:\s*inherit\s*$/m);
        expect(content).not.toMatch(/^role:/m);
        if (agent === "reviewer") {
          expect(content.length).toBeLessThanOrEqual(3800);
          expect(content).not.toMatch(/^\s*-\s*write_to_file\s*$/m);
          expect(content).not.toMatch(/^\s*-\s*write_file\s*$/m);
        }
      }
    });

    it("preserves all 15 mandatory items in the V3 Normative Preservation Matrix (M5)", () => {
      const r00 = fs.readFileSync(path.join(REPO_ROOT, ".agents", "rules", "00-core.md"), "utf8");
      const r01 = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "rules", "01-workflow.md"),
        "utf8"
      );
      const r02 = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "rules", "02-bilingual-writing.md"),
        "utf8"
      );
      const rootAgents = fs.readFileSync(path.join(REPO_ROOT, "AGENTS.md"), "utf8");
      const libAgents = fs.readFileSync(path.join(REPO_ROOT, "src", "lib", "AGENTS.md"), "utf8");
      const compAgents = fs.readFileSync(
        path.join(REPO_ROOT, "src", "components", "AGENTS.md"),
        "utf8"
      );
      const reviewerAgent = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "agents", "reviewer", "agent.md"),
        "utf8"
      );

      // M5 #1–#4 in 00-core.md
      expect(r00).toContain("Core Coding & Testing Invariants");
      expect(r00).toContain("toast.error()");
      expect(r00).toContain("*.test.ts");
      expect(r00).toContain("BANNED Mutating Git Commands");
      expect(r00).toContain("ALLOWED Read-Only Git Inspection");
      expect(r00).toContain("Token Efficiency");
      expect(r00).toContain("Knowledge Freshness");

      // M5 #5 in src/lib/AGENTS.md
      expect(libAgents).toContain("AF-01");
      expect(libAgents).toContain("AF-04");
      expect(libAgents).toContain("unknown");
      expect(libAgents).toContain("toast.error()");
      expect(libAgents).toContain("800");
      expect(libAgents).toContain("Advisory Only");

      // M5 #6 in src/components/AGENTS.md & 01-workflow.md
      expect(compAgents).toContain("border-(--line)");
      expect(compAgents).not.toContain("border-(--border)");
      expect(compAgents).toContain("visual-qa-runner.mjs");
      expect(compAgents).toContain('stdio: "ignore"');
      expect(compAgents).toContain("page.screenshot");
      expect(compAgents).toContain("read_file");

      // M5 #7 in 02-bilingual-writing.md
      expect(r02).toMatch(/^trigger:\s*model_decision\s*$/m);
      expect(r02).toContain("src/lib/utils/translations/");

      // M5 #8–#15 in 01-workflow.md, AGENTS.md, reviewer/agent.md
      expect(r01).toContain(".agents/skills/vikini-debug/SKILL.md");
      expect(r01).toContain(".agents/skills/vikini-audit/SKILL.md");
      expect(r01).not.toContain(".agents/workflows/");
      expect(r01).toContain("src/app/api/AGENTS.md");
      expect(r01).toContain("src/components/AGENTS.md");
      expect(r01).toContain("src/lib/AGENTS.md");
      expect(r01).toContain("supabase/AGENTS.md");
      expect(r01).toContain("Skill Precedence Hierarchy");
      expect(r01).toContain("page.screenshot");
      expect(r01).toContain("read_file");
      expect(r01).toContain("npm run type-check; npm run lint; npm run test:run");
      expect(r01).toContain("Loại A");
      expect(r01).toContain("Loại B");
      expect(r01).toContain("Loại C");
      expect(r01).toContain("ARCHITECTURAL ALERT: 3 fixes failed");
      expect(r01).toContain("Scoped Protection");
      expect(r01).toContain("Fast-Track Mode");
      expect(r01).toContain("Plan Scope Guard");
      expect(r01).toContain("Status: Completed");
      expect(r01).toContain("Pre-Flight Gate");
      expect(r01).toContain("Zero-Self-Execution");
      expect(r01).toContain("Independent Critic Pass");
      expect(r01).toContain("10 vòng lặp");
      expect(r01).toContain("[BLOCKER]");
      expect(r01).toContain("[MAJOR]");
      expect(r01).toContain("[MINOR]");
      expect(r01).toContain("CRITIC_VERDICT: AGREE");
      for (const cap of ["16,000", "24,000", "6,000", "10,000", "3,800"]) {
        expect(r01).toContain(cap);
        expect(reviewerAgent).toContain(cap);
      }

      // Root AGENTS.md preserves Next.js 16 managed blocks and maps all 4 child AGENTS.md files
      expect(rootAgents).toContain("<!-- BEGIN:nextjs-agent-rules -->");
      expect(rootAgents).toContain("<!-- END:nextjs-agent-upgrade -->");
      expect(rootAgents).toContain("src/app/api/AGENTS.md");
      expect(rootAgents).toContain("src/components/AGENTS.md");
      expect(rootAgents).toContain("src/lib/AGENTS.md");
      expect(rootAgents).toContain("supabase/AGENTS.md");

      // Deleted 9 V2 files no longer exist on disk
      for (const deletedRel of [
        ".agents/rules/01-coding.md",
        ".agents/rules/02-quality.md",
        ".agents/rules/03-ui.md",
        ".agents/rules/04-bilingual.md",
        ".agents/rules/05-plan-review.md",
        ".agents/rules/06-writing-style.md",
        ".agents/agents/reviewer/allowlist.md",
        ".agents/agents/reviewer/evidence-bar.md",
        ".agents/agents/reviewer/mental-simulation.md",
      ]) {
        expect(fs.existsSync(path.join(REPO_ROOT, deletedRel)), deletedRel).toBe(false);
      }
    });

    it("verifies GC-04 removal of 10 Claude CLI files, SSOT skills retention, worktrees exclusions, and .plan-approved removal", () => {
      const guardSource = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "scripts", "code-freeze-guard.js"),
        "utf8"
      );
      expect(guardSource).not.toContain(".plan-approved");
      expect(guardSource).toContain("export function isPlanApproved()");

      const removedClaudeCliFiles = [
        ".agents/scripts/run-claude.ps1",
        ".agents/scripts/claude-planner-prompt.md",
        ".agents/scripts/claude-reviewer-prompt.md",
        "CLAUDE.md",
        ".claude/settings.json",
        ".claude/settings.local.json",
        ".claude/skills/vikini-debug/SKILL.md",
        ".claude/skills/vikini-audit/SKILL.md",
        ".claude/skills/vikini-investigate/SKILL.md",
        ".claude/skills/vikini-simplify/SKILL.md",
      ];
      for (const rel of removedClaudeCliFiles) {
        expect(fs.existsSync(path.join(REPO_ROOT, rel)), `${rel} must be deleted`).toBe(false);
      }

      for (const skill of [
        "vikini-debug",
        "vikini-audit",
        "vikini-investigate",
        "vikini-simplify",
      ]) {
        const ssotPath = path.join(REPO_ROOT, ".agents", "skills", skill, "SKILL.md");
        expect(fs.existsSync(ssotPath), `SSOT skill ${skill} must exist`).toBe(true);
      }

      for (const cfg of [
        "vitest.config.ts",
        "eslint.config.mjs",
        ".gitignore",
        "scripts/verify-docs.mjs",
      ]) {
        const cfgText = fs.readFileSync(path.join(REPO_ROOT, cfg), "utf8");
        expect(cfgText, `${cfg} must preserve .claude/worktrees exclusion`).toContain(
          ".claude/worktrees"
        );
      }
    });
  });

  describe("Agent Harness Security Hardening — TC-C..TC-I & WP1..WP3", () => {
    it("TC-C: blocks Grep tool from reading .env* via path or glob while allowing safe searches", () => {
      const grepEnvPath = decide(
        { toolName: "Grep", targetFile: ".env.local" },
        { planApproved: true }
      );
      expect(grepEnvPath.decision).toBe("force_ask");
      expect(grepEnvPath.reason).toContain(".env");

      const grepEnvGlob = decide(
        { toolName: "Grep", targetFile: "src", searchGlob: ".env*" },
        { planApproved: true }
      );
      expect(grepEnvGlob.decision).toBe("force_ask");
      expect(grepEnvGlob.reason).toContain(".env");

      const grepEnvGlobOnly = decide(
        extractInput({
          hook_event_name: "PreToolUse",
          tool_name: "Grep",
          tool_input: { glob: "**/.env*" },
        }),
        { planApproved: true }
      );
      expect(grepEnvGlobOnly.decision).toBe("force_ask");
      expect(grepEnvGlobOnly.reason).toContain(".env");

      const grepSafe = decide(
        { toolName: "Grep", targetFile: "src", searchGlob: "*.ts" },
        { planApproved: false }
      );
      expect(grepSafe.decision).toBe("allow");
    });

    it("TC-D & TC-E (GC-07 / NP-5): enforces PROTECTED_INFRA_FILES and case-insensitive NTFS checks while keeping Gate 9 Plan Scope Guard on removed Claude CLI paths", () => {
      for (const p of [...PROTECTED_INFRA_FILES, ".husky/install.mjs", ".husky/pre-push"]) {
        expect(isProtectedInfraFile(p), p).toBe(true);
        const undeclared = decide(
          { toolName: "Edit", targetFile: p },
          { planApproved: true, approvedFiles: ["src/a.ts"] }
        );
        expect(undeclared.decision, `${p} (undeclared)`).toBe("force_ask");
        expect(undeclared.reason, p).toContain(
          p === ".npmrc" ? "secret path" : "Infrastructure Guard"
        );

        const declared = decide(
          { toolName: "Edit", targetFile: p },
          { planApproved: true, approvedFiles: [p] }
        );
        if (p === ".npmrc") {
          expect(declared.decision, `${p} (declared secret)`).toBe("force_ask");
          expect(declared.reason, p).toContain("secret path");
        } else {
          expect(declared.decision, `${p} (declared)`).toBe("allow");
          expect(declared.reason, p).toContain("Approved plan scope");
        }
      }

      for (const variant of [
        "Agents.md",
        ".Husky/Install.MJS",
        "NEXT.CONFIG.TS",
        ".AGENTS/rules/00-core.md",
      ]) {
        const undeclaredVar = decide(
          { toolName: "Edit", targetFile: variant },
          { planApproved: true, approvedFiles: ["src/a.ts"] }
        );
        expect(undeclaredVar.decision, `${variant} (undeclared)`).toBe("force_ask");

        const declaredVar = decide(
          { toolName: "Edit", targetFile: variant },
          { planApproved: true, approvedFiles: [variant] }
        );
        expect(declaredVar.decision, `${variant} (declared)`).toBe("allow");
      }

      for (const removedClaudePath of ["CLAUDE.md", ".claude/settings.json"]) {
        expect(isProtectedInfraFile(removedClaudePath), removedClaudePath).toBe(false);
        const undeclaredRes = decide(
          { toolName: "Edit", targetFile: removedClaudePath },
          { planApproved: true, approvedFiles: ["src/a.ts"] }
        );
        expect(undeclaredRes.decision, removedClaudePath).toBe("ask");
        expect(undeclaredRes.reason, removedClaudePath).toContain("Plan Scope Guard");
      }

      const pkgUndeclared = decide(
        { toolName: "Edit", targetFile: "package.json" },
        { planApproved: true, approvedFiles: ["src/a.ts"] }
      );
      expect(pkgUndeclared.decision).toBe("force_ask");
      expect(pkgUndeclared.reason).toContain("Test Infrastructure Guard");

      const pkgRes = decide(
        { toolName: "Edit", targetFile: "package.json" },
        { planApproved: true, approvedFiles: ["package.json"] }
      );
      expect(pkgRes.decision).toBe("allow");
      expect(pkgRes.reason).toContain("Approved plan scope");

      for (const readableInfra of ["AGENTS.md", "next.config.ts"]) {
        expect(
          decide({ toolName: "Read", targetFile: readableInfra }, { planApproved: false }).decision
        ).toBe("allow");
      }
    });

    it("TC-F3: enforces Plan Scope Guard at Gate 9 and keeps sensitive gates ahead of declared files", () => {
      expect(
        decide(
          { targetFile: "src/components/Header.tsx" },
          { planApproved: true, approvedFiles: ["src/components/Header.tsx"] }
        ).decision
      ).toBe("allow");

      const undeclaredSrc = decide(
        { targetFile: "src/components/Footer.tsx" },
        { planApproved: true, approvedFiles: ["src/components/Header.tsx"] }
      );
      expect(undeclaredSrc.decision).toBe("ask");
      expect(undeclaredSrc.reason).toContain(
        "not declared with [NEW]/[MODIFY]/[DELETE] in the active approved plan"
      );

      const undeclaredPublic = decide(
        { targetFile: "public/logo.svg" },
        { planApproved: true, approvedFiles: ["src/components/Header.tsx"] }
      );
      expect(undeclaredPublic.decision).toBe("ask");
      expect(undeclaredPublic.reason).toContain("not declared");

      const notApproved = decide(
        { targetFile: "src/components/Header.tsx" },
        { planApproved: false }
      );
      expect(notApproved.decision).toBe("ask");
      expect(notApproved.reason).toContain("write targets a frozen path");

      const approvedNoFiles = decide(
        { targetFile: "src/components/Header.tsx" },
        { planApproved: true }
      );
      expect(approvedNoFiles.decision).toBe("ask");
      expect(approvedNoFiles.reason).toContain("not declared");

      const undeclaredServer = decide(
        { targetFile: "src/lib/core/x.server.ts" },
        { planApproved: true, approvedFiles: ["src/components/Header.tsx"] }
      );
      expect(undeclaredServer.decision).toBe("force_ask");
      expect(undeclaredServer.reason).toContain("sensitive server file");

      const declaredServer = decide(
        { targetFile: "src/lib/core/x.server.ts" },
        { planApproved: true, approvedFiles: ["src/lib/core/x.server.ts"] }
      );
      expect(declaredServer.decision).toBe("allow");
      expect(declaredServer.reason).toContain("Approved plan scope");

      const undeclaredInfra = decide(
        { targetFile: "scripts/code-freeze-guard.js" },
        { planApproved: true, approvedFiles: ["src/components/Header.tsx"] }
      );
      expect(undeclaredInfra.decision).toBe("force_ask");
      expect(undeclaredInfra.reason).toContain("Infrastructure Guard");

      const declaredInfra = decide(
        { targetFile: "scripts/code-freeze-guard.js" },
        { planApproved: true, approvedFiles: ["scripts/code-freeze-guard.js"] }
      );
      expect(declaredInfra.decision).toBe("allow");
      expect(declaredInfra.reason).toContain("Approved plan scope");

      const caseInsensitiveDeclared = decide(
        { targetFile: "src/app.tsx" },
        { planApproved: true, approvedFiles: ["src/App.tsx"] }
      );
      expect(caseInsensitiveDeclared.decision).toBe("allow");
    });

    it("TC-G1 & TC-G2: runHook exits 0 on invalid JSON, normal allow, and internal error (fail-closed stdout); module import has no side-effect", () => {
      const badJson = runHook("not json");
      expect(badJson.exitCode).toBe(0);
      expect(JSON.parse(badJson.stdout).decision).toBe("ask");

      const okCmd = runHook(
        '{"hook_event_name":"PreToolUse","tool_input":{"command":"git status"}}'
      );
      expect(okCmd.exitCode).toBe(0);
      expect(okCmd.stdout).toBe("");

      const crashRes = runHook("{}", {
        decide: () => {
          throw new Error("boom");
        },
      });
      expect(crashRes.exitCode).toBe(0);
      expect(crashRes.stderr).toContain("failing closed");
      expect(JSON.parse(crashRes.stdout).decision).toBe("ask");

      const importProbe = spawnSync(
        process.execPath,
        ["--input-type=module", "-e", "await import('./.agents/scripts/code-freeze-guard.js')"],
        { cwd: REPO_ROOT, encoding: "utf8" }
      );
      expect(importProbe.status).toBe(0);
      expect(importProbe.stdout).toBe("");
    });

    it("TC-G3: blocks side-effect APIs in Fast-Track .tsx edits while allowing pure styling/translation edits", () => {
      const tsxPath = "src/app/features/chat/components/ChatBubble.tsx";
      for (const snippet of [
        'fetch("/api")',
        "new WebSocket(u)",
        "eval(s)",
        'new Function("x")',
        "localStorage.setItem('a','b')",
        "sessionStorage.getItem('a')",
        "document.cookie = 'a=1'",
        "window.location.href = u",
        'await import("./x")',
        "dangerouslySetInnerHTML={{__html:x}}",
        'window["fe"+"tch"]',
        "navigator.sendBeacon('/x')",
      ]) {
        const res = decide(
          {
            toolName: "replace_file_content",
            targetFile: tsxPath,
            oldContent: "const a = 1;",
            newContent: snippet,
          },
          { planApproved: false }
        );
        expect(res.decision, snippet).toBe("ask");
      }

      const pureTsx = decide(
        {
          toolName: "replace_file_content",
          targetFile: tsxPath,
          oldContent: '<div className="p-1" />',
          newContent: '<div className="p-2" />',
        },
        { planApproved: false }
      );
      expect(pureTsx.decision).toBe("allow");

      const translationFetchText = decide(
        {
          toolName: "replace_file_content",
          targetFile: "src/lib/utils/translations/en.ts",
          oldContent: 'err: "Error"',
          newContent: 'err: "Failed to fetch data"',
        },
        { planApproved: false }
      );
      expect(translationFetchText.decision).toBe("allow");
    });

    it("TC-G5: verifies existence of referenced source paths and maxDuration lines in streaming-patterns & src/app/api/AGENTS.md", () => {
      for (const docRel of [
        ".agents/skills/streaming-patterns/SKILL.md",
        "src/app/api/AGENTS.md",
      ]) {
        const text = fs.readFileSync(path.join(REPO_ROOT, docRel), "utf8");
        const matches = [...text.matchAll(/`(src\/[^`\s]+)`/g)];
        expect(matches.length, docRel).toBeGreaterThan(0);
        for (const m of matches) {
          const raw = m[1];
          if (raw.includes("*")) continue;
          const [filePart, linePart] = raw.split(":");
          const full = path.join(REPO_ROOT, filePart);
          expect(fs.existsSync(full), `${docRel} -> ${raw}`).toBe(true);
          if (linePart && /^\d+$/.test(linePart)) {
            const lineNum = Number(linePart);
            const fileLines = fs.readFileSync(full, "utf8").split(/\r?\n/);
            expect(fileLines[lineNum - 1], `${raw} line ${lineNum}`).toContain("maxDuration");
          }
        }
      }
    });

    it("TC-H & TC-I (GC-05, GC-06, WP-4): verifies <= 6,000 budget fixture, V3 governance surface, and Playwright anti-hang rules", () => {
      const computeAlwaysOnBudget = (entries: Array<{ content: string }>) =>
        entries
          .filter((e) => /^trigger:\s*always_on\s*$/m.test(e.content))
          .reduce((sum, e) => sum + e.content.length, 0);

      const r00 = fs.readFileSync(path.join(REPO_ROOT, ".agents", "rules", "00-core.md"), "utf8");
      const r01 = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "rules", "01-workflow.md"),
        "utf8"
      );
      const compAgents = fs.readFileSync(
        path.join(REPO_ROOT, "src", "components", "AGENTS.md"),
        "utf8"
      );

      const realTotal = computeAlwaysOnBudget([{ content: r00 }, { content: r01 }]);
      expect(realTotal).toBeLessThanOrEqual(6000);

      const overBudgetFixture = computeAlwaysOnBudget([
        { content: r00 },
        { content: r01 + "x".repeat(4000) },
      ]);
      expect(overBudgetFixture).toBeGreaterThan(6000);

      expect(r00).not.toMatch(/^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/m);
      expect(r01).not.toMatch(/^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/m);
      expect(r01).toContain("Plan Scope Guard");
      expect(r01).toContain("Independent Critic Pass");
      expect(compAgents).toContain("visual-qa-runner.mjs");
      expect(compAgents).toContain('stdio: "ignore"');

      const bannedClaudeCliPatterns = [
        /run-claude\.ps1/i,
        /\bCLAUDE\.md\b/,
        /\.claude\/settings\.json/i,
        /claude-planner-prompt\.md/i,
        /claude-reviewer-prompt\.md/i,
      ];

      const activeGovernanceDocs = [
        ".agents/rules/00-core.md",
        ".agents/rules/01-workflow.md",
        ".agents/rules/02-bilingual-writing.md",
        ".agents/agents/planner/agent.md",
        ".agents/agents/reviewer/agent.md",
        ".agents/agents/qa/agent.md",
        ".agents/README.md",
        "AGENTS.md",
        "src/app/api/AGENTS.md",
        "src/components/AGENTS.md",
        "src/lib/AGENTS.md",
        "supabase/AGENTS.md",
        "docs/architecture.md",
      ];

      for (const rel of activeGovernanceDocs) {
        const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
        for (const pattern of bannedClaudeCliPatterns) {
          expect(text, `${rel} must not match ${pattern}`).not.toMatch(pattern);
        }
      }

      const plansReadme = fs.readFileSync(
        path.join(REPO_ROOT, "docs", "plans", "README.md"),
        "utf8"
      );
      for (const pattern of bannedClaudeCliPatterns) {
        expect(plansReadme, `docs/plans/README.md guidance must not match ${pattern}`).not.toMatch(
          pattern
        );
      }
      expect(plansReadme).toContain("./INDEX.md");
      expect(plansReadme).toContain("./active/");
      expect(plansReadme).toContain("./archive/");

      const plansIndex = fs.readFileSync(path.join(REPO_ROOT, "docs", "plans", "INDEX.md"), "utf8");
      expect(plansIndex).toContain("2026-10-24");

      const gitignore = fs.readFileSync(path.join(REPO_ROOT, ".gitignore"), "utf8");
      expect(gitignore).toContain(".claude/worktrees/");
      expect(gitignore).not.toContain("!.claude/skills/vikini-*/");
      expect(gitignore).toContain("/.superpowers/");
      expect(gitignore).toContain("*.tmp.md");
    });

    it("WP1, WP2 & WP3: end-to-end process probes for direct hook, root proxy, and Antigravity view_file .env", () => {
      const payload = JSON.stringify({
        hook_event_name: "PreToolUse",
        permission_mode: "dontAsk",
        tool_name: "Bash",
        tool_input: {
          command: "git status (Remove-Item -Recurse src)",
        },
      });

      const directGuard = path.join(REPO_ROOT, ".agents", "scripts", "code-freeze-guard.js");
      const wp1 = spawnSync(process.execPath, [directGuard], {
        input: payload,
        encoding: "utf8",
      });
      expect(wp1.status).toBe(0);
      expect(JSON.parse(wp1.stdout)).toMatchObject({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
        },
      });

      const proxyGuard = path.join(REPO_ROOT, "scripts", "code-freeze-guard.js");
      const wp2 = spawnSync(process.execPath, [proxyGuard], {
        input: payload,
        encoding: "utf8",
      });
      expect(wp2.status).toBe(0);
      expect(JSON.parse(wp2.stdout)).toMatchObject({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
        },
      });

      const wp3 = spawnSync(process.execPath, [directGuard], {
        input: JSON.stringify({
          toolCall: {
            name: "view_file",
            args: { Path: ".env.local" },
          },
        }),
        encoding: "utf8",
      });
      expect(wp3.status).toBe(0);
      expect(JSON.parse(wp3.stdout)).toMatchObject({
        decision: "force_ask",
      });
    });
  });

  describe("ASD-STE100 (STE-lite) Governance Rules — TC-STE-01..TC-STE-04", () => {
    it("TC-STE-01: validates 02-bilingual-writing.md model_decision frontmatter, <= 6,000 LF/CRLF budget, and governance indexes", () => {
      const r00 = fs.readFileSync(path.join(REPO_ROOT, ".agents", "rules", "00-core.md"), "utf8");
      const r01 = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "rules", "01-workflow.md"),
        "utf8"
      );
      const r02 = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "rules", "02-bilingual-writing.md"),
        "utf8"
      );
      const agentsReadme = fs.readFileSync(path.join(REPO_ROOT, ".agents", "README.md"), "utf8");

      expect(r02).toMatch(/^trigger:\s*model_decision\s*$/m);
      expect(r02).not.toMatch(/^trigger:\s*always_on\s*$/m);
      expect(r02.length).toBeLessThanOrEqual(16000);
      expect(Buffer.byteLength(r02, "utf8")).toBeLessThanOrEqual(24000);

      expect(agentsReadme).toContain("./rules/02-bilingual-writing.md");
      expect(agentsReadme).toContain("16,000");
      expect(agentsReadme).toContain("24,000");
      expect(agentsReadme).toContain("6,000");
      expect(agentsReadme).toContain("3,800");
      expect(r01).toContain(".agents/rules/02-bilingual-writing.md");

      const toLf = (text: string) => text.replace(/\r\n/g, "\n");
      const toCrlf = (text: string) => toLf(text).replace(/\n/g, "\r\n");
      const alwaysOnFiles = [r00, r01];
      const totalLf = alwaysOnFiles.reduce((sum, content) => sum + toLf(content).length, 0);
      const totalCrlf = alwaysOnFiles.reduce((sum, content) => sum + toCrlf(content).length, 0);

      expect(toLf(r00).length).toBeLessThanOrEqual(2500);
      expect(toCrlf(r00).length).toBeLessThanOrEqual(2500);
      expect(toLf(r01).length).toBeLessThanOrEqual(3500);
      expect(toCrlf(r01).length).toBeLessThanOrEqual(3500);
      expect(totalLf).toBeLessThanOrEqual(6000);
      expect(totalCrlf).toBeLessThanOrEqual(6000);
      for (const content of alwaysOnFiles) {
        expect(Buffer.byteLength(content, "utf8")).toBeLessThanOrEqual(24000);
      }
    });

    it("TC-STE-02: preserves core STE-lite clauses across 00-core.md, 02-bilingual-writing.md, and add-translation/SKILL.md Validation Checklist", () => {
      const r00 = fs.readFileSync(path.join(REPO_ROOT, ".agents", "rules", "00-core.md"), "utf8");
      const r02 = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "rules", "02-bilingual-writing.md"),
        "utf8"
      );
      const addTranslationSkill = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "skills", "add-translation", "SKILL.md"),
        "utf8"
      );

      expect(r00).toContain("Professional, friendly");
      expect(r00).toContain("STE-lite");
      expect(r00).toContain("1 concept = 1 term");
      expect(r00).toContain("Active voice");
      expect(r00).toContain("Untouchables");
      expect(r00).toContain("900-word");
      expect(r00).toContain("[BLOCKER]");

      expect(r02).toContain("src/lib/utils/translations/");
      expect(r02).toContain("STE-Lite Microcopy Guidelines");
      expect(r02).toContain("Fixed Bilingual UI Glossary");
      expect(r02).toContain("Procedural");
      expect(r02).toContain("Descriptive");
      expect(r02).toContain("Untouchables");
      expect(r02).toContain("[BLOCKER]");
      expect(r02).toContain("word-count");

      const checklistHeading = "## Validation Checklist";
      const checklistIdx = addTranslationSkill.indexOf(checklistHeading);
      expect(checklistIdx).toBeGreaterThan(0);
      const checklistSection = addTranslationSkill.slice(checklistIdx + checklistHeading.length);
      expect(checklistSection).toContain(".agents/rules/02-bilingual-writing.md");
      expect(checklistSection).toContain("STE-lite");
      expect(checklistSection).toContain("Fixed Bilingual UI Glossary");
    });

    it("TC-STE-03: grounds Fixed Bilingual UI Glossary entries against real src/lib/utils/translations/{vi,en}.ts", () => {
      const r02 = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "rules", "02-bilingual-writing.md"),
        "utf8"
      );
      const viSource = fs.readFileSync(
        path.join(REPO_ROOT, "src", "lib", "utils", "translations", "vi.ts"),
        "utf8"
      );
      const enSource = fs.readFileSync(
        path.join(REPO_ROOT, "src", "lib", "utils", "translations", "en.ts"),
        "utf8"
      );

      const canonicalPairs: ReadonlyArray<readonly [string, string]> = [
        ["Cuộc trò chuyện", "Conversation"],
        ["Kho kiến thức", "Knowledge Base"],
        ["Tệp đính kèm", "Attachments"],
        ["Ảnh tham chiếu", "Reference Image"],
        ["Suy luận", "Reasoning"],
        ["Hồ sơ Truyện", "Story Bible"],
        ["Phân cảnh", "Scene Beats"],
        ["Thư viện", "Gallery"],
        ["Hạng tài khoản", "Rank"],
        ["Tải xuống", "Download"],
        ["Nâng độ phân giải", "Upscale"],
        ["Độ mờ đục", "Opacity"],
        ["Preset", "Preset"],
        ["Embedding", "Embedding"],
        ["Thẻ Codex", "Codex entry"],
        ["Nhãn", "Tags"],
      ];

      for (const [viTerm, enTerm] of canonicalPairs) {
        expect(r02, `02-bilingual-writing.md missing VI term: ${viTerm}`).toContain(viTerm);
        expect(r02, `02-bilingual-writing.md missing EN term: ${enTerm}`).toContain(enTerm);
        expect(viSource, `vi.ts missing canonical VI term: ${viTerm}`).toContain(viTerm);
        expect(enSource, `en.ts missing canonical EN term: ${enTerm}`).toContain(enTerm);
      }
    });

    it("TC-STE-04 (Negative Probes): proves <= 6,000 always_on isolation, Code Freeze force_ask, UTF-8 byte ceiling, and zero stale/shorthand violations", () => {
      // NP-1: Flipping non-always_on rules (model_decision) to always_on breaches the 6,000 budget
      const rulesDir = path.join(REPO_ROOT, ".agents", "rules");
      const ruleEntries = fs
        .readdirSync(rulesDir)
        .filter((f) => f.endsWith(".md"))
        .map((file) => ({
          file,
          content: fs.readFileSync(path.join(rulesDir, file), "utf8"),
        }));

      const syntheticAllAlwaysOnTotal = ruleEntries
        .map((entry) =>
          entry.content.replace(/^trigger:\s*(?:glob|model_decision)\s*$/m, "trigger: always_on")
        )
        .filter((content) => /^trigger:\s*always_on\s*$/m.test(content))
        .reduce((sum, content) => sum + content.length, 0);

      expect(syntheticAllAlwaysOnTotal).toBeGreaterThan(6000);

      // NP-2: Code Freeze Guard demands force_ask for undeclared governance files, allows when declared in approved plan
      const guardResultUndeclared = decide(
        { targetFile: ".agents/rules/02-bilingual-writing.md" },
        {
          planApproved: true,
          approvedFiles: ["src/a.ts"],
        }
      );
      expect(guardResultUndeclared.decision).toBe("force_ask");
      expect(guardResultUndeclared.reason).toContain("governance file in .agents/");

      const guardResultDeclared = decide(
        { targetFile: ".agents/rules/02-bilingual-writing.md" },
        {
          planApproved: true,
          approvedFiles: [".agents/rules/02-bilingual-writing.md"],
        }
      );
      expect(guardResultDeclared.decision).toBe("allow");
      expect(guardResultDeclared.reason).toContain("Approved plan scope");

      // NP-3: Zero shorthand prefix or legacy Claude CLI references across modified/new governance files
      const shorthandRegex = /(?:^|[^\w./-])(rules|skills|workflows)\/([\w.-]+\.md)/;
      const bannedClaudeCliPatterns = [
        /run-claude\.ps1/i,
        /\bCLAUDE\.md\b/,
        /\.claude\/settings\.json/i,
        /claude-planner-prompt\.md/i,
        /claude-reviewer-prompt\.md/i,
      ];
      const touchedGovernanceFiles = [
        ".agents/rules/00-core.md",
        ".agents/rules/01-workflow.md",
        ".agents/rules/02-bilingual-writing.md",
        ".agents/skills/add-translation/SKILL.md",
        "AGENTS.md",
        "src/app/api/AGENTS.md",
        "src/components/AGENTS.md",
        "src/lib/AGENTS.md",
        "supabase/AGENTS.md",
      ];

      for (const rel of touchedGovernanceFiles) {
        const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
        expect(text, `${rel} must not use shorthand governance paths`).not.toMatch(shorthandRegex);
        for (const pattern of bannedClaudeCliPatterns) {
          expect(text, `${rel} must not match ${pattern}`).not.toMatch(pattern);
        }
      }

      // NP-4: Vietnamese multi-byte UTF-8 fixture passes <= 16,000 chars yet exceeds 24,000 UTF-8 bytes
      const vietnameseMultiByteFixture = "ệ".repeat(8001);
      expect(vietnameseMultiByteFixture.length).toBeLessThanOrEqual(16000);
      expect(Buffer.byteLength(vietnameseMultiByteFixture, "utf8")).toBeGreaterThan(24000);

      // NP-5: Zero stale budget numbers (12,000 / 17,000 / 18,000 / 28,000 / 7,500) in active governance policy & validator files
      const staleBudgetRegex = /\b(?:12,?000|17,?000|18,?000|28,?000|7,?500)\b/;
      const activeBudgetPolicyFiles = [
        ".agents/rules/01-workflow.md",
        ".agents/README.md",
        ".agents/agents/reviewer/agent.md",
        "scripts/verify-docs.mjs",
      ];
      for (const rel of activeBudgetPolicyFiles) {
        const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
        expect(text, `${rel} must not retain stale budget limits`).not.toMatch(staleBudgetRegex);
      }
    });
  });

  describe("Antigravity 2.0 Compatibility & Governance Optimization — TC-AG2-01..TC-AG2-07", () => {
    it("TC-AG2-01: extractInput() handles Antigravity 2.0 args.Edits strictly (all-or-nothing) and flags hasEmptyEdit", () => {
      const validEdits = extractInput({
        toolCall: {
          name: "edit_file",
          args: {
            Path: "src/components/ui/button.tsx",
            Edits: [
              { Target: "a1", Replacement: "b1" },
              { Target: "a2", Replacement: "b2" },
            ],
          },
        },
      });
      expect(validEdits).toEqual({
        toolName: "edit_file",
        targetFile: "src/components/ui/button.tsx",
        oldContent: "a1\na2",
        newContent: "b1\nb2",
        edits: [
          { oldText: "a1", newText: "b1" },
          { oldText: "a2", newText: "b2" },
        ],
        command: undefined,
      });
      expect("hasEmptyEdit" in validEdits).toBe(false);

      const malformedEdits = extractInput({
        toolCall: {
          name: "edit_file",
          args: {
            Path: "src/a.tsx",
            Edits: [{ Target: "a", Replacement: "b" }, { Target: "c" }],
          },
        },
      });
      expect(malformedEdits.oldContent).toBeUndefined();
      expect(malformedEdits.newContent).toBeUndefined();

      const emptyEdit = extractInput({
        toolCall: {
          name: "edit_file",
          args: {
            Path: "src/a.tsx",
            Edits: [
              { Target: "a", Replacement: "" },
              { Target: "b", Replacement: "c" },
            ],
          },
        },
      });
      expect(emptyEdit.oldContent).toBe("a\nb");
      expect(emptyEdit.newContent).toBe("\nc");
      expect(emptyEdit.hasEmptyEdit).toBe(true);

      const emptyArrayFallback = extractInput({
        toolCall: {
          name: "edit_file",
          args: {
            Path: "src/a.tsx",
            Edits: [],
            Target: "singleOld",
            Replacement: "singleNew",
          },
        },
      });
      expect(emptyArrayFallback.oldContent).toBe("singleOld");
      expect(emptyArrayFallback.newContent).toBe("singleNew");
    });

    it("TC-AG2-02: enforces Fast-Track Mode boundaries on edit_file + args.Edits including mixed deletion bypass", () => {
      const tsxPath = "src/app/features/chat/components/ChatBubble.tsx";
      const makeLines = (prefix: string, count: number) =>
        Array.from({ length: count }, (_, idx) => `${prefix}-${idx}`).join("\n");

      // (a) 2 edits x 30 lines = 60 lines <= 60 -> allow
      const allowed = decide(
        extractInput({
          toolCall: {
            name: "edit_file",
            args: {
              Path: tsxPath,
              Edits: [
                { Target: makeLines("oldA", 30), Replacement: makeLines("newA", 30) },
                { Target: makeLines("oldB", 30), Replacement: makeLines("newB", 30) },
              ],
            },
          },
        }),
        { planApproved: false }
      );
      expect(allowed.decision).toBe("allow");
      expect(allowed.reason).toContain("Fast-Track Mode");

      // (b) 31 + 30 = 61 lines (> 60 joined lines) -> ask
      const overLimit = decide(
        extractInput({
          toolCall: {
            name: "edit_file",
            args: {
              Path: tsxPath,
              Edits: [
                { Target: makeLines("oldA", 31), Replacement: makeLines("newA", 31) },
                { Target: makeLines("oldB", 30), Replacement: makeLines("newB", 30) },
              ],
            },
          },
        }),
        { planApproved: false }
      );
      expect(overLimit.decision).toBe("ask");

      // (c) side-effect API in edit #2 -> ask
      const sideEffect = decide(
        extractInput({
          toolCall: {
            name: "edit_file",
            args: {
              Path: tsxPath,
              Edits: [
                { Target: "p-1", Replacement: "p-2" },
                { Target: "onClick={() => {}}", Replacement: 'onClick={() => fetch("/api")}' },
              ],
            },
          },
        }),
        { planApproved: false }
      );
      expect(sideEffect.decision).toBe("ask");

      // (d) pure deletion Edits -> ask
      const pureDelete = decide(
        extractInput({
          toolCall: {
            name: "edit_file",
            args: {
              Path: tsxPath,
              Edits: [
                { Target: "line1", Replacement: "" },
                { Target: "line2", Replacement: "" },
              ],
            },
          },
        }),
        { planApproved: false }
      );
      expect(pureDelete.decision).toBe("ask");

      // (e) mixed multi-edit: 39-line deletion + bait edit -> ask (hasEmptyEdit)
      const mixedBypass = decide(
        extractInput({
          toolCall: {
            name: "edit_file",
            args: {
              Path: tsxPath,
              Edits: [
                { Target: makeLines("del", 39), Replacement: "" },
                { Target: "p-1", Replacement: "p-2" },
              ],
            },
          },
        }),
        { planApproved: false }
      );
      expect(mixedBypass.decision).toBe("ask");
      expect(
        isFastTrackEligible(
          tsxPath,
          extractInput({
            toolCall: {
              name: "edit_file",
              args: {
                Path: tsxPath,
                Edits: [
                  { Target: makeLines("del", 39), Replacement: "" },
                  { Target: "p-1", Replacement: "p-2" },
                ],
              },
            },
          })
        )
      ).toBe(false);

      // (f) malformed edit item -> ask
      const malformed = decide(
        extractInput({
          toolCall: {
            name: "edit_file",
            args: {
              Path: tsxPath,
              Edits: [{ Target: "p-1", Replacement: "p-2" }, { Target: "p-3" }],
            },
          },
        }),
        { planApproved: false }
      );
      expect(malformed.decision).toBe("ask");
    });

    it("TC-AG2-03: Test Integrity Guard detects expect() deletion and .skip via edit_file + args.Edits", () => {
      const res = decide(
        extractInput({
          toolCall: {
            name: "edit_file",
            args: {
              Path: "src/lib/core/auth.test.ts",
              Edits: [
                { Target: "expect(a).toBe(1);", Replacement: "" },
                { Target: "it('x', () => {})", Replacement: "it.skip('x', () => {})" },
              ],
            },
          },
        }),
        { planApproved: true, approvedFiles: ["src/lib/core/auth.test.ts"] }
      );
      expect(res.decision).toBe("force_ask");
      expect(res.reason).toContain("Test Integrity Guard");
      expect(res.reason).toContain("1 fewer expect() call");
      expect(res.reason).toContain("adds .skip");
      expect(res.reason).not.toContain("unavailable");
    });

    it("TC-AG2-04: runHook() and safeFormatFallback() always exit 0 with fail-closed JSON output", () => {
      const boomRes = runHook("{}", {
        decide: () => {
          throw new Error("boom");
        },
      });
      expect(boomRes.exitCode).toBe(0);
      expect(boomRes.stderr).toContain("failing closed");
      expect(JSON.parse(boomRes.stdout).decision).toBe("ask");

      const dontAskPayload = JSON.stringify({
        hook_event_name: "PreToolUse",
        permission_mode: "dontAsk",
        tool_input: { command: "git status" },
      });
      const dontAskRes = runHook(dontAskPayload, {
        decide: () => {
          throw new Error("boom");
        },
      });
      expect(dontAskRes.exitCode).toBe(0);
      expect(dontAskRes.stderr).toContain("failing closed");
      expect(JSON.parse(dontAskRes.stdout).hookSpecificOutput.permissionDecision).toBe("deny");

      const fmtBoomRes = runHook("{}", {
        decide: () => {
          throw new Error("boom");
        },
        formatHookOutput: () => {
          throw new Error("fmt");
        },
      });
      expect(fmtBoomRes.exitCode).toBe(0);
      expect(fmtBoomRes.stderr).toContain("failing closed");
      expect(JSON.parse(fmtBoomRes.stdout).decision).toBe("ask");

      const badJsonFmtBoom = runHook("not json", {
        formatHookOutput: () => {
          throw new Error("fmt");
        },
      });
      expect(badJsonFmtBoom.exitCode).toBe(0);
      expect(JSON.parse(badJsonFmtBoom.stdout).decision).toBe("ask");
    });

    it("TC-AG2-05 (Wiring & Negative Probe): enforces Antigravity 2.0 subagent frontmatter, least privilege, budgets, and skill discovery", () => {
      const legacyTools = [
        "view_file",
        "grep_search",
        "find_by_name",
        "list_dir",
        "read_url_content",
      ];
      const plannerPath = path.join(REPO_ROOT, ".agents", "agents", "planner", "agent.md");
      const reviewerPath = path.join(REPO_ROOT, ".agents", "agents", "reviewer", "agent.md");
      const qaPath = path.join(REPO_ROOT, ".agents", "agents", "qa", "agent.md");

      const planner = fs.readFileSync(plannerPath, "utf8");
      const reviewer = fs.readFileSync(reviewerPath, "utf8");
      const qa = fs.readFileSync(qaPath, "utf8");

      for (const [name, content] of [
        ["planner", planner],
        ["reviewer", reviewer],
        ["qa", qa],
      ] as const) {
        expect(content, `${name} commandExecutionPolicy`).toMatch(
          /^commandExecutionPolicy:\s*sandbox\s*$/m
        );
        expect(content, `${name} model: inherit`).toMatch(/^model:\s*inherit\s*$/m);
        const frontmatterMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        expect(frontmatterMatch).not.toBeNull();
        const frontmatter = frontmatterMatch?.[1] ?? "";
        for (const legacyTool of legacyTools) {
          expect(frontmatter, `${name} must not list legacy tool ${legacyTool}`).not.toContain(
            legacyTool
          );
        }
      }

      expect(reviewer).not.toMatch(/^\s*-\s*(?:write_file|write_to_file)\s*$/m);
      const reviewerLf = reviewer.replace(/\r\n/g, "\n");
      const reviewerCrlf = reviewerLf.replace(/\n/g, "\r\n");
      expect(reviewerLf.length).toBeLessThanOrEqual(3800);
      expect(reviewerCrlf.length).toBeLessThanOrEqual(3800);
      expect(qa).not.toMatch(
        /^\s*-\s*(?:write_file|write_to_file|edit_file|replace_file_content)\s*$/m
      );
      expect(qa).not.toContain('git diff -- "*.test.ts"');
      expect(qa).toContain("git diff --stat");
      expect(qa).toContain("git diff -- <exact-repo-relative-path>");
      expect(evaluateCommand('git diff -- "*.test.ts"').ok).toBe(false);
      expect(evaluateCommand("git diff -- src/lib/core/auth.test.ts").ok).toBe(true);

      const plannerLf = planner.replace(/\r\n/g, "\n");
      const plannerCrlf = plannerLf.replace(/\n/g, "\r\n");
      expect(plannerLf.length).toBeLessThanOrEqual(8000);
      expect(plannerCrlf.length).toBeLessThanOrEqual(8000);
      expect(Buffer.byteLength(planner, "utf8")).toBeLessThanOrEqual(9500);

      const reviewAnimationsSkill = fs.readFileSync(
        path.join(REPO_ROOT, ".agents", "skills", "review-animations", "SKILL.md"),
        "utf8"
      );
      expect(reviewAnimationsSkill).not.toContain("disable-model-invocation: true");
    });

    it("TC-AG2-06 (CLI Probe): executes root proxy scripts/code-freeze-guard.js end-to-end with exit status 0", () => {
      const badJsonProc = spawnSync(process.execPath, ["scripts/code-freeze-guard.js"], {
        cwd: REPO_ROOT,
        input: "not json",
        encoding: "utf8",
      });
      expect(badJsonProc.status).toBe(0);
      expect(JSON.parse(badJsonProc.stdout).decision).toBe("ask");

      const testEditProc = spawnSync(process.execPath, ["scripts/code-freeze-guard.js"], {
        cwd: REPO_ROOT,
        input: JSON.stringify({
          toolCall: {
            name: "edit_file",
            args: {
              Path: "src/lib/core/auth.test.ts",
              Edits: [{ Target: "expect(x).toBe(1);", Replacement: "" }],
            },
          },
        }),
        encoding: "utf8",
      });
      expect(testEditProc.status).toBe(0);
      const testDecision = JSON.parse(testEditProc.stdout);
      expect(testDecision.decision).toBe("force_ask");
      expect(testDecision.reason).toContain("1 fewer expect() call");

      const fastTrackProc = spawnSync(process.execPath, ["scripts/code-freeze-guard.js"], {
        cwd: REPO_ROOT,
        input: JSON.stringify({
          toolCall: {
            name: "edit_file",
            args: {
              Path: "src/lib/utils/translations/vi.ts",
              Edits: [{ Target: 'hello: "Xin chao"', Replacement: 'hello: "Chao ban"' }],
            },
          },
        }),
        encoding: "utf8",
      });
      expect(fastTrackProc.status).toBe(0);
      expect(JSON.parse(fastTrackProc.stdout).decision).toBe("allow");
    });

    it("TC-AG2-07: removes hardcoded gemini-4-argon model tags and syncs Gemini 4 model family", () => {
      const filesToCheck = [
        ".agents/agents/planner/agent.md",
        ".agents/agents/reviewer/agent.md",
        ".agents/agents/qa/agent.md",
        ".agents/rules/01-workflow.md",
        ".agents/README.md",
        "docs/architecture.md",
      ];
      for (const rel of filesToCheck) {
        const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
        expect(text, rel).not.toContain("[PLANNER_MODEL: gemini-4-argon]");
        expect(text, rel).not.toContain("[REVIEWER_MODEL: gemini-4-argon]");
        expect(text, rel).not.toContain("[QA_MODEL: gemini-4-argon]");
      }
      const agentsReadme = fs.readFileSync(path.join(REPO_ROOT, ".agents", "README.md"), "utf8");
      for (const modelName of [
        "Gemini 4 Carbon",
        "Gemini 4 Argon",
        "Gemini 4 Neon",
        "Gemini 4 Hydrogen",
      ]) {
        expect(agentsReadme).toContain(modelName);
      }
    });
  });

  describe("Wave 1 Security Hardening — FG-01..FG-04, WP-2, WP-3, NP-1..NP-3", () => {
    const tempDirs: string[] = [];

    afterEach(() => {
      vi.restoreAllMocks();
      while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        if (dir) fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("FG-01: enforces force_ask for all 7 sensitive surfaces, auth/proxy/middleware, and Test Integrity weakening while keeping clean test edits as ask", () => {
      for (const sensitivePath of [
        "src/lib/core/supabase.server.ts",
        "src/proxy.ts",
        "src/middleware.ts",
        "src/app/api/auth/[...nextauth]/route.ts",
        "src/lib/core/auth.ts",
        "src/lib/features/auth/auth.ts",
        "supabase/migrations/20261218_init.sql",
        "vitest.config.ts",
        "scripts/code-freeze-guard.js",
        ".agents/hooks.json",
        ".npmrc",
        "cert.pem",
      ]) {
        expect(
          decide({ toolName: "edit_file", targetFile: sensitivePath }, { planApproved: true })
            .decision,
          sensitivePath
        ).toBe("force_ask");
      }

      const cleanTestEditDeclared = decide(
        {
          toolName: "edit_file",
          targetFile: "src/lib/core/auth.test.ts",
          oldContent: "expect(a).toBe(1);",
          newContent: "expect(a).toBe(1);\nexpect(b).toBe(2);",
        },
        { planApproved: true, approvedFiles: ["src/lib/core/auth.test.ts"] }
      );
      expect(cleanTestEditDeclared.decision).toBe("allow");
      expect(cleanTestEditDeclared.reason).toContain("Approved plan scope");

      const cleanTestEditUndeclared = decide(
        {
          toolName: "edit_file",
          targetFile: "src/lib/core/auth.test.ts",
          oldContent: "expect(a).toBe(1);",
          newContent: "expect(a).toBe(1);\nexpect(b).toBe(2);",
        },
        { planApproved: true, approvedFiles: ["src/a.ts"] }
      );
      expect(cleanTestEditUndeclared.decision).toBe("ask");
    });

    it("FG-02 & NP-1: denies outside-repo writes, .git/.gemini writes, symlink escapes, and never reads secret/outside files in extractInput", () => {
      expect(decide({ toolName: "write_file", targetFile: "../../evil.ts" }).decision).toBe("deny");
      expect(decide({ toolName: "write_file", targetFile: ".git/config" }).decision).toBe("deny");
      expect(decide({ toolName: "write_file", targetFile: ".git/hooks/pre-commit" }).decision).toBe(
        "deny"
      );
      expect(decide({ toolName: "write_file", targetFile: ".gemini/settings.json" }).decision).toBe(
        "deny"
      );

      const outsideTarget = path.join(os.tmpdir(), "vikini-outside-escape", "pwn.ts");
      const symlinkPath = path.join(REPO_ROOT, "docs", "plans", "symlink-escape.md");
      const origRealpath = fs.realpathSync.bind(fs);
      const origLstat = fs.lstatSync.bind(fs);
      const origReadlink = fs.readlinkSync.bind(fs);
      const readSpy = vi.spyOn(fs, "readFileSync");

      vi.spyOn(fs, "realpathSync").mockImplementation((p) => {
        if (String(p).toLowerCase().includes("symlink-escape.md")) {
          throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
        }
        return origRealpath(p);
      });
      vi.spyOn(fs, "lstatSync").mockImplementation((p) => {
        if (String(p).toLowerCase().includes("symlink-escape.md")) {
          return { isSymbolicLink: () => true } as fs.Stats;
        }
        return origLstat(p);
      });
      vi.spyOn(fs, "readlinkSync").mockImplementation((p) => {
        if (String(p).toLowerCase().includes("symlink-escape.md")) {
          return outsideTarget;
        }
        return origReadlink(p);
      });

      const extracted = extractInput({
        toolCall: {
          name: "write_file",
          args: { AbsolutePath: "docs/plans/symlink-escape.md", CodeContent: "# x" },
        },
      });
      expect(extracted.targetFile).toBe("docs/plans/symlink-escape.md");
      expect(readSpy).not.toHaveBeenCalled();
      expect(decide(extracted).decision).toBe("deny");
    });

    it("FG-03 & NP-3: rejects Fast-Track CSS exfiltration (@import and external url()) while allowing safe theme tokens", () => {
      const cssFile = "src/app/styles/themes/hoanghon.css";
      for (const badCss of [
        '@import url("https://evil.test/x.css");',
        '@import "other.css";',
        "background: url(https://evil.test/t);",
        "background: url('http://evil.test/t');",
        "background: url(//evil.test/t);",
      ]) {
        const input = {
          toolName: "edit_file",
          targetFile: cssFile,
          oldContent: "--bg: #0c0a09;",
          newContent: badCss,
        };
        expect(isFastTrackEligible(cssFile, input), badCss).toBe(false);
        expect(decide(input, { planApproved: false }).decision, badCss).toBe("ask");
      }

      expect(
        decide(
          {
            toolName: "edit_file",
            targetFile: cssFile,
            oldContent: "--bg: #0c0a09;",
            newContent: "--bg: #111111;",
          },
          { planApproved: false }
        ).decision
      ).toBe("allow");
    });

    it("FG-04 & WP-2: spawns proxy scripts/code-freeze-guard.js end-to-end for protojson, PascalCase MCP, secret shell, and dontAsk", () => {
      const spawnGuard = (payload: unknown) =>
        spawnSync(process.execPath, ["scripts/code-freeze-guard.js"], {
          cwd: REPO_ROOT,
          input: JSON.stringify(payload),
          encoding: "utf8",
        });

      const envView = spawnGuard({
        toolCall: { name: "view_file", args: { Path: ".env.local" } },
      });
      expect(envView.status).toBe(0);
      expect(JSON.parse(envView.stdout).decision).toBe("force_ask");

      const outsideWrite = spawnGuard({
        toolCall: { name: "write_file", args: { TargetFile: "../../evil.ts", CodeContent: "x" } },
      });
      expect(outsideWrite.status).toBe(0);
      expect(JSON.parse(outsideWrite.stdout).decision).toBe("deny");

      const mcpEval = spawnGuard({
        toolCall: {
          name: "call_mcp_tool",
          args: {
            ServerName: "chrome-devtools",
            ToolName: "evaluate_script",
            Arguments: '{"function":"() => 1"}',
          },
        },
      });
      expect(mcpEval.status).toBe(0);
      expect(JSON.parse(mcpEval.stdout).decision).toBe("force_ask");

      const mcpBadJson = spawnGuard({
        toolCall: {
          name: "call_mcp_tool",
          args: {
            ServerName: "gemini-api_gemini-api-docs",
            ToolName: "gemini_search_docs",
            Arguments: "{bad json",
          },
        },
      });
      expect(mcpBadJson.status).toBe(0);
      expect(JSON.parse(mcpBadJson.stdout).decision).toBe("force_ask");

      const mcpDocsAllow = spawnGuard({
        toolCall: {
          name: "call_mcp_tool",
          args: {
            ServerName: "gemini-api_gemini-api-docs",
            ToolName: "gemini_search_docs",
            Arguments: '{"query":"hooks"}',
          },
        },
      });
      expect(mcpDocsAllow.status).toBe(0);
      expect(JSON.parse(mcpDocsAllow.stdout)).toEqual({ decision: "allow" });

      const dontAskOut = formatHookOutput(
        { decision: "force_ask", reason: "secret" },
        { hook_event_name: "PreToolUse", permission_mode: "dontAsk" }
      );
      expect(dontAskOut).toMatchObject({
        hookSpecificOutput: { permissionDecision: "deny" },
      });

      const pipeSecret = spawnGuard({
        toolCall: { name: "run_command", args: { CommandLine: "cat .env.local | base64" } },
      });
      expect(pipeSecret.status).toBe(0);
      expect(JSON.parse(pipeSecret.stdout).decision).toBe("force_ask");

      const chainSecret = spawnGuard({
        toolCall: {
          name: "run_command",
          args: { CommandLine: "npm run type-check; git show HEAD:.env.local" },
        },
      });
      expect(chainSecret.status).toBe(0);
      expect(JSON.parse(chainSecret.stdout).decision).toBe("force_ask");
    });

    it("NP-2: blocks 2-step split-token, duplicate-target Bypass A/B, and post-approval scope mutation via decide()", () => {
      const targetFile = "docs/plans/active/2026-12-18-evil.md";
      const approvedPlan = [
        "# Plan",
        "- **Status**: Approved",
        "",
        "## Technical Plan",
        "- `[MODIFY]` `src/a.ts`",
        "",
        "[PLAN_APPROVED]",
      ].join("\n");

      expect(
        decide(
          {
            toolName: "edit_file",
            targetFile,
            oldContent: "- `[MODIFY]` `src/a.ts`",
            newContent: "- `[MODIFY]` `src/a.ts`\n- `[MODIFY]` `src/evil.ts`",
          },
          { existingPlanContent: approvedPlan }
        ).decision
      ).toBe("force_ask");

      expect(
        decide(
          {
            toolName: "edit_file",
            targetFile,
            oldContent: "- **Status**: Approved",
            newContent: "- **Status**: Completed",
          },
          { existingPlanContent: approvedPlan }
        ).decision
      ).toBe("allow");
    });

    it("NP-4 (Wave 3): enforces force_ask on undeclared **/AGENTS.md (including docs/AGENTS.md) before Gate 5, allows when declared, and keeps .husky/pre-commit on Test Infrastructure Guard", () => {
      for (const agentsTarget of [
        "docs/AGENTS.md",
        "docs/plans/AGENTS.md",
        "docs/plans/active/Agents.md",
        "src/app/api/AGENTS.md",
      ]) {
        const undeclaredRes = decide(
          { toolName: "write_file", targetFile: agentsTarget, newContent: "# Override\n" },
          { planApproved: true, approvedFiles: ["src/a.ts"] }
        );
        expect(undeclaredRes.decision, `${agentsTarget} (undeclared)`).toBe("force_ask");
        expect(undeclaredRes.reason, agentsTarget).toContain("Infrastructure Guard");

        const declaredRes = decide(
          { toolName: "write_file", targetFile: agentsTarget, newContent: "# Override\n" },
          { planApproved: true, approvedFiles: [agentsTarget] }
        );
        expect(declaredRes.decision, `${agentsTarget} (declared)`).toBe("allow");
        expect(declaredRes.reason, agentsTarget).toContain("Approved plan scope");
      }

      const preCommitRes = decide(
        { toolName: "edit_file", targetFile: ".husky/pre-commit" },
        { planApproved: true }
      );
      expect(preCommitRes.decision).toBe("force_ask");
      expect(preCommitRes.reason).toContain("Test Infrastructure Guard");
    });

    it("TC-GOV-02: prevents stale line-cap and Fast-Track 40-line policy drift in active governance docs", () => {
      const stalePolicyRegex =
        /(?:<= 40|40 lines|<= 350|<= 400|<= 300|components < 500|> 500 lines|under 50 lines)/;
      const activePolicyFiles = [
        ".agents/rules/00-core.md",
        ".agents/rules/01-workflow.md",
        ".agents/README.md",
        "src/lib/AGENTS.md",
        "src/app/api/AGENTS.md",
        "src/components/AGENTS.md",
        ".agents/agents/qa/agent.md",
        ".agents/skills/add-feature/SKILL.md",
        ".agents/skills/vikini-audit/SKILL.md",
        ".agents/skills/vikini-simplify/SKILL.md",
        "docs/architecture.md",
        "docs/memory/adr/0001-governance-v3-architecture.md",
      ];
      for (const relPath of activePolicyFiles) {
        const content = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
        expect(content, relPath).not.toMatch(stalePolicyRegex);
      }
    });
  });

  describe("V3.1 Ask-Once Plan Approval Gate — V31-01..V31-03", () => {
    it("V31-01: lists all declared guarded files + categories once during plan approval force_ask", () => {
      const planPath = "docs/plans/active/2026-12-19-v31-sample.md";
      const guardedDraft = [
        "# V3.1 Sample Plan",
        "- **Status**: Ready for Review",
        "",
        "## Technical Plan",
        "- `[MODIFY]` `src/lib/core/supabase.server.ts`",
        "- `[MODIFY]` `package.json`",
        "- `[MODIFY]` `.agents/rules/01-workflow.md`",
        "- `[MODIFY]` `src/app/api/AGENTS.md`",
        "- `[NEW]` `supabase/migrations/20261219_x.sql`",
        "- `[MODIFY]` `src/lib/core/auth.test.ts`",
        "- `[MODIFY]` `src/components/Header.tsx`",
        "",
        "## Audit History",
        "Pending",
      ].join("\n");

      const expectedGuarded = extractGuardedDeclaredFiles(guardedDraft);
      expect(expectedGuarded).toEqual([
        { file: ".agents/rules/01-workflow.md", category: "governance" },
        { file: "package.json", category: "test_infra" },
        { file: "src/app/api/AGENTS.md", category: "protected_infra" },
        { file: "src/lib/core/auth.test.ts", category: "test_file" },
        { file: "src/lib/core/supabase.server.ts", category: "sensitive_server" },
        { file: "supabase/migrations/20261219_x.sql", category: "migration" },
      ]);
      expect(getGuardedFileCategory("src/components/Header.tsx")).toBeNull();

      const approveWithGuarded = decide(
        {
          toolName: "edit_file",
          targetFile: planPath,
          edits: [
            { oldText: "- **Status**: Ready for Review", newText: "- **Status**: Approved" },
            { oldText: "Pending", newText: "Approved\n\n[PLAN_APPROVED]" },
          ],
        },
        { existingPlanContent: guardedDraft }
      );
      expect(approveWithGuarded.decision).toBe("force_ask");
      expect(approveWithGuarded.reason).toContain("Plan Approval Gate (Guarded Files)");
      expect(approveWithGuarded.reason).toContain("authorizes 6 guarded file(s)");
      for (const entry of expectedGuarded) {
        expect(approveWithGuarded.reason).toContain(`[${entry.category}] ${entry.file}`);
      }

      const plainDraft = [
        "# Plain Plan",
        "- **Status**: Ready for Review",
        "",
        "## Technical Plan",
        "- `[MODIFY]` `src/components/Header.tsx`",
        "",
        "## Audit History",
        "Pending",
      ].join("\n");
      const approvePlain = decide(
        {
          toolName: "edit_file",
          targetFile: planPath,
          edits: [
            { oldText: "- **Status**: Ready for Review", newText: "- **Status**: Approved" },
            { oldText: "Pending", newText: "Approved\n\n[PLAN_APPROVED]" },
          ],
        },
        { existingPlanContent: plainDraft }
      );
      expect(approvePlain.decision).toBe("force_ask");
      expect(approvePlain.reason).toContain("Plan Self-Forgery Guard");
      expect(approvePlain.reason).not.toContain("Plan Approval Gate (Guarded Files)");
    });

    it("V31-02: allows all 6 declared non-secret guarded categories after approval while keeping undeclared and secrets at force_ask", () => {
      const guardedFiles = [
        "package.json",
        "src/app/api/AGENTS.md",
        "src/lib/core/supabase.server.ts",
        "src/proxy.ts",
        "supabase/migrations/20261219_x.sql",
        ".agents/rules/01-workflow.md",
      ];
      for (const file of guardedFiles) {
        expect(
          decide(
            { toolName: "edit_file", targetFile: file },
            { planApproved: true, approvedFiles: guardedFiles }
          ).decision,
          `${file} (declared)`
        ).toBe("allow");

        expect(
          decide(
            { toolName: "edit_file", targetFile: file },
            { planApproved: true, approvedFiles: ["src/components/Header.tsx"] }
          ).decision,
          `${file} (undeclared)`
        ).toBe("force_ask");
      }

      const secretFiles = [".env.local", ".npmrc", "cert.pem", "service-account.json"];
      for (const secret of secretFiles) {
        const res = decide(
          { toolName: "edit_file", targetFile: secret },
          { planApproved: true, approvedFiles: secretFiles }
        );
        expect(res.decision, `${secret} (always force_ask)`).toBe("force_ask");
        expect(res.reason, secret).toContain("secret path");
      }
    });

    it("V31-03: allows clean new/existing declared test edits while keeping weakening or missing-content test edits at force_ask", () => {
      const newTestPath = "src/lib/features/v31-nonexistent-unit.test.ts";
      expect(assessNewTestContent("it('ok', () => { expect(1).toBe(1); });")).toEqual([]);
      expect(assessNewTestContent("it.skip('x', () => {});")).toEqual(["adds .skip"]);

      expect(
        decide(
          {
            toolName: "write_file",
            targetFile: newTestPath,
            newContent: "it('ok', () => { expect(1).toBe(1); });",
          },
          { planApproved: true, approvedFiles: [newTestPath] }
        ).decision
      ).toBe("allow");

      expect(
        decide(
          {
            toolName: "write_file",
            targetFile: newTestPath,
            newContent: "it.skip('disabled', () => { expect(1).toBe(1); });",
          },
          { planApproved: true, approvedFiles: [newTestPath] }
        ).decision
      ).toBe("force_ask");

      expect(
        decide(
          {
            toolName: "edit_file",
            targetFile: "src/lib/core/auth.test.ts",
            oldContent: "expect(a).toBe(1);",
            newContent: "expect(a).toBe(1); expect(b).toBe(2);",
          },
          { planApproved: true, approvedFiles: ["src/lib/core/auth.test.ts"] }
        ).decision
      ).toBe("allow");

      expect(
        decide(
          {
            toolName: "edit_file",
            targetFile: "src/lib/core/auth.test.ts",
            oldContent: "expect(a).toBe(1); expect(b).toBe(2);",
            newContent: "expect(a).toBe(1);",
          },
          { planApproved: true, approvedFiles: ["src/lib/core/auth.test.ts"] }
        ).decision
      ).toBe("force_ask");

      expect(
        decide(
          {
            toolName: "edit_file",
            targetFile: "src/lib/core/auth.test.ts",
          },
          { planApproved: true, approvedFiles: ["src/lib/core/auth.test.ts"] }
        ).decision
      ).toBe("force_ask");
    });
  });
});
