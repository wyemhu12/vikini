// /lib/features/novelcrafter/manuscriptImporter.ts
// Client-side manuscript importer for .docx (via JSZip XML parsing), .md, and .txt with chapter auto-splitting.

import { validateZipArchiveSafety } from "@/lib/core/zipSafety";
import { logger } from "@/lib/utils/logger";
import { countChapterWords } from "./draftReconciler";
import {
  MAX_CHAPTER_PROSE_CHARS,
  MAX_CHAPTERS,
  type NovelcrafterChapter,
  type NovelcrafterStoryState,
} from "./types";

const importerLogger = logger.withContext("manuscriptImporter");

export const MAX_MANUSCRIPT_IMPORT_BYTES = 5 * 1024 * 1024;
export const MANUSCRIPT_DOCX_MAX_UNCOMPRESSED_BYTES = 150 * 1024 * 1024; // 150 MB
export const MANUSCRIPT_DOCX_DOCUMENT_XML_MAX_BYTES = 64 * 1024 * 1024; // 64 MB
export const MANUSCRIPT_DOCX_MAX_ENTRIES = 2_500;
export const MANUSCRIPT_DOCX_MAX_COMPRESSION_RATIO = 200;
const FILE_TOO_LARGE_SENTINEL = "FILE_TOO_LARGE";
const MAX_CHAPTER_HEADING_CHARS = 140;

export interface ImportedManuscriptChapter {
  id: string;
  title: string;
  content: string;
  wordCount: number;
}

export type ManuscriptImportErrorCode =
  | "UNSUPPORTED_FORMAT"
  | "FILE_TOO_LARGE"
  | "EMPTY_CONTENT"
  | "PARSE_FAILED";

export type ManuscriptImportResult =
  | {
      ok: true;
      storyTitle: string;
      format: "docx" | "md" | "txt";
      chapters: ImportedManuscriptChapter[];
      totalWords: number;
      truncatedChapters: boolean;
    }
  | {
      ok: false;
      code: ManuscriptImportErrorCode;
    };

