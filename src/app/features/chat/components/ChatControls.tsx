// /app/features/chat/components/ChatControls.tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useLanguage } from "../hooks/useLanguage";

import InputForm from "./InputForm";
import InputModelControls from "./InputModelControls";
import ComposerLeadingControls from "./ComposerLeadingControls";
import ComposerActiveStrip from "./ComposerActiveStrip";

import { ImageGenOptions } from "@/lib/features/image-gen/core/types";
import {
  IMAGE_MODEL_CAPABILITIES,
  type ActiveImageModelId,
  type ImageAccessContext,
} from "@/lib/features/image-gen/modelCapabilities";
import { ChatImageModelSelector } from "./ChatImageModelSelector";
import { UncensoredPromptGuideSheet } from "../../image-gen/components/UncensoredPromptGuideSheet";
import { DURATION, EASE, reducedMotionTransition } from "@/lib/utils/motion";
import { useIsDesktop } from "../../layout/hooks/useIsDesktop";
import { type ThinkingLevel } from "./hooks/useThinkingLevel";

/** Gem info for display */
interface GemInfo {
  name: string;
  icon?: string | null;
  color?: string | null;
}

export interface ChatControlsProps {
  currentModel: string;
  handleModelChange: (model: string) => void;
  isModelAllowed: (model: string) => boolean;
  defaultModelId?: string | null;
  effectiveDefaultModelId?: string;
  onSetDefaultModel?: (model: string | null) => Promise<void> | void;
  isSavingDefaultModel?: boolean;
  webSearchEnabled: boolean;
  toggleWebSearch: () => void;
  alwaysSearch: boolean;
  toggleAlwaysSearch: () => void;
  autoRouterEnabled?: boolean;
  toggleAutoRouter?: () => void;
  compareMode?: boolean;
  compareModelB?: string;
  onSelectCompareModelB?: (model: string) => void;
  toggleCompareMode?: () => void;
  isComparing?: boolean;
  // Thinking Level
  thinkingLevel: ThinkingLevel;
  setThinkingLevel: (level: ThinkingLevel) => void;
  // UI state
  currentGem: GemInfo | null | undefined;
  currentPersona: { name: string; icon: string | null; color: string | null } | null | undefined;
  input: string;
  setInput: (value: string) => void;
  handleSend: (text?: string, fileIds?: string[]) => void;
  handleStop: () => void;
  isStreaming: boolean;
  regenerating: boolean;
  creatingConversation: boolean;
  selectedConversationId: string | null;
  showMobileControls?: boolean;
  disabled?: boolean;
  onImageGen: (prompt: string, options?: ImageGenOptions) => void;
  selectedImageModel?: ActiveImageModelId;
  onSelectImageModel?: (modelId: ActiveImageModelId) => void;
  imageAccessCtx?: ImageAccessContext;
  initialImageMode?: boolean;
  onImageModeConsumed?: () => void;
  // Landing mode
  isLanding?: boolean;
  previewPrompt?: string | null;
  // File manager
  fileCount?: number;
  conversationId?: string | null;
  sentMessageFileIds?: string[];
  ensureConversationId?: () => Promise<string>;
  isSelfInitiatedUploadRef?: React.MutableRefObject<boolean>;
  onOpenLive?: () => void;
}

