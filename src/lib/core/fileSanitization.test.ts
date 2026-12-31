import { describe, expect, it } from "vitest";
import { sanitizeFilename } from "./fileSanitization";

describe("fileSanitization (D5-F02)", () => {
  it("collapses separators, strips control chars, clamps length, and falls back to 'file'", () => {
    expect(sanitizeFilename("dir/sub\\doc\x00.pdf")).toBe("dir_sub_doc.pdf");
    expect(sanitizeFilename("a".repeat(250))).toHaveLength(200);
    expect(sanitizeFilename("")).toBe("file");
    expect(sanitizeFilename(null)).toBe("file");
    expect(sanitizeFilename("\x00\x01")).toBe("file");
  });
});
