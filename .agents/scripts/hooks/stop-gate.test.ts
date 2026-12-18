import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it, expect } from "vitest";
import { REPO_ROOT } from "../guard-paths.js";
import {
  STOP_REMINDER_TTL_MS,
  markConversationDirty,
  readConversationVerifyState,
} from "./verify-state.js";
import { MAX_STOP_REASON_LINES, evaluateStopGate, runStopGateHook } from "./stop-gate.js";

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

describe("stop-gate hook", () => {
  it("TC-SG-01: emits strict 2-key {decision, reason} <= 5 lines when all 6 conditions pass and persists remindedEditAt", () => {
    const root = makeTempDir("vikini-sg-");
    const artifactDir = path.join(root, "conv-1");
    fs.mkdirSync(artifactDir, { recursive: true });
    const opts = { allowedRoots: [root], nowMs: 1_000_000 };

    markConversationDirty(artifactDir, "conv-1", "src/a.ts", opts);
    markConversationDirty(artifactDir, "conv-1", "src/b.ts", opts);

    const out = evaluateStopGate(
      {
        terminationReason: "NO_TOOL_CALL",
        continuationActive: false,
        fullyIdle: true,
        conversationId: "conv-1",
        artifactDirectoryPath: artifactDir,
      },
      { allowedRoots: [root], nowMs: 1_005_000 }
    ) as { decision?: string; reason?: string };

    expect(Object.keys(out)).toEqual(["decision", "reason"]);
    expect(out.decision).toBe("continue");
    expect(out.reason).toContain("src/a.ts");
    expect(out.reason?.split("\n").length).toBeLessThanOrEqual(MAX_STOP_REASON_LINES);

    const updated = readConversationVerifyState(artifactDir, "conv-1", opts);
    expect(updated?.remindedEditAt).toBe(updated?.lastEditAt);
  });

  it("TC-SG-02: blocks loops in-turn, across turns (Turn 2), after TTL expiry, and on non-idle/non-NO_TOOL_CALL stops", () => {
    const root = makeTempDir("vikini-sg-loop-");
    const artifactDir = path.join(root, "conv-1");
    fs.mkdirSync(artifactDir, { recursive: true });
    const baseOpts = { allowedRoots: [root], nowMs: 1_000_000 };
    markConversationDirty(artifactDir, "conv-1", "src/a.ts", baseOpts);

    const basePayload = {
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
      fullyIdle: true,
      conversationId: "conv-1",
      artifactDirectoryPath: artifactDir,
    };

    // Blocked when continuationActive: true, fullyIdle: false, or other terminationReasons
    expect(evaluateStopGate({ ...basePayload, continuationActive: true }, baseOpts)).toEqual({});
    expect(evaluateStopGate({ ...basePayload, fullyIdle: false }, baseOpts)).toEqual({});
    for (const reason of ["USER_CANCELED", "ERROR", "MAX_INVOCATIONS"]) {
      expect(evaluateStopGate({ ...basePayload, terminationReason: reason }, baseOpts)).toEqual({});
    }

    // First reminder succeeds
    const first = evaluateStopGate(basePayload, { allowedRoots: [root], nowMs: 1_010_000 });
    expect(first).toHaveProperty("decision", "continue");

    // Turn 2 even with continuationActive: false MUST NOT nag again for the same lastEditAt
    expect(
      evaluateStopGate(
        { ...basePayload, continuationActive: false },
        { allowedRoots: [root], nowMs: 1_020_000 }
      )
    ).toEqual({});

    // A brand new edit bumps lastEditAt and clears remindedEditAt -> re-arms once
    markConversationDirty(artifactDir, "conv-1", "src/c.ts", {
      allowedRoots: [root],
      nowMs: 1_025_000,
    });
    // Expired beyond 30m TTL -> returns {}
    expect(
      evaluateStopGate(basePayload, {
        allowedRoots: [root],
        nowMs: 1_025_000 + STOP_REMINDER_TTL_MS + 1,
      })
    ).toEqual({});

    // Missing state or corrupt stdin JSON fails open to {}
    expect(runStopGateHook("{bad", baseOpts)).toEqual({ stdout: "{}", exitCode: 0 });
    expect(evaluateStopGate({ ...basePayload, conversationId: "missing-conv" }, baseOpts)).toEqual(
      {}
    );
  });

  it("Wiring Probe: .agents/hooks.json keeps code-freeze-guard and registers valid Wave 2 hook targets", () => {
    const hooksPath = path.join(REPO_ROOT, ".agents", "hooks.json");
    const parsed = JSON.parse(fs.readFileSync(hooksPath, "utf8")) as Record<string, unknown>;
    expect(parsed["code-freeze-guard"]).toBeDefined();
    expect(parsed["vikini-session-start"]).toBeDefined();
    expect(parsed["vikini-post-tool-use"]).toBeDefined();
    expect(parsed["vikini-stop-gate"]).toBeDefined();

    const postGroup = (
      parsed["vikini-post-tool-use"] as { PostToolUse: Array<{ matcher: string }> }
    ).PostToolUse[0];
    expect(postGroup.matcher.split("|")).toEqual([
      "write_to_file",
      "replace_file_content",
      "multi_replace_file_content",
      "write_file",
      "edit_file",
      "Write",
      "Edit",
      "MultiEdit",
      "run_command",
    ]);

    for (const relScript of [
      "scripts/code-freeze-guard.js",
      "scripts/hooks/session-start.js",
      "scripts/hooks/post-tool-use.js",
      "scripts/hooks/stop-gate.js",
    ]) {
      expect(fs.existsSync(path.join(REPO_ROOT, ".agents", relScript))).toBe(true);
    }

    const proc = spawnSync("node", ["scripts/hooks/stop-gate.js"], {
      cwd: path.join(REPO_ROOT, ".agents"),
      input: JSON.stringify({ terminationReason: "USER_CANCELED" }),
      encoding: "utf8",
    });
    expect(proc.status).toBe(0);
    expect(proc.stdout).toBe("{}");
  });
});
