import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { createThinkTagStreamSplitter, stripThinkTags } from "./thinkTags";

const adversarialTextArb = fc
  .array(
    fc.oneof(
      fc.constantFrom(
        "<think>",
        "</think>",
        "<thi",
        "nk>",
        "</thi",
        "<",
        ">",
        "/",
        "t",
        "h",
        "i",
        "n",
        "k",
        " ",
        "\n",
        "α",
        "🚀"
      ),
      fc.string({ unit: "binary", maxLength: 5 })
    ),
    { maxLength: 24 }
  )
  .map((parts) => parts.join(""));

describe("thinkTags property invariants", () => {
  it("produces identical thinking and content across arbitrary chunk partitions (including empty chunks)", async () => {
    await fc.assert(
      fc.property(
        adversarialTextArb,
        fc.array(fc.nat({ max: 120 }), { maxLength: 20 }),
        (fullText, rawPoints) => {
          const single = createThinkTagStreamSplitter();
          const sPush = single.push(fullText);
          const sFlush = single.flush();
          const expectedThinking = sPush.thinking + sFlush.thinking;
          const expectedContent = sPush.content + sFlush.content;

          const cuts = rawPoints
            .map((p) => (fullText.length === 0 ? 0 : p % (fullText.length + 1)))
            .sort((a, b) => a - b);

          const chunks: string[] = [];
          let prev = 0;
          for (const cut of cuts) {
            chunks.push(fullText.slice(prev, cut));
            prev = cut;
          }
          chunks.push(fullText.slice(prev));

          const multi = createThinkTagStreamSplitter();
          let actualThinking = "";
          let actualContent = "";
          for (const chunk of chunks) {
            const out = multi.push(chunk);
            actualThinking += out.thinking;
            actualContent += out.content;
          }
          const mFlush = multi.flush();
          actualThinking += mFlush.thinking;
          actualContent += mFlush.content;

          expect(actualThinking).toBe(expectedThinking);
          expect(actualContent).toBe(expectedContent);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("stripThinkTags leaves no <think> or </think> residue, trims, shrinks, and is idempotent", async () => {
    await fc.assert(
      fc.property(adversarialTextArb, (input) => {
        const out = stripThinkTags(input);
        expect(out).not.toContain("<think>");
        expect(out).not.toContain("</think>");
        expect(out).toBe(out.trim());
        expect(out.length).toBeLessThanOrEqual(input.length);
        expect(stripThinkTags(out)).toBe(out);
      }),
      { numRuns: 100 }
    );
  });
});
