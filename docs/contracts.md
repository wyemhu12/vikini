# Data Contracts & Protocols - Vikini

> **Updated**: 2026-12-09  
> **Purpose**: Single source of truth for data shapes, API protocols, and endpoint contracts.  
> **Note**: This file merges the former `api-reference.md`. All endpoint info lives here now.

---

## 1. Core Models (Thực thể chính)

### Conversation (Cuộc hội thoại)

```typescript
interface Conversation {
  id: string; // UUID
  userId: string; // Email người dùng (lowercase)
  title: string; // Tiêu đề (mặc định: "New Chat")
  model: string; // Model AI (e.g. "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-argon")
  gemId: string | null; // GEM đang áp dụng
  projectId: string | null; // Project chứa cuộc hội thoại
  parentConversationId?: string | null; // Cuộc hội thoại gốc nếu rẽ nhánh
  forkedFromMessageId?: string | null; // Tin nhắn mốc rẽ nhánh
  lastMessagePreview: string | null; // Đoạn xem trước tin nhắn cuối
  gem: {
    name: string;
    icon: string | null;
    color: string | null;
  } | null;
  persona: {
    name: string;
    icon: string | null;
    color: string | null;
  } | null;
  createdAt: string | null; // ISO timestamp
  updatedAt: string | null; // ISO timestamp
}
```

---

### Message (Tin nhắn)

```typescript
interface Message {
  id: string; // UUID
  conversationId: string; // FK → Conversation
  role: "user" | "assistant" | "system"; // Vai trò
  content: string; // Nội dung (đã giải mã AES-256-GCM)
  meta: MessageMeta | null; // Dữ liệu bổ sung
  createdAt: string | null; // ISO timestamp
}

interface MessageMeta {
  type?: "image_gen" | "image_edit" | "text" | "chart";
  sources?: WebSearchSource[]; // Kết quả web search grounding
  ragSources?: RagSource[]; // Trích dẫn Knowledge Base RAG
  urlContext?: Array<{ retrievedUrl: string; status: string }>; // URL Context grounding & Google Workspace public link status (`GOOGLE_DOC_PDF` | `GOOGLE_DOC_TEXT` | `GOOGLE_DOC_TEXT_FALLBACK` | `GOOGLE_SHEET_XLSX` | `GOOGLE_SHEET_CSV_FALLBACK` | `GOOGLE_SLIDES_PDF` | `GOOGLE_SLIDES_TEXT` | `GOOGLE_SLIDES_TEXT_FALLBACK` | `GOOGLE_DOC_PRIVATE` | `GOOGLE_DOC_NOT_FOUND` | `GOOGLE_DOC_TIMEOUT` | `GOOGLE_DOC_ERROR`)
  reasoning?: string; // Khối suy luận tách biệt (được mã hóa AES-256-GCM khi lưu DB)
  /** @deprecated Use thoughtSignatures array instead */
  thoughtSignature?: string;
  thoughtSignatures?: string[]; // Chữ ký suy luận đa lượt (Gemini 3.5 / Gemini 4 Hydrogen & Neon)
  thinkingStats?: { tokens: number; elapsedMs: number }; // Thống kê thời gian & token suy luận
  emptyAnswerReason?: "length" | "no_content"; // Lý do khi model chỉ sinh reasoning không có answer
  fileIds?: string[]; // IDs file đính kèm
  model?: string; // Model thực tế được sử dụng
  autoRoute?: {
    routedModel: string;
    originalModel: string;
    thinkingLevel?: "off" | "minimal" | "low" | "medium" | "high" | "xhigh";
    tier: "fast" | "balanced" | "deep_reasoning" | "coding" | "creative";
    complexityScore?: number; // 0..3
    confidence?: number; // 0..1
  }; // Siêu dữ liệu định tuyến tự động bằng Gemini Decisions API (cũng được allowlist trên POST /api/messages)
  promptTokenCount?: number; // Input tokens
  candidatesTokenCount?: number; // Output tokens
  thoughtsTokenCount?: number; // Thinking tokens
  cachedContentTokenCount?: number; // Implicit/explicit cached prompt tokens (Gemini 4 >= 4,096)
  totalTokenCount?: number; // Tổng số tokens
  clientMessageId?: string; // ID định danh từ client (dùng cho upsert/abort; server POST /api/messages luôn ghi đè bằng top-level clientMessageId)
  isPartial?: boolean; // Tin nhắn dừng giữa chừng (abort/cutoff)
  aborted?: boolean;
  status?: "aborted" | "error" | "complete";
  compare?: {
    mode: "dual";
    partnerModel: string; // Được kiểm tra qua isSelectableChatModelId()
    side: "a" | "b";
    latencyMs?: number; // Thời gian phản hồi tính theo ms
  }; // Siêu dữ liệu khi người dùng chọn câu trả lời thắng trong chế độ So sánh song song 2 Model
  isContextOnly?: boolean; // Ngữ cảnh ẩn (rẽ nhánh hội thoại hoặc Novelcrafter state)
  novelcrafterType?: "story_state" | "story_state_corrupted_backup";

  // Image Generation (type = "image_gen" | "image_edit" OR inline chat tool call)
  generatedImages?: GeneratedChatImage[]; // Images produced automatically by the in-chat generate_image tool (server-authoritative)
  prompt?: string; // Original prompt used for generation
  imageUrl?: string; // Public URL of generated image
  file?: {
    url: string; // Storage URL
    storagePath: string; // Supabase storage path
    mimeType: string; // "image/png" etc.
    filename: string; // Original filename
  };
  attachment?: {
    url?: string;
    storagePath: string;
    mimeType?: string;
    filename?: string;
  };
  originalOptions?: {
    aspectRatio?: string; // "1:1", "16:9", etc.
    style?: string; // Style preset used
    enhancer?: boolean; // AI prompt enhancement enabled
    model?: string; // Image model used
  };
}

interface WebSearchSource {
  uri: string;
  title: string;
}

interface RagSource {
  filename: string;
  documentId: string;
  chunkId: string;
  similarity: number;
}
```

