// /lib/utils/performance.ts
// Performance monitoring utilities for tracking API response times and slow queries

import { anonymizeIdentifierForLog, getLogCorrelationContext, logger } from "./logger";

const perfLogger = logger.withContext("performance");

/**
 * Performance thresholds (in milliseconds)
 */
export const PERFORMANCE_THRESHOLDS = {
  SLOW_API: 1000, // 1 second
  SLOW_QUERY: 500, // 500ms
  VERY_SLOW_API: 5000, // 5 seconds
  VERY_SLOW_QUERY: 2000, // 2 seconds
} as const;

interface PerformanceMetrics {
  duration: number;
  endpoint: string;
  method: string;
  userId?: string;
  statusCode?: number;
  metadata?: Record<string, unknown>;
}

/**
 * Track API endpoint performance
 */
export class PerformanceMonitor {
  private startTime: number;
  private endpoint: string;
  private method: string;
  public userId?: string;
  private metadata: Record<string, unknown>;

  constructor(
    endpoint: string,
    method: string,
    userId?: string,
    metadata?: Record<string, unknown>
  ) {
    this.startTime = performance.now();
    this.endpoint = endpoint;
    this.method = method;
    this.userId = userId;
    this.metadata = metadata || {};
  }

  /**
   * Record completion of the request
   */
  end(statusCode?: number, additionalMetadata?: Record<string, unknown>): PerformanceMetrics {
    const duration = performance.now() - this.startTime;
    const metrics: PerformanceMetrics = {
      duration,
      endpoint: this.endpoint,
      method: this.method,
      userId: this.userId,
      statusCode,
      metadata: {
        ...this.metadata,
        ...additionalMetadata,
      },
    };

    this.logMetrics(metrics);
    return metrics;
  }

  /**
   * Log performance metrics based on thresholds.
   * For successful streaming (2xx/3xx SSE) responses, evaluate latency by `ttftMs`
   * and never emit `perfLogger.error` based on total open stream duration.
   */
  private logMetrics(metrics: PerformanceMetrics): void {
    const { duration, endpoint, method, statusCode } = metrics;
    const userHash = anonymizeIdentifierForLog(this.userId);
    const requestId = getLogCorrelationContext()?.requestId;
    const baseFields: Record<string, unknown> = {
      endpoint,
      method,
      duration: `${duration.toFixed(2)}ms`,
      statusCode,
      ...(userHash ? { userHash } : {}),
      ...(requestId ? { requestId } : {}),
      ...metrics.metadata,
    };

    const isSuccessfulStream = metrics.metadata?.streaming === true && (statusCode ?? 200) < 400;

    if (isSuccessfulStream) {
      const rawTtft = metrics.metadata?.ttftMs;
      const ttftMs =
        typeof rawTtft === "number" && Number.isFinite(rawTtft) && rawTtft >= 0
          ? rawTtft
          : undefined;
      if (ttftMs !== undefined && ttftMs >= PERFORMANCE_THRESHOLDS.VERY_SLOW_API) {
        perfLogger.warn("Slow streaming TTFT", baseFields);
      } else if (ttftMs !== undefined && ttftMs >= PERFORMANCE_THRESHOLDS.SLOW_API) {
        perfLogger.info("Elevated streaming TTFT", baseFields);
      } else {
        perfLogger.debug("Streaming request completed", baseFields);
      }
      return;
    }

    if (duration >= PERFORMANCE_THRESHOLDS.VERY_SLOW_API) {
      perfLogger.error("Very slow API request", baseFields);
    } else if (duration >= PERFORMANCE_THRESHOLDS.SLOW_API) {
      perfLogger.warn("Slow API request", baseFields);
    } else {
      perfLogger.debug("API request completed", baseFields);
    }
  }
}

/**
 * Create a performance monitor for an API route
 */
export function createPerformanceMonitor(
  endpoint: string,
  method: string,
  userId?: string,
  metadata?: Record<string, unknown>
): PerformanceMonitor {
  return new PerformanceMonitor(endpoint, method, userId, metadata);
}
