// /lib/features/novelcrafter/epubExporter.ts
// Standards-compliant EPUB 3.0 builder using dynamic JSZip import with XML escaping (Phase 4 Wave 7).

import { countChapterWords } from "./draftStorage";
import { filterExportChapters, sanitizeExportFilename } from "./manuscriptExporter";
import { serializeStoryBibleWithStructuredCards } from "./storyBibleSerializer";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";
import type { NovelcrafterStoryState } from "./types";

const EPUB_MIME = "application/epub+zip";

export function escapeXhtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatInlineXhtml(line: string): string {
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

function markdownToXhtmlBody(markdown: string): string {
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
      parts.push(`  <li>${formatInlineXhtml(ulMatch[1])}</li>`);
    } else if (olMatch) {
      if (openList !== "ol") {
        closeList();
        parts.push("<ol>");
        openList = "ol";
      }
      parts.push(`  <li>${formatInlineXhtml(olMatch[1])}</li>`);
    } else {
      closeList();
      if (/^(?:---|\*\*\*|___)$/.test(line)) {
        parts.push('<hr class="scene-break" />');
      } else if (line.startsWith("### ")) {
        parts.push(`<h3>${formatInlineXhtml(line.slice(4))}</h3>`);
      } else if (line.startsWith("## ")) {
        parts.push(`<h2>${formatInlineXhtml(line.slice(3))}</h2>`);
      } else if (line.startsWith("# ")) {
        parts.push(`<h1>${formatInlineXhtml(line.slice(2))}</h1>`);
      } else if (line.startsWith("> ")) {
        parts.push(`<blockquote><p>${formatInlineXhtml(line.slice(2))}</p></blockquote>`);
      } else {
        parts.push(`<p>${formatInlineXhtml(line)}</p>`);
      }
    }
  }
  closeList();
  return parts.join("\n");
}

function wrapXhtmlDocument(title: string, language: "vi" | "en", bodyHtml: string): string {
  const escapedTitle = escapeXhtmlText(title);
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${language}" lang="${language}">`,
    "<head>",
    `  <title>${escapedTitle}</title>`,
    '  <meta charset="utf-8" />',
    "</head>",
    "<body>",
    bodyHtml,
    "</body>",
    "</html>",
  ].join("\n");
}

