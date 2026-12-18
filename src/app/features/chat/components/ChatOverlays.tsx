// /app/features/chat/components/ChatOverlays.tsx
"use client";

import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import ChatModalsSection from "./ChatModalsSection";
import { useLanguage } from "../hooks/useLanguage";
import { buildNavigationCommands } from "../../layout/utils/navigationCommands";
import type {
  LiveContextOption,
  SaveLiveTranscriptPayload,
} from "../../live/components/VikiniLiveOverlay";
import type { UseChatShortcutsReturn } from "./hooks/useChatShortcuts";
import type { UseChatModalsReturn } from "./hooks/useChatModals";
import type { useImageGenController } from "./hooks/useImageGenController";
import type { useProjectNavigation } from "./hooks/useProjectNavigation";

const UpgradeModal = lazy(() => import("@/app/components/UpgradeModal"));
const CommandPalette = lazy(() => import("./CommandPalette"));
const KeyboardShortcutsModal = lazy(() => import("./KeyboardShortcutsModal"));
const VikiniLiveOverlay = lazy(() =>
  import("../../live/components/VikiniLiveOverlay").then((m) => ({ default: m.VikiniLiveOverlay }))
);
const SettingsModal = lazy(() => import("../../image-gen/components/SettingsModal"));

interface ChatOverlaysProps {
  modals: UseChatModalsReturn;
  imageGen: ReturnType<typeof useImageGenController>;
  projectNav: ReturnType<typeof useProjectNavigation>;
  shortcuts: UseChatShortcutsReturn;
  conversations: Array<{ id: string; title?: string }>;
  onNewChat: () => Promise<void>;
  /** Command palette selection (loads the conversation). */
  onSelectConversation: (id: string | null) => Promise<void>;
  liveOverlayOpen?: boolean;
  onLiveOverlayChange?: (open: boolean) => void;
  conversationId?: string | null;
  gemId?: string | null;
  personaId?: string | null;
  onSaveLiveTranscript?: (payload: SaveLiveTranscriptPayload) => Promise<boolean | void>;
}

/**
 * Overlay layer of the chat shell: upgrade modal,
 * chat modals, command palette and keyboard shortcuts (lazy-loaded).
 */
export default function ChatOverlays({
  modals,
  imageGen,
  projectNav,
  shortcuts,
  conversations,
  onNewChat,
  onSelectConversation,
  liveOverlayOpen = false,
  onLiveOverlayChange,
  conversationId = null,
  gemId = null,
  personaId = null,
  onSaveLiveTranscript,
}: ChatOverlaysProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const { closeCommandPalette } = shortcuts;
  const [liveGems, setLiveGems] = useState<LiveContextOption[]>([]);
  const [livePersonas, setLivePersonas] = useState<LiveContextOption[]>([]);
  const [byokSettingsOpen, setByokSettingsOpen] = useState(false);

  useEffect(() => {
    if (!liveOverlayOpen) return;
    let active = true;
    void Promise.all([fetch("/api/gems"), fetch("/api/personas")])
      .then(async ([gRes, pRes]) => {
        if (!active) return;
        if (gRes.ok) {
          const gJson = (await gRes.json()) as { data?: { gems?: LiveContextOption[] } };
          setLiveGems(Array.isArray(gJson.data?.gems) ? gJson.data.gems : []);
        }
        if (pRes.ok) {
          const pJson = (await pRes.json()) as { data?: { personas?: LiveContextOption[] } };
          setLivePersonas(Array.isArray(pJson.data?.personas) ? pJson.data.personas : []);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [liveOverlayOpen]);

  const navCommands = useMemo(
    () =>
      buildNavigationCommands({
        t,
        onNavigate: (href) => {
          closeCommandPalette();
          router.push(href);
        },
      }),
    [t, router, closeCommandPalette]
  );

  return (
    <>
      <Suspense fallback={null}>
        <UpgradeModal
          isOpen={modals.showUpgradeModal}
          onClose={modals.closeUpgradeModal}
          modelName={modals.restrictedModel || ""}
        />
      </Suspense>

      <ChatModalsSection
        showRenameModal={modals.showRenameModal}
        closeRenameModal={modals.closeRenameModal}
        renameValue={modals.renameValue}
        setRenameValue={modals.setRenameValue}
        confirmRename={modals.confirmRename}
        showDeleteMessageModal={modals.showDeleteMessageModal}
        closeDeleteMessageModal={modals.closeDeleteMessageModal}
        confirmDeleteMessage={modals.confirmDeleteMessage}
        showEditImageModal={imageGen.showEditImageModal}
        closeEditImageModal={() => imageGen.setShowEditImageModal(false)}
        editingImagePrompt={imageGen.editingImagePrompt}
        confirmImageEdit={imageGen.confirmImageEdit}
        selectedProjectId={projectNav.selectedProjectId}
        showProjectSettingsModal={projectNav.showProjectSettingsModal}
        closeProjectSettingsModal={projectNav.closeProjectSettings}
        onCreateProjectChat={projectNav.createProjectChat}
        onSelectChat={projectNav.openProjectChat}
      />

      {/* Command Palette */}
      {shortcuts.isCommandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            isOpen={shortcuts.isCommandPaletteOpen}
            onClose={shortcuts.closeCommandPalette}
            onNewChat={() => void onNewChat()}
            onOpenShortcuts={shortcuts.openShortcutsModal}
            extraCommands={navCommands}
            onSelectConversation={(id) => void onSelectConversation(id)}
            conversations={conversations}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts Modal */}
      {shortcuts.isShortcutsModalOpen && (
        <Suspense fallback={null}>
          <KeyboardShortcutsModal
            isOpen={shortcuts.isShortcutsModalOpen}
            onClose={shortcuts.closeShortcutsModal}
          />
        </Suspense>
      )}

      {/* Vikini Live Voice Overlay */}
      {liveOverlayOpen && onLiveOverlayChange && (
        <Suspense fallback={null}>
          <VikiniLiveOverlay
            open={liveOverlayOpen}
            onOpenChange={onLiveOverlayChange}
            contextType="chat"
            conversationId={conversationId}
            gemId={gemId}
            personaId={personaId}
            gems={liveGems}
            personas={livePersonas}
            onOpenSettings={() => setByokSettingsOpen(true)}
            onSaveTranscript={onSaveLiveTranscript}
          />
        </Suspense>
      )}

      {byokSettingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal open={byokSettingsOpen} onOpenChange={setByokSettingsOpen} />
        </Suspense>
      )}
    </>
  );
}
