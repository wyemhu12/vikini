import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  ALLOWED_CROSS_FEATURE_EDGES,
  ALLOWED_LIB_VALUE_CYCLES,
  TIME_IN_TEST_BASELINE,
  auditCrossFeatureTangleRatchet,
  auditLibCycleRatchet,
  auditTimeInTestRatchet,
  checkClientServerBoundaryViolations,
  checkCoreUpwardViolations,
  checkCrossFeatureTangleRatchetFromMap,
  checkCrossFeatureTangleViolations,
  checkLibCycleRatchetFromMap,
  checkServerUseClientViolations,
  checkTimeInTestRatchetFromMap,
  checkTimeInTestViolations,
  checkUiLayerViolations,
  extractImportSpecifiers,
  findLibModuleCycles,
  findModuleCyclesFromMap,
  hasUseClientDirective,
  isClientBoundaryFile,
  scanSrcArchitectureViolations,
  summarizeCrossFeatureTangles,
  summarizeCrossFeatureTanglesFromMap,
} from "./architectureRules";

const REPO_ROOT = process.cwd();
const SRC_ROOT = path.resolve(REPO_ROOT, "src");

describe("Vikini Architecture Fitness (AF-01..AF-04)", () => {
  it("TC-AF-01..04: enforces zero boundary violations across live src/**", () => {
    const violations = scanSrcArchitectureViolations(SRC_ROOT);
    expect(violations).toEqual([]);
  });

  it("TC-AF-NP: detects AF-01..AF-04 violations while avoiding string/comment/property false positives", () => {
    // AF-01 negative & precision probes
    expect(
      checkUiLayerViolations(
        "src/components/ui/Button.tsx",
        `import { x } from "@/lib/features/chat/helper";`
      )
    ).toHaveLength(1);
    expect(
      checkUiLayerViolations("src/components/ui/Button.tsx", `import { y } from "../../app/page";`)
    ).toHaveLength(1);
    expect(
      checkUiLayerViolations(
        "src/components/ui/Button.tsx",
        [
          `export const label = "from '@/lib/features/fake'";`,
          `export function build() { return "from '@/app/fake'"; }`,
        ].join("\n")
      )
    ).toEqual([]);

    // AF-02 negative probes (static, import type, export type, dynamic import, client hook outside components/)
    expect(
      checkClientServerBoundaryViolations(
        "src/components/chat/Panel.tsx",
        `import type { Token } from "@/lib/core/auth.server";`
      )
    ).toHaveLength(1);
    expect(
      checkClientServerBoundaryViolations(
        "src/app/features/chat/View.tsx",
        `export { helper } from "./foo.server.mts";`
      )
    ).toHaveLength(1);
    expect(
      checkClientServerBoundaryViolations(
        "src/lib/features/files/useHook.ts",
        `"use client";\nconst m = import("../core/secret.server");\nvoid m;`
      )
    ).toHaveLength(1);
    expect(
      isClientBoundaryFile(
        "src/lib/features/files/useHook.ts",
        `"use client";\nexport const x = 1;`
      )
    ).toBe(true);
    expect(
      checkClientServerBoundaryViolations(
        "src/components/chat/Panel.tsx",
        `const text = conflictPrompt.serverChapter;\nvoid text;`
      )
    ).toEqual([]);

    // AF-03 negative probes (alias, relative ../)
    expect(
      checkCoreUpwardViolations(
        "src/lib/core/client.ts",
        `import { helper } from "../features/chat/helper";`
      )
    ).toHaveLength(1);
    expect(
      checkCoreUpwardViolations(
        "src/lib/core/client.ts",
        `import type { Route } from "@/app/api/chat/route";`
      )
    ).toHaveLength(1);
    expect(
      checkCoreUpwardViolations(
        "src/lib/core/client.test.ts",
        `import { helper } from "@/lib/features/local-llm/helper";`
      )
    ).toEqual([]);

    // AF-04 negative & precision probes (comment/BOM before directive prologue vs body string)
    expect(
      checkServerUseClientViolations(
        "src/lib/core/auth.server.ts",
        `\uFEFF// leading comment\n/* block */\n"use client";\nexport const a = 1;`
      )
    ).toHaveLength(1);
    expect(
      checkServerUseClientViolations(
        "src/lib/core/auth.server.ts",
        `export function describeRule() {\n  "use client";\n  return "ok";\n}`
      )
    ).toEqual([]);

    expect(hasUseClientDirective(`/* comment */\n"use client";\nexport const a = 1;`)).toBe(true);
    expect(extractImportSpecifiers(`type T = import("./a.server").Foo;`)).toEqual(["./a.server"]);
  });
});

