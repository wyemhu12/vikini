// Public Privacy Policy page (D10-F04 — GDPR Art. 13/14 disclosures, no login required).
"use client";

import React from "react";
import { LegalPageShell } from "../features/legal/components/LegalPageShell";
import { useLanguage } from "../features/chat/hooks/useLanguage";

export default function PrivacyPage() {
  const { t } = useLanguage();

  const processors = [
    t("legalPrivacyProcessorGoogle"),
    t("legalPrivacyProcessorAnthropic"),
    t("legalPrivacyProcessorGroq"),
    t("legalPrivacyProcessorOpenRouter"),
    t("legalPrivacyProcessorOpenUncensored"),
    t("legalPrivacyProcessorVenice"),
    t("legalPrivacyProcessorSupabase"),
    t("legalPrivacyProcessorUpstash"),
  ];

  return (
    <LegalPageShell
      title={t("legalPrivacyTitle")}
      intro={t("legalPrivacyIntro")}
      activePage="privacy"
    >
      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalPrivacyDataTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalPrivacyDataBody")}</p>
      </section>

      <section className="space-y-3 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalPrivacyProcessorsTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalPrivacyProcessorsIntro")}</p>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-(--muted)">
          {processors.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalPrivacySecurityTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalPrivacySecurityBody")}</p>
      </section>

      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalPrivacyRetentionTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalPrivacyRetentionBody")}</p>
      </section>

      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalPrivacyTrainingTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalPrivacyTrainingBody")}</p>
      </section>

      <section className="space-y-2 rounded-2xl border border-(--line) bg-(--surface) p-6">
        <h2 className="text-lg font-semibold text-(--text)">{t("legalPrivacyRightsTitle")}</h2>
        <p className="text-sm leading-relaxed text-(--muted)">{t("legalPrivacyRightsBody")}</p>
      </section>
    </LegalPageShell>
  );
}
