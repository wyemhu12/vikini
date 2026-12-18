import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export interface ArchitectureViolation {
  rule: "AF-01" | "AF-02" | "AF-03" | "AF-04";
  file: string;
  specifier?: string;
  reason: string;
}

export const SERVER_MODULE_SPECIFIER_RE = /\.server(?:\.[mc]?[jt]sx?)?$/i;

const SOURCE_FILE_EXT_RE = /\.(?:ts|tsx|mts|cts)$/i;
const TEST_FILE_RE = /\.(?:test|spec)\.(?:ts|tsx|mts|cts|js|jsx)$/i;

function normalizeRepoPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "");
}

function isTestFile(repoRelativeFile: string): boolean {
  const norm = normalizeRepoPath(repoRelativeFile);
  return TEST_FILE_RE.test(norm) || /(?:^|\/)__tests__\//i.test(norm);
}

function isServerModuleFile(repoRelativeFile: string): boolean {
  return SERVER_MODULE_SPECIFIER_RE.test(normalizeRepoPath(repoRelativeFile));
}

function createTsAst(sourceCode: string, filePath = "file.ts"): ts.SourceFile {
  const kind = filePath.toLowerCase().endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(filePath, sourceCode, ts.ScriptTarget.Latest, true, kind);
}

/**
 * Extracts static, re-export, dynamic `import()`, `require()`, and `import("...").T` specifiers via AST.
 */
export function extractImportSpecifiers(sourceCode: string, filePath = "file.ts"): string[] {
  if (!sourceCode) return [];
  const sf = createTsAst(sourceCode, filePath);
  const specifiers: string[] = [];

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const firstArg = node.arguments[0];
      if (ts.isStringLiteralLike(firstArg)) {
        const isDynImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
        const isRequire = ts.isIdentifier(node.expression) && node.expression.text === "require";
        if (isDynImport || isRequire) {
          specifiers.push(firstArg.text);
        }
      }
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteralLike(node.argument.literal)
    ) {
      specifiers.push(node.argument.literal.text);
    }
    ts.forEachChild(node, visit);
  }

  ts.forEachChild(sf, visit);
  return specifiers;
}

/**
 * Checks only the leading directive prologue of a module for `"use client"`.
 */
export function hasUseClientDirective(sourceCode: string, filePath = "file.tsx"): boolean {
  if (!sourceCode) return false;
  const sf = createTsAst(sourceCode, filePath);
  for (const stmt of sf.statements) {
    if (ts.isExpressionStatement(stmt) && ts.isStringLiteral(stmt.expression)) {
      if (stmt.expression.text === "use client") {
        return true;
      }
      continue;
    }
    break;
  }
  return false;
}

/**
 * Determines whether a source file operates inside a client boundary for AF-02 enforcement.
 */
export function isClientBoundaryFile(repoRelativeFile: string, sourceCode: string): boolean {
  const rel = normalizeRepoPath(repoRelativeFile);
  if (!/\.(?:ts|tsx)$/i.test(rel) || isTestFile(rel) || isServerModuleFile(rel)) {
    return false;
  }
  if (rel.startsWith("src/app/api/")) {
    return false;
  }
  if (
    rel.startsWith("src/components/") ||
    rel.startsWith("src/lib/store/") ||
    rel.startsWith("src/app/features/")
  ) {
    return true;
  }
  return hasUseClientDirective(sourceCode, rel);
}

function resolveImportToSrcPath(repoRelativeFile: string, specifier: string): string | null {
  if (specifier.startsWith("@/")) {
    return `src/${specifier.slice(2)}`;
  }
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const dir = path.posix.dirname(normalizeRepoPath(repoRelativeFile));
    return path.posix.normalize(path.posix.join(dir, specifier));
  }
  return null;
}

