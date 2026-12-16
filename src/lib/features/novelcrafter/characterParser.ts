// /lib/features/novelcrafter/characterParser.ts
// Parses Markdown (headings / numbered lists) or JSON character profiles into structured StoryBibleCharacterCard items

import { MAX_CHARACTER_CARDS, type StoryBibleCharacterCard } from "./types";

const CHARACTER_BLOCK_HEADER_REGEX =
  /(?:^|\n)(?:#{2,4}\s+([^\n]+)|(?:\d+\.|[-*])\s+\*\*([^\n*]+)\*\*)\r?\n/g;

function stripCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const opened = trimmed.replace(/^```[a-zA-Z0-9_-]*[ \t]*\r?\n/, "");
  return opened !== trimmed ? opened.replace(/\r?\n```[ \t]*$/, "").trim() : trimmed;
}

function splitNameAndRole(rawHeader: string): { name: string; role: string } {
  const cleanHeader = rawHeader.replace(/^\*\*|\*\*$/g, "").trim();
  const parenMatch = cleanHeader.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    return { name: parenMatch[1].trim(), role: parenMatch[2].trim() };
  }
  const dashMatch = cleanHeader.match(/^(.+?)(?:\s+[—–-]\s+|\s*:\s*)(.+)$/);
  if (dashMatch) {
    return { name: dashMatch[1].trim(), role: dashMatch[2].trim() };
  }
  return { name: cleanHeader, role: "" };
}

function tryParseCharactersJson(
  cleanedText: string,
  remainingSlots: number
): StoryBibleCharacterCard[] | null {
  if (!/^[[{]/.test(cleanedText)) return null;
  try {
    const parsed: unknown = JSON.parse(cleanedText);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as { characters?: unknown }).characters)
        ? (parsed as { characters: unknown[] }).characters
        : [];
    const cards: StoryBibleCharacterCard[] = [];
    for (let i = 0; i < list.length && cards.length < remainingSlots; i += 1) {
      const entry = list[i];
      if (!entry || typeof entry !== "object") continue;
      const rec = entry as Record<string, unknown>;
      const rawName = typeof rec.name === "string" ? rec.name.trim() : "";
      if (!rawName) continue;
      cards.push({
        id: `char-${Date.now()}-${i + 1}`,
        name: rawName.slice(0, 150),
        role: typeof rec.role === "string" ? rec.role.trim().slice(0, 150) : "",
        traits: typeof rec.traits === "string" ? rec.traits.trim().slice(0, 4_000) : "",
        ...(typeof rec.appearance === "string" && rec.appearance.trim()
          ? { appearance: rec.appearance.trim().slice(0, 2_000) }
          : {}),
        ...(typeof rec.relationships === "string" && rec.relationships.trim()
          ? { relationships: rec.relationships.trim().slice(0, 2_000) }
          : {}),
        ...(typeof rec.secret === "string" && rec.secret.trim()
          ? { secret: rec.secret.trim().slice(0, 2_000) }
          : {}),
        visibleToAI: true,
      });
    }
    return cards;
  } catch {
    return [];
  }
}

export function parseCharacterCardsFromMarkdown(
  markdown: string,
  existingCount = 0
): StoryBibleCharacterCard[] {
  const cleaned = stripCodeFences(markdown);
  if (!cleaned) return [];

  const remainingSlots = Math.max(0, MAX_CHARACTER_CARDS - existingCount);
  if (remainingSlots === 0) return [];

  const jsonResult = tryParseCharactersJson(cleaned, remainingSlots);
  if (jsonResult !== null) return jsonResult;

  const matches = Array.from(cleaned.matchAll(CHARACTER_BLOCK_HEADER_REGEX));
  if (matches.length === 0) return [];

  const cards: StoryBibleCharacterCard[] = [];
  for (let i = 0; i < matches.length && cards.length < remainingSlots; i += 1) {
    const match = matches[i];
    const rawHeader = (match[1] || match[2] || "").replace(/^\*\*|\*\*$/g, "").trim();
    if (!rawHeader) continue;
    if (
      match[1] &&
      /^(?:nhân vật|characters?|dàn nhân vật)$/i.test(rawHeader) &&
      matches.length > 1
    ) {
      continue;
    }

    const startIdx = (match.index ?? 0) + match[0].length;
    const endIdx =
      i + 1 < matches.length ? (matches[i + 1].index ?? cleaned.length) : cleaned.length;
    const body = cleaned.slice(startIdx, endIdx).trim();

    let { name, role } = splitNameAndRole(rawHeader);
    name = name.slice(0, 150);

    let appearance = "";
    let relationships = "";
    let secret = "";
    const remainingLines: string[] = [];

    for (const line of body.split(/\r?\n/)) {
      const labeled = line.match(
        /^\s*(?:[-*•]\s*)?\*\*([^*]+?)\*\*\s*:\s*(.+)$|^\s*(?:[-*•]\s*)?\*\*([^*]+?):\*\*\s*(.+)$/i
      );
      if (labeled) {
        const key = (labeled[1] || labeled[3] || "").trim().toLowerCase();
        const val = (labeled[2] || labeled[4] || "").trim();
        if (key === "role" || key === "vai trò") {
          if (!role) role = val;
          continue;
        }
        if (key === "ngoại hình" || key === "appearance") {
          appearance = val;
          continue;
        }
        if (key === "bí mật" || key === "secret" || key === "secrets") {
          secret = val;
          continue;
        }
        if (key === "quan hệ" || key === "mối quan hệ" || key === "relationships") {
          relationships = val;
          continue;
        }
        if (key === "tính cách" || key === "traits") {
          remainingLines.push(val);
          continue;
        }
      }
      remainingLines.push(line);
    }

    const traits = remainingLines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    cards.push({
      id: `char-${Date.now()}-${i + 1}`,
      name,
      role: role.slice(0, 150),
      traits: traits.slice(0, 4_000),
      ...(appearance ? { appearance: appearance.slice(0, 2_000) } : {}),
      ...(relationships ? { relationships: relationships.slice(0, 2_000) } : {}),
      ...(secret ? { secret: secret.slice(0, 2_000) } : {}),
      visibleToAI: true,
    });
  }

  return cards;
}
