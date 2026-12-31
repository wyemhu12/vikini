// Centralized logging utility
// Provides consistent logging interface with log levels and structured JSON output in production.
// Isomorphic: MUST remain free of `node:*` imports so client components can bundle it safely.
/* eslint-disable no-console */

/**
 * Log levels
 */
const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
  NONE: 4,
} as const;

type LogLevel = (typeof LOG_LEVELS)[keyof typeof LOG_LEVELS];

export interface LogCorrelationContext {
  requestId: string;
  traceId?: string;
}

export interface RequestClientMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

type LogCorrelationProvider = () => LogCorrelationContext | undefined;

const MAX_IP_LENGTH = 64;
const MAX_UA_LENGTH = 256;

let correlationProvider: LogCorrelationProvider | null = null;

/**
 * Register a runtime correlation provider (e.g. AsyncLocalStorage on Node.js server).
 */
export function setLogCorrelationProvider(provider: LogCorrelationProvider | null): void {
  correlationProvider = provider;
}

/**
 * Retrieve the active request/trace correlation context, if any.
 */
export function getLogCorrelationContext(): LogCorrelationContext | undefined {
  if (!correlationProvider) return undefined;
  try {
    return correlationProvider();
  } catch {
    return undefined;
  }
}

function stripControlChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += raw[i];
    }
  }
  return out;
}

/**
 * Deterministic isomorphic anonymizer (64-bit dual-lane FNV-1a) for log identifiers / emails.
 * Produces `usr_<16hex>` without importing `node:crypto`.
 */
export function anonymizeIdentifierForLog(raw: string | null | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return undefined;

  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `usr_${part1}${part2}`;
}

/**
 * Extract bounded, control-char-sanitized client IP and User-Agent from a Request-like object.
 */
export function extractRequestClientMeta(
  req?: { headers?: Headers | { get?: (name: string) => string | null } } | null
): RequestClientMeta {
  const headers = req?.headers;
  if (!headers || typeof headers.get !== "function") {
    return { ipAddress: null, userAgent: null };
  }
  const rawForwarded = headers.get("x-forwarded-for");
  const rawRealIp = headers.get("x-real-ip");
  const firstIp = rawForwarded ? (rawForwarded.split(",")[0] ?? "") : (rawRealIp ?? "");
  const cleanIp = stripControlChars(firstIp).trim().slice(0, MAX_IP_LENGTH);

  const rawUa = headers.get("user-agent") ?? "";
  const cleanUa = stripControlChars(rawUa).trim().slice(0, MAX_UA_LENGTH);

  return {
    ipAddress: cleanIp || null,
    userAgent: cleanUa || null,
  };
}

/**
 * Get current log level from environment
 */
function getLogLevel(): LogLevel {
  const level = (process.env.LOG_LEVEL || "info").toUpperCase() as keyof typeof LOG_LEVELS;
  return LOG_LEVELS[level] ?? LOG_LEVELS.INFO;
}

const currentLogLevel = getLogLevel();

function isDevelopmentEnv(): boolean {
  return process.env.NODE_ENV === "development";
}

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Error tracking callback type.
 * Set this to integrate with Sentry, LogRocket, or other error tracking services.
 */
export type ErrorTracker = (error: Error, context?: string) => void;

let errorTracker: ErrorTracker | null = null;
let isDispatchingErrorTracker = false;

function safeSerializeArg(arg: unknown): string {
  if (typeof arg === "string") return arg;
  if (arg instanceof Error) return arg.message || arg.name;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

function safeJsonValue(arg: unknown): unknown {
  if (arg === null || arg === undefined) return arg;
  if (typeof arg === "string" || typeof arg === "number" || typeof arg === "boolean") return arg;
  if (arg instanceof Error) {
    return { name: arg.name, message: arg.message };
  }
  try {
    return JSON.parse(JSON.stringify(arg)) as unknown;
  } catch {
    return String(arg);
  }
}

function formatStructuredLog(
  level: "DEBUG" | "INFO" | "WARN" | "ERROR",
  context: string | undefined,
  args: unknown[]
): string {
  const corr = getLogCorrelationContext();
  const payload: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    ...(context ? { context } : {}),
    ...(corr?.requestId ? { requestId: corr.requestId } : {}),
    ...(corr?.traceId ? { traceId: corr.traceId } : {}),
  };

  if (args.length === 1) {
    const first = args[0];
    if (typeof first === "string") {
      payload.message = first;
    } else if (first instanceof Error) {
      payload.message = first.message || first.name;
      payload.error = { name: first.name, message: first.message };
    } else {
      payload.message = safeSerializeArg(first);
      payload.data = safeJsonValue(first);
    }
  } else if (args.length > 1) {
    payload.message = typeof args[0] === "string" ? args[0] : safeSerializeArg(args[0]);
    payload.args = args.slice(typeof args[0] === "string" ? 1 : 0).map(safeJsonValue);
  } else {
    payload.message = "";
  }

  try {
    return JSON.stringify(payload);
  } catch {
    return JSON.stringify({
      timestamp: payload.timestamp,
      level,
      ...(context ? { context } : {}),
      message: safeSerializeArg(args[0] ?? ""),
    });
  }
}

function dispatchToErrorTracker(error: Error, context?: string): void {
  if (!isProductionEnv() || !errorTracker || isDispatchingErrorTracker) {
    return;
  }
  try {
    isDispatchingErrorTracker = true;
    errorTracker(error, context);
  } catch {
    // Silently fail to avoid infinite loops
  } finally {
    isDispatchingErrorTracker = false;
  }
}

