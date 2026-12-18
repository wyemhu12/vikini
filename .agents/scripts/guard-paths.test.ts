import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  REPO_ROOT,
  REPO_ROOT_REAL,
  toPosix,
  normalizeForCompare,
  resolveCanonicalPath,
  inspectTargetPath,
  toRepoRelative,
  isEnvSecretPath,
  isSecretPath,
  isSensitiveAuthOrProxyFile,
} from "./guard-paths.js";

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

describe("guard-paths", () => {
  describe("toPosix & normalizeForCompare", () => {
    it("converts Windows backslashes to forward slashes", () => {
      const sep = String.fromCharCode(92);
      expect(toPosix(["a", "b", "c.ts"].join(sep))).toBe("a/b/c.ts");
    });

    it("normalises paths to trimmed lower-case POSIX for NTFS comparisons", () => {
      const sep = String.fromCharCode(92);
      expect(normalizeForCompare([".Husky", "Install.MJS"].join(sep))).toBe(".husky/install.mjs");
      expect(normalizeForCompare("  .AGENTS/Rules/00-Core.md  ")).toBe(".agents/rules/00-core.md");
      expect(normalizeForCompare(null)).toBe("");
      expect(normalizeForCompare(undefined)).toBe("");
    });
  });

  describe("toRepoRelative & inspectTargetPath (GP-01, GP-02)", () => {
    it("normalises relative POSIX and Windows paths inside REPO_ROOT", () => {
      expect(toRepoRelative("docs/plans/task.md")).toBe("docs/plans/task.md");
      const sep = String.fromCharCode(92);
      expect(toRepoRelative([".", "docs", "plans", "task.md"].join(sep))).toBe(
        "docs/plans/task.md"
      );
      expect(toRepoRelative(path.join(REPO_ROOT, "src", "app", "page.tsx"))).toBe(
        "src/app/page.tsx"
      );
    });

    it("returns null for paths escaping the repository or invalid inputs", () => {
      expect(toRepoRelative("../../etc/passwd")).toBeNull();
      expect(toRepoRelative("")).toBeNull();
      expect(toRepoRelative("   ")).toBeNull();
      expect(toRepoRelative(undefined)).toBeNull();
    });

    it("GP-01: detects directory junction, file symlink, dangling symlink, and circular symlink escapes outside rootDir", () => {
      const base = makeTempDir("vikini-gp-");
      const fakeRepo = path.join(base, "repo");
      const outsideDir = path.join(base, "outside");
      fs.mkdirSync(path.join(fakeRepo, "docs", "plans"), { recursive: true });
      fs.mkdirSync(outsideDir, { recursive: true });
      const outsideExisting = path.join(outsideDir, "secret.ts");
      fs.writeFileSync(outsideExisting, "secret", "utf8");

      const junctionLink = path.join(fakeRepo, "docs", "junc");
      const targetUnderJunction = path.join(junctionLink, "new-file.ts");
      let usedMockJunction = false;
      try {
        fs.symlinkSync(outsideDir, junctionLink, "junction");
      } catch (err) {
        if (!isPermError(err)) throw err;
        usedMockJunction = true;
        const origRealpath = fs.realpathSync.bind(fs);
        const origLstat = fs.lstatSync.bind(fs);
        const origReadlink = fs.readlinkSync.bind(fs);
        vi.spyOn(fs, "realpathSync").mockImplementation((p) => {
          const s = String(p);
          if (normalizeForCompare(s) === normalizeForCompare(junctionLink)) {
            return origRealpath(outsideDir);
          }
          return origRealpath(p);
        });
        vi.spyOn(fs, "lstatSync").mockImplementation((p) => {
          const s = String(p);
          if (normalizeForCompare(s) === normalizeForCompare(junctionLink)) {
            return { isSymbolicLink: () => true } as fs.Stats;
          }
          return origLstat(p);
        });
        vi.spyOn(fs, "readlinkSync").mockImplementation((p) => {
          const s = String(p);
          if (normalizeForCompare(s) === normalizeForCompare(junctionLink)) {
            return outsideDir;
          }
          return origReadlink(p);
        });
      }

      const juncInspected = inspectTargetPath(targetUnderJunction, fakeRepo);
      expect(juncInspected).not.toBeNull();
      expect(juncInspected?.isSymlinkEscape).toBe(true);
      expect(juncInspected?.withinRepo).toBe(false);
      expect(juncInspected?.repoRelative).toBeNull();
      if (usedMockJunction) {
        vi.restoreAllMocks();
      }

      const danglingLink = path.join(fakeRepo, "docs", "plans", "dangling.md");
      const danglingTarget = path.join(outsideDir, "not-yet-created.ts");
      try {
        fs.symlinkSync(danglingTarget, danglingLink, "file");
      } catch (err) {
        if (!isPermError(err)) throw err;
        const origRealpath = fs.realpathSync.bind(fs);
        const origLstat = fs.lstatSync.bind(fs);
        const origReadlink = fs.readlinkSync.bind(fs);
        vi.spyOn(fs, "realpathSync").mockImplementation((p) => {
          if (normalizeForCompare(String(p)) === normalizeForCompare(danglingLink)) {
            const e = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
            throw e;
          }
          return origRealpath(p);
        });
        vi.spyOn(fs, "lstatSync").mockImplementation((p) => {
          if (normalizeForCompare(String(p)) === normalizeForCompare(danglingLink)) {
            return { isSymbolicLink: () => true } as fs.Stats;
          }
          return origLstat(p);
        });
        vi.spyOn(fs, "readlinkSync").mockImplementation((p) => {
          if (normalizeForCompare(String(p)) === normalizeForCompare(danglingLink)) {
            return danglingTarget;
          }
          return origReadlink(p);
        });
      }

      const danglingInspected = inspectTargetPath(danglingLink, fakeRepo);
      expect(danglingInspected?.isSymlinkEscape).toBe(true);
      expect(danglingInspected?.withinRepo).toBe(false);
      expect(danglingInspected?.repoRelative).toBeNull();
      vi.restoreAllMocks();

      // Circular symlink (ELOOP) must also fail closed as symlink escape
      const loopPath = path.join(fakeRepo, "docs", "loop.md");
      const origRealpathForLoop = fs.realpathSync.bind(fs);
      vi.spyOn(fs, "realpathSync").mockImplementation((p) => {
        if (normalizeForCompare(String(p)) === normalizeForCompare(loopPath)) {
          throw Object.assign(new Error("ELOOP"), { code: "ELOOP" });
        }
        return origRealpathForLoop(p);
      });
      const loopInspected = inspectTargetPath(loopPath, fakeRepo);
      expect(loopInspected?.isSymlinkEscape).toBe(true);
      expect(loopInspected?.withinRepo).toBe(false);
      vi.restoreAllMocks();

      const revspec = inspectTargetPath("HEAD:.env.local");
      expect(revspec).not.toBeNull();
      expect(REPO_ROOT_REAL.length).toBeGreaterThan(0);
    });

    it("GP-02: resolves symlinked or dangling secret targets to true via isSecretPath", () => {
      const base = makeTempDir("vikini-gp2-");
      const secretDir = path.join(base, ".ssh");
      const repoDir = path.join(base, "repo");
      fs.mkdirSync(secretDir, { recursive: true });
      fs.mkdirSync(path.join(repoDir, "docs"), { recursive: true });

      const sshLink = path.join(repoDir, "docs", "ssh_dir");
      const targetThroughJunction = path.join(sshLink, "new_key");
      try {
        fs.symlinkSync(secretDir, sshLink, "junction");
      } catch (err) {
        if (!isPermError(err)) throw err;
        const origRealpath = fs.realpathSync.bind(fs);
        const origLstat = fs.lstatSync.bind(fs);
        const origReadlink = fs.readlinkSync.bind(fs);
        vi.spyOn(fs, "realpathSync").mockImplementation((p) => {
          if (normalizeForCompare(String(p)) === normalizeForCompare(sshLink)) {
            return origRealpath(secretDir);
          }
          return origRealpath(p);
        });
        vi.spyOn(fs, "lstatSync").mockImplementation((p) => {
          if (normalizeForCompare(String(p)) === normalizeForCompare(sshLink)) {
            return { isSymbolicLink: () => true } as fs.Stats;
          }
          return origLstat(p);
        });
        vi.spyOn(fs, "readlinkSync").mockImplementation((p) => {
          if (normalizeForCompare(String(p)) === normalizeForCompare(sshLink)) {
            return secretDir;
          }
          return origReadlink(p);
        });
      }

      const canonical = resolveCanonicalPath(targetThroughJunction, repoDir);
      expect(canonical).not.toBeNull();
      expect(normalizeForCompare(canonical)).toContain("/.ssh/new_key");
      expect(isSecretPath(targetThroughJunction)).toBe(true);
    });
  });

  describe("isEnvSecretPath & isSecretPath (GP-03)", () => {
    it("detects .env* files across relative, absolute, git rev:path, and glob patterns", () => {
      for (const secret of [
        ".env",
        ".env.local",
        ".env.production",
        ".ENV.local",
        "config/.env.development",
        "C:/Users/wyemh/vikini/.env.local",
        "C:\\Users\\wyemh\\vikini\\.env.local",
        "HEAD:.env.local",
        ":.env",
        "HEAD:./.env.production",
        "HEAD:src/../.env",
        "HEAD:C:\\Users\\wyemh\\vikini\\.env.local",
        ".env*",
        "**/.env*",
        ":(glob)**/.env",
        ".en[v]",
        ".en?",
        ".env.test.ts",
      ]) {
        expect(isEnvSecretPath(secret), secret).toBe(true);
        expect(isSecretPath(secret), secret).toBe(true);
      }
    });

    it("allows non-secret paths that merely contain 'env' in a filename", () => {
      for (const safe of [
        "src/lib/env.ts",
        "docs/environment.md",
        "src/lib/core/envConfig.ts",
        "HEAD:src/lib/env.ts",
        "*.ts",
        "",
      ]) {
        expect(isEnvSecretPath(safe), safe).toBe(false);
      }
      expect(isEnvSecretPath(undefined)).toBe(false);
      expect(isEnvSecretPath(null)).toBe(false);
    });

    it("GP-03: detects expanded secret patterns across Windows, POSIX, and trailing-dot segments", () => {
      for (const secret of [
        "cert.pem",
        "cert.pem.",
        "keys/priv.key",
        "store.p12",
        "cert.pfx",
        ".npmrc",
        ".npmrc.",
        "config/service-account-prod.json",
        "~/.ssh/id_rsa",
        "~/.aws/credentials",
        "~/.supabase/access-token",
        "~/.kube/config",
        "C:\\Users\\alice\\.ssh\\id_ed25519",
      ]) {
        expect(isSecretPath(secret), secret).toBe(true);
      }

      for (const safe of [
        "src/lib/env.ts",
        "supabase/migrations/1.sql",
        "package.json",
        "src/lib/apiKey.ts",
        "",
      ]) {
        expect(isSecretPath(safe), safe).toBe(false);
      }
      expect(isSecretPath(undefined)).toBe(false);
      expect(isSecretPath(null)).toBe(false);
    });
  });

  describe("isSensitiveAuthOrProxyFile (GP-04)", () => {
    it("GP-04: detects auth, proxy, and middleware files case-insensitively", () => {
      for (const sensitive of [
        "src/proxy.ts",
        "SRC/PROXY.TS",
        "src/middleware.ts",
        "src/app/api/auth/[...nextauth]/route.ts",
        "src/lib/core/auth.ts",
        "src/lib/features/auth/auth.ts",
      ]) {
        expect(isSensitiveAuthOrProxyFile(sensitive), sensitive).toBe(true);
      }
      expect(isSensitiveAuthOrProxyFile("src/app/features/chat/page.tsx")).toBe(false);
      expect(isSensitiveAuthOrProxyFile(null)).toBe(false);
    });
  });
});