> [!IMPORTANT]
> **Mã hóa**: Cột `content` trong DB được mã hóa bằng AES. Client luôn nhận nội dung đã giải mã.

---

### GEM (AI Persona)

```typescript
interface Gem {
  id: string; // UUID
  slug: string | null; // URL-friendly identifier
  name: string; // Tên hiển thị
  description: string; // Mô tả ngắn
  icon: string; // Emoji hoặc icon name
  color: string; // Hex color (#ffffff)
  instructions: string; // System prompt (latest version)
  userId: string | null; // Owner email (null = premade)
  isPremade: boolean; // true = GEM hệ thống (read-only)
  latestVersion: number; // Số phiên bản mới nhất
  createdAt: string;
  updatedAt: string;
}

// Response từ API (camelCase)
interface GemForClient {
  id: string;
  slug: string | null;
  name: string;
  description: string;
  icon: string;
  color: string;
  isPremade: boolean;
  latestVersion: number;
  instructions: string;
}
```

---

### FileItem (File đính kèm)

```typescript
interface FileItem {
  id: string; // UUID
  conversationId: string; // FK → Conversation
  userId: string; // Email owner
  filename: string; // Tên file gốc
  storagePath: string; // Path trong Supabase Storage
  mimeType: string; // MIME type (image/png, etc.)
  kind: FileKind; // image|video|audio|document|text|archive|other
  sizeBytes: number; // Kích thước
  extractedText?: string; // Nội dung trích xuất
  tokenCount?: number; // Token ước tính
  geminiFileName?: string; // Gemini File API name
  geminiFileUri?: string; // Gemini File API URI
  geminiExpiresAt?: string; // Gemini file expiration
  geminiReady: boolean; // Gemini file processing status
  expiresAt?: string; // ISO timestamp (30-day TTL)
  createdAt: string;
}

type FileKind = "image" | "video" | "audio" | "document" | "text" | "archive" | "other";
```

**File Upload Policy** (Blacklist approach):

Hệ thống cho phép hầu hết các loại file, **NGOẠI TRỪ** các file nguy hiểm sau:

| Loại bị chặn     | Extensions                             | Lý do                    |
| ---------------- | -------------------------------------- | ------------------------ |
| Executables      | exe, bat, cmd, com, scr, msi, pif      | Nguy cơ thực thi mã độc  |
| Scripts          | ps1, vbs, vbe, wsf, wsh, hta           | Scripts tự động thực thi |
| System files     | dll, sys, drv, cpl, ocx, reg, inf, lnk | File hệ thống Windows    |
| Package archives | jar, apk, deb, rpm                     | Có thể chứa executables  |

**Giới hạn kích thước**: Theo rank của user (xem bảng `rank_configs`).

**File types được hỗ trợ tốt nhất** (có text extraction/processing):

- **Text**: txt, js, ts, tsx, jsx, json, md, csv, xml, yaml, html, css
- **Images**: png, jpg, jpeg, webp, gif, svg, bmp
- **Documents**: pdf, doc, docx, xls, xlsx, ppt, pptx
- **Archives**: zip, tar, gz, 7z, rar (không chứa executables)

**Vòng đời**:

1. **Upload** → Supabase Storage: `{userId}/{conversationId}/{uuid}-{filename}`
2. **Metadata** → DB `files` table kèm `expires_at` (30 ngày)
3. **Context** → Nội dung trích xuất đưa vào AI prompt
4. **Cleanup** → Cron job xóa sau khi hết hạn

---

### Profile (Hồ sơ người dùng)

```typescript
interface Profile {
  id: string; // UUID hoặc email chuẩn hóa
  email: string; // Email đăng nhập
  rank: UserRank; // Xếp hạng
  isBlocked: boolean; // Trạng thái khóa
  defaultModel: string | null; // Model mặc định cá nhân (null = dùng DEFAULT_MODEL)
  createdAt: string;
  updatedAt: string;
}

type UserRank = "basic" | "pro" | "admin" | "not_whitelisted";
```

---

### RankConfig (Cấu hình xếp hạng)

```typescript
interface RankConfig {
  rank: UserRank;
  dailyMessageLimit: number; // Giới hạn tin nhắn/ngày
  maxFileSizeMb: number; // Giới hạn upload (MB)
  imageBatchLimits?: { maxBatchSize: number; quotas: Record<number, number> }; // Migration 20261219220000
  features: RankFeatures;
  allowedModels: string[]; // Danh sách model được phép (canonicalized)
  updatedAt: string;
}

interface RankFeatures {
  webSearch: boolean;
  unlimitedGems: boolean;
  liveVoice?: boolean;
  liveVideo?: boolean;
}
// DynamicFeaturesLimitsResponse.ranks[].imageBatchLimits.source: "rank_config" | "system_constant"
```

