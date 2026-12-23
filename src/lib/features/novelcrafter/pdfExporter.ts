// /lib/features/novelcrafter/pdfExporter.ts
// Print-ready HTML/CSS manuscript builder and iframe print launcher for PDF export (zero extra deps).

import { countChapterWords } from "./draftReconciler";
import { escapeXhtmlText } from "./epubExporter";
import { filterExportChapters, sanitizeExportFilename } from "./manuscriptExporter";
import { serializeStoryBibleWithStructuredCards } from "./storyBibleSerializer";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";
import type { NovelcrafterStoryState } from "./types";

export interface BuildPrintableManuscriptParams {
  storyTitle: string;
  storyState: NovelcrafterStoryState;
  includeStoryBible: boolean;
  includeChapterSummaries: boolean;
  language: "vi" | "en";
  authorName?: string;
  dedication?: string;
  selectedChapterIds?: readonly string[];
}

function formatInlineHtml(line: string): string {
  const regex = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|`[^`]+`)/g;
  let result = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      result += escapeXhtmlText(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("***")) {
      result += `<strong><em>${escapeXhtmlText(token.slice(3, -3))}</em></strong>`;
    } else if (token.startsWith("**")) {
      result += `<strong>${escapeXhtmlText(token.slice(2, -2))}</strong>`;
    } else if (token.startsWith("*")) {
      result += `<em>${escapeXhtmlText(token.slice(1, -1))}</em>`;
    } else if (token.startsWith("~~")) {
      result += `<del>${escapeXhtmlText(token.slice(2, -2))}</del>`;
    } else {
      result += `<code>${escapeXhtmlText(token.slice(1, -1))}</code>`;
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < line.length) {
    result += escapeXhtmlText(line.slice(lastIndex));
  }
  return result;
}

function markdownToPrintableHtml(markdown: string): string {
  const parts: string[] = [];
  let openList: "ul" | "ol" | null = null;
  const closeList = () => {
    if (openList) {
      parts.push(`</${openList}>`);
      openList = null;
    }
  };

  for (const rawLine of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    const ulMatch = line.match(/^[-*+]\s+(.*)$/);
    const olMatch = line.match(/^\d+\.\s+(.*)$/);
    if (ulMatch && !/^(?:---|\*\*\*|___)$/.test(line)) {
      if (openList !== "ul") {
        closeList();
        parts.push("<ul>");
        openList = "ul";
      }
      parts.push(`<li>${formatInlineHtml(ulMatch[1])}</li>`);
    } else if (olMatch) {
      if (openList !== "ol") {
        closeList();
        parts.push("<ol>");
        openList = "ol";
      }
      parts.push(`<li>${formatInlineHtml(olMatch[1])}</li>`);
    } else {
      closeList();
      if (/^(?:---|\*\*\*|___)$/.test(line)) {
        parts.push('<p class="scene-break">* * *</p>');
      } else if (line.startsWith("### ")) {
        parts.push(`<h3>${formatInlineHtml(line.slice(4))}</h3>`);
      } else if (line.startsWith("## ")) {
        parts.push(`<h2>${formatInlineHtml(line.slice(3))}</h2>`);
      } else if (line.startsWith("# ")) {
        parts.push(`<h1>${formatInlineHtml(line.slice(2))}</h1>`);
      } else if (line.startsWith("> ")) {
        parts.push(`<blockquote><p>${formatInlineHtml(line.slice(2))}</p></blockquote>`);
      } else {
        parts.push(`<p>${formatInlineHtml(line)}</p>`);
      }
    }
  }
  closeList();
  return parts.join("\n");
}

export function buildPrintableManuscriptHtml(params: BuildPrintableManuscriptParams): {
  html: string;
  filename: string;
  totalWords: number;
  chapterCount: number;
} {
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

  const cleanTitle =
    storyTitle.trim() || (language === "vi" ? "Truyện chưa đặt tên" : "Untitled Story");
  const cleanAuthor = authorName?.trim() || "";
  const cleanDedication = dedication?.trim() || "";
  const chapterIdsOrder = storyState.chapters.map((c) => c.id);
  const exportChapters = filterExportChapters(storyState.chapters, selectedChapterIds);
  const totalWords = exportChapters.reduce((sum, ch) => sum + countChapterWords(ch.content), 0);

  const bible = storyState.storyBible;
  const metaParts: string[] = [];
  if (bible.genre.trim()) metaParts.push(bible.genre.trim());
  if (bible.pov) metaParts.push(bible.pov);
  if (bible.tense) metaParts.push(bible.tense);
  metaParts.push(
    language === "vi"
      ? `${totalWords.toLocaleString("vi-VN")} từ`
      : `${totalWords.toLocaleString("en-US")} words`
  );

  const sections: string[] = [
    `<section class="title-page">`,
    `  <h1>${escapeXhtmlText(cleanTitle)}</h1>`,
    cleanAuthor ? `  <p class="author">${escapeXhtmlText(cleanAuthor)}</p>` : "",
    `  <p class="meta">${escapeXhtmlText(metaParts.join(" · "))}</p>`,
    cleanDedication
      ? `  <blockquote class="dedication"><p>${escapeXhtmlText(cleanDedication)}</p></blockquote>`
      : "",
    `</section>`,
  ].filter(Boolean);

  if (includeStoryBible) {
    const serialized = serializeStoryBibleWithStructuredCards(bible, {
      mode: "author_export",
      chapterIdsOrder,
    });
    const bibleMd = [
      bible.synopsis.trim()
        ? `### ${language === "vi" ? "Tóm tắt" : "Synopsis"}\n${bible.synopsis.trim()}`
        : "",
      bible.style.trim()
        ? `### ${language === "vi" ? "Văn phong" : "Style"}\n${bible.style.trim()}`
        : "",
      serialized.charactersText.trim() ? `### Codex\n${serialized.charactersText.trim()}` : "",
      serialized.worldbuildingText.trim(),
    ]
      .filter(Boolean)
      .join("\n\n");
    if (bibleMd) {
      sections.push(
        `<section class="chapter story-bible"><h1>${escapeXhtmlText(
          language === "vi" ? "Hồ sơ Truyện" : "Story Bible"
        )}</h1>${markdownToPrintableHtml(bibleMd)}</section>`
      );
    }
  }

  exportChapters.forEach((ch, idx) => {
    const chTitle = ch.title.trim() || `${language === "vi" ? "Chương" : "Chapter"} ${idx + 1}`;
    const body: string[] = [];
    if (ch.actTitle?.trim()) {
      body.push(`<p class="act-title">${escapeXhtmlText(ch.actTitle.trim())}</p>`);
    }
    body.push(`<h2>${escapeXhtmlText(chTitle)}</h2>`);
    if (includeChapterSummaries && ch.summary?.trim()) {
      body.push(
        `<blockquote class="summary"><p>${escapeXhtmlText(ch.summary.trim())}</p></blockquote>`
      );
    }
    const cleanProse = stripInlineBeatBlocks(ch.content);
    if (cleanProse) {
      body.push(markdownToPrintableHtml(cleanProse));
    }
    sections.push(`<article class="chapter">\n${body.join("\n")}\n</article>`);
  });

  const html = `<!DOCTYPE html>
<html lang="${language}">
<head>
  <meta charset="utf-8" />
  <title>${escapeXhtmlText(cleanTitle)}</title>
  <style>
    @page { size: auto; margin: 22mm 20mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      color: #1c1917;
      background: #ffffff;
      font-family: Georgia, "Times New Roman", "Noto Serif", serif;
      font-size: 11.5pt;
      line-height: 1.72;
    }
    .title-page {
      min-height: 70vh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      padding: 40mm 10mm 20mm;
      page-break-after: always;
    }
    .title-page h1 { font-size: 28pt; line-height: 1.2; margin: 0 0 12pt; letter-spacing: -0.01em; }
    .title-page .author { font-size: 14pt; font-style: italic; margin: 0 0 10pt; color: #44403c; }
    .title-page .meta { font-size: 9.5pt; color: #78716c; margin: 0; }
    .title-page .dedication { max-width: 70%; margin: 28pt auto 0; font-style: italic; color: #57534e; border: none; padding: 0; }
    .chapter { page-break-before: always; max-width: 155mm; margin: 0 auto; }
    .chapter .act-title { text-align: center; font-style: italic; font-size: 10pt; color: #57534e; margin: 0 0 6pt; text-transform: uppercase; letter-spacing: 0.08em; }
    .chapter h1, .chapter h2 { text-align: center; font-size: 18pt; margin: 12pt 0 18pt; line-height: 1.3; }
    .chapter h3 { font-size: 13pt; margin: 16pt 0 8pt; }
    .chapter p { margin: 0 0 10pt; text-align: justify; orphans: 3; widows: 3; }
    .chapter .scene-break { text-align: center; letter-spacing: 0.35em; color: #78716c; margin: 16pt 0; }
    .chapter blockquote { margin: 12pt 18pt; padding-left: 12pt; border-left: 2pt solid #d6d3d1; color: #44403c; font-style: italic; }
    .chapter blockquote.summary { font-size: 10pt; margin-bottom: 18pt; }
    .chapter ul, .chapter ol { margin: 0 0 12pt; padding-left: 20pt; }
    @media print {
      .title-page { min-height: 85vh; }
    }
  </style>
</head>
<body>
${sections.join("\n")}
</body>
</html>`;

  const baseName = sanitizeExportFilename(cleanTitle, "md").replace(/\.md$/, "");
  return {
    html,
    filename: `${baseName}.pdf`,
    totalWords,
    chapterCount: exportChapters.length,
  };
}

export function openPrintableManuscriptPdf(params: BuildPrintableManuscriptParams): {
  totalWords: number;
  chapterCount: number;
} {
  const result = buildPrintableManuscriptHtml(params);
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { totalWords: result.totalWords, chapterCount: result.chapterCount };
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.right = "0";
  iframe.style.bottom = "0";

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.addEventListener("afterprint", cleanup, { once: true });
        win.focus();
        win.print();
        return;
      }
    } catch {
      // Fall back to blob preview tab below
    }
    const blob = new Blob([result.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    cleanup();
  };

  iframe.srcdoc = result.html;
  document.body.appendChild(iframe);
  return { totalWords: result.totalWords, chapterCount: result.chapterCount };
}
