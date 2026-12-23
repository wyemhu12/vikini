# Implementation Plan: Vikini `/features` Overhaul & Admin Rank Limits / Image Batch Quota Sync

- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (DB migration `supabase/migrations/*.sql`, `rank_configs` schema & enforcement, server quota routes)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])
- **Date**: 2026-12-19

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

1. **Sửa toàn bộ lỗi sự thật, đồ họa, trực quan tương tác & chuyển động trên `/features`**:
   - Khớp 100% số lượng Model công khai (`12` Model, loại bỏ Strata Local khỏi đếm/hiển thị), cửa sổ hết hạn Ephemeral Token (`60s` kết nối Dictation / tối đa `30 phút` cho phiên Live đơn dụng), đúng tên 5 Voice Premade Gems từ SQL migration, nhãn tạo ảnh hàng loạt linh hoạt (`Tối đa 4 ảnh/lượt` / `Up to 4 images/batch`), và câu trả lời BYOK đầy đủ cả Live Voice/Duplex/Screen Share lẫn Nano Banana 3 / 4K–8K / PNG / RGBA.
   - Nâng cấp các visual trên `OpeningHeroStage` và 21 slide của 7 Feature Heroes thành mô phỏng tương tác có ngữ nghĩa thật (Auto Router 4 kịch bản + 4 nhánh SVG, Multi-Model Compare chọn winner thật, 3 nhánh Google Docs/Sheets/Slides, 5 Voice Gems chuyển đổi + tách riêng RAG tool, Image Compare & Inpaint dùng ảnh thật `public/styles/style_cinematic.webp` 7.3 KB, Gems Revisions cùng 1 Gem `v1→v2→v3`, Persona Tones tương tác đổi mẫu phản hồi, sơ đồ luồng sạch không lặp `descKey`).
   - Loại bỏ toàn bộ animation gây nhiễu hoặc vi phạm chuẩn (`features-float-slow`, `features-float-delayed`, `features-scan-line` cứng `112px`, vòng `animate-pulse` đè orb), chuẩn hóa duration/easing (`DURATION.FAST`, `EASE.OUT_STRONG`), khóa hover transform trong `@media (hover: hover) and (pointer: fine)` và tôn trọng `prefers-reduced-motion: reduce`.
2. **Làm mới nền `/features` theo chuẩn Obsidian Dot-Matrix (Image 2)**:
   - Chuyển nền `.features-landing-root` sang obsidian sâu (`--bg: #090b11`) kết hợp nền chấm bi toàn trang (`radial-gradient` `1px` giãn cách `24px × 24px`, `rgba(148, 163, 184, 0.17)`) có vignette mềm ở mép, áp dụng xuyên suốt cả tab Overview lẫn tab Rank Limits; thống nhất ánh sáng nền indigo/cobalt dịu và bề mặt kính tối (`#111522`–`#161b2b`).
3. **Viết lại tiếng Việt tự nhiên cho toàn bộ nội dung `/features`**:
   - Chuẩn hóa toàn bộ khóa copy `/features` trong `src/lib/utils/translations/vi.ts` theo bảng thuật ngữ cố định (`.agents/rules/02-bilingual-writing.md`), loại bỏ hoàn toàn các cụm dịch máy (`"sửa mặt nạ"`, `"văn bản sạch"`, `"lô 4 ảnh"`, `"tính năng nhỏ"`, `"chuyên thoại"`, `"SSE"`), đồng thời giữ khớp khóa 1:1 với `en.ts`.
4. **Đồng bộ hoàn chỉnh Admin Rank Configs ↔ `/features?tab=limits` + Cấu hình hạn mức Image Batch theo Rank (DB Migration)**:
   - Bổ sung cột `image_batch_limits JSONB NOT NULL` kèm `CHECK` constraint và dữ liệu khởi tạo idempotent trên bảng `public.rank_configs` qua migration SQL mới và áp dụng tự động lên remote Supabase.
   - Chuẩn hóa tuyệt đối `allowed_models` bằng helper `canonicalizeAllowedModels` (không bao giờ fallback ID lạ về `DEFAULT_MODEL` gây lỗi bóng ma `GPT-OSS 120B`), đồng bộ hoàn toàn giữa `GET/PATCH /api/admin/rank-configs`, Admin UI (`RankConfigManager`/`RankConfigCard`), `limitsPresenter`, `limits.ts`, `/api/batch-gen-quota`, và `/api/generate-image`.
   - Bỏ cache cũ 5 phút tại `GET /api/features/limits` (`bypassCache: true`), khóa hiển thị các mục Live khi `features.live_voice === false` khớp `liveQuota.server.ts`, và tự refetch khi người dùng quay lại tab (`focus`/`visibilitychange`) kèm nút Làm mới gọn nhẹ.

#### Out of Scope (What We're NOT Doing)

- Không mở lại nút chuyển đổi giao diện Sáng/Tối trên `/features` (giữ cố định giao diện tối obsidian + chỉ bộ chuyển ngôn ngữ `VI | EN`).
- Không hiển thị Strata Local LLM trên `/features` (cả Overview và Limits đều tiếp tục lọc bỏ Strata Local).
- Không thay đổi logic SSE chat stream tại `src/app/api/chat-stream/` hoặc giao thức WebRTC Live Interactions tại `src/lib/features/live/liveSessionTransport.ts`.
- Không thực hiện DDL phá hủy (`DROP COLUMN`, `DROP TABLE`, xóa `daily_research_limit`) trên bảng `public.rank_configs`.
- Không thay đổi cơ chế BYOK bypass quota tại `src/app/api/generate-image/route.ts:174` hoặc `src/lib/features/live/liveQuota.server.ts:117`.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Pre-Work Reading (Đã đọc đầy đủ)

- `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/rules/02-bilingual-writing.md`
- `src/app/api/AGENTS.md`, `src/components/AGENTS.md`, `src/lib/AGENTS.md`, `supabase/AGENTS.md`
- `docs/database-schema.md:35-60`, `docs/database-schema.md:215-241`, `docs/contracts.md:221-250`, `docs/security.md:1-51`, `docs/CHANGELOG.md:1-50`
- `eslint.config.mjs:119-145` (kiểm tra các luật `vikini-design/no-raw-tailwind-colors`, `no-legacy-tokens`, `no-sub-12px-text`, `no-dead-shadcn-classes`, `no-uppercase`)
- `tests/architecture/fitness.test.ts:16-111` (AF-01..AF-04)

#### Skills Loaded & Applied

- `.agents/skills/database-migration/SKILL.md`: Thiết kế migration idempotent `20261219220000_rank_configs_image_batch_limits.sql`, quy trình Auto-Apply (`db push --dry-run` / fallback `db query --linked` + `migration repair --status applied`), kiểm chứng `information_schema.columns` + `pg_constraint`, cập nhật 4 tài liệu bắt buộc.
- `.agents/skills/api-patterns/SKILL.md`: Chuẩn response `success()` / `errorFromAppError()` / `error()`, `ValidationError` cho 400, kiểm tra quyền `requireAdminUser()` / `requireApprovedUser()` trước xử lý, không rò rỉ stack trace.
- `.agents/skills/add-translation/SKILL.md`: Đồng bộ 1:1 giữa `vi.ts` và `en.ts`, chỉ dùng `useLanguage()` + `t("key")`, tuân thủ Fixed Bilingual UI Glossary.
- `.agents/skills/review-animations/SKILL.md` & `.agents/skills/review-animations/STANDARDS.md`: Bỏ toàn bộ keyframe trôi nổi vô nghĩa và quét cứng `112px`, giữ chuyển động UI `< 300ms` (`DURATION.FAST` + `EASE.OUT_STRONG`), chỉ animate `transform`/`opacity`, bọc hover trong `@media (hover: hover) and (pointer: fine)` và xử lý `prefers-reduced-motion: reduce`.
- `.agents/skills/vikini-investigate/SKILL.md` (Mode 4 `/blast-radius`): Quét toàn bộ điểm gọi static, dynamic, interface và test mock cho `rankConfigs`, `batchGenQuota`, `limitsPresenter`, `DynamicFeaturesLimitsResponse`, và các route `/api/admin/rank-configs`, `/api/features/limits`, `/api/batch-gen-quota`, `/api/generate-image`.

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Facts & Codebase Evidence

1. **Số lượng Model công khai chính xác là `12`**: `SELECTABLE_MODELS` tại `src/lib/core/modelRegistry.ts:54-248` gồm 13 mục, trong đó mục cuối là `MODEL_IDS.STRATA_LOCAL` (`src/lib/core/modelRegistry.ts:237-247`). Lọc `!isStrataLocalModel(m.id)` cho đúng `12` Model công khai `[SRC]`.
2. **Ephemeral Token TTL thực tế**:
   - Smart Dictation cấp `newSessionExpireTime = Date.now() + 60s` (`uses: 1`, `expireTime: input.expiresAt`) tại `src/lib/features/live/liveTokenService.server.ts:119-124` `[SRC]`.
   - Vikini Live (`live_1` / `live_duplex`) giới hạn mỗi phiên đơn dụng tối đa `MAX_GOOGLE_LIVE_SESSION_SECONDS = 30 * 60` (`30 phút`) hoặc hạn mức ngày còn lại tại `src/lib/features/live/liveQuota.server.ts:28,187` `[SRC]`.
3. **Danh sách 5 Voice Premade Gems thực tế trong DB**: Khởi tạo tại `supabase/migrations/20261217180500_seed_voice_premade_gems.sql:13-130`: `Gia sư Luyện nói Ngoại ngữ` (`voice-language-tutor`), `Bạn Brainstorm Giọng nói` (`voice-brainstorm-partner`), `Huấn luyện Phỏng vấn` (`voice-interview-coach`), `Cố vấn Màn hình & Trực quan` (`voice-screen-advisor`), `Đồng hành Sáng tác Truyện (Voice)` (`voice-story-companion`). Không tồn tại Gem `"Code Mentor"` / `"Cố vấn Code"` `[SRC]`.
4. **BYOK mở khóa cả Live lẫn Image Studio NB3/4K/8K/PNG/RGBA**:
   - Live Voice / Duplex / Screen Share bỏ giới hạn khi `isByok === true` tại `src/lib/features/live/liveQuota.server.ts:117,155-165` `[SRC]`.
   - Image Studio mở khóa Nano Banana 3, độ phân giải `4K`/`8K`, `image/png` không nén, `background: "transparent"` (RGBA) và các công cụ NB3 cho user Basic khi có BYOK tại `src/lib/features/image-gen/studioAccessPolicy.ts:101-173` `[SRC]`.
5. **Auto Router tiers thực tế**: `TIER_PREFERENCES` tại `src/lib/features/chat/chatDecisionRouter.server.ts:75-111` phân luồng 5 tier (`fast` → `GPT-OSS 120B` / `Gemini 3.5 Flash-Lite`, `balanced` → `Gemini 4 Hydrogen`, `deep_reasoning` → `Gemini 4 Neon`, `coding` → `Claude 5.5 Sonnet`, `creative` → `Claude 5.5 Sonnet` / `Kimi K3.1 Pro Uncensored`) `[SRC]`.
6. **Nguyên nhân lỗi đồng bộ Admin ↔ `/features?tab=limits` & bóng ma `GPT-OSS 120B`**:
   - `src/lib/features/hub/limitsPresenter.ts:31-37` và `src/lib/core/limits.ts:223-225` gọi `normalizeModelForApi(m)` / `coerceStoredModel(m)` lên từng phần tử `allowed_models`; vì `normalizeModelForApi` tại `src/lib/core/modelRegistry.ts:384-402` fallback mọi chuỗi không nhận diện về `DEFAULT_MODEL` (`openai/gpt-oss-120b`), bất kỳ legacy/stale ID nào trong DB đều tự biến thành `GPT-OSS 120B` trên `/features?tab=limits` dù Admin không tích chọn `[SRC]`.
   - `GET /api/features/limits` (`src/app/api/features/limits/route.ts:34`) gọi `getAllRankConfigs()` đọc cache Redis `rank_configs:all` TTL 5 phút (`src/lib/core/rankConfigs.ts:107-108`) mà không có tùy chọn `bypassCache: true` `[SRC]`.
   - `GET /api/admin/rank-configs` (`src/app/api/admin/rank-configs/route.ts:37-54`) chỉ normalize `not_whitelisted`, bỏ qua chuẩn hóa cho `basic`/`pro`/`admin`, và `src/app/admin/components/RankConfigManager.tsx:32` gọi `fetch("/api/admin/rank-configs")` không có `cache: "no-store"` `[SRC]`.
   - `src/app/features/hub/components/FeatureLimitsTab.tsx:223-237,275-292` hiển thị phút Dictation/Live1/Duplex mà không kiểm tra `r.features.live_voice`, lệch với server enforcement `if (!resolved.liveVoice) throw ...` tại `src/lib/features/live/liveQuota.server.ts:120-122` `[SRC]`.
   - `src/lib/features/hub/limitsPresenter.ts:54,69-73`, `src/app/api/batch-gen-quota/route.ts:24`, và `src/app/api/generate-image/route.ts:166,175` đọc hằng số tĩnh `BATCH_GEN_LIMITS` thay vì cấu hình theo rank trong `rank_configs` `[SRC]`.