---

### Project (Dự án)

```typescript
interface Project {
  id: string; // UUID
  userId: string; // Email người dùng
  name: string; // Tên project (unique per user)
  description: string | null; // Mô tả
  icon: string; // Emoji (default: 📁)
  color: string; // Hex color (default: #6366f1)
  embeddingModel: "gemini-embedding-2"; // Model bất biến 3072 chiều
  createdAt: string;
  updatedAt: string;
}
```

---

### KnowledgeDocument (Tài liệu Knowledge Base)

```typescript
interface KnowledgeDocument {
  id: string; // UUID
  projectId: string; // FK → Project
  userId: string; // Email owner
  filename: string; // Tên file gốc
  mimeType: string | null; // MIME type
  sizeBytes: number; // Kích thước
  totalChunks: number; // Số chunks sau khi chia
  embeddingModel: string | null; // Model dùng để embed
  status: "processing" | "ready" | "error"; // Trạng thái
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}
```

---

## 2. API Request/Response Schemas

### Chat Stream Request

```typescript
// POST /api/chat-stream (src/app/api/chat-stream/validators.ts)
interface ChatStreamRequest {
  conversationId?: string | null; // UUID (optional - tạo mới nếu không có)
  content: string; // Tin nhắn
  regenerate?: boolean; // Tạo lại response
  truncateMessageId?: string | null; // Xóa messages từ ID này khi chỉnh sửa/regenerate
  truncateClientMessageId?: string | null; // Fallback xóa theo clientMessageId
  clientMessageId?: string | null; // UUID định danh tin nhắn phía client
  skipSaveUserMessage?: boolean; // Không lưu tin nhắn user mới
  thinkingLevel?: "off" | "minimal" | "low" | "medium" | "high" | "xhigh"; // Mức độ suy luận
  fileIds?: string[]; // Danh sách UUID file đính kèm (max 10)
  autoRoute?: boolean; // Bật định tuyến model & mức suy luận tự động bằng Gemini Decisions API
  modelOverride?: string; // Chọn Model tạm thời cho 1 lượt (kiểm tra qua isSelectableChatModelId + assertModelAllowedForUser; không ghi đè conversations.model; tắt Auto Router)
  ephemeral?: boolean; // Tự khóa ở server: bắt buộc conversationId tồn tại (400/404), bỏ qua truncate/save user/auto-title/upsert assistant
  skipTitleGeneration?: boolean; // Bỏ qua sinh tiêu đề tự động ở lượt này
  strataSampling?: {
    mode?: "default" | "creative" | "custom";
    temperature?: number;
    top_p?: number;
    top_k?: number;
    min_p?: number;
    presence_penalty?: number;
  };
}
```

#### System Prompt Budget & Web Search Cookie Contract (`POST /api/chat-stream`)

- **System Prompt Budget (`src/lib/core/systemPromptBudget.ts`, `src/app/api/chat-stream/chatStreamCore.ts`)**:
  - Cloud models: `50,000` characters (`MAX_CLOUD_SYSTEM_PROMPT_CHARS`, matching the `50,000`-char Zod limit for GEM and Persona instructions).
  - Strata Local (`strata-local`): `12,000` characters (`STRATA_DEFAULTS.MAX_SYSTEM_PROMPT_CHARS`), protecting the 32K context window (`promptBudgetTokens = 15,864` at `thinkingLevel = "high"` with `1.25x` fallback) and KV-cache prefix stability.
  - Truncation preserves XML closing tags (`</task_instructions>`, `</style_preferences>`) and UTF-16 surrogate pairs across all combinations (GEM + Persona, GEM-only, Persona-only), prioritizing GEM over Persona.
- **Web Search & Always Search Cookies (`src/app/api/chat-stream/contextBuilder.ts`, `src/app/features/chat/components/hooks/useWebSearchPreference.ts`)**:
  - Client persists `vikini.webSearch` / cookie `webSearchEnabled` (`"1" | "0"`) and `vikini.alwaysSearch` / cookie `alwaysSearch` (`"1" | "0"`).
  - Bidirectional UI invariant: disabling Web Search automatically disables `alwaysSearch` (`"0"`) and hides the "Always Search" control on Desktop and Mobile; enabling `alwaysSearch` enables Web Search (`"1"`). On mount, contradictory storage (`web=false && always=true`) is normalized to `always=false`.
  - Server `getWebSearchConfig(cookies, webSearchAllowed)` returns `{ enableWebSearch, alwaysSearch, WEB_SEARCH_AVAILABLE }`:
    - If `!webSearchAllowed || !WEB_SEARCH_AVAILABLE || cookieWeb === "0"`, both `enableWebSearch` and `alwaysSearch` are forced to `false` (blocking stale `alwaysSearch=1` override).
    - Server backward-compatibility default: when `webSearchEnabled` cookie is absent (`""`), `enableWebSearch` defaults to `true` when `WEB_SEARCH_ENABLED="true"` (while first-visit UI initializes `webSearchEnabled = false` without writing cookies until the user toggles).
    - When `alwaysSearch === true` on Gemini Native models with `{ googleSearch: {} }` active, `createGeminiStream()` appends `ALWAYS_SEARCH_PROTOCOL` to `effectiveSysPrompt` after the budget step (passed to both `getOrCreateCompositeCache` and `createChatReadableStream`, never modifying `gemMeta.systemInstructionChars` and never applied to non-Gemini providers).

