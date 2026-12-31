"use client";

import React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import * as Dialog from "@radix-ui/react-dialog";
import { FileText, LogOut, Plus, Shield, ShieldCheck, X } from "lucide-react";
import { shouldCloseDrawer } from "../utils/drawerGesture";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { RAIL_ITEMS } from "../../layout/utils/shellNav";
import { VikiniLogo } from "@/components/ui/vikini-logo";
import { DURATION, EASE, TRANSITION } from "@/lib/utils/motion";
import { SidebarButton } from "./ContextPanelContent";

interface MobileNavDrawerProps {
  open: boolean;
  onClose?: () => void;
  onLogoClick?: () => void;
  pathname: string;
  onNewChat: () => void;
  isCreatingChat?: boolean;
  /** Present only for admins. */
  onAdmin?: () => void;
  onOpenAccountSettings?: () => void;
  onLogout?: () => void;
  /** Renders the section content with the drawer nav (leading) and account actions (footer). */
  renderContent: (leading: React.ReactNode, footer: React.ReactNode) => React.ReactNode;
}

/** Mobile navigation drawer (Radix Dialog: focus trap + ESC; swipe left to close). */
export default function MobileNavDrawer({
  open,
  onClose,
  onLogoClick,
  pathname,
  onNewChat,
  isCreatingChat = false,
  onAdmin,
  onOpenAccountSettings,
  onLogout,
  renderContent,
}: MobileNavDrawerProps) {
  const { t } = useLanguage();
  const shouldReduce = useReducedMotion();

  const leading = (
    <div className="space-y-1">
      <SidebarButton
        onClick={onNewChat}
        icon={Plus}
        label={t("newChat")}
        variant="primary"
        isLoading={isCreatingChat}
      />
      {RAIL_ITEMS.map((item) => (
        <SidebarButton
          key={item.id}
          href={item.href}
          onClick={onClose}
          icon={item.icon}
          label={t(item.labelKey)}
          current={item.match(pathname)}
        />
      ))}
      <div className="h-px bg-(--line)/60 my-2 mx-2" />
    </div>
  );

  const footer = (
    <>
      {onAdmin && (
        <SidebarButton
          onClick={() => {
            onAdmin();
            onClose?.();
          }}
          icon={Shield}
          label={t("adminManagement")}
        />
      )}
      {onOpenAccountSettings && (
        <SidebarButton
          onClick={() => {
            onOpenAccountSettings();
            onClose?.();
          }}
          icon={ShieldCheck}
          label={t("dataPrivacyTitle")}
        />
      )}
      <SidebarButton
        href="/privacy"
        onClick={onClose}
        icon={FileText}
        label={t("legalPrivacyLink")}
      />
      <SidebarButton href="/terms" onClick={onClose} icon={FileText} label={t("legalTermsLink")} />
      {onLogout && (
        <SidebarButton
          onClick={() => {
            onLogout();
            onClose?.();
          }}
          icon={LogOut}
          label={t("signOut")}
          variant="destructive"
        />
      )}
    </>
  );

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose?.();
      }}
    >
      <Dialog.Portal forceMount>
        <AnimatePresence>
          {open && (
            <>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="fixed inset-0 z-(--z-drawer) bg-(--overlay) backdrop-blur-sm md:hidden"
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: 1,
                    transition: shouldReduce
                      ? TRANSITION.REDUCED_FADE
                      : { duration: DURATION.SNAPPY, ease: EASE.OUT_STRONG },
                  }}
                  exit={{
                    opacity: 0,
                    transition: shouldReduce
                      ? TRANSITION.REDUCED_FADE
                      : { duration: DURATION.FAST, ease: EASE.EXIT },
                  }}
                />
              </Dialog.Overlay>
              <Dialog.Content asChild forceMount aria-describedby={undefined}>
                <motion.div
                  className="fixed top-0 left-0 bottom-0 z-(--z-drawer) w-[85vw] max-w-sm border-r border-(--line) bg-(--surface) p-5 pt-[calc(1.25rem+var(--sat,0px))] pb-[calc(1.25rem+var(--sab,0px))] pl-[calc(1.25rem+var(--sal,0px))] shadow-(--shadow-elevated) flex flex-col md:hidden"
                  initial={shouldReduce ? { opacity: 0 } : { transform: "translateX(-100%)" }}
                  animate={
                    shouldReduce
                      ? { opacity: 1, transition: TRANSITION.REDUCED_FADE }
                      : { transform: "translateX(0%)", transition: TRANSITION.DRAWER_OPEN }
                  }
                  exit={
                    shouldReduce
                      ? { opacity: 0, transition: TRANSITION.REDUCED_FADE }
                      : { transform: "translateX(-100%)", transition: TRANSITION.DRAWER_CLOSE }
                  }
                  drag={shouldReduce ? false : "x"}
                  dragDirectionLock
                  dragConstraints={{ left: -320, right: 0 }}
                  dragElastic={{ left: 0.08, right: 0 }}
                  dragSnapToOrigin
                  onDragEnd={(_, info) => {
                    if (shouldCloseDrawer(info)) onClose?.();
                  }}
                >
                  <Dialog.Title className="sr-only">{t("navigation")}</Dialog.Title>
                  <nav aria-label={t("navigation")} className="flex flex-col flex-1 min-h-0">
                    <div className="mb-4 flex items-center justify-between shrink-0">
                      <Link
                        href="/"
                        className="text-lg font-bold tracking-tight text-(--text) flex items-center gap-2.5 active:opacity-70 transition-opacity"
                        onClick={() => {
                          onLogoClick?.();
                          onClose?.();
                        }}
                      >
                        <VikiniLogo size="sm" />
                        {t("appName")}
                      </Link>
                      <Dialog.Close asChild>
                        <button
                          type="button"
                          aria-label={t("closeSidebar")}
                          className="touch-target-44 p-2 rounded-full text-(--muted) hover:bg-(--raised) hover:text-(--text) transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                        >
                          <X aria-hidden="true" className="w-5 h-5" />
                        </button>
                      </Dialog.Close>
                    </div>
                    {renderContent(leading, footer)}
                  </nav>
                </motion.div>
              </Dialog.Content>
            </>
          )}
        </AnimatePresence>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
