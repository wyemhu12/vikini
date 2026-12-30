import { describe, it, expect, vi, beforeEach } from "vitest";
import dns from "node:dns";
import { EventEmitter } from "node:events";

const { mockHttpRequest, mockHttpsRequest } = vi.hoisted(() => ({
  mockHttpRequest: vi.fn(),
  mockHttpsRequest: vi.fn(),
}));

vi.mock("node:http", () => ({
  default: { request: mockHttpRequest },
  request: mockHttpRequest,
}));

vi.mock("node:https", () => ({
  default: { request: mockHttpsRequest },
  request: mockHttpsRequest,
}));

import {
  isIpRestricted,
  resolveSafeUrl,
  validateSafeUrl,
  fetchSafeImage,
  postPinnedHttpsJson,
  fetchPinnedHttpsGet,
  ALLOWED_IMAGE_MIME_TYPES,
} from "./ssrfGuard.server";
import { isValidatedSafeUrl } from "./brandedTypes";

interface MockHttpSpec {
  statusCode: number;
  headers?: Record<string, string>;
  chunks?: Uint8Array[];
  onDestroy?: () => void;
  onOptions?: (opts: Record<string, unknown>) => void;
}

function enqueueNodeHttpMock(specs: MockHttpSpec[], target = mockHttpsRequest) {
  for (const spec of specs) {
    target.mockImplementationOnce(
      (opts: Record<string, unknown>, cb: (res: EventEmitter) => void) => {
        spec.onOptions?.(opts);
        const req = new EventEmitter() as EventEmitter & {
          end: () => void;
          destroy: (err?: Error) => void;
        };
        const res = new EventEmitter() as EventEmitter & {
          statusCode: number;
          headers: Record<string, string>;
          destroy: () => void;
        };
        let isDestroyed = false;
        res.statusCode = spec.statusCode;
        res.headers = spec.headers ?? {};
        res.destroy = vi.fn(() => {
          isDestroyed = true;
          spec.onDestroy?.();
        });
        req.destroy = vi.fn((err?: Error) => {
          if (err) req.emit("error", err);
        });
        req.end = () => {
          queueMicrotask(() => {
            cb(res);
            queueMicrotask(() => {
              if (isDestroyed) return;
              for (const c of spec.chunks ?? []) {
                if (isDestroyed) return;
                res.emit("data", c);
              }
              if (!isDestroyed) res.emit("end");
            });
          });
        };
        return req;
      }
    );
  }
}

function mockDnsLookup(addresses: { address: string; family: number }[]) {
  return vi
    .spyOn(dns.promises, "lookup")
    .mockResolvedValue(addresses as unknown as dns.LookupAddress);
}

function mockDnsLookupOnce(addresses: { address: string; family: number }[]) {
  return vi
    .spyOn(dns.promises, "lookup")
    .mockResolvedValueOnce(addresses as unknown as dns.LookupAddress);
}

