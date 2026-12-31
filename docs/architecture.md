# Architecture & System Overview

## 1. Technology Stack

### Core

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router)
- **Language**: [TypeScript](https://www.typescriptlang.org/)
- **Runtime**: Node.js 24.x

### UI & Styling

- **Styling**: [Tailwind CSS 4](https://tailwindcss.com/)
- **Components**: [shadcn/ui](https://ui.shadcn.com/) (Radix UI primitives)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Animations**: [Framer Motion](https://www.framer.com/motion/)

### Data & Backend

- **Database**: [Supabase](https://supabase.com/) (PostgreSQL + `pgvector`)
- **Authentication**: NextAuth v5 (Google OAuth)
- **Caching & Rate Limiting**: [Upstash Redis](https://upstash.com/)
- **ORM/Query**: Standard Postgres client / Supabase JS (`service_role` server-side)

### AI & Intelligence

- **Primary LLM**: [Google Gemini](https://ai.google.dev/) (`@google/genai ^3.8.0`, locked `apiVersion: "v1beta"` — Gemini 3.5, 4 Hydrogen/Neon, `gemini-embedding-2`, and `gemini-decision-1` Decisions API)
- **Additional Providers**: Anthropic Claude (`claudeClient.ts`), OpenUncensored (`openUncensoredClient.ts`, `openUncensoredHelpers.ts`, `openuncensored-stream.ts`), Groq (`groqClient.ts`), OpenRouter (`openRouterClient.ts`), Local LLM Strata Engine (`strataClient.ts`, `strataQueue.ts`)
- **Orchestration**: Custom multi-provider SSE streaming implementation

### State Management

- **Client State**: [Zustand](https://github.com/pmndrs/zustand)
- **Server State**: [SWR](https://swr.vercel.app/)

## 2. Project Structure

All source code is organized under the `src/` directory.

### `src/app/` (Application Layer)

Follows the Next.js App Router conventions.

- `api/`: Backend API routes (Chat stream, Novelcrafter, Projects, Gems, Personas, Image Studio, Admin, etc.)
- `auth/`: Authentication related routes (`/auth/signin`, `/auth/error`, `/auth/signout`).
- `novelcrafter/`: Novelcrafter Studio (`/novelcrafter`) and Prompt Studio (`/novelcrafter/prompts`) routes.
- `admin/`: Admin Dashboard (`/admin`).
- `features/`: Feature-specific UI Layouts and Components (`chat`, `novelcrafter`, `projects`, `gems`, `personas`, `image-gen`, `gallery`, `sidebar`, `layout`).
- `globals.css`: Global styles and Tailwind directives.

### `src/lib/` (Logic Layer)

Separation of concerns between UI and business logic.

- `core/`: Singleton clients, core infrastructure, and promoted pure shared helpers (`supabase.server.ts`, `genaiClient.ts`, `decisionsClient.ts`, `claudeClient.ts`, `openUncensoredClient.ts`, `openRouterClient.ts`, `groqClient.ts`, `strataClient.ts`, `strataQueue.ts`, `modelRegistry.ts`, `modelPricing.ts`, `defaultModel.ts`, `limits.ts`, `redis.server.ts`, `byokHelpers.ts`, `thinkTags.ts`, `openUncensoredHelpers.ts`, `storageCleanup.ts`, `systemPromptBudget.ts`).
- `features/`: Business logic, hooks, and types for specific domains (`chat`, `novelcrafter`, `projects`, `files`, `gems`, `personas`, `local-llm`, `image-gen`, `voice`, `admin`).
- `utils/`: Shared utility functions (`translations/`, `constants.ts`, `errors.ts`, `logger.ts`).

### `src/components/` (Shared UI)

- `ui/`: Reusable primitive components (shadcn/ui based, themed via Vikini tokens — see Design System below).
- `features/`: Feature-specific shared components (e.g., `projects/`).

### Design System (Tokens & Primitives)

> Single source of truth for the visual language. See `src/components/AGENTS.md` for the enforced standards.

- **Token vocabulary (Vikini 3.0)** (defaults = Hoàng Hôn dark in `app/styles/themes/_shared/base.css`,
  overridden by `.theme-<family>-<mode>` in `app/styles/themes/<family>.css`): `--bg`, `--surface`,
  `--raised`, `--line`, `--text`, `--muted`, `--faint`, `--accent`, `--on-accent`, `--soft`, `--glow`,
  state colors (`--danger`, `--success`, `--warning`), and shared `--ring` / `--radius` / `--overlay` / `--on-overlay`.
  Vikini 2.x legacy aliases (`--surface-muted`, `--control-*`, `--border`, `--text-primary`, …) have been removed.
- **Typography scale & ESLint guards**: 7-step `12–32px` scale (`--type-12` .. `--type-32`, mapped in `@theme` to
  `text-xs`, `text-13`, `text-sm`, `text-base`, `text-xl`, `text-2xl`, `text-3xl`). `scripts/vikini-design-lint.mjs`
  (`vikini-design/no-raw-tailwind-colors`, `no-legacy-tokens`, `no-sub-12px-text`) and `eslint-plugin-react-hooks`
  enforce token purity, minimum `12px` text, and Rules of Hooks in `eslint.config.mjs`.
- **Themes**: 5 families (`hoanghon` default, `muc`, `reu`, `sen`, `than`) × dark/light, modelled in
  `lib/config/theme-config.ts`; `next-themes` stores the key (e.g. `hoanghon-dark`) and
  `useThemeKeyMigration` rewrites the 16 legacy ids from Vikini 2.x.
- **Tailwind v4 note**: there is **no `@config`**, so `tailwind.config.ts` color names
  (`bg-primary`, `bg-destructive`, `bg-background`, …) are **inert and must not be used**.
  Reference tokens with the arbitrary syntax instead: `bg-(--surface)`, `bg-(--raised)`,
  `text-(--text)`, `border-(--line)`, `ring-(--ring)`.
- **Canonical primitives** (`components/ui/`): `Button`, `Dialog`/`AlertDialog` (Radix —
  focus-trap + ESC built in), `Input`, `Textarea`, `Card`, `Select`, `Switch`, `Popover`,
  `DropdownMenu`, `Skeleton` (loading), `PageHeader` (page title/h1 + actions), `EmptyState`
  (empty data + next action), and the global `ConfirmDialogHost`.
- **Page frame**: `app/features/layout/components/AppFrame.tsx` wraps standard pages (Gallery, Describe,
  Gems, Personas, Project) with the sidebar, the header (☰ opens the drawer on mobile) and a scroll area;
  state comes from `useAppFrameState`. `Sidebar` composes the desktop `AppRail` (64px icon rail: new chat,
  Chat, Gems & Persona, Images, Novelcrafter, ⌘K, settings, account) with a per-section context panel and
  the mobile `MobileNavDrawer`; panel collapse is per section in `lib/store/layoutStore.ts` (persisted,
  rehydrated after mount). `ModelSelector` = one searchable list (`ModelPickerList`, logic in
  `lib/core/modelPicker.ts`, recent models in `lib/store/recentModelsStore.ts`), popover on desktop and
  bottom sheet on mobile; `GlobalCommandPalette` (in `MainLayout`) serves ⌘K on signed-in pages outside
  Chat. Chat view: unbubbled assistant messages with the model name, `MessageActions` icon-only with
  Delete in a "⋯" menu, and a desktop `ChatHeader` (title, project, rename/delete). Fonts: Be Vietnam Pro (UI), Newsreader (`font-serif`, prose),
  JetBrains Mono (`font-mono`) via `next/font/google` in `app/layout.tsx`.
- **Feedback**: `toast` (`lib/store/toastStore.ts`) for non-blocking messages; `confirm()`
  (`lib/store/confirmStore.ts`) for confirmations. Native `alert()`/`confirm()` and hand-rolled
  modal `div`s are banned.

### `src/lib/store/` (Global State)

- `languageStore.ts`: Bilingual language preference.
- `projectStore.ts`: Active project state.
- `toastStore.ts`: Toast notification state (non-blocking feedback).
- `confirmStore.ts`: Imperative `confirm()` API backing the global confirm dialog (replaces `window.confirm()`).

### `src/types/` (Type Definitions)

- Centralized TypeScript interfaces and type declarations.

### Test Organization

Tests are colocated with source files using the `.test.ts` / `.test.tsx` suffix.

- **E2E accessibility gate** (`tests/e2e/a11y.spec.ts`, Vikini 3.0 Phase 3D): injects `axe-core` (devDependency, pinned 4.11.1) into 7 routes × desktop/mobile plus the mobile composer options sheet, using the mocks in `tests/e2e/helpers`. It fails on the accessible-name rule family (`button-name`, `link-name`, `select-name`, `label`, `svg-img-alt`, …) and only logs other axe findings.

## 3. Key Features

### Chat System

> **File size policy (Advisory Only)**: See `src/lib/AGENTS.md` for AI-agent-optimized advisory size targets (`<= 800` UI/hooks/`src/lib/`, `<= 500` API routes, `<= 100` functions soft guideline; exempt translations/types/constants/registries/tests).

- **Real-time Streaming**: Custom multi-provider SSE implementation (`src/app/api/chat-stream/streaming/`).
- **Component Architecture**:
  - `ChatApp.tsx`: Main container and state orchestrator (~370 lines, delegating to `ChatConversationView.tsx`, `ChatMessagesArea.tsx`, `ChatOverlays.tsx`, `DashboardView.tsx`).
  - `ChatControls.tsx`: Composer dock wrapper (mobile fixed bar, disclaimer). Passes `ComposerLeadingControls` into `InputForm` via `renderLeadingControls` (no separate toolbar above the input since Vikini 3.0 Phase 3C).
  - `InputForm.tsx` & `InputModelControls.tsx`: Unified 2-row chat composer. Bottom row: "+" → leading controls → `ModelSelector` + `ThinkingLevelSelector` ("Suy luận: …" chip) → Mic → Send. Accent hairline (`composer-stream-line`) on the top edge while streaming.
  - `ComposerLeadingControls.tsx`: When the chat column is ≥ `@3xl/chat`: `aria-pressed` toggles (Tìm web, Luôn tìm kiếm — Gemini only), Local sampling, Gem/Persona chips, conflict badge. Narrower: a single "Tùy chọn" button with an active-count badge opening `ComposerOptionsSheet.tsx` (bottom sheet: switches with descriptions, thinking radiogroup, Gem, Persona, Model, Local sampling, Attach). Shared primitive: `ComposerChip.tsx`; level labels come from `thinkingOptions.ts` on top of `getAvailableThinkingLevels`.
  - `ChatBubble.tsx`: Message rendering (~467 lines).
  - `StreamErrorBanner.tsx`: Error display with accessibility.
- **ChatBubble Sub-components** (extracted for maintainability):
  - `SmartCode.tsx`: Code blocks with syntax highlighting, copy, expand/collapse.
  - `MessageActions.tsx`: Copy, edit, regenerate, branch, favorite, delete buttons.
  - `SourceLinks.tsx`: Web search & RAG source display.
  - `ImageGenPreview.tsx`: Generated image preview with actions.
- **Custom Hooks** (located in `src/app/features/chat/components/hooks/`):
  - `useChatStreamController`: Core SSE streaming orchestration.
  - `useTypewriterBuffer`: Smooth frame-aligned token rendering buffer.
  - `useThinkingLevel` & `useThinkingStats`: Per-model thinking level state and live reasoning token/time telemetry.
  - `useStrataSampling`: Local LLM sampling preset (`default`/`creative`/`custom`) management.
  - `useConversationBranching`: Conversation forking from any message.
  - `useChatModals`: Modal state management (Upgrade, Delete, Rename).
  - `useChatTranslations`: Memoized translation lookup.
  - `useUrlSync`: URL ↔ state synchronization.
  - `useAllowedModels`: Model permission checking.
  - `useWebSearchPreference`: Web search toggle state.
  - `useImageGenController`: Image generation flow.
- **Message Handling**: Supports diverse content types (Text, Code, Files, Images, Reasoning blocks).

### Gems & Personas (AI Assistants & Personalization)

- **GEMs**: Specialized AI system instructions with version history (`gem_versions`).
- **Personas**: User/premade response style profiles (`tone`, `useEmojis`, `useHeadersLists`, `userContext`, `customInstructions`) with quick switching (`PersonaQuickSwitch.tsx`).

### Projects & Knowledge Base (RAG)

- Organizes conversations into isolated Projects backed by a 3072-dimension `pgvector` Knowledge Base (`gemini-embedding-2`) and exact cosine similarity RPC `match_project_knowledge`.

### Novelcrafter Studio & Prompt Studio

- **Novelcrafter Studio (`/novelcrafter`)**: Specialized fiction writing workspace with Story Bible (Codex alias auto-matching, rolling chapter summaries `<story_so_far>`), zero-dependency `contentEditable="plaintext-only"` Rich Manuscript Editor (`ChapterManuscriptEditor.tsx`), inline feedback/codex decorations, 4-tier responsive layout (`useDockedPanes`), chapter snapshots with word-level diff, and `.md`/`.txt` export.
- **Prompt Studio (`/novelcrafter/prompts`)**: Customization engine for all 37 AI writing actions and 11 context nodes (`vikini:novelcrafter:prompt-studio`), paired with Radix Portal `PromptSourceTooltip` across all Studio AI action buttons.

### Local LLM (Strata Engine)

- Loopback-guarded (`127.0.0.1`/`localhost`) integration with Strata local inference (`strata-local`, 32K context window), sequential FIFO queue (`concurrency = 1`, `maxPending = 2`), FNV-1a anchor-window context fitter (`strataContextFit.ts`), and story-optimized sampling presets.

### File System

- Single `files` table with 30-day TTL for automatic cleanup.
- Unified file service (`fileService.server.ts`) handles upload, parsing, and provider formatting.
- Inline-first UX via `FilePreviewArea` and `FileLightbox` components.
- Supports: images, video, audio, documents, text, archives.
- Provider-aware: Gemini uses `fileUri`, others use base64/text extraction.

### Image Generation (Image Studio)

- **Nano Banana 3** (`gemini-nano-banana-3`) qua Gemini Interactions API (`v1beta`, `300s` timeout), giữ 2 model dự phòng (`gemini-nano-banana-2.1`, `gemini-3.1-flash-image`) với capability gating theo rank & Gemini BYOK (`modelCapabilities.ts`).
- **6 chế độ**: `create`, `edit_mask`, `upscale` (2K/4K/8K), `svg_layering`, `layers` (tách 3–6 lớp RGBA / cắt chủ thể), `perception` (segmentation/depth/normals + `SplitCompareSlider`), tối đa 14 ảnh tham chiếu và Google Search grounding.
- Route: `/images`
- **Images section (Vikini 3.0)**: `/images`, `/gallery` và `/describe` dùng chung `ImageSectionHeader.tsx` (h1 "Ảnh" + tabs Tạo ảnh / Thư viện / Mô tả ảnh với `aria-current`; compact `h-12` trên mobile với `sr-only` h1).
- Canvas-First UI bố cục qua `StudioStage.tsx`, `StudioComposer.tsx`, và `StudioInspector.tsx` (cùng `MaskCanvasOverlay`, `LayerStackPanel`, `SvgStageViewer`, `SplitCompareSlider`), dùng semantic tokens và giải thích trạng thái disabled qua `aria-describedby`.

### Gallery

- Image management for generated images
- Infinite scroll pagination
- Search and filter capabilities
- Route: `/gallery`

### Voice Features

- **Speech-to-Text**: Web Speech API with waveform indicator (`lib/features/voice/useSpeechRecognition.ts`)
- **Text-to-Speech**: Read AI responses aloud (`lib/features/voice/useSpeechSynthesis.ts`)
- Auto language detection (VN/EN/DE)

## 4. Data Flow

1. **Client Request**: User interacts with UI (e.g., sends message).
2. **Next.js API Route**: request handled by `app/api/`.
3. **Logic Layer**: `lib/features/` handles validation and logic.
4. **Services**:
   - **Auth**: Verified via Supabase Proxy (NextAuth).
   - **Data**: Persisted to Supabase PostgreSQL.
   - **AI**: Prompt constructed and sent to Google Gemini.
5. **Response**: Streamed back to client and state updated via SWR/Zustand.

## 5. Deployment & Infrastructure

### Hosting

- **Platform**: [Oracle Cloud Infrastructure (OCI)](https://cloud.oracle.com/) managed via [Coolify](https://coolify.io/) (Docker + Traefik reverse proxy with automatic Let's Encrypt HTTPS)
- **Domain**: `www.vikini.net` (canonical; `vikini.net` redirects to `www.vikini.net`; Cloudflare DNS kept in `DNS only` mode so Let's Encrypt renews cleanly and long-running Image Studio requests avoid Cloudflare's 100s proxy timeout)
- **Runtime**: Self-hosted Node.js (`output: "standalone"` in `next.config.ts`, port `3000`, `HOSTNAME=0.0.0.0`)
- **Cron Jobs**: Coolify **Scheduled Tasks** (`0 */6 * * *`) invoking `GET /api/cron/cleanup` with `Authorization: Bearer <CRON_SECRET|ATTACHMENTS_CRON_SECRET>`

### Environment Variables (Managed via Coolify Dashboard)

All API keys, secrets, and configuration variables are managed through the **Coolify Dashboard** at `Application → Environment Variables`. Enable **Runtime** availability for server variables, and set **Interpolation** to **Literal** (no `$VARIABLES` expansion) for secrets containing `$`. They are NOT stored in committed `.env` files in production.

| Variable                                              | Category           | Scope                                                                                                    |
| ----------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`                                      | AI Provider        | All Environments                                                                                         |
| `ANTHROPIC_API_KEY`                                   | AI Provider        | All Environments                                                                                         |
| `DEEPSEEK_API_KEY`                                    | AI Provider        | All Environments                                                                                         |
| `OPENROUTER_API_KEY`                                  | AI Provider        | All Environments                                                                                         |
| `OPENUNCENSORED_API_KEY`                              | AI Provider        | All Environments                                                                                         |
| `VENICE_API_KEY`                                      | AI Provider        | Optional (Venice AI Direct: `venice-uncensored-1-2`, `lustify-v8`)                                       |
| `GROQ_API_KEY` (alias `LLAMA3_API_KEY`)               | AI Provider (Groq) | All Environments                                                                                         |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`           | Auth               | All Environments                                                                                         |
| `NEXTAUTH_URL` / `AUTH_URL` / `NEXTAUTH_SECRET`       | Auth               | All Environments (HTTPS origin pins `trustHost` on OCI + Coolify; avoid empty `AUTH_URL=""`)             |
| `AUTH_TRUST_HOST`                                     | Auth               | Optional (`true` for trusted reverse proxy without pinned HTTPS URL; `false` kill-switch)                |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`          | Database           | All Environments                                                                                         |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Cache/Rate Limit   | All Environments                                                                                         |
| `DATA_ENCRYPTION_KEY`                                 | Security           | All Environments (64-char hex; must remain unchanged across host migrations to decrypt Supabase records) |
| `WHITELIST_EMAILS`                                    | Access Control     | Optional / Legacy                                                                                        |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_SECONDS`        | Rate Limiting      | Optional (defaults: `20` requests / `60s`)                                                               |
| `CRON_SECRET` / `ATTACHMENTS_CRON_SECRET`             | Cron Jobs          | All Environments                                                                                         |
| `ATTACHMENTS_BUCKET`                                  | Storage            | Optional (default `vikini-files`; must match Supabase Storage bucket)                                    |
| `WEB_SEARCH_ENABLED`                                  | Features (AI)      | Set `true` to enable Google Search in chat                                                               |
| `DECISIONS_API_ENABLED` / `DECISIONS_TIMEOUT_MS`      | Features (AI)      | All Environments                                                                                         |
| `HOSTNAME` / `PORT`                                   | Container Runtime  | Coolify Production (`0.0.0.0` / `3000` for Next.js `standalone`)                                         |
| `STRATA_ENABLED` / `STRATA_BASE_URL` / `STRATA_*`     | Local LLM (Strata) | Local / Self-Hosted                                                                                      |

> [!IMPORTANT]
> **Adding/rotating API keys**: Always use Coolify Dashboard (`Application → Environment Variables`) and back up `DATA_ENCRYPTION_KEY` securely in a password manager or offline encrypted store. Never commit secrets to the repository. Local development uses `.env.local` (see `env.local.example`).

### Limits Configuration

Limits are managed at **two levels**:

1. **Coolify Environment Variables**: Rate limiting (`RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_SECONDS`), file limits (via `rank_configs.max_file_size_mb`)
2. **Admin Dashboard (`/admin` → Limits tab)**: Per-rank daily message limits, max file size, feature toggles, allowed models — stored in `rank_configs` table in Supabase

## 6. Token Observability

> **Status**: Not yet implemented. Currently no automated token tracking for agent workflows.

### Future Implementation

Track token usage per workflow type to identify optimization opportunities:

- **Tokens per task completion** — total input+output tokens from first edit to passing `npm run verify`
- **Verify command cost** — tokens spent on iterative type-check/lint/test cycles vs. actual code generation
- **Workflow efficiency ratio** — `(tokens for code generation) / (total tokens)` — lower ratio = too much iteration

### Why This Matters

Most token cost comes from retry loops (fix → verify → fix → verify), not from the initial generation. Tracking these metrics enables data-driven decisions on model routing and workflow improvements.

## 7. Multi-Agent Governance Architecture

Quy trình phát triển và kiểm soát chất lượng của Vikini được vận hành bởi hệ thống phối hợp đa tác tử (Multi-Agent System) tuân thủ chuẩn Antigravity 2.0:

```text
User (PM) ──[Task]──▶ Orchestrator (Dispatcher)
                              │
                    (Zero-Self-Execution)
                              │
                              ▼
               [ Primary Planner: @planner Subagent ]
               (model: inherit — giữ phiên qua send_message)
                              │
                  (Uninterrupted Chain - KHÔNG ngắt quãng hỏi PM)
                              │
                              ▼
               [ Primary Reviewer: @reviewer Subagent ]
               (model: inherit — reactive wakeup)
                              │
                     [ Thẩm định + verify-plan.mjs ]
                              │
          ┌───────────────────┼───────────────────┐
          │                   │ (Plan nhạy cảm)   │ (Plan thường)
          ▼                   ▼                   ▼
 [CHANGES_REQUESTED]  [AWAITING_CRITIC]    [PLAN_APPROVED]
          │                   │                   │
          │    (Independent Critic Pass:          │
          │     Fresh @reviewer, zero history)    │
          │                   ├── DISAGREE ───────┼──► (Về @planner)
          │                   └── AGREE ──────────┤
          ▼                                       ▼
(Gửi lại @planner sửa)                 [ Pre-Flight Gate ]
(Tối đa 10 vòng lặp)                         │ (PASS)
                                             ▼
                                    [ Trình User (PM) Duyệt ]
                                             │
                                             ▼
                                    [ Unfreeze & Code ]
                                             │
                                             ▼
                                    [ npm run verify ]
```

### Các Cơ Chế Cưỡng Chế Cốt Lõi:

1. **Platform Hook Lifecycle (`PreToolUse`, `SessionStart`, `PostToolUse`, `Stop`)**: Chốt chặn tại `.agents/hooks.json` gồm [code-freeze-guard.js](../.agents/scripts/code-freeze-guard.js) (`guard-paths.js`, `command-policy.js`, `plan-scope.js`, `mcp-policy.js`) áp dụng phân cấp `deny` > `force_ask` (bao gồm mọi `**/AGENTS.md`) > `ask` > `allow`; cùng `session-start.js`, `post-tool-use.js`, `stop-gate.js` và `tests/architecture/fitness.test.ts` (AF-01..AF-07).
2. **Risk Tiers 0 / 1 / 2 & Orchestrator (Neon)**:
   - **Tier 0 (Fast-Track)**: `edit_file` (`<= 60` lines) cho i18n/CSS/UI nhỏ + `npm run type-check`.
   - **Tier 1 (Standard)**: Native Plan Mode (`exit_plan_mode`) tại `docs/plans/active/` + `force_ask`, thực thi bởi `Gemini 4 Hydrogen`.
   - **Tier 2 (High-Risk: Auth, `*.server.ts`, DB Migrations, Chat Stream, `.agents/**`, `**/AGENTS.md`)**: **Zero-Self-Execution** qua `@planner` ↔ `@reviewer` (tối đa 10 vòng lặp) + fresh **Independent Critic Pass** (`CRITIC_VERDICT: AGREE` + `[PLAN_APPROVED]`) và Pre-Flight Gate (`node scripts/verify-plan.mjs <plan>`).
3. **Contract-First Subagents & Hierarchical `AGENTS.md`**: Rules `always_on` (`00-core.md` + `01-workflow.md` `<= 6,000` chars, 0 bảng GFM) giữ Static Prefix gọn cho `Gemini 4 Neon (High)`; quy tắc chuyên miền đặt tại `src/app/api/AGENTS.md`, `src/components/AGENTS.md`, `src/lib/AGENTS.md`, `supabase/AGENTS.md` và `.agents/rules/02-bilingual-writing.md`.

### Cơ Chế Kiểm Chứng Plan (`scripts/verify-plan.mjs` & `scripts/verify-docs.mjs`)

- **`scripts/verify-plan.mjs`**: Kiểm chứng 7 heading của `## Technical Plan`, đối chiếu `file:line`, phát hiện `CRITIC_REQUIRED` (cho Security/Governance/Database/`**/AGENTS.md`/`src/app/api/chat-stream/`), kiểm tra `#### Critic Findings` (`>= 3` dòng có `file:line`), và xác nhận `CRITIC_VERDICT: AGREE`.
- **`scripts/verify-docs.mjs`**: Kiểm tra 0 broken Markdown links, active legacy grep, shorthand `.agents/` prefix, giới hạn ký tự/UTF-8 bytes (`always_on <= 6,000`, `@reviewer <= 3,800`, `AGENTS.md <= 24,000` bytes), và `docs/CHANGELOG.md < 35,000` bytes.

### Subagent Nghiệm Thu Độc Lập (@qa)

- Hoạt động theo chế độ **ON-DEMAND** (chỉ kích hoạt khi người dùng gõ `@qa`).
- Thực hiện quy trình 7 bước tuần tự:
  1. Đọc plan tạo checklist.
  2. Chạy verification suite (`type-check`, `lint`, `test:run`, `verify-docs.mjs`).
  3. **Verification Gate (fail-fast)**: Dừng ngay và xuất `[QA_FAILED]` nếu verify thất bại, không soi code.
  4. Săn lỗi chuyên sâu (co-located test, song ngữ `.agents/rules/02-bilingual-writing.md`, `toast.error()`, file size caps, SSE stream abort listener, AF-01..AF-07).
  5. Quét lỗ hổng online (`search_web` CVEs).
  6. **Test Integrity Audit**: Chạy `git diff --stat` và `git diff -- <exact-repo-relative-test-path>` (tương thích `command-policy.js`), đếm `expect(` bị giảm, rà matcher nới lỏng, phân loại Loại A/B/C.
  7. Xuất báo cáo chuẩn hóa `[QA_PASSED]` / `[QA_FAILED]`.