export default function ChatControls({
  currentModel,
  handleModelChange,
  isModelAllowed,
  defaultModelId,
  effectiveDefaultModelId,
  onSetDefaultModel,
  isSavingDefaultModel,
  // Web search state
  webSearchEnabled,
  toggleWebSearch,
  alwaysSearch,
  toggleAlwaysSearch,
  autoRouterEnabled = false,
  toggleAutoRouter,
  compareMode = false,
  compareModelB,
  onSelectCompareModelB,
  toggleCompareMode,
  isComparing = false,
  // Thinking Level
  thinkingLevel,
  setThinkingLevel,
  // UI state
  currentGem,
  currentPersona,
  input,
  setInput,
  handleSend,
  handleStop,
  onImageGen,
  selectedImageModel,
  onSelectImageModel,
  imageAccessCtx,
  isStreaming,
  regenerating,
  creatingConversation,
  // IDs
  selectedConversationId,
  showMobileControls = true,
  initialImageMode = false,
  onImageModeConsumed,
  // Landing mode
  isLanding = false,
  previewPrompt = null,
  // File manager
  fileCount = 0,
  conversationId = null,
  sentMessageFileIds = [],
  ensureConversationId,
  isSelfInitiatedUploadRef,
  onOpenLive,
}: ChatControlsProps) {
  // Display value: show preview prompt when hovering, otherwise show actual input
  const displayValue = previewPrompt !== null ? previewPrompt : input;
  const isShowingPreview = previewPrompt !== null && previewPrompt !== "";
  const isBusy = isStreaming || regenerating || Boolean(isComparing);

  const { t } = useLanguage();
  const [filesOpen, setFilesOpen] = useState(false);

  useEffect(() => {
    setFilesOpen(false);
  }, [selectedConversationId]);

  if (filesOpen && fileCount === 0) {
    setFilesOpen(false);
  }

  const isDesktop = useIsDesktop();
  const shouldReduce = useReducedMotion();
  const effectiveFilesOpen = filesOpen && fileCount > 0 && Boolean(conversationId);
  const controlsVisible = isDesktop || showMobileControls;

  const wasRegeneratingRef = useRef(false);
  const pendingRegenerateFocusRef = useRef(false);
  const focusRafRef = useRef<number | null>(null);

  useEffect(() => {
    const activeStream = isStreaming || Boolean(isComparing);

    if (regenerating && !wasRegeneratingRef.current && typeof document !== "undefined") {
      const activeEl = document.activeElement;
      const mainEl = document.getElementById("main-content");
      if (activeEl === document.body || (mainEl && mainEl.contains(activeEl))) {
        pendingRegenerateFocusRef.current = true;
      }
    }

    if (pendingRegenerateFocusRef.current && activeStream && typeof document !== "undefined") {
      if (focusRafRef.current !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(focusRafRef.current);
      }
      focusRafRef.current = requestAnimationFrame(() => {
        focusRafRef.current = null;
        pendingRegenerateFocusRef.current = false;
        const stopBtn = document.querySelector<HTMLButtonElement>("[data-chat-stop-button='true']");
        if (stopBtn && (controlsVisible || isDesktop) && !stopBtn.disabled) {
          stopBtn.focus();
          return;
        }
        document.getElementById("main-content")?.focus();
      });
    } else if (
      !regenerating &&
      wasRegeneratingRef.current &&
      pendingRegenerateFocusRef.current &&
      !activeStream &&
      typeof document !== "undefined"
    ) {
      pendingRegenerateFocusRef.current = false;
      if (document.activeElement === document.body) {
        document.getElementById("main-content")?.focus();
      }
    }

    wasRegeneratingRef.current = regenerating;
    return () => {
      if (focusRafRef.current !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(focusRafRef.current);
        focusRafRef.current = null;
      }
    };
  }, [controlsVisible, isComparing, isDesktop, isStreaming, regenerating]);

  return (
    <motion.div
      initial={false}
      animate={
        shouldReduce
          ? { opacity: controlsVisible ? 1 : 0 }
          : {
              transform: controlsVisible ? "translateY(0%)" : "translateY(100%)",
            }
      }
      transition={reducedMotionTransition(shouldReduce, {
        duration: DURATION.NORMAL,
        ease: EASE.ENTER,
      })}
      className={`
        w-full max-w-3xl xl:max-w-[50rem] mx-auto
        ${shouldReduce && !controlsVisible ? "pointer-events-none" : ""}
        ${
          isLanding
            ? "relative z-40 px-0"
            : "pt-3 md:pt-0 pb-[calc(1.5rem+var(--sab,0px))] md:pb-6 shadow-(--shadow-elevated) md:shadow-none fixed bottom-0 left-0 right-0 z-40 bg-(--surface)/95 backdrop-blur-xl md:bg-transparent md:backdrop-blur-none md:static pl-[calc(1rem+var(--sal,0px))] pr-[calc(1rem+var(--sar,0px))] sm:pl-[calc(1.5rem+var(--sal,0px))] sm:pr-[calc(1.5rem+var(--sar,0px))] md:px-8"
        }
      `}
    >
      {/* Input Box Wrapper */}
      <div className="relative group">
        <div
          aria-hidden="true"
          data-testid="composer-horizon-glow"
          className="pointer-events-none absolute -inset-x-6 -inset-y-3 rounded-4xl composer-horizon-glow"
        />
        <div className="pointer-events-none absolute -inset-0.5 bg-(--accent) rounded-4xl opacity-0 group-focus-within:opacity-10 transition-opacity duration-200 blur-lg" />
        <div className="relative z-10">
          <InputForm
            input={isShowingPreview ? displayValue : input}
            onChangeInput={setInput}
            onSubmit={(fileIds) => handleSend(undefined, fileIds)}
            onStop={handleStop}
            onImageGen={onImageGen}
            imagePromptMaxChars={
              selectedImageModel
                ? IMAGE_MODEL_CAPABILITIES[selectedImageModel].maxPromptChars
                : undefined
            }
            imageModeControls={
              selectedImageModel && onSelectImageModel && imageAccessCtx ? (
                <div className="flex items-center gap-1.5">
                  <UncensoredPromptGuideSheet
                    model={selectedImageModel}
                    prompt={input}
                    onPromptChange={setInput}
                    maxPromptChars={IMAGE_MODEL_CAPABILITIES[selectedImageModel].maxPromptChars}
                    compact
                    disabled={creatingConversation || regenerating || Boolean(isComparing)}
                  />
                  <ChatImageModelSelector
                    value={selectedImageModel}
                    onChange={onSelectImageModel}
                    accessCtx={imageAccessCtx}
                    disabled={creatingConversation || regenerating || Boolean(isComparing)}
                    expandDown={isLanding}
                  />
                </div>
              ) : undefined
            }
            disabled={creatingConversation || regenerating || Boolean(isComparing)} // Only disable completely if creating new conv, regenerating, or comparing
            isStreaming={isStreaming || Boolean(isComparing)} // Pass streaming state
            conversationId={selectedConversationId}
            initialImageMode={initialImageMode}
            onImageModeConsumed={onImageModeConsumed}
            isPreview={isShowingPreview}
            sentMessageFileIds={sentMessageFileIds}
            ensureConversationId={ensureConversationId}
            isSelfInitiatedUploadRef={isSelfInitiatedUploadRef}
            onOpenLive={onOpenLive}
            activeContextStrip={
              <ComposerActiveStrip
                currentModel={currentModel}
                webSearchEnabled={webSearchEnabled}
                toggleWebSearch={toggleWebSearch}
                alwaysSearch={alwaysSearch}
                autoRouterEnabled={autoRouterEnabled}
                toggleAutoRouter={toggleAutoRouter}
                compareMode={compareMode}
                compareModelB={compareModelB}
                onSelectCompareModelB={onSelectCompareModelB}
                toggleCompareMode={toggleCompareMode}
                isModelAllowed={isModelAllowed}
                isComparing={isComparing}
                currentGem={currentGem ?? null}
                currentPersona={currentPersona ?? null}
                conversationId={selectedConversationId}
                fileCount={fileCount}
                fileConversationId={conversationId}
                filesOpen={effectiveFilesOpen}
                onFilesOpenChange={setFilesOpen}
              />
            }
            renderLeadingControls={({ openFilePicker, attachDisabled }) => (
              <ComposerLeadingControls
                currentModel={currentModel}
                webSearchEnabled={webSearchEnabled}
                toggleWebSearch={toggleWebSearch}
                alwaysSearch={alwaysSearch}
                toggleAlwaysSearch={toggleAlwaysSearch}
                autoRouterEnabled={autoRouterEnabled}
                toggleAutoRouter={toggleAutoRouter}
                compareMode={compareMode}
                compareModelB={compareModelB}
                onSelectCompareModelB={onSelectCompareModelB}
                toggleCompareMode={toggleCompareMode}
                isComparing={isComparing}
                thinkingLevel={thinkingLevel}
                setThinkingLevel={setThinkingLevel}
                currentGem={currentGem ?? null}
                currentPersona={currentPersona ?? null}
                conversationId={selectedConversationId}
                ensureConversationId={ensureConversationId}
                fileCount={fileCount}
                fileConversationId={conversationId}
                onOpenFiles={() => setFilesOpen(true)}
                onSelectModel={handleModelChange}
                isModelAllowed={isModelAllowed}
                defaultModelId={defaultModelId}
                effectiveDefaultModelId={effectiveDefaultModelId}
                onSetDefaultModel={onSetDefaultModel}
                isSavingDefaultModel={isSavingDefaultModel}
                onAttach={openFilePicker}
                attachDisabled={attachDisabled}
                localSamplingDisabled={isBusy}
                expandDown={isLanding}
              />
            )}
            trailingControls={
              <InputModelControls
                currentModel={currentModel}
                onSelectModel={handleModelChange}
                isModelAllowed={isModelAllowed}
                defaultModelId={defaultModelId}
                effectiveDefaultModelId={effectiveDefaultModelId}
                onSetDefaultModel={onSetDefaultModel}
                isSavingDefaultModel={isSavingDefaultModel}
                thinkingLevel={thinkingLevel}
                setThinkingLevel={setThinkingLevel}
                disabled={isBusy}
                expandDown={isLanding}
              />
            }
          />
        </div>
      </div>

      {!isLanding && (
        <div className="mt-3 text-center">
          <p className="truncate text-xs text-(--faint) cursor-default">{t("aiDisclaimer")}</p>
        </div>
      )}
    </motion.div>
  );
}