/** AF-01: `src/components/ui/**` cannot import `@/lib/features/**` or `@/app/**`. */
export function checkUiLayerViolations(
  repoRelativeFile: string,
  sourceCode: string
): ArchitectureViolation[] {
  const rel = normalizeRepoPath(repoRelativeFile);
  if (isTestFile(rel) || !rel.startsWith("src/components/ui/")) return [];

  const violations: ArchitectureViolation[] = [];
  for (const spec of extractImportSpecifiers(sourceCode, rel)) {
    const resolved = resolveImportToSrcPath(rel, spec);
    if (resolved && (resolved.startsWith("src/lib/features/") || resolved.startsWith("src/app/"))) {
      violations.push({
        rule: "AF-01",
        file: rel,
        specifier: spec,
        reason: "Shared UI primitive cannot depend on src/lib/features/ or src/app/",
      });
    }
  }
  return violations;
}

/** AF-02: Client boundary files cannot import `*.server` modules (including `import type`). */
export function checkClientServerBoundaryViolations(
  repoRelativeFile: string,
  sourceCode: string
): ArchitectureViolation[] {
  const rel = normalizeRepoPath(repoRelativeFile);
  if (!isClientBoundaryFile(rel, sourceCode)) return [];

  const violations: ArchitectureViolation[] = [];
  for (const spec of extractImportSpecifiers(sourceCode, rel)) {
    if (SERVER_MODULE_SPECIFIER_RE.test(spec)) {
      violations.push({
        rule: "AF-02",
        file: rel,
        specifier: spec,
        reason: "Client boundary module cannot import *.server module",
      });
    }
  }
  return violations;
}

/** AF-03: Non-test `src/lib/core/**` cannot import upward into `src/lib/features/` or `src/app/`. */
export function checkCoreUpwardViolations(
  repoRelativeFile: string,
  sourceCode: string
): ArchitectureViolation[] {
  const rel = normalizeRepoPath(repoRelativeFile);
  if (isTestFile(rel) || !rel.startsWith("src/lib/core/")) return [];

  const violations: ArchitectureViolation[] = [];
  for (const spec of extractImportSpecifiers(sourceCode, rel)) {
    const resolved = resolveImportToSrcPath(rel, spec);
    if (resolved && (resolved.startsWith("src/lib/features/") || resolved.startsWith("src/app/"))) {
      violations.push({
        rule: "AF-03",
        file: rel,
        specifier: spec,
        reason: "Core singleton layer cannot import upward into src/lib/features/ or src/app/",
      });
    }
  }
  return violations;
}

/** AF-04: Non-test `*.server.*` files cannot declare a `"use client"` directive. */
export function checkServerUseClientViolations(
  repoRelativeFile: string,
  sourceCode: string
): ArchitectureViolation[] {
  const rel = normalizeRepoPath(repoRelativeFile);
  if (isTestFile(rel) || !isServerModuleFile(rel)) return [];

  if (hasUseClientDirective(sourceCode, rel)) {
    return [
      {
        rule: "AF-04",
        file: rel,
        reason: "*.server module cannot declare a 'use client' directive",
      },
    ];
  }
  return [];
}

function collectSourceFiles(dirAbs: string, out: string[]): void {
  if (!fs.existsSync(dirAbs)) return;
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, out);
    } else if (entry.isFile() && SOURCE_FILE_EXT_RE.test(entry.name)) {
      out.push(full);
    }
  }
}

/** Scans all source files under `srcRoot` against AF-01..AF-04. */
export function scanSrcArchitectureViolations(srcRoot: string): ArchitectureViolation[] {
  const files: string[] = [];
  collectSourceFiles(srcRoot, files);
  const violations: ArchitectureViolation[] = [];

  for (const absFile of files) {
    const rel = `src/${path.relative(srcRoot, absFile).replace(/\\/g, "/")}`;
    const content = fs.readFileSync(absFile, "utf8");
    violations.push(
      ...checkUiLayerViolations(rel, content),
      ...checkClientServerBoundaryViolations(rel, content),
      ...checkCoreUpwardViolations(rel, content),
      ...checkServerUseClientViolations(rel, content)
    );
  }
  return violations;
}