function emitError(explicitContext: string | undefined, args: unknown[]): void {
  if (currentLogLevel > LOG_LEVELS.ERROR) return;

  if (isProductionEnv()) {
    console.error(formatStructuredLog("ERROR", explicitContext, args));
  } else if (explicitContext !== undefined) {
    console.error("[ERROR]", `[${explicitContext}]`, ...args);
  } else {
    console.error("[ERROR]", ...args);
  }

  if (!isProductionEnv() || !errorTracker) return;

  const firstErrorIndex = args.findIndex((arg) => arg instanceof Error);
  if (firstErrorIndex >= 0) {
    const error = args[firstErrorIndex] as Error;
    const extraParts: string[] = [];
    if (explicitContext !== undefined) extraParts.push(`[${explicitContext}]`);
    for (let i = 0; i < args.length; i++) {
      if (i !== firstErrorIndex) extraParts.push(safeSerializeArg(args[i]));
    }
    const context = extraParts.length > 0 ? extraParts.join(" ") : undefined;
    dispatchToErrorTracker(error, context);
    return;
  }

  const serializedMessage = args.map(safeSerializeArg).join(" ");
  const error = new Error(serializedMessage);
  const context = explicitContext !== undefined ? `[${explicitContext}]` : undefined;
  dispatchToErrorTracker(error, context);
}

/**
 * Set the error tracking callback for production error reporting.
 * Call this once during app initialization to integrate with Sentry, etc.
 */
export function setErrorTracker(tracker: ErrorTracker | null): void {
  errorTracker = tracker;
}

/**
 * Get the current error tracker (for testing purposes).
 */
export function getErrorTracker(): ErrorTracker | null {
  return errorTracker;
}

/**
 * Logger interface
 */
export interface Logger {
  debug: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  audit: (action: string, actorId: string, details?: Record<string, unknown>) => void;
  withContext?: (context: string) => Logger;
}

/**
 * Logger utility with log levels
 */
export const logger: Logger & { withContext: (context: string) => Logger } = {
  /**
   * Debug logs - only shown in development and when LOG_LEVEL=debug
   */
  debug: (...args: unknown[]): void => {
    if (currentLogLevel <= LOG_LEVELS.DEBUG && isDevelopmentEnv()) {
      console.log("[DEBUG]", ...args);
    }
  },

  /**
   * Info logs - shown in all environments except when LOG_LEVEL=error
   */
  info: (...args: unknown[]): void => {
    if (currentLogLevel <= LOG_LEVELS.INFO) {
      if (isProductionEnv()) {
        console.log(formatStructuredLog("INFO", undefined, args));
      } else {
        console.log("[INFO]", ...args);
      }
    }
  },

  /**
   * Warning logs - shown in all environments
   */
  warn: (...args: unknown[]): void => {
    if (currentLogLevel <= LOG_LEVELS.WARN) {
      if (isProductionEnv()) {
        console.warn(formatStructuredLog("WARN", undefined, args));
      } else {
        console.warn("[WARN]", ...args);
      }
    }
  },

  /**
   * Error logs - always shown and sent to error tracker in production
   */
  error: (...args: unknown[]): void => {
    emitError(undefined, args);
  },

  /**
   * Log with context (useful for API routes)
   */
  withContext: (context: string): Logger => ({
    debug: (...args: unknown[]) => logger.debug(`[${context}]`, ...args),
    info: (...args: unknown[]) => {
      if (isProductionEnv()) {
        if (currentLogLevel <= LOG_LEVELS.INFO) {
          console.log(formatStructuredLog("INFO", context, args));
        }
        return;
      }
      logger.info(`[${context}]`, ...args);
    },
    warn: (...args: unknown[]) => {
      if (isProductionEnv()) {
        if (currentLogLevel <= LOG_LEVELS.WARN) {
          console.warn(formatStructuredLog("WARN", context, args));
        }
        return;
      }
      logger.warn(`[${context}]`, ...args);
    },
    error: (...args: unknown[]) => {
      if (isProductionEnv()) {
        emitError(context, args);
        return;
      }
      logger.error(`[${context}]`, ...args);
    },
    audit: (action: string, actorId: string, details?: Record<string, unknown>) =>
      logger.audit(action, actorId, details),
  }),

  /**
   * Audit logs - security relevant actions.
   * Emits single-line structured JSON (`level: "AUDIT"`) to stdout in production without
   * triggering errorTracker alerts.
   */
  audit: (action: string, actorId: string, details?: Record<string, unknown>): void => {
    const timestamp = new Date().toISOString();
    if (isProductionEnv()) {
      const corr = getLogCorrelationContext();
      const record: Record<string, unknown> = {
        timestamp,
        level: "AUDIT",
        action,
        actor: actorId,
        ...(corr?.requestId ? { requestId: corr.requestId } : {}),
        ...(corr?.traceId ? { traceId: corr.traceId } : {}),
        ...(details ? { details: safeJsonValue(details) } : {}),
      };
      try {
        console.log(JSON.stringify(record));
      } catch {
        console.log(JSON.stringify({ timestamp, level: "AUDIT", action, actor: actorId }));
      }
      return;
    }

    const detailsStr = details ? ` | Details: ${JSON.stringify(details)}` : "";
    console.log(`[AUDIT] [${timestamp}] Action: ${action} | Actor: ${actorId}${detailsStr}`);
  },
};

/**
 * Utility to capture exceptions directly to error tracker.
 * Use this for caught errors that should be reported but not re-thrown.
 */
export function captureException(error: Error, context?: string): void {
  if (currentLogLevel <= LOG_LEVELS.ERROR) {
    if (isProductionEnv()) {
      console.error(formatStructuredLog("ERROR", context, [error]));
    } else if (context) {
      console.error("[ERROR]", `[${context}]`, error);
    } else {
      console.error("[ERROR]", error);
    }
  }
  dispatchToErrorTracker(error, context);
}
