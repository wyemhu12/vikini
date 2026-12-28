import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it, expect, vi } from "vitest";
import { REPO_ROOT, normalizeForCompare } from "../guard-paths.js";
import {
  MAX_SCAN_FILE_BYTES,
  extractPostToolInput,
  isConsoleLogDisabledAtLine,
  isVerificationCommand,
  runPostToolUseHook,
  scanSourceContent,
} from "./post-tool-use.js";
import { readConversationVerifyState } from "./verify-state.js";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function isPermError(err: unknown): boolean {
  const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
  return code === "EPERM" || code === "EACCES";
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

describe("post-tool-use hook", () => {
  it("TC-PTU-01: marks dirty and returns {} on clean src files and logger.ts with eslint-disable no-console", () => {
    const workspace = makeTempDir("vikini-ptu-clean-");
    const fakeRepo = path.join(workspace, "repo");
    const artifactDir = path.join(workspace, "artifacts", "conv-1");
    fs.mkdirSync(path.join(fakeRepo, "src", "lib"), { recursive: true });
    fs.mkdirSync(artifactDir, { recursive: true });

    const cleanFile = path.join(fakeRepo, "src", "lib", "clean.ts");
    fs.writeFileSync(
      cleanFile,
      [
        "export function greet(name: string): string {",
        "  const pattern = /['\"`]/;",
        "  void pattern;",
        "  return name;",
        "}",
      ].join("\n"),
      "utf8"
    );

    const payload = {
      toolCall: { name: "edit_file", args: { Path: cleanFile } },
      conversationId: "conv-1",
      artifactDirectoryPath: artifactDir,
    };
    const res = runPostToolUseHook(JSON.stringify(payload), {
      repoRoot: fakeRepo,
      allowedRoots: [path.join(workspace, "artifacts")],
      nowMs: 1_000,
    });
    expect(res).toEqual({ stdout: "{}", exitCode: 0 });
    expect(
      readConversationVerifyState(artifactDir, "conv-1", {
        repoRoot: fakeRepo,
        allowedRoots: [path.join(workspace, "artifacts")],
      })?.dirty
    ).toBe(true);

    // Real repository src/lib/utils/logger.ts must yield 0 false positives
    const realLogger = fs.readFileSync(
      path.join(REPO_ROOT, "src", "lib", "utils", "logger.ts"),
      "utf8"
    );
    expect(scanSourceContent("src/lib/utils/logger.ts", realLogger)).toEqual([]);

    expect(
      isConsoleLogDisabledAtLine(
        ["// eslint-disable-next-line no-console", "console.log('ok');", "console.log('bad');"],
        2
      )
    ).toBe(true);
    expect(
      isConsoleLogDisabledAtLine(
        ["// eslint-disable-next-line no-console", "console.log('ok');", "console.log('bad');"],
        3
      )
    ).toBe(false);
  });

  it("TC-PTU-02: detects all 5 DLP secret patterns without leaking raw secrets into overwriteResult", () => {
    const workspace = makeTempDir("vikini-ptu-dlp-");
    const fakeRepo = path.join(workspace, "repo");
    const artifactDir = path.join(workspace, "artifacts", "conv-1");
    fs.mkdirSync(path.join(fakeRepo, "src", "lib"), { recursive: true });
    fs.mkdirSync(artifactDir, { recursive: true });

    const googleSecret = ["AIzaSy", "ABCDEFGHIJKLMNOPQRSTUV12"].join("");
    const anthropicSecret = ["sk-ant-", "abcdefghijklmnop1234"].join("");
    const groqSecret = ["gsk_", "abcdefghijklmnopqrstuv12"].join("");
    const supabaseSecret = ["sbp_", "0123456789abcdef012345"].join("");
    const pemHeader = ["-----BEGIN ", "PRIVATE KEY-----"].join("");

    const badFile = path.join(fakeRepo, "src", "lib", "bad.ts");
    fs.writeFileSync(
      badFile,
      [
        `const a = "${googleSecret}";`,
        `const b = "${anthropicSecret}";`,
        `const c = "${groqSecret}";`,
        `const d = "${supabaseSecret}";`,
        `const e = "${pemHeader}";`,
      ].join("\n"),
      "utf8"
    );

    const res = runPostToolUseHook(
      JSON.stringify({
        toolCall: { name: "write_file", args: { Path: badFile } },
        conversationId: "conv-1",
        artifactDirectoryPath: artifactDir,
      }),
      { repoRoot: fakeRepo, allowedRoots: [path.join(workspace, "artifacts")] }
    );

    expect(res.exitCode).toBe(0);
    const parsed = JSON.parse(res.stdout) as { overwriteResult: string };
    expect(Object.keys(parsed)).toEqual(["overwriteResult"]);
    expect(parsed.overwriteResult).toContain("Edit saved on src/lib/bad.ts");
    expect(parsed.overwriteResult.split("\n").length).toBeLessThanOrEqual(20);
    for (let line = 1; line <= 5; line += 1) {
      expect(parsed.overwriteResult).toContain(`DLP_SECRET L${line}`);
    }
    expect(parsed.overwriteResult).not.toContain(googleSecret);
    expect(parsed.overwriteResult).not.toContain(anthropicSecret);
    expect(parsed.overwriteResult).not.toContain(groqSecret);
    expect(parsed.overwriteResult).not.toContain(supabaseSecret);
  });

  it("TC-PTU-03: flags DEAD_SHADCN, NO_CONSOLE_LOG, NO_EXPLICIT_ANY via AST while avoiding false positives", () => {
    const content = [
      `import { card } from "./bg-card";`,
      `// console.log("ignored") const x: any = 1; bg-card`,
      `const okText = "console.log('ignored') as any";`,
      `export const badCls = "bg-card text-muted-foreground";`,
      `export function run(input: any, map: Record<string, any>) {`,
      `  console.log("debug", input);`,
      `  return { card, okText, map, cast: input as any };`,
      `}`,
    ].join("\n");

    const hits = scanSourceContent("src/app/Foo.tsx", content);
    expect(hits.some((v) => v.rule === "DEAD_SHADCN" && v.line === 4)).toBe(true);
    expect(hits.some((v) => v.rule === "NO_CONSOLE_LOG" && v.line === 6)).toBe(true);
    expect(hits.some((v) => v.rule === "NO_EXPLICIT_ANY" && v.line === 5)).toBe(true);
    expect(hits.some((v) => v.rule === "NO_EXPLICIT_ANY" && v.line === 7)).toBe(true);
    // Lines 1, 2, 3 must have zero violations
    expect(hits.some((v) => v.line <= 3)).toBe(false);

    // Generated database.types.ts skips NO_EXPLICIT_ANY
    expect(scanSourceContent("src/types/database.types.ts", "export type Row = any;")).toEqual([]);
  });

  it("TC-PTU-04: ignores errored tools, non-src files, secret paths, symlink escapes, test files, and >512KB files safely", () => {
    const workspace = makeTempDir("vikini-ptu-sec-");
    const fakeRepo = path.join(workspace, "repo");
    const outsideDir = path.join(workspace, "outside");
    const artifactDir = path.join(workspace, "artifacts", "conv-1");
    fs.mkdirSync(path.join(fakeRepo, "src", "lib"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "docs"), { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.mkdirSync(artifactDir, { recursive: true });

    const opts = { repoRoot: fakeRepo, allowedRoots: [path.join(workspace, "artifacts")] };

    const docsFile = path.join(fakeRepo, "docs", "CHANGELOG.md");
    fs.writeFileSync(docsFile, "console.log('ignored')\n", "utf8");
    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "edit_file", args: { Path: docsFile } },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      ).stdout
    ).toBe("{}");

    const envFile = path.join(fakeRepo, ".env.local");
    fs.writeFileSync(envFile, "AIzaSyABCDEFGHIJKLMNOPQRSTUV12\n", "utf8");
    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "edit_file", args: { Path: envFile } },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      ).stdout
    ).toBe("{}");

    // Errored tool call
    const badSrc = path.join(fakeRepo, "src", "lib", "err.ts");
    fs.writeFileSync(badSrc, "const x: any = 1;\n", "utf8");
    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "edit_file", args: { Path: badSrc } },
          error: "Tool failed",
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      ).stdout
    ).toBe("{}");

    // Oversized file marks dirty but skips Fast Sensor
    const hugeFile = path.join(fakeRepo, "src", "lib", "huge.ts");
    fs.writeFileSync(
      hugeFile,
      "const x: any = 1;\n" + "a".repeat(MAX_SCAN_FILE_BYTES + 100),
      "utf8"
    );
    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "write_file", args: { Path: hugeFile } },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      ).stdout
    ).toBe("{}");
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.dirty).toBe(true);

    // Symlink escape inside src/ never reads outside target
    const outsideSecret = path.join(outsideDir, "secret.ts");
    fs.writeFileSync(outsideSecret, "const x: any = 1;\n", "utf8");
    const linkInsideSrc = path.join(fakeRepo, "src", "lib", "escape.ts");
    try {
      fs.symlinkSync(outsideSecret, linkInsideSrc, "file");
    } catch (err) {
      if (!isPermError(err)) throw err;
      const origRealpath = fs.realpathSync.bind(fs);
      const origLstat = fs.lstatSync.bind(fs);
      const origReadlink = fs.readlinkSync.bind(fs);
      vi.spyOn(fs, "realpathSync").mockImplementation((p) => {
        if (normalizeForCompare(String(p)) === normalizeForCompare(linkInsideSrc)) {
          return origRealpath(outsideSecret);
        }
        return origRealpath(p);
      });
      vi.spyOn(fs, "lstatSync").mockImplementation((p) => {
        if (normalizeForCompare(String(p)) === normalizeForCompare(linkInsideSrc)) {
          return { isSymbolicLink: () => true } as fs.Stats;
        }
        return origLstat(p);
      });
      vi.spyOn(fs, "readlinkSync").mockImplementation((p) => {
        if (normalizeForCompare(String(p)) === normalizeForCompare(linkInsideSrc)) {
          return outsideSecret;
        }
        return origReadlink(p);
      });
    }

    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "edit_file", args: { Path: linkInsideSrc } },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      ).stdout
    ).toBe("{}");
  });

  it("TC-PTU-05: clears dirty only for unmasked verification commands and guards PowerShell 5.1 semicolon bypasses", () => {
    expect(isVerificationCommand("npm run verify")).toBe(true);
    expect(isVerificationCommand("npm run type-check")).toBe(true);
    expect(isVerificationCommand("npx tsc --noEmit")).toBe(true);
    expect(isVerificationCommand("npm run lint; npm run type-check")).toBe(true);
    expect(isVerificationCommand("npm run type-check && npm run lint")).toBe(true);

    // Negative Probes
    expect(isVerificationCommand("npm run type-check; npm run lint")).toBe(false);
    expect(isVerificationCommand("npm run type-check; echo ok")).toBe(false);
    expect(isVerificationCommand("npm run type-check || true")).toBe(false);
    expect(isVerificationCommand("echo npm run verify")).toBe(false);
    expect(isVerificationCommand("npm run verify | cat")).toBe(false);

    const workspace = makeTempDir("vikini-ptu-verify-");
    const fakeRepo = path.join(workspace, "repo");
    const artifactDir = path.join(workspace, "artifacts", "conv-1");
    fs.mkdirSync(path.join(fakeRepo, "src"), { recursive: true });
    fs.mkdirSync(artifactDir, { recursive: true });
    const srcFile = path.join(fakeRepo, "src", "index.ts");
    fs.writeFileSync(srcFile, "export const x = 1;\n", "utf8");
    const opts = { repoRoot: fakeRepo, allowedRoots: [path.join(workspace, "artifacts")] };

    runPostToolUseHook(
      JSON.stringify({
        toolCall: { name: "edit_file", args: { Path: srcFile } },
        conversationId: "conv-1",
        artifactDirectoryPath: artifactDir,
      }),
      opts
    );

    // PowerShell semicolon masking attempt MUST NOT clear dirty
    const maskedRes = runPostToolUseHook(
      JSON.stringify({
        toolCall: {
          name: "run_command",
          args: { CommandLine: "npm run type-check; npm run lint" },
        },
        conversationId: "conv-1",
        artifactDirectoryPath: artifactDir,
      }),
      opts
    );
    expect(maskedRes).toEqual({ stdout: "{}", exitCode: 0 });
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.dirty).toBe(true);

    // Clean verify command clears dirty and STILL returns "{}"
    const cleanRes = runPostToolUseHook(
      JSON.stringify({
        toolCall: { name: "run_command", args: { CommandLine: "npm run verify" } },
        conversationId: "conv-1",
        artifactDirectoryPath: artifactDir,
      }),
      opts
    );
    expect(cleanRes).toEqual({ stdout: "{}", exitCode: 0 });
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.dirty).toBe(false);
  });

  it("extracts TargetFile/AbsolutePath/file_path/CommandLine consistently", () => {
    expect(
      extractPostToolInput({
        toolCall: { name: "replace_file_content", args: { TargetFile: '"src/a.ts"' } },
      }).targetFile
    ).toBe("src/a.ts");
    expect(
      extractPostToolInput({
        tool_name: "run_command",
        tool_input: { command: "npm run type-check" },
      })
    ).toMatchObject({ toolName: "run_command", command: "npm run type-check" });
  });

  it("TC-PTU-06: accepts Windows .cmd verification sequences and rejects masked, partial, or prefixed variants", () => {
    // Positive Probes
    expect(isVerificationCommand("npm.cmd run verify")).toBe(true);
    expect(isVerificationCommand("npm.cmd run type-check")).toBe(true);
    expect(isVerificationCommand("npx.cmd tsc --noEmit")).toBe(true);
    expect(isVerificationCommand("npm.cmd run lint; npm.cmd run type-check")).toBe(true);
    expect(isVerificationCommand("npm.cmd run type-check && npm.cmd run lint")).toBe(true);

    // Negative Probes
    expect(isVerificationCommand("npm.cmd run type-check; npm.cmd run lint")).toBe(false);
    expect(isVerificationCommand("npm.cmd run type-check; echo ok")).toBe(false);
    expect(isVerificationCommand("npm.cmd run type-check || true")).toBe(false);
    expect(isVerificationCommand("npm.cmd run verify | cat")).toBe(false);
    expect(isVerificationCommand("npm.cmd run verify > out.txt")).toBe(false);
    expect(isVerificationCommand("npm.cmd run type-check:core")).toBe(false);
    expect(isVerificationCommand(".\\npm.cmd run verify")).toBe(false);
    expect(isVerificationCommand("NPM.CMD run verify")).toBe(false);

    const workspace = makeTempDir("vikini-ptu-cmd-verify-");
    const fakeRepo = path.join(workspace, "repo");
    const artifactDir = path.join(workspace, "artifacts", "conv-1");
    fs.mkdirSync(path.join(fakeRepo, "src"), { recursive: true });
    fs.mkdirSync(artifactDir, { recursive: true });
    const srcFile = path.join(fakeRepo, "src", "index.ts");
    fs.writeFileSync(srcFile, "export const x = 1;\n", "utf8");
    const opts = { repoRoot: fakeRepo, allowedRoots: [path.join(workspace, "artifacts")] };

    const markDirty = () =>
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "edit_file", args: { Path: srcFile } },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      );

    markDirty();
    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: {
            name: "run_command",
            args: { CommandLine: "npm.cmd run type-check; npm.cmd run lint" },
          },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      )
    ).toEqual({ stdout: "{}", exitCode: 0 });
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.dirty).toBe(true);

    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "run_command", args: { CommandLine: "npm.cmd run type-check:core" } },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      )
    ).toEqual({ stdout: "{}", exitCode: 0 });
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.dirty).toBe(true);

    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "run_command", args: { CommandLine: "npm.cmd run type-check" } },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      )
    ).toEqual({ stdout: "{}", exitCode: 0 });
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.dirty).toBe(false);

    markDirty();
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.dirty).toBe(true);
    expect(
      runPostToolUseHook(
        JSON.stringify({
          toolCall: { name: "run_command", args: { CommandLine: "npm.cmd run verify" } },
          conversationId: "conv-1",
          artifactDirectoryPath: artifactDir,
        }),
        opts
      )
    ).toEqual({ stdout: "{}", exitCode: 0 });
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.dirty).toBe(false);
  });

  it("Wiring Probe: spawns from .agents/ cwd and returns valid protojson with exit code 0", () => {
    const proc = spawnSync("node", ["scripts/hooks/post-tool-use.js"], {
      cwd: path.join(REPO_ROOT, ".agents"),
      input: JSON.stringify({
        toolCall: { name: "run_command", args: { CommandLine: "echo hi" } },
      }),
      encoding: "utf8",
    });
    expect(proc.status).toBe(0);
    expect(proc.stdout).toBe("{}");
  });
});
