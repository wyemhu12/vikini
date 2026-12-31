// src/lib/features/files/documentParsers.ts
/**
 * Document Parsers & Data Sanitizers
 *
 * Dedicated parser module for binary document formats:
 * - DOCX via mammoth
 * - XLSX via exceljs (clean Markdown tables per sheet)
 * - PDF via pdf-parse v2 (with page cap & strict destroy in finally)
 * - Binary corruption detection & NUL-character strip
 */

import {
  validateZipArchiveSafety,
  type ZipSafetyOptions,
  type ZipSafetyResult,
} from "@/lib/core/zipSafety";
import { logger } from "@/lib/utils/logger";

export { validateZipArchiveSafety, type ZipSafetyOptions, type ZipSafetyResult };

const parserLogger = logger.withContext("documentParsers");

/** Maximum chars extracted from a document by default */
export const DEFAULT_MAX_CHARS = 120_000;

/**
 * Strips PostgreSQL incompatible NUL characters (\u0000) and trims.
 */
export function stripNulCharacters(text: string | null | undefined): string {
  if (!text) return "";
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u0000/g, "").trim();
}

/**
 * Checks whether raw bytes belong to legacy OLE2 Compound Document format (.doc, .xls, .ppt).
 * Header: 0xD0, 0xCF, 0x11, 0xE0
 */
export function isOle2Binary(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
}

/**
 * Detects whether extracted text is corrupted binary data.
 * Checks for PK\x03\x04 (ZIP header), %PDF- (raw PDF binary),
 * or excessive control characters (> 1% in first 4KB).
 */
export function isBinaryCorruptText(text: string | null | undefined): boolean {
  if (!text || text.length === 0) return false;

  // Direct binary signatures
  if (text.startsWith("PK\x03\x04") || text.startsWith("%PDF-")) {
    return true;
  }

  // Check density of unprintable control characters in first 4KB
  const sample = text.slice(0, 4096);
  if (sample.length === 0) return false;

  let controlCount = 0;
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i);
    // Control characters (excluding \t, \n, \r) or Unicode replacement character
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 0xfffd) {
      controlCount++;
    }
  }

  const controlRatio = controlCount / sample.length;
  return controlRatio > 0.01; // > 1% control characters
}

/**
 * Sanitizes extracted text before caching or context injection.
 * Returns null if the text is empty or corrupted binary.
 */
export function sanitizeExtractedText(text: string | null | undefined): string | null {
  if (!text) return null;
  const cleaned = stripNulCharacters(text);
  if (!cleaned || isBinaryCorruptText(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Extract clean plain text from DOCX using mammoth.
 */
export async function parseDocxWithMammoth(
  bytes: Buffer | Uint8Array,
  maxChars: number = DEFAULT_MAX_CHARS
): Promise<string | null> {
  try {
    const uint8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const safety = validateZipArchiveSafety(uint8);
    if (!safety.safe) {
      parserLogger.warn(`Rejected unsafe DOCX archive: ${safety.reason}`);
      return null;
    }

    const mammoth = await import("mammoth");
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    const result = await mammoth.extractRawText({ buffer });
    const text = stripNulCharacters(result.value || "");
    if (!text || isBinaryCorruptText(text)) return null;
    return text.length > maxChars ? text.slice(0, maxChars) : text;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown";
    parserLogger.warn(`parseDocxWithMammoth failed: ${msg}`);
    return null;
  }
}

const XLSX_MAX_COLS = 100;
const XLSX_MAX_ROWS_PER_SHEET = 2000;
const PARSER_TIMEOUT_MS = 10_000;

async function withParserTimeout<T>(task: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), PARSER_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function extractExcelCellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const obj = value as {
      richText?: Array<{ text?: unknown }>;
      text?: unknown;
      result?: unknown;
      error?: unknown;
      formula?: unknown;
      sharedFormula?: unknown;
    };
    if (Array.isArray(obj.richText)) {
      return obj.richText
        .map((part) => (part?.text !== undefined && part?.text !== null ? String(part.text) : ""))
        .join("")
        .replace(/\|/g, "\\|");
    }
    if ("text" in obj && obj.text !== undefined && obj.text !== null) {
      return String(obj.text).replace(/\|/g, "\\|");
    }
    if ("result" in obj) {
      if (obj.result === undefined || obj.result === null) return "";
      return String(obj.result).replace(/\|/g, "\\|");
    }
    if ("error" in obj && obj.error !== undefined && obj.error !== null) {
      return String(obj.error).replace(/\|/g, "\\|");
    }
    if ("formula" in obj || "sharedFormula" in obj) {
      return "";
    }
    return "";
  }
  return String(value).replace(/\|/g, "\\|");
}

/**
 * Extract clean Markdown table from XLSX using exceljs.
 * Sheets are formatted as Markdown tables.
 */
export async function parseXlsxWithExcelJs(
  bytes: Buffer | Uint8Array,
  maxChars: number = DEFAULT_MAX_CHARS
): Promise<string | null> {
  try {
    const uint8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const safety = validateZipArchiveSafety(uint8);
    if (!safety.safe) {
      parserLogger.warn(`Rejected unsafe XLSX archive: ${safety.reason}`);
      return null;
    }

    const ExcelJS = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    const arrayBuffer = new Uint8Array(uint8).buffer;
    await withParserTimeout(workbook.xlsx.load(arrayBuffer), "XLSX load");

    const sheetTables: string[] = [];
    let accumulatedChars = 0;

    workbook.eachSheet((worksheet) => {
      if (accumulatedChars >= maxChars) return;

      const rows: string[][] = [];
      let sheetCharEstimate = 0;
      const sheetBudget = maxChars - accumulatedChars;

      worksheet.eachRow({ includeEmpty: false }, (row) => {
        if (sheetCharEstimate >= sheetBudget || rows.length >= XLSX_MAX_ROWS_PER_SHEET) return;
        const rowMap = new Map<number, string>();
        let maxCol = 0;
        row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
          const col = typeof colNumber === "number" ? colNumber : rowMap.size + 1;
          if (col > XLSX_MAX_COLS || sheetCharEstimate >= sheetBudget) return;
          const cleaned = stripNulCharacters(extractExcelCellText(cell.value));
          rowMap.set(col, cleaned);
          if (col > maxCol) maxCol = col;
          sheetCharEstimate += cleaned.length + 3;
        });
        if (maxCol > 0) {
          const values: string[] = [];
          for (let col = 1; col <= maxCol; col++) {
            values.push(rowMap.get(col) ?? "");
          }
          rows.push(values);
        }
      });

      if (rows.length > 0) {
        const colWidth = Math.min(
          XLSX_MAX_COLS,
          rows.reduce((max, r) => Math.max(max, r.length), 0)
        );
        const tableLines: string[] = [`### Sheet: ${worksheet.name}`];
        const headers = Array.from({ length: colWidth }, (_, idx) => rows[0][idx] ?? "");
        tableLines.push(`| ${headers.join(" | ")} |`);
        tableLines.push(`| ${headers.map(() => "---").join(" | ")} |`);

        for (let i = 1; i < rows.length; i++) {
          const rowData = rows[i];
          const padded = headers.map((_, idx) => rowData[idx] ?? "");
          tableLines.push(`| ${padded.join(" | ")} |`);
        }
        const tableText = tableLines.join("\n");
        sheetTables.push(tableText);
        accumulatedChars += tableText.length + 2;
      }
    });

    const fullText = sheetTables.join("\n\n");
    if (!fullText) return null;
    return fullText.length > maxChars ? fullText.slice(0, maxChars) : fullText;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown";
    parserLogger.warn(`parseXlsxWithExcelJs failed: ${msg}`);
    return null;
  }
}