### Chat Stream Events (SSE)

Mọi sự kiện SSE được phát qua `sendEvent(controller, event, data)` tại `src/app/api/chat-stream/streaming/utils.ts` theo wire format chuẩn `event: <event>\ndata: <JSON>\n\n`:

```typescript
// event: token
// data: {"t":"..."}
interface TokenEventPayload {
  t: string;
}

// event: thinking (luồng suy luận thời gian thực)
// data: {"thinking":"..."}
interface ThinkingEventPayload {
  thinking: string;
}

// event: meta (Discriminated union theo trường `type`)
type MetaEventPayload =
  | { type: "conversationCreated"; conversation: Conversation }
  | { type: "ragSources"; sources: RagSource[] }
  | {
      type: "webSearch";
      enabled: boolean;
      available: boolean;
      cookie?: string;
      smartSuppressed?: boolean;
    }
  | {
      type: "gem";
      gemId: string | null;
      hasSystemInstruction: boolean;
      systemInstructionChars: number;
      /** Non-empty when server failed to load GEM instructions (`"GEM_LOAD_FAILED"` in production; full detail logged server-side via `coreLogger.error`). Client surfaces a non-blocking bilingual toast (`gemStreamLoadFailed`) and logs via `logger.error` without aborting the stream. */
      error?: string | null;
    }
  | { type: "model"; model: string; isDefault: boolean; autoRoute?: MessageMeta["autoRoute"] }
  | { type: "optimisticTitle"; conversationId: string; title: string }
  | { type: "finalTitle"; conversationId: string; title: string }
  | { type: "sources"; sources: WebSearchSource[] }
  | { type: "urlContext"; urls: Array<{ retrievedUrl: string; status: string }> } // Emitted at stream start for resolved Google Workspace links across all 5 engines and merged with native Gemini urlContextMetadata without overwriting
  | {
      type: "safety";
      blocked: boolean;
      blockReason?: string | null;
      finishReason?: string | null;
      safetyRatings?: unknown;
    }
  | { type: "webSearchFallback"; message: string }
  | {
      type: "usageMetadata";
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
      cachedContentTokenCount?: number;
      totalTokenCount?: number;
    }
  | { type: "emptyAnswerNotice"; reason: "length" | "no_content" }
  | { type: "thoughtSignatures"; thoughtSignatures: string[] } // Phát bởi gemini-stream.ts sau nhánh abort sớm (<= 20 phần tử khi commit qua POST /api/messages)
  | { type: "codeExecutionStatus"; status: "writing" | "running" | "done"; chars?: number }
  | { type: "webSearchStatus"; status: "searching" | "done" }
  | { type: "webFetchStatus"; status: "fetching" | "done" }
  | { type: "imageGenStatus"; status: "generating" | "done"; model?: string }
  | { type: "generatedImage"; image: GeneratedChatImage }
  | { type: "functionCall"; name: string; args?: Record<string, unknown> }
  | { type: "localQueue"; position: number }
  | {
      type: "localPromptProgress";
      total: number;
      cache: number;
      processed: number;
      time_ms: number;
    };

// event: done
// data: {"ok":true}
interface DoneEventPayload {
  ok: boolean;
}

// event: error
// data: {"message":"...","code":"...","status":500}
interface ErrorEventPayload {
  message: string;
  code?:
    | "OPENUNCENSORED_INSUFFICIENT_CREDITS" // HTTP 402 từ OpenUncensored
    | "OPENUNCENSORED_RATE_LIMIT" // HTTP 429 từ OpenUncensored (kèm isRateLimit: true, retryAfter?)
    | "OPENUNCENSORED_UNAVAILABLE" // HTTP 503 từ OpenUncensored (host đang offline/bảo trì)
    | string;
  status?: number;
  isTimeout?: boolean;
  isRateLimit?: boolean;
  retryAfter?: number;
  isTokenLimit?: boolean;
  tokenInfo?: unknown;
}
```

#### Novelcrafter Chapter Quick Check (`POST /api/novelcrafter/quick-check`)

- **Auth & Guards**: `requireApprovedUser()` (DB-verified `is_blocked` & `rank`), `consumeRateLimit("novelcrafter-quick-check:" + userId)`, 2 MiB payload guard, Zod v4 (`ChapterQuickCheckRequestSchema`), `verifyNovelcrafterConversationOwnership`, `maxDuration = 60`.
- **Response (`200`)**: `{ success: true, data: { overallReadiness: "ready" | "needs_polish" | "needs_revision", hasStoryBible: boolean, latencyMs: number, evaluatedAt: number, checks: { codexConsistency, povConsistency, settingContinuity, pacingTension, dialogueClarity, editReadiness } } }`. Returns `503 SERVICE_UNAVAILABLE` if Decisions API is unavailable.

```typescript
// POST /api/novelcrafter/quick-check (src/lib/features/novelcrafter/quickCheckTypes.ts)
interface ChapterQuickCheckRequest {
  conversationId: string; // UUID
  chapterId: string; // 1..120 chars
  chapterTitle: string; // max 240 chars (default "")
  chapterContent: string; // 50..MAX_CHAPTER_PROSE_CHARS non-whitespace chars
  storyBible: StoryBible;
  model?: string; // Optional override (1..100 chars)
}
```

