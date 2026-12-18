import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it, expect } from "vitest";
import { REPO_ROOT } from "../guard-paths.js";
import {
  PLAN_HEADER_READ_BYTES,
  buildSessionStartOutput,
  parsePlanStatus,
  readPlanHead,
  runSessionStartHook,
  scanOpenPlans,
} from "./session-start.js";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("session-start hook", () => {
  it("TC-SS-01: returns {} when active/ and root docs/plans/ only contain Completed or non-plan files", () => {
    const plansDir = makeTempDir("vikini-ss-empty-");
    fs.mkdirSync(path.join(plansDir, "active"), { recursive: true });
    fs.writeFileSync(path.join(plansDir, "active", ".gitkeep"), "", "utf8");
    fs.writeFileSync(path.join(plansDir, "README.md"), "# Plans", "utf8");
    fs.writeFileSync(path.join(plansDir, "INDEX.md"), "# Index", "utf8");
    fs.writeFileSync(
      path.join(plansDir, "2026-12-10-done.md"),
      "# Done\n\n- **Status**: Completed\n",
      "utf8"
    );

    const res = runSessionStartHook("{}", { plansDir, nowMs: Date.UTC(2026, 11, 18) });
    expect(res).toEqual({ stdout: "{}", exitCode: 0 });
  });

  it("TC-SS-02: injects compact <= 5 lines / <= 360 chars protojson summary with stale >3d warning and bilingual status", () => {
    const plansDir = makeTempDir("vikini-ss-open-");
    const activeDir = path.join(plansDir, "active");
    fs.mkdirSync(activeDir, { recursive: true });

    const filler = "x".repeat(PLAN_HEADER_READ_BYTES + 200);
    const reviewPlan = path.join(activeDir, "2026-12-18-feature-a.md");
    fs.writeFileSync(
      reviewPlan,
      `# Feature A\n\n- **Trạng thái**: Ready for Review\n\n${filler}`,
      "utf8"
    );
    fs.writeFileSync(
      path.join(activeDir, "2026-12-10-old-approved.md"),
      "# Old Approved\n\n- **Status**: Approved\n",
      "utf8"
    );

    expect(Buffer.byteLength(readPlanHead(reviewPlan), "utf8")).toBe(PLAN_HEADER_READ_BYTES);
    expect(parsePlanStatus("- **Trạng thái**: Ready for Review\n")).toBe("Ready for Review");

    const nowMs = Date.UTC(2026, 11, 18, 12, 0, 0);
    const open = scanOpenPlans({ plansDir, nowMs });
    expect(open).toHaveLength(2);

    const res = runSessionStartHook("{}", { plansDir, nowMs });
    expect(res.exitCode).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      injectSteps: Array<{ systemMessage: { systemMessage: string } }>;
    };
    expect(Object.keys(parsed)).toEqual(["injectSteps"]);
    expect(parsed.injectSteps).toHaveLength(1);
    expect(Object.keys(parsed.injectSteps[0])).toEqual(["systemMessage"]);
    expect(Object.keys(parsed.injectSteps[0].systemMessage)).toEqual(["systemMessage"]);

    const msg = parsed.injectSteps[0].systemMessage.systemMessage;
    expect(msg.split("\n").length).toBeLessThanOrEqual(5);
    expect(msg.length).toBeLessThanOrEqual(360);
    expect(msg).toContain("docs/plans/active/2026-12-18-feature-a.md");
    expect(msg).toContain("Ready for Review");
    expect(msg).toContain("stale >3d");
  });

  it("TC-SS-03: truncates 5 open plans to (+2 more) and fails open to {} on corrupt stdin JSON", () => {
    const plansDir = makeTempDir("vikini-ss-many-");
    const activeDir = path.join(plansDir, "active");
    fs.mkdirSync(activeDir, { recursive: true });
    for (let i = 1; i <= 5; i += 1) {
      fs.writeFileSync(
        path.join(activeDir, `2026-12-1${i}-task-${i}.md`),
        `# Task ${i}\n\n- **Status**: Draft\n`,
        "utf8"
      );
    }

    const nowMs = Date.UTC(2026, 11, 18);
    const out = buildSessionStartOutput(scanOpenPlans({ plansDir, nowMs })) as {
      injectSteps: Array<{ systemMessage: { systemMessage: string } }>;
    };
    const msg = out.injectSteps[0].systemMessage.systemMessage;
    expect(msg.split("\n").length).toBeLessThanOrEqual(5);
    expect(msg).toContain("(+2 more)");

    const corruptRes = runSessionStartHook("{bad", { plansDir, nowMs });
    expect(corruptRes).toEqual({ stdout: "{}", exitCode: 0 });
  });

  it("Wiring Probe: spawns from .agents/ cwd and returns valid protojson with exit code 0", () => {
    const proc = spawnSync("node", ["scripts/hooks/session-start.js"], {
      cwd: path.join(REPO_ROOT, ".agents"),
      input: JSON.stringify({ conversationId: "probe-ss" }),
      encoding: "utf8",
    });
    expect(proc.status).toBe(0);
    expect(() => JSON.parse(proc.stdout)).not.toThrow();
  });
});