/**
 * Extract clean plain text from PDF using pdf-parse v2 (with page cap, timeout & destroy).
 */
export async function parsePdfSafely(
  bytes: Uint8Array,
  maxChars: number = DEFAULT_MAX_CHARS
): Promise<string | null> {
  let parser: { destroy?: () => Promise<void> } | null = null;
  try {
    const pdfParseModule = (await import("pdf-parse")) as unknown as Record<string, unknown>;
    type PDFParserInstance = {
      getText: (opts?: { first?: number }) => Promise<{ text?: string }>;
      destroy?: () => Promise<void>;
    };
    type PDFParserConstructor = new (opts: { data: Buffer }) => PDFParserInstance;

    const PDFParseClass = (pdfParseModule.PDFParse || pdfParseModule.default) as
      | PDFParserConstructor
      | undefined;
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);

    if (typeof PDFParseClass === "function" && PDFParseClass.prototype?.getText) {
      const instance = new PDFParseClass({ data: buffer });
      parser = instance;
      const result = await withParserTimeout(instance.getText({ first: 200 }), "PDF parse");
      let text = stripNulCharacters(result?.text || "");
      if (text.length > maxChars) {
        text = text.slice(0, maxChars);
      }
      return text.length > 0 && !isBinaryCorruptText(text) ? text : null;
    }

    // Fallback if pdf-parse exported as callable function (v1 legacy compat)
    const legacyFn = (pdfParseModule.default || pdfParseModule) as unknown;
    if (typeof legacyFn === "function") {
      const result = await withParserTimeout(
        (legacyFn as (buf: Buffer, opts?: { max?: number }) => Promise<{ text?: string }>)(buffer, {
          max: 200,
        }),
        "PDF parse"
      );
      let text = stripNulCharacters(result?.text || "");
      if (text.length > maxChars) {
        text = text.slice(0, maxChars);
      }
      return text.length > 0 && !isBinaryCorruptText(text) ? text : null;
    }

    return null;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown";
    parserLogger.warn(`parsePdfSafely failed: ${msg}`);
    return null;
  } finally {
    if (parser && typeof parser.destroy === "function") {
      try {
        await parser.destroy();
      } catch {
        /* ignore parser cleanup error */
      }
    }
  }
}

/**
 * Routes raw file bytes to appropriate parser by MIME or extension.
 */
export async function extractDocumentText(
  bytes: Uint8Array,
  mimeType: string,
  filename: string,
  maxChars: number = DEFAULT_MAX_CHARS
): Promise<string | null> {
  const mime = (mimeType || "").toLowerCase();
  const ext = (filename || "").toLowerCase().split(".").pop() || "";

  // Reject legacy OLE2 formats immediately (doc, xls, ppt)
  if (isOle2Binary(bytes) || ["doc", "xls", "ppt"].includes(ext)) {
    parserLogger.info(`Legacy binary format rejected for text extraction: .${ext}`);
    return null;
  }

  // 1. PDF
  if (mime === "application/pdf" || ext === "pdf") {
    return parsePdfSafely(bytes, maxChars);
  }

  // 2. DOCX
  if (
    ext === "docx" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return parseDocxWithMammoth(bytes, maxChars);
  }

  // 3. XLSX
  if (
    ext === "xlsx" ||
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    return parseXlsxWithExcelJs(bytes, maxChars);
  }

  // 4. Other text-based formats (CSV, JSON, Markdown, Code)
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const text = decoder.decode(bytes);
    return sanitizeExtractedText(text.length > maxChars ? text.slice(0, maxChars) : text);
  } catch {
    // Non UTF-8 binary file
    return null;
  }
}