#### Novelcrafter Codex Auto-Extract (`POST /api/novelcrafter/codex-extract`)

- **Auth & Guards**: `requireApprovedUser()`, `consumeRateLimit("novelcrafter-codex-extract:" + userId)`, `2 MiB` payload guard (`413`), Zod v4 (`CodexExtractRequestSchema`), `verifyNovelcrafterConversationOwnership`, `getStrataAdmission()`, `reserveNovelcrafterStreamQuota`, `maxDuration = 180`.
- **Response (`200`)**: `{ success: true, data: { newEntries, updatedProgressions, truncatedChaptersCount } }` (server never mutates `storyBible`).

```typescript
// POST /api/novelcrafter/codex-extract (src/lib/features/novelcrafter/codexExtract.ts)
interface CodexExtractRequest {
  conversationId: string; // UUID
  model: string; // 1..100 chars
  scope: "chapter" | "story";
  chapters: Array<{ id: string; title: string; content: string }>;
  existingEntries: Array<{
    id: string;
    category: string;
    name: string;
    aliases?: string[];
    summary?: string;
  }>;
}
```

#### Novelcrafter Workshop Chat (`POST /api/novelcrafter/workshop-chat`)

- **Auth & Guards**: `requireApprovedUser()`, `consumeRateLimit("novelcrafter-workshop-chat:" + userId)`, `2 MiB` payload guard (`413`), Zod v4 (`WorkshopChatRequestSchema`), `verifyNovelcrafterConversationOwnership`, `getStrataAdmission()`, `reserveNovelcrafterStreamQuota`, `maxDuration = 300`.
- **Response**: `text/event-stream` (`event: meta | thinking | token | done | error`).

```typescript
// src/lib/features/novelcrafter/workshopChatPrompt.ts
interface WorkshopContextSelection {
  includeCurrentChapter: boolean; // default true
  includePreviousSummaries: boolean; // default false
  includeFullOutline: boolean; // default false
  includeStoryStyle?: boolean;
  autoMatchCodex?: boolean;
  roleMode?: "free" | "plotter" | "editor" | "dialogue";
  selectedCodexIds: string[]; // max 5 IDs (default [])
}

// POST /api/novelcrafter/workshop-chat (src/lib/features/novelcrafter/workshopChatPrompt.ts)
interface WorkshopChatRequest {
  conversationId: string; // UUID
  model: string; // 1..100 chars
  routing: NovelcrafterRoutingConfig;
  messages: Array<{ role: "user" | "assistant"; content: string }>; // 1..100 turns (<= 20 sent to model)
  storyBible: StoryBible;
  activeChapterId: string; // 1..100 chars
  chapterIdsOrder: string[]; // default []
  chapterTitle: string; // max 200 chars (default "")
  chapterProse: string; // default ""
  chapterScenes: string; // max 30_000 chars (default "")
  previousChapterSummaries: string; // max 36_000 chars (default "")
  fullOutlineText: string; // max 50_000 chars (default "")
  contextSelection: WorkshopContextSelection;
  aiOutputLanguage?: string; // Optional output language override
}
```

#### User Default Model & Allowed Models Contract

```typescript
// GET /api/user/allowed-models
interface AllowedModelsResponse {
  allowed_models: string[];
  rank: UserRank;
  features: {
    web_search?: boolean;
    unlimited_gems?: boolean;
  };
  default_model: string | null; // null khi chưa ghim model cá nhân
}

// PATCH /api/user/default-model (requireApprovedUser + consumeRateLimit + Zod v4)
interface UpdateDefaultModelRequest {
  default_model: string | null; // Canonical SELECTABLE_MODELS chat ID (chặn virtual ID & alias) hoặc null để về mặc định hệ thống
}

interface UpdateDefaultModelResponse {
  default_model: string | null;
}
```

---

### GEM Operations

```typescript
// POST /api/gems (Create)
interface CreateGemRequest {
  name?: string; // 1..200 chars (optional in schema)
  description?: string; // max 1000 chars
  instruction?: string; // Legacy alias for instructions (max 50000 chars)
  instructions?: string; // System prompt (max 50000 chars)
  icon?: string; // Emoji (max 100 chars)
  color?: string; // Hex color (max 50 chars)
}

// PATCH /api/gems (Update)
interface UpdateGemRequest {
  id: string; // UUID - Bắt buộc
  name?: string;
  description?: string;
  instruction?: string; // Legacy alias for instructions (max 50000 chars)
  instructions?: string; // Thay đổi → tạo version mới
  icon?: string;
  color?: string;
}

// DELETE /api/gems
interface DeleteGemRequest {
  id: string; // UUID
}
```

---

### Conversation Operations

```typescript
// POST /api/conversations (Create)
interface CreateConversationRequest {
  title?: string;
  model?: string;
  projectId?: string | null;
}

// PATCH /api/conversations (Update)
interface UpdateConversationRequest {
  id: string; // UUID - Bắt buộc
  title?: string; // Đổi tiêu đề
  gemId?: string | null; // Đổi/xóa GEM
  personaId?: string | null; // Đổi/xóa Persona
  projectId?: string | null; // Chuyển/xóa Project
  model?: string | null; // Đổi model
}

// POST /api/conversations/[id]/branch (Branch / Fork Conversation)
interface BranchConversationRequest {
  messageId: string; // UUID tin nhắn mốc để rẽ nhánh - Bắt buộc
  titlePrefix?: string; // Tiền tố tiêu đề nhánh (max 50 ký tự)
}
```

