// src/lib/core/uploadErrorHelpers.ts
// Shared upload abort sentinel and JSON/text error extractor (D5-F02).

export const UPLOAD_ABORTED_SENTINEL = "__UPLOAD_ABORTED__";

/**
 * Safely extracts a human-readable error message from a server JSON or text response.
 * Never produces "[object Object]" for structured `{ error: { code, message } }` payloads.
 */
export function extractUploadErrorMessage(responseText: string, fallback: string): string {
  if (!responseText || typeof responseText !== "string") return fallback;
  try {
    const body: unknown = JSON.parse(responseText);
    if (typeof body === "object" && body !== null) {
      const record = body as { error?: unknown; message?: unknown };
      if (typeof record.error === "string" && record.error.trim()) {
        return record.error.trim();
      }
      if (typeof record.error === "object" && record.error !== null) {
        const nestedMsg = (record.error as { message?: unknown }).message;
        if (typeof nestedMsg === "string" && nestedMsg.trim()) {
          return nestedMsg.trim();
        }
      }
      if (typeof record.message === "string" && record.message.trim()) {
        return record.message.trim();
      }
    }
  } catch {
    // Non-JSON response body
  }
  return fallback;
}
