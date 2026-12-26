"use client";

import React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../hooks/useLanguage";
import { TRANSITION } from "@/lib/utils/motion";

export interface ScrollToBottomButtonProps {
  isAtBottom: boolean;
  unreadCount?: number;
  onClick: () => void;
  className?: string;
}

export const ScrollToBottomButton: React.FC<ScrollToBottomButtonProps> = ({
  isAtBottom,
  unreadCount = 0,
  onClick,
  className,
}) => {
  const { t } = useLanguage();
  const shouldReduce = useReducedMotion();

  return (
    <AnimatePresence>
      {!isAtBottom && (
        <motion.button
          type="button"
          onClick={onClick}
          initial={
            shouldReduce
              ? { opacity: 0 }
              : { opacity: 0, transform: "translate3d(0, 10px, 0) scale(0.9)" }
          }
          animate={
            shouldReduce
              ? { opacity: 1 }
              : { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" }
          }
          exit={
            shouldReduce
              ? { opacity: 0 }
              : { opacity: 0, transform: "translate3d(0, 10px, 0) scale(0.9)" }
          }
          transition={shouldReduce ? TRANSITION.REDUCED_FADE : TRANSITION.EXIT_FAST}
          aria-label={
            unreadCount > 0
              ? t("scrollToBottomUnread").replace("{count}", String(unreadCount))
              : t("scrollToBottom")
          }
          className={cn(
            "touch-target-44 relative flex items-center justify-center p-2.5 rounded-full",
            "bg-(--surface)/90 hover:bg-(--surface)",
            "text-(--text) border border-(--line)",
            "shadow-lg hover:shadow-xl backdrop-blur-md",
            "transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95] motion-reduce:active:scale-100 cursor-pointer outline-none",
            "focus-visible:ring-2 focus-visible:ring-(--ring)",
            className
          )}
        >
          <ChevronDown className="w-4 h-4 text-(--muted) hover:text-(--text)" />
          {unreadCount > 0 && (
            <span
              className={cn(
                "absolute -top-1 -right-1 flex items-center justify-center",
                "min-w-4.5 h-4.5 px-1 rounded-full",
                "bg-(--accent) text-(--on-accent)",
                "text-xs font-bold leading-none shadow-sm"
              )}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </motion.button>
      )}
    </AnimatePresence>
  );
};

export default ScrollToBottomButton;
