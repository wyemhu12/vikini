# Features - Vikini

> **Updated**: 2026-12-24

---

## 1. Danh Sách Tính Năng

| Tính năng                    | Trạng thái    | Mô tả                                                                                                                                         |
| ---------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Chat Streaming**           | ✅ Hoàn thành | SSE streaming 15 models (Gemini, Claude 5.5, OpenUncensored, Venice AI, Grok 4.7, GLM 5.2, Groq, Strata), Auto Router & So sánh giá           |
| **Enhanced Streaming UX**    | ✅ Hoàn thành | Typewriter buffer, smart auto-scroll, live thinking telemetry, animations                                                                     |
| **Conversations**            | ✅ Hoàn thành | CRUD + auto-title + URL sync + rẽ nhánh (Branching) + đánh dấu yêu thích & gắn thẻ                                                            |
| **GEMs System**              | ✅ Hoàn thành | Custom AI system instructions với versioning                                                                                                  |
| **Personas System**          | ✅ Hoàn thành | Cá nhân hóa giọng điệu (tone), định dạng trình bày và ngữ cảnh người dùng                                                                     |
| **User Prompt Templates**    | ✅ Hoàn thành | Lưu trữ mẫu câu lệnh cá nhân & gợi ý prompt thông minh (`/api/prompt-suggest`)                                                                |
| **File System**              | ✅ Hoàn thành | Upload, preview, 30-day TTL, inline-first UX                                                                                                  |
| **Image Studio**             | ✅ Hoàn thành | Nano Banana 3 (`v1beta` Interactions API), 6 chế độ (`create`, `edit_mask`, `upscale`, `svg_layering`, `layers`, `perception`)                |
| **Gallery**                  | ✅ Hoàn thành | Image management với infinite scroll                                                                                                          |
| **Image Lightbox**           | ✅ Hoàn thành | Fullscreen view + zoom controls                                                                                                               |
| **Image Compare**            | ✅ Hoàn thành | Side-by-side & overlay comparison                                                                                                             |
| **Projects**                 | ✅ Hoàn thành | Knowledge Base RAG theo project (`gemini-embedding-2` 3072 chiều)                                                                             |
| **Novelcrafter Studio**      | ✅ Hoàn thành | Không gian sáng tác tiểu thuyết, Story Bible, Rich Manuscript Editor & Export                                                                 |
| **Prompt Studio**            | ✅ Hoàn thành | Tùy chỉnh chỉ dẫn gốc, 11 nút ngữ cảnh & Dynamic Source Tooltips cho 37 nút AI                                                                |
| **Local LLM (Strata)**       | ✅ Hoàn thành | 32K Local Inference + Story Sampling + Hàng đợi FIFO                                                                                          |
| **Token Count Display**      | ✅ Hoàn thành | Hiển thị token usage (Input / Output / Thinking) per message                                                                                  |
| **Message Encryption**       | ✅ Hoàn thành | AES-256-GCM cho cả `content` và `meta.reasoning`                                                                                              |
| **Rate Limiting**            | ✅ Hoàn thành | Redis-based per user / IP                                                                                                                     |
| **Daily Message Limits**     | ✅ Hoàn thành | Theo rank (`rank_configs`)                                                                                                                    |
| **Web Search**               | ✅ Hoàn thành | Optional, rank-gated (Google Search Grounding + URL Context)                                                                                  |
| **Admin Dashboard**          | ✅ Hoàn thành | Quản lý Users, GEMs, Personas, Rank Limits, Audit Logs & Thống kê                                                                             |
| **Google OAuth**             | ✅ Hoàn thành | NextAuth v5                                                                                                                                   |
| **Voice Input (STT) & Live** | ✅ Hoàn thành | Smart Dictation (`gemini-transcribe-live-1` + Web Speech fallback) + Vikini Live 1 (`gemini-live-1`) & Live Duplex 1 (`gemini-live-duplex-1`) |
| **TTS Playback**             | ✅ Hoàn thành | Read AI responses aloud                                                                                                                       |
| **Features Hub**             | ✅ Hoàn thành | Trang `/features` tổng hợp 9 nhóm tính năng kèm bảng hạn mức & model động đồng bộ Admin Dashboard                                             |
| **Bilingual UI**             | ✅ Hoàn thành | Vietnamese/English support                                                                                                                    |

---

## 2. Chi Tiết Tính Năng

### 2.1 Chat System

**Luồng xử lý**:

```
User Input → Rate Limit Check → Daily Limit Check → Build Context → AI Provider Stream → Save to DB
```

**Tính năng mở rộng**:

- **Conversation Branching (Rẽ nhánh)**: Tạo cuộc hội thoại nhánh từ bất kỳ tin nhắn nào (`POST /api/conversations/[id]/branch`) kèm ngữ cảnh kế thừa.
- **Message Organization**: Đánh dấu yêu thích (`PATCH /api/messages/[id]/favorite`) và gắn thẻ phân loại (`PATCH /api/messages/[id]/tag`).
- **User Prompt Templates & Suggestions**: Quản lý mẫu prompt cá nhân (`GET/POST/DELETE /api/user-templates`) và gợi ý câu lệnh (`POST /api/prompt-suggest`).
- **Inline Composer Controls**: Bộ chọn Model (`ModelSelector`), nút bật/tắt **Auto Router** (`useAutoRouterPreference`), nút ghim model mặc định cá nhân (`PATCH /api/user/default-model`), hộp thoại **So sánh & Bảng giá 15 models** (`ModelComparisonDialog`, SSOT `modelPricing.ts`), và mức độ suy luận (`ThinkingLevelSelector`) tích hợp trong thanh nhập chat (`ComposerLeadingControls.tsx`, `ComposerOptionsSheet.tsx`, `InputModelControls.tsx`).
- **Auto Model/Thinking Router & Smart Web Search (Gemini Decisions API)**: Khi bật Auto Router hoặc Web Search trên model hỗ trợ tìm kiếm server-side, `chatDecisionRouter.server.ts` gộp phân loại tác vụ (`choice`), độ phức tạp (`score`), và nhu cầu tìm kiếm thời gian thực (`noul`) vào 1 lượt gọi `gemini-decision-1` (~200ms, fail-open, lọc chặt theo `allowed_models`, provider credentials, multimodal và `alwaysSearch`), hiển thị badge kết quả qua `AssistantBubbleHeader.tsx`.
- **Google Workspace Public Link Auto-Resolution**: Tự động phát hiện và đọc nội dung link chia sẻ công khai (`Anyone with the link`) của **Google Docs**, **Google Sheets**, và **Google Slides** cho **toàn bộ 15 models** (`googleDocsUrl.ts`, `googleDocsResolver.server.ts`). Mô hình hỗ trợ Native PDF (Gemini 3.5/4, Claude 5.5 Direct & OpenRouter) đọc trực tiếp PDF (bao gồm hình ảnh/bố cục) kèm fallback tự động sang văn bản thuần khi vượt trần dung lượng; mô hình text-only nhận văn bản sạch/Markdown bảng tính và hiển thị chip trạng thái song ngữ trong `SourceLinks.tsx`.

