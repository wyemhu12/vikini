import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export interface ArchitectureViolation {
  rule: "AF-01" | "AF-02" | "AF-03" | "AF-04" | "AF-05" | "AF-06" | "AF-07";
  file: string;
  specifier?: string;
  reason: string;
}

export interface TypedImportSpecifier {
  specifier: string;
  isTypeOnly: boolean;
}

export interface CrossFeatureEdge {
  fromFeature: string;
  toFeature: string;
  from: string;
  to: string;
  specifier: string;
  isTypeOnly: boolean;
}

export interface CrossFeaturePairSummary {
  pair: string;
  fromFeature: string;
  toFeature: string;
  edgeCount: number;
  valueEdgeCount: number;
  typeOnlyEdgeCount: number;
  bidirectional: boolean;
}

export interface CrossFeatureTangleSummary {
  totalEdges: number;
  valueEdges: number;
  typeOnlyEdges: number;
  pairCount: number;
  bidirectionalPairs: string[];
  pairs: CrossFeaturePairSummary[];
  edges: CrossFeatureEdge[];
}

export interface RealTimerCall {
  fn: string;
  line: number;
}

export interface RealTimerScanResult {
  hasFakeTimers: boolean;
  calls: RealTimerCall[];
}

export interface BaselineRatchetResult {
  violations: ArchitectureViolation[];
  staleEntries: string[];
}

export const SERVER_MODULE_SPECIFIER_RE = /\.server(?:\.[mc]?[jt]sx?)?$/i;

const SOURCE_FILE_EXT_RE = /\.(?:ts|tsx|mts|cts)$/i;
const TEST_FILE_RE = /\.(?:test|spec)\.(?:ts|tsx|mts|cts|js|jsx)$/i;
const VITEST_TEST_FILE_RE = /\.test\.tsx?$/i;
const JS_EXT_TO_TS_RE = /\.(js|jsx|mjs|cjs)$/i;
const FEATURE_NAME_RE = /^src\/lib\/features\/([^/]+)(?:\/|$)/;
const TIMER_FN_NAMES = new Set(["setTimeout", "setInterval"]);
const GLOBAL_TIMER_OBJECTS = new Set(["globalThis", "window", "global", "self"]);

const MODULE_EXT_CANDIDATES = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  "/index.ts",
  "/index.tsx",
  "/index.mts",
  "/index.cts",
];

const JS_TO_TS_MAP: Readonly<Record<string, readonly string[]>> = {
  js: [".ts", ".tsx"],
  jsx: [".tsx", ".ts"],
  mjs: [".mts", ".ts"],
  cjs: [".cts", ".ts"],
};

/** Baseline ratchet for existing runtime value-import cycles in `src/lib/**` (AF-05). */
export const ALLOWED_LIB_VALUE_CYCLES: ReadonlySet<string> = new Set();

