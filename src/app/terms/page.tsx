// Public Terms of Service page (D10-F04 — no login required).
"use client";

import React from "react";
import { LegalPageShell } from "../features/legal/components/LegalPageShell";
import { useLanguage } from "../features/chat/hooks/useLanguage";

export default function TermsPage() {
  const { t } = useLanguage();

  return (
    <LegalPageShell title={t("legalTermsTitle")} intro={t("legalTermsIntro")} activePage="terms">
      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalTermsAccessTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalTermsAccessBody")}</p>
      </section>

      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalTermsAiTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalTermsAiBody")}</p>
      </section>

      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalTermsAcceptableTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalTermsAcceptableBody")}</p>
      </section>

      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalTermsProjectsTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalTermsProjectsBody")}</p>
      </section>
    </LegalPageShell>
  );
}
