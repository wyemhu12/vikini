"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { TRANSITION } from "@/lib/utils/motion";

interface SidebarSectionProps {
  /** Section label */
  label: string;
  /** Unique key for localStorage persistence */
  storageKey: string;
  /** Default expanded state */
  defaultExpanded?: boolean;
  /** Children content */
  children: React.ReactNode;
  /** Optional action button (e.g., "New project") */
  action?: {
    label: string;
    icon?: React.ReactNode;
    onClick: () => void;
  };
  /** Whether to show count badge */
  count?: number;
  /** Icon to show in empty state */
  emptyIcon?: React.ReactNode;
  /** Message to show in empty state */
  emptyMessage?: string;
}

/**
 * Collapsible sidebar section with persist state
 */
export function SidebarSection({
  label,
  storageKey,
  defaultExpanded = true,
  children,
  action,
  count,
  // emptyIcon and emptyMessage are accepted but handled by parent (Sidebar.tsx)
  emptyIcon: _emptyIcon,
  emptyMessage: _emptyMessage,
}: SidebarSectionProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const shouldReduce = useReducedMotion();

  useEffect(() => {
    try {
      const stored = localStorage.getItem(`sidebar-section-${storageKey}`);
      if (stored !== null) {
        setIsExpanded(stored === "true");
      } else {
        setIsExpanded(defaultExpanded);
      }
    } catch {
      // Safe fallback when storage is unavailable
    }
  }, [storageKey, defaultExpanded]);

  const toggle = () => {
    const newState = !isExpanded;
    setIsExpanded(newState);
    try {
      localStorage.setItem(`sidebar-section-${storageKey}`, String(newState));
    } catch {
      // Safe fallback when storage is unavailable
    }
  };

  return (
    <div className="mb-2">
      {/* Screen-reader heading */}
      <h2 className="sr-only">{label}</h2>
      {/* Header */}
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isExpanded}
        className={cn(
          "w-full min-h-10 md:min-h-0 flex items-center justify-between px-3 py-2",
          "text-xs font-medium text-(--muted) uppercase tracking-wider",
          "hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded-lg"
        )}
      >
        <span className="flex items-center gap-2">
          {label}
          {count !== undefined && count > 0 && (
            <span className="text-(--muted) font-normal normal-case">({count})</span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none",
            isExpanded ? "rotate-0" : "-rotate-90"
          )}
        />
      </button>

      {/* Content */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={shouldReduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={shouldReduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={shouldReduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={shouldReduce ? TRANSITION.REDUCED_FADE : TRANSITION.COLLAPSE}
            className="overflow-hidden"
          >
            {/* Optional action button */}
            {action && (
              <button
                type="button"
                onClick={action.onClick}
                className={cn(
                  "w-full min-h-10 md:min-h-0 flex items-center gap-2 px-3 py-2 text-sm",
                  "text-(--muted) hover:text-(--text)",
                  "hover:bg-(--raised) rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                )}
              >
                {action.icon}
                {action.label}
              </button>
            )}
            {/* Children */}
            <div className="space-y-0.5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default SidebarSection;
