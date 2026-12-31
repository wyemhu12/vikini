// scripts/verify-security-guards.test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it, expect, afterEach } from "vitest";
import {
  BUNDLE_CHUNK_MAX_BYTES,
  BUNDLE_CHUNK_WARN_BYTES,
  checkAllowScriptsIntegrity,
  checkBundleSecurity,
  checkMigrationSecurity,
  checkStaticSourceSecurity,
  parseSqlFunctionSignature,
  runSecurityGuards,
  stripJsComments,
} from "./verify-security-guards.mjs";

const REPO_ROOT = process.cwd();
const SCRIPT_PATH = path.join(REPO_ROOT, "scripts", "verify-security-guards.mjs");

const tempDirs: string[] = [];

function makeTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vikini-sec-guards-"));
  tempDirs.push(dir);
  return dir;
}

function writeFile(root: string, relPath: string, content: string): void {
  const abs = path.join(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, "utf8");
}

const VALID_REBUILD_ALLOWED =
  "npm rebuild @google/genai esbuild fsevents protobufjs unrs-resolver --ignore-scripts=false";

function writeValidAllowScripts(root: string): void {
  writeFile(root, ".npmrc", "fund=false\nignore-scripts=true\n");
  writeFile(
    root,
    "package.json",
    JSON.stringify({
      scripts: {
        "rebuild:allowed": VALID_REBUILD_ALLOWED,
      },
      allowScripts: {
        "@google/genai": true,
        esbuild: true,
        fsevents: true,
        protobufjs: true,
        "unrs-resolver": true,
      },
    })
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("verify-security-guards (SG-01..SG-11)", () => {
  it("SG-T01: SG-01 allows only LANGUAGE_BOOTSTRAP_SCRIPT occurrence in src/app/layout.tsx", () => {
    const clean = makeTempRepo();
    writeFile(
      clean,
      "src/app/layout.tsx",
      `export default function L() { return <script dangerouslySetInnerHTML={{ __html: LANGUAGE_BOOTSTRAP_SCRIPT }} />; }`
    );
    expect(checkStaticSourceSecurity(clean).errors).toEqual([]);

    const secondOccurrence = makeTempRepo();
    writeFile(
      secondOccurrence,
      "src/app/layout.tsx",
      [
        `export default function L() {`,
        `  return <>`,
        `    <script dangerouslySetInnerHTML={{ __html: LANGUAGE_BOOTSTRAP_SCRIPT }} />`,
        `    <div dangerouslySetInnerHTML={{ __html: bad }} />`,
        `  </>;`,
        `}`,
      ].join("\n")
    );
    const secondRes = checkStaticSourceSecurity(secondOccurrence);
    expect(secondRes.errors.filter((e) => e.rule === "SG-01")).toHaveLength(1);
    expect(secondRes.errors[0]?.line).toBe(4);

    const otherFile = makeTempRepo();
    writeFile(
      otherFile,
      "src/app/foo.tsx",
      `export function F({ userInput }: { userInput: string }) { return <div dangerouslySetInnerHTML={{ __html: userInput }} />; }`
    );
    expect(checkStaticSourceSecurity(otherFile).errors.map((e) => e.rule)).toEqual(["SG-01"]);
  });

  it("SG-T02: SG-02 blocks eval()/new Function() across URLs, templates, regexes, and JSX comments while ignoring Redis .eval()", () => {
    const clean = makeTempRepo();
    writeFile(
      clean,
      "src/lib/safe.ts",
      [
        `export async function run(redis: { eval: (s: string) => Promise<void> }, host: string) {`,
        `  await redis.eval("LUA");`,
        `  // forbids eval(x) and new Function("a")`,
        `  const u = \`https://\${host}/api\`; // eval(ignored)`,
        `  return u;`,
        `}`,
      ].join("\n")
    );
    expect(checkStaticSourceSecurity(clean).errors).toEqual([]);
    expect(
      stripJsComments(`const u = \`https://\${host}/api\`; // eval(ignored)\nconst x = 1;`, "a.ts")
    ).not.toContain("eval(ignored)");

    const badCases: Array<{ file: string; code: string }> = [
      { file: "src/lib/a.ts", code: `export const f = (p: string) => eval(p);` },
      { file: "src/lib/b.ts", code: `export const f = () => new Function("return 1");` },
      {
        file: "src/lib/c.ts",
        code: `export const f = (p: string) => { const u = "https://example.com"; return eval(p); };`,
      },
      {
        file: "src/lib/d.ts",
        code: "export const f = (a: string, userInput: string) => { const u = `prefix ${a} https://example.com`; return eval(userInput); };",
      },
      {
        file: "src/lib/e.ts",
        code: `export const f = (userInput: string) => { const r = /https:\\/\\/foo/; void r; return eval(userInput); };`,
      },
      {
        file: "src/app/f.tsx",
        code: `export function C({ userInput }: { userInput: string }) { return <div>{/* eval(ignored) */}{eval(userInput)}</div>; }`,
      },
    ];

    for (const c of badCases) {
      const repo = makeTempRepo();
      writeFile(repo, c.file, c.code);
      const res = checkStaticSourceSecurity(repo);
      expect(
        res.errors.map((e) => e.rule),
        `case ${c.file}`
      ).toEqual(["SG-02"]);
    }
  });

  it("SG-T03: SG-03 blocks insecure TLS including after same-line URLs and template literals", () => {
    const clean = makeTempRepo();
    writeFile(clean, "src/lib/tls.ts", `export const agent = { rejectUnauthorized: true };`);
    expect(checkStaticSourceSecurity(clean).errors).toEqual([]);

    const badCases = [
      `export const agent = { rejectUnauthorized: false };`,
      `process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";`,
      `export const o = { url: "https://api.example.com", rejectUnauthorized: false };`,
      "export const mk = (h: string) => ({ url: `https://${h}/x`, rejectUnauthorized: false });",
    ];
    for (const code of badCases) {
      const repo = makeTempRepo();
      writeFile(repo, "src/lib/tls.ts", code);
      expect(
        checkStaticSourceSecurity(repo).errors.map((e) => e.rule),
        code
      ).toEqual(["SG-03"]);
    }
  });

  it("SG-T04: SG-04 blocks NEXT_PUBLIC_* secret env vars including after same-line URLs", () => {
    const clean = makeTempRepo();
    writeFile(
      clean,
      "src/lib/env.ts",
      `export const url = process.env.NEXT_PUBLIC_SUPABASE_URL; export const env = process.env.NEXT_PUBLIC_APP_ENV;`
    );
    expect(checkStaticSourceSecurity(clean).errors).toEqual([]);

    const badCases = [
      `export const k = process.env.NEXT_PUBLIC_GEMINI_API_KEY;`,
      `export const s = process.env.NEXT_PUBLIC_AUTH_SECRET;`,
      `const u = "https://example.com"; const k = process.env.NEXT_PUBLIC_API_SECRET; void u; void k;`,
    ];
    for (const code of badCases) {
      const repo = makeTempRepo();
      writeFile(repo, "src/lib/env.ts", code);
      expect(
        checkStaticSourceSecurity(repo).errors.map((e) => e.rule),
        code
      ).toEqual(["SG-04"]);
    }
  });

  it("SG-T05: SG-05 detects real-length secrets without leaking values and ignores placeholders and test files", () => {
    const clean = makeTempRepo();
    writeFile(clean, "src/lib/ui.ts", `export const placeholder = "AIzaSy...";`);
    const fakeKey = "AIzaSy" + "A1b2C3d4E5f6G7h8I9j0K1l2M3";
    writeFile(clean, "src/lib/foo.test.ts", `export const k = "${fakeKey}";`);
    expect(checkStaticSourceSecurity(clean).errors).toEqual([]);

    const dirty = makeTempRepo();
    const realLikeSb = "sb_secret_" + "1234567890abcdef1234";
    writeFile(dirty, "src/lib/a.ts", `export const k = "${fakeKey}";`);
    writeFile(dirty, "src/lib/b.ts", `export const s = "${realLikeSb}";`);
    writeFile(dirty, "src/lib/c.ts", `export const pem = "-----BEGIN PRIVATE KEY-----";`);
    const res = checkStaticSourceSecurity(dirty);
    expect(res.errors.map((e) => e.rule)).toEqual(["SG-05", "SG-05", "SG-05"]);
    for (const err of res.errors) {
      expect(err.message).not.toContain(fakeKey);
      expect(err.message).not.toContain(realLikeSb);
    }
  });

  it("SG-T06: SG-06 enforces ENABLE ROW LEVEL SECURITY per migration and forbids DISABLE", () => {
    const clean = makeTempRepo();
    writeFile(
      clean,
      "supabase/migrations/001.sql",
      `CREATE TABLE IF NOT EXISTS public.items (id uuid primary key);\nALTER TABLE public.items ENABLE ROW LEVEL SECURITY;\n`
    );
    expect(checkMigrationSecurity(clean).errors).toEqual([]);

    const missingRls = makeTempRepo();
    writeFile(
      missingRls,
      "supabase/migrations/001.sql",
      `CREATE TABLE public.items (id uuid primary key);\n`
    );
    expect(checkMigrationSecurity(missingRls).errors.map((e) => e.rule)).toEqual(["SG-06"]);

    const disabledRls = makeTempRepo();
    writeFile(
      disabledRls,
      "supabase/migrations/001.sql",
      `CREATE TABLE public.items (id uuid primary key);\nALTER TABLE public.items ENABLE ROW LEVEL SECURITY;\nALTER TABLE public.items DISABLE ROW LEVEL SECURITY;\n`
    );
    expect(checkMigrationSecurity(disabledRls).errors.map((e) => e.rule)).toEqual(["SG-06"]);
  });

  it("SG-T07: SG-07 handles post-body SECURITY DEFINER, balanced parens (VECTOR(3072)), overloads, and ALTER FUNCTION", () => {
    expect(parseSqlFunctionSignature("f(a UUID, v VECTOR(3072))", 1)).toEqual({
      arity: 2,
      closeIdx: 24,
    });
    expect(parseSqlFunctionSignature("f(   )", 1)).toEqual({ arity: 0, closeIdx: 5 });

    // (a) unpatched in 001.sql, patched in 002.sql -> PASS
    const a = makeTempRepo();
    writeFile(
      a,
      "supabase/migrations/001.sql",
      `CREATE FUNCTION public.fn_a(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN END; $$;`
    );
    writeFile(
      a,
      "supabase/migrations/002.sql",
      `ALTER FUNCTION public.fn_a(uuid) SET search_path = public, pg_temp;`
    );
    expect(checkMigrationSecurity(a).errors).toEqual([]);

    // (b) CREATE OR REPLACE in 003.sql drops search_path -> FAIL
    writeFile(
      a,
      "supabase/migrations/003.sql",
      `CREATE OR REPLACE FUNCTION public.fn_a(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN END; $$;`
    );
    expect(checkMigrationSecurity(a).errors.map((e) => e.rule)).toEqual(["SG-07"]);

    // (c) post-body SECURITY DEFINER without search_path -> FAIL
    const c = makeTempRepo();
    writeFile(
      c,
      "supabase/migrations/001.sql",
      `CREATE FUNCTION public.fn_c(p_id uuid) RETURNS void AS $$ BEGIN END; $$ LANGUAGE plpgsql SECURITY DEFINER;`
    );
    expect(checkMigrationSecurity(c).errors.map((e) => e.rule)).toEqual(["SG-07"]);

    // (d) post-body SECURITY DEFINER SET search_path TO public, pg_temp -> PASS
    const d = makeTempRepo();
    writeFile(
      d,
      "supabase/migrations/001.sql",
      `CREATE FUNCTION public.fn_d(p_id uuid) RETURNS void AS $$ BEGIN END; $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public, pg_temp;`
    );
    expect(checkMigrationSecurity(d).errors).toEqual([]);

    // (e) ALTER FUNCTION ... RESET search_path -> FAIL
    const e = makeTempRepo();
    writeFile(
      e,
      "supabase/migrations/001.sql",
      `CREATE FUNCTION public.fn_e(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN END; $$;`
    );
    writeFile(
      e,
      "supabase/migrations/002.sql",
      `ALTER FUNCTION public.fn_e(uuid) RESET search_path;`
    );
    expect(checkMigrationSecurity(e).errors.map((x) => x.rule)).toEqual(["SG-07"]);

    // (f) ALTER FUNCTION ... (UUID, VECTOR(3072)) SECURITY DEFINER without search_path -> FAIL
    const f = makeTempRepo();
    writeFile(
      f,
      "supabase/migrations/001.sql",
      `ALTER FUNCTION public.search_vec(UUID, VECTOR(3072)) SECURITY DEFINER;`
    );
    expect(checkMigrationSecurity(f).errors.map((x) => x.rule)).toEqual(["SG-07"]);

    // (g) Patching arity-2 VECTOR(3072) function with ALTER FUNCTION SET search_path -> PASS
    writeFile(
      f,
      "supabase/migrations/002.sql",
      `ALTER FUNCTION public.search_vec(UUID, VECTOR(3072)) SET search_path = public;`
    );
    expect(checkMigrationSecurity(f).errors).toEqual([]);

    // (h) Cross-arity overload preservation: foo(UUID, TEXT) INVOKER must NOT clear unpatched foo(UUID) DEFINER
    const h = makeTempRepo();
    writeFile(
      h,
      "supabase/migrations/001.sql",
      `CREATE FUNCTION public.foo(UUID) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN END; $$;`
    );
    writeFile(
      h,
      "supabase/migrations/002.sql",
      `CREATE FUNCTION public.foo(UUID, TEXT) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$ BEGIN END; $$;`
    );
    const hRes = checkMigrationSecurity(h);
    expect(hRes.errors.map((x) => x.rule)).toEqual(["SG-07"]);
    expect(hRes.errors[0]?.message).toContain("foo/1");
  });

  it("SG-T08: SG-08 allows sole TO service_role USING (true) and flags public, multi-role, and ALTER POLICY", () => {
    const clean = makeTempRepo();
    writeFile(
      clean,
      "supabase/migrations/001.sql",
      `CREATE POLICY "svc_all" ON public.items FOR ALL TO service_role USING (true) WITH CHECK (true);`
    );
    expect(checkMigrationSecurity(clean).errors).toEqual([]);

    const badPublic = makeTempRepo();
    writeFile(
      badPublic,
      "supabase/migrations/001.sql",
      `CREATE POLICY "open_all" ON public.items FOR SELECT USING (true);`
    );
    expect(checkMigrationSecurity(badPublic).errors.map((e) => e.rule)).toEqual(["SG-08"]);

    const badMultiRole = makeTempRepo();
    writeFile(
      badMultiRole,
      "supabase/migrations/001.sql",
      `CREATE POLICY "multi_all" ON public.items FOR ALL TO service_role, authenticated USING (true);`
    );
    expect(checkMigrationSecurity(badMultiRole).errors.map((e) => e.rule)).toEqual(["SG-08"]);

    const badAlter = makeTempRepo();
    writeFile(
      badAlter,
      "supabase/migrations/001.sql",
      `ALTER POLICY "u" ON public.items USING (true);`
    );
    expect(checkMigrationSecurity(badAlter).errors.map((e) => e.rule)).toEqual(["SG-08"]);
  });

  it("SG-T09: SG-09 validates package.json allowScripts, .npmrc, rebuild:allowed, and ci.yml supply chain", () => {
    const clean = makeTempRepo();
    writeValidAllowScripts(clean);
    writeFile(
      clean,
      ".github/workflows/ci.yml",
      "steps:\n  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n  - run: npm ci\n  - run: npm run rebuild:allowed\n"
    );
    expect(checkAllowScriptsIntegrity(clean).errors).toEqual([]);

    const badPkg = makeTempRepo();
    writeValidAllowScripts(badPkg);
    writeFile(
      badPkg,
      "package.json",
      JSON.stringify({
        scripts: { "rebuild:allowed": VALID_REBUILD_ALLOWED },
        allowScripts: { "evil-pkg": true },
      })
    );
    expect(checkAllowScriptsIntegrity(badPkg).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const wildcard = makeTempRepo();
    writeValidAllowScripts(wildcard);
    writeFile(
      wildcard,
      "package.json",
      JSON.stringify({
        scripts: { "rebuild:allowed": VALID_REBUILD_ALLOWED },
        allowScripts: { "*": true },
      })
    );
    expect(checkAllowScriptsIntegrity(wildcard).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const nullObj = makeTempRepo();
    writeValidAllowScripts(nullObj);
    writeFile(
      nullObj,
      "package.json",
      JSON.stringify({
        scripts: { "rebuild:allowed": VALID_REBUILD_ALLOWED },
        allowScripts: null,
      })
    );
    expect(checkAllowScriptsIntegrity(nullObj).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const missingNpmrc = makeTempRepo();
    writeValidAllowScripts(missingNpmrc);
    fs.rmSync(path.join(missingNpmrc, ".npmrc"));
    expect(checkAllowScriptsIntegrity(missingNpmrc).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const missingIgnoreScripts = makeTempRepo();
    writeValidAllowScripts(missingIgnoreScripts);
    writeFile(missingIgnoreScripts, ".npmrc", "fund=false\n# ignore-scripts=true\n");
    expect(checkAllowScriptsIntegrity(missingIgnoreScripts).errors.map((e) => e.rule)).toEqual([
      "SG-09",
    ]);

    const auditDisabled = makeTempRepo();
    writeValidAllowScripts(auditDisabled);
    writeFile(auditDisabled, ".npmrc", "fund=false\nignore-scripts=true\naudit=false\n");
    expect(checkAllowScriptsIntegrity(auditDisabled).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const ignoreScriptsFalse = makeTempRepo();
    writeValidAllowScripts(ignoreScriptsFalse);
    writeFile(
      ignoreScriptsFalse,
      ".npmrc",
      "fund=false\nignore-scripts=true\nignore-scripts=false\n"
    );
    expect(checkAllowScriptsIntegrity(ignoreScriptsFalse).errors.map((e) => e.rule)).toEqual([
      "SG-09",
    ]);

    const missingRebuild = makeTempRepo();
    writeValidAllowScripts(missingRebuild);
    writeFile(
      missingRebuild,
      "package.json",
      JSON.stringify({
        allowScripts: {
          "@google/genai": true,
          esbuild: true,
          fsevents: true,
          protobufjs: true,
          "unrs-resolver": true,
        },
      })
    );
    expect(checkAllowScriptsIntegrity(missingRebuild).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const badRebuildPkg = makeTempRepo();
    writeValidAllowScripts(badRebuildPkg);
    writeFile(
      badRebuildPkg,
      "package.json",
      JSON.stringify({
        scripts: { "rebuild:allowed": "npm rebuild esbuild evil-pkg --ignore-scripts=false" },
        allowScripts: {
          "@google/genai": true,
          esbuild: true,
          fsevents: true,
          protobufjs: true,
          "unrs-resolver": true,
        },
      })
    );
    expect(checkAllowScriptsIntegrity(badRebuildPkg).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const unsafeRebuildFlag = makeTempRepo();
    writeValidAllowScripts(unsafeRebuildFlag);
    writeFile(
      unsafeRebuildFlag,
      "package.json",
      JSON.stringify({
        scripts: {
          "rebuild:allowed":
            "npm rebuild @google/genai esbuild fsevents protobufjs unrs-resolver --prefix=. --ignore-scripts=false",
        },
        allowScripts: {
          "@google/genai": true,
          esbuild: true,
          fsevents: true,
          protobufjs: true,
          "unrs-resolver": true,
        },
      })
    );
    expect(checkAllowScriptsIntegrity(unsafeRebuildFlag).errors.map((e) => e.rule)).toEqual([
      "SG-09",
    ]);

    const ciBypass = makeTempRepo();
    writeValidAllowScripts(ciBypass);
    writeFile(
      ciBypass,
      ".github/workflows/ci.yml",
      "steps:\n  - run: npm ci --ignore-scripts=false\n"
    );
    expect(checkAllowScriptsIntegrity(ciBypass).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const ciUnpinned = makeTempRepo();
    writeValidAllowScripts(ciUnpinned);
    writeFile(ciUnpinned, ".github/workflows/ci.yml", "steps:\n  - uses: actions/checkout@v7\n");
    expect(checkAllowScriptsIntegrity(ciUnpinned).errors.map((e) => e.rule)).toEqual(["SG-09"]);

    const ciNoIgnoreScripts = makeTempRepo();
    writeValidAllowScripts(ciNoIgnoreScripts);
    writeFile(
      ciNoIgnoreScripts,
      ".github/workflows/ci.yml",
      "steps:\n  - run: npm ci --no-ignore-scripts\n"
    );
    expect(checkAllowScriptsIntegrity(ciNoIgnoreScripts).errors.map((e) => e.rule)).toEqual([
      "SG-09",
    ]);

    const npmrcForeground = makeTempRepo();
    writeValidAllowScripts(npmrcForeground);
    writeFile(npmrcForeground, ".npmrc", "ignore-scripts=true\nforeground-scripts=true\n");
    expect(checkAllowScriptsIntegrity(npmrcForeground).errors.map((e) => e.rule)).toEqual([
      "SG-09",
    ]);

    const pkgScriptBypass = makeTempRepo();
    writeValidAllowScripts(pkgScriptBypass);
    writeFile(
      pkgScriptBypass,
      "package.json",
      JSON.stringify({
        scripts: {
          "rebuild:allowed":
            "npm rebuild @google/genai esbuild fsevents protobufjs unrs-resolver --ignore-scripts=false",
          postbuild: "npm install --foreground-scripts",
        },
        allowScripts: {
          "@google/genai": true,
          esbuild: true,
          fsevents: true,
          protobufjs: true,
          "unrs-resolver": true,
        },
      })
    );
    expect(checkAllowScriptsIntegrity(pkgScriptBypass).errors.map((e) => e.rule)).toEqual([
      "SG-09",
    ]);

    const invalidSeverityLines = [
      "  - run: /tmp/opengrep scan --error --severity ERROR --severity CRITICAL \\",
      "  - run: /tmp/opengrep scan --severity=HIGH src/",
      "  - run: /tmp/opengrep scan --severity error src/",
      "  - run: /tmp/opengrep scan --severity \\",
      "  - run: /tmp/opengrep scan --severity= src/",
      '  - run: /tmp/opengrep scan --severity="ERROR"CRITICAL src/',
      '  - run: /tmp/opengrep scan --severity "CRITICAL',
      "  - run: /tmp/opengrep scan --severity=ERROR#CRITICAL src/",
    ];
    for (const line of invalidSeverityLines) {
      const badSevRepo = makeTempRepo();
      writeValidAllowScripts(badSevRepo);
      writeFile(badSevRepo, ".github/workflows/ci.yml", `steps:\n${line}\n`);
      expect(checkAllowScriptsIntegrity(badSevRepo).errors.map((e) => e.rule)).toEqual(["SG-09"]);
    }

    const validSevRepo = makeTempRepo();
    writeValidAllowScripts(validSevRepo);
    writeFile(
      validSevRepo,
      ".github/workflows/ci.yml",
      "steps:\n  - run: /tmp/opengrep scan --error --severity INFO --severity WARNING --severity ERROR \\ # --severity CRITICAL\n"
    );
    expect(checkAllowScriptsIntegrity(validSevRepo).errors).toEqual([]);
  });

  it("SG-T10: SG-10 fails closed on missing bundle/leaks and SG-11 warns at >512 KB and fails at >1536 KB", () => {
    const missing = makeTempRepo();
    expect(checkBundleSecurity(missing).errors.map((e) => e.rule)).toEqual(["SG-10"]);

    const leak = makeTempRepo();
    const realLikeSecret = "sb_secret_" + "1234567890abcdef1234";
    writeFile(
      leak,
      ".next/static/chunks/app.js",
      `console.warn("SUPABASE_SERVICE_ROLE_KEY", "${realLikeSecret}");`
    );
    const leakRes = checkBundleSecurity(leak);
    expect(leakRes.errors.every((e) => e.rule === "SG-10")).toBe(true);
    expect(leakRes.errors.length).toBeGreaterThanOrEqual(2);
    for (const err of leakRes.errors) {
      expect(err.message).not.toContain(realLikeSecret);
    }

    const warnRepo = makeTempRepo();
    writeFile(warnRepo, ".next/static/chunks/mid.js", "x".repeat(BUNDLE_CHUNK_WARN_BYTES + 1024));
    const warnRes = checkBundleSecurity(warnRepo);
    expect(warnRes.errors).toEqual([]);
    expect(warnRes.warnings.map((w) => w.rule)).toEqual(["SG-11"]);

    const hugeRepo = makeTempRepo();
    writeFile(hugeRepo, ".next/static/chunks/huge.js", "x".repeat(BUNDLE_CHUNK_MAX_BYTES + 1024));
    const hugeRes = checkBundleSecurity(hugeRepo);
    expect(hugeRes.errors.map((e) => e.rule)).toEqual(["SG-11"]);
  });

  it("SG-T11: live REPO_ROOT passes, CLI exits 0/1 properly, and ESM import has zero side effects", () => {
    const live = runSecurityGuards(REPO_ROOT);
    expect(live.exitCode).toBe(0);
    expect(live.errors).toEqual([]);

    const cliOk = spawnSync(process.execPath, [SCRIPT_PATH], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });
    expect(cliOk.status).toBe(0);

    const badRepo = makeTempRepo();
    writeFile(badRepo, "package.json", JSON.stringify({ allowScripts: { "evil-pkg": true } }));
    const cliFail = spawnSync(process.execPath, [SCRIPT_PATH], {
      cwd: badRepo,
      encoding: "utf8",
    });
    expect(cliFail.status).toBe(1);

    const esmProbe = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `await import(${JSON.stringify("file:///" + SCRIPT_PATH.replace(/\\/g, "/"))});`,
      ],
      { cwd: REPO_ROOT, encoding: "utf8" }
    );
    expect(esmProbe.status).toBe(0);
    expect(esmProbe.stdout).toBe("");
    expect(esmProbe.stderr).toBe("");
  });
});