**Files liên quan**:

- `src/app/api/chat-stream/route.ts` - Entry point
- `src/app/api/chat-stream/chatStreamCore.ts` - Core orchestration logic
- `src/lib/features/chat/googleDocsUrl.ts`, `src/lib/features/chat/googleDocsResolver.server.ts` - Public Google Workspace URL parser & server-only SSRF-safe resolver
- `src/app/api/chat-stream/streaming/` - Multi-provider SSE stream engines (`gemini-stream.ts`, `anthropic-stream.ts`, `anthropic-message-mapper.ts`, `openuncensored-stream.ts`, `openai-stream.ts`, `strata-stream.ts`, `post-processing.ts`)
- `src/lib/features/chat/conversations.ts` - Conversation facade (`deleteConversation` + re-exports), backed by `conversationQueries.ts` (reads, pagination, ownership/access guards), `conversationMutations.ts` (create, atomic update, renames), and `conversationBranching.ts` (branching)
- `src/lib/features/chat/messages.ts` - Message CRUD & AES encryption
- `src/app/api/conversations/[id]/branch/route.ts` - Conversation branching API
- `src/app/api/messages/[id]/favorite/route.ts`, `src/app/api/messages/[id]/tag/route.ts` - Message favorites & tags
- `src/app/api/user/default-model/route.ts` - Per-user default model API
- `src/app/api/user-templates/route.ts`, `src/app/api/prompt-suggest/route.ts` - Prompt templates & AI suggestions
- `src/lib/core/genaiClient.ts`, `src/lib/core/decisionsClient.ts`, `src/lib/core/claudeClient.ts`, `src/lib/core/openUncensoredClient.ts`, `src/lib/core/openRouterClient.ts`, `src/lib/core/groqClient.ts`, `src/lib/core/strataClient.ts` - AI provider clients

---

### 2.2 GEMs & Personas (AI Assistants & Personalization)

**Mô tả**:

- **GEMs**: Custom system instructions chuyên sâu gắn vào conversation (có lưu lịch sử phiên bản `gem_versions` mỗi khi đổi `instructions` và xem thử qua `POST /api/gems/preview`).
- **Personas**: Cấu hình phong cách giao tiếp cá nhân hóa (`tone`, `useEmojis`, `useHeadersLists`, `userContext`, `customInstructions`) có thể chuyển đổi nhanh trên thanh công cụ chat (`PersonaQuickSwitch.tsx`).

**Phân loại**:

- **Premade**: GEM / Persona hệ thống (read-only với user thường), quản lý qua Admin Dashboard.
- **Custom**: User tự tạo và quản lý.

**Files**:

- `src/app/api/gems/route.ts`, `src/app/api/gems/preview/route.ts` - GEMs API
- `src/lib/features/gems/gems.ts` - GEMs business logic
- `src/app/api/personas/route.ts` - Personas API
- `src/lib/features/personas/personas.ts` - Personas business logic
- `src/app/features/personas/components/PersonaQuickSwitch.tsx`, `src/app/features/personas/components/PersonasModal.tsx` - Personas UI

---

### 2.3 File System

**Quy trình**:

1. Validate MIME type và size (blacklist các định dạng thực thi nguy hiểm)
2. Upload lên Supabase Storage
3. Parse/extract text (PDF, text files)
4. Đếm tokens
5. Đưa vào context khi chat (inline-first UX; Gemini dùng Files API, **Claude 5.5** hỗ trợ Native PDF qua Direct Anthropic `type: "document"` `<= 20 MB` & OpenRouter `type: "file"` `<= 15 MB` với pre-check `size_bytes` và fallback `extracted_text`)

**TTL**: 30 ngày (cleanup qua cron `GET/POST /api/cron/cleanup`)

**Lưu trữ**: Single `files` table (thay thế dual storage cũ)

**Files**:

- `src/app/api/files/upload/route.ts`, `src/app/api/files/route.ts`, `src/app/api/files/[id]/url/route.ts`
- `src/app/api/cron/cleanup/route.ts`
- `src/lib/features/files/fileService.server.ts`
- `src/lib/features/files/fileValidation.ts`
- Components: `FilePreviewCard`, `FilePreviewArea`, `FileLightbox`, `FileInMessage`

---

### 2.4 Admin Dashboard

**Mô tả**: Bảng điều khiển quản trị hệ thống, truy cập tại `/admin` (chỉ user rank `admin`).

**Capabilities (trong Admin panel)**:

- Quản lý users: thay đổi rank, block/unblock
- Quản lý premade GEMs & premade Personas: CRUD hệ thống GEMs và Personas mẫu
- Cấu hình rank limits: daily messages, max file size, features (`web_search`, `unlimited_gems`), allowed models
- Xem nhật ký kiểm toán quản trị (`AuditLogViewer`) và tổng quan thống kê hệ thống (`StatisticsOverview`)
- Song ngữ VN/EN
- Nút quay lại trang chủ Vikini

**Managed ngoài Admin panel**:

| Cấu hình                                                    | Quản lý tại                         | Lý do                                                  |
| ----------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------ |
| API Keys (Gemini, Claude, OpenRouter, OpenUncensored, Groq) | Coolify Dashboard                   | Bảo mật, không expose trên UI                          |
| Rate Limiting (`RATE_LIMIT_MAX`)                            | Coolify Environment Variables       | Áp dụng global, không cần thay đổi thường xuyên        |
| File size limits (`FILE_MAX_SIZE_MB` / `rank_configs`)      | Coolify Env / Admin Dashboard       | Theo rank trong `rank_configs`                         |
| User approval / Whitelist                                   | Admin Dashboard (Supabase profiles) | Duyệt rank và chặn/mở người dùng                       |
| Database schema, RLS policies                               | Supabase Dashboard                  | DBA level                                              |
| Cron jobs (`CRON_SECRET` / `ATTACHMENTS_CRON_SECRET`)       | Coolify Scheduled Tasks             | `0 */6 * * *` → `/api/cron/cleanup` (30-day TTL & RAG) |

**Files**:

- `src/app/admin/page.tsx` - Server component với auth guard
- `src/app/admin/components/AdminDashboard.tsx` - Main layout + tabs
- `src/app/admin/components/UserManager.tsx` - User CRUD
- `src/app/admin/components/RankConfigManager.tsx` - Limits config
- `src/app/admin/components/GemsManager.tsx` - System GEMs
- `src/app/admin/components/PersonasManager.tsx` - System Personas
- `src/app/admin/components/AuditLogViewer.tsx` - Admin audit logs
- `src/app/admin/components/StatisticsOverview.tsx` - System statistics
- `src/app/api/admin/users/route.ts` - User API
- `src/app/api/admin/rank-configs/route.ts` - Rank config API
- `src/app/api/admin/gems/route.ts` - GEMs API
- `src/app/api/admin/personas/route.ts` - Personas API
- `src/app/api/admin/audit-log/route.ts` - Audit log API
- `src/app/api/admin/stats/route.ts` - Stats API