7. **Ràng buộc kiến trúc AF-02 (kể cả bắc cầu) & kích thước tệp**:
   - Cả `src/lib/core/batchGenQuota.ts:5` và `src/lib/core/rankConfigs.ts:4-5` đều import `*.server.ts`. Ngoài kiểm tra trực tiếp 1-hop (`tests/architecture/fitness.test.ts:44-68`), `src/app/features/hub/components/FeatureLimitsTab.tsx:7` (`"use client"`) hiện đang import `classifyMinuteLimit`/`formatUsedMinutes` từ `src/lib/features/hub/limitsPresenter.ts:7` (vốn import `rankConfigs.ts` → `supabase.server.ts`/`redis.server.ts`, gây chuỗi rò rỉ bắc cầu 3-hop). Giải pháp: (a) đặt type/default/validator của `image_batch_limits` trong module thuần mới `src/lib/core/imageBatchLimits.ts` (0 import `*.server.*`), (b) đặt `canonicalizeAllowedModels` và `PUBLIC_MODEL_COUNT` trong module thuần `src/lib/core/modelAccess.ts`, (c) tách `classifyMinuteLimit`/`formatUsedMinutes` sang module thuần mới `src/lib/features/hub/limitsFormatting.ts` để `FeatureLimitsTab.tsx` không bao giờ import `limitsPresenter.ts`, và (d) cho `limitsPresenter.ts` dùng `normalizeImageBatchLimits` từ `src/lib/core/imageBatchLimits.ts` `[SRC]`.
   - `src/lib/features/hub/featuresCatalog.ts:390-393` hiện có `393` dòng (sát trần `400` dòng của `src/lib/`), nên không thêm code vào tệp này; đặt `PUBLIC_MODEL_COUNT` tại `src/lib/core/modelAccess.ts` (`100` dòng) `[SRC]`.
   - `src/app/features/hub/components/FeaturesHubPage.tsx:62` hiện đặt lớp nền đục `bg-(--bg)` sẽ che mất lớp nền dot-matrix ở `src/app/features/page.tsx:20`, nên phải bỏ `bg-(--bg)` khỏi wrapper trong `src/app/features/hub/components/FeaturesHubPage.tsx:62` và dùng `relative z-10` `[SRC]`.
   - `src/app/api/batch-gen-quota/route.ts:1-25` thiếu `export const runtime = "nodejs"`, `export const dynamic = "force-dynamic"`, `Cache-Control: no-store`, và `src/lib/features/image-gen/studioNetworkHelpers.ts:248` gọi `fetch("/api/batch-gen-quota")` không có `{ cache: "no-store" }`; `src/app/api/generate-image/route.ts:137` fallback `profile.rank || "basic"` thay vì fail-closed `APPROVED_RANKS.has(profile.rank)` `[SRC]`.
   - `src/app/api/generate-image/route.ts` hiện dài `290` dòng (giới hạn API route `<= 300` dòng); sửa đổi tại route này phải gọn (`<= +6` dòng) để duy trì `<= 300` dòng `[SRC]`.
   - `public/styles/style_cinematic.webp` tồn tại sẵn và chỉ nặng `7,314` bytes `[CMD]`.
   - `docs/CHANGELOG.md` hiện nặng `33,140` bytes (trần `< 35,000` bytes) `[CMD]`; mục changelog mới phải súc tích (`<= 1,100` bytes) hoặc xoay vòng mục cũ nhất sang `docs/archive/CHANGELOG-legacy.md` nếu sát trần.
8. **PostgreSQL `CHECK` constraint & Idempotency (2026)**: PostgreSQL không hỗ trợ `ALTER TABLE ... ADD CONSTRAINT IF NOT EXISTS` và không đảm bảo short-circuit trái-sang-phải với `AND` khi ép kiểu `::int`; cần `DEFAULT '{"maxBatchSize": 1, "quotas": {}}'::jsonb` cho cột `NOT NULL`, bọc `CHECK` trong khối `DO $$ IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '...') THEN ... END IF; END $$;` dùng regex an toàn `(image_batch_limits ->> 'maxBatchSize') ~ '^[1-4]$'`, và guard điều kiện `AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb` khi seed `basic`/`pro`/`admin` để chạy lại không ghi đè cấu hình Admin `[URL: https://www.postgresql.org/docs/current/functions-json.html]` `[URL: https://supabase.com/docs/guides/deployment/database-migrations]`.

#### Blast-Radius Analysis (`/blast-radius`)

