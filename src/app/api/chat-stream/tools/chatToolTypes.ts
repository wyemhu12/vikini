import type { GeneratedChatImage } from "@/lib/features/chat/streamProtocolTypes";
import type { ImageAccessContext } from "@/lib/features/image-gen/modelCapabilities";

export const CHAT_IMAGE_TOOL_NAME = "generate_image" as const;
export const MAX_CHAT_IMAGE_CALLS_PER_TURN = 2 as const;
export const MAX_TOOL_ROUNDS = 2 as const;
export const MAX_TOOL_CALLS_PER_ROUND = 8 as const;
export const GEMINI_CHAT_IMAGE_MAX_PROMPT_CHARS = 4000 as const;

export const CHAT_IMAGE_ASPECT_RATIOS = [
  "1:1",
  "16:9",
  "9:16",
  "3:2",
  "2:3",
  "4:3",
  "3:4",
] as const;

export type ChatImageAspectRatio = (typeof CHAT_IMAGE_ASPECT_RATIOS)[number];

export interface ChatToolTurnState {
  imageCallCount: number;
  generatedImages: GeneratedChatImage[];
  uploadedStoragePaths: string[];
  imagesPersisted: boolean;
  byokKeyResolved?: boolean;
  resolvedByokKey?: string | null;
}

export interface ChatToolContext {
  userId: string;
  rank: ImageAccessContext["rank"];
  hasByokKey: boolean;
  conversationId: string;
  chatModel: string;
  ephemeral: boolean;
  turnState: ChatToolTurnState;
}

export type ChatToolInlineImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export interface ChatToolInlineImage {
  dataBase64: string;
  mimeType: ChatToolInlineImageMime;
  model: string;
  prompt: string;
  aspectRatio?: string;
}

export interface ChatToolExecutionResult {
  result: string;
  error?: string;
  inlineImages?: ChatToolInlineImage[];
}

export type ChatToolEmitEvent = (event: string, data: unknown) => void;

export type ChatToolExecutor = (
  name: string,
  args: Record<string, unknown>,
  emitEvent: ChatToolEmitEvent,
  signal?: AbortSignal
) => Promise<ChatToolExecutionResult>;