**Route**: `/admin`

---

### 2.5 Image Studio

**Mô tả**: Canvas-First Studio xoay quanh **Nano Banana 3** (`gemini-nano-banana-3`) qua Gemini Interactions API (`v1beta`, `300s` timeout), giữ 2 model dự phòng (`gemini-nano-banana-2.1`, `gemini-3.1-flash-image`) với capability gating theo rank & Gemini BYOK.

**Models hỗ trợ**:

- **Nano Banana 3 (`gemini-nano-banana-3`)**: Mặc định cho `pro` / `admin` hoặc `basic` có Gemini BYOK. Hỗ trợ đầy đủ 14 tỷ lệ khung hình (gồm `1:4`, `4:1`, `1:8`, `8:1`), kích thước tùy chỉnh (`256–8192 px`, tỷ lệ `<= 8:1`), 1K/2K/4K/8K, PNG/JPEG, nền `auto`/`transparent`/`opaque`, thinking `minimal`/`medium`/`high`, Google Search grounding (`web_search`/`image_search`), tối đa 14 tệp tham chiếu đa phương tiện (Ảnh + tối đa 3 PDF + tối đa 2 Video), và 5 công cụ chuyên biệt.
- **Nano Banana 2.1 (`gemini-nano-banana-2.1`)**: Mặc định cho `basic` không BYOK (hỗ trợ đầy đủ 14 tỷ lệ, tối đa 2K ở Basic / 4K ở Pro+BYOK, Tạo ảnh & Sửa đa lượt, tối đa 2 Video tham chiếu).
- **Nano Banana 2 (`gemini-3.1-flash-image`)**: Backup hỗ trợ thêm `0.5K`, đầy đủ 14 tỷ lệ và Video tham chiếu.

**6 Chế độ & Tính năng chính**:

- `create` (Tạo ảnh hàng loạt 1–4 theo quota + Custom Dimensions + PDF/Video refs), `edit_mask` (Sửa đa lượt với `StudioEditThreadBar` `Original -> Edit #1 -> ...`, chuyển đổi nối tiếp `continueEditTurn`, Hard Mask nhị phân PNG + tối đa 12 ảnh/PDF/Video tham chiếu phụ), `upscale` (2K/4K/8K hàng loạt 1–14 ảnh với hàng đợi & badge tiến độ `1/N`), `svg_layering` (Trình sửa SVG tương tác CSP-safe ẩn/hiện `<g>`, sửa `<text>`/`<tspan>`, Khôi phục & tải `.svg`), `layers` (4 chế độ: Tách lớp RGBA `decompose`, Cắt chủ thể `object_cutout`, Tách nhiều vật thể `multi_object_cutout`, và Khoanh vùng cắt ảnh `visual_markup_cutout` dùng 2 canvas tách biệt nét tẩy), `perception` (Segmentation / Depth / Normals + `SplitCompareSlider`)
- Prompt Enhancer, Negative Prompt, Templates, History, Styles, và cài đặt Gemini BYOK tức thì (`SettingsModal`)

**Files**:

- `src/app/features/image-gen/` - Canvas-First Studio (`ImageGenStudio`, `StudioStage`, `StudioStageToolbar`, `StudioEditThreadBar`, `StudioComposer`, `StudioReferenceStrip`, `StudioInspector`, `InspectorModeControls`, `CustomDimensionsControl`, `MaskCanvasOverlay`, `LayerStackPanel`, `SvgStageViewer`, `SvgLayerEditorSidebar`, `SplitCompareSlider`)
- `src/app/api/generate-image/route.ts` & `src/app/api/generate-image/reference-upload-url/route.ts`
- `src/app/api/edit-image/route.ts` & `src/app/api/edit-image-multi/route.ts`
- `src/app/api/image-studio/svg/[messageId]/route.ts`
- `src/app/api/batch-gen-quota/route.ts`

**Route**: `/images`

---

### 2.6 Gallery

**Mô tả**: Quản lý toàn bộ tài sản ảnh, PNG trong suốt, tách lớp RGBA, Perception map và Vector SVG từ Chat & Image Studio.

**Tính năng**:

- Infinite scroll (20 mục/lần, bao gồm cả SVG-only không có ảnh raster)
- Tìm kiếm theo prompt, lọc theo ngày, lọc theo model (gồm nhóm Legacy), lọc theo chế độ Studio (`create`, `edit_mask`, `upscale`, `svg_layering`, `layers`, `perception`)
- Re-sign URL tức thì khi mở chi tiết (`GET /api/gallery/[id]`), hiển thị `LayerStackPanel`, `SvgStageViewer`, `SplitCompareSlider`, nền checkerboard cho alpha PNG, tải xuống SVG & "Mở trong Studio"
- Remix, Delete dọn đủ đa tài sản (`DELETE /api/gallery/[id]`), Image Compare (chặn mục SVG-only)

**Files**:

- `src/app/features/gallery/` - `GalleryView`, `GalleryDetailDialog`, `ImageCompareModal`
- `src/app/api/gallery/route.ts`, `src/app/api/gallery/[id]/route.ts`

**Route**: `/gallery`

---

### 2.7 Voice Features

**Mô tả**: Speech-to-Text input và Text-to-Speech playback.

**Tính năng**:

- Voice input với waveform indicator
- TTS button trên tất cả AI messages
- Auto language detection (VN/EN/DE)
- Browser compatibility warnings

**Files**:

- `src/app/features/chat/components/VoiceButton.tsx` - Voice input button
- `src/lib/features/voice/useSpeechRecognition.ts` - STT hook
- `src/lib/features/voice/useSpeechSynthesis.ts` - TTS hook

---

### 2.8 Token Count Display

**Mô tả**: Hiển thị token usage từ AI Provider cho mỗi AI message.

**Tính năng**:

- Badge hiển thị total tokens ở góc dưới-phải của message
- Tooltip breakdown: Input (`promptTokenCount`) / Output (`candidatesTokenCount`) / Thinking (`thoughtsTokenCount`)
- Format số lớn (1.2K, 1.5M)
- Lưu vào DB trong `messages.meta`

**Data Flow**:

```
AI Provider Response → usageMetadata → SSE event: meta (type: "usageMetadata") → Save to DB → Load với messages → TokenBadge UI
```

**Token Types**:

- **Input**: Prompt + system instructions + conversation history
- **Output**: Tokens AI đã generate
- **Thinking**: Internal reasoning (Gemini 3.5 / 4 Hydrogen & Neon, Claude 5.5, OpenUncensored DeepSeek/Kimi/Qwen/MiMo/GLM, GLM 5.2, Strata Local)

