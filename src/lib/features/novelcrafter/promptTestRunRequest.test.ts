// /lib/features/novelcrafter/promptTestRunRequest.test.ts
import { describe, expect, it } from "vitest";
import { getDefaultContextNodes } from "./promptActions";
import { buildPromptTestRunRequest } from "./promptTestRunRequest";
import { createDefaultStoryState } from "./types";

describe("promptTestRunRequest (TC-12b)", () => {
  it("uses safe sample fallback when active chapter lacks prose and applies draft directive without mutating draft", () => {
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content = "";

    const emptyRes = buildPromptTestRunRequest({
      actionKey: "rewrite:rephrase",
      draftDirective: "Viết mượt hơn theo phong cách cổ điển.",
      draftNodes: getDefaultContextNodes("rewrite:rephrase"),
      conversationId: "11111111-1111-4111-8111-111111111111",
      selectedModel: state.selectedModel,
      routing: state.routing,
      storyBible: state.storyBible,
      activeChapter: state.chapters[0],
      chapters: state.chapters,
    });

    expect(emptyRes.usedSampleFallback).toBe(true);
    expect(emptyRes.body.selectedText.length).toBeGreaterThan(0);
    expect(emptyRes.body.promptDirectiveOverride).toBe("Viết mượt hơn theo phong cách cổ điển.");

    state.chapters[0].content = "Bản thảo thật đã được viết sẵn.";
    const realRes = buildPromptTestRunRequest({
      actionKey: "rewrite:rephrase",
      draftDirective: "Giữ nhịp chậm.",
      draftNodes: getDefaultContextNodes("rewrite:rephrase"),
      conversationId: "11111111-1111-4111-8111-111111111111",
      selectedModel: state.selectedModel,
      routing: state.routing,
      storyBible: state.storyBible,
      activeChapter: state.chapters[0],
      chapters: state.chapters,
    });

    expect(realRes.usedSampleFallback).toBe(false);
    expect(realRes.body.selectedText).toContain("Bản thảo thật");
    expect(realRes.body.chapterProse).toBe("Bản thảo thật đã được viết sẵn.");
  });

  it("handles feedback:cross_chapter with sample fallback when <2 summaries and real summaries when >=2", () => {
    const state = createDefaultStoryState("Chương 1");
    const fallbackRes = buildPromptTestRunRequest({
      actionKey: "feedback:cross_chapter",
      draftDirective: "Phân tích mạch truyện.",
      draftNodes: getDefaultContextNodes("feedback:cross_chapter"),
      conversationId: "11111111-1111-4111-8111-111111111111",
      selectedModel: state.selectedModel,
      routing: state.routing,
      storyBible: state.storyBible,
      activeChapter: state.chapters[0],
      chapters: state.chapters,
    });
    expect(fallbackRes.usedSampleFallback).toBe(true);
    expect(fallbackRes.body.crossChapterSummaries).toHaveLength(2);

    const chaptersWithSummaries = [
      { ...state.chapters[0], id: "ch-1", title: "Ch 1", summary: "Tóm tắt 1" },
      { ...state.chapters[0], id: "ch-2", title: "Ch 2", summary: "Tóm tắt 2" },
    ];
    const realRes = buildPromptTestRunRequest({
      actionKey: "feedback:cross_chapter",
      draftDirective: "Phân tích mạch truyện.",
      draftNodes: getDefaultContextNodes("feedback:cross_chapter"),
      conversationId: "11111111-1111-4111-8111-111111111111",
      selectedModel: state.selectedModel,
      routing: state.routing,
      storyBible: state.storyBible,
      activeChapter: chaptersWithSummaries[0],
      chapters: chaptersWithSummaries,
    });
    expect(realRes.usedSampleFallback).toBe(false);
    expect(realRes.body.crossChapterSummaries).toHaveLength(2);
    expect(realRes.body.crossChapterSummaries?.[0]?.summary).toBe("Tóm tắt 1");
  });
});
