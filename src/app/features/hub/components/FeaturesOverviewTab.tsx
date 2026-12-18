"use client";

import React from "react";
import { FEATURES_CATALOG } from "@/lib/features/hub/featuresCatalog";
import { OpeningHeroStage } from "./OpeningHeroStage";
import { FeatureHeroSection } from "./FeatureHeroSection";
import { FeaturesBottomSections } from "./FeaturesBottomSections";

interface FeaturesOverviewTabProps {
  onEnterVikini: () => void;
  onOpenLimits: () => void;
}

export function FeaturesOverviewTab({ onEnterVikini, onOpenLimits }: FeaturesOverviewTabProps) {
  return (
    <div>
      <OpeningHeroStage onEnterVikini={onEnterVikini} onOpenLimits={onOpenLimits} />
      {FEATURES_CATALOG.map((feature) => (
        <FeatureHeroSection key={feature.id} feature={feature} onNavigate={onEnterVikini} />
      ))}
      <FeaturesBottomSections onEnterVikini={onEnterVikini} onOpenLimits={onOpenLimits} />
    </div>
  );
}
