# Plan: Fix Delete Conversation Timeout (`57014`) & In-Flight Deleting UX

- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 2 — High-Risk (`supabase/migrations/*.sql`, `src/lib/core/storageCleanup.ts`, `src/lib/features/chat/conversations.ts`, `src/app/api/conversations/route.ts`)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])
- **Date**: 2026-12-24

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Khắc phục triệt để 3 nguyên nhân gốc gây ra lỗi xóa cuộc trò chuyện chứa 9 ảnh mất `8976.01ms` (`DELETE /api/conversations`), bị PostgreSQL hủy truy vấn với mã `57014` (`canceling statement due to statement timeout`), bỏ qua dọn Storage (`Skipping storage cleanup: shared image reference scan incomplete`), và không hiển thị trạng thái đang xóa sau khi người dùng bấm Xác nhận:

1. **Sửa tận gốc lỗi PostgreSQL `57014` trong `filterUnreferencedUserStoragePaths`**:
   - Tạo migration idempotent giao dịch (`BEGIN; ... COMMIT;`, không dùng `CONCURRENTLY`) `supabase/migrations/20261224213000_messages_storage_refs_indexes.sql` bổ sung 2 partial index trên `public.messages` (`idx_messages_storage_refs_conv_id` và `idx_messages_storage_refs_id`) khớp chính xác 1:1 với biểu thức lọc ảnh trong `SHARED_REF_OR_FILTER`, kèm `ANALYZE public.messages;`.
   - Thêm `.not("meta", "is", null)` ngay trước `.or(SHARED_REF_OR_FILTER)` trong `src/lib/core/storageCleanup.ts` để PostgreSQL query planner chứng minh được phép suy luận partial index (tương tự mô hình đã áp dụng thành công tại `src/app/api/gallery/route.ts:75-78`).
2. **Tách dọn Supabase Storage ra hậu xử lý không chặn HTTP response bằng Next.js 16 `after()`**:
   - Mở rộng `deleteConversation(userId, conversationId, options?)` trong `src/lib/features/chat/conversations.ts` nhận tham số tùy chọn `options?: { scheduleStorageCleanup?: (task: () => Promise<void>) => void }`.
   - Giữ nguyên thứ tự bất biến **DB-first**: xác thực chủ sở hữu ➔ thu thập `imagePathsToCleanup` ➔ xóa `files` ➔ `DELETE` bảng `conversations` ➔ đồng bộ `await invalidateConversationsCache(userId)` trước khi trả HTTP `200 OK`, sau đó đẩy tác vụ best-effort `filterUnreferencedUserStoragePaths` + `removeOwnedStoragePaths` vào `options.scheduleStorageCleanup(task)` (khi gọi từ `DELETE /api/conversations` qua `after(task)` của `next/server`) hoặc `await` trực tiếp khi không truyền `options` (bảo toàn tương thích ngược).
3. **Hiển thị tiến trình đang xóa rõ ràng trên Confirm Dialog & không chặn đóng modal bởi SWR revalidation**:
   - Thêm `loadingLabel?: string` vào `ConfirmOptions` (`src/lib/store/confirmStore.ts`) và hiển thị hàng trạng thái có spinner (`Loader2` + `options?.loadingLabel ?? t("working")`) trong `ConfirmDialogHost` (`src/components/ui/confirm-dialog.tsx`) trên một nút DOM `role="status" aria-live="polite"` cố định (tránh rớt đọc trên screen reader khi bật `loading`).
   - Thêm khóa song ngữ `deletingConversation` (`"Đang xóa cuộc trò chuyện…"` / `"Deleting conversation…"`) vào `vi.ts` và `en.ts`.
   - Chuyển `mutate()` trong `useConversationMutations.ts` (`deleteConversation`) sang nền `void mutate().catch(...)` (có `logger.warn`, cấm nuốt lỗi) sau khi cập nhật state cục bộ + `deletedIdsRef`, giúp modal đóng ngay khi `DELETE /api/conversations` trả `200 OK`.
   - Đưa logic xóa bất đồng bộ vào `onConfirm` kèm `loadingLabel: t("deletingConversation")` ở đủ **6 điểm gọi xóa cuộc trò chuyện** (`useChatModals.ts`, `useAppFrameState.ts`, `src/app/projects/[id]/page.tsx`, `ProjectSettingsModal.tsx`, `useStudioProjects.ts`, `storyCrudActions.ts`).

#### Out of Scope (What We're NOT Doing)