/** Baseline ratchet for existing cross-feature import edges in `src/lib/features/**` (AF-06). */
export const ALLOWED_CROSS_FEATURE_EDGES: ReadonlySet<string> = new Set([
  "src/lib/features/chat/conversations.ts -> src/lib/features/files/fileService.server.ts",
  "src/lib/features/chat/googleDocsResolver.server.ts -> src/lib/features/files/documentParsers.ts",
  "src/lib/features/chat/googleDocsResolver.server.ts -> src/lib/features/files/fileValidation.ts",
  "src/lib/features/chat/googleDocsResolver.server.ts -> src/lib/features/files/geminiFiles.server.ts",
  "src/lib/features/gallery/galleryFilters.ts -> src/lib/features/image-gen/modelCapabilities.ts",
  "src/lib/features/gallery/galleryMapper.ts -> src/lib/features/image-gen/core/types.ts",
  "src/lib/features/gallery/galleryMapper.ts -> src/lib/features/image-gen/modelCapabilities.ts",
  "src/lib/features/hub/limitsPresenter.ts -> src/lib/features/live/liveTypes.ts",
  "src/lib/features/image-gen/studioHelpers.ts -> src/lib/features/chat/conversationListHelpers.ts",
  "src/lib/features/image-gen/studioPersistence.server.ts -> src/lib/features/chat/messages.ts",
  "src/lib/features/live/liveEventPump.ts -> src/lib/features/voice/audioPcmCapture.ts",
  "src/lib/features/live/livePromptBuilder.server.ts -> src/lib/features/chat/conversations.ts",
  "src/lib/features/live/livePromptBuilder.server.ts -> src/lib/features/novelcrafter/storyPersistence.server.ts",
  "src/lib/features/live/livePromptBuilder.server.ts -> src/lib/features/personas/prompt-builder.ts",
  "src/lib/features/live/liveSessionTransport.ts -> src/lib/features/voice/audioPcmCapture.ts",
  "src/lib/features/live/liveSessionTransport.ts -> src/lib/features/voice/audioStreamMonitor.ts",
  "src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts -> src/lib/features/local-llm/errors.ts",
  "src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts -> src/lib/features/local-llm/strataContextFit.ts",
  "src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts -> src/lib/features/local-llm/strataThinking.ts",
  "src/lib/features/novelcrafter/promptBuilder.ts -> src/lib/features/personas/prompt-builder.ts",
  "src/lib/features/novelcrafter/storyPersistence.server.ts -> src/lib/features/chat/conversations.ts",
  "src/lib/features/novelcrafter/streamRouting.server.ts -> src/lib/features/gems/gems.ts",
  "src/lib/features/novelcrafter/streamRouting.server.ts -> src/lib/features/personas/personas.ts",
  "src/lib/features/novelcrafter/streamRouting.server.ts -> src/lib/features/personas/prompt-builder.ts",
  "src/lib/features/projects/knowledgeUploadHelpers.ts -> src/lib/features/files/fileUploadHelpers.ts",
]);

/** Baseline ratchet for existing Vitest files using real timers without `useFakeTimers()` (AF-07). */
export const TIME_IN_TEST_BASELINE: ReadonlySet<string> = new Set();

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
  if (
    specifier === "." ||
    specifier === ".." ||
    specifier.startsWith("./") ||
    specifier.startsWith("../")
  ) {
    const dir = path.posix.dirname(normalizeRepoPath(repoRelativeFile));
    return path.posix.normalize(path.posix.join(dir, specifier));
  }
  return null;
}

/**
 * Extracts import/export specifiers along with whether each reference is strictly type-only.
 */
export function extractTypedImportSpecifiers(
  sourceCode: string,
  filePath = "file.ts"
): TypedImportSpecifier[] {
  if (!sourceCode) return [];
  const sf = createTsAst(sourceCode, filePath);
  const results: TypedImportSpecifier[] = [];

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
      const clause = node.importClause;
      let isTypeOnly = false;
      if (clause) {
        if (clause.isTypeOnly) {
          isTypeOnly = true;
        } else if (
          !clause.name &&
          clause.namedBindings &&
          ts.isNamedImports(clause.namedBindings) &&
          clause.namedBindings.elements.length > 0 &&
          clause.namedBindings.elements.every((el) => el.isTypeOnly)
        ) {
          isTypeOnly = true;
        }
      }
      results.push({ specifier: node.moduleSpecifier.text, isTypeOnly });
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      let isTypeOnly = node.isTypeOnly;
      if (
        !isTypeOnly &&
        node.exportClause &&
        ts.isNamedExports(node.exportClause) &&
        node.exportClause.elements.length > 0 &&
        node.exportClause.elements.every((el) => el.isTypeOnly)
      ) {
        isTypeOnly = true;
      }
      results.push({ specifier: node.moduleSpecifier.text, isTypeOnly });
    } else if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const firstArg = node.arguments[0];
      if (ts.isStringLiteralLike(firstArg)) {
        const isDynImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
        const isRequire = ts.isIdentifier(node.expression) && node.expression.text === "require";
        if (isDynImport || isRequire) {
          results.push({ specifier: firstArg.text, isTypeOnly: false });
        }
      }
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteralLike(node.argument.literal)
    ) {
      results.push({ specifier: node.argument.literal.text, isTypeOnly: true });
    }
    ts.forEachChild(node, visit);
  }

  ts.forEachChild(sf, visit);
  return results;
}

