// /lib/features/novelcrafter/openingsParser.ts
// Parses AI-generated 3 Chapter Openings into distinct History Cards cleanly across Markdown variants

export interface ParsedOpeningOption {
  label: string;
  content: string;
}

const OPENING_DELIMITERS =
  /(?:^|\n)[ \t]*(?:===+[ \t]*(?:\*\*)?OPENING[ \t]*(\d+)(?:\*\*)?[ \t]*(?:[:\-–—][ \t]*([^=\n]+?))?(?:\*\*)?[ \t]*===+|(?:#{2,4}[ \t]+)?\*\*(?:Opening|Mở đầu|Phương án)[ \t]*(\d+)(?:[:\-–—][ \t]*([^\n*]*))?\*\*[ \t]*(?:[:\-–—][ \t]*)?([^\n]*)?|#{2,4}[ \t]+(?:Opening|Mở đầu|Phương án)[ \t]*(\d+)[ \t]*(?:[:\-–—][ \t]*([^\n]+?))?|(?:Opening|Mở đầu|Phương án)[ \t]*(\d+)[ \t]*:[ \t]*([^\n]*)?)[ \t]*(?:\n|$)/gi;

function stripCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const opened = trimmed.replace(/^```[a-zA-Z0-9_-]*[ \t]*\r?\n/, "");
  return opened !== trimmed ? opened.replace(/\r?\n```[ \t]*$/, "").trim() : trimmed;
}

function cleanOpeningContent(raw: string): string {
  return raw
    .replace(/^(?:[ \t]*---+[ \t]*\r?\n)+/, "")
    .replace(/(?:\r?\n[ \t]*---+[ \t]*)+$/, "")
    .trim();
}

export function parseThreeOpenings(rawOutput: string): ParsedOpeningOption[] {
  const cleaned = cleanOpeningContent(stripCodeFences(rawOutput));
  if (!cleaned) return [];

  const matches = Array.from(cleaned.matchAll(OPENING_DELIMITERS));
  if (matches.length < 2) {
    return [{ label: "Opening 1", content: cleaned }];
  }

  const results: ParsedOpeningOption[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const startIdx = (match.index ?? 0) + match[0].length;
    const endIdx =
      i + 1 < matches.length ? (matches[i + 1].index ?? cleaned.length) : cleaned.length;
    const num = match[1] || match[3] || match[6] || match[8] || String(i + 1);
    const rawSub = match[2] || match[4] || match[5] || match[7] || match[9] || "";
    const subtitle = rawSub
      .replace(/^\*\*|\*\*$/g, "")
      .replace(/^[:\-–—]\s*/, "")
      .trim();
    const content = cleanOpeningContent(cleaned.slice(startIdx, endIdx));
    if (content) {
      results.push({
        label: subtitle ? `Opening ${num}: ${subtitle}` : `Opening ${num}`,
        content,
      });
    }
  }

  return results.length > 0 ? results.slice(0, 3) : [{ label: "Opening 1", content: cleaned }];
}
