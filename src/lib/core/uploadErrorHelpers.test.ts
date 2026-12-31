import { describe, expect, it } from "vitest";
import { UPLOAD_ABORTED_SENTINEL, extractUploadErrorMessage } from "./uploadErrorHelpers";

describe("uploadErrorHelpers (D5-F02)", () => {
  it("exports stable abort sentinel and extracts string/nested/top-level messages", () => {
    expect(UPLOAD_ABORTED_SENTINEL).toBe("__UPLOAD_ABORTED__");
    expect(extractUploadErrorMessage(JSON.stringify({ error: "Too big" }), "fb")).toBe("Too big");
    expect(
      extractUploadErrorMessage(
        JSON.stringify({ error: { code: "E", message: "Nested err" } }),
        "fb"
      )
    ).toBe("Nested err");
    expect(extractUploadErrorMessage(JSON.stringify({ message: "Top msg" }), "fb")).toBe("Top msg");
  });

  it("returns fallback for empty, non-JSON, or unstructured payloads", () => {
    expect(extractUploadErrorMessage("", "fb")).toBe("fb");
    expect(extractUploadErrorMessage("<html>500</html>", "fb")).toBe("fb");
    expect(extractUploadErrorMessage(JSON.stringify({ error: {} }), "fb")).toBe("fb");
  });
});