export interface ManuscriptFileLike {
  name: string;
  size: number;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

const PLAIN_CHAPTER_HEADING_RE =
  /^(?:chương|chuong|hồi|hoi|phần|phan|chapter|part|act|prologue|epilogue|lời mở đầu|ngoại truyện)(?:\s+(?:\d+|[ivxlcdm]+|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười))?(?:\s*[:.\-–—]\s*.*|\s*)$/i;

function unescapeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function isRunFlagEnabled(rPrXml: string, tag: "b" | "i"): boolean {
  const re = new RegExp(`<w:${tag}(?:\\s+[^>]*)?(?:/>|>)`, "i");
  const match = rPrXml.match(re);
  if (!match) return false;
  const valMatch = match[0].match(/w:val\s*=\s*["']([^"']+)["']/i);
  if (!valMatch) return true;
  const val = valMatch[1].toLowerCase();
  return val !== "0" && val !== "false" && val !== "off";
}

function formatRunMarkdown(text: string, bold: boolean, italic: boolean): string {
  if (!text) return "";
  if (!bold && !italic) return text;
  const leading = text.match(/^\s*/)?.[0] ?? "";
  const trailing = text.match(/\s*$/)?.[0] ?? "";
  const core = text.slice(leading.length, text.length - trailing.length);
  if (!core) return text;
  if (bold && italic) return `${leading}***${core}***${trailing}`;
  if (bold) return `${leading}**${core}**${trailing}`;
  return `${leading}*${core}*${trailing}`;
}

export function extractMarkdownFromDocxXml(documentXml: string): string {
  const paragraphs: string[] = [];
  const pRegex = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/gi;
  let pMatch: RegExpExecArray | null;

  while ((pMatch = pRegex.exec(documentXml)) !== null) {
    const pXml = pMatch[1];
    const pStyleMatch = pXml.match(/<w:pStyle\b[^>]*w:val\s*=\s*["']([^"']+)["']/i);
    const styleVal = pStyleMatch?.[1]?.toLowerCase() ?? "";

    let headingPrefix = "";
    if (styleVal === "title" || styleVal === "heading1" || styleVal === "heading 1") {
      headingPrefix = "# ";
    } else if (styleVal === "heading2" || styleVal === "heading 2") {
      headingPrefix = "## ";
    } else if (styleVal === "heading3" || styleVal === "heading 3") {
      headingPrefix = "### ";
    }

    let line = "";
    const runRegex = /<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/gi;
    let rMatch: RegExpExecArray | null;
    while ((rMatch = runRegex.exec(pXml)) !== null) {
      const rXml = rMatch[1];
      const rPrMatch = rXml.match(/<w:rPr(?:\s[^>]*)?>([\s\S]*?)<\/w:rPr>/i);
      const rPr = rPrMatch?.[1] ?? "";
      const isHeading = headingPrefix.length > 0;
      const bold = !isHeading && isRunFlagEnabled(rPr, "b");
      const italic = !isHeading && isRunFlagEnabled(rPr, "i");

      let runText = "";
      const tokenRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/?>|<w:br\b[^>]*\/?>/gi;
      let tMatch: RegExpExecArray | null;
      while ((tMatch = tokenRegex.exec(rXml)) !== null) {
        if (tMatch[1] !== undefined) {
          runText += unescapeXmlEntities(tMatch[1]);
        } else if (/^<w:tab/i.test(tMatch[0])) {
          runText += "\t";
        } else {
          runText += "\n";
        }
      }
      line += formatRunMarkdown(runText, bold, italic);
    }

    const trimmed = line.replace(/[ \t]+$/g, "").trim();
    if (!trimmed) continue;
    paragraphs.push(headingPrefix ? `${headingPrefix}${trimmed}` : trimmed);
  }

  return paragraphs.join("\n\n");
}

export async function parseDocxArrayBuffer(
  buffer: ArrayBuffer,
  options?: { maxDocumentXmlBytes?: number }
): Promise<string> {
  if (buffer.byteLength > MAX_MANUSCRIPT_IMPORT_BYTES) {
    throw new Error(FILE_TOO_LARGE_SENTINEL);
  }
  const maxDocXmlBytes = options?.maxDocumentXmlBytes ?? MANUSCRIPT_DOCX_DOCUMENT_XML_MAX_BYTES;
  const safety = validateZipArchiveSafety(new Uint8Array(buffer), {
    maxUncompressedBytes: MANUSCRIPT_DOCX_MAX_UNCOMPRESSED_BYTES,
    maxEntries: MANUSCRIPT_DOCX_MAX_ENTRIES,
    maxCompressionRatio: MANUSCRIPT_DOCX_MAX_COMPRESSION_RATIO,
    maxEntryUncompressedBytes: {
      "word/document.xml": maxDocXmlBytes,
    },
  });
  if (!safety.safe) {
    importerLogger.warn(`Rejected unsafe DOCX archive: ${safety.reason}`);
    throw new Error(`Unsafe DOCX archive: ${safety.reason}`);
  }

  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Missing word/document.xml in DOCX archive");
  }
  const xmlBytes = await docFile.async("uint8array");
  if (xmlBytes.byteLength > maxDocXmlBytes) {
    importerLogger.warn(
      `Rejected DOCX document.xml exceeding limit (${xmlBytes.byteLength}B > ${maxDocXmlBytes}B)`
    );
    throw new Error(
      `DOCX document.xml size (${xmlBytes.byteLength}B) exceeds limit (${maxDocXmlBytes}B)`
    );
  }
  const xml = new TextDecoder("utf-8").decode(xmlBytes);
  return extractMarkdownFromDocxXml(xml);
}

function stripFileExtension(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
}

