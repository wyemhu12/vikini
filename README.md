# Vikini

> **Phiên bản**: `2.4.2` · **Runtime**: Node.js `24.x` · **Cập nhật**: `2026-12-13`

## 1. Tổng Quan & Phạm Vi

**Vikini** là nền tảng Web AI tích hợp theo triết lý Workspace-first, thiết kế làm công cụ nội bộ cho nhóm **5–10 power users**. Dự án duy trì kiến trúc **Next.js Monolith** gọn nhẹ, ưu tiên độ chính xác dữ liệu, bảo mật nội dung và trải nghiệm làm việc tập trung thay vì phân tán thành microservices.

---

## 2. Tính Năng Cốt Lõi

- **Chat Streaming Đa Mô Hình (13 Chat Models)**: Hỗ trợ SSE streaming theo thời gian thực với **13 model** (`Gemini 3.5 Flash-Lite`, `Gemini 4 Hydrogen`, `Gemini 4 Neon`, `Claude 5.5 Haiku/Sonnet`, 4 model `OpenUncensored`, `Grok 4.7`, `GLM 5.2`, `GPT-OSS 120B` trên Groq Free Tier làm `DEFAULT_MODEL` hệ thống, và `Strata Local`). Hỗ trợ ghim model mặc định cá nhân (`profiles.default_model`), hộp thoại **So sánh & Bảng giá 13 models**, rẽ nhánh cuộc trò chuyện, mã hóa AES-256-GCM cho nội dung & reasoning, và tự động đọc liên kết công khai Google Docs / Sheets / Slides (**Google Workspace Public Link Auto-Resolution**).
- **Gemini Decisions API (`gemini-decision-1`)**: Định tuyến **Auto Router** chọn model và mức độ suy luận kèm Smart Web Search cho Chat, lọc ngữ cảnh **RAG Reranker** cho Projects, và **Kiểm tra nhanh chương** (`POST /api/novelcrafter/quick-check`) cho Novelcrafter.
- **Novelcrafter Studio (`/novelcrafter`) & Prompt Studio (`/novelcrafter/prompts`)**: Không gian sáng tác tiểu thuyết với **Hồ sơ Truyện** (Story Bible), trình soạn thảo bản thảo trang trí nội tuyến, Snapshot so sánh từ, xuất `.md`/`.txt`, **11 nút ngữ cảnh** và **37 hành động AI** tùy chỉnh kèm Live XML Inspector.
- **Projects & Kho Kiến Thức RAG (`/projects`)**: Tổ chức cuộc trò chuyện và tài liệu theo dự án, tự động phân mảnh và tạo vector embedding 3072 chiều (`gemini-embedding-2`) kết hợp `match_project_knowledge` và RAG Reranker.
- **Image Studio (`/images`) & Thư Viện (`/gallery`)**: Xây dựng quanh **Nano Banana 3** (`gemini-nano-banana-3`, Gemini Interactions API `v1beta`) cùng 2 model dự phòng (`gemini-nano-banana-2.1`, `gemini-3.1-flash-image`), hỗ trợ **6 chế độ** (`create`, `edit_mask`, `upscale` tới 8K, `svg_layering`, `layers`, `perception`), tối đa 14 ảnh tham chiếu, Google Search grounding và Gemini BYOK.
- **GEMs, Personas, Tệp Đính Kèm, Voice & Quản Trị**: Quản lý GEMs có lịch sử phiên bản, Personas chuyển nhanh trên khung chat, tải tệp với TTL 30 ngày, nhập/đọc giọng nói (STT/TTS), Admin Dashboard (`/admin`) phân quyền theo `rank_configs`, và giao diện song ngữ Tiếng Việt / English đồng bộ.

---

## 3. Tech Stack & Design System (Vikini 3.0)

