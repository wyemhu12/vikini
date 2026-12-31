// /app/features/chat/components/ChatBubble.tsx
"use client";

import React, { useMemo, useState, useEffect, useRef, useCallback, useDeferredValue } from "react";
import dynamic from "next/dynamic";
import { motion, useReducedMotion } from "framer-motion";
import { ImageIcon } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { supportsFieldSizingContent } from "@/lib/utils/cssSupports";
import { logger } from "@/lib/utils/logger";
import { TRANSITION } from "@/lib/utils/motion";
import { toast } from "@/lib/store/toastStore";
import type { FileItem } from "@/types/files";
import { useLanguage } from "../hooks/useLanguage";
import { extractThinking } from "./markdownConfig";
import { AssistantBubbleHeader } from "./AssistantBubbleHeader";
import { BubbleMarkdown } from "./BubbleMarkdown";
import { TypingDots, ThinkingBlock, PartialMessageStatusBadges } from "./BubbleHelpers";
import { StreamingActivityBar } from "./StreamingActivityBar";
import { ChatBubbleFooter } from "./ChatBubbleFooter";
import SourceLinks from "./SourceLinks";
import ImageGenPreview from "./ImageGenPreview";
import { FileInMessage } from "./FileInMessage";
import { parseLegacyNotice } from "@/lib/features/chat/legacyNotice";
import { resolveChatModelDisplay } from "@/lib/core/modelPicker";
import type { ThinkingStatsSnapshot, LocalStreamProgress } from "@/lib/features/chat/thinkingStats";
import { formatLocalProgressText, type StreamActivity } from "@/lib/features/chat/streamActivity";
import { EmptyReasoningNotice } from "./EmptyReasoningNotice";
import type { AutoRouteMeta } from "@/lib/features/chat/streamProtocol";
import type { ThinkingLevel } from "./hooks/useThinkingLevel";

export interface MessageMeta {
  type?: string;
  imageUrl?: string;
  prompt?: string;
  attachment?: { url: string };
  fileIds?: string[];
  totalTokenCount?: number;
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  thinkingStats?: ThinkingStatsSnapshot;
  localProgress?: LocalStreamProgress;
  streamActivity?: StreamActivity;
  autoRoute?: AutoRouteMeta;
  isPartial?: boolean;
  aborted?: boolean;
  status?: string;
  isSaving?: boolean;
  saveFailed?: boolean;
  clientMessageId?: string;
  [key: string]: unknown;
}

export interface ChatMessage {
  role: string;
  content: string;
  id?: string;
  sources?: unknown[];
  urlContext?: unknown[];
  meta?: MessageMeta;
  [key: string]: unknown;
}

export interface ChatBubbleProps {
  message: ChatMessage;
  role?: string;
  content?: string;
  sources?: unknown[];
  urlContext?: unknown[];
  isLastAssistant?: boolean;
  canRegenerate?: boolean;
  regenerating?: boolean;
  isStreaming?: boolean;
  isSpeaking?: boolean;
  conversationId?: string;
  onRegenerate?: (message: ChatMessage) => void;
  onContinue?: (message: ChatMessage) => void;
  onRetrySave?: (message: ChatMessage) => void;
  onEdit?: (message: ChatMessage, newContent: string) => void;
  onDelete?: (messageId: string) => void;
  onImageRegenerate?: (message: ChatMessage) => void;
  onImageEdit?: (message: ChatMessage) => void;
  onSpeak?: (messageId: string, content: string) => void;
  onBranch?: (messageId: string) => void;
  isBranching?: boolean;
  onRegenerateLowerThinking?: (message: ChatMessage, newLevel: ThinkingLevel) => void;
  lowerThinkingLevel?: ThinkingLevel | null;
}

const FileLightbox = dynamic(() => import("./FileLightbox"), { ssr: false });

