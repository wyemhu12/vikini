// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { readBoundedJsonBody } from "./requestBody";

function makeChunkedRequest(
  chunks: Uint8Array[],
  headers: Record<string, string> = {},
  onCancel?: () => void
): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
    cancel() {
      onCancel?.();
    },
  });

  // Use a minimal Request-compatible object so Node/undici does not strip spoofed Content-Length
  // or swallow ReadableStream cancel() semantics during unit tests.
  return {
    headers: new Headers({ "content-type": "application/json", ...headers }),
    body: stream,
    text: async () => Buffer.concat(chunks).toString("utf8"),
  } as unknown as Request;
}

describe("readBoundedJsonBody", () => {
  it("parses valid JSON within maxBytes", async () => {
    const req = new Request("http://localhost/api/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hello: "world", count: 3 }),
    });

    await expect(readBoundedJsonBody(req, 1024)).resolves.toEqual({ hello: "world", count: 3 });
  });

  it("parses chunked stream without Content-Length when total bytes <= maxBytes", async () => {
    const encoded = new TextEncoder().encode(JSON.stringify({ ok: true }));
    const req = makeChunkedRequest([encoded.subarray(0, 5), encoded.subarray(5)]);

    await expect(readBoundedJsonBody(req, encoded.byteLength)).resolves.toEqual({ ok: true });
  });

  it("cancels reader early and throws 413 PAYLOAD_TOO_LARGE when chunked stream exceeds maxBytes", async () => {
    const onCancel = vi.fn();
    let idx = 0;
    const parts = [new Uint8Array(20).fill(97), new Uint8Array(20).fill(97)];
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (idx < parts.length) {
          controller.enqueue(parts[idx++]!);
        }
        // Intentionally leave stream open so reader.cancel() invokes underlying cancel()
      },
      cancel() {
        onCancel();
      },
    });
    const req = {
      headers: new Headers({ "content-type": "application/json" }),
      body: stream,
      text: async () => "",
    } as unknown as Request;

    await expect(readBoundedJsonBody(req, 32)).rejects.toMatchObject({
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("rejects immediately when Content-Length header exceeds maxBytes", async () => {
    const req = {
      headers: new Headers({ "content-type": "application/json", "content-length": "9999" }),
      body: null,
      text: async () => JSON.stringify({ a: 1 }),
    } as unknown as Request;

    await expect(readBoundedJsonBody(req, 100)).rejects.toBeInstanceOf(AppError);
    await expect(readBoundedJsonBody(req, 100)).rejects.toMatchObject({
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
  });

  it("ignores negative and NaN Content-Length headers and still enforces stream byte cap", async () => {
    const validBytes = new TextEncoder().encode(JSON.stringify({ msg: "ok" }));
    const reqNeg = makeChunkedRequest([validBytes], { "content-length": "-5" });
    await expect(readBoundedJsonBody(reqNeg, 64)).resolves.toEqual({ msg: "ok" });

    const reqNaN = makeChunkedRequest([validBytes], { "content-length": "not-a-number" });
    await expect(readBoundedJsonBody(reqNaN, 64)).resolves.toEqual({ msg: "ok" });

    const bigBytes = new Uint8Array(100).fill(98);
    const reqSpoof = makeChunkedRequest([bigBytes], { "content-length": "-1" });
    await expect(readBoundedJsonBody(reqSpoof, 32)).rejects.toMatchObject({
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
  });

  it("decodes multibyte UTF-8 (Vietnamese and emoji) split across chunk boundaries cleanly", async () => {
    const payload = JSON.stringify({ text: "Xin chào Vikini 🚀🎉 tiếng Việt đầy đủ" });
    const bytes = new TextEncoder().encode(payload);
    // Split at every 3 bytes so multi-byte sequences break across chunks
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < bytes.byteLength; i += 3) {
      chunks.push(bytes.subarray(i, Math.min(i + 3, bytes.byteLength)));
    }
    const req = makeChunkedRequest(chunks);

    await expect(readBoundedJsonBody(req, bytes.byteLength + 10)).resolves.toEqual({
      text: "Xin chào Vikini 🚀🎉 tiếng Việt đầy đủ",
    });
  });

  it("supports req.body === null fallback and enforces UTF-8 byte limit", async () => {
    const fakeReq = {
      headers: new Headers(),
      body: null,
      text: async () => JSON.stringify({ text: "Chào" }),
    } as unknown as Request;

    await expect(readBoundedJsonBody(fakeReq, 100)).resolves.toEqual({ text: "Chào" });
    await expect(readBoundedJsonBody(fakeReq, 5)).rejects.toMatchObject({
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
  });

  it("throws ValidationError (400) for empty or malformed JSON bodies", async () => {
    const emptyReq = new Request("http://localhost/api/test", {
      method: "POST",
      body: "   ",
    });
    await expect(readBoundedJsonBody(emptyReq, 100)).rejects.toBeInstanceOf(ValidationError);

    const badReq = new Request("http://localhost/api/test", {
      method: "POST",
      body: "{bad",
    });
    await expect(readBoundedJsonBody(badReq, 100)).rejects.toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR",
    });
  });

  it("throws RangeError for non-positive or non-finite maxBytes", async () => {
    const req = new Request("http://localhost/api/test", { method: "POST", body: "{}" });
    await expect(readBoundedJsonBody(req, 0)).rejects.toBeInstanceOf(RangeError);
    await expect(readBoundedJsonBody(req, Number.NaN)).rejects.toBeInstanceOf(RangeError);
  });
});