---

### Project Operations

```typescript
// POST /api/projects (Create)
// Note: embedding_model is immutable and defaults to "gemini-embedding-2".
// Providing embedding_model in request body returns 400 Bad Request.
interface CreateProjectRequest {
  name: string; // Bắt buộc (max 100)
  description?: string; // Max 500
  icon?: string; // Emoji (mặc định '📁')
  color?: string; // Hex color (#xxxxxx, mặc định '#6366f1')
}

// PATCH /api/projects/[id] (Update)
// Note: embedding_model is immutable.
// Providing embedding_model in request body returns 400 Bad Request.
interface UpdateProjectRequest {
  name?: string;
  description?: string | null;
  icon?: string;
  color?: string;
}

// POST /api/projects/[id]/knowledge (Upload document)
// Note: embedding_model is determined automatically as "gemini-embedding-2".
// Providing embedding_model in request body returns 400 Bad Request.
// Limit: file size <= 5MB, chunks <= 500 (~350-400 KB text).
interface UploadDocumentRequest {
  filename: string; // Bắt buộc
  content: string; // Text content - Bắt buộc (max 5MB)
  mimeType?: string;
}

// POST /api/projects/[id]/knowledge/search (RAG search)
interface KnowledgeSearchRequest {
  query: string; // Search query (1..1000 chars)
  threshold?: number; // Similarity threshold (0..1, mapped to RPC match_threshold)
  limit?: number; // Max results (int 1..20, mapped to RPC match_count)
}

// Knowledge Search Result (RPC match_project_knowledge)
interface KnowledgeSearchResult {
  id: string;
  document_id: string;
  filename: string;
  content: string;
  metadata: Record<string, unknown>;
  similarity: number;
}
```

---

### API Response Contracts (MANDATORY)

> **Standard format cho TẤT CẢ API responses**

```typescript
// SUCCESS Response
interface SuccessResponse<T> {
  success: true;
  data: T;
}

// ERROR Response
interface ErrorResponse {
  success: false;
  error: {
    message: string;
    code: string; // e.g. "VALIDATION_ERROR", "NOT_FOUND"
  };
}
```

**Error Codes:**

| Code                  | Status | Ý nghĩa                 |
| --------------------- | ------ | ----------------------- |
| `VALIDATION_ERROR`    | 400    | Input không hợp lệ      |
| `UNAUTHORIZED`        | 401    | Chưa đăng nhập          |
| `FORBIDDEN`           | 403    | Không có quyền          |
| `NOT_FOUND`           | 404    | Không tìm thấy resource |
| `RATE_LIMIT_EXCEEDED` | 429    | Quá nhiều requests      |
| `INTERNAL_ERROR`      | 500    | Lỗi server              |

---

## 3. Security & Performance

### Encryption

- **Thuật toán**: AES-256-GCM
- **Áp dụng**: Cột `content` trong bảng `messages`
- **Functions**: `encryptText()` / `decryptText()` trong `/lib/core/encryption.ts`

### Caching (Redis)

- **Conversations list**: Cache theo userId
- **Gems list**: Cache theo userId
- **TTL**: Vài phút, invalidate khi có thay đổi

### 4. Hằng số dùng chung (Shared Constants)

- **Model IDs**: Các định danh như `vikini-image-studio` được tập trung tại `lib/utils/constants.ts` trong object `MODEL_IDS`.
- **Roles**: Sử dụng `MESSAGE_ROLES` cho "user" và "assistant" để đảm bảo tính nhất quán.

---

## 5. API Endpoints Reference

### Authentication

All API routes require NextAuth session (cookie-based). No Bearer tokens.
Public routes: `/auth/signin`, `/auth/error`, `/auth/signout`, `/api/auth/*`.

### Key Endpoints

