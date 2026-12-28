import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { composeSystemPromptWithBudget } from "./systemPromptBudget";

const LONE_HIGH_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/;
const LONE_LOW_SURROGATE = /(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

const RESERVED_TAGS = [
  "<task_instructions>",
  "</task_instructions>",
  "<style_preferences>",
  "</style_preferences>",
] as const;

const unicodeWithEmojiArb = fc
  .array(
    fc.oneof(
      fc.string({ unit: "binary", maxLength: 6 }),
      fc.constantFrom("🚀", "𝄞", "🔥", "👨‍👩‍👧‍👦", "Tiếng Việt", "\n")
    ),
    { maxLength: 20 }
  )
  .map((parts) => parts.join(""));

const safeUnicodeArb = unicodeWithEmojiArb.filter((s) =>
  RESERVED_TAGS.every((tag) => !s.includes(tag))
);

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = haystack.indexOf(needle, idx)) !== -1) {
    count += 1;
    idx += needle.length;
  }
  return count;
}

describe("systemPromptBudget property invariants", () => {
  it("never exceeds maxChars and never tears UTF-16 surrogate pairs", async () => {
    await fc.assert(
      fc.property(
        unicodeWithEmojiArb,
        unicodeWithEmojiArb,
        fc.integer({ min: 0, max: 2500 }),
        (gemPrompt, personaPrompt, maxChars) => {
          const result = composeSystemPromptWithBudget({ gemPrompt, personaPrompt, maxChars });

          expect(result.finalChars).toBe(result.sysPrompt.length);
          expect(result.finalChars).toBeLessThanOrEqual(maxChars);
          expect(LONE_HIGH_SURROGATE.test(result.sysPrompt)).toBe(false);
          expect(LONE_LOW_SURROGATE.test(result.sysPrompt)).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("keeps reserved XML tags balanced and prioritizes GEM over Persona", async () => {
    await fc.assert(
      fc.property(
        safeUnicodeArb,
        safeUnicodeArb,
        fc.integer({ min: 0, max: 2500 }),
        (gemPrompt, personaPrompt, maxChars) => {
          const result = composeSystemPromptWithBudget({ gemPrompt, personaPrompt, maxChars });
          const { sysPrompt } = result;

          const taskOpens = countOccurrences(sysPrompt, "<task_instructions>");
          const taskCloses = countOccurrences(sysPrompt, "</task_instructions>");
          const styleOpens = countOccurrences(sysPrompt, "<style_preferences>");
          const styleCloses = countOccurrences(sysPrompt, "</style_preferences>");

          expect(taskOpens).toBe(taskCloses);
          expect(styleOpens).toBe(styleCloses);
          expect(taskOpens).toBeLessThanOrEqual(1);
          expect(styleOpens).toBeLessThanOrEqual(1);

          if (gemPrompt && personaPrompt) {
            const fullTaskBlock = `<task_instructions>\n${gemPrompt}\n</task_instructions>`;
            if (!result.personaDropped) {
              expect(sysPrompt.startsWith(fullTaskBlock)).toBe(true);
            }
            if (sysPrompt.includes("<style_preferences>")) {
              expect(result.personaDropped).toBe(false);
              expect(sysPrompt.startsWith(fullTaskBlock)).toBe(true);
            }
            if (fullTaskBlock.length > maxChars) {
              expect(result.personaDropped).toBe(true);
              expect(result.truncatedTarget).toBe("both");
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
