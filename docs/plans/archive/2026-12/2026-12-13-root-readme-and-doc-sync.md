# Implementation Plan: Root README.md & Documentation Synchronization (2026-12-13)

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini-4-argon])
- **Date**: 2026-12-13
- **Revision**: 2
- **Status**: Completed

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục tiêu (Goal)

1. Tạo file `README.md` tại thư mục gốc của repository để cung cấp điểm vào duy nhất cho lập trình viên mới, PM và AI coding agents: tổng quan sản phẩm Vikini (`v2.4.2`), tech stack hiện hành, danh mục tính năng chính, hướng dẫn cài đặt cục bộ (Node.js `24.x`, biến môi trường bắt buộc/tùy chọn), danh sách `npm scripts` cốt lõi, sơ đồ ranh giới kiến trúc, và bảng điều hướng sang `docs/`.
2. Đồng bộ 4 tài liệu tổng quan hiện có trong `docs/` (`docs/overview.md`, `docs/features.md`, `docs/architecture.md`, `docs/README.md`) và bảng chỉ mục `docs/plans/README.md` để khớp 100% với mã nguồn thực tế tính đến `2026-12-13`, loại bỏ các tham chiếu đã bị xóa/lỗi thời và các từ sáo rỗng theo `.agents/rules/06-writing-style.md`.

#### Out of Scope (What We're NOT Doing)

- **Không sửa mã nguồn ứng dụng, test runtime, hay cấu hình build** (`src/**`, `scripts/**`, `package.json`, `next.config.ts`, `eslint.config.mjs`).
- **Không sửa `env.local.example` hoặc bất kỳ file `.env*` nào** để tránh chạm bề mặt nhạy cảm của `code-freeze-guard.js` và giữ phạm vi thuần tài liệu.
- **Không chỉnh sửa hay nén/archive `docs/CHANGELOG.md`**: theo `docs/CHANGELOG.md:3`, `CHANGELOG.md` chỉ yêu cầu cập nhật cho task có thay đổi code; đồng thời `docs/CHANGELOG.md` hiện vượt ngưỡng `35,000` bytes ở bước `[5/5]` của `scripts/verify-docs.mjs:391-393` — đây là vấn đề có sẵn (pre-existing) cần một task archive riêng, không gộp vào plan này.
- **Không viết lại các tài liệu chuyên sâu đã đồng bộ gần đây** (`docs/models.md`, `docs/database-schema.md`, `docs/contracts.md`, `docs/security.md`, `docs/lessons-learned.md`) trừ khi phát hiện broken link (không có trong lần khảo sát này).
- **Không đụng `.agents/**`hay các file lưu trữ lịch sử** trong`docs/archive/`.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Tài liệu / Rule / Skill đã đọc bằng `read_file`                                                                                  | Trạng thái | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                        |
| :------------------------------------------------------------------------------------------------------------------------------- | :--------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.agents/rules/02-quality.md`                                                                                                    |   Loaded   | Xác định Pre-Work Protocol, Tier 2 verification và giới hạn không hạ chuẩn kiểm thử.                                                                                                                                      |
| `.agents/rules/05-plan-review.md`                                                                                                |   Loaded   | Tuân thủ định dạng 2 phần `## Technical Plan` / `## Audit History`, khai báo rõ danh sách file tạo mới/chỉnh sửa tại §5 cho `Plan Scope Guard`, không gắn sẵn `Status: Approved`.                                         |
| `.agents/rules/06-writing-style.md`                                                                                              |   Loaded   | Áp dụng chuẩn viết STE-lite (VI & EN): câu chủ động, một ý/câu, bước thủ tục bắt đầu bằng động từ mệnh lệnh, loại bỏ từ cấm (`mượt mà`, `mạnh mẽ`, `toàn diện`, `tối ưu hóa tối đa`) trên các đoạn tạo mới và chỉnh sửa.  |
| `.agents/rules/04-bilingual.md`                                                                                                  |   Loaded   | Thống nhất thuật ngữ cố định VI–EN (`Model`, `Cuộc trò chuyện`, `Kho kiến thức`, `Hồ sơ Truyện`, `Image Studio`, `Thư viện`, `Suy luận`, `Ngữ cảnh`, `Tệp đính kèm`).                                                     |
| `.agents/rules/03-ui.md`                                                                                                         |   Loaded   | Xác minh chuẩn Vikini 3.0 Design System: 5 họ theme × 2 chế độ Dark/Light = 10 themes, token `--bg`/`--surface`/`--raised`/`--line`/`--text`/`--accent`, bỏ hoàn toàn khái niệm Vikini 2.x Glassmorphism / `> 15` themes. |
| `.agents/agents/reviewer/evidence-bar.md`                                                                                        |   Loaded   | Chuẩn hóa bằng chứng `[SRC]`/`[URL]`/`[CMD]`, Wiring Probes, Negative Probes và bảng ánh xạ rủi ro sang chốt chặn kỹ thuật.                                                                                               |
| `scripts/verify-docs.mjs` & `scripts/verify-plan.mjs`                                                                            |   Loaded   | Xác minh 5 cổng kiểm tra tự động của `verify-docs.mjs` (đường dẫn tương đối, cấm legacy paths, cấm shorthand prefixes, giới hạn governance, ngưỡng `CHANGELOG.md`) và bộ kiểm chứng plan.                                 |
| Domain coding skills (`api-patterns`, `database-migration`, `add-model`, `add-translation`, `streaming-patterns`, `add-feature`) |   `N/A`    | Plan chỉ tạo/đồng bộ tài liệu Markdown, không chỉnh sửa `src/` hay SQL migration.                                                                                                                                         |

---

### 3. Assumptions & Cross-Task Dependencies

#### Assumptions (kèm bằng chứng `[SRC]`)

1. **Chưa tồn tại `README.md` ở root**: đọc trực tiếp `README.md` trả lỗi file không tồn tại, nên `README.md` cần được tạo mới.
2. **Thông số Stack & Runtime hiện hành (`[SRC]`)**:
   - `package.json:2-3`: `vikini@2.4.2`; `package.json:119-121` & `.nvmrc:1`: Node.js `24.x`.
   - `package.json:5-30`: các scripts cốt lõi (`dev`, `build`, `start`, `verify`, `type-check`, `lint`, `format:check`, `test:run`, `test:e2e`, `db:types`, `check-tables`, `check-indexes`).
   - `package.json:38-80,86,115,117`: Next.js `^16.4.0`, React `^19.2.3`, TypeScript `^5.9.3`, Tailwind CSS `^4.1.18`, Framer Motion `^12.23.26`, `@supabase/supabase-js ^2.89.0`, `next-auth ^5.0.0-beta.32`, `@upstash/redis ^1.41.1`, `@google/genai ^3.8.0`, `@anthropic-ai/sdk ^0.71.2`, `openai ^6.15.0`, `zustand ^5.0.9`, `swr ^2.3.8`, `zod ^4.2.1`, Vitest `^4.1.12`, Playwright `^1.62.1`.
3. **Catalog 13 Chat Models & Default Model (`[SRC]`)**:
   - `src/lib/core/modelRegistry.ts:6-7`: `DEFAULT_MODEL = MODEL_IDS.GROQ_GPT_OSS_120B` (`openai/gpt-oss-120b`), `DEFAULT_GEMINI_UTILITY_MODEL = "gemini-3.5-flash-lite"`.
   - `src/lib/core/modelRegistry.ts:53-247`: chính xác **13** model trong `SELECTABLE_MODELS` gồm Gemini (3: `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`), Claude 5.5 (2: `claude-haiku-5-5`, `claude-sonnet-5-5`), OpenUncensored (4: `deepseek-v4.1-flash-1017-uncensored-thinking`, `kimi-k3.1-pro-uncensored`, `qwen4-35b-a3b-uncensored`, `glm-5.3-uncensored`), Grok (1: `x-ai/grok-4.7`), GLM OpenRouter (1: `z-ai/glm-5.2`), Groq Free Tier (1: `openai/gpt-oss-120b`), Local LLM (1: `strata-local`).
   - `src/lib/core/defaultModel.ts:24-40` & `src/lib/core/modelPricing.ts:22-50`: hỗ trợ ghim `profiles.default_model` theo từng user và bảng so sánh giá 13 model (`PRICING_LAST_UPDATED = "2026-12-09"`).
