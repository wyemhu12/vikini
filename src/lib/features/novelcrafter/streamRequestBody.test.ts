// /lib/features/novelcrafter/streamRequestBody.test.ts
import { describe, expect, it } from "vitest";
import { buildNovelcrafterUserPrompt } from "./promptBuilder";
import { createDefaultPromptStudioSettings, setActionOverride } from "./promptStudioSettings";
import { buildNovelcrafterStreamRequestBody } from "./streamRequestBody";
import { NovelcrafterStreamRequestSchema } from "./streamSchemas";
import { createDefaultStoryState } from "./types";

describe("streamRequestBody (RB-01..RB-05)", () => {
  const baseStory = createDefaultStoryState();
  baseStory.storyBible.synopsis = "Main synopsis";
  baseStory.storyBible.outline = "Main outline";
  const activeChapter = baseStory.chapters[0];

  const baseOptions = {
    selectedModel: baseStory.selectedModel,
    routing: baseStory.routing,
    storyBible: baseStory.storyBible,
    chapterTitle: activeChapter.title,
    chapterScenes: activeChapter.scenes,
    chapterProse: activeChapter.content,
    previousChapterProseTail: "",
    previousChapterSummaries: "",
  };

  it("RB-01: omits promptDirectiveOverride and contextNodes when action uses default settings", () => {
    const body = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: baseOptions,
      params: { feature: "write", writeMode: "auto" },
      promptSettings: createDefaultPromptStudioSettings(),
    });

    expect(body.promptDirectiveOverride).toBeUndefined();
    expect(body.contextNodes).toBeUndefined();
  });

  it("RB-02 & RB-03: attaches promptDirectiveOverride and contextNodes from Prompt Studio settings and preserves synopsis/outline in pruned storyBible", () => {
    let settings = createDefaultPromptStudioSettings();
    settings = setActionOverride(settings, "write:auto", {
      directive: "Custom Auto Directive",
      contextNodes: ["synopsis", "outline", "preceding_prose"],
    });

    const body = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: baseOptions,
      params: { feature: "write", writeMode: "auto" },
      promptSettings: settings,
    });

    expect(body.promptDirectiveOverride).toBe("Custom Auto Directive");
    expect(body.contextNodes).toEqual(["synopsis", "outline", "preceding_prose"]);
    expect(body.storyBible.synopsis).toBe("Main synopsis");
    expect(body.storyBible.outline).toBe("Main outline");
  });

  it("RB-04: passes custom writeLengthWords (e.g., 1850) into stream request body", () => {
    const body = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: baseOptions,
      params: { feature: "write", writeMode: "auto", writeLengthWords: 1850 },
      promptSettings: createDefaultPromptStudioSettings(),
    });

    expect(body.writeLengthWords).toBe(1850);
  });

  it("TC-03: sends per-feature overridden model when featureModels specifies one, while inherit keeps selectedModel", () => {
    const routingWithModels = {
      ...baseOptions.routing,
      featureModels: {
        bible: "inherit",
        write: "inherit",
        rewrite: "inherit",
        feedback: "gemini-4-hydrogen",
        expand: "inherit",
        brainstorm: "inherit",
      },
    };

    const feedbackBody = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: { ...baseOptions, routing: routingWithModels },
      params: { feature: "feedback", feedbackMode: "developmental" },
      promptSettings: createDefaultPromptStudioSettings(),
    });
    expect(feedbackBody.model).toBe("gemini-4-hydrogen");

    const writeBody = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: { ...baseOptions, routing: routingWithModels },
      params: { feature: "write", writeMode: "auto" },
      promptSettings: createDefaultPromptStudioSettings(),
    });
    expect(writeBody.model).toBe(baseStory.selectedModel);
  });

  it("TC-P3-02: strips :::nc-beat blocks from chapterProse and previousChapterProseTail before building AI body", () => {
    const body = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: {
        ...baseOptions,
        chapterProse: "Đoạn văn thật.\n\n:::nc-beat\nNháp beat nội bộ\n:::",
        previousChapterProseTail: "Cuối chương trước.\n\n:::nc-beat\nBeat cũ\n:::",
      },
      params: { feature: "write", writeMode: "auto" },
      promptSettings: createDefaultPromptStudioSettings(),
    });

    expect(body.chapterProse).toBe("Đoạn văn thật.");
    expect(body.previousChapterProseTail).toBe("Cuối chương trước.");
  });

  it("cross_chapter overrides activeChapterId to the last summarized chapter, blanks single-chapter fields, and preserves Codex progressions", () => {
    const summaries = [
      { chapterId: "ch-1", chapterIndex: 1, title: "Ch 1", summary: "Summary 1" },
      { chapterId: "ch-3", chapterIndex: 3, title: "Ch 3", summary: "Summary 3" },
    ];
    const body = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: {
        ...baseOptions,
        activeChapterId: "ch-1",
        chapterTitle: "Old title",
        chapterScenes: "Old scenes",
        chapterProse: "Old prose",
        previousChapterProseTail: "Old tail",
        previousChapterSummaries: "Old rolling",
      },
      params: {
        feature: "feedback",
        feedbackMode: "cross_chapter",
        selectedText: "Should clear",
        crossChapterSummaries: summaries,
      },
      promptSettings: createDefaultPromptStudioSettings(),
    });

    expect(body.activeChapterId).toBe("ch-3");
    expect(body.chapterTitle).toBe("");
    expect(body.chapterScenes).toBe("");
    expect(body.chapterProse).toBe("");
    expect(body.selectedText).toBe("");
    expect(body.previousChapterProseTail).toBe("");
    expect(body.previousChapterSummaries).toBe("");
    expect(body.crossChapterSummaries).toEqual(summaries);
  });

  it("includes writtenChapters with freshly flushed active chapter prose for bible:synopsis and bible:outline only", () => {
    const chapters = [
      { id: "ch-1", title: "Chapter 1", summary: "", content: "Stale ch 1 prose" },
      { id: "ch-2", title: "Chapter 2", summary: "Ch 2 summary", content: "Ch 2 prose" },
      { id: "ch-3", title: "Chapter 3", summary: "", content: "" },
    ];

    const synopsisBody = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: {
        ...baseOptions,
        activeChapterId: "ch-1",
        chapterProse: "Fresh Tiptap prose for ch 1",
        chapters,
      },
      params: { feature: "bible", bibleTarget: "synopsis", actionMode: "rewrite" },
      promptSettings: createDefaultPromptStudioSettings(),
    });
    expect(synopsisBody.writtenChapters).toHaveLength(2);
    expect(synopsisBody.writtenChapters?.[0]?.text).toBe("Fresh Tiptap prose for ch 1");
    expect(synopsisBody.writtenChapters?.[1]?.text).toContain("Ch 2 prose");

    const outlineBody = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: {
        ...baseOptions,
        activeChapterId: "ch-1",
        chapterProse: "Fresh Tiptap prose for ch 1",
        chapters,
      },
      params: { feature: "bible", bibleTarget: "outline", actionMode: "generate" },
      promptSettings: createDefaultPromptStudioSettings(),
    });
    expect(outlineBody.writtenChapters).toHaveLength(2);

    const writeBody = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: { ...baseOptions, chapters },
      params: { feature: "write", writeMode: "auto" },
      promptSettings: createDefaultPromptStudioSettings(),
    });
    expect(writeBody.writtenChapters).toBeUndefined();

    const emptyChaptersBody = buildNovelcrafterStreamRequestBody({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      options: {
        ...baseOptions,
        activeChapterId: "ch-3",
        chapterProse: "",
        chapters: [{ id: "ch-3", title: "Empty", summary: "", content: "" }],
      },
      params: { feature: "bible", bibleTarget: "synopsis", actionMode: "rewrite" },
      promptSettings: createDefaultPromptStudioSettings(),
    });
    expect(emptyChaptersBody.writtenChapters).toBeUndefined();
  });

  it("preserves exact user idea in <story_idea> across full pipeline for wizardTask='interview' and 'blueprint'", () => {
    const idea = "Một thám tử mất trí nhớ tỉnh dậy ở Đà Lạt năm 1998.";
    const metadataNotes = "Target chapter count: 6\nDesired tone / ending: Kết có bước ngoặt";

    for (const wizardTask of ["interview", "blueprint"] as const) {
      const body = buildNovelcrafterStreamRequestBody({
        conversationId: "123e4567-e89b-12d3-a456-426614174000",
        options: {
          ...baseOptions,
          storyBible: {
            ...baseOptions.storyBible,
            braindump: idea,
            braindumpVisibleToAI: false,
            synopsis: "Existing synopsis",
            synopsisVisibleToAI: false,
            styleMode: "featured",
            stylePresetId: "noir_thriller",
            styleVisibleToAI: false,
          },
        },
        params: {
          feature: "bible",
          wizardTask,
          actionMode: "generate",
          customInstruction: metadataNotes,
        },
        promptSettings: createDefaultPromptStudioSettings(),
      });

      expect(body.storyBible.braindump).toBe(idea);

      const parsed = NovelcrafterStreamRequestSchema.safeParse(body);
      expect(parsed.success).toBe(true);
      if (!parsed.success) continue;

      const userPrompt = buildNovelcrafterUserPrompt(parsed.data);
      const storyIdeaMatch = /<story_idea>\s*([\s\S]*?)\s*<\/story_idea>/.exec(userPrompt);
      expect(storyIdeaMatch).not.toBeNull();
      expect(storyIdeaMatch?.[1].trim()).toBe(idea);
      expect(storyIdeaMatch?.[1]).not.toContain("Target chapter count");
    }
  });

  it("forwards aiOutputLanguage from promptSettings through schema validation into user prompt", () => {
    const baseSettings = createDefaultPromptStudioSettings();
    const cases = [
      { mode: "off" as const, expectContains: null, expectAbsent: "Language:" },
      { mode: "vi" as const, expectContains: "Vietnamese (Tiếng Việt)", expectAbsent: null },
      { mode: "en" as const, expectContains: "natural English", expectAbsent: null },
    ];

    for (const c of cases) {
      const body = buildNovelcrafterStreamRequestBody({
        conversationId: "123e4567-e89b-12d3-a456-426614174000",
        options: baseOptions,
        params: { feature: "write", writeMode: "auto" },
        promptSettings: { ...baseSettings, aiOutputLanguage: c.mode },
      });
      expect(body.aiOutputLanguage).toBe(c.mode);

      const parsed = NovelcrafterStreamRequestSchema.safeParse(body);
      expect(parsed.success).toBe(true);
      if (!parsed.success) continue;

      const userPrompt = buildNovelcrafterUserPrompt(parsed.data);
      if (c.expectContains) expect(userPrompt).toContain(c.expectContains);
      if (c.expectAbsent) expect(userPrompt).not.toContain(c.expectAbsent);
    }
  });
});
