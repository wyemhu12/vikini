/**
 * SSRF Protection Guard (Server-Side Only)
 * Validates URLs and safely fetches remote images while preventing Server-Side Request Forgery.
 * Blocks private IP ranges, loopback, link-local, cloud metadata services, and non-image responses.
 */
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { URL } from "node:url";
import { ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { parseSafeUrl, type ValidatedSafeUrl } from "./brandedTypes";

const ssrfLogger = logger.withContext("ssrf-guard");

/**
 * Explicit allowlist of safe raster image MIME types (excludes active formats like image/svg+xml).
 */
export const ALLOWED_IMAGE_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
]);

// Initialize IP BlockList with restricted network CIDRs
const blockList = new net.BlockList();

// 1. Loopback addresses
blockList.addSubnet("127.0.0.0", 8, "ipv4");
blockList.addSubnet("::1", 128, "ipv6");
blockList.addSubnet("::ffff:127.0.0.0", 104, "ipv6");

// 2. Private network ranges (RFC 1918)
blockList.addSubnet("10.0.0.0", 8, "ipv4");
blockList.addSubnet("172.16.0.0", 12, "ipv4");
blockList.addSubnet("192.168.0.0", 16, "ipv4");

// 3. Link-Local / Cloud Metadata (RFC 3927)
blockList.addSubnet("169.254.0.0", 16, "ipv4");
blockList.addSubnet("fe80::", 10, "ipv6");
blockList.addAddress("169.254.169.254", "ipv4");

// 4. Reserved / Special / Multicast
blockList.addSubnet("0.0.0.0", 8, "ipv4");
blockList.addSubnet("::", 128, "ipv6");
blockList.addSubnet("100.64.0.0", 10, "ipv4"); // Carrier-Grade NAT (RFC 6598)
blockList.addSubnet("192.0.0.0", 24, "ipv4"); // IETF Protocol Assignments
blockList.addSubnet("198.18.0.0", 15, "ipv4"); // Benchmark testing
blockList.addSubnet("224.0.0.0", 4, "ipv4"); // Multicast (IPv4)
blockList.addSubnet("240.0.0.0", 4, "ipv4"); // Reserved for Future Use
blockList.addSubnet("fc00::", 7, "ipv6"); // Unique Local Address (ULA)
blockList.addSubnet("64:ff9b::", 96, "ipv6"); // IPv4/IPv6 translation
blockList.addSubnet("::", 96, "ipv6"); // IPv4-compatible IPv6 (deprecated)
blockList.addSubnet("2002::", 16, "ipv6"); // 6to4 prefix
blockList.addSubnet("ff00::", 8, "ipv6"); // Multicast (IPv6)

/**
 * Check if an IP address belongs to restricted/private/loopback ranges.
 */
export function isIpRestricted(ip: string): boolean {
  const cleanIp = ip.startsWith("[") && ip.endsWith("]") ? ip.slice(1, -1) : ip;
  const ipFamily = net.isIP(cleanIp);
  if (ipFamily === 0) {
    return true; // Malformed IP
  }

  const family: "ipv4" | "ipv6" = ipFamily === 6 ? "ipv6" : "ipv4";
  if (blockList.check(cleanIp, family)) {
    return true;
  }

  // Check IPv4-mapped IPv6 address (e.g. ::ffff:10.0.0.1 or ::FFFF:127.0.0.1)
  if (ipFamily === 6 && /::ffff:/i.test(cleanIp)) {
    const parts = cleanIp.split(/::ffff:/i);
    const mappedIpv4 = parts[parts.length - 1];
    if (mappedIpv4 !== undefined && net.isIP(mappedIpv4) === 4) {
      return blockList.check(mappedIpv4, "ipv4");
    }
  }

  return false;
}

export interface ResolvedSafeUrl {
  url: URL;
  safeUrl: ValidatedSafeUrl;
  address: string;
  family: 4 | 6;
}

/**
 * Resolves and validates that a URL uses http/https and resolves strictly to public IP addresses.
 * Returns both the parsed URL and the pinned IP + family to prevent DNS Rebinding TOCTOU.
 */
