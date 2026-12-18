"use client";

import React, { Suspense } from "react";
import AppFrame from "@/app/features/layout/components/AppFrame";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import { FeaturesHubPage } from "./hub/components/FeaturesHubPage";

function FeaturesLoadingFallback() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-6">
      <Skeleton className="h-16 w-72" />
      <Skeleton className="h-10 w-64" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Skeleton key={idx} className="h-52 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export default function FeaturesPage() {
  return (
    <AppFrame>
      <ErrorBoundary>
        <Suspense fallback={<FeaturesLoadingFallback />}>
          <FeaturesHubPage />
        </Suspense>
      </ErrorBoundary>
    </AppFrame>
  );
}
