"use client";

import React, { useEffect } from "react";

import { SessionProvider, useSession } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { MotionConfig } from "framer-motion";
import { DEFAULT_THEME_KEY, getThemeClassMap } from "@/lib/config/theme-config";
import { purgeLegacyLocalByokKeys } from "@/lib/features/byok/byokHelpers";
import { useByokStore } from "@/lib/store/byokStore";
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
  useEffect(() => {
    purgeLegacyLocalByokKeys();
  }, []);
  useEffect(() => {
    if (status === "unauthenticated") {
      useByokStore.getState().reset();
    }
  }, [status]);
  return null;
}

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider
        attribute="class"
        defaultTheme={DEFAULT_THEME_KEY}
        enableSystem={false}
        disableTransitionOnChange
        value={THEME_CLASS_MAP}
      >
        <ThemeKeyMigrator />
        <LegacyByokCleanup />
        <MotionConfig reducedMotion="user">
          <TooltipProvider delayDuration={250} skipDelayDuration={250}>
            {children}
          </TooltipProvider>
        </MotionConfig>
      </ThemeProvider>
    </SessionProvider>
  );
}
