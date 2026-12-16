import { describe, expect, it } from "vitest";
import { parseCharacterCardsFromMarkdown } from "./characterParser";
import { MAX_CHARACTER_CARDS } from "./types";

describe("parseCharacterCardsFromMarkdown", () => {
  it("preserves hyphenated names and unspaced dashes while splitting spaced dashes and colons (TC-07)", () => {
    const markdown = [
      "### Spider-Man — Superhero",
      "Nhanh nhẹn, thông minh",
      "",
      "### Jean-Luc Picard: Starfleet Captain",
      "Điềm tĩnh",
      "",
      "### T-800",
      "**Vai trò**: vệ sĩ",
      "Bền bỉ",
      "",
      "### Linh—Kiếm khách",
      "Lạnh lùng",
    ].join("\n");

    const cards = parseCharacterCardsFromMarkdown(markdown);

    expect(cards).toHaveLength(4);
    expect(cards[0]).toMatchObject({
      name: "Spider-Man",
      role: "Superhero",
      traits: "Nhanh nhẹn, thông minh",
      visibleToAI: true,
    });
    expect(cards[1]).toMatchObject({
      name: "Jean-Luc Picard",
      role: "Starfleet Captain",
      traits: "Điềm tĩnh",
      visibleToAI: true,
    });
    expect(cards[2]).toMatchObject({
      name: "T-800",
      role: "vệ sĩ",
      traits: "Bền bỉ",
      visibleToAI: true,
    });
    expect(cards[3]).toMatchObject({
      name: "Linh—Kiếm khách",
      role: "",
      traits: "Lạnh lùng",
      visibleToAI: true,
    });
  });

  it("extracts parenthetical role and respects MAX_CHARACTER_CARDS budget", () => {
    const blocks = Array.from(
      { length: 10 },
      (_, idx) => `### Hero ${idx + 1} (Scout)\nTrait ${idx + 1}`
    );
    const cards = parseCharacterCardsFromMarkdown(blocks.join("\n\n"), MAX_CHARACTER_CARDS - 3);

    expect(cards).toHaveLength(3);
    expect(cards[0]).toMatchObject({
      name: "Hero 1",
      role: "Scout",
      traits: "Trait 1",
      visibleToAI: true,
    });
  });

  it("returns empty array for blank markdown or when existingCount reaches MAX_CHARACTER_CARDS", () => {
    expect(parseCharacterCardsFromMarkdown("   ")).toEqual([]);
    expect(parseCharacterCardsFromMarkdown("### Hero\nBrave", MAX_CHARACTER_CARDS)).toEqual([]);
  });

  it("TC-P2-08 & NP-P2-08 (characterParser): parses fenced h4/numbered bold profiles with appearance & secret, and handles truncated JSON safely", () => {
    const output = [
      "```markdown",
      "#### Nhân vật",
      "Chủ chốt trong Hồi 1",
      "",
      "1. **Linh (Thám tử)**",
      "**Ngoại hình**: Áo khoác xám, vết sẹo nhỏ dưới mắt",
      "**Bí mật**: Từng mất tích 3 năm trước",
      "**Tính cách**: Lạnh lùng nhưng tinh tế",
      "```",
    ].join("\n");

    const cards = parseCharacterCardsFromMarkdown(output);
    expect(cards.some((c) => c.name === "Linh")).toBe(true);
    const linh = cards.find((c) => c.name === "Linh")!;
    expect(linh.role).toBe("Thám tử");
    expect(linh.appearance).toBe("Áo khoác xám, vết sẹo nhỏ dưới mắt");
    expect(linh.secret).toBe("Từng mất tích 3 năm trước");
    expect(linh.traits).toBe("Lạnh lùng nhưng tinh tế");

    expect(parseCharacterCardsFromMarkdown('[{"name": "Broken"')).toEqual([]);
  });
});
