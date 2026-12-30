import { AppError, ValidationError } from "@/lib/utils/errors";

const PAYLOAD_TOO_LARGE_STATUS = 413;
const PAYLOAD_TOO_LARGE_CODE = "PAYLOAD_TOO_LARGE";

/**
 * Reads and parses a JSON request body while enforcing a hard byte limit on the
 * actual stream payload (preventing `Transfer-Encoding: chunked` bypasses).
 *
 * Throws `AppError` (413, `PAYLOAD_TOO_LARGE`) when payload exceeds `maxBytes`,
 * and `ValidationError` (400, `VALIDATION_ERROR`) on empty or invalid JSON.
 */
export async function readBoundedJsonBody(req: Request, maxBytes: number): Promise<unknown> {
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new RangeError("maxBytes must be a positive finite number");
  }

  const rawContentLength = req.headers.get("content-length");
  if (rawContentLength !== null) {
    const trimmed = rawContentLength.trim();
    if (trimmed !== "") {
      const parsedLength = Number(trimmed);
      if (Number.isFinite(parsedLength) && parsedLength > 0 && parsedLength > maxBytes) {
        throw new AppError("Payload too large", PAYLOAD_TOO_LARGE_STATUS, PAYLOAD_TOO_LARGE_CODE);
      }
    }
  }

  let rawText: string;
  if (req.body !== null) {
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value === undefined) continue;

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new AppError("Payload too large", PAYLOAD_TOO_LARGE_STATUS, PAYLOAD_TOO_LARGE_CODE);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    rawText = Buffer.concat(chunks, totalBytes).toString("utf8");
  } else {
    rawText = await req.text();
    if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
      throw new AppError("Payload too large", PAYLOAD_TOO_LARGE_STATUS, PAYLOAD_TOO_LARGE_CODE);
    }
  }

  if (rawText.trim() === "") {
    throw new ValidationError("Invalid JSON body");
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new ValidationError("Invalid JSON body");
  }
}
