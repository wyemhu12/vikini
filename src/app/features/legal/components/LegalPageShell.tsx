// /app/features/legal/components/LegalPageShell.tsx
// Public bilingual shell for /privacy and /terms.
// Intentionally renders NO <main> tag because MainLayout.tsx already wraps {children} in <main id="main">.
"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { VikiniLogo } from "@/components/ui/vikini-logo";
import { useLanguage } from "../../chat/hooks/useLanguage";

const LANGUAGES = [
  { id: "vi", label: "Tiếng Việt" },
  { id: "en", label: "English" },
] as const;

interface LegalPageShellProps {
  title: string;
  intro: string;
  activePage: "privacy" | "terms";
  children: React.ReactNode;
}

export function LegalPageShell({ title, intro, activePage, children }: LegalPageShellProps) {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div className="min-h-dvh bg-(--bg) text-(--text)">
      <header className="border-b border-(--line) bg-(--surface)">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg text-sm font-medium text-(--muted) hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>{t("legalBackHome")}</span>
            </Link>
            <span aria-hidden="true" className="text-(--line)">
              /
            </span>
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-sm font-semibold text-(--text)"
            >
              <VikiniLogo size="sm" />
              <span>{t("appName")}</span>
            </Link>
          </div>

          <div
            role="group"
            aria-label={t("languageSwitcherLabel")}
            className="flex rounded-full border border-(--line) bg-(--bg) p-1"
          >
            {LANGUAGES.map((lang) => {
              const active = language === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  lang={lang.id}
                  aria-pressed={active}
                  onClick={() => setLanguage(lang.id)}
                  className={cn(
                    "h-8 rounded-full px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                    active ? "bg-(--text) text-(--bg)" : "text-(--muted) hover:text-(--text)"
                  )}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6 space-y-8">
        <div className="space-y-3 border-b border-(--line) pb-6">
          <h1 className="text-3xl font-semibold tracking-tight text-(--text)">{title}</h1>
          <p className="text-sm text-(--muted)">{t("legalLastUpdated")}</p>
          <p className="text-base leading-relaxed text-(--muted)">{intro}</p>
        </div>

        <div className="space-y-8">{children}</div>
      </article>

      <footer className="border-t border-(--line) bg-(--surface)">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-(--muted) sm:px-6">
          <span>{t("appName")}</span>
          <nav aria-label={t("legalPrivacyTitle")} className="flex items-center gap-4">
            <Link
              href="/privacy"
              aria-current={activePage === "privacy" ? "page" : undefined}
              className={cn(
                "hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded",
                activePage === "privacy" && "font-semibold text-(--text)"
              )}
            >
              {t("legalPrivacyLink")}
            </Link>
            <Link
              href="/terms"
              aria-current={activePage === "terms" ? "page" : undefined}
              className={cn(
                "hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded",
                activePage === "terms" && "font-semibold text-(--text)"
              )}
            >
              {t("legalTermsLink")}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
