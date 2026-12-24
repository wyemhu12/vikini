import { describe, expect, it } from "vitest";
import { createDefaultStoryState } from "./storySchemas";
import {
  buildWorkshopChatMessages,
  buildWorkshopChatPrompt,
  estimateWorkshopContextTokens,
  extractCodexDraftFromReply,
  WorkshopChatRequestSchema,
} from "./workshopChatPrompt";

describe("workshopChatPrompt (TC-05)", () => {
  const validConv = "123e4567-e89b-12d3-a456-426614174000";

  it("rejects > 5 selectedCodexIds via Zod validation", () => {
    const state = createDefaultStoryState("Chương 1");
    const invalid = WorkshopChatRequestSchema.safeParse({
      conversationId: validConv,
      model: "gemini-2.5-flash",
      routing: state.routing,
      messages: [{ role: "user", content: "Hi" }],
      storyBible: state.storyBible,
      activeChapterId: "ch-1",
      chapterIdsOrder: ["ch-1"],
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: ["1", "2", "3", "4", "5", "6"],
      },
    });
    expect(invalid.success).toBe(false);
  });

  it("keeps last 20 turns, XML-escapes inputs, respects progression <= K and hides privateNotes", () => {
    const state = createDefaultStoryState("Chương 2");
    state.storyBible.codexEntries = [
      {
        id: "cx-1",
        category: "character",
        name: "Minh",
        role: "Lead",
        summary: "Hero",
        description: "Steadfast",
        privateNotes: "SECRET_PRIVATE_TWIST",
        visibleToAI: true,
        progressions: [
          { id: "p1", chapterId: "ch-1", note: "Ch1 past", createdAt: 1 },
          { id: "p5", chapterId: "ch-5", note: "Ch5 future", createdAt: 2 },
        ],
      },
    ];

    const turns = Array.from({ length: 25 }, (_, i) => ({
      role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: i === 24 ? "Turn <24> & latest" : `Turn ${i}`,
    }));

    const prompt = buildWorkshopChatPrompt({
      conversationId: validConv,
      model: "gemini-2.5-flash",
      routing: state.routing,
      messages: turns,
      storyBible: state.storyBible,
      activeChapterId: "ch-2",
      chapterIdsOrder: ["ch-1", "ch-2", "ch-5"],
      chapterTitle: "Ch <2>",
      chapterProse: ":::nc-beat\nHIDDEN_INLINE_BEAT_NOTE\n:::\nVăn xuôi & <tag>",
      chapterScenes: "- Scene 1",
      previousChapterSummaries: "Summary 1",
      fullOutlineText: "Outline",
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: true,
        includeFullOutline: true,
        selectedCodexIds: ["cx-1"],
      },
    });

    expect(prompt).toContain("Turn 5");
    expect(prompt).not.toContain("Turn 0\n");
    expect(prompt).toContain("Turn &lt;24&gt; &amp; latest");
    expect(prompt).toContain("Văn xuôi &amp; &lt;tag&gt;");
    expect(prompt).not.toContain("HIDDEN_INLINE_BEAT_NOTE");
    expect(prompt).toContain("Ch1 past");
    expect(prompt).not.toContain("Ch5 future");
    expect(prompt).not.toContain("SECRET_PRIVATE_TWIST");
  });

  it("estimates tokens and extracts codex draft heuristics from assistant replies", () => {
    const tokens = estimateWorkshopContextTokens({
      chapterProse: "A".repeat(400),
      chapterScenes: "",
      previousChapterSummaries: "",
      fullOutlineText: "",
      codexEntries: [{ summary: "S", description: "D".repeat(40) }],
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: [],
      },
      messages: [{ content: "Test" }],
    });
    expect(tokens).toBeGreaterThan(100);

    const draft = extractCodexDraftFromReply("### Hội Bạch Hạc\nTổ chức ám sát vùng đông.");
    expect(draft.name).toBe("Hội Bạch Hạc");
    expect(draft.category).toBe("faction");
  });

  it("TC-A2-10: excludes genre header and relations pointing to unselected/invisible entries in workshop prompt", () => {
    const state = createDefaultStoryState("Chapter 1");
    state.storyBible.genre = "Hidden Steampunk";
    state.storyBible.genreVisibleToAI = false;
    state.storyBible.codexEntries = [
      {
        id: "cx-1",
        category: "character",
        name: "Linh",
        role: "Lead",
        summary: "S",
        description: "",
        visibleToAI: true,
        relations: [
          { id: "r1", targetId: "cx-selected", label: "trusts" },
          { id: "r2", targetId: "cx-hidden", label: "fears" },
        ],
      },
      {
        id: "cx-selected",
        category: "character",
        name: "Huy",
        role: "Friend",
        summary: "Selected friend",
        description: "",
        visibleToAI: true,
      },
      {
        id: "cx-hidden",
        category: "character",
        name: "Kẻ Ẩn Mặt",
        role: "Villain",
        summary: "Unselected spoiler",
        description: "",
        visibleToAI: false,
      },
    ];

    const prompt = buildWorkshopChatPrompt({
      conversationId: validConv,
      model: "gemini-2.5-flash",
      routing: state.routing,
      messages: [],
      storyBible: state.storyBible,
      activeChapterId: "ch-1",
      chapterIdsOrder: ["ch-1"],
      chapterTitle: "Ch 1",
      chapterProse: "Prose",
      chapterScenes: "",
      previousChapterSummaries: "",
      fullOutlineText: "",
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: ["cx-1", "cx-selected", "cx-hidden"],
      },
    });

    expect(prompt).not.toContain("Hidden Steampunk");
    expect(prompt).toContain("Huy (trusts)");
    expect(prompt).not.toContain("cx-hidden");
    expect(prompt).not.toContain("fears");
    expect(prompt).not.toContain("Kẻ Ẩn Mặt");
  });

  it("Workshop Chat 2.0: injects Style Studio, Story Format, POV/Tense, roleMode, and auto-matched visible Codex only", () => {
    const state = createDefaultStoryState("Chương 1");
    state.storyBible.storyFormat = "one_shot";
    state.storyBible.targetChapterWords = 3500;
    state.storyBible.styleMode = "match";
    state.storyBible.styleDna = "Nhịp câu ngắn, nhiều hình ảnh lạnh.";
    state.storyBible.antiAiSlop = true;
    state.storyBible.codexEntries = [
      {
        id: "cx-auto",
        category: "character",
        name: "Minh Quân",
        role: "Thám tử",
        summary: "Mất trí nhớ",
        description: "Trầm tĩnh",
        visibleToAI: true,
      },
      {
        id: "cx-secret",
        category: "character",
        name: "Bóng Đêm",
        role: "Trùm cuối",
        summary: "Ẩn",
        description: "Không gửi AI",
        visibleToAI: false,
      },
    ];

    const prompt = buildWorkshopChatPrompt({
      conversationId: validConv,
      model: "gemini-2.5-flash",
      routing: state.routing,
      messages: [{ role: "user", content: "Gợi ý bước ngoặt?" }],
      storyBible: state.storyBible,
      activeChapterId: "ch-1",
      chapterIdsOrder: ["ch-1"],
      chapterTitle: "Đêm Mưa",
      chapterProse: "Minh Quân và Bóng Đêm đối mặt trong sương.",
      chapterScenes: "",
      previousChapterSummaries: "",
      fullOutlineText: "",
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        includeStoryStyle: true,
        autoMatchCodex: true,
        roleMode: "plotter",
        selectedCodexIds: [],
      },
    });

    expect(prompt).toContain("format=one_shot | target_chapter_words=3500");
    expect(prompt).toContain("<pov_tense>");
    expect(prompt).toContain("Nhịp câu ngắn, nhiều hình ảnh lạnh.");
    expect(prompt).toContain("PROSE CRAFT (ANTI-AI-SLOP)");
    expect(prompt).toContain("Role: Story Plotter.");
    expect(prompt).toContain("Minh Quân");
    expect(prompt).not.toContain("Không gửi AI");
  });

  it("respects aiOutputLanguage in Workshop Chat (off omits language directive, vi/en force language)", () => {
    const state = createDefaultStoryState("Chương 1");
    const baseReq = {
      conversationId: validConv,
      model: "gemini-2.5-flash",
      routing: state.routing,
      messages: [{ role: "user" as const, content: "Hello" }],
      storyBible: state.storyBible,
      activeChapterId: "ch-1",
      chapterIdsOrder: ["ch-1"],
      chapterTitle: "Ch 1",
      chapterProse: "Prose",
      chapterScenes: "",
      previousChapterSummaries: "",
      fullOutlineText: "",
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: [],
      },
    };

    const legacy = buildWorkshopChatPrompt(baseReq);
    expect(legacy).toContain("in their language");

    const off = buildWorkshopChatPrompt({ ...baseReq, aiOutputLanguage: "off" });
    expect(off).not.toContain("in their language");
    expect(off).not.toContain("Vietnamese");
    expect(off).not.toContain("natural English");

    const vi = buildWorkshopChatPrompt({ ...baseReq, aiOutputLanguage: "vi" });
    expect(vi).toContain("natural Vietnamese (Tiếng Việt)");

    const en = buildWorkshopChatPrompt({ ...baseReq, aiOutputLanguage: "en" });
    expect(en).toContain("natural English");
  });

  it("TC-09: buildWorkshopChatMessages normalizes 25 turns, strips <think> & leading assistant, merges duplicates, and embeds context in final user turn", () => {
    const state = createDefaultStoryState("Chương 1");
    const longHistory = [
      { role: "assistant" as const, content: "Leading assistant ignored" },
      { role: "user" as const, content: "Turn 1" },
      { role: "user" as const, content: "Turn 2 merged" },
      ...Array.from({ length: 22 }, (_, i) => ({
        role: (i % 2 === 0 ? "assistant" : "user") as "assistant" | "user",
        content: i % 2 === 0 ? `<think>secret</think>Reply ${i}` : `Ask ${i}`,
      })),
    ];

    const payload = buildWorkshopChatMessages({
      conversationId: validConv,
      model: "gemini-2.5-flash",
      routing: state.routing,
      messages: longHistory,
      storyBible: state.storyBible,
      activeChapterId: "ch-1",
      chapterIdsOrder: ["ch-1"],
      chapterTitle: "Ch 1",
      chapterProse: "Mưa rơi lạnh.",
      chapterScenes: "- Cảnh 1",
      previousChapterSummaries: "",
      fullOutlineText: "",
      aiOutputLanguage: "off",
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: [],
      },
    });

    expect(payload.messages.length).toBeLessThanOrEqual(20);
    expect(payload.messages[0].role).toBe("user");
    expect(payload.messages[payload.messages.length - 1].role).toBe("user");
    for (let i = 1; i < payload.messages.length; i += 1) {
      expect(payload.messages[i].role).not.toBe(payload.messages[i - 1].role);
    }
    const allContent = payload.messages.map((m) => m.content).join("\n");
    expect(allContent).not.toContain("<think>");
    expect(payload.latestUserPrompt).toContain("<workshop_context>");
    expect(payload.latestUserPrompt).toContain("<author_message>");
    expect(payload.latestUserPrompt).not.toContain("Language:");
    expect(payload.latestUserPrompt).not.toContain("Vietnamese");
    expect(payload.latestUserPrompt).not.toContain("natural English");
    expect(payload.latestUserPrompt).not.toContain("in their language");
  });
});