export const ChatBubble = React.memo(
  function ChatBubble(props: ChatBubbleProps) {
    const {
      message,
      conversationId,
      isLastAssistant,
      isStreaming,
      onRegenerateLowerThinking,
      lowerThinkingLevel,
    } = props;
    const { t } = useLanguage();
    const shouldReduce = useReducedMotion();

    const safeMessage = useMemo((): ChatMessage => {
      const b =
        message && typeof message === "object" ? message : { role: "assistant", content: "" };
      const urlContext =
        [b.urlContext, props.urlContext, b.meta?.urlContext].find(
          (list): list is NonNullable<ChatMessage["urlContext"]> =>
            Array.isArray(list) && list.length > 0
        ) ?? [];
      return {
        role: b.role || props.role || "assistant",
        content: b.content || props.content || "",
        sources: b.sources || props.sources || [],
        urlContext,
        id: b.id,
        meta: b.meta || {},
      };
    }, [message, props.role, props.content, props.sources, props.urlContext]);

    const isBot = safeMessage.role === "assistant";
    const messageModel = safeMessage.meta?.model;
    const modelLabel = useMemo(() => {
      if (!isBot) return undefined;
      const display = resolveChatModelDisplay(messageModel);
      if (display.status === "legacy") return `${display.name} ${t("modelLegacySuffix")}`;
      if (display.status === "retired" && display.name !== "AI") {
        return `${display.name} ${t("modelRetiredSuffix")}`;
      }
      return display.name;
    }, [isBot, messageModel, t]);
    const [isEditing, setIsEditing] = useState(false);
    const [editContent, setEditContent] = useState(safeMessage.content);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [copied, setCopied] = useState(false);
    const [lightboxFile, setLightboxFile] = useState<FileItem | null>(null);
    const [lightboxMounted, setLightboxMounted] = useState(false);

    useEffect(() => {
      if (lightboxFile) setLightboxMounted(true);
    }, [lightboxFile]);

    useEffect(() => {
      setEditContent(safeMessage.content);
    }, [safeMessage.content]);
    useEffect(() => {
      if (isEditing && textareaRef.current) {
        textareaRef.current.focus();
        if (!supportsFieldSizingContent()) {
          textareaRef.current.style.height = "auto";
          textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
        }
      }
    }, [isEditing]);

    const handleCopyMessage = useCallback(async () => {
      try {
        await navigator.clipboard.writeText(safeMessage.content || "");
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err: unknown) {
        logger.error("[ChatBubble] Failed to copy message:", err);
        toast.error(t("describeCopyFailed"));
      }
    }, [safeMessage.content, t]);

    const { onRegenerate, onSpeak } = props;
    const handleRegenerateClick = useCallback(
      () => onRegenerate?.(safeMessage),
      [onRegenerate, safeMessage]
    );
    const handleSpeakClick = useCallback(() => {
      if (safeMessage.id) onSpeak?.(safeMessage.id, safeMessage.content || "");
    }, [onSpeak, safeMessage.id, safeMessage.content]);

    const handleSaveEdit = () => {
      if (editContent.trim() !== safeMessage.content) props.onEdit?.(safeMessage, editContent);
      setIsEditing(false);
    };

    const legacyNoticeResult = useMemo(
      () => (isBot ? parseLegacyNotice(safeMessage.content || "") : null),
      [safeMessage.content, isBot]
    );

    const effectiveRawContent = legacyNoticeResult
      ? legacyNoticeResult.cleanContent
      : safeMessage.content || "";

    const streamActivity = safeMessage.meta?.streamActivity ?? null;
    const {
      thought,
      rest: displayContent,
      isThinking: isStreamThinking,
    } = useMemo(() => {
      if (!isBot) return { thought: null, rest: effectiveRawContent, isThinking: false };
      const extracted = extractThinking(effectiveRawContent);
      const metaReasoning =
        typeof safeMessage.meta?.reasoning === "string" ? safeMessage.meta.reasoning : null;
      const activeThinkingPhase = Boolean(
        isStreaming && isLastAssistant && streamActivity?.phase === "thinking"
      );
      if (metaReasoning) {
        return {
          thought: metaReasoning,
          rest: extracted.rest,
          isThinking:
            activeThinkingPhase ||
            Boolean(isStreaming && isLastAssistant && !extracted.rest.trim()),
        };
      }
      return {
        ...extracted,
        isThinking: extracted.isThinking || activeThinkingPhase,
      };
    }, [
      effectiveRawContent,
      isBot,
      safeMessage.meta?.reasoning,
      isStreaming,
      isLastAssistant,
      streamActivity?.phase,
    ]);

    const deferredDisplayContent = useDeferredValue(displayContent);
    const generatedImages = useMemo(() => {
      if (safeMessage.meta?.type === "image_gen") return [];
      const list = safeMessage.meta?.generatedImages;
      return Array.isArray(list) ? list : [];
    }, [safeMessage.meta?.generatedImages, safeMessage.meta?.type]);
    const hasContent =
      Boolean(displayContent?.trim()) || Boolean(thought?.trim()) || generatedImages.length > 0;
    const localProgress = safeMessage.meta?.localProgress;
    const typingStatusText = useMemo(
      () => formatLocalProgressText(localProgress, t),
      [localProgress, t]
    );

    const isLoading = isBot && isLastAssistant && (props.regenerating || !hasContent);
    const useActivityBar = Boolean(
      isBot && isStreaming && isLastAssistant && (streamActivity || localProgress)
    );
    const showStandaloneTyping =
      !useActivityBar &&
      (isLoading ||
        (isBot &&
          isLastAssistant &&
          (isStreamThinking || Boolean(localProgress)) &&
          !displayContent.trim()));
    const showInlineCursor = Boolean(
      isStreaming && isLastAssistant && (!streamActivity || streamActivity.phase === "responding")
    );

    return (
      <motion.div
        initial={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(8px)" }}
        animate={shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
        transition={shouldReduce ? TRANSITION.REDUCED_FADE : TRANSITION.EXIT_FAST}
        className={`group flex w-full flex-col py-3.5 ${isBot ? "" : "items-end"}`}
      >
        <div
          className={`relative flex flex-col min-w-0 ${isBot ? "w-full" : "items-end max-w-[85%]"}`}
        >
          {isBot && (
            <AssistantBubbleHeader
              isLoading={isLoading}
              isStreaming={isStreaming}
              isStreamThinking={isStreamThinking}
              modelName={safeMessage.meta?.model as string | undefined}
              modelLabel={modelLabel}
              autoRoute={safeMessage.meta?.autoRoute}
            />
          )}
          <div
            className={`flex flex-col gap-2 min-w-0 ${isBot ? "items-start w-full" : "items-end max-w-full"}`}
          >
            <div
              className={`relative rounded-2xl text-base leading-relaxed transition-colors min-w-0 max-w-full ${
                isBot ? "px-1 text-(--text) w-full" : "bg-(--raised) px-4 py-2.5 text-(--text)"
              }`}
            >
              {isEditing ? (
                <div className="flex flex-col gap-2 w-full max-w-full min-w-[min(60vw,18rem)] md:w-[min(60vw,32rem)]">
                  <Textarea
                    ref={textareaRef}
                    value={editContent}
                    onChange={(e) => {
                      setEditContent(e.target.value);
                      if (!supportsFieldSizingContent()) {
                        const sp = e.target.closest(".overflow-y-auto");
                        const st = sp?.scrollTop ?? 0;
                        e.target.style.height = "auto";
                        e.target.style.height = `${e.target.scrollHeight}px`;
                        if (sp) sp.scrollTop = st;
                      }
                    }}
                    className="w-full [field-sizing:content] bg-(--surface) text-(--text) p-3 rounded-md outline-none resize-none overflow-hidden font-mono text-sm leading-6 border border-(--line) min-h-[40px] focus-visible:ring-1 focus-visible:ring-(--ring)"
                    rows={1}
                  />
                  <div className="flex justify-end gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="touch-target-44 px-3 py-1.5 text-xs font-bold bg-(--raised) hover:bg-(--raised-hover) hover:text-(--text) rounded-md transition-[background-color,color,filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) text-(--muted)"
                    >
                      {t("cancel")}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="touch-target-44 px-3 py-1.5 text-xs font-bold bg-(--accent) text-(--on-accent) hover:brightness-110 rounded-md transition-[background-color,color,filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) shadow-sm"
                    >
                      {t("save")}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className="flex flex-col w-full min-w-0 overflow-hidden"
                  aria-busy={isStreaming && isLastAssistant}
                >
                  {thought && typeof thought === "string" && (
                    <ThinkingBlock
                      content={thought}
                      t={t}
                      stats={safeMessage.meta?.thinkingStats}
                    />
                  )}
                  {showStandaloneTyping ? (
                    <div
                      role={isStreaming ? undefined : "status"}
                      aria-label={isStreaming ? undefined : typingStatusText || t("aiIsTyping")}
                    >
                      <TypingDots statusText={typingStatusText} />
                    </div>
                  ) : (
                    <>
                      {!isBot &&
                        safeMessage.meta?.fileIds &&
                        safeMessage.meta.fileIds.length > 0 &&
                        conversationId && (
                          <FileInMessage
                            conversationId={conversationId}
                            fileIds={safeMessage.meta.fileIds as string[]}
                            onClick={setLightboxFile}
                          />
                        )}
                      {isBot &&
                      !isStreaming &&
                      !safeMessage.meta?.isPartial &&
                      generatedImages.length === 0 &&
                      (Boolean(safeMessage.meta?.emptyAnswerReason) ||
                        (!displayContent.trim() && Boolean(thought)) ||
                        Boolean(legacyNoticeResult)) ? (
                        <>
                          {displayContent.trim() ? (
                            <BubbleMarkdown
                              content={deferredDisplayContent}
                              isBot={isBot}
                              isStreaming={isStreaming}
                              isLastAssistant={isLastAssistant}
                              showInlineCursor={showInlineCursor}
                            />
                          ) : null}
                          <EmptyReasoningNotice
                            reason={
                              (safeMessage.meta?.emptyAnswerReason as
                                | "length"
                                | "no_content"
                                | undefined) || legacyNoticeResult?.reason
                            }
                            onRegenerate={handleRegenerateClick}
                            onRegenerateLowerThinking={
                              onRegenerateLowerThinking && lowerThinkingLevel
                                ? () => onRegenerateLowerThinking(safeMessage, lowerThinkingLevel)
                                : undefined
                            }
                            lowerThinkingLevel={lowerThinkingLevel}
                          />
                        </>
                      ) : displayContent.trim() || !useActivityBar ? (
                        <BubbleMarkdown
                          content={deferredDisplayContent}
                          isBot={isBot}
                          isStreaming={isStreaming}
                          isLastAssistant={isLastAssistant}
                          showInlineCursor={showInlineCursor}
                        />
                      ) : null}
                      {useActivityBar && (
                        <StreamingActivityBar
                          activity={streamActivity}
                          localProgress={localProgress}
                          isStreaming={true}
                          hasDisplayContent={Boolean(displayContent.trim())}
                        />
                      )}
                    </>
                  )}
                </div>
              )}

              {isBot && generatedImages.length > 0 && (
                <div className="mt-3 flex flex-col gap-3">
                  {generatedImages.map((img, idx) => (
                    <ImageGenPreview
                      key={img.storagePath || `${img.url}-${idx}`}
                      message={{
                        ...safeMessage,
                        id: safeMessage.id ? `${safeMessage.id}-img-${idx}` : `chat-img-${idx}`,
                        meta: {
                          ...safeMessage.meta,
                          type: "image_gen",
                          imageUrl: img.url,
                          prompt: img.prompt,
                          originalOptions: {
                            model: img.model,
                            aspectRatio: img.aspectRatio,
                            resolution: img.resolution,
                          },
                          attachment: {
                            url: img.url,
                          },
                        },
                      }}
                      onRegenerate={props.onImageRegenerate}
                      onEdit={props.onImageEdit}
                    />
                  ))}
                </div>
              )}

              {isBot &&
                safeMessage.meta?.type === "image_gen" &&
                (safeMessage.meta?.attachment?.url ? (
                  <ImageGenPreview
                    message={safeMessage}
                    onRegenerate={props.onImageRegenerate}
                    onEdit={props.onImageEdit}
                  />
                ) : (
                  <div className="mt-4 rounded-xl overflow-hidden border border-(--line) max-w-sm animate-pulse">
                    <div className="aspect-square bg-(--raised) flex items-center justify-center">
                      <ImageIcon className="w-12 h-12 text-(--muted)/40" />
                    </div>
                    <div className="px-3 py-2 bg-(--surface) border-t border-(--line)">
                      <div className="h-3 bg-(--raised) rounded w-3/4" />
                    </div>
                  </div>
                ))}

              {isBot && (
                <SourceLinks
                  sources={safeMessage.sources ?? []}
                  ragSources={
                    Array.isArray(safeMessage.meta?.ragSources)
                      ? safeMessage.meta.ragSources
                      : undefined
                  }
                  urlContext={safeMessage.urlContext ?? []}
                />
              )}

              {/* Status badges for partial / interrupted messages */}
              {isBot && safeMessage.meta?.isPartial && !isLoading && (
                <PartialMessageStatusBadges
                  status={safeMessage.meta?.status}
                  isSaving={safeMessage.meta?.isSaving}
                  saveFailed={safeMessage.meta?.saveFailed}
                  onRetrySave={() => props.onRetrySave?.(safeMessage)}
                  t={t}
                />
              )}
            </div>

            <ChatBubbleFooter
              isBot={isBot}
              isLoading={Boolean(isLoading)}
              isEditing={isEditing}
              isImageGen={safeMessage.meta?.type === "image_gen"}
              meta={safeMessage.meta}
              actionsProps={{
                isBot,
                messageId: safeMessage.id,
                copied,
                canRegenerate: props.canRegenerate,
                regenerating: props.regenerating,
                isPartial: Boolean(safeMessage.meta?.isPartial),
                isLastAssistant: props.isLastAssistant,
                isSpeaking: props.isSpeaking,
                isBranching: props.isBranching,
                onCopy: handleCopyMessage,
                onEdit: !isBot ? () => setIsEditing(true) : undefined,
                onRegenerate: props.onRegenerate ? handleRegenerateClick : undefined,
                onContinue: props.onContinue ? () => props.onContinue?.(safeMessage) : undefined,
                onDelete: props.onDelete,
                onSpeak:
                  isBot && Boolean(safeMessage.id) && props.onSpeak ? handleSpeakClick : undefined,
                onBranch: props.onBranch,
                alwaysVisible: isBot && Boolean(props.isLastAssistant),
              }}
            />
          </div>
        </div>

        {lightboxMounted && (
          <FileLightbox file={lightboxFile} onClose={() => setLightboxFile(null)} />
        )}
      </motion.div>
    );
  },
  (p, n) =>
    p.message === n.message &&
    p.urlContext === n.urlContext &&
    p.message?.meta?.thinkingStats === n.message?.meta?.thinkingStats &&
    p.message?.meta?.localProgress === n.message?.meta?.localProgress &&
    p.message?.meta?.streamActivity === n.message?.meta?.streamActivity &&
    p.message?.meta?.generatedImages === n.message?.meta?.generatedImages &&
    p.isLastAssistant === n.isLastAssistant &&
    p.regenerating === n.regenerating &&
    p.isStreaming === n.isStreaming &&
    p.canRegenerate === n.canRegenerate &&
    p.onRegenerate === n.onRegenerate &&
    p.onRegenerateLowerThinking === n.onRegenerateLowerThinking &&
    p.lowerThinkingLevel === n.lowerThinkingLevel &&
    p.onContinue === n.onContinue &&
    p.onRetrySave === n.onRetrySave &&
    p.onEdit === n.onEdit &&
    p.onDelete === n.onDelete &&
    p.onImageRegenerate === n.onImageRegenerate &&
    p.onImageEdit === n.onImageEdit &&
    p.isSpeaking === n.isSpeaking &&
    p.onSpeak === n.onSpeak &&
    p.onBranch === n.onBranch &&
    p.isBranching === n.isBranching &&
    p.conversationId === n.conversationId
);

export default ChatBubble;