| Lớp Hệ Thống          | Công Nghệ Chính                                                                                                 |
| :-------------------- | :-------------------------------------------------------------------------------------------------------------- |
| **Core & Runtime**    | Next.js `^16.4.0` (App Router), React `^19.2.3`, TypeScript `^5.9.3` (strict), Node.js `24.x`                   |
| **UI & Styling**      | Tailwind CSS `^4.1.18`, Shadcn/UI (Radix Primitives), Framer Motion `^12.23.26`, Lucide Icons                   |
| **State Management**  | Zustand `^5.0.9` (client state), SWR `^2.3.8` (server state)                                                    |
| **Database & Auth**   | Supabase (`@supabase/supabase-js ^2.89.0`, PostgreSQL + `pgvector`, Storage), NextAuth `^5.0.0-beta.32` (OAuth) |
| **Cache & AI SDKs**   | Upstash Redis `^1.41.1`, `@google/genai ^3.8.0` (`apiVersion: "v1beta"`), `@anthropic-ai/sdk ^0.71.2`, `openai` |
| **Testing & Quality** | Vitest `^4.1.12` (co-located unit tests), Playwright `^1.62.1` (E2E & Visual QA), ESLint 9, Prettier `^3.7.4`   |

**Design System Vikini 3.0**: Sử dụng **5 họ theme** (`hoanghon` mặc định, `muc`, `reu`, `sen`, `than`) × 2 chế độ Dark/Light (**10 themes**), áp dụng semantic tokens (`--bg`, `--surface`, `--raised`, `--line`, `--text`, `--accent`) qua cú pháp Tailwind v4 (`bg-(--surface)`, `text-(--text)`), được kiểm tra tự động bởi `scripts/vikini-design-lint.mjs`.

---

## 4. Cài Đặt & Chạy Cục Bộ

1. Kiểm tra phiên bản Node.js khớp `.nvmrc` (`24.x`).
2. Cài đặt dependencies bằng lockfile:
   ```powershell
   npm ci
   ```
3. Tạo file `.env.local` ở thư mục gốc dựa trên cấu hình môi trường bên dưới (tham khảo thêm [env.local.example](./env.local.example); riêng `DATA_ENCRYPTION_KEY` phải là chuỗi 64 ký tự hex tạo bằng `openssl rand -hex 32`).
4. Khởi động máy chủ phát triển cục bộ:
   ```powershell
   npm run dev
   ```
5. Mở `http://localhost:3000` trên trình duyệt.

---

## 5. Biến Môi Trường

### Biến Bắt Buộc (`src/lib/utils/envValidation.ts`)