export async function buildManuscriptEpubBlob(params: {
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
  const JSZip = (await import("jszip")).default;

  const cleanTitle =
    storyTitle.trim() || (language === "vi" ? "Truyện chưa đặt tên" : "Untitled Story");
  const cleanAuthor = authorName?.trim() || "";
  const cleanDedication = dedication?.trim() || "";
  const exportChapters = filterExportChapters(storyState.chapters, selectedChapterIds);
  const totalWords = exportChapters.reduce((sum, ch) => sum + countChapterWords(ch.content), 0);
  const zip = new JSZip();

  // EPUB3 requires uncompressed `mimetype` as the first archive entry
  zip.file("mimetype", EPUB_MIME, { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">',
      "  <rootfiles>",
      '    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />',
      "  </rootfiles>",
      "</container>",
    ].join("\n")
  );

  const manifestItems: Array<{ id: string; href: string; label: string }> = [];

  const chapterIdsOrder = storyState.chapters.map((c) => c.id);

  if (cleanDedication) {
    const dedTitle = language === "vi" ? "Lời đề tặng" : "Dedication";
    zip.file(
      "OEBPS/dedication.xhtml",
      wrapXhtmlDocument(
        dedTitle,
        language,
        `<section class="dedication"><h1>${escapeXhtmlText(dedTitle)}</h1><blockquote><p><em>${escapeXhtmlText(cleanDedication)}</em></p></blockquote></section>`
      )
    );
    manifestItems.push({ id: "dedication", href: "dedication.xhtml", label: dedTitle });
  }

  if (includeStoryBible) {
    const serialized = serializeStoryBibleWithStructuredCards(storyState.storyBible, {
      mode: "author_export",
      chapterIdsOrder,
    });
    const bibleMd = [
      storyState.storyBible.synopsis.trim(),
      storyState.storyBible.style.trim(),
      serialized.charactersText.trim(),
      serialized.worldbuildingText.trim(),
    ]
      .filter(Boolean)
      .join("\n\n");
    if (bibleMd) {
      const bibleTitle = language === "vi" ? "Hồ sơ Truyện" : "Story Bible";
      zip.file(
        "OEBPS/bible.xhtml",
        wrapXhtmlDocument(
          bibleTitle,
          language,
          `<h1>${escapeXhtmlText(bibleTitle)}</h1>\n${markdownToXhtmlBody(bibleMd)}`
        )
      );
      manifestItems.push({ id: "bible", href: "bible.xhtml", label: bibleTitle });
    }
  }

  exportChapters.forEach((ch, idx) => {
    const chTitle = ch.title.trim() || `${language === "vi" ? "Chương" : "Chapter"} ${idx + 1}`;
    const bodySegments: string[] = [];
    if (ch.actTitle?.trim()) {
      bodySegments.push(`<p class="act-title"><em>${escapeXhtmlText(ch.actTitle.trim())}</em></p>`);
    }
    bodySegments.push(`<h1>${escapeXhtmlText(chTitle)}</h1>`);
    if (includeChapterSummaries && ch.summary?.trim()) {
      bodySegments.push(`<blockquote><p>${escapeXhtmlText(ch.summary.trim())}</p></blockquote>`);
    }
    const cleanProse = stripInlineBeatBlocks(ch.content);
    if (cleanProse) {
      bodySegments.push(markdownToXhtmlBody(cleanProse));
    }
    const href = `chapter-${idx + 1}.xhtml`;
    zip.file(`OEBPS/${href}`, wrapXhtmlDocument(chTitle, language, bodySegments.join("\n")));
    manifestItems.push({ id: `ch-${idx + 1}`, href, label: chTitle });
  });

  const navLinks = manifestItems
    .map(
      (item) =>
        `      <li><a href="${escapeXhtmlText(item.href)}">${escapeXhtmlText(item.label)}</a></li>`
    )
    .join("\n");
  zip.file(
    "OEBPS/nav.xhtml",
    [
      '<?xml version="1.0" encoding="utf-8"?>',
      `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${language}" lang="${language}">`,
      `<head><title>${escapeXhtmlText(cleanTitle)}</title><meta charset="utf-8" /></head>`,
      "<body>",
      '  <nav epub:type="toc" id="toc">',
      `    <h1>${escapeXhtmlText(cleanTitle)}</h1>`,
      "    <ol>",
      navLinks,
      "    </ol>",
      "  </nav>",
      "</body>",
      "</html>",
    ].join("\n")
  );

  const modifiedIso = new Date(storyState.updatedAt || Date.now())
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
  const bookUuid = `urn:uuid:novelcrafter-${(storyState.updatedAt || 1).toString(36)}`;
  const opfManifest = [
    '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />',
    ...manifestItems.map(
      (item) =>
        `    <item id="${escapeXhtmlText(item.id)}" href="${escapeXhtmlText(item.href)}" media-type="application/xhtml+xml" />`
    ),
  ].join("\n");
  const opfSpine = manifestItems
    .map((item) => `    <itemref idref="${escapeXhtmlText(item.id)}" />`)
    .join("\n");

  zip.file(
    "OEBPS/content.opf",
    [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">',
      '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">',
      `    <dc:identifier id="bookid">${escapeXhtmlText(bookUuid)}</dc:identifier>`,
      `    <dc:title>${escapeXhtmlText(cleanTitle)}</dc:title>`,
      ...(cleanAuthor ? [`    <dc:creator>${escapeXhtmlText(cleanAuthor)}</dc:creator>`] : []),
      `    <dc:language>${language}</dc:language>`,
      `    <meta property="dcterms:modified">${modifiedIso}</meta>`,
      "  </metadata>",
      "  <manifest>",
      opfManifest,
      "  </manifest>",
      "  <spine>",
      opfSpine,
      "  </spine>",
      "</package>",
    ].join("\n")
  );

  const arrayBuffer = await zip.generateAsync({
    type: "arraybuffer",
    mimeType: EPUB_MIME,
    compression: "DEFLATE",
  });
  return {
    blob: new Blob([arrayBuffer], { type: EPUB_MIME }),
    filename: sanitizeExportFilename(cleanTitle, "epub"),
    totalWords,
  };
}