function detectHeading(line: string): { level: 1 | 2 | 0; title: string } | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > MAX_CHAPTER_HEADING_CHARS) return null;

  const mdMatch = trimmed.match(/^(#{1,2})\s+(.+)$/);
  if (mdMatch) {
    const title = mdMatch[2].trim().replace(/\s+#+$/, "");
    if (!title) return null;
    return { level: mdMatch[1].length as 1 | 2, title };
  }

  if (PLAIN_CHAPTER_HEADING_RE.test(trimmed)) {
    return { level: 0, title: trimmed };
  }
  return null;
}

export function splitManuscriptTextIntoChapters(
  rawText: string,
  options?: { fallbackTitle?: string; idPrefix?: string }
): {
  storyTitle: string;
  chapters: ImportedManuscriptChapter[];
  truncatedChapters: boolean;
} {
  const normalized = rawText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .trim();
  const fallbackStoryTitle = options?.fallbackTitle?.trim() || "Untitled Story";
  const idPrefix = options?.idPrefix?.trim() || "imp-ch";
  if (!normalized) {
    return { storyTitle: fallbackStoryTitle, chapters: [], truncatedChapters: false };
  }

  const lines = normalized.split("\n");
  const rawHeadings: Array<{ lineIdx: number; level: 1 | 2 | 0; title: string }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    const detected = detectHeading(lines[i]);
    if (detected) {
      rawHeadings.push({ lineIdx: i, ...detected });
    }
  }

  const hasH2 = rawHeadings.some((h) => h.level === 2);
  const firstHeading = rawHeadings[0];
  const leadingH1IsTitle =
    firstHeading?.level === 1 &&
    (hasH2 || rawHeadings.some((h) => h.lineIdx > firstHeading.lineIdx && h.level === 0)) &&
    rawHeadings.filter((h) => h.level === 1).length === 1;

  let storyTitle = fallbackStoryTitle;
  let chapterHeadings = rawHeadings;
  if (leadingH1IsTitle && firstHeading) {
    storyTitle = firstHeading.title;
    chapterHeadings = rawHeadings.slice(1);
  }

  // Filter out headings when a single lone H1 exists at the top with body below (treat H1 as story/chapter title)
  if (chapterHeadings.length === 0) {
    const content =
      leadingH1IsTitle && firstHeading
        ? lines
            .slice(firstHeading.lineIdx + 1)
            .join("\n")
            .trim()
        : normalized;
    const clamped = content.slice(0, MAX_CHAPTER_PROSE_CHARS);
    return {
      storyTitle,
      chapters: [
        {
          id: `${idPrefix}-1`,
          title: leadingH1IsTitle && firstHeading ? firstHeading.title : fallbackStoryTitle,
          content: clamped,
          wordCount: countChapterWords(clamped),
        },
      ],
      truncatedChapters: content.length > MAX_CHAPTER_PROSE_CHARS,
    };
  }

  const chapters: ImportedManuscriptChapter[] = [];
  let truncatedChapters = false;

  // Preserve preamble prose before the first chapter heading if meaningful
  const firstChLine = chapterHeadings[0].lineIdx;
  const preambleStart = leadingH1IsTitle && firstHeading ? firstHeading.lineIdx + 1 : 0;
  const preambleText = lines.slice(preambleStart, firstChLine).join("\n").trim();
  if (preambleText.length > 0 && countChapterWords(preambleText) >= 5) {
    const clamped = preambleText.slice(0, MAX_CHAPTER_PROSE_CHARS);
    if (preambleText.length > MAX_CHAPTER_PROSE_CHARS) truncatedChapters = true;
    chapters.push({
      id: `${idPrefix}-0`,
      title: "Prologue",
      content: clamped,
      wordCount: countChapterWords(clamped),
    });
  }

  for (let i = 0; i < chapterHeadings.length; i += 1) {
    if (chapters.length >= MAX_CHAPTERS) {
      truncatedChapters = true;
      break;
    }
    const start = chapterHeadings[i].lineIdx + 1;
    const end = i + 1 < chapterHeadings.length ? chapterHeadings[i + 1].lineIdx : lines.length;
    const body = lines.slice(start, end).join("\n").trim();
    const clamped = body.slice(0, MAX_CHAPTER_PROSE_CHARS);
    if (body.length > MAX_CHAPTER_PROSE_CHARS) truncatedChapters = true;
    chapters.push({
      id: `${idPrefix}-${chapters.length + 1}`,
      title: chapterHeadings[i].title.slice(0, 200),
      content: clamped,
      wordCount: countChapterWords(clamped),
    });
  }

  return { storyTitle, chapters, truncatedChapters };
}

function detectImportFormat(filename: string): "docx" | "md" | "txt" | null {
  const lower = filename.toLowerCase().trim();
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "md";
  if (lower.endsWith(".txt")) return "txt";
  return null;
}

export async function parseManuscriptFile(
  file: ManuscriptFileLike
): Promise<ManuscriptImportResult> {
  const format = detectImportFormat(file.name);
  if (!format) {
    return { ok: false, code: "UNSUPPORTED_FORMAT" };
  }
  if (file.size > MAX_MANUSCRIPT_IMPORT_BYTES) {
    return { ok: false, code: "FILE_TOO_LARGE" };
  }

  try {
    const rawText =
      format === "docx" ? await parseDocxArrayBuffer(await file.arrayBuffer()) : await file.text();
    if (!rawText.trim()) {
      return { ok: false, code: "EMPTY_CONTENT" };
    }
    const fallbackTitle = stripFileExtension(file.name) || "Imported Story";
    const split = splitManuscriptTextIntoChapters(rawText, { fallbackTitle });
    if (split.chapters.length === 0) {
      return { ok: false, code: "EMPTY_CONTENT" };
    }
    const totalWords = split.chapters.reduce((sum, ch) => sum + ch.wordCount, 0);
    return {
      ok: true,
      storyTitle: split.storyTitle,
      format,
      chapters: split.chapters,
      totalWords,
      truncatedChapters: split.truncatedChapters,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.message === FILE_TOO_LARGE_SENTINEL) {
      return { ok: false, code: "FILE_TOO_LARGE" };
    }
    return { ok: false, code: "PARSE_FAILED" };
  }
}

export function applyImportedManuscriptToState(
  currentState: NovelcrafterStoryState,
  chapters: readonly ImportedManuscriptChapter[],
  mode: "append" | "replace",
  nowMs = Date.now()
): NovelcrafterStoryState {
  if (chapters.length === 0) return currentState;

  const builtChapters: NovelcrafterChapter[] = chapters.map((ch, idx) => ({
    id: `ch-${nowMs}-${idx + 1}`,
    title: ch.title.trim().slice(0, 200) || `Chapter ${idx + 1}`,
    scenes: "",
    extraInstructions: "",
    summary: "",
    content: ch.content.slice(0, MAX_CHAPTER_PROSE_CHARS),
    feedbackItems: [],
    updatedAt: nowMs,
  }));

  if (mode === "replace") {
    const capped = builtChapters.slice(0, MAX_CHAPTERS);
    return {
      ...currentState,
      chapters: capped,
      activeChapterId: capped[0].id,
      storyBible: {
        ...currentState.storyBible,
        storyFormat:
          capped.length === 1 ? "one_shot" : capped.length > 10 ? "novel" : "short_series",
      },
      updatedAt: Math.max(currentState.updatedAt + 1, nowMs),
    };
  }

  const remaining = Math.max(0, MAX_CHAPTERS - currentState.chapters.length);
  const toAppend = builtChapters.slice(0, remaining);
  if (toAppend.length === 0) return currentState;

  return {
    ...currentState,
    chapters: [...currentState.chapters, ...toAppend],
    activeChapterId: toAppend[0].id,
    updatedAt: Math.max(currentState.updatedAt + 1, nowMs),
  };
}
