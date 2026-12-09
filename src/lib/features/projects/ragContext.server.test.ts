import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockSupabaseFrom,
  mockSearchKnowledge,
  mockIsDecisionsApiEnabled,
  mockRerankKnowledgeChunks,
} = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockSearchKnowledge: vi.fn(),
  mockIsDecisionsApiEnabled: vi.fn(),
  mockRerankKnowledgeChunks: vi.fn(),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: mockSupabaseFrom,
  })),
}));

vi.mock("@/lib/core/decisionsClient", () => ({
  isDecisionsApiEnabled: () => mockIsDecisionsApiEnabled(),
}));

vi.mock("@/lib/features/projects/knowledge.server", () => ({
  searchKnowledge: mockSearchKnowledge,
}));

vi.mock("@/lib/features/projects/ragReranker.server", () => ({
  rerankKnowledgeChunks: (...args: unknown[]) => mockRerankKnowledgeChunks(...args),
}));

import {
  getConversationProjectId,
  buildRAGContext,
  injectRAGIntoSystemPrompt,
} from "./ragContext.server";

describe("ragContext.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsDecisionsApiEnabled.mockReturnValue(true);
    mockRerankKnowledgeChunks.mockImplementation(
      async (_q: string, candidates: unknown[], opts?: { maxChunks?: number }) =>
        candidates.slice(0, opts?.maxChunks ?? 5)
    );
  });

  describe("getConversationProjectId", () => {
    it("should return project_id when conversation belongs to user", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: { project_id: "prj-owned" },
        error: null,
      });
      const eqUserMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const eqConvoMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqConvoMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      const result = await getConversationProjectId("conv-1", "user-1");

      expect(mockSupabaseFrom).toHaveBeenCalledWith("conversations");
      expect(selectMock).toHaveBeenCalledWith("project_id");
      expect(eqConvoMock).toHaveBeenCalledWith("id", "conv-1");
      expect(eqUserMock).toHaveBeenCalledWith("user_id", "user-1");
      expect(result).toBe("prj-owned");
    });

    it("should return null when conversation does not belong to user (cross-user isolation)", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: null,
        error: null,
      });
      const eqUserMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const eqConvoMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqConvoMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      const result = await getConversationProjectId("conv-1", "attacker-user");

      expect(eqUserMock).toHaveBeenCalledWith("user_id", "attacker-user");
      expect(result).toBeNull();
    });

    it("should query without user_id filter if userId is omitted", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: { project_id: "prj-legacy" },
        error: null,
      });
      const eqConvoMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqConvoMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      const result = await getConversationProjectId("conv-1");

      expect(eqConvoMock).toHaveBeenCalledWith("id", "conv-1");
      expect(result).toBe("prj-legacy");
    });

    it("should return null on database error", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: null,
        error: new Error("DB failure"),
      });
      const eqUserMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const eqConvoMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqConvoMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      const result = await getConversationProjectId("conv-1", "user-1");
      expect(result).toBeNull();
    });
  });

  describe("buildRAGContext", () => {
    it("should return emptyContext and NOT call searchKnowledge when conversation does not belong to user", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: null,
        error: null,
      });
      const eqUserMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const eqConvoMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqConvoMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      const context = await buildRAGContext("victim-user", "conv-unowned", "Hello RAG");

      expect(context).toEqual({
        contextChunks: "",
        sources: [],
        ragEnabled: false,
        projectId: null,
      });
      expect(mockSearchKnowledge).not.toHaveBeenCalled();
    });

    it("should search knowledge base and format chunks when conversation has project owned by user", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: { project_id: "prj-123" },
        error: null,
      });
      const eqUserMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const eqConvoMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqConvoMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      mockSearchKnowledge.mockResolvedValueOnce([
        {
          id: "chunk-1",
          document_id: "doc-1",
          filename: "architecture.md",
          content: "Next.js App Router with TypeScript",
          similarity: 0.92,
        },
      ]);

      const context = await buildRAGContext("user-1", "conv-1", "How is the app built?");

      expect(mockSearchKnowledge).toHaveBeenCalledWith(
        "prj-123",
        "user-1",
        "How is the app built?",
        {
          threshold: 0.5,
          limit: 15,
        }
      );
      expect(mockRerankKnowledgeChunks).toHaveBeenCalledTimes(1);
      expect(context.ragEnabled).toBe(true);
      expect(context.projectId).toBe("prj-123");
      expect(context.contextChunks).toContain("[KNOWLEDGE BASE CONTEXT]");
      expect(context.contextChunks).toContain("[Source 1: architecture.md]");
      expect(context.contextChunks).toContain("Next.js App Router with TypeScript");
      expect(context.sources).toEqual([
        {
          filename: "architecture.md",
          documentId: "doc-1",
          chunkId: "chunk-1",
          similarity: 0.92,
        },
      ]);
    });

    it("should return ragEnabled: true with empty chunks when search returns no results", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: { project_id: "prj-123" },
        error: null,
      });
      const eqUserMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const eqConvoMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqConvoMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      mockSearchKnowledge.mockResolvedValueOnce([]);

      const context = await buildRAGContext("user-1", "conv-1", "Something unknown");

      expect(context).toEqual({
        contextChunks: "",
        sources: [],
        ragEnabled: true,
        projectId: "prj-123",
      });
    });

    it("should catch errors and return emptyContext gracefully", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({
        data: { project_id: "prj-123" },
        error: null,
      });
      const eqUserMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const eqConvoMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqConvoMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      mockSearchKnowledge.mockRejectedValueOnce(new Error("RPC failed"));

      const context = await buildRAGContext("user-1", "conv-1", "Query");

      expect(context).toEqual({
        contextChunks: "",
        sources: [],
        ragEnabled: false,
        projectId: null,
      });
    });

    it("TC-W2A-16: skips getConversationProjectId DB lookup when options.projectId is explicitly provided (null or string)", async () => {
      const nullCtx = await buildRAGContext("user-1", "conv-1", "Query", { projectId: null });
      expect(nullCtx.ragEnabled).toBe(false);
      expect(mockSupabaseFrom).not.toHaveBeenCalled();
      expect(mockSearchKnowledge).not.toHaveBeenCalled();

      mockSearchKnowledge.mockResolvedValueOnce([]);
      const preloadedCtx = await buildRAGContext("user-1", "conv-1", "Query", {
        projectId: "prj-preloaded",
      });
      expect(preloadedCtx.projectId).toBe("prj-preloaded");
      expect(mockSupabaseFrom).not.toHaveBeenCalled();
      expect(mockSearchKnowledge).toHaveBeenCalledWith("prj-preloaded", "user-1", "Query", {
        threshold: 0.5,
        limit: 15,
      });
    });

    it("TC-RAG-02 & TC-RAG-03: widens candidate limit to 15 when rerank active and keeps limit 5 when rerank=false or disabled", async () => {
      mockSearchKnowledge.mockResolvedValueOnce([
        {
          id: "c-1",
          document_id: "d-1",
          filename: "spec.md",
          content: "Exact answer",
          similarity: 0.85,
        },
      ]);
      mockRerankKnowledgeChunks.mockResolvedValueOnce([
        {
          id: "c-1",
          document_id: "d-1",
          filename: "spec.md",
          content: "Exact answer",
          similarity: 0.85,
          relevanceScore: 2.9,
        },
      ]);

      const rerankedCtx = await buildRAGContext("user-1", "conv-1", "Spec question", {
        projectId: "prj-1",
        maxChunks: 5,
      });
      expect(mockSearchKnowledge).toHaveBeenCalledWith("prj-1", "user-1", "Spec question", {
        threshold: 0.5,
        limit: 15,
      });
      expect(rerankedCtx.sources[0]).toMatchObject({ relevanceScore: 2.9 });

      mockSearchKnowledge.mockClear();
      mockRerankKnowledgeChunks.mockClear();
      mockSearchKnowledge.mockResolvedValueOnce([
        {
          id: "c-2",
          document_id: "d-2",
          filename: "notes.md",
          content: "Notes",
          similarity: 0.8,
        },
      ]);

      await buildRAGContext("user-1", "conv-1", "No rerank", {
        projectId: "prj-1",
        maxChunks: 5,
        rerank: false,
      });
      expect(mockSearchKnowledge).toHaveBeenCalledWith("prj-1", "user-1", "No rerank", {
        threshold: 0.5,
        limit: 5,
      });
      expect(mockRerankKnowledgeChunks).not.toHaveBeenCalled();

      mockSearchKnowledge.mockClear();
      mockIsDecisionsApiEnabled.mockReturnValueOnce(false);
      mockSearchKnowledge.mockResolvedValueOnce([]);
      await buildRAGContext("user-1", "conv-1", "Disabled env", {
        projectId: "prj-1",
        maxChunks: 5,
      });
      expect(mockSearchKnowledge).toHaveBeenCalledWith("prj-1", "user-1", "Disabled env", {
        threshold: 0.5,
        limit: 5,
      });
      expect(mockRerankKnowledgeChunks).not.toHaveBeenCalled();
    });
  });

  describe("injectRAGIntoSystemPrompt", () => {
    it("should append contextChunks when ragEnabled is true", () => {
      const prompt = "You are a helpful assistant.";
      const ragContext = {
        contextChunks: "[KNOWLEDGE BASE CONTEXT]\nsome data\n[END KNOWLEDGE BASE CONTEXT]\n",
        sources: [],
        ragEnabled: true,
        projectId: "prj-1",
      };

      const result = injectRAGIntoSystemPrompt(prompt, ragContext);
      expect(result).toBe(`${prompt}\n\n${ragContext.contextChunks}`);
    });

    it("should return sysPrompt unchanged if ragEnabled is false", () => {
      const prompt = "You are a helpful assistant.";
      const ragContext = {
        contextChunks: "[KNOWLEDGE BASE CONTEXT]",
        sources: [],
        ragEnabled: false,
        projectId: null,
      };

      expect(injectRAGIntoSystemPrompt(prompt, ragContext)).toBe(prompt);
    });

    it("should return sysPrompt unchanged if contextChunks is empty", () => {
      const prompt = "You are a helpful assistant.";
      const ragContext = {
        contextChunks: "",
        sources: [],
        ragEnabled: true,
        projectId: "prj-1",
      };

      expect(injectRAGIntoSystemPrompt(prompt, ragContext)).toBe(prompt);
    });
  });
});
