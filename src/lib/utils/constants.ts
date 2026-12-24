// Centralized constants for the application
// This file contains magic strings and numbers used throughout the codebase

/**
 * Message roles
 */
export const MESSAGE_ROLES = {
  USER: "user",
  ASSISTANT: "assistant",
} as const;

export type MessageRole = (typeof MESSAGE_ROLES)[keyof typeof MESSAGE_ROLES];

/**
 * Model identifiers (avoid magic strings)
 */
export const MODEL_IDS = {
  IMAGE_STUDIO: "vikini-image-studio",
  NOVELCRAFTER: "vikini-novelcrafter",
  USER_TEMPLATES_STORE: "user_templates_store",
  // Gemini 4 models
  GEMINI_4_HYDROGEN: "gemini-4-hydrogen",
  GEMINI_4_NEON: "gemini-4-neon",
  // Gemini Decisions API
  GEMINI_DECISION_1: "gemini-decision-1",
  // Claude 5.5 models
  CLAUDE_SONNET_55: "claude-sonnet-5-5",
  CLAUDE_HAIKU_55: "claude-haiku-5-5",
  // OpenUncensored models (https://api.openuncensored.com/v1)
  DEEPSEEK_V41_FLASH_UNCENSORED: "deepseek-v4.1-flash-1214-uncensored-thinking",
  KIMI_K31_PRO_UNCENSORED: "kimi-k3.1-pro-uncensored",
  QWEN4_35B_A3B_UNCENSORED: "qwen4-35b-a3b-uncensored",
  MIMO_V26_FLASH_UNCENSORED: "mimo-v2.6-flash-uncensored-thinking",
  GLM_53_UNCENSORED: "glm-5.3-uncensored",
  // Venice AI models (https://api.venice.ai/api/v1)
  VENICE_MISTRAL_UNCENSORED_1_2: "venice-uncensored-1-2",
  // Grok (via OpenRouter)
  GROK_47: "x-ai/grok-4.7",
  // Z.ai / GLM 5.2 (via OpenRouter)
  GLM_52: "z-ai/glm-5.2",
  // Groq (Free Tier)
  GROQ_GPT_OSS_120B: "openai/gpt-oss-120b",
  // Local LLM (Strata Engine)
  STRATA_LOCAL: "strata-local",
} as const;

export type ModelId = (typeof MODEL_IDS)[keyof typeof MODEL_IDS];

/**
 * Gemini Live API & Smart Dictation model identifiers
 */
export const LIVE_MODEL_IDS = {
  TRANSCRIBE_LIVE: "gemini-transcribe-live-1",
  LIVE_1: "gemini-live-1",
  LIVE_DUPLEX_1: "gemini-live-duplex-1",
} as const;

export type LiveModelId = (typeof LIVE_MODEL_IDS)[keyof typeof LIVE_MODEL_IDS];

/**
 * Claude model mapping to API formats
 */
export const CLAUDE_API_MODELS = {
  // OpenRouter format
  OPENROUTER: {
    [MODEL_IDS.CLAUDE_SONNET_55]: "anthropic/claude-sonnet-5.5",
    [MODEL_IDS.CLAUDE_HAIKU_55]: "anthropic/claude-haiku-5.5",
  },
  // Native Anthropic format
  ANTHROPIC: {
    [MODEL_IDS.CLAUDE_SONNET_55]: "claude-sonnet-5-5",
    [MODEL_IDS.CLAUDE_HAIKU_55]: "claude-haiku-5-5",
  },
} as const;

/**
 * Server-side allowlists for image generation & editing models
 */
export const ALLOWED_GENERATE_IMAGE_MODELS = [
  "gemini-nano-banana-3",
  "gemini-nano-banana-2.1",
  "gemini-3.1-flash-image",
  "qwen-image-3-uncensored",
  "chroma",
  "lustify-v8",
] as const;

export const ALLOWED_EDIT_IMAGE_MODELS = [
  "gemini-nano-banana-3",
  "gemini-nano-banana-2.1",
  "gemini-3.1-flash-image",
] as const;

/**
 * Default limits and configurations
 */
export const DEFAULT_LIMITS = {
  RECENT_MESSAGES: 50,
  CONTEXT_MESSAGES: 100,
  MAX_TITLE_LENGTH: 100,
  MAX_CONTENT_LENGTH: 100000,
} as const;

