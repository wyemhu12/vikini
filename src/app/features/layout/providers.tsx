"use client";

import React, { useEffect, useRef } from "react";

import { SessionProvider, useSession } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { MotionConfig } from "framer-motion";
import { DEFAULT_THEME_KEY, getThemeClassMap } from "@/lib/config/theme-config";
import { purgeLegacyLocalByokKeys } from "@/lib/core/byokHelpers";
import { usePromptStudioStore } from "@/lib/features/novelcrafter/promptStudioStore";
import { useByokStore } from "@/lib/store/byokStore";
import { startCwvTelemetry } from "@/lib/utils/cwvTelemetry";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useThemeKeyMigration } from "./hooks/useThemeKeyMigration";

// Current keys and legacy ids → CSS class, so a stored legacy id paints correctly before migration.
const THEME_CLASS_MAP = getThemeClassMap();

function ThemeKeyMigrator() {
  useThemeKeyMigration();
  return null;
}

function LegacyByokCleanup() {
  const { status } = useSession();
  const wasAuthenticatedRef = useRef(false);
  useEffect(() => {
    purgeLegacyLocalByokKeys();
  }, []);
  useEffect(() => {
    if (status === "authenticated") {
      wasAuthenticatedRef.current = true;
      return;
    }
    if (status === "unauthenticated") {
      useByokStore.getState().reset();
      if (wasAuthenticatedRef.current) {
        wasAuthenticatedRef.current = false;
        usePromptStudioStore.getState().resetCloudSession();
      } else {
        usePromptStudioStore.getState().resetCloudSession({ preserveUnmigratedLegacy: true });
      }
    }
  }, [status]);
  return null;
}

function CwvTelemetryMount() {
  useEffect(() => startCwvTelemetry(), []);
  return null;
}

export default function Providers({
  children,
  nonce,
}: {
  children: React.ReactNode;
  nonce?: string;
}) {
  return (
    <SessionProvider>
      <ThemeProvider
        attribute="class"
        defaultTheme={DEFAULT_THEME_KEY}
        enableSystem={false}
        disableTransitionOnChange
        value={THEME_CLASS_MAP}
        nonce={nonce}
      >
        <ThemeKeyMigrator />
        <LegacyByokCleanup />
        <CwvTelemetryMount />
        <MotionConfig reducedMotion="user">
          <TooltipProvider delayDuration={250} skipDelayDuration={250}>
            {children}
          </TooltipProvider>
        </MotionConfig>
      </ThemeProvider>
    </SessionProvider>
  );
}
