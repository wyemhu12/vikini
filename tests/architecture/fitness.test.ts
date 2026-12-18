import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  checkClientServerBoundaryViolations,
  checkCoreUpwardViolations,
  checkServerUseClientViolations,
  checkUiLayerViolations,
  extractImportSpecifiers,
  hasUseClientDirective,
  isClientBoundaryFile,
  scanSrcArchitectureViolations,
} from "./architectureRules";

const SRC_ROOT = path.resolve(process.cwd(), "src");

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