export type DefaultLimit = (typeof DEFAULT_LIMITS)[keyof typeof DEFAULT_LIMITS];

/**
 * Cache TTLs in seconds
 */
export const CACHE_TTL = {
  CONVERSATIONS_LIST: 60, // 1 minute
  GEMS_LIST: 300, // 5 minutes
  GEM_INSTRUCTIONS: 3600, // 1 hour
} as const;

export type CacheTTL = (typeof CACHE_TTL)[keyof typeof CACHE_TTL];

/**
 * Conversation default values
 */
export const CONVERSATION_DEFAULTS = {
  TITLE: "New Chat",
  TITLE_VIETNAMESE: "New Chat", // Could be translated
} as const;

/**
 * Schema format types (for database column naming)
 */
export const SCHEMA_FORMAT = {
  SNAKE_CASE: "snake_case",
  CAMEL_CASE: "camelCase",
} as const;

export type SchemaFormat = (typeof SCHEMA_FORMAT)[keyof typeof SCHEMA_FORMAT];

/**
 * API response status codes
 */
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNPROCESSABLE_ENTITY: 422,
  RATE_LIMIT_EXCEEDED: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type HttpStatus = (typeof HTTP_STATUS)[keyof typeof HTTP_STATUS];

/**
 * Rate limit configurations
 */
export const RATE_LIMIT = {
  CHAT_STREAM_WINDOW_SECONDS: 60,
  CHAT_STREAM_MAX_REQUESTS: 30,
} as const;

/**
 * UUID v4 validation pattern
 */
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Feature flag for virtualized chat list (safe rollout: default false)
 */
export const ENABLE_VIRTUALIZED_CHAT = false;

/**
 * Default configurations for Strata Local LLM
 */
export const STRATA_DEFAULTS = {
  BASE_URL: "http://127.0.0.1:8080/v1",
  MODEL_ID: "orcarouter-qwen3.8-flash-next-uncensored-iq3_xxs",
  DISPLAY_NAME: "Orcarouter-qwen3.8-flash-next-uncensored-iq3",
  CONTEXT_WINDOW: 32768,
  CTX_SLACK: 8,
  PROMPT_SAFETY_TOKENS: 512,
  MAX_SYSTEM_PROMPT_CHARS: 12000,
  RAW_CONTEXT_CEILING_TOKENS: 128000,
  REQUEST_TIMEOUT_MS: 300000,
  IDLE_TIMEOUT_MS: 120000,
  QUEUE_MAX_PENDING: 2,
  QUEUE_MAX_WAIT_MS: 120000,
  HEALTH_CACHE_TTL_MS: 5000,
  HEALTH_TIMEOUT_MS: 2000,
  COUNT_TOKENS_TIMEOUT_MS: 3000,
} as const;

/**
 * Default configurations for Gemini Decisions API (`gemini-decision-1`)
 */
export const DECISIONS_DEFAULTS = {
  MODEL_ID: MODEL_IDS.GEMINI_DECISION_1,
  API_VERSION: "v1beta",
  TIMEOUT_MS: 1800,
  MIN_TIMEOUT_MS: 500,
  MAX_TIMEOUT_MS: 5000,
  CHAT_INPUT_MAX_CHARS: 4000,
  RAG_CHUNK_PREVIEW_MAX_CHARS: 1200,
  RAG_MAX_CANDIDATES: 15,
  QUICK_CHECK_PROSE_MAX_CHARS: 48000,
  QUICK_CHECK_BIBLE_MAX_CHARS: 16000,
} as const;

/**
 * Approved user ranks allowed to access paid AI features (SSOT for auth guards & rank configs)
 */
export const APPROVED_RANKS: ReadonlySet<string> = new Set(["basic", "pro", "admin"]);

/**
 * Image Studio reference image upload limits & allowed MIME types (SSOT across client & server)
 */
export const STUDIO_REF_IMAGE_MAX_COUNT = 14;
export const STUDIO_REF_IMAGE_MAX_BYTES = 40 * 1024 * 1024;
export const STUDIO_REF_TOTAL_MAX_BYTES = 150 * 1024 * 1024;
export const STUDIO_REF_ALLOWED_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;
