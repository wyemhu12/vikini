// Automated contract parity gate verifying docs/contracts.md TypeScript interfaces against live Zod v4 schemas.

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { chatStreamRequestSchema, strataSamplingSchema } from "@/app/api/chat-stream/validators";
import {
  branchConversationSchema,
  createConversationSchema,
  updateConversationSchema,
} from "@/app/api/conversations/validators";
import { createGemSchema, deleteGemSchema, updateGemSchema } from "@/app/api/gems/validators";
import {
  assistantMetaSchema,
  compareMetaSchema,
  postMessageSchema,
} from "@/app/api/messages/validators";
import {
  createProjectSchema,
  knowledgeSearchSchema,
  updateProjectSchema,
  uploadDocumentSchema,
} from "@/app/api/projects/validators";
import { deleteUserAccountSchema } from "@/app/api/user/account/validators";
import { patchDefaultModelSchema } from "@/app/api/user/default-model/validators";
import { CodexExtractRequestSchema } from "@/lib/features/novelcrafter/codexExtract";
import { ChapterQuickCheckRequestSchema } from "@/lib/features/novelcrafter/quickCheckTypes";
import {
  WorkshopChatRequestSchema,
  WorkshopContextSelectionSchema,
} from "@/lib/features/novelcrafter/workshopChatPrompt";

const CONTRACTS_DOC_PATH = path.resolve(process.cwd(), "docs/contracts.md");

export interface ParsedDocInterface {
  name: string;
  keys: string[];
  nestedObjectKeys: Record<string, string[]>;
}

export interface ExactComparisonResult {
  ok: boolean;
  interfaceMissing: boolean;
  missingInDoc: string[];
  extraInDoc: string[];
}

export interface SubsetComparisonResult {
  ok: boolean;
  interfaceMissing: boolean;
  missingInDoc: string[];
}

function getRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function getPropertyNameText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return undefined;
}