4. **Gemini SDK, Decisions API & Image Studio (`[SRC]`)**:
   - `src/lib/core/genaiClient.ts:16,32-44,50-63`: toàn bộ client dùng `@google/genai` khóa `GEMINI_API_VERSION = "v1beta"` và `DEFAULT_INTERACTIONS_TIMEOUT_MS = 300_000`.
   - `src/lib/core/decisionsClient.ts:1-2,71-80`: Decisions API (`gemini-decision-1`, `DECISIONS_API_ENABLED`, `DECISIONS_TIMEOUT_MS`) phục vụ Chat Auto Router/Smart Web Search, Projects RAG Reranker và Novelcrafter Quick Check.
   - `src/lib/features/image-gen/modelCapabilities.ts:6-26`, `src/lib/utils/constants.ts:65-75` & `src/app/features/image-gen/components/ImageGenStudio.tsx:26-28`: Image Studio chạy trên Nano Banana 3 (`gemini-nano-banana-3`, Interactions API `v1beta`) + backups `gemini-nano-banana-2.1`, `gemini-3.1-flash-image` (`ACTIVE_IMAGE_MODEL_IDS`, `ALLOWED_GENERATE_IMAGE_MODELS`, `ALLOWED_EDIT_IMAGE_MODELS`), 6 chế độ (`create`, `edit_mask`, `upscale` tới 8K, `svg_layering`, `layers`, `perception` tại `STUDIO_MODES`); UI dùng `StudioStage`, `StudioComposer`, `StudioInspector` (`ControlPanel.tsx` đã bị xóa).
5. **Streaming, Timeouts & Provider Clients (`[SRC]`)**:
   - `src/lib/core/redis.server.ts:1-22`: file thực tế là `redis.server.ts` (không phải `redis.ts`).
   - `src/lib/core/openUncensoredClient.ts:3-12` & `src/app/api/chat-stream/streaming/openuncensored-stream.ts:1-14`: thay thế hoàn toàn `deepseekClient.ts` và `deepseek-stream.ts` (hai file cũ không còn tồn tại).
   - `src/app/api/chat-stream/streaming/types.ts:96-108` & `src/app/api/chat-stream/streaming/utils.ts:36-57`: `TIMEOUT_CONFIG` áp dụng `ARGON` (`15 min`) cho mọi `gemini-4*`, `CLAUDE` (`5 min` / `10 min`), `OPENUNCENSORED` (`5 min` / `8 min`), `PRO` (`5 min` / `10 min`), `FLASH` (`4 min` / `8 min`), `STRATA_LOCAL` (`5 min`), `DEFAULT` (`3 min`).
