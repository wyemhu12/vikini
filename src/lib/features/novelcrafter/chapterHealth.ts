// /lib/features/novelcrafter/chapterHealth.ts
// Deterministic local prose health scoring (AI-slop cliché scan, dialogue ratio, repeated openers).

import { countChapterWords } from "./draftReconciler";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";

export interface ClicheMatch {
  phrase: string;
  count: number;
}

export type ChapterHealthLevel = "strong" | "fair" | "needs_polish";

export interface ChapterHealthReport {
  wordCount: number;
  score: number | null;
  level: ChapterHealthLevel | null;
  clicheCount: number;
  clicheMatches: ClicheMatch[];
  dialoguePct: number;
  repeatedOpenersCount: number;
  cjkLeakCount: number;
  cjkLeakSamples: string[];
}

const CJK_IDEOGRAPH_RUN_RE = /[\u4e00-\u9fff\u3400-\u4dbf]+/g;
const LETTER_RE = /\p{L}/gu;
const LATIN_LETTER_RE = /\p{Script=Latin}/gu;
const MAX_CJK_SAMPLES = 5;

function detectCjkLeaks(cleanProse: string): { cjkLeakCount: number; cjkLeakSamples: string[] } {
  const matches = [...cleanProse.matchAll(CJK_IDEOGRAPH_RUN_RE)];
  if (matches.length === 0) return { cjkLeakCount: 0, cjkLeakSamples: [] };

  const totalLetters = cleanProse.match(LETTER_RE)?.length ?? 0;
  const latinLetters = cleanProse.match(LATIN_LETTER_RE)?.length ?? 0;
  const cjkChars = matches.reduce((sum, m) => sum + m[0].length, 0);

  // Guard against false positives on intentional Chinese/Japanese/mixed-CJK manuscripts.
  if (totalLetters === 0 || latinLetters / totalLetters < 0.5 || cjkChars / totalLetters >= 0.2) {
    return { cjkLeakCount: 0, cjkLeakSamples: [] };
  }

  const samples: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    if (samples.length >= MAX_CJK_SAMPLES) break;
    const idx = m.index ?? 0;
    const start = Math.max(0, idx - 10);
    const end = Math.min(cleanProse.length, idx + m[0].length + 10);
    const body = cleanProse.slice(start, end).replace(/\s+/g, " ").trim();
    const snippet = `${start > 0 ? "…" : ""}${body}${end < cleanProse.length ? "…" : ""}`;
    if (!seen.has(snippet)) {
      seen.add(snippet);
      samples.push(snippet);
    }
  }
  return { cjkLeakCount: matches.length, cjkLeakSamples: samples };
}

const AI_SLOP_PHRASES: readonly string[] = [
  "tim đập thình thịch",
  "một cảm giác kỳ lạ",
  "ánh mắt sắc bén",
  "một nụ cười bí ẩn",
  "khẽ mỉm cười đầy ẩn ý",
  "bỗng nhiên cảm thấy",
  "dường như có điều gì đó",
  "không khí trở nên căng thẳng",
  "một luồng lạnh chạy dọc sống lưng",
  "thở dài một tiếng",
  "a shiver ran down",
  "heart pounded wildly",
  "let out a breath she didn't know",
  "let out a breath he didn't know",
  "a testament to",
  "eyes flashed",
  "pregnant pause",
  "couldn't help but",
  "sent chills down",
  "air grew thick",
];

function countPhraseOccurrences(haystackLower: string, phraseLower: string): number {
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystackLower.indexOf(phraseLower, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + phraseLower.length;
  }
  return count;
}

export function analyzeChapterHealth(prose: string): ChapterHealthReport {
  const cleanProse = stripInlineBeatBlocks(prose || "").trim();
  const wordCount = countChapterWords(cleanProse);
  const { cjkLeakCount, cjkLeakSamples } = detectCjkLeaks(cleanProse);

  if (wordCount < 40) {
    return {
      wordCount,
      score: null,
      level: null,
      clicheCount: 0,
      clicheMatches: [],
      dialoguePct: 0,
      repeatedOpenersCount: 0,
      cjkLeakCount,
      cjkLeakSamples,
    };
  }

  const lower = cleanProse.toLowerCase();
  const clicheMatches: ClicheMatch[] = [];
  let clicheCount = 0;
  for (const phrase of AI_SLOP_PHRASES) {
    const found = countPhraseOccurrences(lower, phrase);
    if (found > 0) {
      clicheMatches.push({ phrase, count: found });
      clicheCount += found;
    }
  }
  clicheMatches.sort((a, b) => b.count - a.count);

  const paragraphs = cleanProse
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  let dialogueParagraphs = 0;
  let repeatedOpenersCount = 0;
  let prevOpener = "";

  for (const para of paragraphs) {
    if (/[“"”]|^[—–-]\s+/.test(para)) {
      dialogueParagraphs += 1;
    }
    const words = para.toLowerCase().split(/\s+/).filter(Boolean);
    const opener = words.slice(0, 2).join(" ");
    if (opener && opener === prevOpener) {
      repeatedOpenersCount += 1;
    }
    prevOpener = opener;
  }

  const dialoguePct =
    paragraphs.length > 0 ? Math.round((dialogueParagraphs / paragraphs.length) * 100) : 0;

  let score = 92;
  score -= Math.min(36, clicheCount * 7);
  score -= Math.min(18, repeatedOpenersCount * 5);
  score -= Math.min(25, cjkLeakCount * 6);
  if (wordCount >= 400 && dialoguePct === 0) {
    score -= 6;
  }
  if (dialoguePct >= 15 && dialoguePct <= 60 && clicheCount === 0 && cjkLeakCount === 0) {
    score += 4;
  }
  score = Math.min(100, Math.max(20, score));

  const level: ChapterHealthLevel = score >= 82 ? "strong" : score >= 62 ? "fair" : "needs_polish";

  return {
    wordCount,
    score,
    level,
    clicheCount,
    clicheMatches: clicheMatches.slice(0, 5),
    dialoguePct,
    repeatedOpenersCount,
    cjkLeakCount,
    cjkLeakSamples,
  };
}
