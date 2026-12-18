import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it, expect, vi } from "vitest";
import { REPO_ROOT, normalizeForCompare } from "../guard-paths.js";
import {
  DEFAULT_ARTIFACT_ROOTS,
  MAX_EDITED_FILES_PER_CONVERSATION,
  MAX_TRACKED_CONVERSATIONS,
  markConversationDirty,
  markConversationReminded,
  markConversationVerified,
  readConversationVerifyState,
  resolveSafeVerifyStatePath,
} from "./verify-state.js";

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

describe("verify-state", () => {
  it("TC-VS-01: marks dirty, deduplicates editedFiles, records reminder, and monotonically bumps lastEditAt", () => {
    const root = makeTempDir("vikini-vs-");
    const artifactDir = path.join(root, "conv-1");
    fs.mkdirSync(artifactDir, { recursive: true });
    const opts = { allowedRoots: [root], nowMs: 1_000_000 };

    expect(markConversationDirty(artifactDir, "conv-1", "src/a.ts", opts)).toBe(true);
    const first = readConversationVerifyState(artifactDir, "conv-1", opts);
    expect(first).toEqual({
      dirty: true,
      editedFiles: ["src/a.ts"],
      lastEditAt: 1_000_000,
      verifiedAt: null,
      remindedEditAt: null,
    });

    const scratchFiles = fs.readdirSync(path.join(artifactDir, "scratch"));
    expect(scratchFiles).toEqual([".verify_state.json"]);

    expect(markConversationReminded(artifactDir, "conv-1", 1_000_000, opts)).toBe(true);
    const reminded = readConversationVerifyState(artifactDir, "conv-1", opts);
    expect(reminded?.remindedEditAt).toBe(1_000_000);

    // Even with the same wall-clock timestamp, second edit monotonically bumps lastEditAt and clears reminder
    expect(markConversationDirty(artifactDir, "conv-1", "src/b.ts", opts)).toBe(true);
    const second = readConversationVerifyState(artifactDir, "conv-1", opts);
    expect(second).toEqual({
      dirty: true,
      editedFiles: ["src/a.ts", "src/b.ts"],
      lastEditAt: 1_000_001,
      verifiedAt: null,
      remindedEditAt: null,
    });

    // Deduplicates repeated edit of same file
    expect(
      markConversationDirty(artifactDir, "conv-1", "src/a.ts", {
        allowedRoots: [root],
        nowMs: 1_000_005,
      })
    ).toBe(true);
    expect(readConversationVerifyState(artifactDir, "conv-1", opts)?.editedFiles).toEqual([
      "src/b.ts",
      "src/a.ts",
    ]);
  });

  it("TC-VS-02: clears dirty on verification without erasing sibling conversations", () => {
    const root = makeTempDir("vikini-vs-");
    const artifactDir = path.join(root, "shared");
    fs.mkdirSync(artifactDir, { recursive: true });
    const opts = { allowedRoots: [root], nowMs: 2_000_000 };

    expect(markConversationDirty(artifactDir, "conv-1", "src/a.ts", opts)).toBe(true);
    expect(markConversationDirty(artifactDir, "conv-2", "src/c.ts", opts)).toBe(true);
    expect(
      markConversationVerified(artifactDir, "conv-1", { allowedRoots: [root], nowMs: 2_000_500 })
    ).toBe(true);

    expect(readConversationVerifyState(artifactDir, "conv-1", opts)).toEqual({
      dirty: false,
      editedFiles: [],
      lastEditAt: 2_000_000,
      verifiedAt: 2_000_500,
      remindedEditAt: null,
    });
    expect(readConversationVerifyState(artifactDir, "conv-2", opts)).toEqual({
      dirty: true,
      editedFiles: ["src/c.ts"],
      lastEditAt: 2_000_000,
      verifiedAt: null,
      remindedEditAt: null,
    });
  });

  it("TC-VS-03: rejects repo paths, outside allowedRoots, symlink escapes, and prototype keys with 0 bytes written", () => {
    const root = makeTempDir("vikini-vs-");
    const outside = makeTempDir("vikini-vs-outside-");
    const insideArtifact = path.join(root, "conv-safe");
    fs.mkdirSync(insideArtifact, { recursive: true });

    // Includes all 3 official Antigravity product roots in DEFAULT_ARTIFACT_ROOTS
    const joinedRoots = DEFAULT_ARTIFACT_ROOTS.map((r) => normalizeForCompare(r)).join("|");
    expect(joinedRoots).toContain("/.gemini/antigravity/brain");
    expect(joinedRoots).toContain("/.gemini/antigravity-cli");
    expect(joinedRoots).toContain("/.gemini/antigravity-ide");

    // Inside repo root is rejected even if passed in allowedRoots
    const repoSubdir = path.join(REPO_ROOT, "docs");
    expect(resolveSafeVerifyStatePath(repoSubdir, { allowedRoots: [REPO_ROOT] })).toBeNull();
    expect(
      markConversationDirty(repoSubdir, "conv-1", "src/a.ts", { allowedRoots: [REPO_ROOT] })
    ).toBe(false);
    expect(fs.existsSync(path.join(repoSubdir, "scratch"))).toBe(false);

    // Outside allowedRoots & relative traversal rejected
    expect(resolveSafeVerifyStatePath(outside, { allowedRoots: [root] })).toBeNull();
    expect(resolveSafeVerifyStatePath("relative/path", { allowedRoots: [root] })).toBeNull();
    expect(
      resolveSafeVerifyStatePath(path.join(root, "..", path.basename(outside)), {
        allowedRoots: [root],
      })
    ).toBeNull();

    // Prototype pollution keys rejected
    expect(
      markConversationDirty(insideArtifact, "__proto__", "src/a.ts", { allowedRoots: [root] })
    ).toBe(false);
    expect(
      markConversationDirty(insideArtifact, "constructor", "src/a.ts", { allowedRoots: [root] })
    ).toBe(false);
    expect(
      markConversationDirty(insideArtifact, "prototype", "src/a.ts", { allowedRoots: [root] })
    ).toBe(false);

    // Symlink escape on scratch/.verify_state.json -> repo/.env.local or outside root
    const symlinkArtifact = path.join(root, "symlink-conv");
    fs.mkdirSync(symlinkArtifact, { recursive: true });
    const scratchLink = path.join(symlinkArtifact, "scratch");
    const repoEnv = path.join(REPO_ROOT, ".env.local");
    try {
      fs.symlinkSync(outside, scratchLink, "junction");
    } catch (err) {
      if (!isPermError(err)) throw err;
      const origRealpath = fs.realpathSync.bind(fs);
      const origLstat = fs.lstatSync.bind(fs);
      const origReadlink = fs.readlinkSync.bind(fs);
      vi.spyOn(fs, "realpathSync").mockImplementation((p) => {
        if (normalizeForCompare(String(p)) === normalizeForCompare(scratchLink)) {
          return origRealpath(outside);
        }
        return origRealpath(p);
      });
      vi.spyOn(fs, "lstatSync").mockImplementation((p) => {
        if (normalizeForCompare(String(p)) === normalizeForCompare(scratchLink)) {
          return { isSymbolicLink: () => true } as fs.Stats;
        }
        return origLstat(p);
      });
      vi.spyOn(fs, "readlinkSync").mockImplementation((p) => {
        if (normalizeForCompare(String(p)) === normalizeForCompare(scratchLink)) {
          return repoEnv;
        }
        return origReadlink(p);
      });
    }

    expect(resolveSafeVerifyStatePath(symlinkArtifact, { allowedRoots: [root] })).toBeNull();
    expect(
      markConversationDirty(symlinkArtifact, "conv-x", "src/a.ts", { allowedRoots: [root] })
    ).toBe(false);
  });

  it("recovers cleanly from corrupt JSON and enforces conversation/file caps", () => {
    const root = makeTempDir("vikini-vs-");
    const artifactDir = path.join(root, "conv-corrupt");
    const scratchDir = path.join(artifactDir, "scratch");
    fs.mkdirSync(scratchDir, { recursive: true });
    fs.writeFileSync(path.join(scratchDir, ".verify_state.json"), "{not-valid-json", "utf8");
    const opts = { allowedRoots: [root] };

    expect(readConversationVerifyState(artifactDir, "conv-1", opts)).toBeNull();

    for (let i = 0; i < MAX_TRACKED_CONVERSATIONS + 5; i += 1) {
      expect(
        markConversationDirty(artifactDir, `conv-${i}`, "src/a.ts", {
          allowedRoots: [root],
          nowMs: 10_000 + i * 10,
        })
      ).toBe(true);
    }

    const rawParsed = JSON.parse(
      fs.readFileSync(path.join(scratchDir, ".verify_state.json"), "utf8")
    );
    expect(Object.keys(rawParsed).length).toBe(MAX_TRACKED_CONVERSATIONS);
    expect(rawParsed["conv-0"]).toBeUndefined();
    expect(rawParsed[`conv-${MAX_TRACKED_CONVERSATIONS + 4}`]).toBeDefined();

    for (let i = 0; i < MAX_EDITED_FILES_PER_CONVERSATION + 10; i += 1) {
      markConversationDirty(artifactDir, "conv-cap", `src/f-${i}.ts`, {
        allowedRoots: [root],
        nowMs: 50_000 + i,
      });
    }
    const capped = readConversationVerifyState(artifactDir, "conv-cap", opts);
    expect(capped?.editedFiles.length).toBe(MAX_EDITED_FILES_PER_CONVERSATION);
  });
});