describe("ssrfGuard.server", () => {
  describe("isIpRestricted", () => {
    it("identifies IPv4 and IPv6 loopback addresses as restricted", () => {
      expect(isIpRestricted("127.0.0.1")).toBe(true);
      expect(isIpRestricted("127.0.0.53")).toBe(true);
      expect(isIpRestricted("127.255.255.255")).toBe(true);
      expect(isIpRestricted("::1")).toBe(true);
      expect(isIpRestricted("[::1]")).toBe(true);
      expect(isIpRestricted("::ffff:127.0.0.1")).toBe(true);
      expect(isIpRestricted("[::ffff:127.0.0.1]")).toBe(true);
      expect(isIpRestricted("::FFFF:127.0.0.1")).toBe(true);
    });

    it("identifies RFC 1918 private addresses as restricted", () => {
      expect(isIpRestricted("10.0.0.1")).toBe(true);
      expect(isIpRestricted("10.255.255.255")).toBe(true);
      expect(isIpRestricted("172.16.0.1")).toBe(true);
      expect(isIpRestricted("172.31.255.255")).toBe(true);
      expect(isIpRestricted("192.168.0.1")).toBe(true);
      expect(isIpRestricted("192.168.255.255")).toBe(true);
      expect(isIpRestricted("::ffff:10.0.0.1")).toBe(true);
      expect(isIpRestricted("::FFFF:10.0.0.1")).toBe(true);
      expect(isIpRestricted("::ffff:192.168.1.1")).toBe(true);
    });

    it("identifies link-local and cloud metadata addresses as restricted", () => {
      expect(isIpRestricted("169.254.169.254")).toBe(true);
      expect(isIpRestricted("169.254.1.1")).toBe(true);
      expect(isIpRestricted("fe80::1")).toBe(true);
    });

    it("identifies CGNAT and special reserved ranges as restricted", () => {
      expect(isIpRestricted("100.64.0.1")).toBe(true);
      expect(isIpRestricted("100.127.255.254")).toBe(true);
      expect(isIpRestricted("0.0.0.0")).toBe(true);
      expect(isIpRestricted("::")).toBe(true);
      expect(isIpRestricted("fc00::1")).toBe(true);
      expect(isIpRestricted("fd12:3456:789a::1")).toBe(true);
    });

    it("allows legitimate public IP addresses", () => {
      expect(isIpRestricted("8.8.8.8")).toBe(false);
      expect(isIpRestricted("1.1.1.1")).toBe(false);
      expect(isIpRestricted("93.184.216.34")).toBe(false);
      expect(isIpRestricted("2606:4700:4700::1111")).toBe(false);
      expect(isIpRestricted("[2606:4700:4700::1111]")).toBe(false);
    });

    it("treats invalid IP strings as restricted", () => {
      expect(isIpRestricted("invalid-ip")).toBe(true);
      expect(isIpRestricted("999.999.999.999")).toBe(true);
    });
  });

  describe("validateSafeUrl", () => {
    it("rejects non-HTTP(S) protocols", async () => {
      await expect(validateSafeUrl("file:///etc/passwd")).rejects.toThrow(
        "Only HTTP and HTTPS protocols are allowed"
      );
      await expect(validateSafeUrl("ftp://ftp.example.com/test.png")).rejects.toThrow(
        "Only HTTP and HTTPS protocols are allowed"
      );
      await expect(validateSafeUrl("gopher://example.com/1")).rejects.toThrow(
        "Only HTTP and HTTPS protocols are allowed"
      );
      await expect(validateSafeUrl("javascript:alert(1)")).rejects.toThrow(
        "Only HTTP and HTTPS protocols are allowed"
      );
    });

    it("rejects malformed URLs", async () => {
      await expect(validateSafeUrl("not-a-valid-url")).rejects.toThrow("Invalid URL format");
    });

    it("rejects URLs with direct private or loopback IP hostnames", async () => {
      await expect(validateSafeUrl("http://127.0.0.1/secret")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
      await expect(validateSafeUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
      await expect(validateSafeUrl("https://10.0.0.5/admin")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
      await expect(validateSafeUrl("http://[::1]/status")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
      await expect(validateSafeUrl("http://[fe80::1]/status")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
    });

    it("rejects internal and localhost hostnames", async () => {
      await expect(validateSafeUrl("http://localhost/admin")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
      await expect(validateSafeUrl("http://app.internal/dashboard")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
      await expect(validateSafeUrl("http://service.local/image.png")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
    });

    it("rejects domains that resolve to restricted IPs", async () => {
      const lookupSpy = mockDnsLookupOnce([{ address: "10.0.0.5", family: 4 }]);

      await expect(validateSafeUrl("https://evil-internal.com/test.png")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );

      lookupSpy.mockRestore();
    });

    it("passes for valid public domains resolving to public IPs", async () => {
      const lookupSpy = mockDnsLookupOnce([{ address: "93.184.216.34", family: 4 }]);

      const result = await validateSafeUrl("https://example.com/assets/logo.png");
      expect(result.hostname).toBe("example.com");

      lookupSpy.mockRestore();
    });

    it("TC-P21-04: rejects empty DNS lookup results", async () => {
      const lookupSpy = mockDnsLookupOnce([]);
      await expect(resolveSafeUrl("https://empty-dns.example.test/pic.png")).rejects.toThrow(
        "Could not resolve host: empty-dns.example.test"
      );
      lookupSpy.mockRestore();
    });

    it("returns branded ValidatedSafeUrl from resolveSafeUrl for both direct IP and DNS paths", async () => {
      const direct = await resolveSafeUrl("https://93.184.216.34/pic.png");
      expect(isValidatedSafeUrl(direct.safeUrl)).toBe(true);
      expect(direct.safeUrl).toBe(direct.url.toString());

      const lookupSpy = mockDnsLookupOnce([{ address: "93.184.216.34", family: 4 }]);
      const dnsResolved = await resolveSafeUrl("https://example.com/assets/logo.png");
      expect(isValidatedSafeUrl(dnsResolved.safeUrl)).toBe(true);
      expect(dnsResolved.safeUrl).toBe(dnsResolved.url.toString());
      lookupSpy.mockRestore();
    });
  });

  describe("fetchSafeImage", () => {
    beforeEach(() => {
      vi.restoreAllMocks();
      mockHttpRequest.mockReset();
      mockHttpsRequest.mockReset();
    });

    it("fetches safe image successfully and returns buffer with mimeType", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      const imageBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

      enqueueNodeHttpMock([
        {
          statusCode: 200,
          headers: {
            "content-type": "image/png",
            "content-length": imageBytes.length.toString(),
          },
          chunks: [imageBytes],
        },
      ]);

      const result = await fetchSafeImage("https://example.com/image.png");
      expect(result.mimeType).toBe("image/png");
      expect(Buffer.compare(result.buffer, Buffer.from(imageBytes))).toBe(0);
    });

    it("TC-A4-05 / NP-01: pins DNS lookup to single resolution per hop and sets SNI servername against DNS rebinding", async () => {
      const lookupSpy = vi
        .spyOn(dns.promises, "lookup")
        .mockResolvedValueOnce([
          { address: "93.184.216.34", family: 4 },
        ] as unknown as dns.LookupAddress)
        .mockResolvedValueOnce([
          { address: "127.0.0.1", family: 4 },
        ] as unknown as dns.LookupAddress);

      let capturedOpts: Record<string, unknown> | undefined;
      const imageBytes = new Uint8Array([137, 80, 78, 71]);
      enqueueNodeHttpMock([
        {
          statusCode: 200,
          headers: { "content-type": "image/png", "content-length": String(imageBytes.length) },
          chunks: [imageBytes],
          onOptions: (opts) => {
            capturedOpts = opts;
          },
        },
      ]);

      const result = await fetchSafeImage("https://rebind.test/pic.png");
      expect(Buffer.compare(result.buffer, Buffer.from(imageBytes))).toBe(0);
      expect(lookupSpy).toHaveBeenCalledTimes(1);
      expect(capturedOpts?.servername).toBe("rebind.test");
      expect((capturedOpts?.headers as Record<string, string>)?.Host).toBe("rebind.test");

      // Invoking socket lookup callback returns pinned 93.184.216.34 without calling DNS again
      const customLookup = capturedOpts?.lookup as (
        host: string,
        opts: unknown,
        cb: (err: Error | null, addr: string, fam: number) => void
      ) => void;
      const cb = vi.fn();
      customLookup("rebind.test", {}, cb);
      expect(cb).toHaveBeenCalledWith(null, "93.184.216.34", 4);
      expect(lookupSpy).toHaveBeenCalledTimes(1);
    });

    it("rejects non-image content-type", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      enqueueNodeHttpMock([
        {
          statusCode: 200,
          headers: { "content-type": "text/html" },
          chunks: [new TextEncoder().encode("<html><body>Secret</body></html>")],
        },
      ]);

      await expect(fetchSafeImage("https://example.com/page.html")).rejects.toThrow(
        "Invalid content type: expected image"
      );
    });

    it("TC-P21-04: rejects empty content-type header", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      enqueueNodeHttpMock([
        {
          statusCode: 200,
          headers: { "content-type": "" },
          chunks: [],
        },
      ]);

      await expect(fetchSafeImage("https://example.com/no-mime")).rejects.toThrow(
        "Invalid content type: expected image, got none"
      );
    });

    it("TC-W2A-10 & NP-02: rejects image/svg+xml (with or without charset) and destroys response stream", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      expect(ALLOWED_IMAGE_MIME_TYPES.has("image/svg+xml")).toBe(false);
      expect(ALLOWED_IMAGE_MIME_TYPES.has("image/png")).toBe(true);

      let destroyed = false;
      enqueueNodeHttpMock([
        {
          statusCode: 200,
          headers: { "content-type": "image/svg+xml; charset=utf-8" },
          onDestroy: () => {
            destroyed = true;
          },
        },
      ]);

      await expect(fetchSafeImage("https://example.com/evil.svg")).rejects.toThrow(
        "Invalid content type: expected image, got image/svg+xml"
      );
      expect(destroyed).toBe(true);
    });

    it("rejects when Content-Length header exceeds maxBytes", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      enqueueNodeHttpMock([
        {
          statusCode: 200,
          headers: { "content-type": "image/jpeg", "content-length": "20000000" },
        },
      ]);

      await expect(
        fetchSafeImage("https://example.com/huge.jpg", { maxBytes: 10 * 1024 * 1024 })
      ).rejects.toThrow("Image size exceeds limit");
    });

    it("rejects when stream reading exceeds maxBytes dynamically", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      const chunk = new Uint8Array(500);
      enqueueNodeHttpMock([
        {
          statusCode: 200,
          headers: { "content-type": "image/webp" },
          chunks: [chunk, chunk],
        },
      ]);

      await expect(
        fetchSafeImage("https://example.com/stream.webp", { maxBytes: 800 })
      ).rejects.toThrow("Image size exceeds limit");
    });

    it("follows redirects up to limit and validates redirect target", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      enqueueNodeHttpMock([
        {
          statusCode: 302,
          headers: { location: "https://cdn.example.com/final.png" },
        },
        {
          statusCode: 200,
          headers: { "content-type": "image/png" },
          chunks: [new Uint8Array([1, 2, 3])],
        },
      ]);

      const result = await fetchSafeImage("https://example.com/shortlink");
      expect(result.mimeType).toBe("image/png");
      expect(result.buffer.length).toBe(3);
    });

    it("rejects when redirect loop exceeds 3 hops", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      enqueueNodeHttpMock([
        { statusCode: 302, headers: { location: "https://example.com/2" } },
        { statusCode: 302, headers: { location: "https://example.com/3" } },
        { statusCode: 302, headers: { location: "https://example.com/4" } },
        { statusCode: 302, headers: { location: "https://example.com/5" } },
      ]);

      await expect(fetchSafeImage("https://example.com/1")).rejects.toThrow("Too many redirects");
    });

    it("rejects when redirect attempts to bounce to internal IP", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      enqueueNodeHttpMock([
        {
          statusCode: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data" },
        },
      ]);

      await expect(fetchSafeImage("https://example.com/bounce")).rejects.toThrow(
        "Access to private or restricted network addresses is forbidden"
      );
    });
  });

  describe("postPinnedHttpsJson (TC-SEC-06 / NP-03)", () => {
    beforeEach(() => {
      vi.restoreAllMocks();
      mockHttpRequest.mockReset();
      mockHttpsRequest.mockReset();
    });

    it("rejects non-HTTPS and URL credentials BEFORE calling DNS lookup", async () => {
      const lookupSpy = vi.spyOn(dns.promises, "lookup");

      await expect(postPinnedHttpsJson("http://example.com/hook", { ok: true })).rejects.toThrow(
        "Only HTTPS protocol is allowed"
      );
      await expect(
        postPinnedHttpsJson("https://user:pass@hooks.slack.com/services/a/b/c", { ok: true })
      ).rejects.toThrow("URL credentials are not allowed");
      expect(lookupSpy).not.toHaveBeenCalled();
    });

    it("rejects private/metadata IPs and pins public IP + SNI + JSON headers", async () => {
      const lookupSpy = mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      await expect(
        postPinnedHttpsJson("https://169.254.169.254/latest/meta-data/", { ok: true })
      ).rejects.toThrow("Access to private or restricted network addresses is forbidden");
      expect(lookupSpy).not.toHaveBeenCalled();

      let capturedOpts: Record<string, unknown> | undefined;
      let writtenPayload = "";
      let resumed = false;

      mockHttpsRequest.mockImplementationOnce(
        (opts: Record<string, unknown>, cb: (res: EventEmitter) => void) => {
          capturedOpts = opts;
          const req = new EventEmitter() as EventEmitter & {
            write: (data: string) => void;
            end: () => void;
            destroy: (err?: Error) => void;
          };
          const res = new EventEmitter() as EventEmitter & {
            statusCode: number;
            resume: () => void;
            destroy: () => void;
          };
          res.statusCode = 204;
          res.resume = vi.fn(() => {
            resumed = true;
          });
          res.destroy = vi.fn();
          req.write = (data: string) => {
            writtenPayload += data;
          };
          req.destroy = vi.fn((err?: Error) => {
            if (err) req.emit("error", err);
          });
          req.end = () => {
            queueMicrotask(() => cb(res));
          };
          return req;
        }
      );

      const body = { text: "hello world" };
      const result = await postPinnedHttpsJson("https://hooks.example.test/alert", body);
      expect(result).toEqual({ statusCode: 204 });
      expect(resumed).toBe(true);
      expect(writtenPayload).toBe(JSON.stringify(body));
      expect(lookupSpy).toHaveBeenCalledTimes(1);
      expect(capturedOpts?.method).toBe("POST");
      expect(capturedOpts?.rejectUnauthorized).toBe(true);
      expect(capturedOpts?.servername).toBe("hooks.example.test");
      expect(capturedOpts?.headers).toEqual({
        Host: "hooks.example.test",
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(JSON.stringify(body), "utf8"),
      });

      const customLookup = capturedOpts?.lookup as (
        host: string,
        opts: unknown,
        cb: (err: Error | null, addr: string, fam: number) => void
      ) => void;
      const cb = vi.fn();
      customLookup("hooks.example.test", {}, cb);
      expect(cb).toHaveBeenCalledWith(null, "93.184.216.34", 4);
      expect(lookupSpy).toHaveBeenCalledTimes(1);
    });

    it("rejects 3xx redirects without following them and destroys response socket", async () => {
      mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
      let destroyed = false;
      let resumed = false;

      mockHttpsRequest.mockImplementationOnce(
        (_opts: Record<string, unknown>, cb: (res: EventEmitter) => void) => {
          const req = new EventEmitter() as EventEmitter & {
            write: (data: string) => void;
            end: () => void;
            destroy: () => void;
          };
          const res = new EventEmitter() as EventEmitter & {
            statusCode: number;
            headers: Record<string, string>;
            resume: () => void;
            destroy: () => void;
          };
          res.statusCode = 302;
          res.headers = { location: "https://127.0.0.1/internal" };
          res.resume = vi.fn(() => {
            resumed = true;
          });
          res.destroy = vi.fn(() => {
            destroyed = true;
          });
          req.write = vi.fn();
          req.destroy = vi.fn();
          req.end = () => {
            queueMicrotask(() => cb(res));
          };
          return req;
        }
      );

      await expect(postPinnedHttpsJson("https://hooks.example.test/redir", {})).rejects.toThrow(
        "Redirects are not allowed"
      );
      expect(mockHttpsRequest).toHaveBeenCalledTimes(1);
      expect(resumed).toBe(true);
      expect(destroyed).toBe(true);
    });

    it("aborts and rejects with Request timeout when deadline expires", async () => {
      vi.useFakeTimers();
      try {
        mockDnsLookup([{ address: "93.184.216.34", family: 4 }]);
        let reqDestroyed = false;

        mockHttpsRequest.mockImplementationOnce(() => {
          const req = new EventEmitter() as EventEmitter & {
            write: (data: string) => void;
            end: () => void;
            destroy: (err?: Error) => void;
          };
          req.write = vi.fn();
          req.end = vi.fn();
          req.destroy = vi.fn((err?: Error) => {
            reqDestroyed = true;
            if (err) req.emit("error", err);
          });
          return req;
        });

        const promise = postPinnedHttpsJson(
          "https://hooks.example.test/slow",
          { ping: 1 },
          { timeoutMs: 250 }
        );
        const assertion = expect(promise).rejects.toThrow("Request timeout");
        await vi.advanceTimersByTimeAsync(250);
        await assertion;
        expect(reqDestroyed).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("fetchPinnedHttpsGet (D1-F07)", () => {
    beforeEach(() => {
      vi.restoreAllMocks();
      mockHttpsRequest.mockReset();
    });

    it("rejects non-HTTPS URLs immediately without opening a socket", async () => {
      const ac = new AbortController();
      const res = await fetchPinnedHttpsGet(
        {
          url: new URL("http://docs.google.com/export"),
          safeUrl: "http://docs.google.com/export" as never,
          address: "93.184.216.34",
          family: 4,
        },
        { maxBytes: 1024, signal: ac.signal }
      );
      expect(res).toEqual({ ok: false, kind: "error" });
      expect(mockHttpsRequest).not.toHaveBeenCalled();
    });

    it("destroys socket immediately on non-2xx even with large content-length and sends identity encoding", async () => {
      let destroyed = false;
      let capturedOpts: Record<string, unknown> | undefined;
      mockHttpsRequest.mockImplementationOnce(
        (opts: Record<string, unknown>, cb: (res: EventEmitter) => void) => {
          capturedOpts = opts;
          const req = new EventEmitter() as EventEmitter & { end: () => void; destroy: () => void };
          const res = new EventEmitter() as EventEmitter & {
            statusCode: number;
            headers: Record<string, string>;
            destroy: () => void;
          };
          res.statusCode = 403;
          res.headers = { "content-length": "99999999" };
          res.destroy = vi.fn(() => {
            destroyed = true;
          });
          req.destroy = vi.fn();
          req.end = () => queueMicrotask(() => cb(res));
          return req;
        }
      );

      const ac = new AbortController();
      const result = await fetchPinnedHttpsGet(
        {
          url: new URL("https://docs.google.com/document/d/1/export"),
          safeUrl: "https://docs.google.com/document/d/1/export" as never,
          address: "142.250.185.46",
          family: 4,
        },
        { maxBytes: 1024, signal: ac.signal }
      );

      expect(result).toEqual({
        ok: true,
        status: 403,
        location: "",
        contentType: "",
        contentDisposition: "",
        bytes: Buffer.alloc(0),
      });
      expect(destroyed).toBe(true);
      expect(capturedOpts?.rejectUnauthorized).toBe(true);
      expect(capturedOpts?.servername).toBe("docs.google.com");
      expect(capturedOpts?.headers).toEqual({
        Host: "docs.google.com",
        "Accept-Encoding": "identity",
      });
    });

    it("fails closed on non-identity Content-Encoding on 2xx responses", async () => {
      let destroyed = false;
      mockHttpsRequest.mockImplementationOnce(
        (_opts: Record<string, unknown>, cb: (res: EventEmitter) => void) => {
          const req = new EventEmitter() as EventEmitter & { end: () => void; destroy: () => void };
          const res = new EventEmitter() as EventEmitter & {
            statusCode: number;
            headers: Record<string, string>;
            destroy: () => void;
          };
          res.statusCode = 200;
          res.headers = { "content-encoding": "gzip", "content-type": "text/plain" };
          res.destroy = vi.fn(() => {
            destroyed = true;
          });
          req.destroy = vi.fn();
          req.end = () => queueMicrotask(() => cb(res));
          return req;
        }
      );

      const ac = new AbortController();
      const result = await fetchPinnedHttpsGet(
        {
          url: new URL("https://docs.google.com/document/d/1/export"),
          safeUrl: "https://docs.google.com/document/d/1/export" as never,
          address: "142.250.185.46",
          family: 4,
        },
        { maxBytes: 1024, signal: ac.signal }
      );
      expect(result).toEqual({ ok: false, kind: "error", status: 200 });
      expect(destroyed).toBe(true);
    });

    it("enforces maxBytes cap on streaming chunks and cleans up abort listener", async () => {
      let destroyed = false;
      mockHttpsRequest.mockImplementationOnce(
        (_opts: Record<string, unknown>, cb: (res: EventEmitter) => void) => {
          const req = new EventEmitter() as EventEmitter & { end: () => void; destroy: () => void };
          const res = new EventEmitter() as EventEmitter & {
            statusCode: number;
            headers: Record<string, string>;
            destroy: () => void;
          };
          res.statusCode = 200;
          res.headers = { "content-type": "text/plain" };
          res.destroy = vi.fn(() => {
            destroyed = true;
          });
          req.destroy = vi.fn();
          req.end = () => {
            queueMicrotask(() => {
              cb(res);
              res.emit("data", Buffer.alloc(600, 0x41));
              res.emit("data", Buffer.alloc(600, 0x42));
            });
          };
          return req;
        }
      );

      const ac = new AbortController();
      const removeSpy = vi.spyOn(ac.signal, "removeEventListener");
      const result = await fetchPinnedHttpsGet(
        {
          url: new URL("https://docs.google.com/document/d/1/export"),
          safeUrl: "https://docs.google.com/document/d/1/export" as never,
          address: "142.250.185.46",
          family: 4,
        },
        { maxBytes: 1024, signal: ac.signal }
      );
      expect(result).toEqual({ ok: false, kind: "too_large", status: 200 });
      expect(destroyed).toBe(true);
      expect(removeSpy).toHaveBeenCalledWith("abort", expect.any(Function));
    });
  });
});