/**
 * Resolves an internal module specifier against a known set of repo-relative source files.
 */
export function resolveModuleFilePath(
  repoRelativeFile: string,
  specifier: string,
  knownFiles: ReadonlySet<string>
): string | null {
  const rawBase = resolveImportToSrcPath(repoRelativeFile, specifier);
  if (!rawBase) return null;
  const base = rawBase.replace(/\/+$/, "");

  if (knownFiles.has(base)) return base;
  for (const ext of MODULE_EXT_CANDIDATES) {
    const candidate = `${base}${ext}`;
    if (knownFiles.has(candidate)) return candidate;
  }

  const jsMatch = JS_EXT_TO_TS_RE.exec(base);
  if (jsMatch) {
    const stem = base.slice(0, -jsMatch[0].length);
    const mappedExts = JS_TO_TS_MAP[jsMatch[1].toLowerCase()] ?? [];
    for (const ext of mappedExts) {
      const candidate = `${stem}${ext}`;
      if (knownFiles.has(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * Extracts the feature directory name under `src/lib/features/<feature>/`, including bare barrels.
 */
export function extractFeatureName(repoRelativePath: string): string | null {
  const norm = normalizeRepoPath(repoRelativePath);
  const match = FEATURE_NAME_RE.exec(norm);
  if (!match) return null;
  const segment = match[1];
  if (SOURCE_FILE_EXT_RE.test(segment)) return null;
  return segment;
}

/**
 * Returns sorted baseline entries that are no longer active (must be pruned to ratchet forward).
 */
export function findStaleBaselineEntries(
  allowed: ReadonlySet<string>,
  activeKeys: ReadonlySet<string>
): string[] {
  return Array.from(allowed)
    .filter((key) => !activeKeys.has(key))
    .sort((a, b) => a.localeCompare(b));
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

function collectFilesMap(dirAbs: string, repoRoot: string): Map<string, string> {
  const files: string[] = [];
  collectSourceFiles(dirAbs, files);
  files.sort((a, b) => a.localeCompare(b));
  const map = new Map<string, string>();
  for (const absFile of files) {
    const rel = path.relative(repoRoot, absFile).replace(/\\/g, "/");
    map.set(rel, fs.readFileSync(absFile, "utf8"));
  }
  return map;
}

function formatCycleKey(cycle: readonly string[]): string {
  return cycle.join(" <-> ");
}

/**
 * Finds strongly connected dependency cycles (length > 1 or self-loop) via deterministic Tarjan SCC.
 */
export function findModuleCyclesFromMap(
  filesByRepoPath: ReadonlyMap<string, string>,
  options: { includeTypeOnly?: boolean; scopePrefix?: string } = {}
): string[][] {
  const includeTypeOnly = options.includeTypeOnly ?? false;
  const scopePrefix = options.scopePrefix ?? "";

  const normalizedMap = new Map<string, string>();
  for (const [rawPath, source] of filesByRepoPath.entries()) {
    const rel = normalizeRepoPath(rawPath);
    if (isTestFile(rel)) continue;
    if (scopePrefix && !rel.startsWith(scopePrefix)) continue;
    normalizedMap.set(rel, source);
  }

  const nodes = Array.from(normalizedMap.keys()).sort((a, b) => a.localeCompare(b));
  const knownFiles = new Set(nodes);
  const adjacency = new Map<string, string[]>();

  for (const node of nodes) {
    const source = normalizedMap.get(node) ?? "";
    const targets = new Set<string>();
    for (const entry of extractTypedImportSpecifiers(source, node)) {
      if (!includeTypeOnly && entry.isTypeOnly) continue;
      const resolved = resolveModuleFilePath(node, entry.specifier, knownFiles);
      if (resolved) targets.add(resolved);
    }
    adjacency.set(
      node,
      Array.from(targets).sort((a, b) => a.localeCompare(b))
    );
  }

  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  function strongConnect(node: string): void {
    indices.set(node, nextIndex);
    lowLinks.set(node, nextIndex);
    nextIndex++;
    stack.push(node);
    onStack.add(node);

    const neighbors = adjacency.get(node) ?? [];
    for (const neighbor of neighbors) {
      if (!indices.has(neighbor)) {
        strongConnect(neighbor);
        lowLinks.set(node, Math.min(lowLinks.get(node) ?? 0, lowLinks.get(neighbor) ?? 0));
      } else if (onStack.has(neighbor)) {
        lowLinks.set(node, Math.min(lowLinks.get(node) ?? 0, indices.get(neighbor) ?? 0));
      }
    }

    if (lowLinks.get(node) === indices.get(node)) {
      const component: string[] = [];
      while (stack.length > 0) {
        const member = stack.pop();
        if (!member) break;
        onStack.delete(member);
        component.push(member);
        if (member === node) break;
      }
      component.sort((a, b) => a.localeCompare(b));
      const isSelfLoop = component.length === 1 && (adjacency.get(node) ?? []).includes(node);
      if (component.length > 1 || isSelfLoop) {
        cycles.push(component);
      }
    }
  }

  for (const node of nodes) {
    if (!indices.has(node)) strongConnect(node);
  }
  cycles.sort((a, b) => formatCycleKey(a).localeCompare(formatCycleKey(b)));
  return cycles;
}

/** Finds module cycles within non-test `src/lib/**` files. */
export function findLibModuleCycles(
  srcRoot: string,
  options: { includeTypeOnly?: boolean } = {}
): string[][] {
  const repoRoot = path.dirname(srcRoot);
  const libMap = collectFilesMap(path.join(srcRoot, "lib"), repoRoot);
  return findModuleCyclesFromMap(libMap, {
    includeTypeOnly: options.includeTypeOnly,
    scopePrefix: "src/lib/",
  });
}

/** AF-05: Checks `src/lib/**` value-import cycles against an allow-list ratchet and reports stale keys. */
export function checkLibCycleRatchetFromMap(
  filesByRepoPath: ReadonlyMap<string, string>,
  allowedCycles: ReadonlySet<string> = ALLOWED_LIB_VALUE_CYCLES
): BaselineRatchetResult {
  const cycles = findModuleCyclesFromMap(filesByRepoPath, {
    includeTypeOnly: false,
    scopePrefix: "src/lib/",
  });
  const activeKeys = new Set(cycles.map(formatCycleKey));
  const violations: ArchitectureViolation[] = [];

  for (const cycle of cycles) {
    const key = formatCycleKey(cycle);
    if (!allowedCycles.has(key)) {
      violations.push({
        rule: "AF-05",
        file: cycle[0],
        specifier: key,
        reason: `Runtime value-import cycle detected in src/lib/ (not in ALLOWED_LIB_VALUE_CYCLES): ${key}`,
      });
    }
  }
  return {
    violations,
    staleEntries: findStaleBaselineEntries(allowedCycles, activeKeys),
  };
}

/** AF-05: Returns only violations for unallowed runtime value-import cycles in `src/lib/**`. */
export function checkLibCycleViolationsFromMap(
  filesByRepoPath: ReadonlyMap<string, string>,
  allowedCycles: ReadonlySet<string> = ALLOWED_LIB_VALUE_CYCLES
): ArchitectureViolation[] {
  return checkLibCycleRatchetFromMap(filesByRepoPath, allowedCycles).violations;
}

/** AF-05: Audits live `src/lib/**` value-import cycles and stale baseline entries. */
export function auditLibCycleRatchet(
  srcRoot: string,
  allowedCycles: ReadonlySet<string> = ALLOWED_LIB_VALUE_CYCLES
): BaselineRatchetResult {
  const repoRoot = path.dirname(srcRoot);
  const libMap = collectFilesMap(path.join(srcRoot, "lib"), repoRoot);
  return checkLibCycleRatchetFromMap(libMap, allowedCycles);
}

/** AF-05: Scans live `src/lib/**` for unallowed runtime value-import cycles. */
export function scanLibCycleViolations(
  srcRoot: string,
  allowedCycles: ReadonlySet<string> = ALLOWED_LIB_VALUE_CYCLES
): ArchitectureViolation[] {
  return auditLibCycleRatchet(srcRoot, allowedCycles).violations;
}

function isAllowedCrossFeatureEdge(
  from: string,
  to: string,
  allowedEdges: ReadonlySet<string>,
  hasKnownFiles: boolean
): boolean {
  if (allowedEdges.has(`${from} -> ${to}`)) return true;
  if (!hasKnownFiles && !SOURCE_FILE_EXT_RE.test(to)) {
    const trimmed = to.replace(/\/+$/, "");
    for (const ext of [".ts", ".tsx", ".mts", ".cts", "/index.ts", "/index.tsx"]) {
      if (allowedEdges.has(`${from} -> ${trimmed}${ext}`)) return true;
    }
  }
  return false;
}

function collectCrossFeatureEdgesForFile(
  repoRelativeFile: string,
  sourceCode: string,
  knownFiles?: ReadonlySet<string>
): CrossFeatureEdge[] {
  const rel = normalizeRepoPath(repoRelativeFile);
  if (isTestFile(rel)) return [];
  const fromFeature = extractFeatureName(rel);
  if (!fromFeature) return [];

  const deduped = new Map<string, CrossFeatureEdge>();
  for (const entry of extractTypedImportSpecifiers(sourceCode, rel)) {
    const resolved = knownFiles
      ? (resolveModuleFilePath(rel, entry.specifier, knownFiles) ??
        resolveImportToSrcPath(rel, entry.specifier))
      : resolveImportToSrcPath(rel, entry.specifier);
    if (!resolved) continue;

    const to = resolved.replace(/\/+$/, "");
    const toFeature = extractFeatureName(to);
    if (!toFeature || toFeature === fromFeature) continue;

    const edgeKey = `${rel} -> ${to}`;
    const existing = deduped.get(edgeKey);
    if (existing) {
      if (!entry.isTypeOnly) existing.isTypeOnly = false;
    } else {
      deduped.set(edgeKey, {
        fromFeature,
        toFeature,
        from: rel,
        to,
        specifier: entry.specifier,
        isTypeOnly: entry.isTypeOnly,
      });
    }
  }
  return Array.from(deduped.values()).sort((a, b) =>
    `${a.from} -> ${a.to}`.localeCompare(`${b.from} -> ${b.to}`)
  );
}

/** AF-06: Checks a single feature file for undeclared cross-feature imports. */
export function checkCrossFeatureTangleViolations(
  repoRelativeFile: string,
  sourceCode: string,
  options: { knownFiles?: ReadonlySet<string>; allowedEdges?: ReadonlySet<string> } = {}
): ArchitectureViolation[] {
  const allowedEdges = options.allowedEdges ?? ALLOWED_CROSS_FEATURE_EDGES;
  const hasKnownFiles = options.knownFiles !== undefined;
  const edges = collectCrossFeatureEdgesForFile(repoRelativeFile, sourceCode, options.knownFiles);
  const violations: ArchitectureViolation[] = [];

  for (const edge of edges) {
    if (!isAllowedCrossFeatureEdge(edge.from, edge.to, allowedEdges, hasKnownFiles)) {
      violations.push({
        rule: "AF-06",
        file: edge.from,
        specifier: edge.specifier,
        reason: `Cross-feature tangle (${edge.fromFeature} -> ${edge.toFeature}) is not in ALLOWED_CROSS_FEATURE_EDGES: ${edge.from} -> ${edge.to}`,
      });
    }
  }
  return violations;
}

/** Summarizes cross-feature edges, pair counts, and bidirectional couplings from an in-memory map. */
export function summarizeCrossFeatureTanglesFromMap(
  filesByRepoPath: ReadonlyMap<string, string>
): CrossFeatureTangleSummary {
  const normalizedMap = new Map<string, string>();
  for (const [rawPath, source] of filesByRepoPath.entries()) {
    const rel = normalizeRepoPath(rawPath);
    if (isTestFile(rel)) continue;
    normalizedMap.set(rel, source);
  }

  const knownFiles = new Set(normalizedMap.keys());
  const sortedPaths = Array.from(knownFiles).sort((a, b) => a.localeCompare(b));
  const edges: CrossFeatureEdge[] = [];

  for (const filePath of sortedPaths) {
    if (!extractFeatureName(filePath)) continue;
    edges.push(
      ...collectCrossFeatureEdgesForFile(filePath, normalizedMap.get(filePath) ?? "", knownFiles)
    );
  }
  edges.sort((a, b) => `${a.from} -> ${a.to}`.localeCompare(`${b.from} -> ${b.to}`));

  const pairMap = new Map<string, CrossFeaturePairSummary>();
  for (const edge of edges) {
    const pairKey = `${edge.fromFeature} -> ${edge.toFeature}`;
    const existing = pairMap.get(pairKey);
    if (existing) {
      existing.edgeCount++;
      if (edge.isTypeOnly) existing.typeOnlyEdgeCount++;
      else existing.valueEdgeCount++;
    } else {
      pairMap.set(pairKey, {
        pair: pairKey,
        fromFeature: edge.fromFeature,
        toFeature: edge.toFeature,
        edgeCount: 1,
        valueEdgeCount: edge.isTypeOnly ? 0 : 1,
        typeOnlyEdgeCount: edge.isTypeOnly ? 1 : 0,
        bidirectional: false,
      });
    }
  }

  const bidirectionalSet = new Set<string>();
  for (const summary of pairMap.values()) {
    const reverseKey = `${summary.toFeature} -> ${summary.fromFeature}`;
    if (pairMap.has(reverseKey)) {
      summary.bidirectional = true;
      const [a, b] = [summary.fromFeature, summary.toFeature].sort((x, y) => x.localeCompare(y));
      bidirectionalSet.add(`${a} <-> ${b}`);
    }
  }

  const pairs = Array.from(pairMap.values()).sort((a, b) => a.pair.localeCompare(b.pair));
  const valueEdges = edges.filter((e) => !e.isTypeOnly).length;
  const typeOnlyEdges = edges.length - valueEdges;

  return {
    totalEdges: edges.length,
    valueEdges,
    typeOnlyEdges,
    pairCount: pairs.length,
    bidirectionalPairs: Array.from(bidirectionalSet).sort((a, b) => a.localeCompare(b)),
    pairs,
    edges,
  };
}

/** Summarizes cross-feature tangles across live `src/lib/features/**`. */
export function summarizeCrossFeatureTangles(srcRoot: string): CrossFeatureTangleSummary {
  const repoRoot = path.dirname(srcRoot);
  const libMap = collectFilesMap(path.join(srcRoot, "lib"), repoRoot);
  return summarizeCrossFeatureTanglesFromMap(libMap);
}

/** AF-06: Checks cross-feature tangles against an edge allow-list ratchet and reports stale keys. */
export function checkCrossFeatureTangleRatchetFromMap(
  filesByRepoPath: ReadonlyMap<string, string>,
  allowedEdges: ReadonlySet<string> = ALLOWED_CROSS_FEATURE_EDGES
): BaselineRatchetResult {
  const summary = summarizeCrossFeatureTanglesFromMap(filesByRepoPath);
  const activeKeys = new Set(summary.edges.map((e) => `${e.from} -> ${e.to}`));
  const violations: ArchitectureViolation[] = [];

  for (const edge of summary.edges) {
    const key = `${edge.from} -> ${edge.to}`;
    if (!allowedEdges.has(key)) {
      violations.push({
        rule: "AF-06",
        file: edge.from,
        specifier: edge.specifier,
        reason: `Cross-feature tangle (${edge.fromFeature} -> ${edge.toFeature}) is not in ALLOWED_CROSS_FEATURE_EDGES: ${key}`,
      });
    }
  }
  return {
    violations,
    staleEntries: findStaleBaselineEntries(allowedEdges, activeKeys),
  };
}

/** AF-06: Audits live `src/lib/features/**` cross-feature tangles and stale baseline entries. */
export function auditCrossFeatureTangleRatchet(
  srcRoot: string,
  allowedEdges: ReadonlySet<string> = ALLOWED_CROSS_FEATURE_EDGES
): BaselineRatchetResult {
  const repoRoot = path.dirname(srcRoot);
  const libMap = collectFilesMap(path.join(srcRoot, "lib"), repoRoot);
  return checkCrossFeatureTangleRatchetFromMap(libMap, allowedEdges);
}

/** AF-06: Scans live `src/lib/features/**` for undeclared cross-feature imports. */
export function scanCrossFeatureTangleViolations(
  srcRoot: string,
  allowedEdges: ReadonlySet<string> = ALLOWED_CROSS_FEATURE_EDGES
): ArchitectureViolation[] {
  return auditCrossFeatureTangleRatchet(srcRoot, allowedEdges).violations;
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function getTimerCallName(expr: ts.Expression): string | null {
  const unwrapped = unwrapExpression(expr);
  if (ts.isIdentifier(unwrapped) && TIMER_FN_NAMES.has(unwrapped.text)) {
    return unwrapped.text;
  }
  if (ts.isPropertyAccessExpression(unwrapped)) {
    const obj = unwrapExpression(unwrapped.expression);
    if (
      ts.isIdentifier(obj) &&
      GLOBAL_TIMER_OBJECTS.has(obj.text) &&
      TIMER_FN_NAMES.has(unwrapped.name.text)
    ) {
      return `${obj.text}.${unwrapped.name.text}`;
    }
  }
  if (ts.isElementAccessExpression(unwrapped)) {
    const obj = unwrapExpression(unwrapped.expression);
    const arg = unwrapped.argumentExpression;
    if (
      ts.isIdentifier(obj) &&
      GLOBAL_TIMER_OBJECTS.has(obj.text) &&
      ts.isStringLiteralLike(arg) &&
      TIMER_FN_NAMES.has(arg.text)
    ) {
      return `${obj.text}.${arg.text}`;
    }
  }
  return null;
}

/**
 * Extracts real timer calls (`setTimeout`/`setInterval`) and `useFakeTimers()` presence via AST.
 */
export function extractRealTimerCalls(
  sourceCode: string,
  filePath = "file.test.ts"
): RealTimerScanResult {
  if (!sourceCode) return { hasFakeTimers: false, calls: [] };
  const sf = createTsAst(sourceCode, filePath);
  let hasFakeTimers = false;
  const calls: RealTimerCall[] = [];

  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node)) {
      const callee = unwrapExpression(node.expression);
      if (
        (ts.isIdentifier(callee) && callee.text === "useFakeTimers") ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === "useFakeTimers")
      ) {
        hasFakeTimers = true;
      } else {
        const timerName = getTimerCallName(node.expression);
        if (timerName) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          calls.push({ fn: timerName, line: line + 1 });
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  ts.forEachChild(sf, visit);
  return { hasFakeTimers, calls };
}

function isVitestUnitTestFile(repoRelativeFile: string): boolean {
  const rel = normalizeRepoPath(repoRelativeFile);
  return VITEST_TEST_FILE_RE.test(rel) && !rel.startsWith("tests/e2e/");
}

/** AF-07: Checks a single Vitest file for real timer calls without `useFakeTimers()`. */
export function checkTimeInTestViolations(
  repoRelativeFile: string,
  sourceCode: string,
  allowedFiles: ReadonlySet<string> = TIME_IN_TEST_BASELINE
): ArchitectureViolation[] {
  const rel = normalizeRepoPath(repoRelativeFile);
  if (!isVitestUnitTestFile(rel) || allowedFiles.has(rel)) return [];

  const scan = extractRealTimerCalls(sourceCode, rel);
  if (scan.hasFakeTimers || scan.calls.length === 0) return [];

  const summary = scan.calls.map((c) => `${c.fn}@L${c.line}`).join(", ");
  return [
    {
      rule: "AF-07",
      file: rel,
      specifier: summary,
      reason: `Vitest file calls real timer without useFakeTimers() (${summary}); use vi.useFakeTimers() or deterministic synchronization`,
    },
  ];
}

/** AF-07: Audits an in-memory map of test files against the real-timer baseline ratchet. */
export function checkTimeInTestRatchetFromMap(
  filesByRepoPath: ReadonlyMap<string, string>,
  allowedFiles: ReadonlySet<string> = TIME_IN_TEST_BASELINE
): BaselineRatchetResult {
  const activeKeys = new Set<string>();
  const violations: ArchitectureViolation[] = [];
  const entries = Array.from(filesByRepoPath.entries()).sort(([a], [b]) => a.localeCompare(b));

  for (const [rawPath, source] of entries) {
    const rel = normalizeRepoPath(rawPath);
    if (!isVitestUnitTestFile(rel)) continue;
    const scan = extractRealTimerCalls(source, rel);
    if (!scan.hasFakeTimers && scan.calls.length > 0) {
      activeKeys.add(rel);
      if (!allowedFiles.has(rel)) {
        const summary = scan.calls.map((c) => `${c.fn}@L${c.line}`).join(", ");
        violations.push({
          rule: "AF-07",
          file: rel,
          specifier: summary,
          reason: `Vitest file calls real timer without useFakeTimers() (${summary}); use vi.useFakeTimers() or deterministic synchronization`,
        });
      }
    }
  }
  return {
    violations,
    staleEntries: findStaleBaselineEntries(allowedFiles, activeKeys),
  };
}

/** AF-07: Audits live Vitest files under `src/` and `tests/` (excluding `tests/e2e/`). */
export function auditTimeInTestRatchet(
  repoRoot: string,
  allowedFiles: ReadonlySet<string> = TIME_IN_TEST_BASELINE
): BaselineRatchetResult {
  const fileMap = new Map<string, string>();
  for (const subDir of ["src", "tests"]) {
    const collected: string[] = [];
    collectSourceFiles(path.join(repoRoot, subDir), collected);
    collected.sort((a, b) => a.localeCompare(b));
    for (const absFile of collected) {
      const rel = path.relative(repoRoot, absFile).replace(/\\/g, "/");
      if (!isVitestUnitTestFile(rel)) continue;
      fileMap.set(rel, fs.readFileSync(absFile, "utf8"));
    }
  }
  return checkTimeInTestRatchetFromMap(fileMap, allowedFiles);
}

/** AF-07: Scans live Vitest files under `src/` and `tests/` (excluding `tests/e2e/`) for real timer calls. */
export function scanTimeInTestViolations(
  repoRoot: string,
  allowedFiles: ReadonlySet<string> = TIME_IN_TEST_BASELINE
): ArchitectureViolation[] {
  return auditTimeInTestRatchet(repoRoot, allowedFiles).violations;
}
