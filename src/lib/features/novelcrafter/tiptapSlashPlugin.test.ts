import { describe, expect, it } from "vitest";
import { detectSlashTrigger, filterSlashCommands } from "./tiptapSlashPlugin";

describe("tiptapSlashPlugin (TC-P3-06)", () => {
  it("triggers on / at start of line or after whitespace, never mid-word", () => {
    expect(detectSlashTrigger("/")).toEqual({ query: "", triggerOffset: 0 });
    expect(detectSlashTrigger("/beat")).toEqual({ query: "beat", triggerOffset: 0 });
    expect(detectSlashTrigger("Đoạn đầu /h1")).toEqual({ query: "h1", triggerOffset: 9 });
    expect(detectSlashTrigger("anh/em")).toBeNull();
    expect(detectSlashTrigger("https://example.com")).toBeNull();
  });

  it("filters slash commands by query and returns full list on empty query", () => {
    expect(filterSlashCommands("")).toHaveLength(5);
    expect(filterSlashCommands("bea").map((c) => c.id)).toEqual(["beat"]);
    expect(filterSlashCommands("ngắt").map((c) => c.id)).toEqual(["break"]);
    expect(filterSlashCommands("zzz")).toEqual([]);
  });
});
