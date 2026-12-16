// /app/features/chat/components/hooks/useChatLayoutState.ts
"use client";

import { useCallback, useEffect, useState } from "react";
import { useLayoutStore } from "@/lib/store/layoutStore";

export const NARROW_DESKTOP_QUERY = "(min-width: 768px) and (max-width: 1179px)";

interface UseChatLayoutStateOptions {
  /** Navigates back to the landing view (clears conversation & project selection). */
  onNavigateHome: () => void;
}

export interface UseChatLayoutStateReturn {
  mobileOpen: boolean;
  sidebarCollapsed: boolean;
  showMobileControls: boolean;
  closeMobileSidebar: () => void;
  toggleMobileSidebar: () => void;
  /** Mobile only: tapping the chat area toggles the floating controls (ignored on text selection). */
  handleContentTap: (disabled: boolean) => void;
  memoizedOnToggleCollapse: () => void;
  memoizedOnLogoClick: () => void;
}

/** Shell layout state: mobile sidebar drawer, desktop collapse, mobile control visibility. */
export function useChatLayoutState({
  onNavigateHome,
}: UseChatLayoutStateOptions): UseChatLayoutStateReturn {
  const [mobileOpen, setMobileOpen] = useState(false);
  const storedCollapsed = useLayoutStore((s) => s.panelCollapsedBySection.chat);
  const togglePanel = useLayoutStore((s) => s.togglePanel);
  const [isNarrowDesktop, setIsNarrowDesktop] = useState(false);
  const [narrowOverride, setNarrowOverride] = useState<boolean | null>(null);
  const [showMobileControls, setShowMobileControls] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(NARROW_DESKTOP_QUERY);
    const sync = (matches: boolean) => {
      setIsNarrowDesktop(matches);
      if (!matches) setNarrowOverride(null);
    };
    sync(mql.matches);
    const handleChange = (e: MediaQueryListEvent) => sync(e.matches);
    mql.addEventListener?.("change", handleChange);
    return () => mql.removeEventListener?.("change", handleChange);
  }, []);

  const sidebarCollapsed = isNarrowDesktop ? (narrowOverride ?? true) : storedCollapsed;

  const closeMobileSidebar = useCallback(() => setMobileOpen(false), []);
  const toggleMobileSidebar = useCallback(() => setMobileOpen((v) => !v), []);
  const handleContentTap = useCallback((disabled: boolean) => {
    if (disabled || window.innerWidth >= 768) return;
    setTimeout(() => {
      const selection = window.getSelection();
      if (selection && selection.toString().length > 0) return;
      setShowMobileControls((prev) => !prev);
    }, 10);
  }, []);

  const memoizedOnToggleCollapse = useCallback(() => {
    if (isNarrowDesktop) {
      setNarrowOverride((prev) => !(prev ?? true));
      return;
    }
    togglePanel("chat");
  }, [isNarrowDesktop, togglePanel]);

  const memoizedOnLogoClick = useCallback(() => {
    onNavigateHome();
    closeMobileSidebar();
  }, [onNavigateHome, closeMobileSidebar]);

  return {
    mobileOpen,
    sidebarCollapsed,
    showMobileControls,
    closeMobileSidebar,
    toggleMobileSidebar,
    handleContentTap,
    memoizedOnToggleCollapse,
    memoizedOnLogoClick,
  };
}
