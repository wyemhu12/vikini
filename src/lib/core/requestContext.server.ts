// Server-only AsyncLocalStorage correlation context for requestId / W3C traceId.
import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import type { LogCorrelationContext } from "@/lib/utils/logger";

const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const TRACEPARENT_RE = /^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/i;

const requestStorage = new AsyncLocalStorage<LogCorrelationContext>();

function readHeader(
  source:
    | { headers?: Headers | { get?: (name: string) => string | null } | null }
    | Headers
    | null
    | undefined,
  name: string
): string | null {
  if (!source) return null;
  if (typeof (source as Headers).get === "function") {
    return (source as Headers).get(name);
  }
  const headers = (
    source as { headers?: Headers | { get?: (name: string) => string | null } | null }
  ).headers;
  if (headers && typeof headers.get === "function") {
    return headers.get(name);
  }
  return null;
}

/**
 * Extract safe requestId and optional W3C traceId from headers; generates a UUID when absent.
 */
export function extractCorrelationFromHeaders(
  headers?: Headers | { get?: (name: string) => string | null } | null
): LogCorrelationContext {
  const rawReqId =
    headers && typeof headers.get === "function" ? headers.get("x-request-id") : null;
  const trimmedReqId = rawReqId?.trim() ?? "";
  const requestId = SAFE_REQUEST_ID_RE.test(trimmedReqId) ? trimmedReqId : crypto.randomUUID();

  const rawTraceparent =
    headers && typeof headers.get === "function" ? headers.get("traceparent") : null;
  const traceMatch = rawTraceparent ? TRACEPARENT_RE.exec(rawTraceparent.trim()) : null;
  const traceId = traceMatch?.[1]?.toLowerCase();

  return traceId ? { requestId, traceId } : { requestId };
}

/**
 * Return the active request correlation context inside `runWithRequestContext`.
 */
export function getServerRequestContext(): LogCorrelationContext | undefined {
  return requestStorage.getStore();
}

/**
 * Register this server context store with the isomorphic logger using a type-safe lazy import
 * so route tests mocking `@/lib/utils/logger` partially never fail.
 */
export function registerServerLogCorrelation(
  setter?: (provider: (() => LogCorrelationContext | undefined) | null) => void
): void {
  if (typeof setter === "function") {
    setter(getServerRequestContext);
    return;
  }
  void import("@/lib/utils/logger")
    .then((mod) => {
      if (typeof mod.setLogCorrelationProvider === "function") {
        mod.setLogCorrelationProvider(getServerRequestContext);
      }
    })
    .catch(() => {
      // Optional registration failure must never crash server startup
    });
}

/**
 * Execute `fn` inside an isolated AsyncLocalStorage correlation scope derived from `reqOrHeaders`.
 */
export function runWithRequestContext<T>(
  reqOrHeaders:
    | { headers?: Headers | { get?: (name: string) => string | null } | null }
    | Headers
    | null
    | undefined,
  fn: () => T
): T {
  const headers =
    reqOrHeaders && typeof (reqOrHeaders as Headers).get === "function"
      ? (reqOrHeaders as Headers)
      : (
          reqOrHeaders as
            | { headers?: Headers | { get?: (name: string) => string | null } | null }
            | null
            | undefined
        )?.headers;
  const ctx: LogCorrelationContext = extractCorrelationFromHeaders(
    headers ?? {
      get: (name: string) => readHeader(reqOrHeaders, name),
    }
  );
  return requestStorage.run(ctx, fn);
}
