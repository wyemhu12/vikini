import type { Dispatch, SetStateAction } from "react";
import type {
  ActiveImageModelId,
  BatchQuotaInfo,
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

export interface UseImageStudioActionsParams {
  prompt: string;
  negativePrompt: string;
  model: ActiveImageModelId | string;
  mode?: StudioMode;
  aspectRatio: string;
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
  hasMaskStroke?: boolean;
  exportMaskFile?: () => Promise<File | null>;
  onEditMaskSuccess?: () => void;
  generating: boolean;
  showDeleteConfirm: string | null;
  selectedConversationId: string | null;
  language: string;
  t: (key: string) => string;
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
