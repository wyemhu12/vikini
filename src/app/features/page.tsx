"use client";

import React, { Suspense } from "react";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import { FeaturesHubPage } from "./hub/components/FeaturesHubPage";

function FeaturesLoadingFallback() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-12 space-y-8">
      <Skeleton className="mx-auto h-10 w-64 rounded-full" />
      <Skeleton className="mx-auto h-16 max-w-2xl rounded-2xl" />
      <Skeleton className="mx-auto h-80 max-w-5xl rounded-3xl" />
    </div>
  );
}

export default function FeaturesPage() {
  return (
    <div className="features-landing-root theme-muc-dark relative min-h-dvh w-full bg-(--bg) text-(--text) font-sans overflow-x-clip">
      <div
        aria-hidden="true"
        className="features-dot-matrix-bg pointer-events-none fixed inset-0 z-0"
      />
      <ErrorBoundary>
        <Suspense fallback={<FeaturesLoadingFallback />}>
          <FeaturesHubPage />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