| Biến                        | Mô Tả                                                        |
| :-------------------------- | :----------------------------------------------------------- |
| `SUPABASE_URL`              | URL dự án Supabase (hỗ trợ alias `NEXT_PUBLIC_SUPABASE_URL`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key cho thao tác server-side Supabase           |
| `NEXTAUTH_SECRET`           | Secret ký phiên đăng nhập NextAuth v5                        |
| `GOOGLE_CLIENT_ID`          | OAuth Client ID cho Google Sign-In                           |
| `GOOGLE_CLIENT_SECRET`      | OAuth Client Secret cho Google Sign-In                       |
| `GEMINI_API_KEY`            | API key chính cho Google Gemini (hỗ trợ `GOOGLE_API_KEY`)    |
| `DATA_ENCRYPTION_KEY`       | Khóa AES-256-GCM dài đúng **64 ký tự hex** (32 bytes)        |

### Biến Tùy Chọn Theo Nhóm

| Nhóm                  | Các Biến Chính                                                                                                  |
| :-------------------- | :-------------------------------------------------------------------------------------------------------------- |
| **AI Providers**      | `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `OPENUNCENSORED_API_KEY`, `GROQ_API_KEY` (alias `LLAMA3_API_KEY`)    |
| **Cache & Access**    | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `WHITELIST_EMAILS`, `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_ENV` |
| **Features & Limits** | `DECISIONS_API_ENABLED`, `DECISIONS_TIMEOUT_MS`, `WEB_SEARCH_ENABLED`, `URL_CONTEXT_ENABLED`, `RATE_LIMIT_MAX`  |
| **Attachments/Cron**  | `ATTACHMENTS_BUCKET`, `ATTACHMENTS_TTL_HOURS`, `ATTACHMENTS_CRON_SECRET`, `CRON_SECRET`                         |
| **Local LLM Strata**  | `STRATA_ENABLED`, `STRATA_BASE_URL` (mặc định `http://127.0.0.1:8080/v1`), `STRATA_MODEL_ID`, `STRATA_API_KEY`  |

---

## 6. Scripts Chính (`package.json`)

| Lệnh                           | Mục Đích                                                                   |
| :----------------------------- | :------------------------------------------------------------------------- |
| `npm run dev`                  | Khởi chạy Next.js dev server                                               |
| `npm run build` / `start`      | Build production và chạy Next.js server                                    |
| `npm run verify`               | Chạy liên tiếp `type-check`, `lint`, và `test:run`                         |
| `npm run type-check`           | Kiểm tra kiểu TypeScript (`tsc --noEmit`)                                  |
| `npm run lint`                 | Chạy ESLint 9 và `vikini-design-lint`                                      |
| `npm run format:check`         | Kiểm tra định dạng Prettier cho mã nguồn và Markdown                       |
| `npm run test:run`             | Chạy toàn bộ Vitest unit tests (`*.test.ts(x)`)                            |
| `npm run test:e2e`             | Chạy kiểm thử E2E bằng Playwright                                          |
| `npm run db:types`             | Sinh TypeScript types từ Supabase schema vào `src/types/database.types.ts` |
| `node scripts/verify-docs.mjs` | Kiểm tra liên kết Markdown, đường dẫn legacy và quy chuẩn tài liệu         |

---

## 7. Ranh Giới Kiến Trúc

- `src/app/` — App Router pages, UI feature layouts và API routes mỏng (`Validate → Execute → Respond`).
- `src/lib/core/` — Singleton provider clients (`genaiClient`, `decisionsClient`, `claudeClient`, `openUncensoredClient`, `openRouterClient`, `groqClient`, `strataClient`, `supabase.server`, `redis.server`), `modelRegistry`, `modelPricing`, `limits`, `encryption`.
- `src/lib/features/` — Nghiệp vụ theo từng miền (`chat`, `novelcrafter`, `projects`, `files`, `gems`, `personas`, `image-gen`, `gallery`, `local-llm`, `voice`, `admin`, `auth`).
- `src/components/ui/` — Shared UI primitives (Shadcn/UI + semantic tokens), không chứa logic nghiệp vụ.

---

## 8. Tài Liệu Chi Tiết

| Tài Liệu                                           | Nội Dung                                                           |
| :------------------------------------------------- | :----------------------------------------------------------------- |
| [Trung tâm Tài liệu](./docs/README.md)             | Mục lục Diátaxis 2026 và lộ trình đọc cho dev / AI agents          |
| [Tổng quan Hệ thống](./docs/overview.md)           | Bối cảnh sản phẩm, đối tượng sử dụng và điểm nhấn UX               |
| [Danh sách Tính năng](./docs/features.md)          | Mô tả chi tiết từng phân hệ, luồng dữ liệu và files liên quan      |
| [Catalog AI Models](./docs/models.md)              | Bảng giá API, giới hạn ngữ cảnh và thông số 13 chat models         |
| [Kiến trúc Kỹ thuật](./docs/architecture.md)       | Cấu trúc mã nguồn, Design System Vikini 3.0, hạ tầng và MAS        |
| [Database Schema & RLS](./docs/database-schema.md) | Lược đồ Supabase PostgreSQL, `pgvector`, indexes và chính sách RLS |
| [Data Contracts & API](./docs/contracts.md)        | Hợp đồng SSE streaming, payload API và schema chuẩn                |
| [Bảo mật & Phân quyền](./docs/security.md)         | Mã hóa AES-256-GCM, 3-tier Auth, Rank Limits và SSRF guards        |
| [Ma trận Kế hoạch](./docs/plans/README.md)         | Lịch sử và trạng thái các bản kế hoạch triển khai                  |
| [Trung tâm Quản trị Tác tử](./.agents/README.md)   | Hệ thống rules, subagents, skills và `Code Freeze Guard`           |