**Files**:

- `src/app/api/chat-stream/streaming/post-processing.ts`, `src/app/api/chat-stream/streaming/gemini-stream.ts`, `src/app/api/chat-stream/streaming/strata-stream.ts` - Extract & emit `usageMetadata`
- `src/app/features/chat/components/TokenBadge.tsx` - UI component
- `src/app/features/chat/components/ChatBubble.tsx` - Integration
- `src/lib/features/chat/messages.ts` - `MessageMeta` interface

---

### 2.9 Enhanced Streaming UX

**Mô tả**: Cải thiện trải nghiệm streaming để đạt tiêu chuẩn tương tự ChatGPT/Gemini.

#### Typewriter Buffer

Decouple network streaming từ visual rendering để text xuất hiện ổn định (`useTypewriterBuffer.ts`):

- Buffer tokens từ SSE → drain đều đặn theo từng frame
- Khi stream xong (`done`), gọi `stopTypewriter(true)` để flush toàn bộ buffer ngay lập tức
- Tự động flush nhanh nếu buffer tích tụ lớn

#### Smart Auto-Scroll

Logic thông minh cho auto-scroll trong chat:

- **Scroll during streaming**: Tự động scroll xuống khi AI đang stream
- **Cancel on user scroll up**: Nếu user scroll lên, auto-scroll bị hủy
- **Re-enable on scroll back**: Khi user scroll lại xuống cuối (within 50px), auto-scroll được bật lại
- **Scroll to bottom when done**: Scroll xuống cuối khi stream hoàn thành (nếu chưa bị cancel)

#### ThinkingBlock Animation

Hiển thị AI thinking process (Gemini 3.5 Flash-Lite, Gemini 4 Hydrogen/Neon, Claude 5.5, OpenUncensored, GLM 5.2, Strata Local):

- Default collapsed (click để expand)
- Smooth collapse/expand animation với Framer Motion
- Auto-scroll content khi expanded và đang streaming
- Hiển thị trực tiếp số token suy nghĩ và thời gian suy luận (`thinkingStats`)
- Max height 384px với scroll overflow

#### Typing Cursor

- Blinking cursor ở cuối text khi đang streaming
- Chỉ hiển thị cho message cuối cùng khi streaming

#### Message Entry Animation

- Fade + slide animation khi message xuất hiện trong chat

#### Deep Thinking & Provider Timeouts

Extended timeouts trong `TIMEOUT_CONFIG` (`src/app/api/chat-stream/streaming/types.ts`):

| Model Tier               | Normal | Deep Thinking |
| ------------------------ | ------ | ------------- |
| Gemini 4 (Hydrogen/Neon) | 15 min | 15 min        |
| Claude 5.5               | 5 min  | 10 min        |
| OpenUncensored           | 5 min  | 8 min         |
| Pro Models               | 5 min  | 10 min        |
| Flash Models             | 4 min  | 8 min         |
| Strata Local             | 5 min  | 5 min         |
| Default / Other          | 3 min  | 3 min         |

**Files**:

- `src/app/features/chat/components/hooks/useChatStreamController.ts` - Stream controller
- `src/app/features/chat/components/hooks/useTypewriterBuffer.ts` - Typewriter buffer
- `src/app/features/chat/components/ChatBubble.tsx` - ThinkingBlock, TypingCursor, animations
- `src/app/features/chat/components/ChatApp.tsx` - Smart auto-scroll orchestration
- `src/app/api/chat-stream/streaming/types.ts` - `TIMEOUT_CONFIG`

---

### 2.10 Projects (Knowledge Base)

**Mô tả**: Tổ chức conversations theo project với Knowledge Base riêng được chuẩn hóa hoàn toàn trên mô hình `gemini-embedding-2` (3072 chiều).

**Tính năng**:

- Tạo project với icon/màu tùy chọn (embedding model bất biến `gemini-embedding-2`)
- Upload documents để tạo knowledge base (giới hạn 5MB và tối đa 500 chunks (~350–400 KB text))
- Native Batching qua Google GenAI SDK (`@google/genai ^3.8.0`) với định dạng Content objects `{ role: "user", parts: [{ text }] }`
- Pre-insert chunk validation: kiểm tra dung lượng và số chunks trước khi tạo bản ghi DB, tránh rò rỉ quota tài liệu
- Auto-cleanup 15 phút: Dọn dẹp tài liệu kẹt processing qua cron job định kỳ (`/api/cron/cleanup`) và opportunistic cleanup trên API GET
- RAG search trực tiếp qua Postgres RPC `match_project_knowledge` kết hợp **RAG Reranker / Relevance Gate** bằng Gemini Decisions API (`ragReranker.server.ts`, truy xuất tối đa 15 ứng viên và chấm điểm 1 lượt lọc bỏ chunk nhiễu, fail-open về cosine similarity)
- Project settings modal với delete confirmation đẹp
- Bilingual support (Vietnamese/English)

**UI Improvements**:

- ChatGPT-style project view layout
- DeleteConfirmModal thay thế native confirm()
- Projects visible trên Chat và Gallery, ẩn trên Image Studio
- Auto-refresh UI sau khi delete chat

**Files**:

- `src/app/features/projects/` - UI Components
- `src/components/features/projects/` - Shared components
- `src/app/api/projects/` - API routes
- `src/lib/features/projects/` - Business logic

**Route**: Click project trong sidebar

---

### 2.11 Local LLM Integration (Strata Engine - 32K Context)

**Mô tả**: Tích hợp mô hình chạy cục bộ `Orcarouter-qwen3.8-flash-next-uncensored-iq3` (`strata-local`) qua bộ máy suy luận Strata (`http://127.0.0.1:8080/v1`) trong mục riêng **Local Models** của `ModelSelector`.

**Tính năng chính**:

- **Kiểm soát Thinking theo Request**: 4 mức `off` (mặc định, `reasoning_effort: "none"`) / `low` (`4,096` tokens) / `medium` (`8,192` tokens) / `high` (`12,288` tokens), tương thích quy tắc dự trữ câu trả lời `#984` của Strata.
- **Popover Thông Số Sinh Văn Bản (`LocalSamplingSettings`)**: 3 chế độ **Mặc định Qwen** (`default`), **Viết truyện** (`creative` — tối ưu viết tiểu thuyết sáng tạo chống lặp từ và chống liệt kê), và **Tùy chỉnh** (`custom` với 5 thanh trượt `temperature`, `top_p`, `top_k`, `min_p`, `presence_penalty`).
- **Quản lý 32K Context & Tái sử dụng KV Cache (`strataContextFit`)**: Cắt tỉa cửa sổ hội thoại theo điểm neo cố định (`FNV-1a hash % 4 === 0`), loại bỏ thẻ `<think>` khỏi lịch sử để giữ tỷ lệ Prompt Reuse > 90%, và đo token chính xác qua `/v1/messages/count_tokens` (tối đa 3 lần gọi).
- **Hàng đợi FIFO Tuần tự (`strataQueue`) & Timeout 300s**: Khóa cứng `concurrency = 1` (`maxPending = 2`) kèm kiểm tra Pre-DB Admission Gate (`getStrataAdmission`) để bảo vệ 12GB VRAM / 64GB RAM.
- **Hiển thị Trạng thái & Tiến độ Thời gian thực**: Đèn báo trạng thái Online/Loading/Offline (`GET /api/local-llm/health`), tiến độ nạp ngữ cảnh & vị trí hàng đợi trong `TypingDots`, và bộ đếm token/thời gian suy nghĩ trực tiếp trong `ThinkingBlock`.

