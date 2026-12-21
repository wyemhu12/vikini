// Centralized logging utility
// Provides consistent logging interface with log levels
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
 *
 * @example
 * ```typescript
 * import * as Sentry from "@sentry/nextjs";
 * import { setErrorTracker } from "@/lib/utils/logger";
 *
 * setErrorTracker((error, context) => {
 *   Sentry.captureException(error, { extra: { context } });
 * });
 * ```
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

  if (explicitContext !== undefined) {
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
      console.log("[INFO]", ...args);
    }
  },

  /**
   * Warning logs - shown in all environments
   */
  warn: (...args: unknown[]): void => {
    if (currentLogLevel <= LOG_LEVELS.WARN) {
      console.warn("[WARN]", ...args);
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
    info: (...args: unknown[]) => logger.info(`[${context}]`, ...args),
    warn: (...args: unknown[]) => logger.warn(`[${context}]`, ...args),
    error: (...args: unknown[]) => emitError(context, args),
    audit: (action: string, actorId: string, details?: Record<string, unknown>) =>
      logger.audit(action, actorId, details),
  }),

  /**
   * Audit logs - security relevant actions
   * Always logged to console and potentially persisted
   */
  audit: (action: string, actorId: string, details?: Record<string, unknown>): void => {
    const timestamp = new Date().toISOString();
    const detailsStr = details ? ` | Details: ${JSON.stringify(details)}` : "";
    const logMessage = `[AUDIT] [${timestamp}] Action: ${action} | Actor: ${actorId}${detailsStr}`;

    console.log(logMessage);

    // In production, you might also want to send this to structured logging or DB
    if (isProductionEnv() && errorTracker) {
      // Optional: track as info/message events in tracking tool
    }
  },
};

/**
 * Utility to capture exceptions directly to error tracker.
 * Use this for caught errors that should be reported but not re-thrown.
 */
export function captureException(error: Error, context?: string): void {
  if (currentLogLevel <= LOG_LEVELS.ERROR) {
    if (context) {
      console.error("[ERROR]", `[${context}]`, error);
    } else {
      console.error("[ERROR]", error);
    }
  }
  dispatchToErrorTracker(error, context);
}