export async function resolveSafeUrl(urlString: string): Promise<ResolvedSafeUrl> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(urlString);
  } catch {
    throw new ValidationError("Invalid URL format");
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new ValidationError("Only HTTP and HTTPS protocols are allowed");
  }

  // Normalize hostname: lowercase, remove trailing dots
  const hostname = parsedUrl.hostname.toLowerCase().replace(/\.+$/, "");
  if (!hostname) {
    throw new ValidationError("Invalid hostname");
  }

  // Direct IP address check (handles IPv4 and bracketed IPv6 literals e.g. [::1])
  const unbracketedHost =
    hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;

  const directFamily = net.isIP(unbracketedHost);
  if (directFamily === 4 || directFamily === 6) {
    if (isIpRestricted(unbracketedHost)) {
      ssrfLogger.warn(`Blocked direct access to restricted IP: ${hostname}`);
      throw new ValidationError("Access to private or restricted network addresses is forbidden");
    }
    return {
      url: parsedUrl,
      safeUrl: parseSafeUrl(parsedUrl.toString()),
      address: unbracketedHost,
      family: directFamily,
    };
  }

  // Block localhost and standard loopback hostnames before DNS lookup
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    ssrfLogger.warn(`Blocked internal hostname: ${hostname}`);
    throw new ValidationError("Access to private or restricted network addresses is forbidden");
  }

  // DNS Resolution check
  try {
    const rawLookup = await dns.promises.lookup(hostname, { all: true });
    const addresses = Array.isArray(rawLookup) ? rawLookup : [rawLookup];
    const first = addresses[0];
    if (!first) {
      throw new ValidationError(`Could not resolve host: ${hostname}`);
    }

    for (const record of addresses) {
      if (isIpRestricted(record.address)) {
        ssrfLogger.warn(`Hostname ${hostname} resolved to restricted IP: ${record.address}`);
        throw new ValidationError("Access to private or restricted network addresses is forbidden");
      }
    }

    const family: 4 | 6 = first.family === 6 || net.isIP(first.address) === 6 ? 6 : 4;
    return {
      url: parsedUrl,
      safeUrl: parseSafeUrl(parsedUrl.toString()),
      address: first.address,
      family,
    };
  } catch (err: unknown) {
    if (err instanceof ValidationError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : "DNS resolution failed";
    ssrfLogger.warn(`DNS lookup failed for ${hostname}: ${msg}`);
    throw new ValidationError(`Could not resolve host: ${hostname}`);
  }
}

/**
 * Validates that a URL uses http/https and does not resolve to restricted/private IP addresses.
 */
export async function validateSafeUrl(urlString: string): Promise<URL> {
  const resolved = await resolveSafeUrl(urlString);
  return resolved.url;
}

export interface SafeImageResult {
  buffer: Buffer;
  mimeType: string;
}

export interface FetchSafeImageOptions {
  maxBytes?: number;
  timeoutMs?: number;
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number
) => void;

function createPinnedLookup(address: string, family: 4 | 6) {
  return (_hostname: string, opts: dns.LookupOptions | LookupCallback, cb?: LookupCallback) => {
    const callback = typeof opts === "function" ? opts : cb;
    if (!callback) return;
    const wantsAll = typeof opts === "object" && opts !== null && Boolean(opts.all);
    if (wantsAll) {
      callback(null, [{ address, family }]);
    } else {
      callback(null, address, family);
    }
  };
}

function getTlsServername(parsedUrl: URL): string | undefined {
  const hostname = parsedUrl.hostname.toLowerCase().replace(/\.+$/, "");
  const unbracketedHost =
    hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  return net.isIP(unbracketedHost) ? undefined : parsedUrl.hostname;
}

