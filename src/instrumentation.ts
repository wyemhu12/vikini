import type { Instrumentation } from "next";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [
      { setErrorTracker, setLogCorrelationProvider },
      { createProductionErrorTracker },
      { registerServerLogCorrelation },
    ] = await Promise.all([
      import("@/lib/utils/logger"),
      import("@/lib/core/errorAlerting.server"),
      import("@/lib/core/requestContext.server"),
    ]);
    setErrorTracker(createProductionErrorTracker());
    if (typeof setLogCorrelationProvider === "function") {
      registerServerLogCorrelation(setLogCorrelationProvider);
    }
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { trackProductionError } = await import("@/lib/core/errorAlerting.server");
    const errorObj = err instanceof Error ? err : new Error(String(err));
    const digest =
      typeof err === "object" && err !== null && "digest" in err
        ? String((err as { digest?: unknown }).digest)
        : undefined;
    // SECURITY: Omit raw request.headers (Cookie/Authorization) and request.path (may contain query tokens)
    const safeContext = [
      `route=${context.routePath}`,
      `type=${context.routeType}`,
      `method=${request.method}`,
      digest ? `digest=${digest}` : null,
    ]
      .filter(Boolean)
      .join(" ");
    await trackProductionError(errorObj, safeContext);
  }
};