| Method                | Endpoint                                   | Description                                                                                                                                                                 |
| --------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST                  | `/api/chat-stream`                         | Send message, receive multi-provider SSE stream                                                                                                                             |
| GET                   | `/api/conversations`                       | List all user conversations                                                                                                                                                 |
| GET/PUT               | `/api/conversations?id={uuid}`             | Get conversation with decrypted messages                                                                                                                                    |
| POST/PATCH/DELETE     | `/api/conversations`                       | Conversation CRUD operations                                                                                                                                                |
| POST                  | `/api/conversations/[id]/branch`           | Branch (fork) conversation from a specific message                                                                                                                          |
| POST/DELETE           | `/api/messages`                            | Save partial message / delete by `clientMessageId`                                                                                                                          |
| DELETE                | `/api/messages/[id]`                       | Delete a single message by ID                                                                                                                                               |
| PATCH                 | `/api/messages/[id]/favorite`              | Toggle favorite/bookmark on a message                                                                                                                                       |
| PATCH                 | `/api/messages/[id]/tag`                   | Add/remove tag on a message                                                                                                                                                 |
| GET/POST/PATCH/DELETE | `/api/gems`                                | User GEM CRUD operations                                                                                                                                                    |
| POST                  | `/api/gems/preview`                        | Preview GEM response with draft instructions                                                                                                                                |
| GET/POST/PATCH/DELETE | `/api/personas`                            | User Persona CRUD operations                                                                                                                                                |
| GET/POST/DELETE       | `/api/user-templates`                      | User prompt template CRUD                                                                                                                                                   |
| POST                  | `/api/prompt-suggest`                      | AI prompt enhancement & suggestion                                                                                                                                          |
| POST                  | `/api/files/upload`                        | Upload file (FormData) to Supabase Storage                                                                                                                                  |
| GET/DELETE            | `/api/files`                               | List/delete files                                                                                                                                                           |
| GET                   | `/api/files/[id]/url`                      | Get signed download URL                                                                                                                                                     |
| POST                  | `/api/generate-image`                      | Nano Banana 3 & 2 Image Studio (`create`, batch `upscale` 1–14, `svg_layering`, `layers` 4 presets + `markupStoragePath`, `perception`, `customDimensions`, PDF/Video refs) |
| POST                  | `/api/generate-image/reference-upload-url` | Signed upload URLs with purpose gating (`reference` image/PDF/Video, `base_image` image-only, `mask` PNG-only, `markup` PNG-only)                                           |
| POST                  | `/api/edit-image`                          | Single-image AI editing via Interactions API                                                                                                                                |
| POST                  | `/api/edit-image-multi`                    | Multi-turn `previous_interaction_id` + Hard Mask + up to 12 additional refs, `customDimensions`, IDOR-safe `parentMessageId` lineage                                        |
| GET                   | `/api/image-studio/svg/[messageId]`        | Read sanitized SVG, extracted `<g>`/`<text>` layer tree, and signed `.svg` download URL                                                                                     |
| POST                  | `/api/describe-image`                      | Vision AI image analysis & prompt extraction                                                                                                                                |
| GET                   | `/api/batch-gen-quota`                     | Check batch image generation quota                                                                                                                                          |
| GET/DELETE            | `/api/gallery`                             | Gallery list (raster + SVG-only) & bulk delete                                                                                                                              |
| GET/DELETE            | `/api/gallery/[id]`                        | Re-sign detail assets (`attachment`/`svgAsset`/`layers`/`sourceAsset`) & multi-asset delete                                                                                 |
| GET                   | `/api/user/allowed-models`                 | Get user's allowed models, features & personal `default_model`                                                                                                              |
| PATCH                 | `/api/user/default-model`                  | Save or clear user's personal `profiles.default_model`                                                                                                                      |
| GET/PUT/DELETE        | `/api/user/byok`                           | Manage server-side AES-256-GCM encrypted Gemini BYOK key (`ByokStatusDto`: `{ configured, keyHint, updatedAt }`, `Cache-Control: no-store`, never returns plaintext)        |
| GET                   | `/api/user/export`                         | GDPR Art. 20 self-service account data export (`UserAccountExportResponse`, `Cache-Control: no-store`, excludes `encrypted_key` and raw vectors; allows `not_whitelisted`)  |
| DELETE                | `/api/user/account`                        | GDPR Art. 17 self-service permanent account erasure (`DeleteUserAccountRequest`, `Cache-Control: no-store`, guards sole active admin; allows `not_whitelisted`)             |
| GET                   | `/api/features/limits`                     | Dynamic Features Hub limits: Tier B voice quotas, remaining live usage (read-only), image batch caps, allowed models by rank & `currentUser.hasByok`                        |
| POST                  | `/api/live/token`                          | Provision short-lived Gemini Ephemeral Auth Token (`dictation`, `live_1`, `live_duplex`) with Lock-First & BYOK unlock                                                      |
| POST                  | `/api/live/usage`                          | Server-clock atomic Lua heartbeat & finalize metering for active Smart Dictation / Vikini Live sessions                                                                     |
| POST                  | `/api/live/tools`                          | Execute verified `search_project_knowledge` RAG tool call for an active Vikini Live session (IDOR & rate-limit guarded)                                                     |
| POST                  | `/api/live/transcript`                     | Save Vikini Live conversation turns encrypted with AES-256-GCM and idempotent `clientMessageId`                                                                             |
| GET/POST              | `/api/projects`                            | List/create projects                                                                                                                                                        |
| GET/PATCH/DELETE      | `/api/projects/[id]`                       | Single project CRUD                                                                                                                                                         |
| GET/POST/DELETE       | `/api/projects/[id]/knowledge`             | Knowledge document upload & management                                                                                                                                      |
| POST                  | `/api/projects/[id]/knowledge/search`      | RAG similarity search (`match_project_knowledge`)                                                                                                                           |
| GET/PUT               | `/api/novelcrafter/state`                  | Load/save encrypted Novelcrafter story state across 5 normalized tables (returns `409 STALE_STORY_STATE` + `serverState`)                                                   |
| PATCH                 | `/api/novelcrafter/chapters/[chapterId]`   | Atomic single-chapter partial save (`expectedVersion`, 2 MiB cap for 15-snapshot chapters, returns `{ chapter, storyVersion, updatedAt }` or `409 STALE_CHAPTER_STATE`)     |
| GET/PUT               | `/api/novelcrafter/prompt-studio`          | Encrypted Cloud Prompt Studio sync (`expectedVersion >= 0` required, `512 KiB` cap, `no-store`, `409 STALE_PROMPT_STUDIO_SETTINGS` with `error.serverSettings`)             |
| GET/POST/DELETE       | `/api/novelcrafter/trash`                  | 30-day encrypted Trash Bin (`list`, `trash`/`restore` w/ `2 MiB` cap & atomic claim-rollback, permanent delete / empty, `no-store`, `409 STALE_STORY_STATE` / limit)        |
| POST                  | `/api/novelcrafter/stream`                 | Novelcrafter AI writing/editing/feedback SSE stream with model-aware dynamic context budget & Gemini BYOK support                                                           |
| POST                  | `/api/novelcrafter/quick-check`            | Evaluate 6 chapter readiness criteria via Decisions API or allowed LLM with Gemini BYOK support                                                                             |
| POST                  | `/api/novelcrafter/codex-extract`          | Scan chapter/story prose and propose structured Unified Codex entries & progressions with Gemini BYOK support                                                               |
| POST                  | `/api/novelcrafter/workshop-chat`          | Multi-turn Workshop Chat SSE stream with Context Chips, Codex selection & Gemini BYOK support                                                                               |
| GET                   | `/api/local-llm/health`                    | Local LLM (Strata) status & FIFO queue health                                                                                                                               |
| GET/PATCH             | `/api/admin/users`                         | Admin: user rank & block management                                                                                                                                         |
| GET/POST              | `/api/admin/gems`                          | Admin: premade GEM management                                                                                                                                               |
| GET/POST/PATCH/DELETE | `/api/admin/personas`                      | Admin: premade Persona management                                                                                                                                           |
| GET/PATCH             | `/api/admin/rank-configs`                  | Admin: rank configuration                                                                                                                                                   |
| GET                   | `/api/admin/audit-log`                     | Admin: view administrative audit logs                                                                                                                                       |
| GET                   | `/api/admin/stats`                         | Admin: system usage statistics                                                                                                                                              |
| GET/POST              | `/api/cron/cleanup`                        | Cron: cleanup expired files (30-day TTL), stuck RAG docs & expired Novelcrafter trash (`expiredTrashCleaned`)                                                               |

