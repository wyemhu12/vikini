// /lib/features/novelcrafter/docxExporter.ts
// Client-side Microsoft Word (.docx) manuscript builder using dynamic docx import (Phase 4 Wave 7).

import { countChapterWords } from "./draftStorage";
import { filterExportChapters, sanitizeExportFilename } from "./manuscriptExporter";
import { serializeStoryBibleWithStructuredCards } from "./storyBibleSerializer";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";
import type { NovelcrafterStoryState } from "./types";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function buildManuscriptDocxBlob(params: {
  storyTitle: string;
  storyState: NovelcrafterStoryState;
  includeStoryBible: boolean;
  includeChapterSummaries: boolean;
  language: "vi" | "en";
  authorName?: string;
  dedication?: string;
  selectedChapterIds?: readonly string[];
}): Promise<{ blob: Blob; filename: string; totalWords: number }> {
  const {
    storyTitle,
    storyState,
    includeStoryBible,
    includeChapterSummaries,
    language,
    authorName,
    dedication,
    selectedChapterIds,
  } = params;
  const { AlignmentType, Document, HeadingLevel, LevelFormat, Packer, Paragraph, TextRun } =
    await import("docx");

  const cleanTitle =
    storyTitle.trim() || (language === "vi" ? "Truyện chưa đặt tên" : "Untitled Story");
  const cleanAuthor = authorName?.trim() || "";
  const cleanDedication = dedication?.trim() || "";
  const chapterIdsOrder = storyState.chapters.map((c) => c.id);
  const exportChapters = filterExportChapters(storyState.chapters, selectedChapterIds);
  const totalWords = exportChapters.reduce((sum, ch) => sum + countChapterWords(ch.content), 0);

  const parseInlineRuns = (line: string, defaults?: { italics?: boolean }) => {
    const runs: InstanceType<typeof TextRun>[] = [];
    const baseItalics = defaults?.italics ? { italics: true } : {};
    const regex = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|`[^`]+`)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        runs.push(new TextRun({ text: line.slice(lastIndex, match.index), ...baseItalics }));
      }
      const token = match[0];
      if (token.startsWith("***")) {
        runs.push(new TextRun({ text: token.slice(3, -3), bold: true, italics: true }));
      } else if (token.startsWith("**")) {
        runs.push(new TextRun({ text: token.slice(2, -2), bold: true, ...baseItalics }));
      } else if (token.startsWith("*")) {
        runs.push(new TextRun({ text: token.slice(1, -1), italics: true }));
      } else if (token.startsWith("~~")) {
        runs.push(new TextRun({ text: token.slice(2, -2), strike: true, ...baseItalics }));
      } else {
        runs.push(new TextRun({ text: token.slice(1, -1), ...baseItalics }));
      }
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < line.length) {
      runs.push(new TextRun({ text: line.slice(lastIndex), ...baseItalics }));
    }
    return runs.length > 0 ? runs : [new TextRun({ text: "", ...baseItalics })];
  };

  const toParagraphs = (markdown: string) => {
    const out: InstanceType<typeof Paragraph>[] = [];
    for (const rawLine of markdown.replace(/\r\n/g, "\n").split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^(?:---|\*\*\*|___)$/.test(line)) {
        out.push(new Paragraph({ children: [new TextRun({ text: "* * *" })] }));
      } else if (line.startsWith("### ")) {
        out.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            children: parseInlineRuns(line.slice(4)),
          })
        );
      } else if (line.startsWith("## ")) {
        out.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: parseInlineRuns(line.slice(3)),
          })
        );
      } else if (line.startsWith("# ")) {
        out.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: parseInlineRuns(line.slice(2)),
          })
        );
      } else if (line.startsWith("> ")) {
        out.push(
          new Paragraph({
            indent: { left: 480 },
            children: parseInlineRuns(line.slice(2), { italics: true }),
            spacing: { after: 120 },
          })
        );
      } else if (/^[-*+]\s+(.*)$/.test(line)) {
        const ulMatch = line.match(/^[-*+]\s+(.*)$/)!;
        out.push(
          new Paragraph({
            bullet: { level: 0 },
            children: parseInlineRuns(ulMatch[1]),
            spacing: { after: 80 },
          })
        );
      } else if (/^\d+\.\s+(.*)$/.test(line)) {
        const olMatch = line.match(/^\d+\.\s+(.*)$/)!;
        out.push(
          new Paragraph({
            numbering: { reference: "ordered-list", level: 0 },
            children: parseInlineRuns(olMatch[1]),
            spacing: { after: 80 },
          })
        );
      } else {
        out.push(new Paragraph({ children: parseInlineRuns(line), spacing: { after: 160 } }));
      }
    }
    return out;
  };

  const children: InstanceType<typeof Paragraph>[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun({ text: cleanTitle, bold: true })],
    }),
  ];
  if (cleanAuthor) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: cleanAuthor, italics: true })],
        spacing: { after: 120 },
      })
    );
  }
  if (cleanDedication) {
    children.push(
      new Paragraph({
        indent: { left: 480, right: 480 },
        children: [new TextRun({ text: cleanDedication, italics: true })],
        spacing: { after: 240 },
      })
    );
  }

  const bible = storyState.storyBible;
  const metaParts: string[] = [];
  if (bible.genre.trim()) metaParts.push(bible.genre.trim());
  if (bible.pov) metaParts.push(bible.pov);
  if (bible.tense) metaParts.push(bible.tense);
  if (metaParts.length > 0) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: metaParts.join(" · "), italics: true })],
        spacing: { after: 240 },
      })
    );
  }

  if (includeStoryBible) {
    const serialized = serializeStoryBibleWithStructuredCards(bible, {
      mode: "author_export",
      chapterIdsOrder,
    });
    const bibleParts: string[] = [];
    if (bible.synopsis.trim()) {
      bibleParts.push(
        `### ${language === "vi" ? "Tóm tắt" : "Synopsis"}\n${bible.synopsis.trim()}`
      );
    }
    if (bible.style.trim()) {
      bibleParts.push(`### ${language === "vi" ? "Văn phong" : "Style"}\n${bible.style.trim()}`);
    }
    if (serialized.charactersText.trim()) {
      bibleParts.push(`### Codex\n${serialized.charactersText.trim()}`);
    }
    if (serialized.worldbuildingText.trim()) bibleParts.push(serialized.worldbuildingText.trim());
    if (bibleParts.length > 0) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: language === "vi" ? "Hồ sơ Truyện" : "Story Bible" })],
        }),
        ...toParagraphs(bibleParts.join("\n\n"))
      );
    }
  }

  exportChapters.forEach((ch, idx) => {
    const chTitle = ch.title.trim() || `${language === "vi" ? "Chương" : "Chapter"} ${idx + 1}`;
    const hasActTitle = Boolean(ch.actTitle?.trim());
    if (hasActTitle) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          pageBreakBefore: idx > 0,
          children: [new TextRun({ text: ch.actTitle!.trim(), italics: true })],
        })
      );
    }
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        pageBreakBefore: idx > 0 && !hasActTitle,
        children: [new TextRun({ text: chTitle })],
      })
    );
    if (includeChapterSummaries && ch.summary?.trim()) {
      children.push(
        new Paragraph({
          indent: { left: 480 },
          children: [new TextRun({ text: ch.summary.trim(), italics: true })],
          spacing: { after: 180 },
        })
      );
    }
    const cleanProse = stripInlineBeatBlocks(ch.content);
    if (cleanProse) {
      children.push(...toParagraphs(cleanProse));
    }
  });

  const doc = new Document({
    title: cleanTitle,
    ...(cleanAuthor ? { creator: cleanAuthor } : {}),
    numbering: {
      config: [
        {
          reference: "ordered-list",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.START,
            },
          ],
        },
      ],
    },
    sections: [{ children }],
  });
  const arrayBuffer = await Packer.toArrayBuffer(doc);
  return {
    blob: new Blob([arrayBuffer], { type: DOCX_MIME }),
    filename: sanitizeExportFilename(cleanTitle, "docx"),
    totalWords,
  };
}