describe("Vikini Deslop Architecture Fitness (AF-05..AF-07)", () => {
  it("TC-AF-05: enforces zero new value-import cycles and zero stale baseline entries in src/lib/**", () => {
    const result = auditLibCycleRatchet(SRC_ROOT);
    expect(ALLOWED_LIB_VALUE_CYCLES.size).toBe(0);
    expect(result.violations).toEqual([]);
    expect(result.staleEntries).toEqual([]);
    expect(findLibModuleCycles(SRC_ROOT, { includeTypeOnly: true })).toEqual([]);
  });

  it("TC-AF-05-NP: detects value cycles, bare relative cycles, expanded cycles, and stale baseline entries while ignoring erased type-only cycles", () => {
    // (a) 2-node value cycle
    const twoNode = new Map([
      ["src/lib/a.ts", `import { b } from "./b"; export const a = b;`],
      ["src/lib/b.ts", `import { a } from "./a"; export const b = a;`],
    ]);
    expect(checkLibCycleRatchetFromMap(twoNode, new Set()).violations).toHaveLength(1);
    expect(checkLibCycleRatchetFromMap(twoNode, new Set()).violations[0]?.rule).toBe("AF-05");

    // (b) 3-node value cycle (including re-export & side-effect import)
    const threeNode = new Map([
      ["src/lib/a.ts", `export { b } from "./b";`],
      ["src/lib/b.ts", `import "./c"; export const b = 1;`],
      ["src/lib/c.ts", `export const load = () => import("./a");`],
    ]);
    expect(checkLibCycleRatchetFromMap(threeNode, new Set()).violations).toHaveLength(1);

    // (c) self-loop
    const selfLoop = new Map([
      ["src/lib/self.ts", `import { x } from "./self"; export const x = 1;`],
    ]);
    expect(checkLibCycleRatchetFromMap(selfLoop, new Set()).violations).toHaveLength(1);

    // (d) 2-node allow-listed cycle expanding to 3 nodes
    const baselineTwo = new Set(["src/lib/a.ts <-> src/lib/b.ts"]);
    const expandedThree = new Map([
      ["src/lib/a.ts", `import { b } from "./b"; export const a = b;`],
      ["src/lib/b.ts", `import { c } from "./c"; export const b = c;`],
      ["src/lib/c.ts", `import { a } from "./a"; export const c = a;`],
    ]);
    const expandedRes = checkLibCycleRatchetFromMap(expandedThree, baselineTwo);
    expect(expandedRes.violations).toHaveLength(1);
    expect(expandedRes.staleEntries).toEqual(["src/lib/a.ts <-> src/lib/b.ts"]);

    // (e) bare relative "." and ".." cycle
    const bareRel = new Map([
      ["src/lib/pkg/index.ts", `import { helper } from "./helper"; export const root = helper;`],
      ["src/lib/pkg/helper.ts", `import { root } from "."; export const helper = root;`],
    ]);
    expect(checkLibCycleRatchetFromMap(bareRel, new Set()).violations).toHaveLength(1);

    // (f) stale baseline entry
    const cleanMap = new Map([["src/lib/ok.ts", `export const ok = 1;`]]);
    expect(checkLibCycleRatchetFromMap(cleanMap, baselineTwo).staleEntries).toEqual([
      "src/lib/a.ts <-> src/lib/b.ts",
    ]);

    // (g) type-only cycles are ignored by default and surfaced with includeTypeOnly
    const typeOnly = new Map([
      [
        "src/lib/t1.ts",
        `import type { T2 } from "./t2"; export type { T2 } from "./t2"; export interface T1 { x: T2 }`,
      ],
      ["src/lib/t2.ts", `import { type T1 } from "./t1"; export interface T2 { y: T1 }`],
    ]);
    expect(checkLibCycleRatchetFromMap(typeOnly, new Set()).violations).toEqual([]);
    expect(findModuleCyclesFromMap(typeOnly, { includeTypeOnly: true })).toHaveLength(1);
  });

  it("TC-AF-06: enforces zero new cross-feature tangles and zero stale baseline entries in src/lib/features/**", () => {
    const ratchet = auditCrossFeatureTangleRatchet(SRC_ROOT);
    expect(ratchet.violations).toEqual([]);
    expect(ratchet.staleEntries).toEqual([]);

    const summary = summarizeCrossFeatureTangles(SRC_ROOT);
    expect(ALLOWED_CROSS_FEATURE_EDGES.size).toBe(25);
    expect(summary.totalEdges).toBe(ALLOWED_CROSS_FEATURE_EDGES.size);
    expect(summary.valueEdges + summary.typeOnlyEdges).toBe(summary.totalEdges);
    expect(summary.bidirectionalPairs).toEqual([]);
  });

  it("TC-AF-06-NP: catches @/, relative, bare barrel, and type-only tangles while matching allow-listed extensionless edges and reporting stale keys", () => {
    // (a) @/ import
    expect(
      checkCrossFeatureTangleViolations(
        "src/lib/features/chat/x.ts",
        `import { h } from "@/lib/features/files/newHelper";`,
        { allowedEdges: new Set() }
      )
    ).toHaveLength(1);

    // (b) relative ../ and bare feature barrel @/lib/features/voice
    expect(
      checkCrossFeatureTangleViolations(
        "src/lib/features/chat/x.ts",
        `import { h } from "../files/newHelper";`,
        { allowedEdges: new Set() }
      )
    ).toHaveLength(1);
    expect(
      checkCrossFeatureTangleViolations(
        "src/lib/features/chat/x.ts",
        `import { start } from "@/lib/features/voice";`,
        { allowedEdges: new Set() }
      )
    ).toHaveLength(1);

    // (c) unallowed cross-feature import type
    expect(
      checkCrossFeatureTangleViolations(
        "src/lib/features/chat/x.ts",
        `import type { Foo } from "@/lib/features/gems/types";`,
        { allowedEdges: new Set() }
      )
    ).toHaveLength(1);

    // (d) direct single-file call WITHOUT knownFiles matches allow-listed extensionless edge
    expect(
      checkCrossFeatureTangleViolations(
        "src/lib/features/chat/conversations.ts",
        `import { x } from "@/lib/features/files/fileService.server";`
      )
    ).toEqual([]);

    // (e) stale baseline entry
    const staleRes = checkCrossFeatureTangleRatchetFromMap(
      new Map([["src/lib/features/alpha/a.ts", `export const a = 1;`]]),
      new Set(["src/lib/features/alpha/a.ts -> src/lib/features/beta/b.ts"])
    );
    expect(staleRes.violations).toEqual([]);
    expect(staleRes.staleEntries).toEqual([
      "src/lib/features/alpha/a.ts -> src/lib/features/beta/b.ts",
    ]);

    // (f) synthetic bidirectional summary counts (1 value + 1 type-only)
    const synthSummary = summarizeCrossFeatureTanglesFromMap(
      new Map([
        ["src/lib/features/alpha/a.ts", `import { b } from "@/lib/features/beta/b"; void b;`],
        [
          "src/lib/features/beta/b.ts",
          `import type { A } from "@/lib/features/alpha/a"; export type B = A;`,
        ],
      ])
    );
    expect(synthSummary.totalEdges).toBe(2);
    expect(synthSummary.valueEdges).toBe(1);
    expect(synthSummary.typeOnlyEdges).toBe(1);
    expect(synthSummary.bidirectionalPairs).toEqual(["alpha <-> beta"]);

    // (g) same-feature, core, test file, and comment/string non-violations
    expect(
      checkCrossFeatureTangleViolations(
        "src/lib/features/chat/x.ts",
        [
          `import { same } from "./other";`,
          `import { logger } from "@/lib/core/logger";`,
          `export const note = "from '@/lib/features/files/fake'";`,
        ].join("\n"),
        { allowedEdges: new Set() }
      )
    ).toEqual([]);
    expect(
      checkCrossFeatureTangleViolations(
        "src/lib/features/chat/x.test.ts",
        `import { h } from "@/lib/features/files/newHelper";`,
        { allowedEdges: new Set() }
      )
    ).toEqual([]);
  });

  it("TC-AF-07: enforces zero new real-timer waits and zero stale baseline entries across Vitest files", () => {
    const ratchet = auditTimeInTestRatchet(REPO_ROOT);
    expect(TIME_IN_TEST_BASELINE.size).toBe(0);
    expect(ratchet.violations).toEqual([]);
    expect(ratchet.staleEntries).toEqual([]);
  });

  it("TC-AF-07-NP: flags real timers in Vitest files and stale baseline entries while ignoring fake timers, spies, types, and Playwright E2E tests", () => {
    // (a)-(f) positive timer detections
    const positives = [
      `setTimeout(() => {}, 10);`,
      `setInterval(() => {}, 10);`,
      `globalThis.setTimeout(() => {}, 10);`,
      `window.setInterval(() => {}, 10);`,
      `globalThis["setTimeout"](() => {}, 10);`,
      `(setTimeout)(() => {}, 10);`,
      `(globalThis.setTimeout as typeof setTimeout)(() => {}, 10);`,
    ];
    for (const code of positives) {
      const violations = checkTimeInTestViolations("src/lib/sample.test.ts", code, new Set());
      expect(violations).toHaveLength(1);
      expect(violations[0]?.rule).toBe("AF-07");
    }

    // (g) stale baseline entry
    const staleRes = checkTimeInTestRatchetFromMap(
      new Map([["src/lib/fixed.test.ts", `vi.useFakeTimers(); setTimeout(() => {}, 10);`]]),
      new Set(["src/lib/fixed.test.ts"])
    );
    expect(staleRes.violations).toEqual([]);
    expect(staleRes.staleEntries).toEqual(["src/lib/fixed.test.ts"]);

    // (h)-(n) precision negatives
    const negatives: Array<[string, string]> = [
      ["src/lib/fake.test.ts", `vi.useFakeTimers();\nsetTimeout(() => {}, 10);`],
      ["src/lib/spy.test.ts", `vi.spyOn(globalThis, "setTimeout");`],
      ["src/lib/pw.test.ts", `test.setTimeout(120_000);`],
      ["src/lib/type.test.ts", `type Timer = ReturnType<typeof setTimeout>;`],
      [
        "src/lib/str.test.ts",
        `// setTimeout(() => {}, 10)\nexport const msg = "setInterval(fn, 5)";`,
      ],
      ["src/lib/prod.ts", `export const t = () => setTimeout(() => {}, 10);`],
      ["tests/e2e/smoke.test.ts", `setTimeout(() => {}, 10);`],
    ];
    for (const [filePath, code] of negatives) {
      expect(checkTimeInTestViolations(filePath, code, new Set())).toEqual([]);
    }
  });
});