6. **Env Vars & Design System & Novelcrafter (`[SRC]`)**:
   - `src/lib/utils/envValidation.ts:18-35,118-149`: 7 biến bắt buộc (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY`, `DATA_ENCRYPTION_KEY` 64 ký tự hex / 32 bytes).
   - `src/lib/core/claudeClient.ts:20`, `src/lib/core/openRouterClient.ts:7`, `src/lib/core/openUncensoredClient.ts:9`, `src/lib/core/groqClient.ts:8`, `src/lib/core/strataConfig.ts:4-20,60-63`: các biến provider tùy chọn gồm `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `OPENUNCENSORED_API_KEY`, `GROQ_API_KEY` (alias `LLAMA3_API_KEY`), `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`, `WHITELIST_EMAILS`, `DECISIONS_API_ENABLED`/`DECISIONS_TIMEOUT_MS`, `STRATA_ENABLED`/`STRATA_BASE_URL` (loopback-guarded).
   - `src/lib/config/theme-config.ts:14-28` & `scripts/vikini-design-lint.mjs:1-10`: 5 họ theme (`hoanghon` mặc định, `muc`, `reu`, `sen`, `than`) × Dark/Light = 10 themes, bảo vệ bằng `vikini-design-lint.mjs`.
   - `src/lib/features/novelcrafter/contextNodes.ts:4-16` & `src/lib/features/novelcrafter/types.ts:33-118`: chính xác **11** nút ngữ cảnh và **37** hành động AI (`7 + 5 + 7 + 6 + 2 + 10`).
7. **Pre-existing behavior của `scripts/verify-docs.mjs`**: bước `[1/5]`–`[4/5]` phải PASS 100% (0 broken links, 0 legacy refs, 0 shorthand refs, governance limits pass); bước `[5/5]` (`scripts/verify-docs.mjs:391-393`) hiện thất bại do `docs/CHANGELOG.md` vượt `35,000` bytes sẵn từ trước.

#### Cross-Task Dependencies

- Không phụ thuộc task khác đang mở; không tạo migration DB hay thay đổi API contract.
- `docs/plans/README.md` cần trỏ đúng đường dẫn tương đối `./2026-12-13-root-readme-and-doc-sync.md` (tồn tại ngay khi plan này được tạo).

---

### 4. Bảng Verified Versions

| Package / Runtime             | Phiên bản trong Vikini (`[SRC]`)                              | Xác minh trực tuyến 2026 (`[URL]`)                                                                                                    | Ghi chú tương thích                                                        |
| :---------------------------- | :------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------- |
| Node.js                       | `24.x` (`package.json:120`, `.nvmrc:1`)                       | [Node.js](https://nodejs.org/) (`@google/genai` yêu cầu Node >= 22)                                                                   | LTS runtime cho Next.js 16 & SDK                                           |
| `next`                        | `^16.4.0` (`package.json:64`)                                 | [Next.js 16 App Router Docs](https://nextjs.org/docs/app)                                                                             | Turbopack default, `proxy.ts`, async request APIs                          |
| `react` / `react-dom`         | `^19.2.3` (`package.json:69-70`)                              | [React](https://react.dev/)                                                                                                           | Đồng bộ với Next.js 16                                                     |
| `typescript`                  | `^5.9.3` (`package.json:115`)                                 | [TypeScript](https://www.typescriptlang.org/)                                                                                         | Strict mode, cấm `any`                                                     |
| `tailwindcss`                 | `^4.1.18` (`package.json:113`, `package.json:53`)             | [Tailwind CSS v4](https://tailwindcss.com/)                                                                                           | Không có `@config`; dùng `bg-(--token)`                                    |
| `@google/genai`               | `^3.8.0` (`package.json:40`)                                  | [`@google/genai` on npm](https://www.npmjs.com/package/@google/genai) / [googleapis/js-genai](https://github.com/googleapis/js-genai) | Hỗ trợ `ai.interactions.create` + `ai.models`, khóa `apiVersion: "v1beta"` |
| `@anthropic-ai/sdk`           | `^0.71.2` (`package.json:39`)                                 | [Anthropic Docs](https://docs.anthropic.com/)                                                                                         | Claude 5.5 Direct → OpenRouter fallback                                    |
| `@supabase/supabase-js`       | `^2.89.0` (`package.json:52`)                                 | [Supabase Docs](https://supabase.com/docs)                                                                                            | PostgreSQL + `pgvector` + Storage                                          |
| `next-auth`                   | `^5.0.0-beta.32` (`package.json:65`)                          | [Auth.js v5](https://authjs.dev/)                                                                                                     | Google OAuth                                                               |
| `@upstash/redis`              | `^1.41.1` (`package.json:54`)                                 | [Upstash Redis](https://upstash.com/)                                                                                                 | Rate limit & cache (đã vá CVE 11/2026)                                     |
| `vitest` / `@playwright/test` | `^4.1.12` / `^1.62.1` (`package.json:117`, `package.json:86`) | [Vitest](https://vitest.dev/) / [Playwright](https://playwright.dev/)                                                                 | Unit co-located + E2E / Visual QA                                          |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

- [NEW] `README.md` — Tạo tài liệu tổng quan gốc cho Vikini (giới thiệu ngắn gọn, tech stack thực tế, tính năng cốt lõi, hướng dẫn cài đặt & chạy cục bộ, bảng biến môi trường, scripts chính, ranh giới kiến trúc, và bản đồ điều hướng sang `docs/`).
- [MODIFY] `docs/overview.md` — Đồng bộ danh sách 13 chat models, Gemini Decisions API, Model Pricing & Comparison Modal, per-user Default Model, Google Workspace Public Link Auto-Resolution, Image Studio Nano Banana 3 (6 chế độ, bỏ DALL-E 3 / Flux Pro / Replicate / OpenAI), Vikini 3.0 Design System (5 họ theme × Dark/Light = 10 themes, bỏ `Glassmorphism` tại dòng 48 & 58, `Starry Sky` và `hơn 15 theme`), và loại bỏ từ sáo rỗng cấm (`mượt mà` tại dòng 11 & 59, `toàn diện` tại dòng 18) theo `.agents/rules/06-writing-style.md`.
- [MODIFY] `docs/features.md` — Cập nhật ngày `2026-12-13`; đồng bộ bảng §1 (thêm OpenUncensored Kimi/Qwen, Auto Router, Model Comparison; sửa dòng Image Studio bỏ DALL-E/Flux); cập nhật §2.1 từ `12 models` lên `13 models` và thay tham chiếu file đã xóa `deepseek-stream.ts`/`deepseekClient.ts` bằng `openuncensored-stream.ts`/`openUncensoredClient.ts`; cập nhật §2.4 bảng API Keys (thay `DeepSeek` bằng `OpenUncensored`); cập nhật §2.8–§2.9 danh sách model suy luận (Gemini 3.5/4 Hydrogen & Neon, Claude 5.5, OpenUncensored, GLM 5.2, Strata Local), bổ sung hàng `Claude 5.5` và `OpenUncensored` vào bảng `TIMEOUT_CONFIG` khớp `src/app/api/chat-stream/streaming/types.ts:96-108`; cập nhật §2.10 phiên bản `@google/genai ^3.8.0` thay cho `2.10.0`; thay từ cấm `mượt mà` (`docs/features.md:268`) và `toàn diện` (`docs/features.md:390`); cập nhật §3 Roadmap.
- [MODIFY] `docs/architecture.md` — Sửa `redis.ts` thành `redis.server.ts` tại `docs/architecture.md:55`; đồng bộ mục `Image Generation (Image Studio)` (`docs/architecture.md:179-187`) sang Nano Banana 3 (`gemini-nano-banana-3`, Gemini Interactions API `v1beta`, 6 chế độ, Gemini BYOK) và các component thực tế (`StudioStage`, `StudioComposer`, `StudioInspector` thay cho `ControlPanel.tsx` đã xóa); cập nhật bảng biến môi trường (`docs/architecture.md:224-242`) ghi rõ `GROQ_API_KEY` (alias `LLAMA3_API_KEY`) và bỏ dòng `DEEPSEEK_API_KEY` đã ngừng sử dụng; thay từ cấm `toàn diện` tại mục `@qa` (`docs/architecture.md:340`).
- [MODIFY] `docs/README.md` — Bổ sung liên kết điều hướng về `[README gốc](../README.md)` ở đầu tài liệu để liên kết hai chiều giữa root và Documentation Hub.
- [MODIFY] `docs/plans/README.md` — Thêm hàng kế hoạch `2026-12-13` vào đầu bảng `Ma Trận Kế Hoạch Triển Khai` trỏ tới `./2026-12-13-root-readme-and-doc-sync.md`.

---

### 6. Caller-First Design Sketch

Vì đây là tác vụ tài liệu, "caller" là 3 nhóm người đọc (Dev mới, PM, AI Coding Agent) và 2 bộ kiểm chứng tự động (`scripts/verify-docs.mjs`, `prettier --check`).

#### 6.1 Navigation & Information Contract (`README.md` ↔ `docs/`)

```text
README.md (Root — Quick Onboarding, <= 220 lines)
  ├── 1. Tổng quan & Phạm vi (Private AI Workspace, 5–10 power users, Monolith)
  ├── 2. Tính năng cốt lõi (Chat 13 models + Decisions API, Novelcrafter + Prompt Studio,
  │      Projects RAG 3072d, Image Studio Nano Banana 3 + Gallery, GEMs/Personas, Admin, Voice)
  ├── 3. Tech Stack & Design System (Vikini 3.0 — 5 họ theme × Dark/Light = 10 themes)
  ├── 4. Cài đặt & Chạy cục bộ (Node 24.x, npm ci, .env.local, npm run dev)
  ├── 5. Biến môi trường (7 bắt buộc + bảng tùy chọn theo nhóm)
  ├── 6. Scripts chính (dev, build, verify, type-check, lint, test:run, test:e2e, format:check)
  ├── 7. Ranh giới kiến trúc (src/app, src/lib/core, src/lib/features, src/components/ui)
  └── 8. Tài liệu chi tiết ──► docs/README.md
                                  ├── docs/overview.md
                                  ├── docs/features.md
                                  ├── docs/models.md
                                  ├── docs/architecture.md
                                  ├── docs/database-schema.md
                                  ├── docs/contracts.md
                                  ├── docs/security.md
                                  ├── docs/plans/README.md
                                  └── .agents/README.md
```

#### 6.2 Doc-Sync Delta Matrix (Bằng chứng sai lệch ➔ Trạng thái đích)

| File & Vị trí `[SRC]`                              | Sai lệch hiện tại                                                                                                                                                    | Trạng thái sau đồng bộ                                                                                                                                                                                                                                                                                                                  |
| :------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/overview.md:11`                              | `Gemini 4 Argon, Gemini 3 / 3.1, Claude 4.5, DeepSeek V4 / V4.1, GLM 5.2` + từ cấm `mượt mà`                                                                         | 13 chat models (Gemini 3.5 Flash-Lite, 4 Hydrogen/Neon; Claude 5.5; OpenUncensored 4 models; Grok 4.7; GLM 5.2; GPT-OSS 120B mặc định; Strata Local) + Decisions API Auto Router + Model Pricing Modal + per-user Default Model + Google Workspace Public Link Auto-Resolution.                                                         |
| `docs/overview.md:27,52`                           | `Gemini Image Flash, Gemini 3 Pro Image, DALL-E 3, Flux Pro` và `Replicate, OpenAI`                                                                                  | Nano Banana 3 (`gemini-nano-banana-3`, Gemini Interactions API `v1beta`) + backups `gemini-nano-banana-2.1`, `gemini-3.1-flash-image` với 6 chế độ (`create`, `edit_mask`, `upscale` tới 8K, `svg_layering`, `layers`, `perception`).                                                                                                   |
| `docs/overview.md:18,48,58-59`                     | Từ cấm `toàn diện` (dòng 18); Vikini 2.x `Glassmorphism` (dòng 48 & 58), _Starry Sky_, `hơn 15 theme` (dòng 58); từ cấm `mượt mà` (dòng 59)                          | Thay `toàn diện` bằng diễn đạt cụ thể (dòng 18); mô tả Vikini 3.0 Design System (5 họ theme `hoanghon` mặc định, `muc`, `reu`, `sen`, `than` × Dark/Light = 10 themes, semantic tokens `--bg`/`--surface`/`--raised`/`--line`/`--text`/`--accent`, bảo vệ bởi `scripts/vikini-design-lint.mjs`) và loại bỏ `Glassmorphism` / `mượt mà`. |
| `docs/features.md:3,11,18,56`                      | `Updated: 2026-11-02`; thiếu OpenUncensored/Auto Router/Model Comparison; Image Studio ghi `DALL-E, Flux`; ghi `12 models`                                           | `Updated: 2026-12-13`; đầy đủ provider/tính năng; Image Studio ghi Nano Banana 3 (6 chế độ); sửa `13 models`.                                                                                                                                                                                                                           |
| `docs/features.md:63,69,136`                       | Tham chiếu file đã xóa `deepseek-stream.ts`, `deepseekClient.ts`; bảng Admin ghi `DeepSeek`                                                                          | Thay bằng `openuncensored-stream.ts`, `openUncensoredClient.ts`, `OpenUncensored`.                                                                                                                                                                                                                                                      |
| `docs/features.md:251,268,285,306-312,332,390,412` | `Gemini 4 Argon`, `Claude 4.5`, `@google/genai 2.10.0`, bảng `TIMEOUT_CONFIG` thiếu `CLAUDE`/`OPENUNCENSORED`, từ cấm `mượt mà` (dòng 268) và `toàn diện` (dòng 390) | Khớp `src/app/api/chat-stream/streaming/types.ts:96-108`, `src/lib/core/modelRegistry.ts:53-247`, `package.json:40` (`@google/genai ^3.8.0`); thay `mượt mà` (dòng 268) và `toàn diện` (dòng 390) bằng diễn đạt trung lập theo STE-lite.                                                                                                |
| `docs/architecture.md:55`                          | `redis.ts`                                                                                                                                                           | `redis.server.ts` (`src/lib/core/redis.server.ts:1`).                                                                                                                                                                                                                                                                                   |
| `docs/architecture.md:181-186`                     | `DALL-E 3, Flux Pro` và `ControlPanel.tsx` đã xóa                                                                                                                    | Nano Banana 3 Interactions API (`v1beta`), Gemini BYOK, `StudioStage`/`StudioComposer`/`StudioInspector` (`src/app/features/image-gen/components/ImageGenStudio.tsx:26-28`).                                                                                                                                                            |
| `docs/architecture.md:230-231`                     | `DEEPSEEK_API_KEY` (legacy) và chỉ ghi `LLAMA3_API_KEY`                                                                                                              | Gỡ `DEEPSEEK_API_KEY`, ghi `GROQ_API_KEY` (alias `LLAMA3_API_KEY`) khớp `src/lib/core/groqClient.ts:8`.                                                                                                                                                                                                                                 |
| `docs/architecture.md:340`                         | Từ cấm `toàn diện` (`bảo tồn toàn diện tiêu chuẩn Vikini`)                                                                                                           | Thay bằng diễn đạt cụ thể (`kiểm tra đầy đủ tiêu chuẩn Vikini`).                                                                                                                                                                                                                                                                        |
| `docs/README.md:1-17`                              | Thiếu liên kết quay về root `README.md`                                                                                                                              | Thêm liên kết `[README gốc](../README.md)` ở phần mở đầu.                                                                                                                                                                                                                                                                               |
| `docs/plans/README.md` (bảng Ma Trận Kế Hoạch)     | Chưa có dòng kế hoạch `2026-12-13`                                                                                                                                   | Thêm dòng `2026-12-13` ở đầu bảng trỏ tới `./2026-12-13-root-readme-and-doc-sync.md`.                                                                                                                                                                                                                                                   |

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [ ] 1. Tạo `README.md` ở thư mục gốc (tiếng Việt chủ đạo kèm thuật ngữ kỹ thuật chuẩn theo `.agents/rules/04-bilingual.md` và `.agents/rules/06-writing-style.md`), gồm đúng 8 mục theo Design Sketch §6.1, dẫn link tương đối hợp lệ tới `docs/README.md` và các tài liệu cốt lõi trong `docs/`, sử dụng số liệu khớp `package.json`, `.nvmrc`, `src/lib/core/modelRegistry.ts`, và `src/lib/utils/envValidation.ts`.
- [ ] 2. Cập nhật `docs/overview.md`: đồng bộ §2 (Chat 13 models, Decisions API, Model Pricing Modal, per-user Default Model, Google Workspace Public Link Auto-Resolution; thay `toàn diện` tại `docs/overview.md:18`; Image Studio Nano Banana 3 6 chế độ), §3 (Tech Stack, bỏ `phong cách Glassmorphism` tại `docs/overview.md:48`, bỏ Replicate/OpenAI image và DeepSeek Direct, thêm OpenUncensored & Decisions API), §4 (Vikini 3.0 Design System 5 họ theme × 2 chế độ = 10 themes + `vikini-design-lint.mjs`, bỏ `Glassmorphism`/`Starry Sky`/`hơn 15 theme` tại `docs/overview.md:58`), và xóa từ cấm `mượt mà` (`docs/overview.md:11,59`).
- [ ] 3. Cập nhật `docs/features.md`: đổi `Updated: 2026-12-13`; đồng bộ bảng §1 (Chat Streaming, Auto Router, Model Comparison, Image Studio Nano Banana 3); cập nhật §2.1 (`13 models`, `openuncensored-stream.ts`, `openUncensoredClient.ts`, thêm mục Model Pricing & Default Model); cập nhật §2.4 bảng API Keys (`OpenUncensored`); cập nhật §2.8–§2.9 (danh sách model reasoning mới, bảng `TIMEOUT_CONFIG` đủ 7 tier khớp `src/app/api/chat-stream/streaming/types.ts:96-108`, bỏ từ cấm `mượt mà` tại `docs/features.md:268`); cập nhật §2.10 (`@google/genai ^3.8.0`), thay từ cấm `toàn diện` tại §2.12 (`docs/features.md:390`), và cập nhật §3 Roadmap.
- [ ] 4. Cập nhật `docs/architecture.md`: sửa `redis.ts` thành `redis.server.ts` tại mục `src/lib/core/` (`docs/architecture.md:55`); viết lại mục `Image Generation (Image Studio)` (`docs/architecture.md:179-187`) theo Nano Banana 3 Interactions API (`v1beta`) và 3 component `StudioStage`/`StudioComposer`/`StudioInspector`; cập nhật bảng Environment Variables (`docs/architecture.md:224-242`, bỏ `DEEPSEEK_API_KEY`, ghi `GROQ_API_KEY` / alias `LLAMA3_API_KEY`); thay từ cấm `toàn diện` tại mục `@qa` (`docs/architecture.md:340`).
- [ ] 5. Cập nhật `docs/README.md`: thêm liên kết tương đối `[README gốc](../README.md)` ở phần mở đầu, giữ nguyên toàn bộ tiền tố `.agents/` đầy đủ để không vi phạm kiểm tra shorthand.
- [ ] 6. Cập nhật `docs/plans/README.md`: thêm dòng kế hoạch `2026-12-13` tại đầu bảng trạng thái (`Ready for Review` -> `Completed` khi hoàn tất triển khai).
- [ ] 7. Chạy `npx prettier --write README.md docs/overview.md docs/features.md docs/architecture.md docs/README.md docs/plans/README.md` để đảm bảo định dạng Markdown khớp quy tắc Prettier của repo.
- [ ] 8. Chạy bộ kiểm chứng tài liệu và chất lượng theo mục §9 (gồm `node scripts/verify-docs.mjs --strict-shorthand`, Negative Probes, `npm run format:check`, và `npm run verify`).

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| ID        | Kiểm chứng (Behavior / Invariant)          | Input / Phạm vi                                                                                              | Output / Tiêu chí PASS bắt buộc                                                                                                                                                                                                                                                                                                                                                                   | Tiêu chí FAIL                                                                         |
| :-------- | :----------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------ |
| **TC-01** | **Root README Completeness**               | `README.md`                                                                                                  | Tồn tại ở root; chứa đủ 8 mục (Tổng quan, Tính năng, Tech Stack & Vikini 3.0, Cài đặt Node 24.x, 7 biến môi trường bắt buộc + nhóm tùy chọn, Scripts chính, Ranh giới kiến trúc, Link sang `docs/`); độ dài gọn `<= 250` dòng.                                                                                                                                                                    | Thiếu bất kỳ mục bắt buộc nào, sai tên biến môi trường, hoặc ghi sai phiên bản stack. |
| **TC-02** | **Markdown Link Integrity**                | Toàn bộ file active do `scripts/verify-docs.mjs` quét (gồm `README.md`, `docs/*.md`, `docs/plans/README.md`) | Bước `[1/5]` in `PASS: Scanned <N> files. Zero broken links found.` (0 broken links).                                                                                                                                                                                                                                                                                                             | Xuất hiện bất kỳ broken link nào.                                                     |
| **TC-03** | **Legacy & Shorthand Zero-Tolerance**      | Toàn bộ active `.md` & `shorthandScope` (`docs/architecture.md`, `docs/README.md`, ...)                      | Bước `[2/5]` in `PASS: Zero legacy references found in active files.` và bước `[3/5]` với `--strict-shorthand` in `PASS: All active governance files use full .agents/ prefixes.` và bước `[4/5]` `PASS`.                                                                                                                                                                                         | Xuất hiện bất kỳ legacy path hoặc shorthand prefix nào.                               |
| **TC-04** | **Stale Fact Elimination (Negative Grep)** | `README.md`, `docs/overview.md`, `docs/features.md`, `docs/architecture.md`                                  | 0 lần xuất hiện: `DALL-E`, `Flux Pro`, `Replicate`, `Claude 4.5`, `deepseekClient`, `deepseek-stream`, `redis.ts`, `ControlPanel.tsx`, `12 models`, `2.10.0`, `Glassmorphism`, `Starry Sky`, `hơn 15 theme`, `DEEPSEEK_API_KEY`.                                                                                                                                                                  | Còn sót >= 1 chuỗi lỗi thời trong 4 file trên.                                        |
| **TC-05** | **STE-Lite Banned Fluff Check**            | `README.md`, `docs/overview.md`, `docs/features.md`, `docs/architecture.md`                                  | 0 lần xuất hiện các từ cấm: `mượt mà`, `mạnh mẽ`, `toàn diện`, `tối ưu hóa tối đa`, `đột phá`, `seamlessly`, `robust`, `comprehensive`, `crucial`.                                                                                                                                                                                                                                                | Còn sót >= 1 từ cấm trong 4 file trên.                                                |
| **TC-06** | **Fact-to-Code Parity**                    | `README.md`, `docs/overview.md`, `docs/features.md`, `docs/architecture.md`                                  | Ghi chính xác: `13` chat models, `openai/gpt-oss-120b` là `DEFAULT_MODEL`, `gemini-3.5-flash-lite` là `DEFAULT_GEMINI_UTILITY_MODEL`, `@google/genai ^3.8.0` (`v1beta`), `gemini-decision-1`, Nano Banana 3 (`gemini-nano-banana-3`, 6 chế độ), `5` họ theme × Dark/Light (`10` themes), `37` hành động AI / `11` nút ngữ cảnh Novelcrafter, `DATA_ENCRYPTION_KEY` (`64` ký tự hex / `32` bytes). | Sai bất kỳ hằng số/tên model/số đếm nào so với mã nguồn `[SRC]`.                      |
| **TC-07** | **Formatting & Regression Suite**          | Toàn repo                                                                                                    | `npx prettier --check README.md docs/overview.md docs/features.md docs/architecture.md docs/README.md docs/plans/README.md` exit `0`; `npm run verify` exit `0`.                                                                                                                                                                                                                                  | Lỗi Prettier hoặc regression trên type-check / lint / unit tests.                     |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Co-Located Unit Tests

- Plan không thêm hay sửa logic trong `src/lib/core/`, `src/lib/features/`, hoặc `.agents/scripts/`, nên không cần tạo mới file `*.test.ts`.
- Bộ test co-located sẵn có `scripts/verify-docs.test.ts` (đọc tại `scripts/verify-docs.test.ts:1-50`) tiếp tục bảo vệ các hàm kiểm tra tài liệu trong `scripts/verify-docs.mjs`.

#### Wiring Probes & Verification Commands (Windows PowerShell 5.1 — dùng `;`, cấm `&&`)

1. **Chạy kiểm chứng tài liệu & link integrity (Wiring Probe #1)**:

   ```powershell
   node scripts/verify-docs.mjs --strict-shorthand
   ```

   - **Kỳ vọng**: Bước `[1/5]` PASS (0 broken links — đã quét cả `README.md` mới), `[2/5]` PASS (0 legacy paths), `[3/5]` PASS (0 shorthand prefixes), `[4/5]` PASS (governance limits). Lưu ý bước `[5/5]` sẽ báo FAIL pre-existing trên `docs/CHANGELOG.md` (> 35,000 bytes, ngoài phạm vi plan).

2. **Chạy kiểm tra Negative Grep các thông tin lỗi thời và từ cấm (TC-04 & TC-05)**:

   ```powershell
   Select-String -Path README.md, docs/overview.md, docs/features.md, docs/architecture.md -Pattern "DALL-E|Flux Pro|Replicate|Claude 4\.5|deepseekClient|deepseek-stream|redis\.ts|ControlPanel\.tsx|12 models|2\.10\.0|Glassmorphism|Starry Sky|hơn 15 theme|DEEPSEEK_API_KEY|mượt mà|mạnh mẽ|toàn diện|tối ưu hóa tối đa|đột phá|seamlessly|robust|comprehensive|crucial"
   ```

   - **Kỳ vọng**: Kết quả rỗng (0 matches).

3. **Negative Probe cho chốt chặn kiểm tra tài liệu (chứng minh `verify-docs.mjs` thực sự bắt lỗi link hỏng / legacy path / governance limit theo `evidence-bar.md` §4.5.3)**:

   ```powershell
   npx vitest run scripts/verify-docs.test.ts --reporter=dot; node -e "import('node:fs').then(fs=>import('node:os').then(os=>import('node:path').then(p=>import('node:child_process').then(cp=>{const s=p.resolve('scripts/verify-docs.mjs');const d=fs.mkdtempSync(p.join(os.tmpdir(),'vd-neg-'));try{fs.writeFileSync(p.join(d,'README.md'),'[broken](./does-not-exist.md)\n');const r=cp.spawnSync(process.execPath,[s],{cwd:d,encoding:'utf8'});console.log('NEG_EXIT='+r.status);if(r.status!==1||!r.stderr.includes('broken'))process.exit(1);}finally{fs.rmSync(d,{recursive:true,force:true});}}))))"
   ```

   - **Kỳ vọng**: `scripts/verify-docs.test.ts` pass và probe cô lập trong `os.tmpdir()` (không chạm file repo, luôn dọn thư mục tạm trong `finally`) ghi nhận `NEG_EXIT=1` kèm phát hiện `broken` link (chứng minh link checker không fail-open).

4. **Chạy Prettier Check & Full Verification Suite (TC-07)**:

   ```powershell
   npx prettier --check README.md docs/overview.md docs/features.md docs/architecture.md docs/README.md docs/plans/README.md; npm run type-check; npm run lint; npm run test:run
   ```

   - **Kỳ vọng**: Tất cả exit `0`.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro                                                                                                                                        |   Mức độ   | Technical Control đã xác minh (`[SRC]` / Probe)                                                                                                                                                                                                                                                                                                                              |
| :-------------------------------------------------------------------------------------------------------------------------------------------- | :--------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Broken relative links** giữa `README.md` (`docs/...`) và `docs/README.md` (`../README.md`) hoặc `docs/plans/README.md` (`./2026-12-13-...`) | Trung bình | `scripts/verify-docs.mjs:165-244` phân giải mọi link tương đối theo thư mục chứa file đích trên toàn bộ file active (gồm cả `README.md` gốc và `docs/plans/README.md`), kết hợp Negative Probe cô lập ở §9 bước 3 chứng minh bắt lỗi link hỏng (`exit 1`).                                                                                                                   |
| **Rò rỉ đường dẫn legacy hoặc shorthand prefix** (`rules/*.md`, `skills/*.md` thiếu `.agents/`) vào `docs/architecture.md` / `docs/README.md` | Trung bình | `scripts/verify-docs.mjs:247-340` với cờ `--strict-shorthand` kiểm tra âm tính tự động toàn bộ `shorthandScope` và active `.md` files (`exit 1` nếu phát hiện vi phạm).                                                                                                                                                                                                      |
| **Lệch thông số giữa tài liệu và mã nguồn** (số lượng model, tên biến môi trường, tên file client, bảng `TIMEOUT_CONFIG`)                     | Trung bình | Đối soát trực tiếp theo 6 file nguồn SSOT (`src/lib/core/modelRegistry.ts:53-247`, `src/lib/utils/envValidation.ts:18-35`, `src/lib/core/redis.server.ts:1`, `src/app/api/chat-stream/streaming/types.ts:96-108`, `src/lib/config/theme-config.ts:14-28`, `src/lib/features/novelcrafter/types.ts:33-118`) kết hợp Negative Grep ở §9 bước 2 (TC-04) và bảng đối soát TC-06. |
| **Vi phạm giới hạn file nhạy cảm hoặc ghi ngoài phạm vi kế hoạch** (ví dụ vô tình đụng `env.local.example` hoặc `docs/CHANGELOG.md`)          | Trung bình | `Plan Scope Guard` tại `.agents/scripts/plan-scope.js:85-159` chỉ mở khóa đúng 6 file đã khai báo tại §5; mọi file ngoài danh sách hoặc khớp `.env*` bị `code-freeze-guard.js` khóa (`ask`).                                                                                                                                                                                 |
| **Lệch định dạng Markdown so với Prettier của repo**                                                                                          |    Thấp    | `package.json:15-16` & `package.json:135-137` áp dụng `prettier --check` cho `*.md`, kiểm chứng bắt buộc ở §9 bước 4 (TC-07).                                                                                                                                                                                                                                                |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Lần thẩm định đầu tiên (Revision 1 — không có lỗi cũ từ vòng trước).
- Output `node scripts/verify-plan.mjs docs/plans/2026-12-13-root-readme-and-doc-sync.md` (exit `0`):
  - `[PASS] SECTIONS 7/7`
  - Tất cả `LINE_REF` trong `## Technical Plan` đều `PASS` (`0 failures, 0 warnings`).
  - `[INFO] CRITIC_REQUIRED no`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                                                                                                                      | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| :-- | :------------- | :------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | DEFECT         | [MAJOR] | `docs/features.md:390`, `docs/architecture.md:340`, `docs/overview.md:18`                                                                                                                        | [SRC]        | Mâu thuẫn giữa phạm vi sửa ở §5/§6.2/§7 và lệnh kiểm chứng bắt buộc §9 Bước 2 (`Select-String` quét `toàn diện` trên toàn bộ 4 file và yêu cầu `0 matches`). Thực tế `docs/features.md:390` (mục `2.12`, không nằm trong §7 bước 3) chứa `"quản lý toàn diện **37 nút/chế độ AI**"`, và `docs/architecture.md:340` (mục `@qa`, không nằm trong §7 bước 4) chứa `"bảo tồn toàn diện tiêu chuẩn Vikini"`. Nếu thực thi đúng §7 bước 3–4, lệnh §9 Bước 2 sẽ thất bại tất định (`>= 2` matches). Đồng thời TC-05 liệt kê thêm 4 từ cấm tiếng Anh (`seamlessly`, `robust`, `comprehensive`, `crucial`) nhưng regex §9 Bước 2 chưa bao gồm 4 từ này. Cần bổ sung `docs/features.md:390`, `docs/architecture.md:340`, `docs/overview.md:18` vào §6.2 & §7 bước 2–4 và đồng bộ regex §9 Bước 2 với TC-05. |
| 2   | DEFECT         | [MINOR] | `docs/overview.md:48`, `docs/overview.md:58-59`                                                                                                                                                  | [SRC]        | Bảng §6.2 bỏ sót `docs/overview.md:48` (vẫn ghi `"phong cách Glassmorphism"` thuộc Vikini 2.x) và ghi sai vị trí từ cấm tại `docs/overview.md:58-59` (dòng 58–59 chỉ có `"mượt mà"` ở dòng 59, còn `"toàn diện"` nằm ở `docs/overview.md:18`, và chuỗi `"tối ưu hóa tối đa"` không tồn tại trong file). Cần cập nhật §6.2 dẫn đúng dòng `18, 48, 58-59` và thêm `Glassmorphism` vào TC-04 / §9 Bước 2 để không sót ở §3 `docs/overview.md`.                                                                                                                                                                                                                                                                                                                                                       |
| 3   | DEFECT         | [MINOR] | `src/lib/features/image-gen/modelCapabilities.ts:6-26`, `src/app/api/generate-image/route.ts:44-50,72-73`                                                                                        | [SRC]        | §3 mục 4 trích `src/app/api/generate-image/route.ts:23,44-50` để chứng minh 3 model Image Studio và 6 chế độ (`create`, `edit_mask`, `upscale`, `svg_layering`, `layers`, `perception`), nhưng `route.ts:44-50` chỉ là `generateOptionsSchema` và `route.ts:72-73` chỉ liệt kê 5 chế độ (không có `edit_mask`). Sự kiện thực tế đúng với codebase, song SSOT chính xác nằm ở `src/lib/features/image-gen/modelCapabilities.ts:6-26` (và `src/lib/utils/constants.ts:65-75`).                                                                                                                                                                                                                                                                                                                      |
| 4   | RISK_DISMISSED | [MINOR] | `scripts/verify-plan.mjs:206-242`, `scripts/verify-docs.mjs:114-135,169-178,391-393`                                                                                                             | [SRC], [CMD] | Đã xác minh `CRITIC_REQUIRED no`: 6 file khai báo trong §5 đều là Markdown ngoài danh sách trigger tại `scripts/verify-plan.mjs:206-232`. Hàm `walk()` tại `scripts/verify-docs.mjs:114-135,169-178` quét từ `repoRoot` nên tự động kiểm tra link của `README.md` sau khi tạo. Baseline `node scripts/verify-docs.mjs --strict-shorthand` xác nhận `[1/5]`–`[4/5]` PASS (`46 files`, 0 broken links, 0 legacy, 0 shorthand, governance limits đạt) và `[5/5]` fail pre-existing do `docs/CHANGELOG.md` hiện dài `157,624` bytes (`>= 35,000`).                                                                                                                                                                                                                                                    |
| 5   | RISK_DISMISSED | [MINOR] | `src/lib/core/modelRegistry.ts:6-7,53-247`, `src/lib/utils/envValidation.ts:18-35,118-149`, `src/app/api/chat-stream/streaming/types.ts:96-108`, `src/lib/features/novelcrafter/types.ts:33-118` | [SRC]        | Đã đối soát mã nguồn thực tế các thông số cốt lõi: chính xác `13` chat models (`DEFAULT_MODEL = "openai/gpt-oss-120b"`, `DEFAULT_GEMINI_UTILITY_MODEL = "gemini-3.5-flash-lite"`, `PRICING_LAST_UPDATED = "2026-12-09"` tại `src/lib/core/modelPricing.ts:22`), `7` biến môi trường bắt buộc + `DATA_ENCRYPTION_KEY` 64 hex, `7` tier trong `TIMEOUT_CONFIG` khớp `src/app/api/chat-stream/streaming/utils.ts:36-57`, `11` nút ngữ cảnh tại `src/lib/features/novelcrafter/contextNodes.ts:4-16` và `37` hành động AI (`7+5+7+6+2+10`). Xác nhận các file cũ (`README.md`, `redis.ts`, `deepseekClient.ts`, `deepseek-stream.ts`, `ControlPanel.tsx`, `ControlPanelPromptSection.tsx`, `ControlPanelReferenceImages.tsx`) không tồn tại trên workspace.                                           |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                          | Kết quả | Bằng chứng   | Chi tiết                                                                                                                                                                                                                                                                  |
| :------------------------------------------- | :-----: | :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Plan Completeness Gate (7/7)**             |  PASS   | [CMD]        | `node scripts/verify-plan.mjs docs/plans/2026-12-13-root-readme-and-doc-sync.md` trả exit `0`, `[PASS] SECTIONS 7/7`, 0 failures, 0 warnings.                                                                                                                             |
| **S1: Cold-start & Build**                   |  PASS   | [CMD], [SRC] | `npm run type-check` exit `0`; `package.json:2-3,5-30,38-121` & `.nvmrc:1` khớp `vikini@2.4.2`, Node `24.x`, không dùng Prisma; `src/lib/utils/envValidation.ts:18-35,118-149` khớp 7 biến bắt buộc.                                                                      |
| **S2: Runner Lifecycle & Teardown**          |  PASS   | [CMD], [SRC] | Task thuần Markdown không mở SSE/AudioContext/DB pool; bộ test `scripts/verify-docs.test.ts` (6/6 PASS qua `npx vitest run`) có `afterEach` dọn `tmpRoots` (`scripts/verify-docs.test.ts:35-42`), và Negative Probe §9 bước 3 dọn `os.tmpdir()` trong `finally`.          |
| **S3: Database & Temporal Logic**            |   N/A   | —            | Kế hoạch thuần tài liệu Markdown, không chỉnh sửa bảng, migration, hay truy vấn Supabase PostgreSQL.                                                                                                                                                                      |
| **S4: Cross-Task State Flow**                |   N/A   | —            | Kế hoạch không chỉnh sửa Zustand store, SWR cache, URL sync hay React hook.                                                                                                                                                                                               |
| **S5: Security Boundary & 3-Tier Auth**      |  PASS   | [SRC]        | Kế hoạch không chạm `*.server.ts`, auth, API route hay `.env*`; `extractDeclaredFiles()` tại `.agents/scripts/plan-scope.js:85-159` khóa phạm vi ghi vào đúng 6 file `.md` ở §5 và `.agents/scripts/guard-paths.js:60-93` chặn truy cập `.env*`.                          |
| **S6: External Resilience & Serverless Cap** |   N/A   | —            | Kế hoạch không sửa API route hay lời gọi provider AI; bảng `TIMEOUT_CONFIG` đối chiếu khớp `src/app/api/chat-stream/streaming/types.ts:96-108` và `utils.ts:36-57`.                                                                                                       |
| **Domain: Open Inquiry & Verification Plan** |  FAIL   | [SRC]        | Số liệu SSOT (13 models, 10 themes, 11 context nodes / 37 actions, 7 env vars) khớp mã nguồn, nhưng lệnh `Select-String` tại §9 Bước 2 mâu thuẫn với phạm vi sửa ở §7 bước 3–4 (gây fail tất định trên `docs/features.md:390` và `docs/architecture.md:340` — `[MAJOR]`). |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines (4 trục)**:
  1. **Đồng thời**: `N/A` — tác vụ chỉ tạo/cập nhật 6 file Markdown tĩnh, không có luồng request song song hay trạng thái chia sẻ runtime.
  2. **Khoảng trống check→use (TOCTOU)**: `N/A` — không có kiểm tra quyền/SSRF/quota runtime.
  3. **Thất bại giữa chừng & bước dọn dẹp**: `[ADV]` Cơ chế: Negative Probe `scripts/verify-docs.mjs` trong `os.tmpdir()` (§9 Bước 3). `T1`: Probe tạo thư mục tạm `vd-neg-*` và ghi `README.md` chứa `[broken](./does-not-exist.md)` | `T2`: `spawnSync` chạy `scripts/verify-docs.mjs` trả `status = 1` và ghi `"FAIL: Found broken links:"` ra `stderr` (`scripts/verify-docs.mjs:237,424`), hoặc gặp lỗi giữa chừng | `T3`: Khối `finally` luôn gọi `fs.rmSync(d, { recursive: true, force: true })` dọn sạch thư mục tạm mà không chạm file repo. Kết cục: Không rò rỉ file tạm và không ảnh hưởng working tree -> An toàn.
  4. **Môi trường serverless**: `N/A` — tài liệu Markdown tĩnh không thực thi trên serverless runtime.
- **Commands Executed** (thuộc allowlist read-only):
  - `node scripts/verify-plan.mjs docs/plans/2026-12-13-root-readme-and-doc-sync.md` (exit `0` — `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED no`)
  - `npm run type-check` (exit `0` — `tsc --noEmit` clean)
  - `node scripts/verify-docs.mjs --strict-shorthand` (exit `1` — `[1/5]`–`[4/5]` PASS trên 46 files; `[5/5]` fail pre-existing: `docs/CHANGELOG.md` = `157,624` bytes `>= 35,000`)
  - `npx vitest run scripts/verify-docs.test.ts --reporter=dot` (exit `0` — `1 passed`, `6 passed`)
  - `git status` (exit `0` — chỉ có `docs/plans/2026-12-13-root-readme-and-doc-sync.md` untracked và `tsconfig.tsbuildinfo` modified)

#### 4. Kết Luận

Yêu cầu `@planner` cập nhật Revision 2 xử lý 1 lỗi `[MAJOR]` (đồng bộ phạm vi sửa tại §6.2 & §7 bước 2–4 gồm `docs/features.md:390`, `docs/architecture.md:340`, `docs/overview.md:18` với lệnh `Select-String` tại §9 Bước 2 và TC-05) cùng 2 góp ý `[MINOR]` (`docs/overview.md:48` `Glassmorphism` và trích dẫn SSOT `src/lib/features/image-gen/modelCapabilities.ts:6-26`).

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-13-root-readme-and-doc-sync.md` (Revision 2, exit `0`):
  - `[PASS] SECTIONS 7/7`
  - Toàn bộ `LINE_REF` trong `## Technical Plan` (bao gồm các trích dẫn mới `src/lib/features/image-gen/modelCapabilities.ts:6-26`, `src/lib/utils/constants.ts:65-75`, `docs/overview.md:18,48,58-59`, `docs/features.md:268,390`, `docs/architecture.md:340`) đều `PASS` (`0 failures, 0 warnings`).
  - `[INFO] CRITIC_REQUIRED no`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

- Bảng kiểm chứng lỗi từ Audit Run 1:

| #   | Lỗi Audit Run 1                                                                                                                                                                           | Mức     | Trạng thái | Bằng chứng đối chiếu                                                                                                                                                                                                                                                          |
| :-- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------ | :--------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Mâu thuẫn phạm vi sửa §5/§6.2/§7 với lệnh `Select-String` §9 Bước 2 (`docs/features.md:390`, `docs/architecture.md:340`, `docs/overview.md:18`) và thiếu 4 từ tiếng Anh trong regex TC-05 | [MAJOR] | **ĐÃ SỬA** | `[SRC]` `docs/features.md:390`, `docs/architecture.md:340`, `docs/overview.md:18` đã được bổ sung tường minh vào §5, §6.2 và §7 bước 2–4; regex §9 Bước 2 đã khớp đầy đủ với TC-04 và TC-05 (`Glassmorphism`, `đột phá`, `seamlessly`, `robust`, `comprehensive`, `crucial`). |
| 2   | Bỏ sót `Glassmorphism` tại `docs/overview.md:48` và lệch trích dẫn dòng tại `docs/overview.md:58-59`                                                                                      | [MINOR] | **ĐÃ SỬA** | `[SRC]` §6.2 đã dẫn đúng `docs/overview.md:18,48,58-59`, bỏ ghi chú sai dòng `"tối ưu hóa tối đa"`, và bổ sung `Glassmorphism` (`docs/overview.md:48,58`) vào §5, §7 bước 2, TC-04 và §9 Bước 2.                                                                              |
| 3   | Lệch trích dẫn SSOT Image Studio (`generate-image/route.ts` chỉ có 5 chế độ thay vì 6)                                                                                                    | [MINOR] | **ĐÃ SỬA** | `[SRC]` §3 mục 4 đã trỏ trực tiếp tới SSOT `src/lib/features/image-gen/modelCapabilities.ts:6-26` (`ACTIVE_IMAGE_MODEL_IDS`, `STUDIO_MODES`) và `src/lib/utils/constants.ts:65-75` (`ALLOWED_GENERATE_IMAGE_MODELS`, `ALLOWED_EDIT_IMAGE_MODELS`).                            |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                      | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                 |
| :-- | :------------- | :------ | :----------------------------------------------------------------------------------------------- | :----------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | RISK_DISMISSED | [MINOR] | `docs/overview.md:18,48,58-59`, `docs/features.md:268,390`, `docs/architecture.md:340`           | [SRC]        | Kiểm tra nguy cơ false-positive sau khi mở rộng regex §9 Bước 2 thêm `Glassmorphism`, `đột phá`, `seamlessly`, `robust`, `comprehensive`, `crucial`: rà toàn bộ nội dung hiện tại của `docs/overview.md`, `docs/features.md` và `docs/architecture.md` cho thấy không còn match nào nằm ngoài các dòng đã lên lịch sửa trong §7 bước 2–4.                             |
| 2   | RISK_DISMISSED | [MINOR] | `src/lib/features/image-gen/modelCapabilities.ts:6-26`, `src/lib/utils/constants.ts:65-75`       | [SRC]        | Đối chiếu lại SSOT Image Studio mới cập nhật trong §3 mục 4: khớp chính xác 3 model (`gemini-nano-banana-3`, `gemini-nano-banana-2.1`, `gemini-3.1-flash-image`), 2 allowlist (`ALLOWED_GENERATE_IMAGE_MODELS`, `ALLOWED_EDIT_IMAGE_MODELS`) và 6 chế độ trong `STUDIO_MODES` (`create`, `edit_mask`, `upscale`, `svg_layering`, `layers`, `perception`).             |
| 3   | RISK_DISMISSED | [MINOR] | `docs/architecture.md:179-187`, `src/app/features/image-gen/components/ImageGenStudio.tsx:26-28` | [SRC]        | Kiểm tra nguy cơ sót tham chiếu `ControlPanelPromptSection.tsx` và `ControlPanelReferenceImages.tsx` trên `docs/architecture.md:186` khi regex §9 Bước 2 chỉ grep `ControlPanel\.tsx`: §7 bước 4 yêu cầu viết lại toàn bộ mục `docs/architecture.md:179-187` theo `StudioStage`/`StudioComposer`/`StudioInspector`, nên cả 3 tên file cũ đều nằm trong vùng thay thế. |
| 4   | RISK_DISMISSED | [MINOR] | `.agents/scripts/plan-scope.js:85-159`, `scripts/verify-plan.mjs:206-242`                        | [SRC], [CMD] | Kiểm tra nguy cơ mở rộng phạm vi file ngoài ý muốn ở Revision 2: §5 giữ nguyên đúng 6 file `.md` tài liệu không nhạy cảm; `node scripts/verify-plan.mjs` xác nhận `CRITIC_REQUIRED no`, và `extractDeclaredFiles()` chỉ mở khóa đúng 6 file này sau khi phê duyệt.                                                                                                    |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                          | Kết quả | Bằng chứng   | Chi tiết                                                                                                                                                                                                                                                           |
| :------------------------------------------- | :-----: | :----------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plan Completeness Gate (7/7)**             |  PASS   | [CMD]        | `node scripts/verify-plan.mjs docs/plans/2026-12-13-root-readme-and-doc-sync.md` trả exit `0`, `[PASS] SECTIONS 7/7`, 0 failures, 0 warnings.                                                                                                                      |
| **S1: Cold-start & Build**                   |  PASS   | [CMD], [SRC] | `npm run type-check` exit `0` (Audit Run 1 baseline, không có thay đổi `.ts`/`.tsx` xác nhận qua `git status`); `package.json:2-3,5-30,38-121` & `.nvmrc:1` khớp `vikini@2.4.2`, Node `24.x`; `src/lib/utils/envValidation.ts:18-35,118-149` khớp 7 biến bắt buộc. |
| **S2: Runner Lifecycle & Teardown**          |  PASS   | [CMD], [SRC] | Tác vụ thuần Markdown không mở SSE/AudioContext/DB pool; `scripts/verify-docs.test.ts` (6/6 PASS) có `afterEach` dọn `tmpRoots` (`scripts/verify-docs.test.ts:35-42`), và Negative Probe §9 bước 3 dọn `os.tmpdir()` trong `finally`.                              |
| **S3: Database & Temporal Logic**            |   N/A   | —            | Kế hoạch thuần tài liệu Markdown, không thay đổi bảng, migration hay truy vấn Supabase PostgreSQL.                                                                                                                                                                 |
| **S4: Cross-Task State Flow**                |   N/A   | —            | Kế hoạch không thay đổi Zustand store, SWR cache, URL sync hay React hook.                                                                                                                                                                                         |
| **S5: Security Boundary & 3-Tier Auth**      |  PASS   | [SRC]        | Không chạm `*.server.ts`, auth, API route hay `.env*`; `Plan Scope Guard` (`.agents/scripts/plan-scope.js:85-159`) khóa ghi vào đúng 6 file `.md` ở §5 và `.agents/scripts/guard-paths.js:60-93` chặn truy cập `.env*`.                                            |
| **S6: External Resilience & Serverless Cap** |   N/A   | —            | Không sửa API route hay luồng gọi provider AI; bảng `TIMEOUT_CONFIG` khớp `src/app/api/chat-stream/streaming/types.ts:96-108` và `src/app/api/chat-stream/streaming/utils.ts:36-57`.                                                                               |
| **Domain: Open Inquiry & Verification Plan** |  PASS   | [SRC], [CMD] | Toàn bộ số liệu SSOT (`13` chat models, `10` themes, `11` context nodes / `37` actions Novelcrafter, `3` Image Studio models / `6` chế độ, `7` required env vars) và phạm vi sửa §7 khớp với lệnh kiểm chứng §9 Bước 2 và TC-01..TC-07.                            |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines (4 trục)**:
  1. **Đồng thời**: `N/A` — kế hoạch chỉ tạo/chỉnh sửa 6 file Markdown tĩnh, không có truy cập đồng thời runtime.
  2. **Khoảng trống check→use (TOCTOU)**: `N/A` — không có thao tác check-then-act trên auth, SSRF hay quota runtime.
  3. **Thất bại giữa chừng & bước dọn dẹp**: `[ADV]` Cơ chế: Negative Probe `scripts/verify-docs.mjs` trong `os.tmpdir()` (§9 Bước 3). `T1`: Tạo thư mục tạm `vd-neg-*` và ghi `README.md` chứa `[broken](./does-not-exist.md)` | `T2`: `spawnSync` chạy `scripts/verify-docs.mjs` trả `status = 1` và ghi lỗi `"broken"` ra `stderr` (`scripts/verify-docs.mjs:237,424`), hoặc gặp lỗi ngoại lệ | `T3`: Khối `finally` luôn thực thi `fs.rmSync(d, { recursive: true, force: true })` giải phóng thư mục tạm. Kết cục: Không để lại tệp rác và không tác động working tree -> An toàn.
  4. **Môi trường serverless**: `N/A` — tài liệu Markdown tĩnh không thực thi trong serverless runtime.
- **Commands Executed** (Audit Run 2, allowlist read-only):
  - `node scripts/verify-plan.mjs docs/plans/2026-12-13-root-readme-and-doc-sync.md` (exit `0` — `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED no`)
  - `git status` (exit `0` — chỉ có `docs/plans/2026-12-13-root-readme-and-doc-sync.md` untracked và `tsconfig.tsbuildinfo` modified)

#### 4. Kết Luận

Tất cả 3 findings từ Audit Run 1 (1 `[MAJOR]`, 2 `[MINOR]`) đã được xử lý và kiểm chứng đối chiếu với mã nguồn thực tế; không phát sinh lỗi `[BLOCKER]` hoặc `[MAJOR]` mới; `CRITIC_REQUIRED no`. Kế hoạch đủ điều kiện phê duyệt triển khai.

[PLAN_APPROVED]
