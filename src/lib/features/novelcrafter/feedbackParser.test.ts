// /lib/features/novelcrafter/feedbackParser.test.ts
import { describe, expect, it } from "vitest";
import {
  applyFeedbackSuggestionToText,
  buildFeedbackReplyInstruction,
  computeWordDiff,
  FEEDBACK_OK_CATEGORY,
  FEEDBACK_OK_DEFAULT_SENTINEL,
  findQuoteRangeInText,
  mergeStreamedFeedbackItems,
  parseFeedbackItems,
  parseFeedbackStreamProgress,
} from "./feedbackParser";
import {
  createDefaultStoryState,
  MAX_CUSTOM_INSTRUCTION_CHARS,
  MAX_FEEDBACK_ITEMS_PER_CHAPTER,
  NovelcrafterFeedbackItemSchema,
  NovelcrafterStreamRequestSchema,
  type NovelcrafterFeedbackItem,
} from "./types";

describe("feedbackParser (TC-04)", () => {
  it("TC-04 Case 4A: parses only closed <feedback_item> blocks when isStreaming is true", () => {
    const partialStream = [
      "<feedback_item>",
      "<category>consistency</category>",
      "<quote>Gwen Stacy swung through Manhattan.</quote>",
      "<comment>Contradicts the fantasy Story Bible setting.</comment>",
      "<suggestion>Snow White stepped over the mossy stones.</suggestion>",
      "</feedback_item>",
      "<feedback_item>",
      "<category>pacing</category>",
      "<quote>Incomplete block...",
    ].join("\n");

    const items = parseFeedbackItems(partialStream, { isStreaming: true, nowMs: 1000 });
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      id: "fb-1000-1",
      category: "CONSISTENCY",
      quote: "Gwen Stacy swung through Manhattan.",
      comment: "Contradicts the fantasy Story Bible setting.",
      suggestion: "Snow White stepped over the mossy stones.",
      status: "open",
      createdAt: 1001,
    });
  });

  it("TC-04 Case 4B: safely escapes regex metacharacters in findQuoteRangeInText and replaces first occurrence in applyFeedbackSuggestionToText", () => {
    const chapterText = "She whispered: Wait (here)? [No]* Never! Wait (here)? [No]* Again.";
    const quote = "Wait (here)? [No]*";

    const range = findQuoteRangeInText(chapterText, quote);
    expect(range).toEqual({ start: 15, end: 33 });

    const applied = applyFeedbackSuggestionToText(chapterText, quote, "Stay right here!");
    expect(applied.applied).toBe(true);
    expect(applied.updatedContent).toBe(
      "She whispered: Stay right here! Never! Wait (here)? [No]* Again."
    );

    // When quote was modified in editor and no longer matches
    const nonMatching = applyFeedbackSuggestionToText(
      "Completely different chapter text",
      quote,
      "Stay right here!"
    );
    expect(nonMatching).toEqual({
      updatedContent: "Completely different chapter text",
      applied: false,
    });
  });

  it("TC-04 Case 4C: computes word-level diff segments (equal, delete, insert)", () => {
    const diff = computeWordDiff("between her thighs, she", "between her legs, she");
    expect(diff).toEqual([
      { type: "equal", text: "between her " },
      { type: "delete", text: "thighs," },
      { type: "insert", text: "legs," },
      { type: "equal", text: " she" },
    ]);
  });

  it("TC-04 Case 4D: falls back to an EDITORIAL card when !isStreaming and plain text has no <feedback_item> tags", () => {
    const fallbackItems = parseFeedbackItems(
      "I cannot fulfill this request due to content guidelines.",
      { isStreaming: false, nowMs: 2000 }
    );
    expect(fallbackItems).toHaveLength(1);
    expect(fallbackItems[0]).toEqual({
      id: "fb-2000-1",
      category: "EDITORIAL",
      quote: "",
      comment: "I cannot fulfill this request due to content guidelines.",
      suggestion: "",
      status: "open",
      createdAt: 2000,
    });
  });

  it("TC-10 Case 10A & 10B: mergeStreamedFeedbackItems preserves resolved/replied cards in normal mode and keeps all base cards in reply mode", () => {
    const baseItems: NovelcrafterFeedbackItem[] = [
      {
        id: "fb-resolved",
        category: "PACING",
        quote: "Old quote 1",
        comment: "Resolved comment",
        suggestion: "",
        status: "resolved",
        createdAt: 100,
      },
      {
        id: "fb-replied",
        category: "CONSISTENCY",
        quote: "Old quote 2",
        comment: "Replied comment",
        suggestion: "",
        status: "open",
        userReply: "Đã sửa",
        createdAt: 200,
      },
      {
        id: "fb-untouched",
        category: "STYLE",
        quote: "Old quote 3",
        comment: "Untouched open comment",
        suggestion: "",
        status: "open",
        createdAt: 300,
      },
    ];

    const parsedItems: NovelcrafterFeedbackItem[] = [
      {
        id: "fb-new-1",
        category: "PROSE",
        quote: "New quote",
        comment: "Fresh critique",
        suggestion: "Better wording",
        status: "open",
        createdAt: 400,
      },
    ];

    // Case 10A: Normal mode replaces untouched open card but preserves resolved & replied cards
    const normalMerged = mergeStreamedFeedbackItems({
      baseItems,
      parsedItems,
      isReplyMode: false,
    });
    expect(normalMerged.map((i) => i.id)).toEqual(["fb-new-1", "fb-resolved", "fb-replied"]);

    // Case 10B: Reply mode keeps all baseItems and prepends parsedItems
    const replyMerged = mergeStreamedFeedbackItems({
      baseItems,
      parsedItems,
      isReplyMode: true,
    });
    expect(replyMerged.map((i) => i.id)).toEqual([
      "fb-new-1",
      "fb-resolved",
      "fb-replied",
      "fb-untouched",
    ]);
  });

  it("TC-307: computes accurate word-level diff on large chapters (>500 words) via common prefix/suffix stripping without falling back to full replacement", () => {
    const prefixWords = Array.from({ length: 300 }, (_, i) => `word${i}`).join(" ");
    const suffixWords = Array.from({ length: 300 }, (_, i) => `tail${i}`).join(" ");
    const oldText = `${prefixWords} oldPhraseHere ${suffixWords}`;
    const newText = `${prefixWords} newPhraseHere ${suffixWords}`;

    const segments = computeWordDiff(oldText, newText);
    expect(segments).toEqual([
      { type: "equal", text: `${prefixWords} ` },
      { type: "delete", text: "oldPhraseHere" },
      { type: "insert", text: "newPhraseHere" },
      { type: "equal", text: ` ${suffixWords}` },
    ]);
  });

  it("TC-B3-07: unescapes XML entities in <quote>, <comment>, and <suggestion> so findQuoteRangeInText matches raw chapter prose", () => {
    const rawStream = [
      "<feedback_item>",
      "<category>prose</category>",
      "<quote>Tom &amp; Jerry &lt;whispered&gt;</quote>",
      "<comment>Avoid &lt;brackets&gt; &amp; clichés</comment>",
      "<suggestion>Tom and Jerry whispered</suggestion>",
      "</feedback_item>",
    ].join("\n");

    const items = parseFeedbackItems(rawStream, { isStreaming: false, nowMs: 3000 });
    expect(items).toHaveLength(1);
    expect(items[0]?.quote).toBe("Tom & Jerry <whispered>");
    expect(items[0]?.comment).toBe("Avoid <brackets> & clichés");
    expect(
      findQuoteRangeInText("In the dark, Tom & Jerry <whispered> softly.", items[0]!.quote)
    ).not.toBeNull();
  });

  it("TC-B6-02, TC-B6-03, TC-B6-04: buildFeedbackReplyInstruction clamps comment and replyText and stays within MAX_CUSTOM_INSTRUCTION_CHARS", () => {
    // TC-B6-02: oversized clamping (20,000 + 5,000) -> exact clamped length 10_000 + 17 + 2_000 = 12_017
    const clamped = buildFeedbackReplyInstruction("c".repeat(20_000), "r".repeat(5_000));
    expect(clamped.reply).toHaveLength(2_000);
    expect(clamped.instruction).toHaveLength(10_000 + 17 + 2_000);
    expect(clamped.instruction.length).toBeLessThanOrEqual(MAX_CUSTOM_INSTRUCTION_CHARS);
    expect(clamped.instruction.startsWith("c".repeat(10_000) + "\nUser follow-up: ")).toBe(true);

    // TC-B6-03: normal lengths preserved verbatim
    const normal = buildFeedbackReplyInstruction(" Câu hỏi ", " Sửa giúp ");
    expect(normal).toEqual({
      reply: "Sửa giúp",
      instruction: "Câu hỏi\nUser follow-up: Sửa giúp",
    });

    // TC-B6-04: worst-case end-to-end passes NovelcrafterStreamRequestSchema
    const parsed = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      model: "gemini-2.5-flash",
      feature: "feedback",
      routing: createDefaultStoryState().routing,
      storyBible: createDefaultStoryState().storyBible,
      chapterProse: "Prose",
      customInstruction: clamped.instruction,
    });
    expect(parsed.success).toBe(true);
  });

  it("TC-P2-08 & NP-P2-08 (feedbackParser): handles fenced XML/CDATA/attributes, JSON, curly quotes, truncated inputs, and MAX cap", () => {
    const fencedXml = [
      "```xml",
      '<feedback_item id="1">',
      "<category>dialogue</category>",
      "<quote><![CDATA[“Wait right here,” she said.]]></quote>",
      "<comment><![CDATA[Needs sharper beat <pause>.]]></comment>",
      "<suggestion><![CDATA[“Stay here,” she whispered.]]></suggestion>",
      "</feedback_item>",
      "```",
    ].join("\n");

    const parsedXml = parseFeedbackItems(fencedXml, { isStreaming: false, nowMs: 5000 });
    expect(parsedXml).toHaveLength(1);
    expect(parsedXml[0]).toMatchObject({
      category: "DIALOGUE",
      quote: "“Wait right here,” she said.",
      comment: "Needs sharper beat <pause>.",
    });

    const straightProse = 'He paused. "Wait right here," she said. Then left.';
    expect(findQuoteRangeInText(straightProse, parsedXml[0].quote)).toEqual({ start: 11, end: 39 });

    expect(parseFeedbackItems("", { isStreaming: false })).toEqual([]);
    expect(
      parseFeedbackItems('```json\n[{"category":"PACING","comm', { isStreaming: false })
    ).toEqual([]);
    expect(parseFeedbackItems("```xml\n<feedback_item><quote>Half", { isStreaming: true })).toEqual(
      []
    );

    const excessive = Array.from(
      { length: MAX_FEEDBACK_ITEMS_PER_CHAPTER + 10 },
      (_, i) =>
        `<feedback_item><category>STYLE</category><quote>Q${i}</quote><comment>C${i}</comment><suggestion>S${i}</suggestion></feedback_item>`
    ).join("\n");
    expect(parseFeedbackItems(excessive, { isStreaming: false })).toHaveLength(
      MAX_FEEDBACK_ITEMS_PER_CHAPTER
    );
  });

  it("parses <feedback_ok> blocks, empty sentinel, streaming recovery, and empty JSON arrays into NO_ISSUES cards", () => {
    const okText = "<feedback_ok>Nhịp truyện tốt và thoại tự nhiên.</feedback_ok>";
    expect(parseFeedbackItems(okText, { isStreaming: true, nowMs: 7000 })).toEqual([
      {
        id: "fb-7000-ok",
        category: FEEDBACK_OK_CATEGORY,
        quote: "",
        comment: "Nhịp truyện tốt và thoại tự nhiên.",
        suggestion: "",
        status: "open",
        createdAt: 7000,
      },
    ]);

    const emptyOk = parseFeedbackItems("<feedback_ok></feedback_ok>", {
      isStreaming: false,
      nowMs: 7100,
    });
    expect(emptyOk).toHaveLength(1);
    expect(emptyOk[0].category).toBe(FEEDBACK_OK_CATEGORY);
    expect(emptyOk[0].comment).toBe(FEEDBACK_OK_DEFAULT_SENTINEL);
    expect(() => NovelcrafterFeedbackItemSchema.parse(emptyOk[0])).not.toThrow();

    // Unclosed <feedback_ok> yields nothing while streaming and recovers after stream ends
    expect(parseFeedbackItems("<feedback_ok>Đang stream...", { isStreaming: true })).toEqual([]);
    const recovered = parseFeedbackItems("<feedback_ok>Chương mạch lạc.", {
      isStreaming: false,
      nowMs: 7200,
    });
    expect(recovered).toHaveLength(1);
    expect(recovered[0].category).toBe(FEEDBACK_OK_CATEGORY);
    expect(recovered[0].comment).toBe("Chương mạch lạc.");

    // Valid empty JSON array/object yields NO_ISSUES when !isStreaming
    const emptyJsonArr = parseFeedbackItems("[]", { isStreaming: false, nowMs: 7300 });
    expect(emptyJsonArr).toHaveLength(1);
    expect(emptyJsonArr[0].category).toBe(FEEDBACK_OK_CATEGORY);
    expect(emptyJsonArr[0].comment).toBe(FEEDBACK_OK_DEFAULT_SENTINEL);

    const emptyJsonObj = parseFeedbackItems('{"items":[]}', { isStreaming: false, nowMs: 7400 });
    expect(emptyJsonObj).toHaveLength(1);
    expect(emptyJsonObj[0].category).toBe(FEEDBACK_OK_CATEGORY);
  });

  it("parseFeedbackStreamProgress tracks completed items, NO_ISSUES, and clean in-flight XML preview", () => {
    expect(parseFeedbackStreamProgress("")).toEqual({
      completedCount: 0,
      isNoIssuesStreaming: false,
      hasInFlightItem: false,
      inFlightCategory: "",
      inFlightCommentPreview: "",
      receivedChars: 0,
    });

    expect(parseFeedbackStreamProgress("   \n  ")).toEqual({
      completedCount: 0,
      isNoIssuesStreaming: false,
      hasInFlightItem: false,
      inFlightCategory: "",
      inFlightCommentPreview: "",
      receivedChars: 0,
    });

    // Unclosed NO_ISSUES block
    const noIssuesPartial = parseFeedbackStreamProgress("<feedback_ok>Chương ổn.");
    expect(noIssuesPartial.completedCount).toBe(0);
    expect(noIssuesPartial.isNoIssuesStreaming).toBe(true);
    expect(noIssuesPartial.hasInFlightItem).toBe(false);
    expect(noIssuesPartial.receivedChars).toBeGreaterThan(0);

    // Closed NO_ISSUES block does not inflate completedCount
    const noIssuesClosed = parseFeedbackStreamProgress(
      "<feedback_ok>Mọi thứ mạch lạc.</feedback_ok>"
    );
    expect(noIssuesClosed.completedCount).toBe(0);
    expect(noIssuesClosed.isNoIssuesStreaming).toBe(true);

    // Completed item + in-flight XML item with code fence, XML entities, and trailing partial tag
    const inFlight = [
      "```xml",
      "<feedback_item><category>PACING</category><quote>A</quote><comment>First issue</comment><suggestion>B</suggestion></feedback_item>",
      "<feedback_item><category>dialogue</category><quote>Line &amp; more</quote><comment>Lời thoại hơi dài &amp; lặp ý</sugg",
    ].join("\n");
    const prog = parseFeedbackStreamProgress(inFlight);
    expect(prog.completedCount).toBe(1);
    expect(prog.isNoIssuesStreaming).toBe(false);
    expect(prog.hasInFlightItem).toBe(true);
    expect(prog.inFlightCategory).toBe("DIALOGUE");
    expect(prog.inFlightCommentPreview).toBe("Lời thoại hơi dài & lặp ý");
    expect(prog.inFlightCommentPreview).not.toContain("<");

    // In-flight item where category tag itself is still open
    const openCat = parseFeedbackStreamProgress("<feedback_item><category>consist");
    expect(openCat.completedCount).toBe(0);
    expect(openCat.hasInFlightItem).toBe(true);
    expect(openCat.inFlightCategory).toBe("CONSIST");
    expect(openCat.inFlightCommentPreview).toBe("");
  });
});