function performPinnedRequest(
  resolved: ResolvedSafeUrl,
  signal: AbortSignal
): Promise<http.IncomingMessage> {
  const { url: parsedUrl, address, family } = resolved;
  const isHttps = parsedUrl.protocol === "https:";
  const transport = isHttps ? https : http;
  const servername = getTlsServername(parsedUrl);
  const pinnedLookup = createPinnedLookup(address, family);

  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new ValidationError("Request timeout"));
      return;
    }

    const reqOptions: https.RequestOptions = {
      protocol: parsedUrl.protocol,
      hostname: parsedUrl.hostname,
      port: parsedUrl.port ? Number(parsedUrl.port) : undefined,
      path: `${parsedUrl.pathname}${parsedUrl.search}`,
      method: "GET",
      headers: { Host: parsedUrl.host },
      lookup: pinnedLookup as unknown as http.RequestOptions["lookup"],
      ...(isHttps && servername ? { servername } : {}),
    };

    const req = transport.request(reqOptions, (res) => {
      signal.removeEventListener("abort", onAbort);
      resolve(res);
    });

    const onAbort = () => {
      req.destroy(new Error("Request timeout"));
      reject(new ValidationError("Request timeout"));
    };

    signal.addEventListener("abort", onAbort, { once: true });

    req.on("error", (err: Error) => {
      signal.removeEventListener("abort", onAbort);
      if (signal.aborted) {
        reject(new ValidationError("Request timeout"));
        return;
      }
      reject(new ValidationError(`Failed to fetch image: ${err.message}`));
    });

    req.end();
  });
}

function readIncomingHeader(res: http.IncomingMessage, headerName: string): string {
  const val = res.headers[headerName];
  if (Array.isArray(val)) return val[0] ?? "";
  return typeof val === "string" ? val : "";
}

/**
 * Safely fetches a remote image:
 * - Resolves DNS once per hop and pins the validated IP directly on the socket (`lookup` + TLS SNI)
 * - Enforces DNS/IP SSRF validation on initial URL and on each redirect hop (max 3)
 * - Destroys socket immediately on redirect, non-OK, invalid MIME, or oversize responses
 * - Enforces max byte size (default 10MB) via Content-Length and chunked stream reading
 * - Shared timeout deadline (default 10s) across all hops
 * - Ensures response Content-Type is an allowed raster image
 */
export async function fetchSafeImage(
  urlString: string,
  options?: FetchSafeImageOptions
): Promise<SafeImageResult> {
  const maxBytes = options?.maxBytes ?? 10 * 1024 * 1024; // 10 MB default
  const timeoutMs = options?.timeoutMs ?? 10000; // 10s default
  const maxRedirects = 3;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error("Request timeout"));
  }, timeoutMs);

  let currentUrl = urlString;
  let redirects = 0;

  try {
    while (true) {
      const resolved = await resolveSafeUrl(currentUrl);
      const res = await performPinnedRequest(resolved, controller.signal);
      const status = res.statusCode ?? 0;

      // Handle Redirects (301, 302, 303, 307, 308)
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = readIncomingHeader(res, "location");
        res.destroy();
        redirects++;
        if (redirects > maxRedirects) {
          throw new ValidationError("Too many redirects");
        }
        if (!location) {
          throw new ValidationError("Redirect response missing location header");
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      if (status < 200 || status >= 300) {
        res.destroy();
        throw new ValidationError(`Failed to fetch image: HTTP ${status}`);
      }

      // Verify Content-Type is an allowed raster image (blocks active formats like image/svg+xml)
      const contentType = readIncomingHeader(res, "content-type");
      const normalizedMime = (contentType.split(";")[0] ?? "").trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
        res.destroy();
        throw new ValidationError(
          `Invalid content type: expected image, got ${contentType || "none"}`
        );
      }

      // Verify Content-Length header if provided
      const contentLengthHeader = readIncomingHeader(res, "content-length");
      if (contentLengthHeader) {
        const parsedLength = parseInt(contentLengthHeader, 10);
        if (!isNaN(parsedLength) && parsedLength > maxBytes) {
          res.destroy();
          throw new ValidationError(`Image size exceeds limit of ${maxBytes} bytes`);
        }
      }

      // Read response stream in chunks with dynamic byte ceiling & abort listener
      const buffer = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let settled = false;

        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          controller.signal.removeEventListener("abort", onAbort);
          res.destroy();
          reject(err);
        };

        const onAbort = () => fail(new ValidationError("Request timeout"));
        controller.signal.addEventListener("abort", onAbort, { once: true });

        res.on("data", (chunk: Buffer | Uint8Array | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.length;
          if (totalBytes > maxBytes) {
            fail(new ValidationError(`Image size exceeds limit of ${maxBytes} bytes`));
            return;
          }
          chunks.push(buf);
        });

        res.on("end", () => {
          if (settled) return;
          settled = true;
          controller.signal.removeEventListener("abort", onAbort);
          if (chunks.length === 0) {
            reject(new ValidationError("Empty response body"));
            return;
          }
          resolve(Buffer.concat(chunks));
        });

        res.on("error", (err: Error) => {
          if (controller.signal.aborted) {
            fail(new ValidationError("Request timeout"));
            return;
          }
          fail(err);
        });
      });

      return {
        buffer,
        mimeType: normalizedMime,
      };
    }
  } finally {
    clearTimeout(timeoutId);
  }
}