### Rate Limiting & Atomic Daily Message Quota

- `/api/chat-stream` & `/api/novelcrafter/{stream,codex-extract,workshop-chat}`: Per-user Upstash Redis rate limiting (`consumeRateLimit`) runs **before** atomic PostgreSQL quota reservation (`tryConsumeDailyMessageQuota` → `public.try_consume_daily_message_quota(p_user_id, p_date, p_limit)`).
- **Reserve-Then-Refund Contract (`src/lib/core/limits.ts`)**:

  ```typescript
  type DailyMessageQuotaConsumeResult =
    | {
        allowed: true;
        count: number;
        limit: number;
        remaining: number;
        rank: UserRank;
        release: () => Promise<void>; // single-flight idempotent refund pinned to consumed UTC date
      }
    | { allowed: false; count: number; limit: number; remaining: number; rank: UserRank };
  ```

  - `/api/chat-stream` refunds via `await quota.release()` if `handleChatStreamCore()` throws or returns `!response.ok`.
  - `/api/novelcrafter/*` shares `reserveNovelcrafterStreamQuota()` (keeping `StreamQuotaReservationResult` intact; `onFirstModelOutput()` commits the slot, while `releaseReservation()` awaits a single-flight refund when no output was emitted; Gemini BYOK bypasses daily quota).

- All APIs: IP-based rate limiting via Upstash Redis (where applicable)
- Headers: `X-RateLimit-Remaining`, `Retry-After`

---

### GDPR Account Lifecycle & AI Telemetry (Domains 9 & 10)

```typescript
// DELETE /api/user/account (Self-service permanent erasure)
interface DeleteUserAccountRequest {
  confirmText: "DELETE";
}

// GET /api/user/export (GDPR Art. 20 machine-readable JSON export)
interface UserAccountExportResponse {
  schemaVersion: "vikini.gdpr-export.v1";
  exportedAt: string;
  dataSubjectId: string;
  profile: Record<string, unknown> | null;
  projects: Array<Record<string, unknown>>;
  knowledgeDocuments: Array<Record<string, unknown>>;
  gems: Array<Record<string, unknown>>;
  gemRuns: Array<Record<string, unknown>>;
  personas: Array<Record<string, unknown>>;
  researchTasks: Array<Record<string, unknown>>;
  conversations: Array<{
    conversation: Record<string, unknown>;
    messages: Array<Record<string, unknown>>;
  }>;
  novelcrafter: {
    stories: Array<Record<string, unknown>>;
    promptStudioSettings: Record<string, unknown> | null;
    trashItems: Array<Record<string, unknown>>;
  };
  files: Array<Record<string, unknown>>;
  usage: {
    dailyMessageCounts: Array<Record<string, unknown>>;
    dailyLiveUsage: Array<Record<string, unknown>>;
    dailyResearchCounts: Array<Record<string, unknown>>;
  };
  byokKeys: Array<{
    provider: string;
    key_hint: string;
    created_at: string;
    updated_at: string;
  }>;
}

// GET /api/admin/stats -> data.aiTelemetryToday (observability-only rollup summary)
interface AiTelemetryTodaySummary {
  utcDate: string;
  requestCount: number;
  errorCount: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  estimatedCostUsd: number;
  avgTtftMs: number | null;
  byFeature: Array<Record<string, unknown>>;
}
```

---

## 6. Related Documentation

- [Database Schema](./database-schema.md) -- Table details and ERD
- [Security](./security.md) -- RLS and encryption
- [Features](./features.md) -- Feature details and file locations
- [Models](./models.md) -- AI model specifications