function extractDocInterfaces(markdown: string): Map<string, ParsedDocInterface> {
  const result = new Map<string, ParsedDocInterface>();
  const fenceRegex = /```typescript\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(markdown)) !== null) {
    const code = match[1];
    if (code === undefined) continue;

    const sourceFile = ts.createSourceFile(
      "contracts.d.ts",
      code,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    );

    for (const stmt of sourceFile.statements) {
      if (!ts.isInterfaceDeclaration(stmt)) continue;

      const keys: string[] = [];
      const nestedObjectKeys: Record<string, string[]> = {};

      for (const member of stmt.members) {
        if (!ts.isPropertySignature(member)) continue;
        const propName = getPropertyNameText(member.name);
        if (propName === undefined) continue;
        keys.push(propName);

        if (member.type && ts.isTypeLiteralNode(member.type)) {
          const nestedKeys: string[] = [];
          for (const nestedMember of member.type.members) {
            if (!ts.isPropertySignature(nestedMember)) continue;
            const nestedName = getPropertyNameText(nestedMember.name);
            if (nestedName !== undefined) {
              nestedKeys.push(nestedName);
            }
          }
          nestedObjectKeys[propName] = nestedKeys;
        }
      }

      result.set(stmt.name.text, {
        name: stmt.name.text,
        keys,
        nestedObjectKeys,
      });
    }
  }

  return result;
}

function extractZodObjectKeys(schema: unknown, visited: Set<unknown> = new Set()): string[] {
  const obj = getRecord(schema);
  if (!obj || visited.has(schema)) return [];
  visited.add(schema);

  const def = getRecord(obj.def) ?? getRecord(obj._zod && getRecord(obj._zod)?.def);
  const directShape = getRecord(obj.shape) ?? (def ? getRecord(def.shape) : undefined);

  if (directShape) {
    return Object.keys(directShape).sort();
  }

  if (!def) return [];

  const keys = new Set<string>();

  if (def.innerType !== undefined) {
    for (const key of extractZodObjectKeys(def.innerType, visited)) keys.add(key);
  }
  if (def.in !== undefined) {
    for (const key of extractZodObjectKeys(def.in, visited)) keys.add(key);
  }
  if (Array.isArray(def.options)) {
    for (const option of def.options) {
      for (const key of extractZodObjectKeys(option, visited)) keys.add(key);
    }
  }
  if (def.left !== undefined) {
    for (const key of extractZodObjectKeys(def.left, visited)) keys.add(key);
  }
  if (def.right !== undefined) {
    for (const key of extractZodObjectKeys(def.right, visited)) keys.add(key);
  }
  if (typeof def.getter === "function") {
    for (const key of extractZodObjectKeys((def.getter as () => unknown)(), visited)) keys.add(key);
  }

  return [...keys].sort();
}

function unwrapZodArrayElement(schema: unknown, visited: Set<unknown> = new Set()): unknown {
  const obj = getRecord(schema);
  if (!obj || visited.has(schema)) return undefined;
  visited.add(schema);

  const def = getRecord(obj.def) ?? getRecord(obj._zod && getRecord(obj._zod)?.def);
  if (!def) return undefined;

  if (def.element !== undefined) {
    return def.element;
  }
  if (def.innerType !== undefined) {
    return unwrapZodArrayElement(def.innerType, visited);
  }
  if (def.in !== undefined) {
    return unwrapZodArrayElement(def.in, visited);
  }

  return undefined;
}

function compareExactKeys(
  docKeys: readonly string[] | undefined,
  schemaKeys: readonly string[]
): ExactComparisonResult {
  if (!docKeys) {
    return {
      ok: false,
      interfaceMissing: true,
      missingInDoc: [...schemaKeys].sort(),
      extraInDoc: [],
    };
  }

  const docSet = new Set(docKeys);
  const schemaSet = new Set(schemaKeys);

  const missingInDoc = [...schemaSet].filter((k) => !docSet.has(k)).sort();
  const extraInDoc = [...docSet].filter((k) => !schemaSet.has(k)).sort();

  return {
    ok: missingInDoc.length === 0 && extraInDoc.length === 0,
    interfaceMissing: false,
    missingInDoc,
    extraInDoc,
  };
}

function compareSubsetKeys(
  docKeys: readonly string[] | undefined,
  allowlistedSchemaKeys: readonly string[]
): SubsetComparisonResult {
  if (!docKeys) {
    return {
      ok: false,
      interfaceMissing: true,
      missingInDoc: [...allowlistedSchemaKeys].sort(),
    };
  }

  const docSet = new Set(docKeys);
  const missingInDoc = [...new Set(allowlistedSchemaKeys)].filter((k) => !docSet.has(k)).sort();

  return {
    ok: missingInDoc.length === 0,
    interfaceMissing: false,
    missingInDoc,
  };
}

function classifyInterfaces(
  docInterfaceNames: Iterable<string>,
  manifestNames: readonly string[]
): { unclassified: string[]; staleEntries: string[] } {
  const docSet = new Set(docInterfaceNames);
  const manifestSet = new Set(manifestNames);

  const unclassified = [...docSet].filter((name) => !manifestSet.has(name)).sort();
  const staleEntries = [...manifestSet].filter((name) => !docSet.has(name)).sort();

  return { unclassified, staleEntries };
}

const EXACT_TOP_LEVEL_CONTRACTS: Readonly<Record<string, unknown>> = {
  ChatStreamRequest: chatStreamRequestSchema,
  UpdateDefaultModelRequest: patchDefaultModelSchema,
  CreateGemRequest: createGemSchema,
  UpdateGemRequest: updateGemSchema,
  DeleteGemRequest: deleteGemSchema,
  CreateConversationRequest: createConversationSchema,
  UpdateConversationRequest: updateConversationSchema,
  BranchConversationRequest: branchConversationSchema,
  CreateProjectRequest: createProjectSchema,
  UpdateProjectRequest: updateProjectSchema,
  UploadDocumentRequest: uploadDocumentSchema,
  KnowledgeSearchRequest: knowledgeSearchSchema,
  WebSearchSource: unwrapZodArrayElement(assistantMetaSchema.shape.sources),
  RagSource: unwrapZodArrayElement(assistantMetaSchema.shape.ragSources),
  ChapterQuickCheckRequest: ChapterQuickCheckRequestSchema,
  CodexExtractRequest: CodexExtractRequestSchema,
  WorkshopContextSelection: WorkshopContextSelectionSchema,
  WorkshopChatRequest: WorkshopChatRequestSchema,
  DeleteUserAccountRequest: deleteUserAccountSchema,
};

const SUBSET_TOP_LEVEL_CONTRACTS: Readonly<Record<string, unknown>> = {
  MessageMeta: assistantMetaSchema,
};

const NON_ZOD_CONTRACT_INTERFACES: readonly string[] = [
  "AiTelemetryTodaySummary",
  "AllowedModelsResponse",
  "Conversation",
  "DoneEventPayload",
  "ErrorEventPayload",
  "ErrorResponse",
  "FileItem",
  "Gem",
  "GemForClient",
  "KnowledgeDocument",
  "KnowledgeSearchResult",
  "Message",
  "Profile",
  "Project",
  "RankConfig",
  "RankFeatures",
  "SuccessResponse",
  "ThinkingEventPayload",
  "TokenEventPayload",
  "UpdateDefaultModelResponse",
  "UserAccountExportResponse",
];

describe("docs/contracts.md <-> live Zod v4 schema parity", () => {
  const markdown = fs.readFileSync(CONTRACTS_DOC_PATH, "utf8");
  const docInterfaces = extractDocInterfaces(markdown);

  it("TC-P22-01a: classifies all 41 interfaces in a closed-world manifest (0 unclassified, 0 stale)", () => {
    const manifest = [
      ...Object.keys(EXACT_TOP_LEVEL_CONTRACTS),
      ...Object.keys(SUBSET_TOP_LEVEL_CONTRACTS),
      ...NON_ZOD_CONTRACT_INTERFACES,
    ];

    expect(manifest).toHaveLength(41);
    expect(new Set(manifest).size).toBe(manifest.length);
    expect(classifyInterfaces(docInterfaces.keys(), manifest)).toEqual({
      unclassified: [],
      staleEntries: [],
    });
  });

  it("TC-P22-01b: enforces exact key parity on all 19 top-level and 2 nested contracts (21 total)", () => {
    for (const [interfaceName, schema] of Object.entries(EXACT_TOP_LEVEL_CONTRACTS)) {
      const parsed = docInterfaces.get(interfaceName);
      const schemaKeys = extractZodObjectKeys(schema);
      expect(schemaKeys.length, `${interfaceName} schema keys must be non-empty`).toBeGreaterThan(
        0
      );
      expect(compareExactKeys(parsed?.keys, schemaKeys), `Mismatch in ${interfaceName}`).toEqual({
        ok: true,
        interfaceMissing: false,
        missingInDoc: [],
        extraInDoc: [],
      });
    }

    const nestedBindings: ReadonlyArray<{
      parent: string;
      field: string;
      schema: unknown;
    }> = [
      {
        parent: "ChatStreamRequest",
        field: "strataSampling",
        schema: strataSamplingSchema,
      },
      {
        parent: "MessageMeta",
        field: "compare",
        schema: compareMetaSchema,
      },
    ];

    for (const binding of nestedBindings) {
      const nestedKeys = docInterfaces.get(binding.parent)?.nestedObjectKeys[binding.field];
      const schemaKeys = extractZodObjectKeys(binding.schema);
      expect(
        compareExactKeys(nestedKeys, schemaKeys),
        `Mismatch in ${binding.parent}.${binding.field}`
      ).toEqual({
        ok: true,
        interfaceMissing: false,
        missingInDoc: [],
        extraInDoc: [],
      });
    }
  });

  it("TC-P22-01c: enforces MessageMeta subset parity against assistantMetaSchema allowlist", () => {
    const messageMeta = docInterfaces.get("MessageMeta");
    const allowlistKeys = extractZodObjectKeys(assistantMetaSchema);
    expect(allowlistKeys.length).toBeGreaterThan(0);
    expect(compareSubsetKeys(messageMeta?.keys, allowlistKeys)).toEqual({
      ok: true,
      interfaceMissing: false,
      missingInDoc: [],
    });
  });

  it("TC-P22-01d: extracts live postMessageSchema discriminatedUnion + refine key union cleanly", () => {
    expect(extractZodObjectKeys(postMessageSchema)).toEqual([
      "clientMessageId",
      "content",
      "conversationId",
      "fileIds",
      "meta",
      "role",
    ]);
  });

  it("TC-P22-NP: detects missing keys, extra keys, missing interfaces, wrapper schemas, and manifest drift", () => {
    expect(compareExactKeys(["a", "b"], ["a", "b", "c"])).toEqual({
      ok: false,
      interfaceMissing: false,
      missingInDoc: ["c"],
      extraInDoc: [],
    });

    expect(compareExactKeys(["a", "b", "extra"], ["a", "b"])).toEqual({
      ok: false,
      interfaceMissing: false,
      missingInDoc: [],
      extraInDoc: ["extra"],
    });

    expect(compareExactKeys(undefined, ["a"])).toEqual({
      ok: false,
      interfaceMissing: true,
      missingInDoc: ["a"],
      extraInDoc: [],
    });

    expect(compareSubsetKeys(["a"], ["a", "missing"])).toEqual({
      ok: false,
      interfaceMissing: false,
      missingInDoc: ["missing"],
    });

    expect(compareSubsetKeys(undefined, ["a"])).toEqual({
      ok: false,
      interfaceMissing: true,
      missingInDoc: ["a"],
    });

    expect(classifyInterfaces(["Known", "Unlisted"], ["Known", "Stale"])).toEqual({
      unclassified: ["Unlisted"],
      staleEntries: ["Stale"],
    });

    const baseSchema = z.object({ alpha: z.string() });
    const extendedSchema = baseSchema.extend({ beta: z.number() });
    const refinedSchema = extendedSchema.refine((v) => v.beta >= 0);
    const superRefinedSchema = refinedSchema.superRefine(() => {});
    const optionalTransformedSchema = superRefinedSchema.optional().transform((v) => v);
    const unionSchema = z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("a"), first: z.string() }),
      z.object({ kind: z.literal("b"), second: z.number() }).refine((v) => v.second > 0),
    ]);
    const intersectedSchema = z.intersection(
      z.object({ leftKey: z.string() }),
      z.object({ rightKey: z.number() })
    );

    expect(extractZodObjectKeys(optionalTransformedSchema)).toEqual(["alpha", "beta"]);
    expect(extractZodObjectKeys(unionSchema)).toEqual(["first", "kind", "second"]);
    expect(extractZodObjectKeys(intersectedSchema)).toEqual(["leftKey", "rightKey"]);
  });
});