**Files**:

- `src/lib/core/strataConfig.ts`, `src/lib/core/strataClient.ts`, `src/lib/core/strataQueue.ts`
- `src/lib/features/local-llm/strataThinking.ts`, `src/lib/features/local-llm/strataContextFit.ts`, `src/lib/features/local-llm/errors.ts`
- `src/app/api/chat-stream/streaming/strata-stream.ts`, `src/app/api/chat-stream/streaming/strata-stream-reader.ts`
- `src/app/api/local-llm/health/route.ts`
- `src/app/features/chat/components/LocalSamplingSettings.tsx`, `src/app/features/chat/components/LocalLlmStatusDot.tsx`

---

### 2.12 Novelcrafter Studio (Rich Manuscript Editor & 4-Tier Responsive Workspace)

**Mô tả**: Không gian sáng tác tiểu thuyết chuyên biệt tại `/novelcrafter` tích hợp Story Bible (Codex nhân vật, bối cảnh thế giới, dàn ý), các công cụ AI viết/biên tập trực tiếp (First Draft, Write, Rewrite, Expand, Describe, Brainstorm, Feedback), và trình soạn thảo bản thảo đa lớp trang trí.

**Tính năng chính**:

- **Tiptap v3 Rich Manuscript Editor & Inline Scene Beats (`tiptapMarkdown.ts`, `ChapterManuscriptEditor.tsx`)**: Nền tảng `@tiptap/react@^3.30.0` (`immediatelyRender: false`, `shouldRerenderOnTransaction: false`) khứ hồi Markdown 2 chiều lossless, giữ nguyên lịch sử `Ctrl+Z` độc lập theo từng chương, hỗ trợ bộ gõ tiếng Việt IME, gõ `/` mở **Slash Menu** (`/beat`, `/h1`, `/h2`, `/quote`, `/break`), chèn khối **Nhịp cảnh AI (`:::nc-beat`)** viết cảnh nối tiếp ngay tại chỗ, cùng chế độ **Cuộn máy đánh chữ** (`~45%` màn hình) và **Tập trung đoạn đang viết**.
- **Lớp Trang Trí ProseMirror Thống Nhất (`tiptapDecorationsPlugin.ts`)**: Vẽ trực tiếp gạch chân nhận xét `[data-feedback-id]`, nhận diện thực thể Story Bible `[data-codex-id]` kèm thẻ xem trước (`CodexEntityPreview`), vùng kết quả tìm kiếm `.nc-search-hit` và diff AI nội tuyến trên một plugin `DecorationSet` duy nhất.
- **Inline AI Diff & Describe 6 Giác Quan (`useInlineAiDiff.ts`, `InlineAiDiffBar.tsx`, `ChapterSelectionToolbar.tsx`)**: Xem trước luồng AI trực tiếp trong bản thảo không làm bẩn lịch sử Undo hay kích hoạt autosave; nhấn `Tab` chấp nhận trong 1 transaction `Ctrl+Z`, `Esc` hủy sạch, hoặc chọn `Thử lại` / `Ngắn hơn` / `Dài hơn`; nút Miêu tả nâng cấp menu thả xuống 6 giác quan (`sight`, `sound`, `smell`, `taste`, `touch`, `metaphor` + Tất cả).
- **Bố Cục Single-Scroll, Chế Độ Tập Trung Thật, Tìm & Thay Toàn Truyện, Mục Tiêu & Sprint (Phase 3)**:
  - Gộp màn hình Viết còn **1 vùng cuộn dọc duy nhất** nhớ vị trí `scrollTop` từng chương, khung công cụ 2 tầng gọn gàng trên Desktop & Mobile (`NovelcrafterMobileUtilityBar` + `NovelcrafterMobileAiSheet` đủ tính năng như Desktop), và **Chế độ Tập trung (`Ctrl+Shift+F`)** ẩn toàn bộ thanh bên/top-bar với thanh trạng thái 1 dòng `FocusModeStatusBar`.
  - **Tìm kiếm & Thay thế (`Ctrl+F` / `Ctrl+Shift+H`)**: Tìm kiếm Unicode trong chương hoặc trên toàn bộ truyện (`findReplaceEngine.ts`), nhảy thẳng tới kết quả và xác nhận an toàn (`confirm()`) khi thay thế hàng loạt nhiều chương.
  - **Mục tiêu Số từ & Sprint Timer (`WritingGoalSprintPopover.tsx`)**: Theo dõi tiến độ Ngày / Chương / Toàn truyện (thanh tiến độ `2px`) và bộ đếm ngược Sprint `15` / `25` / `45` phút kèm tốc độ `WPM`.
  - **Floating Selection Bubble & Quick Edit (`Ctrl+K`)**: Thanh công cụ nổi ngay trên/dưới đoạn văn bôi đen với menu Rewrite, Describe 6 giác quan, Expand, Feedback và ô nhập lệnh sửa nhanh tại chỗ.