| Caller                                                               | `file:line`                                                             | Tầng | Cách tham chiếu     | Usage Pattern                                                                                                                             | Compatible?                                                                                                                                                            |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/core/limits.ts`                                             | `src/lib/core/limits.ts:17-31`                                          | 1    | static re-export    | Re-export `getAllRankConfigs`, `getRankConfig`, `normalizeRankConfig`                                                                     | Yes (bổ sung re-export `resolveRankImageBatchLimits`)                                                                                                                  |
| `src/app/api/features/limits/route.ts`                               | `src/app/api/features/limits/route.ts:34`                               | 2    | static import       | Gọi `getAllRankConfigs()`                                                                                                                 | Yes (truyền `{ bypassCache: true }`)                                                                                                                                   |
| `src/app/api/admin/rank-configs/route.ts`                            | `src/app/api/admin/rank-configs/route.ts:8,67`                          | 2    | static import       | Gọi `invalidateRankConfigsCache()`, đọc/ghi `rank_configs`                                                                                | Yes (nâng cấp `GET` normalize mọi rank, `PATCH` validate `image_batch_limits` tùy chọn)                                                                                |
| `src/app/api/batch-gen-quota/route.ts`                               | `src/app/api/batch-gen-quota/route.ts:6,23-24`                          | 1    | static import       | Đọc `BATCH_GEN_LIMITS[rank]`                                                                                                              | No → Migrate sang `getRankConfig(rank)` + `resolveRankImageBatchLimits()` + thêm `runtime`/`dynamic`/`Cache-Control: no-store`                                         |
| `src/lib/features/image-gen/studioNetworkHelpers.ts`                 | `src/lib/features/image-gen/studioNetworkHelpers.ts:248`                | 2    | fetch               | Gọi `fetch("/api/batch-gen-quota")` thiếu `cache: "no-store"`                                                                             | No → Truyền `{ cache: "no-store" }` (và cập nhật `studioNetworkHelpers.test.ts`)                                                                                       |
| `src/app/api/generate-image/route.ts`                                | `src/app/api/generate-image/route.ts:10,137,166,175`                    | 1    | static import       | Fallback `profile.rank \|\| "basic"`, kiểm tra `maxBatchSize` & gọi `tryClaimBatchGenSlot()`                                              | No → Enforce fail-closed `APPROVED_RANKS.has(profile.rank)`, chỉ gọi `getRankConfig(rank)` khi `effectiveBatchSize > 1`, truyền `limitConfigOverride`                  |
| `src/lib/features/hub/limitsPresenter.ts`                            | `src/lib/features/hub/limitsPresenter.ts:4,7,54,69`                     | 1    | static import       | Map `RankConfig` → `DynamicFeaturesLimitsResponse`                                                                                        | No → Dùng `normalizeImageBatchLimits` từ `imageBatchLimits.ts` + `source: "rank_config"` + `canonicalizeAllowedModels` + re-export formatting từ `limitsFormatting.ts` |
| `src/app/features/hub/components/FeatureLimitsTab.tsx`               | `src/app/features/hub/components/FeatureLimitsTab.tsx:7,295`            | 2    | static import       | Import `classifyMinuteLimit`/`formatUsedMinutes` từ `limitsPresenter.ts` (rò rỉ bắc cầu 3-hop) & render `live_video` độc lập `live_voice` | No → Đổi import sang `limitsFormatting.ts` thuần & gate `live_video` theo `live_voice && live_video`                                                                   |
| `src/app/features/live/components/VikiniLiveOverlay.tsx`             | `src/app/features/live/components/VikiniLiveOverlay.tsx:16,151`         | 2    | static type + fetch | Đọc `DynamicFeaturesLimitsResponse` từ `/api/features/limits`                                                                             | Yes (mở rộng union `source: "rank_config" \| "system_constant"` giữ tương thích mock `src/app/features/live/components/VikiniLiveOverlay.test.tsx:123`)                |
| `src/app/features/chat/components/hooks/compareControllerHelpers.ts` | `src/app/features/chat/components/hooks/compareControllerHelpers.ts:31` | 2    | fetch               | Gọi `/api/features/limits` đọc `dailyMessageLimit`                                                                                        | Yes (không đổi trường `dailyMessageLimit`)                                                                                                                             |
| `src/app/api/admin/rank-configs/route.test.ts`                       | `src/app/api/admin/rank-configs/route.test.ts:52-54,142-194`            | 2    | mock                | Mock `@/lib/core/limits`, assert `GET` trả raw `basic`                                                                                    | No (Loại C: cập nhật mock + test `GET` normalized & `PATCH` `image_batch_limits`)                                                                                      |
| `src/app/api/batch-gen-quota/route.test.ts`                          | `src/app/api/batch-gen-quota/route.test.ts:9-11`                        | 2    | mock                | Mock `@/lib/core/limits` chỉ có `getUserProfileStrict`                                                                                    | No (Loại B: bổ sung `getRankConfig`, `resolveRankImageBatchLimits`, `APPROVED_RANKS` vào mock + test động)                                                             |
| `src/app/api/generate-image/route.test.ts`                           | `src/app/api/generate-image/route.test.ts:125-139`                      | 2    | mock                | Mock `@/lib/core/limits` chỉ có `getUserProfile` & `assertModelAllowedForUser`                                                            | No (Loại B: bổ sung `getRankConfig`, `resolveRankImageBatchLimits` vào mock + test override)                                                                           |
| `src/app/api/features/limits/route.test.ts`                          | `src/app/api/features/limits/route.test.ts:14-17,97`                    | 2    | mock                | Mock `getAllRankConfigs`                                                                                                                  | Yes (cập nhật assert `{ bypassCache: true }` và `imageBatchLimits`)                                                                                                    |
| `src/lib/features/hub/limitsPresenter.test.ts`                       | `src/lib/features/hub/limitsPresenter.test.ts:64-68`                    | 2    | direct              | Assert `source: "system_constant"`                                                                                                        | No (Loại C: đổi sang `source: "rank_config"` + thêm test model rác & batch custom)                                                                                     |
| `src/app/features/hub/components/FeaturesHubPage.test.tsx`           | `src/app/features/hub/components/FeaturesHubPage.test.tsx:92`           | 2    | fixture             | Fixture `imageBatchLimits`                                                                                                                | Yes (cập nhật sang `"rank_config"` + thêm test tương tác mới)                                                                                                          |

---

### 4. Bảng Verified Versions

| Package / Platform                       | Version trong `package.json`                   | 2026 Baseline & Ghi Chú Xác Minh                                                                                        | Nguồn                                                                                                   |
| ---------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `next`                                   | `^16.5.1` (`package.json:68`)                  | Next.js 16 App Router (`runtime = "nodejs"`, `dynamic = "force-dynamic"`, `maxDuration`)                                | `[SRC]` `package.json:68`                                                                               |
| `react` / `react-dom`                    | `^19.2.3` (`package.json:73-74`)               | React 19 strict hooks & transitions                                                                                     | `[SRC]` `package.json:73-74`                                                                            |
| `tailwindcss` / `@tailwindcss/postcss`   | `^4.1.18` (`package.json:54,113`)              | Tailwind CSS v4 native CSS vars `bg-(--bg)`, `radial-gradient` dot pattern, `@media (hover: hover) and (pointer: fine)` | `[SRC]` `package.json:54,113`, `[URL: https://tailwindcss.com/docs/hover-focus-and-other-states]`       |
| `framer-motion`                          | `^12.23.26` (`package.json:64`)                | Motion 12 GPU full-string `transform`, `useReducedMotion()`                                                             | `[SRC]` `package.json:64`                                                                               |
| `lucide-react`                           | `^0.562.0` (`package.json:66`)                 | Icon set chuẩn Vikini (`aria-hidden="true"` / `aria-label`)                                                             | `[SRC]` `package.json:66`                                                                               |
| `@supabase/supabase-js` / `supabase` CLI | `^2.89.0` / `^2.118.0` (`package.json:53,112`) | CLI v2.x dùng cờ `--linked` cho `db query` & `migration repair`                                                         | `[SRC]` `package.json:53,112`, `[URL: https://supabase.com/docs/guides/deployment/database-migrations]` |
| `@upstash/redis`                         | `^1.41.1` (`package.json:59`)                  | Shared singleton `getSharedRedis()`                                                                                     | `[SRC]` `package.json:59`                                                                               |
| `zod`                                    | `^4.6.7` (`package.json:83`)                   | Zod v4 validation                                                                                                       | `[SRC]` `package.json:83`                                                                               |
| `vitest` / `@playwright/test`            | `^4.1.12` / `^1.62.1` (`package.json:89,116`)  | Unit + co-located tests & Playwright Visual QA                                                                          | `[SRC]` `package.json:89,116`                                                                           |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Database & Types

- `[NEW]` `supabase/migrations/20261219220000_rank_configs_image_batch_limits.sql` — Thêm cột `image_batch_limits JSONB NOT NULL` kèm `CHECK` constraint (`jsonb_typeof` object + khóa `maxBatchSize`/`quotas`) và seed giá trị mặc định khớp `BATCH_GEN_LIMITS` theo rank.
- `[MODIFY]` `src/types/database.types.ts` — Bổ sung `image_batch_limits` vào định nghĩa `public.Tables.rank_configs` (`Row`/`Insert`/`Update`).

#### Core Domain & Business Logic (`src/lib/`)

- `[NEW]` `src/lib/core/imageBatchLimits.ts` — Module thuần client-safe (0 import `*.server.*`) chứa `BatchGenLimitConfig`, `DEFAULT_IMAGE_BATCH_LIMITS`, `normalizeImageBatchLimits()`, và `parseStrictImageBatchLimits()`.
- `[NEW]` `src/lib/core/imageBatchLimits.test.ts` — Co-located unit tests cho toàn bộ happy path và negative probes của `imageBatchLimits.ts`.
- `[MODIFY]` `src/lib/core/modelAccess.ts` — Bổ sung `canonicalizeAllowedModels()` phân giải đúng `SELECTABLE_MODELS` & `MODEL_ALIASES` (loại bỏ ID lạ/rác mà không fallback về `DEFAULT_MODEL`) và xuất `PUBLIC_MODEL_COUNT` (`SELECTABLE_MODELS.filter((m) => !isStrataLocalModel(m.id)).length`, = 12) để tránh đụng trần 400 dòng của `featuresCatalog.ts`.
- `[MODIFY]` `src/lib/core/modelAccess.test.ts` — Bổ sung test cases cho `canonicalizeAllowedModels()` và `PUBLIC_MODEL_COUNT === 12`.
- `[MODIFY]` `src/lib/core/batchGenQuota.ts` — Re-export `BatchGenLimitConfig` & `BATCH_GEN_LIMITS` từ `./imageBatchLimits`; bổ sung tham số tùy chọn `limitConfigOverride?: BatchGenLimitConfig` vào `tryClaimBatchGenSlot()` và short-circuit khi `quota <= 0`.
- `[MODIFY]` `src/lib/core/batchGenQuota.test.ts` — Bổ sung test cho `limitConfigOverride` và `quota: 0`.
- `[MODIFY]` `src/lib/core/rankConfigs.ts` — Thêm `image_batch_limits` vào `RankConfig`, `BASIC_FALLBACK_CONFIG`, `DENY_CONFIG`; chuẩn hóa `allowed_models` (qua `canonicalizeAllowedModels`) + `image_batch_limits` + fail-closed `not_whitelisted` trong `normalizeRankConfig()`; thêm `resolveRankImageBatchLimits()`; thêm tùy chọn `{ bypassCache?: boolean }` vào `getRankConfigs()`, `getAllRankConfigs()`, `getRankConfig()`.
- `[MODIFY]` `src/lib/core/rankConfigs.test.ts` — Bổ sung test cho `bypassCache: true`, `image_batch_limits`, `resolveRankImageBatchLimits`, và `canonicalizeAllowedModels`.
- `[MODIFY]` `src/lib/core/limits.ts` — Re-export `resolveRankImageBatchLimits`; cập nhật `isModelAllowedForUser()` và `assertModelAllowedForUser()` dùng `canonicalizeAllowedModels()` thay vì fallback chuỗi lạ về `DEFAULT_MODEL`.
- `[MODIFY]` `src/lib/core/limits.test.ts` — Bổ sung negative probe đảm bảo ID lạ trong `allowed_models` không vô tình mở quyền `DEFAULT_MODEL`.
- `[MODIFY]` `src/lib/features/live/liveTypes.ts` — Bổ sung `DailyLiveUsage` type (để `limitsPresenter.ts` không phải import `*.server`) và mở rộng `DynamicFeaturesLimitsResponse["ranks"][number]["imageBatchLimits"]["source"]` thành `"rank_config" | "system_constant"`.
- `[MODIFY]` `src/lib/features/live/liveQuota.server.ts` — Re-export `DailyLiveUsage` từ `./liveTypes` (giữ nguyên tương thích mọi importer).
- `[NEW]` `src/lib/features/hub/limitsFormatting.ts` — Module thuần client-safe (0 import `*.server.*` hay `rankConfigs.ts`) chứa `FormattedQuotaKind`, `classifyMinuteLimit()`, và `formatUsedMinutes()` để cắt đứt chuỗi import bắc cầu từ `FeatureLimitsTab.tsx`.
- `[NEW]` `src/lib/features/hub/limitsFormatting.test.ts` — Co-located unit tests cho `classifyMinuteLimit()` và `formatUsedMinutes()`.
- `[MODIFY]` `src/lib/features/hub/limitsPresenter.ts` — Đọc `imageBatchLimits` qua `normalizeImageBatchLimits(cfg.image_batch_limits, cfg.rank)` từ module thuần `src/lib/core/imageBatchLimits.ts` với `source: "rank_config"`, dùng `canonicalizeAllowedModels()` loại bỏ bóng ma `GPT-OSS 120B`, import type `DailyLiveUsage` từ `liveTypes`, và re-export `FormattedQuotaKind`/`classifyMinuteLimit`/`formatUsedMinutes` từ `./limitsFormatting`.
- `[MODIFY]` `src/lib/features/hub/limitsPresenter.test.ts` — Cập nhật `source: "rank_config"`, thêm test custom `image_batch_limits` và lọc bỏ model ID rác.
- `[MODIFY]` `src/lib/features/hub/featuresCatalog.test.ts` — Xác minh `PUBLIC_MODEL_COUNT === 12` (từ `@/lib/core/modelAccess`) và chặn hồi quy `"13+"`, `"Code Mentor"`, `"Cố vấn Code"`, `"sửa mặt nạ"`, `"văn bản sạch"`, `"lô 4 ảnh"` (giữ nguyên `featuresCatalog.ts` ở `393 <= 400` dòng).
- `[MODIFY]` `src/lib/features/image-gen/studioNetworkHelpers.ts` — Truyền `{ cache: "no-store" }` vào `fetch("/api/batch-gen-quota", { cache: "no-store" })` tại `src/lib/features/image-gen/studioNetworkHelpers.ts:248`.
- `[MODIFY]` `src/lib/features/image-gen/studioNetworkHelpers.test.ts` — Xác minh `fetchStudioBatchQuota()` gọi `/api/batch-gen-quota` với `{ cache: "no-store" }`.

#### API Routes (`src/app/api/`)

- `[MODIFY]` `src/app/api/admin/rank-configs/route.ts` — `GET` normalize toàn bộ rank qua `normalizeRankConfig` + header `Cache-Control: no-store`; `PATCH` validate & persist `image_batch_limits` (fail-closed cho `not_whitelisted`, giữ nguyên DB nếu bỏ qua), canonicalize `allowed_models` sau bước kiểm tra đầu vào.
- `[MODIFY]` `src/app/api/admin/rank-configs/route.test.ts` — Cập nhật test `GET` normalized (Loại C) + thêm test `PATCH` cho `image_batch_limits` hợp lệ, thiếu, sai phạm vi (0 DB writes), và `not_whitelisted`.
- `[MODIFY]` `src/app/api/features/limits/route.ts` — Gọi `getAllRankConfigs({ bypassCache: true })` và trả `Cache-Control: no-store`.
- `[MODIFY]` `src/app/api/features/limits/route.test.ts` — Xác minh `{ bypassCache: true }`, `source: "rank_config"`, và phản ánh đúng `image_batch_limits`.
- `[MODIFY]` `src/app/api/batch-gen-quota/route.ts` — Bổ sung `export const runtime = "nodejs"`, `export const dynamic = "force-dynamic"`, header `Cache-Control: no-store`, và đọc `image_batch_limits` theo rank từ `getRankConfig(rank)` + `resolveRankImageBatchLimits()` (fail-closed `not_whitelisted` khi thiếu profile/không hợp lệ).
- `[MODIFY]` `src/app/api/batch-gen-quota/route.test.ts` — Cập nhật mock `@/lib/core/limits` và thêm test xác minh hạn mức động từ Admin + `Cache-Control: no-store`.
- `[MODIFY]` `src/app/api/generate-image/route.ts` — Thay fallback `profile.rank || "basic"` bằng kiểm tra fail-closed `APPROVED_RANKS.has(profile.rank)`, chỉ gọi `getRankConfig(rank)` khi `effectiveBatchSize > 1`, và truyền `resolveRankImageBatchLimits(rankConfig)` vào `tryClaimBatchGenSlot()` (giữ chặt tổng số dòng `<= 300`).
- `[MODIFY]` `src/app/api/generate-image/route.test.ts` — Cập nhật mock `@/lib/core/limits` và thêm test xác minh fail-closed rank rỗng/lạ và `maxBatchSize` + `quotas` cấu hình từ Admin được thực thi.

#### Admin Panel UI (`src/app/admin/`)

- `[MODIFY]` `src/app/admin/components/RankConfigCard.tsx` — Thêm cụm điều khiển gọn cho `image_batch_limits` (`maxBatchSize` 1–4 + hạn mức ngày cho `2×`, `3×`, `4×` tới `maxBatchSize`, read-only với `not_whitelisted`).
- `[MODIFY]` `src/app/admin/components/RankConfigManager.tsx` — Thêm `cache: "no-store"` khi `GET /api/admin/rank-configs`, canonicalize `allowed_models` khi load & toggle, hỗ trợ cập nhật `image_batch_limits` (tự tạo/cắt khóa quota theo `maxBatchSize`).
- `[MODIFY]` `src/app/admin/components/RankConfigManager.test.tsx` — Xác minh `cache: "no-store"`, hiển thị/chỉnh sửa `image_batch_limits`, và canonical toggle `allowed_models`.

#### `/features` UI, Interactive Visuals & CSS (`src/app/features/` & `src/app/styles/`)

- `[MODIFY]` `src/app/styles/features-landing.css` — Nền obsidian `#090b11`, dot-matrix `24px × 24px` + vignette mềm, ánh sáng indigo/cobalt thống nhất, bề mặt kính tối `#111522`–`#161b2b`, xóa `.features-grid-bg`, 5 `.features-aurora-*` cũ, `.features-float-*`, `.features-scan-line`; thêm `.features-interactive-hover` bọc trong `@media (hover: hover) and (pointer: fine)` và `prefers-reduced-motion: reduce`.
- `[MODIFY]` `src/app/features/page.tsx` — Gắn cấu trúc nền chấm bi obsidian toàn trang (`relative` + backdrop layer) bao phủ cả hai tab.
- `[MODIFY]` `src/app/features/hub/components/FeaturesHubPage.tsx` — Bỏ lớp đục `bg-(--bg)` tại `src/app/features/hub/components/FeaturesHubPage.tsx:62` (chuyển sang `relative z-10 min-h-dvh w-full text-(--text)`) để lớp nền dot-matrix từ `src/app/features/page.tsx:20` hiển thị xuyên suốt cả Overview lẫn Rank Limits, đồng bộ polish nút/glass surfaces.
- `[MODIFY]` `src/app/features/hub/components/OpeningHeroStage.tsx` — Dọn sạch stage trung tâm (router 1 prompt → 3 nhánh chỉ sáng nhánh được chọn, bỏ `Google Docs -> 3 dots`), dùng ảnh thật `/styles/style_cinematic.webp` cho widget Image Studio 8K, import `PUBLIC_MODEL_COUNT` (= 12) từ `@/lib/core/modelAccess`, bỏ `.features-float-*`.
- `[MODIFY]` `src/app/features/hub/components/FeatureHeroSection.tsx` — Dùng `FeatureHeroVisual` từ `./FeatureHeroVisuals`, đổi aurora sang `.features-aurora-cobalt`, rút gọn transition sang `DURATION.FAST` + `EASE.OUT_STRONG`, sửa `transition-[background-color,border-color,transform] duration-150 ease-out`.
- `[NEW]` `src/app/features/hub/components/visuals/ChatAndLiveVisuals.tsx` — Visuals tương tác: `AutoRouterVisual` (4 kịch bản thật + 4 nhánh SVG), `MultiModelVisual` (nội dung thật + nút `<button aria-pressed>` chọn winner), `GoogleDocsVisual` (3 nguồn đồng nhất + 3 nhánh SVG hội tụ), `LiveDuplexVisual` (1 orb êm, bỏ double pulse), `LiveVisionVisual` (khung màn hình thật, bỏ scan-line `112px`, chọn Voice Gems thật), `LiveGemsVisual` (5 Voice Gems đúng DB + khối RAG tool tách riêng).
- `[NEW]` `src/app/features/hub/components/visuals/StudioAndNovelVisuals.tsx` — Visuals tương tác: `ImageCompareVisual` (ảnh thật `style_cinematic.webp` Before sketch/grayscale vs After 8K + nhãn "Tối đa 4 ảnh/lượt"), `ImageInpaintVisual` (ảnh thật + vùng mask + chuyển đổi `v1/v2/v3` tương tác), `ImageRgbaVisual` (chủ thể trên nền ca-rô + cây layer SVG), `NovelEditorVisual` (trích đoạn bản thảo thật + thẻ Codex + đếm từ), `NovelCodexVisual` (thẻ Codex + Plot Matrix có nhãn Hồi/Cảnh rõ), `NovelPromptStudioVisual` (luồng `Codex → Prompt Studio (37 actions) → Draft` có mũi tên nối), `NovelExportVisual`.
- `[NEW]` `src/app/features/hub/components/visuals/WorkspaceAndSecurityVisuals.tsx` — Visuals tương tác: `DictationSmartVisual`, `DictationEverywhereVisual` (mô tả riêng cho từng đích `Chat`/`Novelcrafter`/`Image Studio`), `GemsVersionsVisual` (`v1→v2→v3` của CÙNG 1 Gem có thể bấm xem ghi chú sửa đổi), `PersonaTonesVisual` (3 `<button aria-pressed>` đổi câu mẫu trực tiếp bên dưới), và 4 sơ đồ luồng sạch (`ProjectsRagVisual`, `SecurityAesVisual`, `SecurityTokenVisual`, `SecurityByokVisual`) không lặp `descKey`.
- `[MODIFY]` `src/app/features/hub/components/FeatureHeroVisuals.tsx` — Thu gọn thành dispatcher mỏng xuất `FeatureHeroVisual` điều phối 3 module visuals (`<= 80` dòng).
- `[DELETE]` `src/app/features/hub/components/FeatureHeroVisualsSecondary.tsx` — Hợp nhất vào 3 module trong `visuals/` và dispatcher `FeatureHeroVisuals.tsx`.
- `[MODIFY]` `src/app/features/hub/components/FeatureLimitsTab.tsx` — Đổi import `classifyMinuteLimit`/`formatUsedMinutes` sang `@/lib/features/hub/limitsFormatting` (cắt rò rỉ bắc cầu `*.server`), tôn trọng `r.features.live_voice` (khóa Dictation/Live 1/Duplex VÀ `live_video` khi `false` khớp `src/lib/features/live/liveQuota.server.ts:120-124`, thêm dòng trạng thái `Live Voice`), tự refetch khi `window` `focus` / `document` `visibilitychange` (có throttle `>= 2s` + cleanup listener), và thêm nút Làm mới.
- `[MODIFY]` `src/app/features/hub/components/FeaturesHubPage.test.tsx` — Mở rộng test cho các visual tương tác, số lượng 12 Model, 5 Voice Gems chuẩn, `live_voice: false`, và focus/refresh refetch.

#### Translations & Living Documentation

- `[MODIFY]` `src/lib/utils/translations/vi.ts` — Viết lại tiếng Việt tự nhiên cho toàn bộ `/features` + thêm khóa mới cho visuals tương tác, Admin Image Batch Limits, và Limits Tab refresh/Live Voice status.
- `[MODIFY]` `src/lib/utils/translations/en.ts` — Đồng bộ 1:1 khóa mới và sửa các sai sót thực tế (12 Models, 60s Dictation / ≤30m Live token TTL, 5 Voice Gems chuẩn, Up to 4 images/batch, BYOK mở khóa cả Live & NB3/8K/PNG/RGBA).
- `[MODIFY]` `docs/database-schema.md` — Cập nhật sơ đồ ERD & bảng chi tiết `rank_configs` với cột `image_batch_limits`.
- `[MODIFY]` `docs/contracts.md` — Cập nhật interface `RankConfig` và `DynamicFeaturesLimitsResponse` (`imageBatchLimits.source: "rank_config"`).
- `[MODIFY]` `docs/security.md` — Ghi chú mở rộng `rank_configs.image_batch_limits` (giữ nguyên RLS read-only cho authenticated, admin mutation validate fail-closed).
- `[MODIFY]` `docs/CHANGELOG.md` — Thêm mục phát hành ngắn gọn (kiểm soát dung lượng `< 35,000` bytes).

---

### 6. Caller-First Design Sketch

#### 6.0 SQL Migration Contract (`supabase/migrations/20261219220000_rank_configs_image_batch_limits.sql`)

```sql
BEGIN;

ALTER TABLE public.rank_configs
  ADD COLUMN IF NOT EXISTS image_batch_limits JSONB NOT NULL
  DEFAULT '{"maxBatchSize": 1, "quotas": {}}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'rank_configs_image_batch_limits_check'
  ) THEN
    ALTER TABLE public.rank_configs
      ADD CONSTRAINT rank_configs_image_batch_limits_check
      CHECK (
        jsonb_typeof(image_batch_limits) = 'object'
        AND (image_batch_limits ->> 'maxBatchSize') ~ '^[1-4]$'
        AND jsonb_typeof(image_batch_limits -> 'quotas') = 'object'
      );
  END IF;
END $$;

UPDATE public.rank_configs
SET image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb, updated_at = now()
WHERE rank = 'not_whitelisted';

UPDATE public.rank_configs
SET image_batch_limits = '{"maxBatchSize": 2, "quotas": {"2": 10}}'::jsonb, updated_at = now()
WHERE rank = 'basic' AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb;

UPDATE public.rank_configs
SET image_batch_limits = '{"maxBatchSize": 3, "quotas": {"2": 10, "3": 10}}'::jsonb, updated_at = now()
WHERE rank = 'pro' AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb;

UPDATE public.rank_configs
SET image_batch_limits = '{"maxBatchSize": 4, "quotas": {"2": 999, "3": 999, "4": 999}}'::jsonb, updated_at = now()
WHERE rank = 'admin' AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb;

COMMIT;
```

- **Idempotency & Safety Invariants**: Cột `NOT NULL` có `DEFAULT` tường minh tránh lỗi trên bảng sẵn có; `CHECK` dùng regex `(image_batch_limits ->> 'maxBatchSize') ~ '^[1-4]$'` không ném cast error dù thứ tự đánh giá `AND` thay đổi; `UPDATE` seed cho `basic`/`pro`/`admin` có guard `AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb` nên chạy lại không ghi đè cấu hình Admin đã chỉnh.

#### 6.1 Pure Image Batch Limits Contract (`src/lib/core/imageBatchLimits.ts`)

```ts
export const MIN_IMAGE_BATCH_SIZE = 1;
export const MAX_IMAGE_BATCH_SIZE = 4;
export const MAX_IMAGE_BATCH_QUOTA = 9999;

export interface BatchGenLimitConfig {
  maxBatchSize: number;
  quotas: Record<number, number>;
}

export const DEFAULT_IMAGE_BATCH_LIMITS: Record<string, BatchGenLimitConfig> = {
  not_whitelisted: { maxBatchSize: 1, quotas: {} },
  basic: { maxBatchSize: 2, quotas: { 2: 10 } },
  pro: { maxBatchSize: 3, quotas: { 2: 10, 3: 10 } },
  admin: { maxBatchSize: 4, quotas: { 2: 999, 3: 999, 4: 999 } },
};

export function normalizeImageBatchLimits(raw: unknown, rank: string): BatchGenLimitConfig;
export function parseStrictImageBatchLimits(
  raw: unknown
): { ok: true; value: BatchGenLimitConfig } | { ok: false; error: string };
```

- **Security Invariant**: `not_whitelisted` và mọi rank lạ luôn fail-closed về `{ maxBatchSize: 1, quotas: {} }`. `parseStrictImageBatchLimits()` từ chối mọi non-object, mảng, số thập phân, khóa ngoài `2..maxBatchSize`, giá trị `< 0` hoặc `> 9999`, và các khóa prototype (`__proto__`, `constructor`) bằng `Object.keys()` + regex `/^[2-4]$/`.

#### 6.2 Canonical Model Allowlist & Public Model Count (`src/lib/core/modelAccess.ts`)

```ts
export const PUBLIC_MODEL_COUNT: number; // SELECTABLE_MODELS.filter((m) => !isStrataLocalModel(m.id)).length (= 12)
export function canonicalizeAllowedModels(rawIds: readonly unknown[]): string[];
```

- **Security Invariant**: Chỉ giữ các ID thỏa `isSelectableChatModelId(item)` hoặc có khóa riêng `Object.hasOwn(MODEL_ALIASES, item)` ánh xạ tới một ID thỏa `isSelectableChatModelId(mapped)`. Loại bỏ hoàn toàn chuỗi lạ/hết hạn mà KHÔNG gọi `normalizeModelForApi()` để tránh fallback ngầm về `DEFAULT_MODEL` (`openai/gpt-oss-120b`). Đặt `PUBLIC_MODEL_COUNT` ở đây giữ `featuresCatalog.ts` nguyên `393 <= 400` dòng.

#### 6.3 Rank Configs Cache Bypass & Resolution (`src/lib/core/rankConfigs.ts`)

```ts
export interface RankConfigFetchOptions {
  bypassCache?: boolean;
}

export function resolveRankImageBatchLimits(config: RankConfig): BatchGenLimitConfig;
export async function getRankConfigs(
  options?: RankConfigFetchOptions
): Promise<Map<string, RankConfig>>;
export async function getAllRankConfigs(options?: RankConfigFetchOptions): Promise<RankConfig[]>;
export async function getRankConfig(
  rank: string,
  options?: RankConfigFetchOptions
): Promise<RankConfig>;
```

- Khi `bypassCache: true`: bỏ qua `redis.get`, đọc thẳng Supabase `rank_configs`, normalize toàn bộ bằng `normalizeRankConfig()`, và best-effort ghi lại Redis (`setex`) để làm mới cache chung.

#### 6.4 Dynamic Batch Enforcement (`src/lib/core/batchGenQuota.ts`, `batch-gen-quota`, `generate-image`)

```ts
export async function tryClaimBatchGenSlot(
  userId: string,
  rank: string,
  batchSize: number,
  limitConfigOverride?: BatchGenLimitConfig
): Promise<BatchGenClaimResult>;
```

- Nếu `!APPROVED_RANKS.has(rank)` (hoặc `rank === "not_whitelisted"`): bỏ qua `limitConfigOverride`, luôn áp `{ maxBatchSize: 1, quotas: {} }` (fail-closed).
- Nếu `quota <= 0`: trả ngay `{ claimed: false, code: "BATCH_GEN_LIMIT_EXCEEDED", reason: "Daily batch generation limit reached" }` mà không ghi Redis.
- `GET /api/batch-gen-quota`: khai báo `export const runtime = "nodejs"; export const dynamic = "force-dynamic";`, đặt `Cache-Control: no-store`, đọc `resolveRankImageBatchLimits(await getRankConfig(rank))` cho rank đã duyệt (`src/lib/features/image-gen/studioNetworkHelpers.ts:248` truyền `{ cache: "no-store" }`).
- `POST /api/generate-image`: kiểm tra fail-closed `if (!APPROVED_RANKS.has(profile.rank)) throw new AppError("Access pending approval", 403, "ACCESS_PENDING");` (bỏ `profile.rank || "basic"`), chỉ gọi `getRankConfig(rank)` khi `effectiveBatchSize > 1`, và truyền `resolveRankImageBatchLimits(rankConfig)` vào kiểm tra `maxBatchSize` + `tryClaimBatchGenSlot()`.

#### 6.5 Admin Rank Configs `PATCH` Validation & Round-Trip Contract (`src/app/api/admin/rank-configs/route.ts`)

- **Validation Order (Phase 1 — 0 DB writes on error)**:
  1. Kiểm tra cấu trúc cơ bản (`rank`, `daily_message_limit`, `max_file_size_mb`, `allowed_models`, `features`, `LIVE_MINUTE_FIELDS`).
  2. Nếu `config.image_batch_limits !== undefined`: gọi `parseStrictImageBatchLimits(config.image_batch_limits)` (lỗi → `throw new ValidationError(...)`). Nếu `undefined`: bỏ qua trường này khỏi `payload` cập nhật để bảo toàn giá trị DB hiện tại.
  3. **Fail-Closed `not_whitelisted` Round-Trip**:
     - Kiểm tra `allowed_models` không rỗng (`Array.isArray(config.allowed_models) && config.allowed_models.length > 0`, kể cả chứa chuỗi rác) **TRƯỚC** khi gọi `canonicalizeAllowedModels()` → từ chối `400`.
     - Chấp nhận `image_batch_limits` là `undefined` HOẶC `{ maxBatchSize: 1, quotas: {} }` (bắt buộc để `src/app/admin/components/RankConfigManager.tsx:85` gửi toàn bộ `editedConfigs` đã chuẩn hóa từ `GET` mà không lỗi `400`). Từ chối mọi `image_batch_limits` khác (`maxBatchSize !== 1 || Object.keys(quotas).length > 0`) → `400` + `0 DB writes`.
  4. Chỉ sau khi toàn bộ Phase 1 đạt mới gán `allowed_models: canonicalizeAllowedModels(config.allowed_models ?? [])` vào `payload` ghi DB.

#### 6.6 FeatureLimitsTab Live Voice, Pure Formatting & Auto-Refresh Contract

- **Zero Transitive `*.server` Import**: `FeatureLimitsTab.tsx` chỉ import `classifyMinuteLimit` và `formatUsedMinutes` từ module thuần mới `src/lib/features/hub/limitsFormatting.ts` (không import `limitsPresenter.ts`). `limitsPresenter.ts` import `normalizeImageBatchLimits` từ `src/lib/core/imageBatchLimits.ts` (không import `resolveRankImageBatchLimits` từ `rankConfigs.ts`).
- Khi `!r.features.live_voice`:
  - Trên thẻ rank: hiển thị dòng `Live Voice` = Khóa (`Lock`), đồng thời 3 dòng `Smart Dictation`, `Vikini Live 1`, `Live Duplex 1` VÀ dòng `Live Camera & Screen Share` (`r.features.live_voice && r.features.live_video`) đều hiển thị trạng thái Khóa để khớp tuyệt đối `src/lib/features/live/liveQuota.server.ts:120-124`.
  - Trên thanh telemetry đầu trang (khi `!hasByok`): truyền `0` phút cho cả 3 chế độ nếu `!currentRankConfig.features.live_voice` để đồng bộ với `src/lib/features/live/liveQuota.server.ts:120`.
- Auto-refetch: Lắng nghe `window` `"focus"` và `document` `"visibilitychange"` (`document.visibilityState === "visible"`), cleanup listener khi unmount, chỉ gọi lại khi đã qua `>= 2000ms` từ lần tải thành công gần nhất và không có request đang chạy; hỗ trợ refresh nền (`silent: true`) không xóa UI thành Skeleton, cộng nút Làm mới thủ công có trạng thái đang tải.

---

### 7. Các Bước Thực Hiện Tuần Tự

#### Giai đoạn A — Migration SQL & Core Sync Layer

- [x] **A1.** Tạo `supabase/migrations/20261219220000_rank_configs_image_batch_limits.sql` theo đúng mục `6.0` (`DEFAULT '{"maxBatchSize": 1, "quotas": {}}'::jsonb`, khối `DO $$` thêm `CHECK` dùng `(image_batch_limits ->> 'maxBatchSize') ~ '^[1-4]$'`, seed có điều kiện guard idempotent cho `basic`/`pro`/`admin` và fail-closed `not_whitelisted` trong `BEGIN; ... COMMIT;`).
- [x] **A2.** Áp dụng migration tự động lên remote Supabase (`npx supabase migration list` → `npx supabase db push --dry-run` → `npx supabase db push`, hoặc fallback `db query --linked -f ...` + `migration repair --status applied 20261219220000 --linked` nếu gặp `DbPushMissingLocalError`) và xác minh bằng SQL truy vấn `information_schema.columns`, `pg_constraint`, và `SELECT rank, image_batch_limits FROM public.rank_configs ORDER BY rank;`.
- [x] **A3.** Cập nhật `src/types/database.types.ts` bổ sung `image_batch_limits` vào bảng `rank_configs`.
- [x] **A4.** Tạo `src/lib/core/imageBatchLimits.ts` và co-located test `src/lib/core/imageBatchLimits.test.ts`.
- [x] **A5.** Bổ sung `canonicalizeAllowedModels()` và `PUBLIC_MODEL_COUNT` vào `src/lib/core/modelAccess.ts` và cập nhật `src/lib/core/modelAccess.test.ts`.
- [x] **A6.** Cập nhật `src/lib/core/batchGenQuota.ts`, `src/lib/core/rankConfigs.ts`, `src/lib/core/limits.ts` cùng 3 tệp test `batchGenQuota.test.ts`, `rankConfigs.test.ts`, `limits.test.ts`.
- [x] **A7.** Tạo `src/lib/features/hub/limitsFormatting.ts` + `limitsFormatting.test.ts`; cập nhật `src/lib/features/live/liveTypes.ts`, `src/lib/features/live/liveQuota.server.ts`, `src/lib/features/hub/limitsPresenter.ts` (dùng `normalizeImageBatchLimits` từ `imageBatchLimits.ts`, re-export từ `limitsFormatting.ts`), và `src/lib/features/hub/limitsPresenter.test.ts`.

#### Giai đoạn B — API Routes & Admin Panel Sync

- [x] **B1.** Cập nhật `src/app/api/admin/rank-configs/route.ts` theo mục `6.5` (`GET` normalize mọi rank + `Cache-Control: no-store`; `PATCH` chấp nhận `{ maxBatchSize: 1, quotas: {} }` round-trip cho `not_whitelisted`, kiểm tra `not_whitelisted.allowed_models` không rỗng TRƯỚC `canonicalizeAllowedModels()`, validate `image_batch_limits` ở Phase 1) và `src/app/api/admin/rank-configs/route.test.ts`.
- [x] **B2.** Cập nhật `src/app/api/features/limits/route.ts` (`getAllRankConfigs({ bypassCache: true })` + `Cache-Control: no-store`) và `src/app/api/features/limits/route.test.ts`.
- [x] **B3.** Cập nhật `src/app/api/batch-gen-quota/route.ts` (`runtime`/`dynamic`/`Cache-Control: no-store` + `getRankConfig`) + `route.test.ts`, `src/lib/features/image-gen/studioNetworkHelpers.ts` (`{ cache: "no-store" }`) + `studioNetworkHelpers.test.ts`, và `src/app/api/generate-image/route.ts` (fail-closed `APPROVED_RANKS.has(profile.rank)`, chỉ gọi `getRankConfig(rank)` khi `effectiveBatchSize > 1`, giữ `<= 300` dòng) + `route.test.ts`.
- [x] **B4.** Cập nhật `src/app/admin/components/RankConfigCard.tsx`, `src/app/admin/components/RankConfigManager.tsx`, và `src/app/admin/components/RankConfigManager.test.tsx`.

#### Giai đoạn C — `/features` Background Overhaul, Interactive Visuals, Animations & Bilingual Rewrite

- [x] **C1.** Cập nhật `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts` (viết lại toàn bộ tiếng Việt tự nhiên cho `/features`, sửa 5 sai sót thực tế, thêm khóa cho visuals tương tác, Admin Image Batch Limits, và Limits Tab refresh/Live Voice).
- [x] **C2.** Cập nhật `src/lib/features/hub/featuresCatalog.test.ts` (import `PUBLIC_MODEL_COUNT` từ `@/lib/core/modelAccess`, xác minh `=== 12` và chặn hồi quy copy sai; giữ nguyên `featuresCatalog.ts` ở `393 <= 400` dòng).
- [x] **C3.** Đại tu `src/app/styles/features-landing.css` (obsidian `#090b11`, full-page dot-matrix `24px × 24px` + vignette, unified cobalt ambient glow, xóa float/scan-line/5 aurora cũ, thêm `@media (hover: hover) and (pointer: fine)` và `prefers-reduced-motion: reduce`), cập nhật `src/app/features/page.tsx` và `src/app/features/hub/components/FeaturesHubPage.tsx` (bỏ `bg-(--bg)` khỏi dòng 62, dùng `relative z-10`).
- [x] **C4.** Tạo 3 module visuals tương tác trong `src/app/features/hub/components/visuals/` (`ChatAndLiveVisuals.tsx`, `StudioAndNovelVisuals.tsx`, `WorkspaceAndSecurityVisuals.tsx`), thu gọn `FeatureHeroVisuals.tsx` thành dispatcher mỏng, xóa `FeatureHeroVisualsSecondary.tsx`, và cập nhật `OpeningHeroStage.tsx` + `FeatureHeroSection.tsx`.
- [x] **C5.** Cập nhật `src/app/features/hub/components/FeatureLimitsTab.tsx` (đổi import sang `limitsFormatting.ts`, tôn trọng `live_voice: false` khóa cả Dictation/Live 1/Duplex lẫn `live_video`, thêm dòng trạng thái Live Voice, auto-refetch theo `focus`/`visibilitychange` + cleanup listener + nút Làm mới) và mở rộng `FeaturesHubPage.test.tsx`.

#### Giai đoạn D — Tài Liệu, Kiểm Thử & Visual QA

- [x] **D1.** Cập nhật `docs/database-schema.md`, `docs/contracts.md`, `docs/security.md`, và `docs/CHANGELOG.md` (giữ `CHANGELOG.md < 35,000` bytes).
- [x] **D2.** Chạy đầy đủ Verification Gate (`npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`) và Playwright Visual QA qua `node scripts/visual-qa-runner.mjs` kiểm tra ảnh chụp thực tế Desktop (`1440×900`) & Mobile (`375×812`) cho `/features`, `/features?tab=limits` (kiểm từng PNG bằng `read_file`).

---

### 8. Test Contract & Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Test Contract (Inputs, Outputs, Boundary & Failure Modes)

| Test ID        | Target Module                                                           | Input / Scenario                                                                                                                                                                                     | Expected Output / Behavior                                                                                                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-IBL-01`    | `imageBatchLimits.ts`                                                   | `parseStrictImageBatchLimits({ maxBatchSize: 3, quotas: { 2: 15, 3: 5 } })`                                                                                                                          | `{ ok: true, value: { maxBatchSize: 3, quotas: { 2: 15, 3: 5 } } }`                                                                                                                                                                                                                                        |
| `TC-IBL-NP`    | `imageBatchLimits.ts`                                                   | `maxBatchSize: 0 \| 5 \| 2.5`, `quotas: []`, `quotas: { 4: 10 }` khi `maxBatchSize: 2`, `quotas: { 2: -1 \| 10000 }`, `null`                                                                         | `{ ok: false, error: ... }` — từ chối toàn bộ                                                                                                                                                                                                                                                              |
| `TC-MA-CANON`  | `modelAccess.ts`                                                        | `canonicalizeAllowedModels(["gemini-2.5-flash", "unknown-stale-id", "toString", "gemini-4-argon", "gemini-4-neon"])`                                                                                 | `["gemini-3.5-flash-lite", "gemini-4-neon"]` (khử trùng, không chứa `openai/gpt-oss-120b`)                                                                                                                                                                                                                 |
| `TC-RC-BYPASS` | `rankConfigs.ts`                                                        | `getAllRankConfigs({ bypassCache: true })` khi Redis đang chứa bản cũ                                                                                                                                | Bỏ qua `redis.get`, đọc Supabase, trả bản mới nhất kèm `image_batch_limits` chuẩn hóa                                                                                                                                                                                                                      |
| `TC-BGQ-OVR`   | `batchGenQuota.ts`                                                      | `tryClaimBatchGenSlot("u", "basic", 3, { maxBatchSize: 3, quotas: { 2: 5, 3: 0 } })`                                                                                                                 | Trả `BATCH_GEN_LIMIT_EXCEEDED` cho `quota: 0` không gọi Redis `incr`; `not_whitelisted` luôn `BATCH_SIZE_EXCEEDS_RANK` dù truyền override                                                                                                                                                                  |
| `TC-ADM-PATCH` | `api/admin/rank-configs`                                                | `PATCH` có `image_batch_limits` hợp lệ / bỏ qua / sai phạm vi; `not_whitelisted` round-trip `{ maxBatchSize: 1, quotas: {} }` vs `maxBatchSize: 2` vs `allowed_models: ["stale-garbage"]`            | Hợp lệ & `not_whitelisted` round-trip `{ maxBatchSize: 1, quotas: {} }` → `200` + persist + invalidate cache; bỏ qua → giữ nguyên DB; sai phạm vi / `not_whitelisted` có `maxBatchSize !== 1` hoặc `allowed_models` không rỗng (trước canonicalize) → `400` + **0 DB writes**                              |
| `TC-LIM-SYNC`  | `api/features/limits` + `limitsPresenter.ts`                            | `rank_configs` có `image_batch_limits` tùy chỉnh & `allowed_models: ["gemini-4-hydrogen", "stale-deleted-id"]`                                                                                       | Gọi `getAllRankConfigs({ bypassCache: true })`, trả `source: "rank_config"`, `allowedModels` chỉ có `gemini-4-hydrogen` (không có bóng ma `GPT-OSS 120B`)                                                                                                                                                  |
| `TC-BGQ-API`   | `api/batch-gen-quota`, `studioNetworkHelpers.ts` & `api/generate-image` | Admin nâng `basic` lên `maxBatchSize: 3, quotas: { 2: 15, 3: 4 }`; `profile.rank = ""` hoặc `"unknown"`                                                                                              | `GET /api/batch-gen-quota` trả `Cache-Control: no-store`, `maxBatchSize: 3, quotas["3"].limit === 4`; `fetchStudioBatchQuota` gửi `{ cache: "no-store" }`; `POST /api/generate-image` trả `403 ACCESS_PENDING` cho rank rỗng/lạ và truyền override vào `tryClaimBatchGenSlot` khi `effectiveBatchSize > 1` |
| `TC-HUB-INT`   | `FeaturesHubPage.test.tsx` & `limitsFormatting.test.ts`                 | Bấm từng nút kịch bản `AutoRouterVisual`, chọn winner `MultiModelVisual`, đổi phiên bản `GemsVersionsVisual`, đổi tone `PersonaTonesVisual`, tab Limits với `live_voice: false` & `live_video: true` | Cập nhật `aria-pressed` & UI phản hồi đúng; không có `"13+"` / `"Code Mentor"` / `"Strata"`; khi `live_voice: false`, cả Dictation/Live 1/Duplex lẫn `live_video` đều hiển thị Khóa; sự kiện `focus` kích hoạt refetch `/api/features/limits`                                                              |

#### Verification Plan (Wiring Probes & Negative Probes)

1. **Wiring Probes**:
   - `npx vitest run src/lib/core/imageBatchLimits.test.ts src/lib/core/modelAccess.test.ts src/lib/core/rankConfigs.test.ts src/lib/core/batchGenQuota.test.ts src/lib/core/limits.test.ts --reporter=dot`
   - `npx vitest run src/lib/features/hub/limitsFormatting.test.ts src/lib/features/hub/limitsPresenter.test.ts src/lib/features/hub/featuresCatalog.test.ts src/lib/features/image-gen/studioNetworkHelpers.test.ts src/app/api/admin/rank-configs/route.test.ts src/app/api/features/limits/route.test.ts src/app/api/batch-gen-quota/route.test.ts src/app/api/generate-image/route.test.ts --reporter=dot`
   - `npx vitest run src/app/admin/components/RankConfigManager.test.tsx src/app/features/hub/components/FeaturesHubPage.test.tsx tests/architecture/fitness.test.ts --reporter=dot`
   - SQL Verification trên remote Supabase (`npx supabase db query --linked` kiểm tra `information_schema.columns`, `pg_constraint`, giá trị 4 rank trên `public.rank_configs`, và `npx supabase migration list`).
2. **Negative Probes**:
   - Kiểm tra `tests/architecture/fitness.test.ts` (AF-01..AF-04) + xác nhận đồ thị import client của `FeatureLimitsTab.tsx` / `RankConfigCard.tsx` / `RankConfigManager.tsx` không đi qua `limitsPresenter.ts`, `rankConfigs.ts`, hay `batchGenQuota.ts` (0 chuỗi bắc cầu tới `*.server.*`).
   - Kiểm tra `npm run lint`: xác nhận 0 lỗi `vikini-design/no-raw-tailwind-colors`, `no-legacy-tokens`, `no-sub-12px-text`, `no-uppercase`, `@typescript-eslint/no-explicit-any`.
   - Kiểm tra `npm run type-check`: xác nhận khớp khóa 1:1 giữa `vi.ts` và `en.ts`.
   - Kiểm tra kích thước tệp (`src/app/api/generate-image/route.ts <= 300`, `src/lib/features/hub/featuresCatalog.ts <= 400`, mỗi file visuals `<= 500`, `docs/CHANGELOG.md < 35,000` bytes).
3. **Full Gate & Visual QA**:
   - `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`
   - Chạy Playwright qua `node scripts/visual-qa-runner.mjs --script <path>` chụp PNG Desktop (`1440×900`) & Mobile (`375×812`) cho `/features`, `/features?tab=limits` (và kiểm tra `scrollWidth <= innerWidth` + `axe-core`), sau đó gọi `read_file` duyệt trực tiếp từng ảnh PNG.

---

### 9. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi Ro & Kịch Bản Đối Kháng (Adversarial Timeline)                                                                                                                                                                                                              | Mức Độ     | Biện Pháp Kiểm Soát Kỹ Thuật (Technical Controls)                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1. Rò rỉ ranh giới client ➔ `*.server` (trực tiếp & bắc cầu 3-hop)**: `RankConfigCard.tsx` import `batchGenQuota.ts` hoặc `FeatureLimitsTab.tsx` import `limitsPresenter.ts` ➔ `rankConfigs.ts` ➔ `supabase.server.ts`/`redis.server.ts`.                    | Cao        | Tách `src/lib/core/imageBatchLimits.ts` và `src/lib/features/hub/limitsFormatting.ts` hoàn toàn thuần (0 import `*.server.*` hay `rankConfigs.ts`); `FeatureLimitsTab.tsx` chỉ import `limitsFormatting.ts`; `limitsPresenter.ts` dùng `normalizeImageBatchLimits` từ `imageBatchLimits.ts`; xác minh bằng `tests/architecture/fitness.test.ts` + kiểm đồ thị import. |
| **R2. Lệch schema migration, lỗi `CHECK` cast hoặc ghi đè cấu hình Admin khi chạy lại**: Thiếu `DEFAULT` trên cột `NOT NULL`, `::int` cast error trong `CHECK`, hoặc `DbPushMissingLocalError`.                                                                 | Cao        | Cột `NOT NULL DEFAULT '{"maxBatchSize": 1, "quotas": {}}'::jsonb`, `CHECK` dùng regex `~ '^[1-4]$'`, `UPDATE` seed có guard `AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb`; dùng fallback `db query --linked -f` + `migration repair --status applied` khi gặp `DbPushMissingLocalError` (cấm `--include-all` và `reverted`).                  |
| **R3. Admin nhập payload `image_batch_limits` độc hại, hoặc nút Lưu lỗi `400` khi gửi kèm `not_whitelisted`**: Gửi `maxBatchSize: 99`, `quotas: { "__proto__": 999 }`, `not_whitelisted.allowed_models: ["garbage"]`, hoặc round-trip `not_whitelisted` hợp lệ. | Cao        | Phase 1 validate chặt bằng `parseStrictImageBatchLimits()`, kiểm tra `not_whitelisted.allowed_models` không rỗng TRƯỚC `canonicalizeAllowedModels()`, chấp nhận round-trip `{ maxBatchSize: 1, quotas: {} }` cho `not_whitelisted` và từ chối mọi giá trị khác (0 DB writes) + DB `CHECK` constraint lớp phòng thủ thứ hai.                                           |
| **R4. Vượt trần kích thước tệp (`generate-image/route.ts` hiện 290/300 dòng, `featuresCatalog.ts` hiện 393/400 dòng, `CHANGELOG.md` hiện 33,140/35,000 bytes, `FeatureHeroVisuals.tsx` hiện 445/500 dòng)**.                                                    | Trung bình | Đặt `PUBLIC_MODEL_COUNT` ở `modelAccess.ts` (giữ nguyên `featuresCatalog.ts` ở `393 <= 400`), tách visuals thành 3 module gọn trong `visuals/` (`<= 380` dòng/file), giữ diff `generate-image/route.ts` tối giản (`<= 296` dòng), và giữ mục `CHANGELOG.md` súc tích (`<= 1,100` bytes).                                                                              |
| **R5. Lỗi ESLint `vikini-design/*` khi chỉnh nền dot-matrix hoặc tạo visuals mới** (dùng màu Tailwind thô `bg-indigo-*`, `text-[11px]`, hoặc `uppercase`).                                                                                                      | Trung bình | Đưa toàn bộ màu nền, dot-matrix, cobalt glow vào `src/app/styles/features-landing.css` qua biến CSS; JSX chỉ dùng token `bg-(--*)` / `text-(--*)` / `text-xs` và lớp semantic `.features-*`; kiểm bằng `npm run lint`.                                                                                                                                                |
| **R6. Bão request `/api/features/limits` khi người dùng chuyển cửa sổ liên tục**.                                                                                                                                                                               | Thấp       | Throttle refetch `focus`/`visibilitychange` với khoảng chờ tối thiểu `2,000ms` (`lastFetchedAtRef`) và cờ `inFlightRef`, kết hợp rate limit server `60 req/60s` hiện có tại `src/app/api/features/limits/route.ts:25-28`.                                                                                                                                             |

---

## Audit History

### Audit Run 1

- `[REVIEWER_MODEL: Gemini 4 Neon]`
- **verify-plan.mjs**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `CRITIC_REQUIRED yes` (`src/lib/features/live/liveQuota.server.ts`, `supabase/migrations/20261219220000_rank_configs_image_batch_limits.sql`) `[CMD]`
- **Kiểm tra finding trước đó**: Lượt đánh giá đầu tiên (chưa có finding trước đó).

#### Critic Findings

| #   | Loại             | Mức         | `file:line`                                                               | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ---------------- | ----------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[BLOCKER]` | `src/app/features/hub/components/FeatureLimitsTab.tsx:7`                  | `[SRC]` `src/app/features/hub/components/FeatureLimitsTab.tsx:1,7` (`"use client"`) import `classifyMinuteLimit`/`formatUsedMinutes` từ `src/lib/features/hub/limitsPresenter.ts:7`; tệp này import runtime `resolveTierBLiveLimits` (và kế hoạch thêm `resolveRankImageBatchLimits`) từ `src/lib/core/rankConfigs.ts:4-5`, vốn import `src/lib/core/supabase.server.ts:3` (`@/lib/env` + `SUPABASE_SERVICE_ROLE_KEY`) và `src/lib/core/redis.server.ts:1`; `tests/architecture/architectureRules.ts:96-112` chỉ quét 1-hop trực tiếp nên bỏ lọt rò rỉ bắc cầu 3-hop. | **Rò rỉ ranh giới client ➔ `*.server` theo chuỗi bắc cầu**: Kế hoạch tách `DailyLiveUsage` và `imageBatchLimits.ts` để tránh AF-02 nhưng vẫn để `limitsPresenter.ts` import runtime từ `rankConfigs.ts` trong khi client component `FeatureLimitsTab.tsx` import `limitsPresenter.ts`. Cần tách `classifyMinuteLimit`/`formatUsedMinutes` sang module thuần client-safe (ví dụ `src/lib/features/hub/limitsFormatting.ts`) để `FeatureLimitsTab.tsx` không bao giờ import `limitsPresenter.ts`, đồng thời cho `limitsPresenter.ts` dùng `normalizeImageBatchLimits` từ `src/lib/core/imageBatchLimits.ts`.                                               |
| 2   | `DEFECT`         | `[MAJOR]`   | `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:7-40` | `[SRC]` `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:7-40`; `[ADV]` `ALTER TABLE public.rank_configs ADD COLUMN IF NOT EXISTS image_batch_limits JSONB NOT NULL` thiếu `DEFAULT` sẽ lỗi ngay trên bảng đang có dữ liệu; toán tử `AND` trong PostgreSQL `CHECK` không đảm bảo short-circuit trái-sang-phải nếu ép kiểu `::int`; `UPDATE` không điều kiện sẽ ghi đè cấu hình Admin đã chỉnh nếu chạy lại migration.                                                                                                                              | **Hợp đồng SQL Migration chưa đủ chặt & chưa an toàn khi chạy lại**: Phần 6 chưa chỉ rõ `DEFAULT '{"maxBatchSize": 1, "quotas": {}}'::jsonb` cho cột `NOT NULL`, chưa ghi biểu thức `CHECK` an toàn kiểu `(image_batch_limits ->> 'maxBatchSize') ~ '^[1-4]$'` (tránh runtime cast error), và chưa có điều kiện guard `AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb` cho bước seed `basic`/`pro`/`admin`.                                                                                                                                                                                                                         |
| 3   | `DEFECT`         | `[MAJOR]`   | `src/app/api/batch-gen-quota/route.ts:1-25`                               | `[SRC]` `src/app/api/batch-gen-quota/route.ts:1-63` thiếu `export const runtime = "nodejs"`, thiếu `export const dynamic = "force-dynamic"`, thiếu `Cache-Control: no-store`; `[SRC]` `src/lib/features/image-gen/studioNetworkHelpers.ts:248` gọi `fetch("/api/batch-gen-quota")` không có `{ cache: "no-store" }` (và bị sót trong bảng Blast-Radius); `[SRC]` `src/app/api/generate-image/route.ts:137` fallback `profile.rank \|\| "basic"` thay vì fail-closed.                                                                                                  | **Lỗ hổng đồng bộ cache `/api/batch-gen-quota` & fail-closed tại `generate-image`**: Sau khi Admin sửa `image_batch_limits`, Image Studio gọi `/api/batch-gen-quota` có thể nhận response cache cũ từ Next.js/trình duyệt; `generate-image/route.ts:137` fallback rank rỗng/lạ về `"basic"` thay vì kiểm tra `APPROVED_RANKS.has(profile.rank)`. Cần bổ sung `runtime`/`dynamic`/`Cache-Control: no-store` cho `/api/batch-gen-quota`, thêm `{ cache: "no-store" }` tại `studioNetworkHelpers.ts:248` (và đưa vào Blast-Radius), và enforce fail-closed rank + chỉ gọi `getRankConfig(rank)` khi `effectiveBatchSize > 1` tại `generate-image/route.ts`. |
| 4   | `DEFECT`         | `[MAJOR]`   | `src/lib/features/hub/featuresCatalog.ts:390-393`                         | `[CMD]` `src/lib/features/hub/featuresCatalog.ts` hiện có `393` dòng (sát trần `400` dòng của `src/lib/`); `[SRC]` `src/app/features/hub/components/FeaturesHubPage.tsx:62` đặt lớp đục `bg-(--bg)` sẽ che hoàn toàn lớp nền dot-matrix của `src/app/features/page.tsx:20`; `[SRC]` `src/app/features/hub/components/FeatureLimitsTab.tsx:295` render `r.features.live_video` độc lập với `r.features.live_voice`, lệch server `src/lib/features/live/liveQuota.server.ts:120-124`.                                                                                   | **Nguy cơ vượt trần `<= 400` dòng, che khuất nền dot-matrix & lệch hiển thị `live_video`**: Kế hoạch chưa kiểm soát trần `400` dòng cho `featuresCatalog.ts` (nên đặt `PUBLIC_MODEL_COUNT` tại `modelRegistry.ts` hoặc kiểm sát `<= 400` dòng), chưa chỉ rõ bỏ `bg-(--bg)` khỏi `FeaturesHubPage.tsx:62` (đổi sang `relative z-10`), và chưa khóa hiển thị `live_video` khi `!r.features.live_voice` để khớp tuyệt đối `assertLiveFeatureAccess`.                                                                                                                                                                                                        |
| 5   | `DEFECT`         | `[MAJOR]`   | `src/app/admin/components/RankConfigManager.tsx:85`                       | `[SRC]` `src/app/admin/components/RankConfigManager.tsx:85` gửi toàn bộ `editedConfigs` (gồm cả `not_whitelisted` đã chuẩn hóa có `image_batch_limits: { maxBatchSize: 1, quotas: {} }`) lên `PATCH /api/admin/rank-configs`; `[SRC]` `src/app/api/admin/rank-configs/route.ts:172-200`.                                                                                                                                                                                                                                                                              | **Thiếu hợp đồng round-trip `PATCH` cho `not_whitelisted` & thứ tự validate `allowed_models`**: Kế hoạch cần nêu rõ `PATCH` chấp nhận `image_batch_limits: { maxBatchSize: 1, quotas: {} }` (hoặc `undefined`) cho `not_whitelisted` để nút Lưu Admin không lỗi `400`, chỉ từ chối khi `maxBatchSize !== 1 \|\| Object.keys(quotas).length > 0`; đồng thời kiểm tra từ chối `allowed_models` không rỗng của `not_whitelisted` (kể cả chứa chuỗi rác) TRƯỚC khi gọi `canonicalizeAllowedModels()` và bổ sung test round-trip trong `TC-ADM-PATCH`.                                                                                                        |
| 6   | `RISK_DISMISSED` | `N/A`       | `src/app/api/generate-image/route.ts:166-186`                             | `[SRC]` `src/app/api/generate-image/route.ts:1-290` (290 dòng, chừa 10 dòng so với trần 300; dòng 174 `if (!hasByokKey && effectiveBatchSize > 1)` giữ nguyên cơ chế BYOK bypass quota ngày).                                                                                                                                                                                                                                                                                                                                                                         | **Trần 300 dòng & bảo toàn BYOK bypass ở `generate-image`**: Chênh lệch chỉ `<= +4` dòng (dưới 300 dòng) và nhánh BYOK tại dòng 174 không bị ảnh hưởng.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 7   | `RISK_DISMISSED` | `N/A`       | `src/lib/core/modelRegistry.ts:54-248`                                    | `[SRC]` `src/lib/core/modelRegistry.ts:54-248` (13 mục, trừ `STRATA_LOCAL` = đúng 12 Model công khai); `[SRC]` `src/lib/features/live/liveTokenService.server.ts:119-124` (`60s`); `[SRC]` `src/lib/features/live/liveQuota.server.ts:28,187` (`30 phút`); `[SRC]` `supabase/migrations/20261217180500_seed_voice_premade_gems.sql:13-130` (đúng 5 Voice Gems); `[CMD]` `public/styles/style_cinematic.webp` = `7,314` bytes, `docs/CHANGELOG.md` = `33,140` bytes.                                                                                                   | **Độ chính xác sự thật & kích thước tài nguyên `/features`**: Toàn bộ 5 nhóm sự thật kỹ thuật và kích thước tệp đều khớp 100% mã nguồn thực tế.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 8   | `RISK_DISMISSED` | `N/A`       | `src/app/styles/features-landing.css:27-79`                               | `[SRC]` `src/app/styles/features-landing.css:27-79,171-199,247-299`; `[SRC]` `eslint.config.mjs:119-145`; `[SRC]` `src/lib/utils/motion.ts:4-27` (`DURATION.FAST`, `EASE.OUT_STRONG`).                                                                                                                                                                                                                                                                                                                                                                                | **Chuẩn ESLint design tokens & Animation**: Đặt dot-matrix/cobalt glow trong CSS custom properties, loại bỏ keyframe trôi nổi/scan `112px`, dùng `DURATION.FAST`/`EASE.OUT_STRONG` và bọc hover trong `@media (hover: hover) and (pointer: fine)` đáp ứng chuẩn.                                                                                                                                                                                                                                                                                                                                                                                         |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Layer Boundaries — FAIL)**: `FeatureLimitsTab.tsx:7` (`"use client"`) ➔ `limitsPresenter.ts:7` ➔ `rankConfigs.ts:4-5` ➔ `supabase.server.ts`/`redis.server.ts` là chuỗi rò rỉ bắc cầu 3-hop (Finding #1 `[BLOCKER]`).
- **S2 (Lifecycle / Cleanup — PASS WITH FIX)**: `FeatureLimitsTab` auto-refetch dùng throttle `>= 2000ms` + `inFlightRef`, nhớ cleanup listener `focus`/`visibilitychange` trong `useEffect` return; cần bỏ `bg-(--bg)` tại `FeaturesHubPage.tsx:62` để không che nền dot-matrix (Finding #4).
- **S3 (DB Migration / Idempotency — FAIL)**: Thiếu `DEFAULT` cho cột `NOT NULL`, thiếu biểu thức `CHECK` chống cast error, và `UPDATE` seed chưa có guard idempotent (Finding #2 `[MAJOR]`).
- **S4 (State / Cache Consistency — FAIL)**: `/api/batch-gen-quota` thiếu `dynamic = "force-dynamic"` + `Cache-Control: no-store` và `studioNetworkHelpers.ts:248` thiếu `cache: "no-store"` (Finding #3 `[MAJOR]`); `FeatureLimitsTab.tsx:295` chưa khóa `live_video` khi `!live_voice` (Finding #4 `[MAJOR]`).
- **S5 (Security / Fail-Closed — FAIL)**: `generate-image/route.ts:137` fallback rank rỗng về `"basic"` thay vì fail-closed (Finding #3 `[MAJOR]`); `PATCH /api/admin/rank-configs` cần chốt hợp đồng round-trip cho `not_whitelisted` và thứ tự validate trước canonicalize (Finding #5 `[MAJOR]`).
- **S6 (File & Governance Caps — FAIL)**: `featuresCatalog.ts` đang ở `393/400` dòng nhưng chưa được kiểm soát trong R4/Verification Plan (Finding #4 `[MAJOR]`). `generate-image/route.ts` (`290/300`) và `docs/CHANGELOG.md` (`33,140/35,000` bytes) đã được dự phòng ổn.

[CHANGES_REQUESTED]

---

### Audit Run 2

- `[REVIEWER_MODEL: Gemini 4 Neon]`
- **verify-plan.mjs**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `CRITIC_REQUIRED yes` (`src/lib/features/live/liveQuota.server.ts`, `supabase/migrations/20261219220000_rank_configs_image_batch_limits.sql`) `[CMD]`
- **Kiểm tra 5 finding từ Audit Run 1**:
  1. Finding #1 (`[BLOCKER]` rò rỉ bắc cầu `FeatureLimitsTab.tsx` ➔ `limitsPresenter.ts` ➔ `rankConfigs.ts` ➔ `*.server.ts`): **ĐÃ SỬA** — tách module thuần `src/lib/features/hub/limitsFormatting.ts` + `limitsFormatting.test.ts`, đổi import tại `FeatureLimitsTab.tsx:7`, và dùng `normalizeImageBatchLimits` từ `imageBatchLimits.ts` trong `limitsPresenter.ts`; xác minh qua `git grep limitsPresenter src/` chỉ còn 1 caller server (`src/app/api/features/limits/route.ts:14`) `[CMD]`.
  2. Finding #2 (`[MAJOR]` SQL migration `DEFAULT` / `CHECK` / idempotent seed): **ĐÃ SỬA** — mục `6.0` chốt `DEFAULT '{"maxBatchSize": 1, "quotas": {}}'::jsonb`, khối `DO $$` `CHECK` dùng regex an toàn `~ '^[1-4]$'`, và `UPDATE` seed có guard `AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb` `[SRC]`.
  3. Finding #3 (`[MAJOR]` cache `/api/batch-gen-quota`, `studioNetworkHelpers.ts:248`, fail-closed `generate-image/route.ts:137`): **ĐÃ SỬA** — bổ sung `runtime`/`dynamic`/`Cache-Control: no-store` cho `/api/batch-gen-quota`, thêm `studioNetworkHelpers.ts:248` (`{ cache: "no-store" }`) + `studioNetworkHelpers.test.ts` vào Blast-Radius & Files, thay `profile.rank || "basic"` bằng `APPROVED_RANKS.has(profile.rank)` và chỉ gọi `getRankConfig(rank)` khi `effectiveBatchSize > 1` `[SRC]`.
  4. Finding #4 (`[MAJOR]` trần `featuresCatalog.ts`, che khuất nền `FeaturesHubPage.tsx:62`, khóa `live_video` tại `FeatureLimitsTab.tsx:295`): **ĐÃ SỬA** — chuyển `PUBLIC_MODEL_COUNT` sang `src/lib/core/modelAccess.ts` (giữ `featuresCatalog.ts` nguyên `393 <= 400` dòng), bỏ `bg-(--bg)` tại `FeaturesHubPage.tsx:62` sang `relative z-10`, và gate `live_video` theo `r.features.live_voice && r.features.live_video` khớp `src/lib/features/live/liveQuota.server.ts:120-124` `[SRC]`.
  5. Finding #5 (`[MAJOR]` round-trip `PATCH` `not_whitelisted` & thứ tự validate `allowed_models`): **ĐÃ SỬA** — mục `6.5` và `TC-ADM-PATCH` chốt rõ chấp nhận `{ maxBatchSize: 1, quotas: {} }` (hoặc `undefined`) cho `not_whitelisted`, từ chối mọi `allowed_models` không rỗng TRƯỚC `canonicalizeAllowedModels()` với `400` + `0 DB writes` `[SRC]`.

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                | Bằng chứng                                                                                                                                                                                                                                                                                                                                                 | Lý do                                                                                                                                                                                                                                                                               |
| --- | ---------------- | --------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A`     | `src/app/features/hub/components/FeatureLimitsTab.tsx:7`                   | `[CMD]` `git grep -n "limitsPresenter" src/` xác nhận chỉ có đúng 2 non-test caller (`src/app/api/features/limits/route.ts:14` và `src/app/features/hub/components/FeatureLimitsTab.tsx:7`); chuyển `FeatureLimitsTab.tsx` sang `limitsFormatting.ts` cắt triệt để 100% đường client ➔ `*.server`.                                                         | **Đóng hoàn toàn rò rỉ bắc cầu AF-02 (Finding #1)**: Đồ thị client của `/features` và `/admin` không còn đường dẫn trực tiếp hay bắc cầu nào tới `rankConfigs.ts`, `batchGenQuota.ts`, `supabase.server.ts`, hoặc `redis.server.ts`.                                                |
| 2   | `DEFECT`         | `[MINOR]` | `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:12-40` | `[ADV]` Trong `CHECK` mục `6.0`, `(image_batch_limits ->> 'maxBatchSize') ~ '^[1-4]$'` cho phép chuỗi JSON `"2"` nếu có lệnh SQL ghi trực tiếp ngoài API (API Phase 1 đã chặn qua `parseStrictImageBatchLimits`).                                                                                                                                          | **Khuyến nghị phòng thủ chiều sâu (không chặn duyệt)**: Khi tạo file SQL ở bước A1, thêm `AND jsonb_typeof(image_batch_limits -> 'maxBatchSize') = 'number'` vào `rank_configs_image_batch_limits_check` (an toàn không ném lỗi trên `NULL` hoặc non-object).                       |
| 3   | `DEFECT`         | `[MINOR]` | `src/app/api/generate-image/route.test.ts:136-139`                         | `[SRC]` `src/app/api/generate-image/route.test.ts:136-139` mock `@/lib/core/limits` thủ công (`getUserProfile`, `assertModelAllowedForUser`); `[SRC]` `src/lib/core/limits.ts:18` re-export `APPROVED_RANKS`.                                                                                                                                              | **Lưu ý mock Loại B khi thực thi (không chặn duyệt)**: Khi cập nhật `src/app/api/generate-image/route.test.ts` ở bước B3, bổ sung thêm `APPROVED_RANKS: new Set(["basic", "pro", "admin"])` vào mock `@/lib/core/limits` cùng với `getRankConfig` và `resolveRankImageBatchLimits`. |
| 4   | `RISK_DISMISSED` | `N/A`     | `src/lib/features/image-gen/studioNetworkHelpers.ts:248`                   | `[CMD]` `git ls-files "src/lib/features/image-gen/studioNetworkHelpers*"` xác nhận có sẵn `studioNetworkHelpers.test.ts` với test cho `fetchStudioBatchQuota` tại dòng 147–154; `[SRC]` `src/app/api/batch-gen-quota/route.ts:1-63`.                                                                                                                       | **Đóng lỗ hổng đồng bộ cache Image Studio (Finding #3)**: Thêm `runtime`/`dynamic`/`Cache-Control: no-store` trên route kết hợp `{ cache: "no-store" }` trên fetcher và test co-located đảm bảo hạn mức mới có hiệu lực tức thì.                                                    |
| 5   | `RISK_DISMISSED` | `N/A`     | `src/lib/features/hub/featuresCatalog.ts:390-393`                          | `[CMD]` `featuresCatalog.ts` giữ nguyên `393 <= 400` dòng nhờ đặt `PUBLIC_MODEL_COUNT` ở `src/lib/core/modelAccess.ts` (`100` dòng); `[SRC]` `src/app/features/hub/components/FeaturesHubPage.tsx:62` bỏ `bg-(--bg)` giữ thông suốt nền dot-matrix; `[SRC]` `src/app/features/hub/components/FeatureLimitsTab.tsx:295` đồng bộ `live_voice && live_video`. | **Đóng toàn bộ Finding #4 & #5**: Trần kích thước tệp, hiển thị dot-matrix 2 tab, gating `live_video`, và hợp đồng `PATCH` round-trip cho `not_whitelisted` đều nhất quán với mã nguồn thực tế.                                                                                     |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Layer Boundaries — PASS)**: 0 vi phạm AF-01..AF-04 cả trực tiếp lẫn bắc cầu; mọi module client (`FeatureLimitsTab`, `RankConfigCard`, `RankConfigManager`, visuals) chỉ chạm `imageBatchLimits.ts`, `modelAccess.ts`, `limitsFormatting.ts`, `liveTypes.ts` (0 `*.server`).
- **S2 (Lifecycle / Cleanup — PASS)**: `FeatureLimitsTab` dọn sạch listener `focus`/`visibilitychange` khi unmount + throttle `>= 2s` + `inFlightRef`; `FeaturesHubPage.tsx:62` dùng `relative z-10` không che nền dot-matrix từ `page.tsx:20`.
- **S3 (DB Migration / Idempotency — PASS)**: `ADD COLUMN IF NOT EXISTS ... NOT NULL DEFAULT '{"maxBatchSize": 1, "quotas": {}}'::jsonb`, `DO $$` `pg_constraint` guard, regex `~ '^[1-4]$'` an toàn, và seed có guard idempotent.
- **S4 (State / Cache Consistency — PASS)**: `/api/features/limits` (`bypassCache: true` + `no-store`), `/api/admin/rank-configs` (`no-store`), `/api/batch-gen-quota` (`dynamic = "force-dynamic"` + `no-store`) + `studioNetworkHelpers.ts:248` (`cache: "no-store"`), và `FeatureLimitsTab` khóa đồng bộ cả Dictation/Live 1/Duplex lẫn `live_video` khi `!live_voice`.
- **S5 (Security / Fail-Closed — PASS)**: `canonicalizeAllowedModels` loại bỏ ID lạ không fallback về `DEFAULT_MODEL`; `generate-image/route.ts` chặn fail-closed `!APPROVED_RANKS.has(profile.rank)`; `PATCH /api/admin/rank-configs` validate 2 pha (0 DB writes khi lỗi), từ chối `not_whitelisted.allowed_models` không rỗng trước canonicalize, chấp nhận round-trip `{ maxBatchSize: 1, quotas: {} }`.
- **S6 (File & Governance Caps — PASS)**: `featuresCatalog.ts` giữ nguyên `393/400`L; `generate-image/route.ts <= 300`L; `admin/rank-configs/route.ts <= 300`L; mỗi file visuals `<= 500`L; `docs/CHANGELOG.md < 35,000` bytes.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

- `[REVIEWER_MODEL: Gemini 4 Neon (critic)]`

CRITIC_VERDICT: AGREE

- **verify-plan.mjs**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `CRITIC_REQUIRED yes` (`src/lib/features/live/liveQuota.server.ts`, `supabase/migrations/20261219220000_rank_configs_image_batch_limits.sql`) | `CRITIC_FLOOR 5 findings with valid file:line` `[CMD]`
- **Baseline fitness test**: `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` ➔ `1 passed (1), 2 passed (2)` `[CMD]`
- **Kiểm tra độc lập kết quả sửa các finding trước đó (zero-history re-verification)**:
  1. AF-02 transitive leak (`FeatureLimitsTab.tsx:7` ➔ `limitsPresenter.ts:7` ➔ `rankConfigs.ts:4-5` ➔ `*.server.ts`): **ĐÃ SỬA** — kiểm chứng độc lập bằng `git grep -n "limitsPresenter" src/` và đọc `FeatureLimitsTab.tsx:1-15`, `limitsPresenter.ts:1-108`, `rankConfigs.ts:1-10`, `RankConfigCard.tsx:1-25`, `RankConfigManager.tsx:1-20` `[SRC]` `[CMD]`.
  2. SQL migration idempotency, `DEFAULT`, `CHECK`, RLS: **ĐÃ SỬA** — kiểm chứng đối chiếu trực tiếp với `src/types/database.types.ts:634-672` và `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:5-68` `[SRC]`.
  3. Cache sync & fail-closed enforcement (`/api/batch-gen-quota`, `studioNetworkHelpers.ts`, `/api/generate-image`, `/api/features/limits`, `/api/admin/rank-configs`): **ĐÃ SỬA** — kiểm chứng trực tiếp trên từng file route, `studioAccessPolicy.ts:142-165`, `batchGenQuota.ts:88-170`, `limits.ts:212-253`, và `modelRegistry.ts:235-412` `[SRC]`.
  4. CSS background & deleted-class blast radius + file size caps: **ĐÃ SỬA** — kiểm chứng bằng `git grep` toàn bộ lớp bị xóa (`features-grid-bg`, `features-aurora-*`, `features-float-*`, `features-scan-line`, `FeatureHeroVisualsSecondary`), đọc `FeaturesPage`, `FeaturesHubPage.tsx:62`, `FeaturesOverviewTab.tsx:1-24`, `FeaturesBottomSections.tsx:1-160`, và đo chính xác số dòng/byte thực tế `[SRC]` `[CMD]`.

#### Critic Findings

| #   | Loại             | Mức   | `file:line`                                                | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ---------------- | ----- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `RISK_DISMISSED` | `N/A` | `src/lib/features/image-gen/studioAccessPolicy.ts:142-165` | `[SRC]` `src/lib/features/image-gen/studioAccessPolicy.ts:142-165` chỉ kiểm tra `getModeAllowsBatch(input.mode)` khi `batchSize > 1`, KHÔNG cứng `BATCH_GEN_LIMITS`; `[CMD]` `git grep -n "BATCH_GEN_LIMITS" src/` xác nhận chỉ có đúng 3 non-test caller (`batch-gen-quota/route.ts:6,23-24`, `generate-image/route.ts:10,166`, `limitsPresenter.ts:4,54`), cả 3 đều được di chuyển sang cấu hình động `image_batch_limits`.                                                                                                         | **Kiểm chứng độc lập độ phủ Blast-Radius `BATCH_GEN_LIMITS`**: Không có bộ kiểm tra tĩnh ẩn nào trong `studioAccessPolicy.ts` hay module khác chặn khi Admin tăng `maxBatchSize` cho `basic`/`pro`; `POST /api/generate-image` chỉ gọi `getRankConfig(rank)` khi `effectiveBatchSize > 1`, bảo toàn nhánh BYOK tại `src/app/api/generate-image/route.ts:174` và fail-closed `!APPROVED_RANKS.has(profile.rank)` thay cho `profile.rank \|\| "basic"` tại dòng 137. |
| 2   | `RISK_DISMISSED` | `N/A` | `src/lib/core/modelRegistry.ts:374-412`                    | `[SRC]` `src/lib/core/modelRegistry.ts:237-248,275,374-402` xác nhận `isSelectableChatModelId` tồn tại, `SELECTABLE_MODELS` có 13 mục (12 công khai sau khi lọc `STRATA_LOCAL`), và `normalizeModelForApi` fallback chuỗi lạ về `DEFAULT_MODEL`; `[SRC]` `src/lib/core/limits.ts:212-253` hiện gọi `normalizeModelForApi` trên `allowed_models`.                                                                                                                                                                                      | **Xác minh cơ chế `canonicalizeAllowedModels` & chống bóng ma `GPT-OSS 120B`**: Lọc nghiêm ngặt bằng `isSelectableChatModelId` và `Object.hasOwn(MODEL_ALIASES, item)` giúp loại bỏ hoàn toàn ID rác/hết hạn mà không fallback ngầm về `DEFAULT_MODEL`; kiểm tra `not_whitelisted.allowed_models.length > 0` ở `src/app/api/admin/rank-configs/route.ts:180` trước bước canonicalize đảm bảo fail-closed và chặn bypass bằng chuỗi rác.                            |
| 3   | `RISK_DISMISSED` | `N/A` | `src/app/features/hub/components/FeatureLimitsTab.tsx:7`   | `[CMD]` `git grep -n "limitsPresenter\|FeatureHeroVisuals" src/` xác nhận chỉ `FeatureLimitsTab.tsx:7` (client) và `src/app/api/features/limits/route.ts:14` (server) import `limitsPresenter`; `[SRC]` `src/app/features/hub/components/FeatureLimitsTab.tsx:223-237,275-306` và `src/lib/features/live/liveQuota.server.ts:119-138`.                                                                                                                                                                                                | **Đảm bảo ranh giới AF-02 bắc cầu & đồng bộ `live_voice`/`live_video`**: Tách `limitsFormatting.ts` và `imageBatchLimits.ts` cắt hoàn toàn chuỗi import client ➔ `rankConfigs.ts` ➔ `*.server.ts`; khóa đồng bộ `live_video` theo `r.features.live_voice && r.features.live_video` và 3 mục phút Live theo `r.features.live_voice` khớp chính xác `assertLiveFeatureAccess` ở server.                                                                              |
| 4   | `RISK_DISMISSED` | `N/A` | `src/app/features/hub/components/FeaturesHubPage.tsx:62`   | `[CMD]` `git grep -n "features-grid-bg\|features-aurora-\|features-float-\|features-scan-line" src/` chỉ khớp 3 file đã có trong kế hoạch (`FeatureHeroSection.tsx`, `FeatureHeroVisuals.tsx`, `OpeningHeroStage.tsx`) + `features-landing.css`; `[SRC]` `src/app/features/hub/components/FeaturesOverviewTab.tsx:1-24` và `FeaturesBottomSections.tsx:1-160` không dùng lớp bị xóa hay nền đục `bg-(--bg)`.                                                                                                                          | **Kiểm chứng độc lập độ sạch CSS & lớp nền dot-matrix**: Xóa `.features-grid-bg`, 5 `.features-aurora-*` cũ, `.features-float-*`, `.features-scan-line` và tệp `FeatureHeroVisualsSecondary.tsx` không để lại tham chiếu chết ở bất kỳ component nào; gỡ `bg-(--bg)` tại `FeaturesHubPage.tsx:62` đảm bảo nền dot-matrix ở `src/app/features/page.tsx:20` hiển thị thông suốt cả 2 tab.                                                                            |
| 5   | `RISK_DISMISSED` | `N/A` | `src/app/api/generate-image/route.ts:1-290`                | `[CMD]` Đo trực tiếp file caps: `generate-image/route.ts` = `290/300`L, `admin/rank-configs/route.ts` = `237/300`L, `featuresCatalog.ts` = `393/400`L (không sửa), `FeatureLimitsTab.tsx` = `388/500`L, `RankConfigCard.tsx` = `219/500`L, `RankConfigManager.tsx` = `229/500`L, `docs/CHANGELOG.md` = `33,140/35,000` bytes, `public/styles/style_cinematic.webp` = `7,314` bytes; `[ADV]` `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:7-68` xác nhận mẫu `DO $$` + `updated_at` trên `public.rank_configs`. | **Kiểm chứng trần kích thước tệp & tính an toàn SQL migration**: Toàn bộ trần file/byte đều có khoảng đệm khả thi; cấu trúc migration có `BEGIN/COMMIT`, `NOT NULL DEFAULT`, `DO $$ pg_constraint`, regex `~ '^[1-4]$'`, guard seed idempotent và giữ nguyên RLS (gợi ý `[MINOR]` từ Audit Run 2 về `jsonb_typeof(image_batch_limits -> 'maxBatchSize') = 'number'` và mock `APPROVED_RANKS` ở `generate-image/route.test.ts` nên áp dụng khi thực thi).           |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Layer Boundaries — PASS)**: Xác minh độc lập toàn bộ đường import client (`FeatureLimitsTab`, `RankConfigCard`, `RankConfigManager`, `OpeningHeroStage`, 3 module `visuals/`): 0 import trực tiếp hoặc bắc cầu tới `*.server.*`, `rankConfigs.ts`, `batchGenQuota.ts`, hay `limitsPresenter.ts`; `tests/architecture/fitness.test.ts` PASS.
- **S2 (Lifecycle / Cleanup — PASS)**: `FeatureLimitsTab` dọn listener `focus`/`visibilitychange` khi unmount, dùng throttle `>= 2000ms` + `inFlightRef` + refresh nền không nhấp nháy Skeleton; nền dot-matrix từ `page.tsx:20` không bị `FeaturesHubPage.tsx:62` hay `FeaturesOverviewTab`/`FeaturesBottomSections` che khuất.
- **S3 (DB Migration / Idempotency — PASS)**: `ADD COLUMN IF NOT EXISTS ... NOT NULL DEFAULT`, `DO $$` `pg_constraint` guard, regex `~ '^[1-4]$'` an toàn không cast error, seed có guard idempotent, không có DDL phá hủy và giữ nguyên RLS của `public.rank_configs`.
- **S4 (State / Cache Consistency — PASS)**: Đóng kín 100% đường cache cũ trên mọi điểm đọc/ghi: `GET /api/admin/rank-configs` (`no-store`) + `RankConfigManager` (`cache: "no-store"`), `PATCH` invalidate Redis, `GET /api/features/limits` (`bypassCache: true` + `no-store`), `GET /api/batch-gen-quota` (`runtime`/`dynamic`/`no-store`) + `studioNetworkHelpers.ts:248` (`cache: "no-store"`).
- **S5 (Security / Fail-Closed — PASS)**: `not_whitelisted` fail-closed ở cả `normalizeRankConfig`, `PATCH` (round-trip `{ maxBatchSize: 1, quotas: {} }`, từ chối `allowed_models` không rỗng trước canonicalize, 0 DB writes khi lỗi), `tryClaimBatchGenSlot`, `/api/batch-gen-quota`, và `POST /api/generate-image` (`!APPROVED_RANKS.has(profile.rank)`). `canonicalizeAllowedModels` triệt tiêu hoàn toàn bóng ma `DEFAULT_MODEL`.
- **S6 (File & Governance Caps — PASS)**: Mọi file nguồn, test co-located, tài liệu sống (`CHANGELOG.md < 35,000` bytes), và quy tắc ESLint `vikini-design/*` / animation / song ngữ VI–EN đều nằm trong ngưỡng cho phép.

[PLAN_APPROVED]