export interface PostPinnedHttpsJsonOptions {
  timeoutMs?: number; // default 3000ms
}

export interface PostPinnedHttpsJsonResult {
  statusCode: number;
}

export type PinnedHttpsGetResult =
  | {
      ok: true;
      status: number;
      location: string;
      contentType: string;
      contentDisposition: string;
      bytes: Buffer;
    }
  | {
      ok: false;
      kind: "too_large" | "aborted" | "error";
      status?: number;
    };

export interface FetchPinnedHttpsGetOptions {
  maxBytes: number;
  signal: AbortSignal;
}

/**
 * Performs a single DNS-pinned HTTPS GET request with strict TLS, identity encoding,
 * non-2xx early socket destroy, fail-closed compression check, and hard byte ceiling.
 */
export async function fetchPinnedHttpsGet(
  resolved: ResolvedSafeUrl,
  options: FetchPinnedHttpsGetOptions
): Promise<PinnedHttpsGetResult> {
  const { maxBytes, signal } = options;
  if (resolved.url.protocol !== "https:") {
    return { ok: false, kind: "error" };
  }
  if (signal.aborted) {
    return { ok: false, kind: "aborted" };
  }

  const servername = getTlsServername(resolved.url);
  const pinnedLookup = createPinnedLookup(resolved.address, resolved.family);

  return new Promise<PinnedHttpsGetResult>((resolve) => {
    let settled = false;
    let activeRes: http.IncomingMessage | null = null;
    let activeReq: http.ClientRequest | null = null;

    const finish = (result: PinnedHttpsGetResult) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      resolve(result);
    };

    const onAbort = () => {
      activeRes?.destroy();
      activeReq?.destroy(new Error("Aborted"));
      finish({ ok: false, kind: "aborted" });
    };

    signal.addEventListener("abort", onAbort, { once: true });

    const reqOptions: https.RequestOptions = {
      protocol: "https:",
      hostname: resolved.url.hostname,
      port: resolved.url.port ? Number(resolved.url.port) : undefined,
      path: `${resolved.url.pathname}${resolved.url.search}`,
      method: "GET",
      headers: {
        Host: resolved.url.host,
        "Accept-Encoding": "identity",
      },
      lookup: pinnedLookup as unknown as http.RequestOptions["lookup"],
      rejectUnauthorized: true,
      ...(servername ? { servername } : {}),
    };

    const req = https.request(reqOptions, (res) => {
      activeRes = res;
      const status = res.statusCode ?? 0;
      const location = readIncomingHeader(res, "location");
      const contentType = readIncomingHeader(res, "content-type");
      const contentDisposition = readIncomingHeader(res, "content-disposition");

      // Non-2xx (redirects, 401/403/404/400, 5xx): destroy socket immediately without reading body
      if (status < 200 || status >= 300) {
        if (typeof res.destroy === "function") res.destroy();
        finish({
          ok: true,
          status,
          location,
          contentType,
          contentDisposition,
          bytes: Buffer.alloc(0),
        });
        return;
      }

      // Fail-closed compression guard: reject non-identity Content-Encoding on 2xx
      const rawEncoding = readIncomingHeader(res, "content-encoding").trim().toLowerCase();
      if (rawEncoding !== "" && rawEncoding !== "identity") {
        if (typeof res.destroy === "function") res.destroy();
        finish({ ok: false, kind: "error", status });
        return;
      }

      const rawLength = readIncomingHeader(res, "content-length").trim();
      if (rawLength !== "") {
        const parsedLength = Number(rawLength);
        if (Number.isFinite(parsedLength) && parsedLength > 0 && parsedLength > maxBytes) {
          if (typeof res.destroy === "function") res.destroy();
          finish({ ok: false, kind: "too_large", status });
          return;
        }
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      res.on("data", (chunk: Buffer | Uint8Array | string) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.length;
        if (totalBytes > maxBytes) {
          if (typeof res.destroy === "function") res.destroy();
          finish({ ok: false, kind: "too_large", status });
          return;
        }
        chunks.push(buf);
      });

      res.on("end", () => {
        finish({
          ok: true,
          status,
          location,
          contentType,
          contentDisposition,
          bytes: Buffer.concat(chunks, totalBytes),
        });
      });

      res.on("error", () => {
        if (signal.aborted) {
          finish({ ok: false, kind: "aborted" });
          return;
        }
        finish({ ok: false, kind: "error", status });
      });
    });

    activeReq = req;

    req.on("error", () => {
      if (signal.aborted) {
        finish({ ok: false, kind: "aborted" });
        return;
      }
      finish({ ok: false, kind: "error" });
    });

    req.end();
  });
}

