import type { Dispatch, SetStateAction } from "react";
import type { TranslationKey } from "@/lib/utils/translations";
import type {
  ActiveImageModelId,
  BatchQuotaInfo,
  CustomDimensions,
  ImageBackgroundMode,
  ImageOutputMime,
  ImageResolution,
  ImageThinkingLevel,
  LayersPreset,
  PerceptionType,
  SearchGroundingType,
  StudioImageRecord as GeneratedImage,
  StudioMode,
} from "@/types/image-gen";
import type {
  CreateConversationOptions,
  FrontendConversation,
} from "@/lib/features/chat/conversationListHelpers";
import type { StudioErrorDisplay } from "@/lib/features/image-gen/studioHelpers";

export interface StudioExecutionResult {
  successCount: number;
  upscaledCount: number;
  createdCount: number;
  partialFailures?: number;
}

export interface StudioSourceHandoff {
  storagePath: string;
  url: string;
  interactionId?: string;
}

export interface UseImageStudioActionsParams {
  prompt: string;
  negativePrompt: string;
  model: ActiveImageModelId | string;
  mode?: StudioMode;
  aspectRatio: string;
  customDimensions?: CustomDimensions | null;
  resolution: ImageResolution | string;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  searchTypes?: SearchGroundingType[];
  layersPreset?: LayersPreset;
  targetLayerCount?: number;
  perceptionType?: PerceptionType;
  style: string;
  isEnhancerOn: boolean;
  numberOfImages: number;
  referenceImages: File[];
  sourceImage?: GeneratedImage | null;
  sourceStoragePathOverride?: string | null;
  sourceHandoff?: StudioSourceHandoff | null;
  excludeActiveSource?: boolean;
  continueEditTurn?: boolean;
  hasMaskStroke?: boolean;
  hasMarkupStroke?: boolean;
  exportMaskFile?: () => Promise<File | null>;
  exportVisualMarkupFile?: (imageUrl: string) => Promise<File>;
  onEditMaskSuccess?: () => void;
  onMarkupSuccess?: () => void;
  onGenerationComplete?: () => void;
  generating: boolean;
  showDeleteConfirm: string | null;
  selectedConversationId: string | null;
  language: string;
  t: (key: TranslationKey) => string;
  createConversation: (options?: CreateConversationOptions) => Promise<FrontendConversation | null>;
  loadConversation: (id: string) => Promise<void>;
  refreshConversations: () => Promise<void>;
  setSelectedConversationId: (id: string | null) => void;
  setGenerating: Dispatch<SetStateAction<boolean>>;
  setGeneratingLabel: Dispatch<SetStateAction<string | null>>;
  setMobileTab: Dispatch<SetStateAction<"studio" | "results">>;
  setShowApiKeyWarning: Dispatch<SetStateAction<boolean>>;
  setShowError: Dispatch<SetStateAction<StudioErrorDisplay | null>>;
  setShowDeleteConfirm: Dispatch<SetStateAction<string | null>>;
  setBatchQuota: Dispatch<SetStateAction<BatchQuotaInfo>>;
  setQuotaLoaded?: Dispatch<SetStateAction<boolean>>;
  addToPromptHistory: (p: string) => void;
}
export type { GeneratedImage };
