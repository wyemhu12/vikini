"use client";

import React from "react";
import type { HeroVisualId } from "@/lib/features/hub/featuresCatalog";
import {
  AutoRouterVisual,
  GoogleDocsVisual,
  LiveDuplexVisual,
  LiveGemsVisual,
  LiveVisionVisual,
  MultiModelVisual,
} from "./visuals/ChatAndLiveVisuals";
import {
  ImageCompareVisual,
  ImageInpaintVisual,
  ImageRgbaVisual,
  NovelCodexVisual,
  NovelEditorVisual,
  NovelExportVisual,
  NovelPromptStudioVisual,
} from "./visuals/StudioAndNovelVisuals";
import {
  DictationEverywhereVisual,
  DictationSmartVisual,
  GemsVersionsVisual,
  PersonaTonesVisual,
  ProjectsRagVisual,
  SecurityAesVisual,
  SecurityByokVisual,
  SecurityTokenVisual,
} from "./visuals/WorkspaceAndSecurityVisuals";

export function FeatureHeroVisual({ visualId }: { visualId: HeroVisualId }) {
  switch (visualId) {
    case "auto-router":
      return <AutoRouterVisual />;
    case "multi-model":
      return <MultiModelVisual />;
    case "google-docs":
      return <GoogleDocsVisual />;
    case "live-duplex":
      return <LiveDuplexVisual />;
    case "live-vision":
      return <LiveVisionVisual />;
    case "live-gems":
      return <LiveGemsVisual />;
    case "image-8k-compare":
      return <ImageCompareVisual />;
    case "image-inpaint":
      return <ImageInpaintVisual />;
    case "image-rgba-svg":
      return <ImageRgbaVisual />;
    case "novel-editor":
      return <NovelEditorVisual />;
    case "novel-codex":
      return <NovelCodexVisual />;
    case "novel-prompt-studio":
      return <NovelPromptStudioVisual />;
    case "novel-export":
      return <NovelExportVisual />;
    case "dictation-smart":
      return <DictationSmartVisual />;
    case "dictation-everywhere":
      return <DictationEverywhereVisual />;
    case "gems-versions":
      return <GemsVersionsVisual />;
    case "persona-tones":
      return <PersonaTonesVisual />;
    case "projects-rag":
      return <ProjectsRagVisual />;
    case "security-aes":
      return <SecurityAesVisual />;
    case "security-ephemeral":
      return <SecurityTokenVisual />;
    case "security-byok":
      return <SecurityByokVisual />;
    default:
      return null;
  }
}