- **Tiptap Smart Dictation & Workshop Live Brainstorm (`tiptapHandleMethods.ts`, `useNovelcrafterVoiceBridge.ts`)**: Nút Mic Smart Dictation (`gemini-transcribe-live-1`) trên thanh công cụ Desktop & Mobile chèn/thay thế chữ trực tiếp tại vị trí con trỏ prose (`beginDictationAnchor`/`applyDictationText`), và nút **Live Brainstorm** trong Workshop Chat kết nối ngữ cảnh truyện (lọc bỏ `privateNotes` & `visibleToAI: false`, tự hủy khi đổi truyện) để lưu các lượt trao đổi kèm 3 nút Codex / Beat / Insert.
- **Bố Cục 4 Tầng Màn Hình (`useDockedPanes` & `studioLayout`)**: Tự động điều phối số lượng bảng điều khiển mở đồng thời (`maxDockedSidePanes`: `0` trên Mobile/Tablet `<1180px`, `1` trên Laptop `1180–1535px`, `2` trên Desktop `1536–1919px`, `3` trên Full HD/QHD `>=1920px`), ẩn Header toàn cục trên desktop và đưa thanh `ChapterAiToolbar` lên toàn chiều rộng.
- **Độ Dài Từ Tùy Chỉnh Khi Viết Tiếp (`writeLength`)**: Các mốc chọn nhanh (`~300`, `~600`, `~1000`, `~2000` từ) kết hợp ô nhập số từ tùy ý (`50–4000` từ) trong menu **Viết tiếp** (`ChapterAiToolMenus.tsx`), tự động kẹp biên an toàn qua `clampWriteLengthWords`.
- **Prompt Studio IDE (`/novelcrafter/prompts` & tab `Prompt Studio` trong AI Settings)**: Không gian làm việc IDE 2 cột quản lý tập trung **37 nút/chế độ AI** thuộc 6 nhóm tính năng (`bible`, `write`, `rewrite`, `feedback`, `expand`, `brainstorm`):
  - Thanh điều hướng dùng chung trên đỉnh `NovelcrafterAiSettingsWorkspace` hiển thị xuyên suốt nút **Quay lại Studio** (`onClose` / `backHref="/novelcrafter"`), tên truyện và menu `PromptStudioPresetBar` gọn gàng không tràn ở `375px`; cột bên trái (`md:w-64 lg:w-72`) gom 6 nhóm accordion thu/mở chuẩn ARIA kèm nhãn ngắn gọn không cắt chữ và điều hướng bàn phím roving `tabIndex`.
  - Cột giữa/trái trên `lg+` chỉnh sửa chỉ dẫn gốc (`promptDirectiveOverride`) với biến động (`{{tone}}`, `{{criteria}}`, `{{senses}}`, `{{category}}`) và khóa cứng đuôi định dạng bắt buộc (`FEEDBACK_FORMAT_CONTRACT`, `=== OPENING 1/2/3 ===`, `<current_<target>>`), kết hợp lưới **2 cột thẻ ngữ cảnh** Story Bible & Chương (`11` nút) hiển thị huy hiệu `<tag>` khớp màu và nút định vị nhanh `Crosshair` (chỉ bật khi khối `<tag>` thực sự hiện diện trong XML).
  - Cột phải trên `lg+` là **Live XML Inspector** cao toàn phần (`PromptStudioXmlPreview` + `xmlPreviewHighlighter.ts`) tự động tô màu cặp thẻ mở/đóng theo **4 nhóm màu ngữ nghĩa theo theme** (`bible`, `style`, `chapter`, `directive` đạt tương phản WCAG AA `>= 4.5` trên cả 10 tổ hợp Dark/Light), vẽ đường kẻ dọc dẫn hướng thụt lề (`border-l` indent guides) kiểu VS Code và đồng bộ sáng vùng hai chiều khi rê chuột/định vị thẻ.
  - Hỗ trợ **3 Bộ mẫu tích hợp** (`default`, `lean_context`, `deep_continuity`) và lưu tối đa **20 Bộ mẫu cá nhân** trong `localStorage` (`vikini:novelcrafter:prompt-studio`).