/**
 * Sends a single HTTPS JSON POST request with DNS-pinned socket lookup (eliminates DNS Rebinding TOCTOU):
 * - Pre-validates `parsed.protocol === "https:"` and empty `username` / `password` BEFORE calling `resolveSafeUrl()`
 * - Resolves and validates public IP via `resolveSafeUrl()` before opening socket
 * - Pins `{ address, family }` via `https.request({ lookup, servername, rejectUnauthorized: true })`
 * - Rejects all 3xx redirects without following them
 * - Enforces strict deadline, clears timer in `finally`, and drains response socket immediately
 */
export async function postPinnedHttpsJson(
  urlString: string,
  body: Record<string, unknown>,
  options?: PostPinnedHttpsJsonOptions
): Promise<PostPinnedHttpsJsonResult> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(urlString);
  } catch {
    throw new ValidationError("Invalid URL format");
  }

  if (parsedUrl.protocol !== "https:") {
    throw new ValidationError("Only HTTPS protocol is allowed for JSON webhook POST");
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new ValidationError("URL credentials are not allowed for JSON webhook POST");
  }

  const resolved = await resolveSafeUrl(parsedUrl.toString());
  const payload = JSON.stringify(body);
  const timeoutMs = options?.timeoutMs ?? 3000;
  const servername = getTlsServername(resolved.url);
  const pinnedLookup = createPinnedLookup(resolved.address, resolved.family);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error("Request timeout"));
  }, timeoutMs);

  try {
    return await new Promise<PostPinnedHttpsJsonResult>((resolve, reject) => {
      let settled = false;

      const finishResolve = (result: PostPinnedHttpsJsonResult) => {
        if (settled) return;
        settled = true;
        controller.signal.removeEventListener("abort", onAbort);
        resolve(result);
      };

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        controller.signal.removeEventListener("abort", onAbort);
        reject(err);
      };

      const reqOptions: https.RequestOptions = {
        protocol: "https:",
        hostname: resolved.url.hostname,
        port: resolved.url.port ? Number(resolved.url.port) : undefined,
        path: `${resolved.url.pathname}${resolved.url.search}`,
        method: "POST",
        headers: {
          Host: resolved.url.host,
          "Content-Type": "application/json; charset=utf-8",
          "Content-Length": Buffer.byteLength(payload, "utf8"),
        },
        lookup: pinnedLookup as unknown as http.RequestOptions["lookup"],
        rejectUnauthorized: true,
        ...(servername ? { servername } : {}),
      };

      const req = https.request(reqOptions, (res) => {
        const statusCode = res.statusCode ?? 0;
        if (typeof res.resume === "function") {
          res.resume();
        }
        if (statusCode >= 300 && statusCode < 400) {
          if (typeof res.destroy === "function") {
            res.destroy();
          }
          finishReject(new ValidationError("Redirects are not allowed for JSON webhook POST"));
          return;
        }
        finishResolve({ statusCode });
      });

      const onAbort = () => {
        req.destroy(new Error("Request timeout"));
        finishReject(new ValidationError("Request timeout"));
      };

      if (controller.signal.aborted) {
        onAbort();
        return;
      }

      controller.signal.addEventListener("abort", onAbort, { once: true });

      req.on("error", (err: Error) => {
        if (controller.signal.aborted) {
          finishReject(new ValidationError("Request timeout"));
          return;
        }
        finishReject(new ValidationError(`Failed to POST JSON webhook: ${err.message}`));
      });

      if (typeof req.write === "function") {
        req.write(payload);
      }
      req.end();
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