- **Không** thay đổi hành vi xóa hàng loạt `deleteAllConversations` trong `src/app/features/chat/hooks/useConversationMutations.ts:229-271` (chỉ tách non-blocking `mutate()` cho `deleteConversation` đơn lẻ).
- **Không** sửa luồng dọn Storage của `DELETE /api/gallery/[id]/route.ts` hoặc `src/lib/features/chat/messages.ts` sang `after()` trong kế hoạch này (các luồng đó tự hưởng lợi tốc độ từ 2 partial index mới và `.not("meta", "is", null)` trong `storageCleanup.ts`).
- **Không** chạy `CREATE INDEX CONCURRENTLY`, không xóa/đổi tên các index cũ trên `public.messages`, không thay đổi RLS policies của `public.messages` hay `public.conversations` (giữ nguyên `service_role`-only).
- **Không** dùng nền tảng queue ngoài (Upstash QStash, Inngest, SQS) — `after()` là chuẩn best-effort tích hợp sẵn của Next.js 16 cho tác vụ dọn dẹp hậu phản hồi, còn cron dọn tệp rác định kỳ (`/api/cron/cleanup`) vẫn giữ nguyên.
- **Không** chỉnh sửa `ConfirmDialogHost` cho các luồng xác nhận khác ngoài 6 điểm gọi xóa cuộc trò chuyện (các luồng hiện có giữ mặc định `t("working")`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài liệu quản trị & ngữ cảnh đã đọc (`[SRC]`)

- `.agents/rules/00-core.md` — Tech stack, TS strict (`any` banned), cấm `console.log` và silent catch, yêu cầu co-located tests, cấm lệnh git mutating.
- `.agents/rules/01-workflow.md` — Tier 2 High-Risk (`@planner` ↔ `@reviewer` + Independent Critic Pass), Verification Gate (`npm run verify`), Visual QA Runner (`scripts/visual-qa-runner.mjs`).
- `.agents/rules/02-bilingual-writing.md` — Quy tắc song ngữ VI/EN, Glossary (`Conversation` = `Cuộc trò chuyện`, `Delete` = `Xóa`), chuẩn viết STE-lite.
- `src/app/api/AGENTS.md` — Route Handler thin orchestration, auth-first, Zod validation, standardized `AppError` / `apiResponse`.
- `src/components/AGENTS.md` — Vikini 3.0 tokens (`text-(--muted)`, `border-(--line)`), `Button loading`, `ConfirmDialogHost`, Playwright Visual QA.
- `src/lib/AGENTS.md` — Layer boundaries AF-01..AF-07, co-located tests cho `src/lib/core/` và `src/lib/features/`.
- `supabase/AGENTS.md` — Migration idempotency, auto-apply `--linked`, cấm `--include-all` và `migration repair --status reverted`.
- `node_modules/next/dist/docs/app/api-reference/functions/after.md` & `node_modules/next/dist/esm/server/after/after.js:1-16` — Contract chính thức của Next.js 16 `after()` từ `next/server` và lỗi `outside a request scope` khi chạy ngoài request context (cần mock trong Vitest).
- `docs/memory/INDEX.md` & `docs/memory/episodes/supabase-rls.md` — Tiền lệ lỗi `57014` trên `messages.meta` JSONB `.or(...)` và bài học partial index từ `supabase/migrations/20261210120000_gallery_and_messages_indexes.sql:1-37`.

#### Skills Loaded & Applied

- **`.agents/skills/database-migration/SKILL.md`**: Áp dụng thiết kế migration `YYYYMMDDHHMMSS_short_description.sql` với `BEGIN; ... COMMIT;`, `CREATE INDEX IF NOT EXISTS`, quy trình auto-apply (`npx supabase migration list` ➔ `db push --dry-run` ➔ `db push` / fallback `db query --linked -f` + `migration repair --status applied`), và kiểm tra lại `pg_indexes` / `pg_tables`.
- **`.agents/skills/api-patterns/SKILL.md`**: Giữ nguyên `requireUser()`, Zod v4 `.issues[0]`, `AppError` / `errorFromAppError()`, và response envelope `{ success: true, data: { ok: true } }` trên `DELETE /api/conversations`.
- **`.agents/skills/add-translation/SKILL.md`**: Thêm đồng thời khóa `deletingConversation` vào cả `vi.ts` và `en.ts`, sử dụng qua `useLanguage()` / `t("deletingConversation")`, tuân thủ Glossary (`Cuộc trò chuyện`).
- **`.agents/skills/vikini-investigate/SKILL.md`**: Thực hiện đầy đủ Mode 4 (`/blast-radius`) cho `filterUnreferencedUserStoragePaths`, `deleteConversation`, và `confirm()` trước khi viết kế hoạch.
- **`.agents/skills/vikini-debug/SKILL.md`**: Áp dụng điều tra nguyên nhân gốc theo log thực tế (`57014` + `8976.01ms`) và bước `/post-fix` ghi bài học vào `docs/memory/episodes/supabase-rls.md` + `docs/CHANGELOG.md`.

---

### 3. Assumptions & Cross-Task Dependencies

#### Bằng chứng gốc từ mã nguồn & tài liệu (`[SRC]`, `[CMD]`, `[URL]`)

1. **Nguyên nhân lỗi `57014` trong `filterUnreferencedUserStoragePaths`**:
   - `src/lib/core/storageCleanup.ts:14-15` định nghĩa `SHARED_REF_OR_FILTER` với 5 nhánh JSONB (`meta->attachment->>storagePath.not.is.null`, `meta->svgAsset->>storagePath.not.is.null`, `meta->sourceAsset->>storagePath.not.is.null`, `meta->layers.not.is.null`, `meta->generatedImages.not.is.null`).
   - `src/lib/core/storageCleanup.ts:76-84` truy vấn `supabase.from("messages").select("meta, conversations!messages_conversation_id_fkey!inner(user_id)").eq("conversations.user_id", userId).or(SHARED_REF_OR_FILTER).order("id", { ascending: true }).range(offset, offset + PAGE_SIZE - 1)` **thiếu `.not("meta", "is", null)`** và **không có partial index nào trên `public.messages`** khớp 5 nhánh `SHARED_REF_OR_FILTER` (`supabase/migrations/20261210120000_gallery_and_messages_indexes.sql:12-33` chỉ index predicate cho Gallery gồm `type`, `imageUrl`, `attachment.url`, `svgAsset.storagePath`, thiếu `attachment.storagePath`, `sourceAsset.storagePath`, `layers`, `generatedImages` và sắp xếp theo `created_at DESC` thay vì `id ASC`).
   - Theo tài liệu PostgreSQL Chapter 11.8 Partial Indexes (`[URL]` https://www.postgresql.org/docs/current/indexes-partial.html), query planner chỉ dùng partial index khi mệnh đề `WHERE` của truy vấn suy luận trực tiếp được predicate của index với cú pháp toán tử trùng khớp (`->` cho `layers`/`generatedImages`, `->...- >>` cho `storagePath`). Việc thêm `.not("meta", "is", null)` khớp chính xác mô hình đã được kiểm chứng tại `src/app/api/gallery/route.ts:75-78`.
2. **Nguyên nhân `DELETE /api/conversations` bị chặn `8976.01ms`**:
   - `src/lib/features/chat/conversations.ts:48-99` gọi `await filterUnreferencedUserStoragePaths(...)` và `await removeOwnedStoragePaths(...)` đồng bộ ngay trong luồng HTTP `DELETE /api/conversations` (`src/app/api/conversations/route.ts:274`). Khi DB scan chạm statement timeout (~8s) hoặc khi Supabase Storage xóa nhiều ảnh chậm, toàn bộ HTTP response bị giữ lại dù dòng DB `conversations` đã xóa xong tại `src/lib/features/chat/conversations.ts:79`.
   - `deleteFilesByConversation(userId, conversationId)` (`src/lib/features/files/fileService.server.ts:433-465`) truy vấn theo `conversation_id` và `user_id` vốn đã có index `idx_files_conversation_id` và `idx_files_user_id` (`docs/database-schema.md:609-611`), không phải điểm nghẽn `57014`.
   - `invalidateConversationsCache(userId)` hiện nằm ở dòng cuối `src/lib/features/chat/conversations.ts:97` (sau cleanup Storage). Khi tách cleanup Storage ra `after()`, phải chạy `await invalidateConversationsCache(userId)` **trước** khi trả `{ ok: true }` để tránh cuộc gọi `GET /api/conversations` kế tiếp đọc cache cũ từ Redis.
   - Next.js `16.5.3` (`package.json:63`) hỗ trợ ổn định `after` từ `next/server` (`node_modules/next/dist/docs/app/api-reference/functions/after.md:5-11`, `[URL]` https://nextjs.org/docs/app/api-reference/functions/after). Lưu ý `node_modules/next/dist/esm/server/after/after.js:6-11` ném lỗi `` `after` was called outside a request scope `` khi gọi trực tiếp trong Vitest; do đó `src/app/api/conversations/route.test.ts` phải mock `after` từ `next/server`.
3. **Nguyên nhân UI không có trạng thái đang xóa sau khi bấm Xác nhận**:
   - `src/lib/store/confirmStore.ts:3-20` đã có sẵn `onConfirm?: () => Promise<void> | void` và cờ `loading: boolean`, nhưng **0/6** điểm gọi xóa cuộc trò chuyện sử dụng `onConfirm` — tất cả đều `const ok = await confirm(...)` (đóng dialog ngay lập tức) rồi mới gọi `deleteConversation(id)` (`src/app/features/chat/components/hooks/useChatModals.ts:94-112`, `src/app/features/layout/hooks/useAppFrameState.ts:113-121`, `src/app/projects/[id]/page.tsx:382-387`, `src/components/features/projects/ProjectSettingsModal.tsx:198-212`, `src/app/features/image-gen/components/hooks/useStudioProjects.ts:62-73`, `src/app/features/novelcrafter/utils/storyCrudActions.ts:114-131`).
   - `src/components/ui/confirm-dialog.tsx:78-80` chỉ hiển thị `t("working")` trong `<span role="status" aria-live="polite" className="sr-only">` (ẩn với người dùng nhìn màn hình) và chưa hỗ trợ thông điệp tùy biến theo hành động (`loadingLabel`).
   - `src/app/features/chat/hooks/useConversationMutations.ts:197-226` chờ `await mutate()` sau khi `DELETE /api/conversations` đã trả `200 OK` và đã cập nhật `deletedIdsRef` + `setConversations`, khiến confirm dialog bị giữ thêm 1 vòng HTTP `GET /api/conversations` không cần thiết. Tương tự, `src/app/features/chat/components/hooks/useChatModals.ts:110` và `src/components/features/projects/ProjectSettingsModal.tsx:208` gọi `await refreshConversations()` chặn đóng dialog.
4. **Kiểm tra khóa dịch & dòng hiện có**:
   - `src/lib/utils/translations/vi.ts:949` có `deleteConversationQuestion`, `src/lib/utils/translations/vi.ts:1021` có `working: "Đang xử lý…"`; `src/lib/utils/translations/en.ts:938` có `deleteConversationQuestion`, `src/lib/utils/translations/en.ts:1011` có `working: "Working…"`. Khóa `deletingConversation` chưa tồn tại ở cả hai tệp.

#### Phân tích Blast-Radius (`/blast-radius` — `[CMD]` `git grep`)

| Caller                            | `file:line`                                                                                                                           | Tầng (1/2/3) | Cách tham chiếu          | Usage Pattern                                                                        | Compatible? (`Yes` / `No` + Lý do)                                                                                            |
| :-------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ | :----------: | :----------------------- | :----------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| `deleteConversation` (server)     | `src/lib/features/chat/conversations.ts:83`                                                                                           |      1       | `static import`          | Gọi `filterUnreferencedUserStoragePaths(supabase, userId, imagePathsToCleanup)`      | **Yes** — chữ ký hàm giữ nguyên                                                                                               |
| `cleanupMessageStorageBestEffort` | `src/lib/features/chat/messages.ts:23`                                                                                                |      1       | `static import`          | Gọi `filterUnreferencedUserStoragePaths(supabase, userId, paths)`                    | **Yes** — chữ ký giữ nguyên, tự hưởng lợi index mới                                                                           |
| `DELETE /api/gallery/[id]`        | `src/app/api/gallery/[id]/route.ts:228`                                                                                               |      1       | `static import`          | Gọi `filterUnreferencedUserStoragePaths(supabase, userId, storagePaths)`             | **Yes** — chữ ký giữ nguyên, tự hưởng lợi index mới                                                                           |
| `DELETE /api/conversations`       | `src/app/api/conversations/route.ts:274`                                                                                              |      1       | `static import`          | Gọi `deleteConversation(userId, id)`                                                 | **Yes (nâng cấp)** — truyền thêm `{ scheduleStorageCleanup: (task) => after(task) }`                                          |
| `storageCleanup.test.ts`          | `src/lib/core/storageCleanup.test.ts:112`                                                                                             |      1       | `mock`                   | Mock chuỗi `.select().eq().or().order().range()`                                     | **No** — phải thêm `.not: vi.fn().mockReturnValue({ or: ... })`                                                               |
| `conversations.test.ts`           | `src/lib/features/chat/conversations.test.ts:700,775`                                                                                 |      1       | `mock`                   | 2 chuỗi mock `.eq().or().order().range()`                                            | **No** — phải thêm `.not` vào cả 2 chuỗi + thêm test `scheduleStorageCleanup`                                                 |
| `messages.test.ts`                | `src/lib/features/chat/messages.test.ts:585,645,687,1009`                                                                             |      2       | `mock`                   | 4 chuỗi mock `.eq().or().order().range()`                                            | **No** — phải thêm `.not` vào cả 4 chuỗi                                                                                      |
| `gallery/[id]/route.test.ts`      | `src/app/api/gallery/[id]/route.test.ts:42`                                                                                           |      2       | `mock`                   | 1 chuỗi mock `.eq().or().order().range()`                                            | **No** — phải thêm `.not` vào chuỗi mock                                                                                      |
| `api/conversations/route.test.ts` | `src/app/api/conversations/route.test.ts:396`                                                                                         |      1       | `mock`                   | Assert `expect(deleteConversation).toHaveBeenCalledWith(TEST_USER_EMAIL, TEST_UUID)` | **No** — cập nhật assertion với tham số thứ 3 `{ scheduleStorageCleanup: expect.any(Function) }` + mock `next/server` `after` |
| `useChatModals.ts` + test         | `src/app/features/chat/components/hooks/useChatModals.ts:94`, `src/app/features/chat/components/hooks/useChatModals.test.ts:31`       |      2       | `static import` / `mock` | `mockConfirm.mockResolvedValue(true)` không chạy `onConfirm`                         | **No** — cập nhật `mockConfirm` thực thi `await opts?.onConfirm?.()`                                                          |
| `useAppFrameState.ts` + test      | `src/app/features/layout/hooks/useAppFrameState.ts:113`, `src/app/features/layout/hooks/useAppFrameState.test.ts:144`                 |      2       | `static import` / `mock` | `mockConfirm.mockResolvedValue(true)` không chạy `onConfirm`                         | **No** — cập nhật `mockConfirm` thực thi `await opts?.onConfirm?.()`                                                          |
| `ProjectPage` + test              | `src/app/projects/[id]/page.tsx:382`, `src/app/projects/[id]/page.test.tsx:113`                                                       |      2       | `static import` / `mock` | Test hiện tại chỉ bấm `delete project`; thêm test bấm xóa chat                       | **Yes** — bổ sung test case cho nút xóa chat trong dự án                                                                      |
| `ProjectSettingsModal` + test     | `src/components/features/projects/ProjectSettingsModal.tsx:198`, `src/components/features/projects/ProjectSettingsModal.test.tsx:108` |      2       | `static import` / `mock` | Test hiện tại chỉ bấm `deleteProject`; thêm test bấm xóa chat                        | **Yes** — bổ sung test case cho `handleDeleteChat`                                                                            |
| `useStudioProjects.ts`            | `src/app/features/image-gen/components/hooks/useStudioProjects.ts:62`                                                                 |      2       | `static import`          | Không có test cũ mock `confirmStore`                                                 | **Yes** — tạo co-located test `useStudioProjects.test.ts`                                                                     |
| `storyCrudActions.ts`             | `src/app/features/novelcrafter/utils/storyCrudActions.ts:114`                                                                         |      2       | `static import`          | Không có test cũ mock `deleteStoryAction`                                            | **Yes** — tạo co-located test `storyCrudActions.test.ts`                                                                      |

- **Layer Boundaries (AF-01..AF-07)**: `src/components/ui/confirm-dialog.tsx` chỉ import `lucide-react`, `@/components/ui/*`, `@/lib/store/confirmStore`, `@/lib/store/languageStore` (không import `@/lib/features/` hay `@/app/`, đạt AF-01). `src/lib/core/storageCleanup.ts` không import lên `src/lib/features/` (đạt AF-03). Không có module client nào import `*.server` (đạt AF-02).

---

### 4. Bảng Verified Versions (2026)

| Thành phần                     | Phiên bản dự án (`package.json`)                                                                          | Nguồn xác minh 2026 (`[SRC]` / `[URL]`)                                                                                               | Ghi chú API Contract                                                                                                                                                                                                                                                                                        |
| :----------------------------- | :-------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Next.js (App Router)**       | `^16.5.3` (`package.json:63`)                                                                             | `node_modules/next/dist/docs/app/api-reference/functions/after.md`, `[URL]` https://nextjs.org/docs/app/api-reference/functions/after | `after(callback)` từ `next/server` ổn định từ v15.1+, chạy best-effort sau khi gửi response trong Route Handler; tuân thủ `maxDuration`; ném lỗi ngoài request scope (phải mock trong Vitest).                                                                                                              |
| **PostgreSQL / Supabase CLI**  | `supabase: ^2.118.0` (`package.json:115`), `@supabase/supabase-js: ^2.89.0` (`package.json:48`)           | `[URL]` https://www.postgresql.org/docs/current/indexes-partial.html, `supabase/AGENTS.md:14-19`                                      | Partial index yêu cầu `WHERE` của query suy luận trực tiếp được predicate của index; PostgREST `meta->layers.not.is.null` biên dịch thành `(meta->'layers') IS NOT NULL`, `meta->attachment->>storagePath.not.is.null` thành `(meta->'attachment'->>'storagePath') IS NOT NULL`; CLI v2 dùng cờ `--linked`. |
| **React / React DOM**          | `^19.2.3` (`package.json:67-68`)                                                                          | `package.json:67-68`                                                                                                                  | Tương thích hooks `useCallback`, `useRef`, Radix AlertDialog.                                                                                                                                                                                                                                               |
| **Tailwind CSS**               | `^4.1.18` (`package.json:49,116`)                                                                         | `src/components/AGENTS.md:7-11`                                                                                                       | Vikini 3.0 tokens (`text-(--muted)`, `border-(--line)`, `motion-reduce:animate-none`).                                                                                                                                                                                                                      |
| **Radix AlertDialog & Lucide** | `@radix-ui/react-alert-dialog: ^1.1.15` (`package.json:38`), `lucide-react: ^0.562.0` (`package.json:61`) | `src/components/ui/confirm-dialog.tsx:4-13`, `src/components/ui/button.tsx:4`                                                         | Giữ nguyên `role="alertdialog"`, `z-(--z-popover)`, `Loader2` `aria-hidden="true"`.                                                                                                                                                                                                                         |
| **Zustand & SWR**              | `zustand: ^5.0.9` (`package.json:77`), `swr: ^2.3.8` (`package.json:74`)                                  | `src/lib/store/confirmStore.ts:1`, `src/app/features/chat/hooks/useConversationMutations.ts:29`                                       | `confirmStore` mở rộng `loadingLabel?: string`; SWR `mutate()` chạy nền có `.catch(...)`.                                                                                                                                                                                                                   |
| **Vitest & Playwright**        | `vitest: ^4.1.12` (`package.json:119`), `@playwright/test: ^1.62.1` (`package.json:93`)                   | `package.json:93,119`, `scripts/visual-qa-runner.mjs:25`                                                                              | Unit tests co-located + Playwright Visual QA qua `scripts/visual-qa-runner.mjs`.                                                                                                                                                                                                                            |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Database Migration & Storage Cleanup (Part 1)

- [NEW] `supabase/migrations/20261224213000_messages_storage_refs_indexes.sql`
- [MODIFY] `src/lib/core/storageCleanup.ts`
- [MODIFY] `src/lib/core/storageCleanup.test.ts`
- [MODIFY] `src/lib/features/chat/messages.test.ts`
- [MODIFY] `src/app/api/gallery/[id]/route.test.ts`

#### Non-Blocking Delete & Next.js `after()` (Part 2)

- [MODIFY] `src/lib/features/chat/conversations.ts`
- [MODIFY] `src/lib/features/chat/conversations.test.ts`
- [MODIFY] `src/app/api/conversations/route.ts`
- [MODIFY] `src/app/api/conversations/route.test.ts`

#### Frontend Loading UX, Bilingual Copy & 6 Call Sites (Part 3)

- [MODIFY] `src/lib/store/confirmStore.ts`
- [MODIFY] `src/components/ui/confirm-dialog.tsx`
- [MODIFY] `src/components/ui/confirm-dialog.test.tsx`
- [MODIFY] `src/lib/utils/translations/vi.ts`
- [MODIFY] `src/lib/utils/translations/en.ts`
- [MODIFY] `src/app/features/chat/hooks/useConversationMutations.ts`
- [MODIFY] `src/app/features/chat/hooks/useConversation.test.ts`
- [MODIFY] `src/app/features/chat/components/hooks/useChatModals.ts`
- [MODIFY] `src/app/features/chat/components/hooks/useChatModals.test.ts`
- [MODIFY] `src/app/features/layout/hooks/useAppFrameState.ts`
- [MODIFY] `src/app/features/layout/hooks/useAppFrameState.test.ts`
- [MODIFY] `src/app/projects/[id]/page.tsx`
- [MODIFY] `src/app/projects/[id]/page.test.tsx`
- [MODIFY] `src/components/features/projects/ProjectSettingsModal.tsx`
- [MODIFY] `src/components/features/projects/ProjectSettingsModal.test.tsx`
- [MODIFY] `src/app/features/image-gen/components/hooks/useStudioProjects.ts`
- [NEW] `src/app/features/image-gen/components/hooks/useStudioProjects.test.ts`
- [MODIFY] `src/app/features/novelcrafter/utils/storyCrudActions.ts`
- [NEW] `src/app/features/novelcrafter/utils/storyCrudActions.test.ts`

#### Living Docs & Post-Fix Memory (Part 4)

- [MODIFY] `docs/database-schema.md`
- [MODIFY] `docs/security.md`
- [MODIFY] `docs/memory/episodes/supabase-rls.md`
- [MODIFY] `docs/CHANGELOG.md`

---

### 6. Caller-First Design Sketch

#### 6.1 SQL Migration (`supabase/migrations/20261224213000_messages_storage_refs_indexes.sql`)

```sql
-- Migration: Add partial indexes on public.messages for shared storage reference scans
-- Fixes PostgreSQL 57014 statement timeouts in filterUnreferencedUserStoragePaths().

BEGIN;

CREATE INDEX IF NOT EXISTS idx_messages_storage_refs_conv_id
  ON public.messages (conversation_id, id)
  WHERE meta IS NOT NULL
    AND (
      (meta->'attachment'->>'storagePath' IS NOT NULL)
      OR (meta->'svgAsset'->>'storagePath' IS NOT NULL)
      OR (meta->'sourceAsset'->>'storagePath' IS NOT NULL)
      OR (meta->'layers' IS NOT NULL)
      OR (meta->'generatedImages' IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS idx_messages_storage_refs_id
  ON public.messages (id)
  WHERE meta IS NOT NULL
    AND (
      (meta->'attachment'->>'storagePath' IS NOT NULL)
      OR (meta->'svgAsset'->>'storagePath' IS NOT NULL)
      OR (meta->'sourceAsset'->>'storagePath' IS NOT NULL)
      OR (meta->'layers' IS NOT NULL)
      OR (meta->'generatedImages' IS NOT NULL)
    );

ANALYZE public.messages;

COMMIT;
```

#### 6.2 Storage Reference Query Predicate (`src/lib/core/storageCleanup.ts`)

Trong `filterUnreferencedUserStoragePaths` (`src/lib/core/storageCleanup.ts:76-84`), bổ sung `.not("meta", "is", null)` ngay trước `.or(SHARED_REF_OR_FILTER)`:

```ts
const { data: refRows, error: refErr } = await supabase
  .from("messages")
  .select("meta, conversations!messages_conversation_id_fkey!inner(user_id)")
  .eq("conversations.user_id", userId)
  .not("meta", "is", null)
  .or(SHARED_REF_OR_FILTER)
  .order("id", { ascending: true })
  .range(offset, offset + PAGE_SIZE - 1);
```

- **Security invariant**: Giữ nguyên fail-closed (`if (!scanComplete) return []`), giữ nguyên `conversations!messages_conversation_id_fkey!inner(user_id)` và `.eq("conversations.user_id", userId)`, giữ nguyên kiểm tra prefix `${userId}/` và chặn `..` trong `removeOwnedStoragePaths`.

#### 6.3 Deferred Post-DB Cleanup Contract (`src/lib/features/chat/conversations.ts` & `src/app/api/conversations/route.ts`)

```ts
export interface DeleteConversationOptions {
  /**
   * Optional scheduler (e.g. Next.js `after()`) to run best-effort post-DB
   * Storage reference scan & deletion after the HTTP response finishes.
   * When omitted, storage cleanup runs inline before returning.
   */
  scheduleStorageCleanup?: (task: () => Promise<void>) => void;
}

export async function deleteConversation(
  userId: string,
  conversationId: string,
  options?: DeleteConversationOptions
): Promise<{ ok: boolean }>;
```

Trình tự bất biến trong `deleteConversation`:

1. `getConversationSafe(conversationId)` ➔ ném `NotFoundError` / `ForbiddenError` nếu không thuộc `userId`.
2. Thu thập best-effort `imagePathsToCleanup` từ `messages.meta` của `conversationId`.
3. Chạy best-effort `await deleteFilesByConversation(userId, conversationId)`.
4. Xóa DB `await supabase.from("conversations").delete().eq("id", conversationId)` ➔ ném `DatabaseError` nếu lỗi (tuyệt đối không chạm Storage hay cache khi DB delete lỗi).
5. Chạy đồng bộ `await invalidateConversationsCache(userId)` **trước khi** lập lịch cleanup hoặc trả `{ ok: true }`.
6. Nếu `imagePathsToCleanup.length > 0`:
   - Tạo `runStorageCleanup = async (): Promise<void> => { try { ... } catch (cleanupErr: unknown) { convoLogger.warn("Best-effort storage cleanup failed:", cleanupErr); } }`.
   - Nếu `options?.scheduleStorageCleanup`: bọc gọi `options.scheduleStorageCleanup(runStorageCleanup)` trong `try/catch` (log `convoLogger.warn` nếu scheduler ném lỗi, không làm thất bại phản hồi HTTP đã xóa DB thành công).
   - Nếu không truyền `options?.scheduleStorageCleanup`: `await runStorageCleanup()` trực tiếp (tương thích ngược 100%).
7. Trong `src/app/api/conversations/route.ts`:
   - `import { after, NextRequest } from "next/server";`
   - Trong `DELETE`: `await deleteConversation(userId, id, { scheduleStorageCleanup: (task) => after(task) });`.

#### 6.4 Confirm Dialog Loading UX & 6 Call Sites

- `src/lib/store/confirmStore.ts`: Thêm `loadingLabel?: string;` vào `ConfirmOptions`.
- `src/components/ui/confirm-dialog.tsx`:
  - Import `Loader2` từ `lucide-react`.
  - Thay `<span role="status" aria-live="polite" className="sr-only">` bằng nút cố định `<div role="status" aria-live="polite" className={loading ? "flex items-center gap-2 text-xs text-(--muted)" : "sr-only"}>` chứa `{loading && (<><Loader2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" /><span>{options?.loadingLabel ?? t("working")}</span></>)}`.
  - Giữ nguyên nút `Cancel` (`disabled={loading}`), nút `Confirm` (`loading={loading}`), `onEscapeKeyDown={(e) => loading && e.preventDefault()}`, và `onOpenChange={(next) => !next && !loading && settle(false)}`.
- `src/lib/utils/translations/vi.ts` & `en.ts`:
  - `vi.ts`: `deletingConversation: "Đang xóa cuộc trò chuyện…",`
  - `en.ts`: `deletingConversation: "Deleting conversation…",`
- `src/app/features/chat/hooks/useConversationMutations.ts`:
  - Trong `deleteConversation(id)`, đổi `await mutate()` thành:
    ```ts
    void mutate().catch((err: unknown) => {
      logger.warn("Background conversation list revalidation failed after delete:", err);
    });
    ```
- 6 điểm gọi xóa cuộc trò chuyện (`useChatModals.ts`, `useAppFrameState.ts`, `src/app/projects/[id]/page.tsx`, `ProjectSettingsModal.tsx`, `useStudioProjects.ts`, `storyCrudActions.ts`):
  - Truyền `loadingLabel: t("deletingConversation")` (hoặc `deps.t("deletingConversation")`) và `onConfirm: async () => { ... }` vào `confirm(...)`.
  - Tại `useChatModals.ts` và `ProjectSettingsModal.tsx`: chạy `void refreshConversations().catch((err: unknown) => { logger.warn(...); })` không chặn sau khi `deleteConversation` thành công để modal đóng ngay; nếu `deleteConversation` ném lỗi ngoại lệ, log + `toast.error` rồi `throw` để `confirmStore.settle` giữ dialog mở cho người dùng thử lại.

---

### 7. Các Bước Thực Hiện Tuần Tự

- [x] **Bước 1 (DB Migration)**: Tạo `supabase/migrations/20261224213000_messages_storage_refs_indexes.sql` chứa 2 partial index (`idx_messages_storage_refs_conv_id`, `idx_messages_storage_refs_id`) trong block `BEGIN; ... COMMIT;` (không `CONCURRENTLY`) kèm `ANALYZE public.messages;`.
- [x] **Bước 2 (Storage Query Predicate + 4 Mocked Test Suites)**: Thêm `.not("meta", "is", null)` ngay trước `.or(SHARED_REF_OR_FILTER)` trong `src/lib/core/storageCleanup.ts`; cập nhật toàn bộ 8 chuỗi mock Supabase trong `src/lib/core/storageCleanup.test.ts`, `src/lib/features/chat/conversations.test.ts`, `src/lib/features/chat/messages.test.ts`, và `src/app/api/gallery/[id]/route.test.ts`; bổ sung assertion xác minh `.not("meta", "is", null)` được gọi trong `storageCleanup.test.ts`.
- [x] **Bước 3 (Non-Blocking `after()` Cleanup)**: Cập nhật `src/lib/features/chat/conversations.ts` thêm `DeleteConversationOptions` (`scheduleStorageCleanup`), đưa `await invalidateConversationsCache(userId)` lên trước khối cleanup Storage, bọc `runStorageCleanup` trong `try/catch`; cập nhật `src/app/api/conversations/route.ts` import `after` từ `next/server` và truyền `{ scheduleStorageCleanup: (task) => after(task) }` trong `DELETE`.
- [x] **Bước 4 (Backend Unit Tests)**: Bổ sung test trong `src/lib/features/chat/conversations.test.ts` (deferred `scheduleStorageCleanup` chạy sau khi trả `{ ok: true }`, inline mặc định khi không truyền `options`, cache invalidation xảy ra trước cleanup, scheduler throw không làm hỏng kết quả xóa DB, DB delete fail không gọi `scheduleStorageCleanup`) và cập nhật `src/app/api/conversations/route.test.ts` (mock `next/server` `after`, xác minh `DELETE` truyền `scheduleStorageCleanup` gọi `after(task)`).
- [x] **Bước 5 (ConfirmDialog & i18n)**: Thêm `loadingLabel?: string` vào `src/lib/store/confirmStore.ts`; cập nhật `src/components/ui/confirm-dialog.tsx` hiển thị hàng trạng thái `role="status" aria-live="polite"` với `Loader2` + `options?.loadingLabel ?? t("working")` khi `loading === true` và `sr-only` khi `!loading`; thêm khóa `deletingConversation` vào `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`; mở rộng `src/components/ui/confirm-dialog.test.tsx`.
- [x] **Bước 6 (Non-Blocking SWR Mutate & 6 Delete Call Sites)**: Cập nhật `src/app/features/chat/hooks/useConversationMutations.ts` chạy `void mutate().catch(...)` không chặn trong `deleteConversation`; cập nhật đủ 6 điểm gọi (`useChatModals.ts`, `useAppFrameState.ts`, `src/app/projects/[id]/page.tsx`, `ProjectSettingsModal.tsx`, `useStudioProjects.ts`, `storyCrudActions.ts`) dùng `onConfirm` + `loadingLabel: t("deletingConversation")`.
- [x] **Bước 7 (Frontend Unit Tests)**: Cập nhật `src/app/features/chat/hooks/useConversation.test.ts`, `src/app/features/chat/components/hooks/useChatModals.test.ts`, `src/app/features/layout/hooks/useAppFrameState.test.ts`, `src/app/projects/[id]/page.test.tsx`, `src/components/features/projects/ProjectSettingsModal.test.tsx`, và tạo `src/app/features/image-gen/components/hooks/useStudioProjects.test.ts` + `src/app/features/novelcrafter/utils/storyCrudActions.test.ts`.
- [x] **Bước 8 (Apply Supabase Migration & Verify Remote)**: Thực thi quy trình `database-migration/SKILL.md` (`BypassSandbox: true`): `npx supabase migration list` ➔ `npx supabase db push --dry-run` ➔ `npx supabase db push` (fallback `npx supabase db query --linked -f supabase/migrations/20261224213000_messages_storage_refs_indexes.sql` + `npx supabase migration repair --status applied 20261224213000 --linked` nếu gặp `DbPushMissingLocalError`), rồi xác minh trên remote bằng truy vấn `pg_indexes` + `pg_tables` (`rowsecurity = true`).
- [x] **Bước 9 (Living Docs & Post-Fix)**: Cập nhật `docs/database-schema.md` (mục `messages` và danh sách SQL indexes), `docs/security.md` (ghi chú migration `20261224213000` chỉ thêm performance partial indexes, giữ nguyên `service_role`-only RLS), `docs/memory/episodes/supabase-rls.md` (bài học `2026-12-24` `[status: active]`), và `docs/CHANGELOG.md`.
- [x] **Bước 10 (Verification Gate & Playwright Visual QA)**: Chạy `npm run verify` (PowerShell 5.1: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`) và chạy Playwright Visual QA qua `node scripts/visual-qa-runner.mjs --script <path>` (Desktop `1440×900` & Mobile `375×812` × Dark/Light), rồi gọi `read_file` kiểm tra trực quan từng ảnh PNG của trạng thái `ConfirmDialogHost` đang xóa.

---

### 8. Test Contract

| ID      | Module / Surface                                                                                                                          | Input / Setup                                                                                              | Expected Output / Assertion                                                                                                                                                                                                                                                                                                                                                            | Boundary & Failure Mode                                                                                                                                                                                                 |
| :------ | :---------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-01` | `storageCleanup.ts` (`filterUnreferencedUserStoragePaths`)                                                                                | 2 candidate paths (`shared.png`, `orphan.png`), 1 row surviving referencing `shared.png`                   | Gọi `.not("meta", "is", null)` ngay trước `.or(SHARED_REF_OR_FILTER)` và trả `["u1/c1/orphan.png"]`                                                                                                                                                                                                                                                                                    | DB trả lỗi (`57014` / timeout) hoặc chạm `MAX_PAGES = 20` ➔ fail-closed trả `[]`, không xóa Storage                                                                                                                     |
| `TC-02` | `conversations.ts` (`deleteConversation`) — Deferred mode                                                                                 | `options = { scheduleStorageCleanup: spy }`, conversation có 2 ảnh trong `messages.meta`                   | DB delete + `invalidateConversationsCache(userId)` hoàn tất trước khi `spy` nhận `task`; `deleteConversation` trả `{ ok: true }` **trước khi** `mockStorageRemove` chạy; khi thực thi `task()`, `filterUnreferencedUserStoragePaths` + `removeOwnedStoragePaths` chạy đúng                                                                                                             | (a) DB delete lỗi ➔ ném `DatabaseError`, `spy` KHÔNG được gọi (`0` lần); (b) `task()` ném lỗi hoặc `spy` ném lỗi ➔ log `warn`, không làm reject `deleteConversation`                                                    |
| `TC-03` | `conversations.ts` (`deleteConversation`) — Inline default                                                                                | Không truyền `options` (tương thích ngược)                                                                 | Chạy `filterUnreferencedUserStoragePaths` + `removeOwnedStoragePaths` trước khi trả `{ ok: true }`                                                                                                                                                                                                                                                                                     | Khi `imagePathsToCleanup` rỗng ➔ không gọi `scheduleStorageCleanup`, không query scan                                                                                                                                   |
| `TC-04` | `api/conversations/route.ts` (`DELETE`)                                                                                                   | Authenticated user + valid UUID                                                                            | Trả `200 { success: true, data: { ok: true } }`; gọi `deleteConversation(userId, id, { scheduleStorageCleanup: expect.any(Function) })`; callback `scheduleStorageCleanup(task)` chuyển tiếp chính xác vào `after(task)` của `next/server`                                                                                                                                             | Unauthenticated (`401`), invalid UUID (`400`), malformed JSON (`400`) ➔ không gọi `deleteConversation` hay `after`                                                                                                      |
| `TC-05` | `confirm-dialog.tsx` (`ConfirmDialogHost`)                                                                                                | `confirm({ title, variant: "danger", loadingLabel: "Deleting conversation…", onConfirm: pendingPromise })` | Trước khi click Confirm: `role="status"` mang class `sr-only` và text `""`. Sau khi click Confirm: `role="status"` hiển thị (không `sr-only`), có `text-xs text-(--muted)`, chứa `Loader2` (`aria-hidden="true"`, `motion-reduce:animate-none`) và text `"Deleting conversation…"`; nút Confirm `disabled` + `aria-busy="true"`, nút Cancel `disabled`, nhấn `Escape` không đóng modal | Khi không truyền `loadingLabel` ➔ fallback `t("working")` (`"Working…"` / `"Đang xử lý…"`). Khi `onConfirm` reject ➔ `loading` về `false`, dialog vẫn mở để thử lại, `role="status"` trở lại `sr-only`                  |
| `TC-06` | `useConversationMutations.ts` (`deleteConversation`)                                                                                      | `DELETE /api/conversations` trả `200`, `mutate()` là deferred promise chưa resolve                         | `deleteConversation("c1")` resolve `true` ngay (trước khi `mutate()` resolve), gỡ `"c1"` khỏi `conversations`, xóa `activeId`/`messages` nếu đang mở `"c1"`, gọi `toast.success("deleteChatSuccess")`, gọi `mutate()` đúng 1 lần                                                                                                                                                       | (a) `DELETE` trả `500` ➔ giữ nguyên state, gọi `toast.error("deleteChatFailed2")`, trả `false`, không gọi `mutate()`; (b) `mutate()` reject nền ➔ gọi `logger.warn`, không có unhandled rejection                       |
| `TC-07` | 6 Delete Call Sites (`useChatModals`, `useAppFrameState`, `ProjectPage`, `ProjectSettingsModal`, `useStudioProjects`, `storyCrudActions`) | Người dùng kích hoạt xóa conversation ở từng điểm gọi                                                      | Cả 6 điểm gọi đều truyền `loadingLabel: t("deletingConversation")` và `onConfirm: async () => ...` vào `confirm(...)`; `useChatModals` và `ProjectSettingsModal` không bị block bởi pending `refreshConversations()`                                                                                                                                                                   | Người dùng bấm Cancel ➔ `onConfirm` không chạy, `deleteConversation` không được gọi; nếu `deleteConversation` trả `false` trong `useChatModals` ➔ không gọi `resetChatUI()` hay `setSelectedConversationIdAndUrl(null)` |
| `TC-08` | Bilingual Key Parity (`vi.ts` / `en.ts`)                                                                                                  | `npm run type-check`                                                                                       | `deletingConversation` tồn tại 1:1 ở cả `vi.ts` (`"Đang xóa cuộc trò chuyện…"`) và `en.ts` (`"Deleting conversation…"`)                                                                                                                                                                                                                                                                | Không có hardcoded UI copy; không có key lệch giữa `vi.ts` và `en.ts`                                                                                                                                                   |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Wiring Probes (Chứng minh nối dây đầy đủ)

1. **Migration & Index Predicate Parity**:
   - Kiểm tra 5 nhánh `OR` trong `supabase/migrations/20261224213000_messages_storage_refs_indexes.sql` khớp 1:1 với `SHARED_REF_OR_FILTER` tại `src/lib/core/storageCleanup.ts:14-15`.
   - Truy vấn kiểm chứng trên remote Supabase sau khi apply:
     ```powershell
     npx supabase db query --linked "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'messages' AND indexname IN ('idx_messages_storage_refs_conv_id', 'idx_messages_storage_refs_id') ORDER BY indexname;"
     ```
     Kỳ vọng trả đúng 2 dòng với đầy đủ predicate `meta IS NOT NULL AND (...)`.
2. **All 6 Delete Call Sites Wiring Probe**:
   - Chạy `git grep -n "deletingConversation" src/` xác nhận xuất hiện đủ tại `vi.ts`, `en.ts`, và cả 6 điểm gọi xóa cuộc trò chuyện (`useChatModals.ts`, `useAppFrameState.ts`, `src/app/projects/[id]/page.tsx`, `ProjectSettingsModal.tsx`, `useStudioProjects.ts`, `storyCrudActions.ts`).
3. **Route `after()` Wiring Probe**:
   - Chạy `git grep -n "scheduleStorageCleanup\|after(" src/app/api/conversations/route.ts src/lib/features/chat/conversations.ts` xác nhận `route.ts` truyền `after(task)` vào `deleteConversation`.

#### 9.2 Negative Probes (Thăm dò lỗi biên & an toàn)

- **NP-01 (Fail-Closed Storage Scan)**: Giả lập PostgreSQL trả `{ code: "57014", message: "canceling statement due to statement timeout" }` trong `storageCleanup.test.ts` và `conversations.test.ts` ➔ xác nhận `filterUnreferencedUserStoragePaths` trả `[]` và `removeOwnedStoragePaths` không bao giờ bị gọi (`0` lần).
- **NP-02 (DB-First Failure Isolation)**: Giả lập `conversations.delete()` lỗi DB trong `conversations.test.ts` ➔ xác nhận ném `DatabaseError`, không gọi `invalidateConversationsCache`, không gọi `scheduleStorageCleanup`, và không xóa Storage.
- **NP-03 (Outside-Request Scheduler Failure)**: Giả lập `scheduleStorageCleanup` ném `Error("after called outside request scope")` sau khi DB delete đã thành công ➔ xác nhận `deleteConversation` vẫn log `warn` và trả `{ ok: true }` (không trả `500` cho người dùng sau khi DB đã xóa thành công).
- **NP-04 (Cancel & Error Recovery on ConfirmDialog)**: Nhấn `Escape` trong lúc `loading === true` không đóng modal; khi `onConfirm` ném lỗi, `loading` tự đặt lại `false`, dialog ở lại để retry, `role="status"` trở lại `sr-only`.
- **NP-05 (RLS Non-Regression on Remote DB)**: Chạy `npx supabase db query --linked "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('messages', 'conversations');"` ➔ xác nhận cả 2 bảng vẫn `rowsecurity = true`.

#### 9.3 Automated Verification Gate & Visual QA

1. **Co-located Vitest (nhanh, tập trung trước)**:
   ```powershell
   npx vitest run --reporter=dot src/lib/core/storageCleanup.test.ts src/lib/features/chat/conversations.test.ts src/lib/features/chat/messages.test.ts src/app/api/conversations/route.test.ts "src/app/api/gallery/[id]/route.test.ts" src/components/ui/confirm-dialog.test.tsx src/app/features/chat/hooks/useConversation.test.ts src/app/features/chat/components/hooks/useChatModals.test.ts src/app/features/layout/hooks/useAppFrameState.test.ts "src/app/projects/[id]/page.test.tsx" src/components/features/projects/ProjectSettingsModal.test.tsx src/app/features/image-gen/components/hooks/useStudioProjects.test.ts src/app/features/novelcrafter/utils/storyCrudActions.test.ts
   ```
2. **Full Verification Gate (PowerShell 5.1)**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand
   ```
3. **Playwright Visual QA (MANDATORY cho thay đổi UI `confirm-dialog.tsx`)**:
   - Viết script Playwright tạm bên ngoài git (trong thư mục artifact) chạy qua:
     ```powershell
     node scripts/visual-qa-runner.mjs --script <artifact-script-path>
     ```
   - Chặn (delay) `DELETE /api/conversations` trong test để chụp trạng thái `ConfirmDialogHost` đang ở `loading === true` (hiển thị spinner `Loader2` + `"Đang xóa cuộc trò chuyện…"` / `"Deleting conversation…"` + nút `Cancel`/`Delete` bị vô hiệu hóa) trên đủ 4 tổ hợp: **Desktop (`1440×900`)** & **Mobile (`375×812`)** × **Dark** & **Light**, kiểm tra `scrollWidth <= innerWidth` và `axe-core` không vi phạm mới.
   - Gọi `read_file` trên từng ảnh `.png` vừa chụp để kiểm tra căn lề, độ tương phản `--muted`, không cắt chữ, không lộ khóa dịch thô.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa (Adversarial Timelines & Technical Controls)

| Kịch bản đối kháng (Adversarial Timeline)                                                                                                                                                                                         |   Mức độ   | Biện pháp kiểm soát kỹ thuật (Technical Control)                                                                                                                                                                                                                                                                                                                                            |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **AT-01: Partial Index bị PostgreSQL Planner bỏ qua do lệch cú pháp** — Truy vấn PostgREST thiếu `meta IS NOT NULL` hoặc dùng `->>` thay vì `->` cho `layers`/`generatedImages`, dẫn đến vẫn quét tuần tự và tái diễn `57014`.    |    Cao     | Bắt buộc thêm `.not("meta", "is", null)` ngay trước `.or(SHARED_REF_OR_FILTER)` trong `storageCleanup.ts` và giữ predicate migration khớp từng toán tử (`->'attachment'->>'storagePath'`, `->'layers'`, `->'generatedImages'`); chạy `ANALYZE public.messages;` trong migration và xác minh `pg_indexes` trên remote.                                                                       |
| **AT-02: Race condition cache sau khi chuyển cleanup sang `after()`** — Client nhận `200 OK` và gọi SWR `mutate()` (`GET /api/conversations`) trước khi cache Redis bị xóa, khiến cuộc trò chuyện vừa xóa hiện lại trong sidebar. |    Cao     | Gọi đồng bộ `await invalidateConversationsCache(userId)` **ngay sau** `conversations.delete()` và **trước** khi lập lịch `after(runStorageCleanup)`. Phía client đồng thời ghi `deletedIdsRef.current.add(id)` trước khi kích hoạt `void mutate().catch(...)`.                                                                                                                              |
| **AT-03: Quá trình `after()` bị dừng khi container restart hoặc chạm `maxDuration`** — Tác vụ dọn Storage best-effort dừng giữa chừng để lại tệp ảnh mồ côi.                                                                      | Trung bình | `after()` chỉ chạy cho phần dọn Storage best-effort (DB đã xóa nhất quán). Partial index mới giảm thời gian scan từ `>8s` xuống mức mili-giây nên xác suất chạm timeout cực thấp; tệp mồ côi nếu hiếm gặp vẫn được fail-safe và không ảnh hưởng dữ liệu người dùng.                                                                                                                         |
| **AT-04: Quên cập nhật mock chain `.not()` ở 1 trong 4 file test hoặc mock `after()` ở `route.test.ts`** — Gây gãy CI với `TypeError: ...not is not a function` hoặc `` `after` was called outside a request scope ``.            | Trung bình | Liệt kê chính xác toàn bộ 8 vị trí mock chain trong 4 file test (`src/lib/core/storageCleanup.test.ts:112`, `src/lib/features/chat/conversations.test.ts:700,775`, `src/lib/features/chat/messages.test.ts:585,645,687,1009`, `src/app/api/gallery/[id]/route.test.ts:42`) và mock `next/server` `after` trong `src/app/api/conversations/route.test.ts`; xác minh bằng `npm run test:run`. |
| **AT-05: `DbPushMissingLocalError` khi chạy `npx supabase db push`** — Remote có lịch sử migration cũ không có file local, nếu dùng `--include-all` hoặc `repair --status reverted` sẽ hỏng lịch sử DB.                           |    Cao     | Tuân thủ chặt `database-migration/SKILL.md` §6.3: luôn chạy `db push --dry-run` trước; nếu báo `DbPushMissingLocalError`, chỉ chạy `npx supabase db query --linked -f supabase/migrations/20261224213000_messages_storage_refs_indexes.sql` và `npx supabase migration repair --status applied 20261224213000 --linked`. Tuyệt đối cấm `--include-all` và `--status reverted`.              |
| **AT-06: Người dùng bấm Confirm nhiều lần hoặc nhấn `Escape` lúc đang xóa** — Gây gửi 2 yêu cầu `DELETE` song song hoặc đóng modal sớm khi chưa biết kết quả.                                                                     |    Thấp    | `ConfirmDialogHost` vô hiệu hóa cả nút `Confirm` (`loading={loading}` ➔ `disabled`) lẫn `Cancel` (`disabled={loading}`), chặn `onEscapeKeyDown` và `onOpenChange` khi `loading === true`.                                                                                                                                                                                                   |
| **AT-07: Screen reader bỏ sót thông báo đang xóa khi chuyển DOM node** — Nếu mount mới `<div role="status">` lúc `loading` chuyển từ `false` sang `true`, một số trình đọc màn hình không đọc live region mới chèn.               |    Thấp    | Giữ duy nhất 1 thẻ `<div role="status" aria-live="polite">` tồn tại liên tục trong DOM của `ConfirmDialogHost`, chỉ chuyển đổi class (`sr-only` ↔ `flex items-center gap-2 text-xs text-(--muted)`) và nội dung bên trong.                                                                                                                                                                  |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Date**: 2026-12-24
- **Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-fix-delete-conversation-timeout-and-loading-ux.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes (supabase/migrations/20261224213000_messages_storage_refs_indexes.sql)`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `ALL DOCUMENTATION VERIFICATION CHECKS PASSED` (Governance caps PASS; `docs/CHANGELOG.md` hiện `33,223` bytes `< 35,000`).
  - `git grep -n "filterUnreferencedUserStoragePaths\|messages_conversation_id_fkey!inner\|deleteConversation(" src/` ➔ xác nhận đủ 100% 8 chuỗi mock Supabase ở 4 file test, 1 server caller (`src/app/api/conversations/route.ts:274`), và đúng 6 điểm gọi xóa cuộc trò chuyện phía client.
- **Prior Findings Check**: N/A (Audit Run 1).

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                        | Bằng chứng                                                                                                                                                                                                             | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :-: | :--------------- | :-------: | :----------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` |   `N/A`   | `src/lib/core/storageCleanup.ts:14-15`                             | `[SRC]` `src/lib/core/storageCleanup.ts:76-84`, `src/app/api/gallery/route.ts:75-78`, `supabase/migrations/20261210120000_gallery_and_messages_indexes.sql:12-33`, `[URL]` PostgREST `not.is.null` ➔ SQL `IS NOT NULL` | Predicate của 2 partial index (`idx_messages_storage_refs_conv_id`, `idx_messages_storage_refs_id`) khớp 1:1 từng nhánh JSONB (`->'attachment'->>'storagePath'`, `->'svgAsset'->>'storagePath'`, `->'sourceAsset'->>'storagePath'`, `->'layers'`, `->'generatedImages'`) và `.not("meta", "is", null)` khớp tiền lệ đã kiểm chứng tại `gallery/route.ts`.                                                                                                             |
|  2  | `RISK_DISMISSED` |   `N/A`   | `src/lib/features/chat/conversations.ts:79-97`                     | `[SRC]` `src/lib/features/chat/conversations.ts:48-99`, `src/app/api/conversations/route.ts:274`, `src/lib/core/supabase.server.ts:46`, `node_modules/next/dist/docs/app/api-reference/functions/after.md:56`          | Thứ tự DB-first (`conversations.delete()` ➔ đồng bộ `await invalidateConversationsCache(userId)` ➔ lập lịch `scheduleStorageCleanup` qua `after(task)`) chặn race đọc cache cũ trên Redis và đảm bảo `after()` không bao giờ được đăng ký khi lỗi `401`/`400`/`403`/`404`/`500`; `getSupabaseAdmin()` là singleton phi trạng thái (`persistSession: false`), an toàn trong closure `after()`.                                                                         |
|  3  | `DEFECT`         | `[MINOR]` | `src/components/features/projects/ProjectSettingsModal.test.tsx:8` | `[SRC]` `src/components/features/projects/ProjectSettingsModal.test.tsx:8`, `src/components/features/projects/ProjectSettingsModal.tsx:207-208`                                                                        | `mockRefreshConversations` đang khởi tạo bằng `vi.fn()` (trả `undefined`). Khi đổi sang `void refreshConversations().catch(...)` không chặn, cần bọc `void Promise.resolve(refreshConversations()).catch(...)` (hoặc cấu hình `mockResolvedValue(undefined)` trong test) và chỉ gọi `refreshConversations` khi `deleteConversation(chatId)` trả kết quả truthy để tránh `TypeError` và tránh revalidate thừa khi xóa lỗi.                                             |
|  4  | `DEFECT`         | `[MINOR]` | `src/app/api/conversations/route.test.ts:3`                        | `[SRC]` `src/app/api/conversations/route.test.ts:3,81`, `node_modules/next/dist/esm/server/after/after.js:6-11`                                                                                                        | `route.test.ts` khởi tạo `new NextRequest(...)` trực tiếp từ `next/server`. Khi mock `after` trong Bước 4 phải dùng partial mock (`importOriginal`) để giữ nguyên `NextRequest`/`NextResponse`.                                                                                                                                                                                                                                                                       |
|  5  | `DEFECT`         | `[MINOR]` | `docs/CHANGELOG.md:1`                                              | `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` (`33,223 / 35,000` bytes)                                                                                                                                    | `docs/CHANGELOG.md` còn khoảng `1,777` bytes trước ngưỡng `35,000` bytes; giữ mục changelog Bước 9 ngắn gọn (`<= 800` bytes) để không vi phạm `verify-docs.mjs`.                                                                                                                                                                                                                                                                                                      |
|  6  | `RISK_DISMISSED` |   `N/A`   | `src/components/ui/confirm-dialog.tsx:78-80`                       | `[SRC]` `src/components/ui/confirm-dialog.tsx:78-97`, `src/components/ui/confirm-dialog.test.tsx:83-92`, `src/lib/utils/translations/vi.ts:949,1021`, `src/lib/utils/translations/en.ts:938,1011`                      | Giữ 1 nút DOM cố định `<div role="status" aria-live="polite">` với `options?.loadingLabel ?? t("working")` giữ nguyên live-region a11y, dùng đúng token Vikini 3.0 (`text-(--muted)`, `motion-reduce:animate-none`), tương thích 100% với assertion `expect(screen.getByRole("status")).toHaveTextContent("Working…")`, và bản dịch `deletingConversation` (`"Đang xóa cuộc trò chuyện…"` / `"Deleting conversation…"`) tuân thủ Glossary (`Cuộc trò chuyện`, `Xóa`). |
|  7  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/chat/components/hooks/useChatModals.ts:111`      | `[SRC]` `src/app/features/chat/components/hooks/useChatModals.ts:105-111`                                                                                                                                              | Tham chiếu `useChatModals.ts:110` trong mục 3 lệch 1 dòng so với dòng thực `111` (`await refreshConversations();`); không ảnh hưởng thiết kế hay phạm vi triển khai.                                                                                                                                                                                                                                                                                                  |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Types)**: `PASS` (`[SRC]` `src/lib/utils/translations/index.ts:24-34`, `src/lib/store/confirmStore.ts:3-20`) — Thêm `deletingConversation` đồng bộ ở `vi.ts`/`en.ts` thỏa compile-time parity; `DeleteConversationOptions` tùy chọn giữ tương thích ngược; `ConfirmOptions.loadingLabel?: string` không phá caller cũ.
- **S2 (Lifecycle & Async)**: `PASS` (`[SRC]` `src/lib/features/chat/conversations.ts:48-99`, `src/app/features/chat/hooks/useConversationMutations.ts:197-226`, `node_modules/next/dist/docs/app/api-reference/functions/after.md:49-58`) — `after(task)` giải phóng HTTP `DELETE` ngay sau DB delete + cache invalidation; phía client `void mutate().catch(...)` không giữ dialog mở trong lúc SWR revalidate nền; `deletedIdsRef` chặn item vừa xóa tái xuất hiện.
- **S3 (Database & Migration)**: `PASS` (`[SRC]` `supabase/migrations/20261210120000_gallery_and_messages_indexes.sql:1-37`, `supabase/AGENTS.md:14-19`) — Migration giao dịch (`BEGIN; ... COMMIT;`, `CREATE INDEX IF NOT EXISTS`, không `CONCURRENTLY`), kèm `ANALYZE public.messages;`, không sửa RLS (`service_role`-only), có fallback `db query --linked -f` + `migration repair --status applied` đúng quy trình.
- **S4 (State & UI/A11y)**: `PASS` (`[SRC]` `src/components/ui/confirm-dialog.tsx:50-98`, `src/lib/store/confirmStore.ts:42-56`) — Khóa nút `Cancel`/`Confirm` + chặn `Escape`/backdrop trong lúc `loading === true`; live region `role="status"` không bị remount; khi `onConfirm` ném lỗi sẽ hạ `loading: false` và giữ modal để thử lại.
- **S5 (Security & Boundaries)**: `PASS` (`[SRC]` `src/lib/core/storageCleanup.ts:58-167`, `src/app/api/conversations/route.ts:251-276`) — Giữ nguyên `requireUser()`, Zod validation, kiểm tra chủ sở hữu `current.userId !== userId`, fail-closed `!scanComplete -> []`, lọc prefix `${userId}/` + chặn `..`, và ranh giới AF-01..AF-03.
- **S6 (Governance & Size Caps)**: `PASS` (`[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`) — Không đụng file governance caps; `docs/CHANGELOG.md` hiện `33,223` bytes (lưu ý `[MINOR]` #5 giữ mục mới ngắn gọn).

**Verdict**: `0` `[BLOCKER]`, `0` `[MAJOR]`, `3` `[MINOR]` (ghi chú thực thi). Do `CRITIC_REQUIRED yes`, chuyển sang **Independent Critic Pass**.

[AWAITING_CRITIC]

### Audit Run 2 (Independent Critic Pass)

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Date**: 2026-12-24
- **Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-fix-delete-conversation-timeout-and-loading-ux.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes (supabase/migrations/20261224213000_messages_storage_refs_indexes.sql)`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `ALL DOCUMENTATION VERIFICATION CHECKS PASSED` (`docs/CHANGELOG.md` `33,223 / 35,000` bytes; toàn bộ Governance caps PASS).
  - `git grep -n "deleteConversation(\|filterUnreferencedUserStoragePaths\|messages_conversation_id_fkey" src/` ➔ xác minh độc lập toàn bộ call sites và chuỗi mock.
- **Prior Findings Check**: Audit Run 1 có `0` `[BLOCKER]`, `0` `[MAJOR]`, `3` `[MINOR]` (ghi chú thực thi cho `ProjectSettingsModal.test.tsx:8`, `api/conversations/route.test.ts:3`, và dung lượng `docs/CHANGELOG.md:1`) — cả 3 đều xác thực và giữ làm lưu ý khi triển khai.

CRITIC_VERDICT: AGREE

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                           | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| :-: | :--------------- | :-------: | :-------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` |   `N/A`   | `src/lib/core/storageCleanup.ts:14-15`                                | `[SRC]` `src/lib/core/storageCleanup.ts:14-15,76-84`, `src/app/api/gallery/route.ts:75-78`, `supabase/migrations/20261210120000_gallery_and_messages_indexes.sql:12-33`, `[URL]` PostgREST `not.is.null` ➔ SQL `IS NOT NULL` & PostgreSQL `predtest.c`                                                                                                                                                       | Kiểm chứng độc lập từng toán tử giữa `SHARED_REF_OR_FILTER` và predicate của 2 partial index (`idx_messages_storage_refs_conv_id` trên `(conversation_id, id)` và `idx_messages_storage_refs_id` trên `(id)`): cả 5 nhánh (`->'attachment'->>'storagePath'`, `->'svgAsset'->>'storagePath'`, `->'sourceAsset'->>'storagePath'`, `->'layers'`, `->'generatedImages'`) + `.not("meta", "is", null)` khớp chính xác 1:1. Migration chạy giao dịch (`BEGIN; ... COMMIT;`), idempotent (`CREATE INDEX IF NOT EXISTS`), không `CONCURRENTLY`, không thay đổi RLS. |
|  2  | `RISK_DISMISSED` |   `N/A`   | `src/lib/core/cache.ts:68-78`                                         | `[SRC]` `src/lib/core/cache.ts:68-78`, `src/lib/features/chat/conversations.ts:48-99`, `src/lib/core/supabase.server.ts:38-46`, `node_modules/next/dist/esm/server/after/after.js:1-16`                                                                                                                                                                                                                      | Xác nhận `invalidateConversationsCache(userId)` tự bắt lỗi Redis nội bộ (không bao giờ ném exception sau khi DB xóa thành công). Thứ tự `conversations.delete()` ➔ `await invalidateConversationsCache(userId)` ➔ `scheduleStorageCleanup` (`after(task)`) đảm bảo không race cache cũ trên Redis và không chạy `after()` khi auth/validation/DB delete thất bại. `getSupabaseAdmin()` dùng singleton `persistSession: false`, an toàn khi chạy trong callback `after()`.                                                                                   |
|  3  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/novelcrafter/hooks/useNovelcrafterStory.ts:245-258` | `[CMD]` `git grep -n "deleteConversation(" src/`, `[SRC]` `src/app/features/novelcrafter/hooks/useNovelcrafterStory.ts:245-258`, `src/app/features/novelcrafter/utils/storyCrudActions.ts:114-135`, `src/lib/core/storageCleanup.test.ts:112`, `src/lib/features/chat/conversations.test.ts:700,775`, `src/lib/features/chat/messages.test.ts:585,645,687,1009`, `src/app/api/gallery/[id]/route.test.ts:42` | Kiểm tra độc lập toàn repo xác nhận `useNovelcrafterStory.ts:254` chỉ truyền callback vào `deleteStoryAction` (`storyCrudActions.ts:114`), nên danh sách 6 điểm gọi UI xóa cuộc trò chuyện và 8 chuỗi mock Supabase ở 4 file test trong kế hoạch là đầy đủ 100%, không bỏ sót caller nào.                                                                                                                                                                                                                                                                   |
|  4  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/chat/hooks/useConversation.ts:80-97`                | `[SRC]` `src/app/features/chat/hooks/useConversation.ts:80-97`, `src/app/features/chat/hooks/useConversationMutations.ts:197-226`, `src/components/ui/button.tsx:96-119`, `src/lib/store/confirmStore.ts:38-41`                                                                                                                                                                                              | `useConversation.ts` lọc dữ liệu SWR trả về qua `deletedIdsRef.current` trong `useEffect` và `mergeConversations`, chặn hội thoại vừa xóa tái xuất hiện khi `void mutate().catch(...)` chạy nền. `confirmStore.request` thay toàn bộ object `options`, nên `loadingLabel` không rò rỉ giữa các dialog liên tiếp.                                                                                                                                                                                                                                            |
|  5  | `DEFECT`         | `[MINOR]` | `src/lib/store/confirmStore.ts:42-56`                                 | `[SRC]` `src/lib/store/confirmStore.ts:42-56`, `[ADV]` double-click / programmatic re-entrancy trước khi React commit `disabled={loading}`                                                                                                                                                                                                                                                                   | `settle()` chưa có guard `if (get().loading) return;` ở đầu hàm. Nên thêm 1 dòng `if (get().loading) return;` khi triển khai Bước 5 để khóa re-entrancy `AT-06` ngay tại tầng Zustand store bên cạnh `Button disabled={loading}`.                                                                                                                                                                                                                                                                                                                           |
|  6  | `DEFECT`         | `[MINOR]` | `src/app/features/novelcrafter/utils/storyCrudActions.ts:120-135`     | `[SRC]` `src/app/features/novelcrafter/utils/storyCrudActions.ts:114-135`, `src/app/features/novelcrafter/hooks/useNovelcrafterStory.ts:253-255`                                                                                                                                                                                                                                                             | `useNovelcrafterStory.ts:253-255` bỏ qua giá trị `boolean` trả về của `deleteConversation(id)`, còn `deleteStoryAction` hiện dọn `dirtyStoryIdsRef`/IndexedDB draft trước `await deps.deleteConversation(storyId)` và nuốt lỗi trong `catch` sau khi `toast.error`. Khi chuyển vào `onConfirm` ở Bước 6, giữ nguyên ngữ nghĩa không nuốt lỗi ngoài dự kiến (hoặc `throw err` sau `toast.error` để dialog ở lại cho retry) và viết test phủ đủ cả nhánh thành công lẫn nhánh lỗi trong `storyCrudActions.test.ts`.                                           |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Types)**: `PASS` (`[SRC]` `src/lib/utils/translations/index.ts:24-34`, `src/lib/store/confirmStore.ts:3-20`) — `vi.ts`/`en.ts` đều chưa có `deletingConversation`, thêm đồng bộ thỏa compile-time parity; `DeleteConversationOptions` và `ConfirmOptions.loadingLabel` đều tùy chọn nên tương thích ngược 100%.
- **S2 (Lifecycle & Async)**: `PASS` (`[SRC]` `src/lib/features/chat/conversations.ts:48-99`, `src/lib/core/cache.ts:68-78`, `src/app/features/chat/hooks/useConversation.ts:80-97`) — DB delete ➔ Redis invalidation đồng bộ ➔ `after()` dọn Storage hậu phản hồi; client ghi `deletedIdsRef` trước `void mutate().catch(...)` giúp modal đóng ngay sau `200 OK` mà không có race hiện lại item cũ.
- **S3 (Database & Migration)**: `PASS` (`[SRC]` `supabase/AGENTS.md:14-19`, `docs/database-schema.md:599-612`, `[URL]` PostgreSQL Partial Indexes) — Hai partial index mới khớp 1:1 predicate của `storageCleanup.ts`, có `ANALYZE public.messages;`, không `CONCURRENTLY`, không đổi RLS, quy trình auto-apply + fallback đúng `supabase/AGENTS.md`.
- **S4 (State & UI/A11y)**: `PASS` (`[SRC]` `src/components/ui/confirm-dialog.tsx:50-98`, `src/components/ui/button.tsx:96-119`, `src/components/ui/confirm-dialog.test.tsx:83-92`) — Live region `role="status" aria-live="polite"` cố định không remount; fallback `t("working")` giữ nguyên tương thích test cũ; khuyến nghị thêm guard `if (get().loading) return;` (`[MINOR]` #5).
- **S5 (Security & Boundaries)**: `PASS` (`[SRC]` `src/lib/AGENTS.md:5-11`, `src/lib/core/storageCleanup.ts:58-167`, `src/app/api/conversations/route.ts:251-276`) — Giữ nguyên `requireUser()`, Zod v4 validation, ownership check `current.userId !== userId`, fail-closed `!scanComplete -> []`, `${userId}/` prefix + chặn `..`, và toàn bộ ranh giới AF-01..AF-07.
- **S6 (Governance & Size Caps)**: `PASS` (`[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`) — Không chỉnh file governance; `docs/CHANGELOG.md` còn `1,777` bytes dưới ngưỡng `35,000` bytes.

**Critic Verdict**: `CRITIC_VERDICT: AGREE` (`0` `[BLOCKER]`, `0` `[MAJOR]`, `2` `[MINOR]` hardening notes bổ sung). Kế hoạch đủ điều kiện phê duyệt triển khai.

[PLAN_APPROVED]