- **Dynamic Prompt Source Tooltips (`PromptSourceTooltip` & `promptSourceSummary`)**: Tùy chọn **Prompt Inspector** (mặc định tắt, bật trong Cài đặt AI) dùng 1 `<TooltipPrimitive.Provider>` duy nhất ở gốc app Studio & Prompt Studio; khi bật và hover/focus vào nút AI, hiển thị thẻ tooltip liệt kê chính xác `<story_bible>`, `<chapter_context>` và đầu vào trực tiếp theo Prompt Studio.
- **Kiểm Tra Nhanh Chất Lượng & Nhất Quán Chương (Decisions API) + Hướng Dẫn Tích Hợp Sẵn**: Endpoint `POST /api/novelcrafter/quick-check` (`quickCheck.server.ts`) đánh giá 6 tiêu chí (`codexConsistency`, `povConsistency`, `settingContinuity`, `pacingTension`, `dialogueClarity`, `editReadiness`) trong ~200ms tôn trọng cờ hiển thị AI của Hồ sơ Truyện (`selectStoryBibleDependencies`), đi kèm hộp thoại kết quả `ChapterQuickCheckDialog.tsx` (CTA sang Nhận xét chi tiết) và hướng dẫn sử dụng song ngữ VI/EN 5 mục (`QuickCheckGuideSection.tsx`, truy cập ở cả tab Hướng dẫn và menu `⋯`).
- **Hệ Thống Worldbuilding, Đồng Sáng Tác & Xuất Bản Chuyên Nghiệp (Phase 4)**:
  - **Unified Codex 6 Danh Mục + Progressions `<= K` + Auto-Extract (`UnifiedCodexWorkspace.tsx`, `codexContextEngine.ts`, `/api/novelcrafter/codex-extract`)**: Hợp nhất Nhân vật & Thế giới thành 6 danh mục (`character`, `location`, `faction`, `item`, `lore`, `subplot`), tự động migrate 1 lần không mất dữ liệu cũ, lọc diễn tiến theo thứ tự chương (`<= K`), mở rộng 1-hop quan hệ (`<= 8` thẻ / `4,000` ký tự), khóa cứng `privateNotesVisibleToAI` fail-safe, quét bản thảo đề xuất thẻ Codex/Progressions, và tô sáng đủ 6 nhóm màu ngay trên Tiptap.
  - **Workshop Chat Đa Lượt (`NovelcrafterRightPane.tsx`, `NovelcrafterWorkshopChatPane.tsx`, `/api/novelcrafter/workshop-chat`)**: Cột phải 2 tab (`Lịch sử AI` | `Workshop Chat`), Context Chips (`Chương hiện tại`, `Tóm tắt trước`, `Toàn bộ dàn ý`, tối đa 5 thẻ Codex) kèm ước lượng token live, bảo vệ chống rò rỉ luồng khi đổi truyện, và 3 thao tác nhanh (`Tạo thẻ Codex`, `Đẩy vào Phân cảnh`, `Chèn vào bản thảo` qua Inline Diff `allowRetry: false`).
  - **Kéo Thả Dàn Ý (`@dnd-kit`), Auto-Grow Scene Beats & Ma Trận Cốt Truyện (`NovelcrafterOutlineBoard.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `NovelcrafterPlotMatrixView.tsx`)**: Sắp xếp trực quan Hồi, Chương (kể cả chuyển Hồi) và Phân cảnh; ô Phân cảnh tự giãn giữ dấu cách khi gõ và chặn xuống dòng; thêm tab thứ 4 `Ma trận` theo dõi xuất hiện nhân vật, cảnh báo vắng mặt `>= 3` chương, mất cân bằng POV `> 65%`, tuyến truyện phụ và ghi chú ô.
  - **Xuất Bản `.docx`/`.epub`, Sao Lưu Toàn Bộ `.json` & Prompt Studio Test-Run (`docxExporter.ts`, `epubExporter.ts`, `storyBackupJson.ts`, `PromptStudioTestRunPanel.tsx`)**: Xuất Word `.docx`, Ebook EPUB3 `.epub` chuẩn xác thoát XML/loại `:::nc-beat`, xuất/nhập bản sao lưu `.json` 5 MiB có `reconcileImportedBackupModels`; hợp nhất lối vào AI Settings / Prompt Studio, cảnh báo `confirm()` khi rời bản sửa Prompt chưa lưu, và **Chạy thử trên chương hiện tại** an toàn không ghi đè bản thảo.
- **Trợ Giúp Theo Ngữ Cảnh (`?`) Toàn Diện (Phase 5 — `helpTopics.ts`, `NovelcrafterHelpButton.tsx`)**:
  - Tích hợp biểu tượng hình tròn `?` (`HelpCircle`) trên **toàn bộ 44 tính năng** thuộc 6 nhóm (`Viết & Biên tập AI`, `Điều hướng & Lịch sử`, `Dàn ý & Bảng cốt truyện`, `Ma trận cốt truyện`, `Hồ sơ Truyện & Codex`, `Cài đặt AI, Prompt Studio & Xuất bản`) ở cả Desktop và Mobile, hỗ trợ Popover độc lập (`modal={false}`, `collisionPadding={12}`, giữ tiêu điểm khi soạn thảo với `preserveFocus`) và chế độ mở tại chỗ `NovelcrafterInlineHelpRow` bên trong menu/popover nổi với phím `Esc` phân tầng chính xác, đồng bộ song ngữ VI/EN theo chuẩn STE-lite.
- **Đồng Bộ Chuẩn Hóa 5 Bảng, Lưu Nháp Offline IndexedDB & Xử Lý Xung Đột 2 Chiều (Phase 2)**:
  - Lưu trữ phía server chuẩn hóa 5 bảng Supabase (`nc_save_story_atomic` & `nc_patch_chapter_atomic`) kèm lazy migration không gián đoạn từ `messages`, mã hóa AES-256-GCM fail-closed (`storyEncryption.server.ts`), và API lưu từng phần `PATCH /api/novelcrafter/chapters/[chapterId]` giảm payload từ `~150 KiB` xuống `~5–20 KiB`.
  - Lưu bản nháp offline không giới hạn quota 5 MB qua IndexedDB (`indexedDbDraftStore.ts`, LRU 20 truyện, dự phòng memory an toàn cho Safari Private Mode & `pagehide`), gộp phạm vi thay đổi (`pendingDirtyScopeByStoryRef`, `storySyncCoordinator.ts`) tự động chọn `PATCH` vs `PUT`.
  - Hộp thoại `ConflictResolutionModal` (Radix Dialog, cả trên `/novelcrafter` và `/novelcrafter/prompts`) đối chiếu khác biệt nội tuyến và song song 2 cột ở cả phạm vi `chapter` lẫn `story`, kèm 3 nút lựa chọn an toàn (`conflictDiff.ts`, `storyConflictActions.ts`).
  - Ngân sách ngữ cảnh động 4 bậc theo kích thước model (`contextBudget.ts`: 8k cho `32K`, 24k cho `<=200K`, 48k cho `<=600K`, 80k cho `1M`) và bộ 4 parser nâng cấp (`feedbackParser.ts`, `characterParser.ts`, `openingsParser.ts`, `chapterOutline.ts`) chịu lỗi code fence, CDATA, ngoặc kép cong và JSON/XML streaming dở.

**Files**:

- `src/lib/features/novelcrafter/storyConstants.ts`, `storySchemas.ts`, `streamSchemas.ts`, `storyEncryption.server.ts`, `legacyStoryStorage.server.ts`, `storyPersistence.server.ts`, `chapterPersistence.server.ts`, `indexedDbDraftStore.ts`, `storySyncProtocol.ts`, `storySyncCoordinator.ts`, `conflictDiff.ts`, `contextBudget.ts`
- `src/lib/features/novelcrafter/tiptapMarkdown.ts`, `tiptapPosMap.ts`, `tiptapSceneBeatNode.ts`, `tiptapDecorationsPlugin.ts`, `tiptapSlashPlugin.ts`, `inlineDiffState.ts`, `findReplaceEngine.ts`, `writingGoals.ts`, `src/lib/features/novelcrafter/manuscriptTypography.ts`, `src/lib/features/novelcrafter/selectionBubblePlacement.ts`, `src/lib/features/novelcrafter/studioLayout.ts`
- `src/lib/features/novelcrafter/contextNodes.ts`, `writeLength.ts`, `promptActions.ts`, `promptDirectiveDefaults.ts`, `storyBibleDependencies.ts`, `promptStudioPresets.ts`, `promptStudioSettings.ts`, `promptStudioStore.ts`, `promptStudioPreview.ts`, `xmlPreviewHighlighter.ts`, `promptSourceSummary.ts`, `streamRequestBody.ts`, `codexSchemas.ts`, `codexMigration.ts`, `codexLimits.ts`, `codexContextEngine.ts`, `codexEncryption.server.ts`, `codexExtract.ts`, `codexExtract.server.ts`, `workshopChatPrompt.ts`, `workshopChat.server.ts`, `outlineReorder.ts`, `plotMatrix.ts`, `docxExporter.ts`, `epubExporter.ts`, `storyBackupJson.ts`, `promptTestRunRequest.ts`, `helpTopics.ts`
- `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`, `NovelcrafterModalsHost.tsx`, `ConflictResolutionModal.tsx`, `ChapterEditorWorkspace.tsx`, `ChapterManuscriptEditor.tsx`, `SceneBeatNodeView.tsx`, `EditorSlashMenu.tsx`, `InlineAiDiffBar.tsx`, `ChapterFindReplaceBar.tsx`, `WritingGoalSprintPopover.tsx`, `ChapterFormatMenu.tsx`, `FocusModeStatusBar.tsx`, `NovelcrafterMobileUtilityBar.tsx`, `NovelcrafterMobileAiSheet.tsx`, `ChapterSelectionToolbar.tsx`, `ChapterAiToolbar.tsx`, `ChapterAiBrainstormMenu.tsx`, `PromptSourceTooltip.tsx`, `NovelcrafterHelpButton.tsx`, `UnifiedCodexWorkspace.tsx`, `CodexEntryList.tsx`, `CodexEntryDetailPanel.tsx`, `CodexProgressionsSection.tsx`, `CodexAutoExtractModal.tsx`, `NovelcrafterRightPane.tsx`, `NovelcrafterWorkshopChatPane.tsx`, `WorkshopQuickCodexDialog.tsx`, `NovelcrafterPlotMatrixView.tsx`, `PlotMatrixCellPopover.tsx`, `AutoGrowTextarea.tsx`, `SortableDndItem.tsx`, `prompt-studio/PromptStudioApp.tsx`, `prompt-studio/PromptStudioTestRunPanel.tsx`
- `src/app/features/novelcrafter/hooks/useTiptapManuscriptEditor.ts`, `useInlineAiDiff.ts`, `useWritingGoalsAndSprint.ts`, `useStudioWorkspaceControls.ts`, `useChapterEditorController.ts`, `useDockedPanes.ts`, `usePromptStudioController.ts`, `usePromptTestRun.ts`, `useCodexAutoExtract.ts`, `useWorkshopChatStream.ts`, `useStoryPhase4Mutators.ts`, `useNovelcrafterCatalog.ts`, `useStoryPersistenceLifecycle.ts`, `useStoryHydrationEffect.ts`
- `src/app/api/novelcrafter/chapters/[chapterId]/route.ts`, `src/app/api/novelcrafter/state/route.ts`, `src/app/api/novelcrafter/codex-extract/route.ts`, `src/app/api/novelcrafter/workshop-chat/route.ts`, `src/app/novelcrafter/prompts/page.tsx`

**Route**: `/novelcrafter`, `/novelcrafter/prompts`

---

### 2.14 Vikini Live Voice, Smart Dictation, Chat Hover Tooltips & Dynamic Features Hub

- **Smart Dictation (`gemini-transcribe-live-1` + Web Speech Fallback)**: Dùng `AudioWorklet` (`/worklets/pcm16-processor.js`) thu âm PCM 16kHz chống răng cưa qua Ephemeral Token (`POST /api/live/token { mode: "dictation" }`), thay thế chuỗi cumulative không nhân đôi từ ở Chat (`VoiceButton`), Novelcrafter Tiptap (`ChapterToolbarUtilityGroup` / `NovelcrafterMobileUtilityBar`), và Image Studio (`StudioComposer` — chỉ Dictation, không có Live Call), tự động fallback sang Web Speech API khi không khả dụng.
- **Vikini Live 1 (`gemini-live-1`) & Live Duplex 1 (`gemini-live-duplex-1`)**: Giao tiếp thoại thời gian thực 2 chiều qua Live Interactions API (`v1beta`, WebRTC primary qua `InteractionWebRTCTransport` + WebSocket fallback `24kHz` PCM), hỗ trợ 12 giọng đọc, mức suy luận (`minimal`/`low`/`medium`), chia sẻ Camera/Màn hình 1 FPS (`live_video`, Pro/BYOK), tìm kiếm Google Search & RAG Projects (`/api/live/tools`), đổi GEM/Persona giữa cuộc gọi, ngắt tự động khi im lặng 75s (cảnh báo ở giây 60), đồng hồ đo server-clock (`POST /api/live/usage`) và lưu lịch sử hội thoại mã hóa AES-256-GCM (`POST /api/live/transcript`).
- **5 Premade Voice GEMs (`20261217180500_seed_voice_premade_gems.sql`)**: `Voice Podcast & Mentor`, `Luyện Nói & Phản Xạ`, `Rubber Duck Debug`, `Phụ Tá Xem Màn Hình`, và `Bạn Đồng Hành Sáng Tác`.
- **Chat Hover Tooltips (`ChatFeatureTooltip`, `chatTooltips.ts`)**: Mọi nút điều khiển Chat dùng 1 `<TooltipProvider>` gốc duy nhất tại `providers.tsx` hiển thị tiêu đề + mô tả 1 câu + ví dụ thực tế (không thêm icon `?`), ẩn tự động khi Popover/Dropdown đang mở.
- **Dynamic Features Hub (`/features` & `/features?tab=limits`)**: Gắn trên `AppRail` (`Compass`) ngay dưới `Novelcrafter` (khớp chính xác `p === "/features"`) và card giới thiệu dưới 5 chip gợi ý tại New Chat (`DashboardView`). Tab **Tổng quan** trình bày 9 nhóm tính năng kèm tình huống thực tế; tab **Hạn mức & Model** đọc động từ `GET /api/features/limits` phản ánh tức thời mọi thay đổi của Admin trên `/admin`.

**Files**:

- `src/lib/features/live/`, `src/lib/features/voice/audioPcmCapture.ts`, `src/lib/features/voice/useSmartDictation.ts`, `src/lib/features/chat/chatTooltips.ts`, `src/lib/features/hub/`
- `src/app/api/live/{token,usage,tools,transcript}/route.ts`, `src/app/api/features/limits/route.ts`
- `src/app/features/live/`, `src/app/features/hub/`, `src/app/features/page.tsx`, `src/app/features/chat/components/ComposerVoiceActions.tsx`, `src/app/features/novelcrafter/hooks/useNovelcrafterVoiceBridge.ts`

## 3. Roadmap (Dự kiến)

| Tính năng               | Priority | Effort    | Notes                                                                                      |
| ----------------------- | -------- | --------- | ------------------------------------------------------------------------------------------ |
| ~~Multi-model support~~ | ~~Done~~ | ~~Done~~  | ✅ Implemented (Gemini, Claude 5.5, OpenUncensored, Grok 4.7, Groq, GLM 5.2, Strata Local) |
| ~~Knowledge Base~~      | ~~Done~~ | ~~Done~~  | ✅ Implemented via Projects (`gemini-embedding-2`)                                         |
| ~~Creative Writing~~    | ~~Done~~ | ~~Done~~  | ✅ Implemented via Novelcrafter Studio & Prompt Studio                                     |
| Code Artifacts          | High     | High      | Render HTML/React real-time                                                                |
| Plugin System           | Low      | Very High | Extensibility                                                                              |

---

## 4. Dependencies Giữa Các Tính Năng

```mermaid
graph TD
    Auth[Google OAuth] --> Chat
    Auth --> Admin
    Auth --> ImageStudio
    Auth --> Gallery
    Auth --> Novelcrafter[Novelcrafter Studio]

    Chat --> Conversations
    Chat --> Messages
    Chat --> Streaming
    Chat --> LocalLLM[Local LLM Strata]

    Conversations --> GEMs
    Conversations --> Personas
    Conversations --> Projects[Projects & RAG]
    Conversations --> Files[File System]
    Conversations --> Branching[Conversation Branching]

    Novelcrafter --> PromptStudio[Prompt Studio]
    Novelcrafter --> Messages
    Novelcrafter --> GEMs

    Messages --> Encryption
    Messages --> ImageGen[Image Generation]

    ImageGen --> Gallery

    ImageStudio[Image Studio] --> ImageGen

    Admin --> UserManagement
    Admin --> GEMManagement
    Admin --> PersonaManagement[Persona Management]
    Admin --> RankConfig
    Admin --> AuditLogs[Audit Logs & Stats]

    RankConfig --> DailyLimits
    RankConfig --> RateLimiting
    RankConfig --> WebSearch
    RankConfig --> AllowedModels[Allowed Models]
```
