# Implementation Plan: Fix Gallery `57014` Statement Timeout, Open-in-Studio Race Condition, and Layered SVG Badge

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini-4-argon])
- **Status**: Completed
- **Revision**: 1
- **Date**: 2026-12-10
- **Task Scope**: Fix 3 production bugs verified on `https://www.vikini.net`: (1) `GET /api/gallery` PostgreSQL `57014` statement timeout & slow `GET /api/conversations`, (2) `/gallery` → `/images?mode=upscale|layers|perception|edit_mask` handoff race condition in `useStudioSettings`, and (3) missing `SVG` badge on Layered SVG gallery cards that have raster previews.

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

1. **Bug 1 (Critical — DB / API)**: Loại bỏ lỗi `57014: canceling statement due to statement timeout` trên `GET /api/gallery` và giảm độ trễ `GET /api/conversations` (`3,918.53ms` trên production) bằng cách bổ sung 4 index idempotent trong migration SQL mới (`supabase/migrations/20261210120000_gallery_and_messages_indexes.sql`), bổ sung predicate `.not("meta", "is", null)` trong `src/app/api/gallery/route.ts` để khớp cấu trúc partial index, cập nhật unit test co-located và bộ living docs bắt buộc.
2. **Bug 2 (Medium — Client Hook Race Condition)**: Loại bỏ race condition trong `useStudioSettings.ts` khiến người dùng `pro`/`admin` (không dùng BYOK) điều hướng từ `/gallery` sang `/images?mode=upscale|layers|perception` bị ghi đè `mode` về `"create"` trước khi `GET /api/batch-gen-quota` hoàn tất. Trì hoãn coercion và default-model resolution cho đến khi `quotaLoaded || hasByokKey`, đồng thời giữ cơ chế fail-closed cho người dùng `basic` khi `fetchBatchQuota()` hoàn tất hoặc thất bại (qua `finally`).
3. **Bug 3 (Minor — Gallery UI)**: Hiển thị badge `SVG` gọn (`<FileCode2 aria-hidden="true" className="h-3 w-3" /> SVG`) ở góc trên-trái thẻ Gallery (`GalleryView.tsx`) đối với các asset Layered SVG có ảnh raster preview (`Boolean(img.svgAsset?.storagePath) && !isSvgOnly`), không trùng lặp với placeholder của thẻ SVG-only.

#### Out of Scope (What We're NOT Doing)

- **Không** thay đổi schema bảng/cột, RLS policies, hay RPC `SECURITY DEFINER` trong Supabase (`conversations` và `messages` giữ nguyên mô hình `service_role`-only RLS).
- **Không** thay đổi API request/response JSON contract của `GET /api/gallery`, `GET /api/conversations`, hay `GET /api/batch-gen-quota` (`docs/contracts.md` không đổi).
- **Không** dùng `CREATE INDEX CONCURRENTLY` (không tương thích với transaction block mặc định của Supabase CLI / GitHub migration runner).
- **Không** thêm key dịch thuật mới trong `src/lib/utils/translations/{vi,en}.ts` (nhãn `SVG` là định dạng tệp kỹ thuật giống hệt `src/app/features/gallery/components/GalleryView.tsx:265` và chuẩn `2K`).
- **Không** refactor `GalleryDetailDialog.tsx`, `useGalleryController.ts`, hay `ImageGenStudio.tsx` ngoài các dây nối tối thiểu cần thiết cho 3 bug trên.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Đã Đọc Trước Khi Lập Kế Hoạch

- `.agents/rules/00-core.md`, `.agents/rules/01-coding.md`, `.agents/rules/02-quality.md`, `.agents/rules/03-ui.md`, `.agents/rules/05-plan-review.md`
- `docs/database-schema.md` (`[SRC] docs/database-schema.md:219-255`, `docs/database-schema.md:525-548`)
- `docs/security.md` (`[SRC] docs/security.md:29-49`)
- `docs/lessons-learned.md` (`[SRC] docs/lessons-learned.md:357-435`, `docs/lessons-learned.md:484-490`)
- `docs/CHANGELOG.md` (`[SRC] docs/CHANGELOG.md:11-30`)
- `supabase/migrations/20261208000000_openuncensored_and_default_model.sql` (`[SRC] supabase/migrations/20261208000000_openuncensored_and_default_model.sql:1-75`)

#### Skills Loaded & Applied

| Skill (`SKILL.md` đã đọc bằng `read_file`) | Đường dẫn                                    | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                                                                                                   |
| :----------------------------------------- | :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `database-migration`                       | `.agents/skills/database-migration/SKILL.md` | Đặt tên migration theo chuẩn `YYYYMMDDHHMMSS_snake_case.sql` (`supabase/migrations/20261210120000_gallery_and_messages_indexes.sql`), bắt buộc idempotent (`CREATE INDEX IF NOT EXISTS`), giữ nguyên RLS `service_role`-only, và cập nhật đầy đủ `docs/database-schema.md`, `docs/security.md`, `docs/CHANGELOG.md`. |
| `api-patterns`                             | `.agents/skills/api-patterns/SKILL.md`       | Bảo toàn chuỗi Validate → Execute → Respond, `AppError` / `errorFromAppError` / `error("Failed to fetch gallery", 500)` và không rò rỉ thông tin lỗi DB thô trong `src/app/api/gallery/route.ts`.                                                                                                                    |
| `vikini-debug`                             | `.agents/skills/vikini-debug/SKILL.md`       | Áp dụng quy trình Root Cause Verification trước khi sửa (xác nhận nguyên nhân gốc tại từng `file:line`) và bắt buộc Post-Fix Protocol (ghi bài học vào `docs/lessons-learned.md` dưới `## Database and Queries`, cập nhật `docs/CHANGELOG.md`, chạy `npm run verify`).                                               |
| UI & Visual QA Rules                       | `.agents/rules/03-ui.md`                     | Badge `SVG` dùng đúng token Vikini 3.0 (`bg-(--overlay)`, `text-(--on-overlay)`), cỡ chữ `text-xs` (>= 12px), icon Lucide `FileCode2` (`aria-hidden="true"`), không dùng class `uppercase`, và bắt buộc chạy Visual QA qua `scripts/visual-qa-runner.mjs` + `read_file` ảnh chụp.                                    |

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Assumptions (Kèm Dẫn Chứng `[SRC]`)

1. **Thiếu composite & partial index trên `conversations` và `messages`**:
   - `GET /api/gallery` (`[SRC] src/app/api/gallery/route.ts:60-87`) truy vấn `messages` join `conversations!messages_conversation_id_fkey!inner`, lọc `conversations.user_id = userId`, `conversations.model != USER_TEMPLATES_STORE`, đánh giá 5 nhánh JSONB `.or(...)`, và sắp xếp `created_at DESC, id DESC` với `.range(offset, offset + limit)`.
   - `listConversationsSafe()` (`[SRC] src/lib/features/chat/conversations.ts:224-229`) lọc `.eq("user_id", userId).order("updated_at", { ascending: false })`.
   - `getMessages()`, `getRecentMessages()`, `deleteLastAssistantMessage()`, và `upsertMessage()` (`[SRC] src/lib/features/chat/messages.ts:245-250`, `src/lib/features/chat/messages.ts:359-364`, `src/lib/features/chat/messages.ts:379-384`, `src/lib/features/chat/messages.ts:416-423`) đều lọc theo `conversation_id` và sắp xếp `created_at DESC`.
   - `docs/database-schema.md:236` và `docs/database-schema.md:533-540` chỉ liệt kê index đơn cột (`idx_conversations_user_id`, `idx_conversations_updated_at`, `idx_messages_conversation_id`, `idx_messages_created_at`) và không có composite index hay partial index JSONB cho gallery.
2. **Hành vi PostgreSQL Planner với PostgREST parameterized queries**:
   - PostgREST biên dịch `.not("meta", "is", null).or("meta->>type.eq.image_gen,...")` thành predicate có `meta IS NOT NULL` đi kèm nhánh `OR` 5 điều kiện. Ở 5 lượt thực thi đầu (custom plan), PostgreSQL có thể dùng trực tiếp partial index `idx_messages_gallery_conv_created` hoặc `idx_messages_gallery_created_at`. Nếu planner chuyển sang generic plan ở lượt sau khi tham số `$1`/`$2` ẩn giá trị, `idx_conversations_user_updated` + `idx_messages_conversation_created_at` vẫn đảm bảo nested-loop index scan giới hạn chặt trong phạm vi cuộc hội thoại của user thay vì full-table JSONB/TOAST scan.
3. **Inline mock chain tại `src/app/api/gallery/route.test.ts:462` chưa có phương thức `"not"`**:
   - `[SRC] src/app/api/gallery/route.test.ts:84` (`mockBothQueries`) đã khai báo `"not"`, nhưng test `"should lowercase user email for querying"` tại `[SRC] src/app/api/gallery/route.test.ts:462` tạo mock chain riêng chỉ gồm `["select", "eq", "neq", "or", "order", "range"]`. Khi thêm `.not("meta", "is", null)` vào `route.ts`, bắt buộc bổ sung `"not"` vào mảng `methods` ở dòng 462.
4. **Race condition ở `useStudioSettings.ts` xảy ra trên cả trạng thái `session === "loading"` lẫn lúc chờ `/api/batch-gen-quota`**:
   - `[SRC] src/app/features/image-gen/components/ImageGenStudio.tsx:33-47`: `useImageGenStudio()` chạy ngay cả khi `status === "loading"`, trong khi `fetchBatchQuota()` chỉ được gọi khi `status === "authenticated"`.
   - `[SRC] src/app/features/image-gen/components/hooks/useImageGenStudio.ts:72-88`: đọc `searchParams.get("mode")` (`upscale`, `layers`, `perception`, `edit_mask`) và gọi `setMode(modeParam)` ngay lần mount đầu.
   - `[SRC] src/app/features/image-gen/components/hooks/useStudioSettings.ts:46-50` khởi tạo `batchQuota.rank = "basic"`, và `useEffect` tại `[SRC] src/app/features/image-gen/components/hooks/useStudioSettings.ts:75-109` lập tức gọi `coerceStudioSettingsForAccess` (`[SRC] src/lib/features/image-gen/modelCapabilities.ts:353-354`), ép `mode` từ `upscale`/`layers`/`perception` về `"create"` trước khi `fetchBatchQuota()` trả về rank thật (`pro`/`admin`).
   - Bảo mật backend không bị ảnh hưởng bởi việc hoãn coercion UI vì server luôn tự kiểm tra quyền qua `evaluateImageStudioAccess` (`[SRC] src/lib/features/image-gen/modelCapabilities.ts:254-268`).
5. **Trạng thái `GalleryView.tsx` cho Layered SVG có raster preview**:
   - `[SRC] src/lib/features/gallery/galleryMapper.ts:154-161` đặt `hasSvgOnlyPreview = false` khi có cả `url` (raster preview) và `svgAsset.storagePath`.
   - `[SRC] src/app/features/gallery/components/GalleryView.tsx:237-239` tính `isSvgOnly = Boolean(img.hasSvgOnlyPreview || (!img.url && img.svgAsset?.storagePath))`. Khi `!isSvgOnly`, nhánh `<Image>` ở dòng `268-274` hiển thị ảnh raster, còn thanh badge góc trên-trái (`[SRC] src/app/features/gallery/components/GalleryView.tsx:278-300`) chỉ render `resolution`, `legacy`, `layers`, `perception` mà thiếu badge `SVG`. Icon `FileCode2` đã được import sẵn tại `[SRC] src/app/features/gallery/components/GalleryView.tsx:15`.
6. **Ngân sách kích thước file sau Prettier (`TC-13` & `.agents/rules/01-coding.md:100-106`)**:
   - Hiện tại: `useStudioSettings.ts` = 165L, `useImageGenStudio.ts` = 269L, `useImageStudioActions.ts` = 267L, `GalleryView.tsx` = 372L. Sau khi thêm thay đổi và chạy Prettier, mọi hook vẫn `<= 285` dòng (cách xa trần `350L` của `TC-13`) và `GalleryView.tsx` ở mức `~378` dòng (trong mục tiêu `200–400L`, dưới trần `500L`).

#### Cross-Task Dependencies

- **Independent Critic Pass (`CRITIC_REQUIRED: yes`)**: Plan có file `[NEW] supabase/migrations/20261210120000_gallery_and_messages_indexes.sql` nên theo `.agents/rules/05-plan-review.md` §3 sẽ trải qua Primary `@reviewer` → `Awaiting Critic` → Independent Critic Pass trước khi mở khóa repo.
- **Triển khai DB trên Production**: Sau khi merge/deploy code, cần áp dụng migration `20261210120000_gallery_and_messages_indexes.sql` lên Supabase production (`supabase db push` hoặc Supabase Dashboard SQL Editor) để khắc phục thực tế lỗi `57014` trên `https://www.vikini.net`.

---

### 4. Bảng Verified Versions

| Công nghệ / Thư viện     | Phiên bản thực tế     | Nguồn xác minh                                                                                                                         | Ghi chú tương thích 2026                                                                                         |
| :----------------------- | :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| Next.js                  | `^16.4.0`             | `[SRC] package.json:64`                                                                                                                | App Router, `useSearchParams()` trong client hooks                                                               |
| React / React DOM        | `^19.2.3`             | `[SRC] package.json:69-70`                                                                                                             | Automatic state batching (`setBatchQuota` + `setQuotaLoaded` cùng 1 render)                                      |
| TypeScript               | `^5.9.3`              | `[SRC] package.json:115`                                                                                                               | `strict: true`, cấm `any`                                                                                        |
| `@supabase/supabase-js`  | `^2.89.0`             | `[SRC] package.json:52`                                                                                                                | Hỗ trợ `.not("meta", "is", null)` trên PostgREST filter builder                                                  |
| Supabase CLI             | `^2.118.0`            | `[SRC] package.json:112`, `[URL] https://supabase.com/docs/guides/deployment/database-migrations`                                      | Migration mặc định chạy trong transaction block; dùng `CREATE INDEX IF NOT EXISTS` (không dùng `CONCURRENTLY`)   |
| PostgreSQL (Supabase)    | PG 15/16+             | `[URL] https://www.postgresql.org/docs/current/indexes-partial.html`, `[URL] https://www.postgresql.org/docs/current/sql-analyze.html` | Hỗ trợ partial index với `WHERE ... IS NOT NULL AND (...)` và cho phép `ANALYZE` trong khối `BEGIN; ... COMMIT;` |
| Tailwind CSS             | `^4.1.18`             | `[SRC] package.json:53`                                                                                                                | Dùng token cú pháp `bg-(--overlay)`, `text-(--on-overlay)`                                                       |
| Lucide React             | `^0.562.0`            | `[SRC] package.json:62`                                                                                                                | `FileCode2` đã import sẵn tại `src/app/features/gallery/components/GalleryView.tsx:15`                           |
| Vitest / Testing Library | `^4.1.12` / `^16.3.1` | `[SRC] package.json:88,117`                                                                                                            | Hỗ trợ `renderHook`, `act`, `vi.mock` cho hook & route tests                                                     |
| Prettier / ESLint        | `^3.7.4` / `^9.39.2`  | `[SRC] package.json:101,111`                                                                                                           | Bắt buộc chạy `npx prettier --write` + `--check` trước `npm run verify`                                          |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### `[NEW]` Tạo Mới

- `[NEW] supabase/migrations/20261210120000_gallery_and_messages_indexes.sql` — Migration idempotent bổ sung 4 index (2 composite + 2 partial gallery index) và `ANALYZE` trên `public.conversations`, `public.messages`.
- `[NEW] src/app/features/image-gen/components/hooks/useStudioSettings.test.ts` — Co-located unit tests kiểm chứng guard `quotaLoaded || hasByokKey` cho luồng handoff URL (`upscale`/`layers`/`perception`), BYOK, Pro/Admin, Basic fail-closed, và fallback khi `/api/batch-gen-quota` lỗi.

#### `[MODIFY]` Chỉnh Sửa

- `[MODIFY] src/app/api/gallery/route.ts` — Thêm `.not("meta", "is", null)` trước `.or(...)` trong truy vấn `messages`.
- `[MODIFY] src/app/api/gallery/route.test.ts` — Thêm `"not"` vào inline mock chain (`src/app/api/gallery/route.test.ts:462`), thêm assertion kiểm chứng `.not("meta", "is", null)` được áp dụng và negative probe mã lỗi PostgreSQL `57014`.
- `[MODIFY] src/app/features/image-gen/components/hooks/useStudioSettings.ts` — Thêm state `quotaLoaded` (`false`), xuất `quotaLoaded` & `setQuotaLoaded`, và chặn 2 `useEffect` (default model & coercion) chạy trước khi `quotaLoaded || hasByokKey`.
- `[MODIFY] src/app/features/image-gen/components/hooks/imageStudioTypes.ts` — Thêm prop tùy chọn `setQuotaLoaded?: Dispatch<SetStateAction<boolean>>` vào `UseImageStudioActionsParams`.
- `[MODIFY] src/app/features/image-gen/components/hooks/useImageStudioActions.ts` — Destructure `setQuotaLoaded` và gọi `setQuotaLoaded?.(true)` trong khối `finally` của `fetchBatchQuota` (kèm guard `!isUnmountedRef.current`).
- `[MODIFY] src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts` — Bổ sung unit test cho `fetchBatchQuota()` (cập nhật `setQuotaLoaded(true)` cả khi thành công lẫn khi HTTP 500/throw, và không gọi sau unmount).
- `[MODIFY] src/app/features/image-gen/components/hooks/useImageGenStudio.ts` — Tách `setQuotaLoaded` khỏi `publicSettings` và truyền vào `useImageStudioActions`.
- `[MODIFY] src/app/features/gallery/components/GalleryView.tsx` — Render badge `SVG` gọn với `FileCode2` ở góc trên-trái thẻ khi `Boolean(img.svgAsset?.storagePath) && !isSvgOnly`.
- `[MODIFY] src/app/features/gallery/components/GalleryView.test.tsx` — Mở rộng test chứng minh Layered SVG có raster preview hiện đúng 1 badge `SVG`, SVG-only không trùng lặp badge `SVG`, và ảnh raster thường không hiện badge `SVG`.
- `[MODIFY] docs/database-schema.md` — Cập nhật danh sách index tại mục `2.3 conversations`, `2.4 messages`, và `4. Indexes`.
- `[MODIFY] docs/security.md` — Ghi chú xác nhận migration `20261210120000_gallery_and_messages_indexes.sql` chỉ bổ sung index hiệu năng, không tạo bảng mới và giữ nguyên `service_role`-only RLS trên `conversations` & `messages`.
- `[MODIFY] docs/CHANGELOG.md` — Ghi mục mới cho cả 3 bản sửa lỗi + migration.
- `[MODIFY] docs/lessons-learned.md` — Bổ sung bài học dưới mục `## Database and Queries` (`docs/lessons-learned.md:357`) theo `/post-fix` protocol.

#### `[DELETE]` Xóa

- Không có.

---

### 6. Caller-First Design Sketch

#### Bug 1 — SQL Migration & Gallery Query Alignment

```sql
-- supabase/migrations/20261210120000_gallery_and_messages_indexes.sql
BEGIN;

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
  ON public.conversations (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created_at
  ON public.messages (conversation_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_messages_gallery_created_at
  ON public.messages (created_at DESC, id DESC)
  WHERE meta IS NOT NULL
    AND (
      (meta->>'type' = 'image_gen')
      OR (meta->>'type' = 'image_edit')
      OR (meta->>'imageUrl' IS NOT NULL)
      OR (meta->'attachment'->>'url' IS NOT NULL)
      OR (meta->'svgAsset'->>'storagePath' IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS idx_messages_gallery_conv_created
  ON public.messages (conversation_id, created_at DESC, id DESC)
  WHERE meta IS NOT NULL
    AND (
      (meta->>'type' = 'image_gen')
      OR (meta->>'type' = 'image_edit')
      OR (meta->>'imageUrl' IS NOT NULL)
      OR (meta->'attachment'->>'url' IS NOT NULL)
      OR (meta->'svgAsset'->>'storagePath' IS NOT NULL)
    );

ANALYZE public.conversations;
ANALYZE public.messages;

COMMIT;
```

Call site tại `src/app/api/gallery/route.ts`:

```ts
let query = supabase
  .from("messages")
  .select(/* unchanged explicit FK inner join */)
  .eq("conversations.user_id", userId)
  .neq("conversations.model", MODEL_IDS.USER_TEMPLATES_STORE)
  .not("meta", "is", null)
  .or(
    "meta->>type.eq.image_gen,meta->>type.eq.image_edit,meta->>imageUrl.not.is.null,meta->attachment->>url.not.is.null,meta->svgAsset->>storagePath.not.is.null"
  )
  .order("created_at", { ascending: false })
  .order("id", { ascending: false });
```

#### Bug 2 — `useStudioSettings` & `useImageStudioActions` Access-Resolution Handoff

Call site từ `useImageGenStudio.ts`:

```ts
const settings = useStudioSettings();
const { setBatchQuota, setQuotaLoaded, ...publicSettings } = settings;
// ...
useImageStudioActions({
  // ...existing params
  setBatchQuota,
  setQuotaLoaded,
  addToPromptHistory,
});
```

Trong `useImageStudioActions.ts`:

```ts
const fetchBatchQuota = useCallback(async () => {
  try {
    const quota = await fetchStudioBatchQuota((e) =>
      logger.warn("Failed to fetch batch quota:", e)
    );
    if (quota && !isUnmountedRef.current) {
      setBatchQuota(quota);
    }
  } finally {
    if (!isUnmountedRef.current) {
      setQuotaLoaded?.(true);
    }
  }
}, [setBatchQuota, setQuotaLoaded]);
```

Trong `useStudioSettings.ts`:

```ts
const [quotaLoaded, setQuotaLoaded] = useState(false);
// ...
const accessResolved = quotaLoaded || hasByokKey;

useEffect(() => {
  if (!accessResolved) {
    return;
  }
  if (!hasUserSelectedModelRef.current) {
    setModel(resolveDefaultStudioModel(accessCtx));
  }
}, [accessCtx, accessResolved]);

useEffect(() => {
  if (!accessResolved) {
    return;
  }
  const coerced = coerceStudioSettingsForAccess(/* unchanged snapshot */, accessCtx, {
    userSelectedModel: hasUserSelectedModelRef.current,
  });
  // apply coerced fields with explicit braces
}, [accessCtx, accessResolved, model, mode, resolution, mimeType, background, thinkingLevel, searchTypes, numberOfImages, maskActive]);
```

#### Bug 3 — `GalleryView.tsx` Top-Left Badge Strip

```tsx
{
  Boolean(img.svgAsset?.storagePath) && !isSvgOnly && (
    <span className="inline-flex items-center gap-0.5 rounded bg-(--overlay) px-1.5 py-0.5 text-xs font-semibold text-(--on-overlay)">
      <FileCode2 aria-hidden="true" className="h-3 w-3" />
      SVG
    </span>
  );
}
```

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [ ] **Bước 1 (Bug 1 — SQL Migration)**: Tạo `supabase/migrations/20261210120000_gallery_and_messages_indexes.sql` với 4 câu lệnh `CREATE INDEX IF NOT EXISTS` (`idx_conversations_user_updated`, `idx_messages_conversation_created_at`, `idx_messages_gallery_created_at`, `idx_messages_gallery_conv_created`) và `ANALYZE public.conversations; ANALYZE public.messages;` trong khối `BEGIN; ... COMMIT;` (không dùng `CONCURRENTLY`).
- [ ] **Bước 2 (Bug 1 — Gallery Route & Test)**: Thêm `.not("meta", "is", null)` trước `.or(...)` trong `src/app/api/gallery/route.ts`. Cập nhật `src/app/api/gallery/route.test.ts` (bổ sung `"not"` vào mảng `methods` ở dòng 462, thêm assertion `.not("meta", "is", null)`, và thêm test mã lỗi PostgreSQL `57014`).
- [ ] **Bước 3 (Bug 2 — Studio Settings & Actions Wiring)**:
  - Cập nhật `src/app/features/image-gen/components/hooks/useStudioSettings.ts`: thêm `quotaLoaded` / `setQuotaLoaded`, guard `if (!accessResolved) { return; }` cho 2 `useEffect` (default model & coercion), dùng dấu `{}` chuẩn ESLint `curly`, xuất `quotaLoaded` và `setQuotaLoaded`.
  - Cập nhật `src/app/features/image-gen/components/hooks/imageStudioTypes.ts`: thêm `setQuotaLoaded?: Dispatch<SetStateAction<boolean>>`.
  - Cập nhật `src/app/features/image-gen/components/hooks/useImageStudioActions.ts`: bọc `fetchBatchQuota` trong `try ... finally` để gọi `setQuotaLoaded?.(true)` khi `!isUnmountedRef.current`.
  - Cập nhật `src/app/features/image-gen/components/hooks/useImageGenStudio.ts`: tách `setQuotaLoaded` khỏi `publicSettings` và truyền vào `useImageStudioActions`.
- [ ] **Bước 4 (Bug 2 — Co-Located Hook Tests)**: Tạo `src/app/features/image-gen/components/hooks/useStudioSettings.test.ts` và bổ sung test `fetchBatchQuota` trong `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts`.
- [ ] **Bước 5 (Bug 3 — Gallery SVG Badge & Test)**: Thêm badge `SVG` vào thanh badge góc trên-trái của `src/app/features/gallery/components/GalleryView.tsx` khi `Boolean(img.svgAsset?.storagePath) && !isSvgOnly`, và cập nhật `src/app/features/gallery/components/GalleryView.test.tsx`.
- [ ] **Bước 6 (Living Docs)**: Cập nhật `docs/database-schema.md`, `docs/security.md`, `docs/CHANGELOG.md`, và `docs/lessons-learned.md` (mục `## Database and Queries`).
- [ ] **Bước 7 (Format, Verify & Visual QA)**: Chạy `npx prettier --write` + `npx prettier --check` trên tất cả file đã sửa/tạo, kiểm tra giới hạn số dòng hook (`<= 300L` / trần `350L`), chạy `npm run verify`, và chạy Playwright Visual QA qua `node scripts/visual-qa-runner.mjs` rồi gọi `read_file` kiểm tra ảnh `.png` (Desktop `1440×900` & Mobile `375×812` × Dark & Light).

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| ID             | Thành phần                                                        | Đầu vào / Kịch bản                                                                                                                                                                | Đầu ra & Hành vi mong đợi (Pass Criteria)                                                                                                                                                                                                                                         | Failure Mode / Boundary                                                                  |
| :------------- | :---------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| **TC-BUG1-01** | `GET /api/gallery` (`route.test.ts`)                              | Request hợp lệ `GET /api/gallery?limit=20&offset=0`                                                                                                                               | Query builder gọi `.not("meta", "is", null)` cùng `.eq("conversations.user_id", lowercasedEmail)`, `.neq("conversations.model", MODEL_IDS.USER_TEMPLATES_STORE)`, `.or(...)`, `.order("created_at", { ascending: false })`, `.order("id", { ascending: false })`. Trả HTTP `200`. | Fail nếu thiếu `.not("meta", "is", null)` hoặc mock chain ném `TypeError`.               |
| **TC-BUG1-02** | `GET /api/gallery` (`route.test.ts`)                              | DB trả về lỗi `{ code: "57014", message: "canceling statement due to statement timeout" }`                                                                                        | Trả HTTP `500`, `{ success: false, error: { message: "Failed to fetch gallery", ... } }`; ghi log server; không rò rỉ chuỗi lỗi PostgreSQL thô ra response body.                                                                                                                  | Fail nếu trả 200 hoặc rò rỉ `"57014"` / `"canceling statement"` ra JSON response.        |
| **TC-BUG1-03** | SQL Migration (`20261210120000_gallery_and_messages_indexes.sql`) | Kiểm tra tĩnh nội dung SQL                                                                                                                                                        | Có đủ 4 câu `CREATE INDEX IF NOT EXISTS`, không chứa `CONCURRENTLY`, bọc trong `BEGIN; ... COMMIT;`, có `ANALYZE public.conversations; ANALYZE public.messages;`, và không đụng tới RLS/GRANT.                                                                                    | Fail nếu xuất hiện `CONCURRENTLY` hoặc thiếu `IF NOT EXISTS`.                            |
| **TC-BUG2-01** | `useStudioSettings` (`useStudioSettings.test.ts`)                 | Handoff `setMode("upscale")` (và kiểm tra cả `"layers"`, `"perception"`) khi `quotaLoaded === false` & `hasByokKey === false`                                                     | `result.current.mode` giữ nguyên `"upscale"` / `"layers"` / `"perception"` (KHÔNG bị ép về `"create"`), `result.current.quotaLoaded === false`.                                                                                                                                   | Fail nếu `mode` bị ghi đè về `"create"` trước khi quota load xong.                       |
| **TC-BUG2-02** | `useStudioSettings` (`useStudioSettings.test.ts`)                 | Sau TC-BUG2-01, cập nhật `setBatchQuota({ rank: "pro", ... })` (và case `"admin"`) + `setQuotaLoaded(true)`                                                                       | `mode` giữ nguyên `"upscale"`, `model` tự chuyển sang `"gemini-nano-banana-3"`, `nb3Unlocked === true`.                                                                                                                                                                           | Fail nếu `mode` về `"create"` hoặc `model` kẹt ở `"gemini-nano-banana-2.1"`.             |
| **TC-BUG2-03** | `useStudioSettings` (`useStudioSettings.test.ts`)                 | Sau TC-BUG2-01, người dùng `basic` không có BYOK: `setBatchQuota({ rank: "basic", ... })` + `setQuotaLoaded(true)`                                                                | Coercion kích hoạt: `mode` bị ép về `"create"`, `model` là `"gemini-nano-banana-2.1"`, `nb3Unlocked === false`.                                                                                                                                                                   | Fail nếu `basic` không BYOK vẫn giữ `mode === "upscale"` sau khi `quotaLoaded === true`. |
| **TC-BUG2-04** | `useStudioSettings` (`useStudioSettings.test.ts`)                 | Sau TC-BUG2-01, API quota thất bại: `batchQuota` giữ mặc định `"basic"`, chỉ gọi `setQuotaLoaded(true)`                                                                           | Coercion kích hoạt fail-closed: `mode` bị ép về `"create"`, `model === "gemini-nano-banana-2.1"`.                                                                                                                                                                                 | Fail nếu lỗi mạng khiến người dùng `basic` kẹt mãi ở chế độ NB3.                         |
| **TC-BUG2-05** | `useStudioSettings` (`useStudioSettings.test.ts`)                 | Người dùng có BYOK trong `localStorage["vikini-gemini-key"]`, `quotaLoaded === false`, gọi `setMode("upscale")`                                                                   | `hasByokKey === true` mở khóa `accessResolved`, `mode` giữ nguyên `"upscale"`, `model` nâng lên `"gemini-nano-banana-3"`. Nếu sau đó quota trả về `"not_whitelisted"` + `setQuotaLoaded(true)`, coercion hạ về `"create"` + `"gemini-nano-banana-2.1"`.                           | Fail nếu BYOK bị ép về `"create"` hoặc `not_whitelisted` không bị hạ quyền.              |
| **TC-BUG2-06** | `useImageStudioActions` (`useImageStudioActions.test.ts`)         | Gọi `fetchBatchQuota()` trong 3 tình huống: (a) HTTP 200 `{ rank: "pro", ... }`, (b) HTTP 500 / network error, (c) unmount trước khi fetch resolve                                | (a) Gọi `setBatchQuota(quota)` và `setQuotaLoaded(true)`. (b) Không gọi `setBatchQuota`, vẫn gọi `setQuotaLoaded(true)` trong `finally`. (c) Không gọi `setBatchQuota` lẫn `setQuotaLoaded` sau unmount.                                                                          | Fail nếu lỗi API không gọi `setQuotaLoaded(true)` hoặc rò rỉ `setState` sau unmount.     |
| **TC-BUG3-01** | `GalleryView` (`GalleryView.test.tsx`)                            | Render card Layered SVG có raster preview (`url: "https://cdn/preview.png"`, `resolution: "2K"`, `svgAsset: { storagePath: "u/c/vec.svg", ... }`, `hasSvgOnlyPreview: undefined`) | Card hiển thị `<img src="https://cdn/preview.png">` (không render placeholder SVG-only) VÀ thanh badge góc trên-trái hiển thị cả `"2K"` lẫn badge `"SVG"` có icon Lucide (`aria-hidden="true"`), không có class `uppercase`.                                                      | Fail nếu thiếu chữ `"SVG"` trên card có raster preview.                                  |
| **TC-BUG3-02** | `GalleryView` (`GalleryView.test.tsx`)                            | Render 1 card SVG-only (`url: ""`, `hasSvgOnlyPreview: true`, `svgAsset.storagePath`) và 1 card raster thường (không có `svgAsset`)                                               | Card SVG-only hiển thị đúng **1** nhãn `"SVG"` (placeholder trung tâm, không lặp ở góc trên-trái); card raster thường hiển thị **0** nhãn `"SVG"`.                                                                                                                                | Fail nếu SVG-only bị lặp 2 nhãn `"SVG"` hoặc ảnh raster thường bị gán nhầm `"SVG"`.      |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Co-Located Unit Tests

1. `src/app/api/gallery/route.test.ts` (cạnh `route.ts`) — `TC-BUG1-01`, `TC-BUG1-02`.
2. `src/app/features/image-gen/components/hooks/useStudioSettings.test.ts` (cạnh `useStudioSettings.ts`) — `TC-BUG2-01`..`TC-BUG2-05`.
3. `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts` (cạnh `useImageStudioActions.ts`) — `TC-BUG2-06`.
4. `src/app/features/gallery/components/GalleryView.test.tsx` (cạnh `GalleryView.tsx`) — `TC-BUG3-01`, `TC-BUG3-02`.

#### Lệnh Kiểm Chứng Tuần Tự (PowerShell 5.1 — Dùng `;`, CẤM `&&`)

```powershell
# 1. Format & verify Prettier FIRST (tránh hồi quy TC-13 sau lint-staged)
npx prettier --write src/app/api/gallery/route.ts src/app/api/gallery/route.test.ts src/app/features/image-gen/components/hooks/useStudioSettings.ts src/app/features/image-gen/components/hooks/useStudioSettings.test.ts src/app/features/image-gen/components/hooks/imageStudioTypes.ts src/app/features/image-gen/components/hooks/useImageStudioActions.ts src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts src/app/features/image-gen/components/hooks/useImageGenStudio.ts src/app/features/gallery/components/GalleryView.tsx src/app/features/gallery/components/GalleryView.test.tsx docs/database-schema.md docs/security.md docs/CHANGELOG.md docs/lessons-learned.md
npx prettier --check src/app/api/gallery/route.ts src/app/api/gallery/route.test.ts src/app/features/image-gen/components/hooks/useStudioSettings.ts src/app/features/image-gen/components/hooks/useStudioSettings.test.ts src/app/features/image-gen/components/hooks/imageStudioTypes.ts src/app/features/image-gen/components/hooks/useImageStudioActions.ts src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts src/app/features/image-gen/components/hooks/useImageGenStudio.ts src/app/features/gallery/components/GalleryView.tsx src/app/features/gallery/components/GalleryView.test.tsx docs/database-schema.md docs/security.md docs/CHANGELOG.md docs/lessons-learned.md

# 2. Targeted co-located unit tests (Wiring + Negative Probes)
npx vitest run src/app/api/gallery/route.test.ts src/app/features/image-gen/components/hooks/useStudioSettings.test.ts src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts src/app/features/gallery/components/GalleryView.test.tsx --reporter=dot

# 3. Line-count guard check (TC-13: hooks <= 350L, target <= 300L; UI <= 500L)
Get-Content src/app/features/image-gen/components/hooks/useStudioSettings.ts,src/app/features/image-gen/components/hooks/useImageGenStudio.ts,src/app/features/image-gen/components/hooks/useImageStudioActions.ts,src/app/features/gallery/components/GalleryView.tsx | Out-Null; @("src/app/features/image-gen/components/hooks/useStudioSettings.ts","src/app/features/image-gen/components/hooks/useImageGenStudio.ts","src/app/features/image-gen/components/hooks/useImageStudioActions.ts","src/app/features/gallery/components/GalleryView.tsx") | ForEach-Object { "{0}: {1} lines" -f $_, (Get-Content $_).Count }

# 4. SQL migration static probe (NP-1: zero CONCURRENTLY, 4 CREATE INDEX IF NOT EXISTS, ANALYZE)
Select-String -Path supabase/migrations/20261210120000_gallery_and_messages_indexes.sql -Pattern "CONCURRENTLY|CREATE INDEX IF NOT EXISTS|ANALYZE"

# 5. Full repository gate (type-check + lint + full test suite)
npm run type-check; npm run lint; npm run test:run
```

#### Wiring Probes & Negative Probes Bắt Buộc (`.agents/agents/reviewer/evidence-bar.md` §4.5.3)

- **WP-1 (Gallery Query Alignment)**: `route.test.ts` khẳng định `.not("meta", "is", null)` được gọi cùng chuỗi filter & sort.
- **WP-2 (Quota Resolution Wiring)**: `useStudioSettings.test.ts` + `useImageStudioActions.test.ts` khẳng định `setQuotaLoaded(true)` được nối từ `fetchBatchQuota` `finally` sang `useStudioSettings`.
- **WP-3 (SVG Badge Render)**: `GalleryView.test.tsx` khẳng định badge `SVG` hiển thị đúng trên thẻ Layered SVG có raster preview.
- **NP-1 (No `CONCURRENTLY` in Migration)**: Lệnh `Select-String` xác nhận 0 kết quả khớp `CONCURRENTLY` và đủ 4 `CREATE INDEX IF NOT EXISTS`.
- **NP-2 (Gallery `57014` Error Isolation)**: `route.test.ts` mô phỏng `{ code: "57014", message: "canceling statement due to statement timeout" }` và khẳng định HTTP `500` không rò rỉ thông báo SQL thô.
- **NP-3 (Basic Fail-Closed & Quota-Error Fail-Closed)**: `useStudioSettings.test.ts` khẳng định khi `quotaLoaded` chuyển `true` với `rank: "basic"` (hoặc fetch thất bại giữ default `"basic"`) và `!hasByokKey`, `mode: "upscale"` bị hạ về `"create"`; `useImageStudioActions.test.ts` khẳng định unmount trước khi resolve không gọi `setQuotaLoaded`.
- **NP-4 (No Duplicate / False-Positive SVG Badge)**: `GalleryView.test.tsx` khẳng định SVG-only chỉ có 1 chữ `"SVG"` và ảnh raster thường không có badge `"SVG"`.

#### Visual QA Gate (Bắt buộc cho `GalleryView.tsx` theo `.agents/rules/03-ui.md:121-128`)

- Chạy kịch bản Playwright scratch (ngoài git) thông qua `node scripts/visual-qa-runner.mjs --script <scratch-path>` mock `/api/gallery` trả về 3 loại thẻ (Layered SVG + raster preview `2K`, SVG-only, và ảnh raster thường).
- Chụp 4 ảnh `.png` ở **Desktop (`1440×900`)** và **Mobile (`375×812`)** × **Dark** & **Light**, kiểm tra `scrollWidth <= innerWidth`, sau đó gọi `read_file` trực tiếp trên cả 4 ảnh để đối chiếu tương phản `bg-(--overlay)`/`text-(--on-overlay)`, bố cục badge `2K` + `SVG`, và không tràn chữ.

#### Post-Deployment Production Verification (Sau Khi Áp Dụng Migration)

- Áp dụng `supabase/migrations/20261210120000_gallery_and_messages_indexes.sql` qua `supabase db push` hoặc Supabase Dashboard SQL Editor.
- Xác nhận trên production: `GET /api/gallery?limit=20&offset=0` và `offset=20` trả HTTP `200` (hết lỗi `57014`), `GET /api/conversations` giảm từ `~3.9s` xuống `< 300ms`, và `Open in Studio` từ `/gallery` giữ nguyên tab `upscale`/`layers`/`perception` cho tài khoản `pro`/`admin`.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro                                                                                               | Mức độ     | Nguyên nhân tiềm ẩn                                                                                                                     | Technical Control & Bằng chứng kiểm chứng                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| :--------------------------------------------------------------------------------------------------- | :--------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. `CREATE INDEX` khóa ghi tạm thời trên bảng `messages`/`conversations` lúc chạy migration**      | Trung bình | Supabase CLI chạy migration trong transaction block nên không dùng được `CONCURRENTLY`.                                                 | **Control**: Tách gọn 4 câu lệnh `CREATE INDEX IF NOT EXISTS` không tạo/sửa cột + `ANALYZE` trong 1 migration nhỏ (bảng hiện tại quy mô vài nghìn–chục nghìn dòng nên thời gian build index chỉ tính bằng mili-giây–vài giây), xác minh bằng **NP-1** không chứa `CONCURRENTLY` (`[SRC] supabase/migrations/20261208000000_openuncensored_and_default_model.sql:5,75` xác nhận quy ước `BEGIN; ... COMMIT;`).                                                                         |
| **2. PostgreSQL generic plan bỏ qua partial index khi PostgREST bind `$1`/`$2` cho `meta->>'type'`** | Trung bình | Sau 5 lượt chạy prepared statement, PostgreSQL có thể chuyển sang generic plan không chứng minh được hằng `'image_gen'`/`'image_edit'`. | **Control**: Tạo đồng thời **cặp** composite index (`idx_conversations_user_updated` + `idx_messages_conversation_created_at`) VÀ partial index (`idx_messages_gallery_conv_created` + `idx_messages_gallery_created_at`), kèm `.not("meta", "is", null)` tại `[SRC] src/app/api/gallery/route.ts:60-80` (verified by **WP-1**). Ngay cả ở generic plan, join `conversations -> messages` vẫn chạy Nested Loop Index Scan theo `conversation_id` của user thay vì Seq Scan toàn bảng. |
| **3. Chặn coercion quá lâu khiến user `basic` bị treo ở mode NB3 nếu `/api/batch-gen-quota` lỗi**    | Cao        | Nếu `setQuotaLoaded(true)` chỉ gọi ở nhánh `if (quota)`, khi API trả 500 hoặc lỗi mạng thì `quotaLoaded` mãi là `false`.                | **Control**: Gọi `setQuotaLoaded?.(true)` trong khối **`finally`** của `fetchBatchQuota()` (`[SRC] src/app/features/image-gen/components/hooks/useImageStudioActions.ts:83-88`) kèm guard `!isUnmountedRef.current`, kiểm chứng bằng **TC-BUG2-04**, **TC-BUG2-06**, và **NP-3**; đồng thời backend vẫn fail-closed HTTP `403` tại `[SRC] src/lib/features/image-gen/modelCapabilities.ts:254-268`.                                                                                   |
| **4. Hồi quy kích thước file sau Prettier (`TC-13` giới hạn 350L cho hooks) hoặc ESLint `curly`**    | Trung bình | `lint-staged` mở rộng dòng khi commit (đã từng xảy ra tại `[SRC] docs/lessons-learned.md:484-490`).                                     | **Control**: Mọi nhánh `if` mới dùng `{}` tường minh; chạy `npx prettier --write` + `npx prettier --check` và bước đếm dòng tự động trước `npm run verify` (mục Verification Plan bước 1 & 3). Dự kiến `useStudioSettings.ts` ~178L, `useImageGenStudio.ts` ~270L, `useImageStudioActions.ts` ~276L (đều `<= 300L`, cách trần `350L` hơn 70 dòng).                                                                                                                                    |
| **5. Trùng lặp chữ `"SVG"` trên thẻ SVG-only phá vỡ test hoặc rối UI**                               | Thấp       | Thẻ SVG-only đã render placeholder `"SVG"` ở `[SRC] src/app/features/gallery/components/GalleryView.tsx:262-266`.                       | **Control**: Điều kiện render chặt `Boolean(img.svgAsset?.storagePath) && !isSvgOnly`, kiểm chứng bằng **TC-BUG3-02** / **NP-4** và Visual QA Playwright trên Desktop + Mobile × Dark + Light.                                                                                                                                                                                                                                                                                        |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Lệnh kiểm chứng: `node scripts/verify-plan.mjs docs/plans/2026-12-10-fix-gallery-timeout-and-studio-handoff.md` → **exit 0**:
  - `[PASS] SECTIONS 7/7`
  - `[PASS] LINE_REF` (47/47 dẫn chiếu khớp codebase thật)
  - `[INFO] CRITIC_REQUIRED yes (supabase/migrations/20261210120000_gallery_and_messages_indexes.sql)`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`
- Revision 1: chưa có lỗi từ lượt thẩm định trước.

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                    | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | -------------- | ------- | ------------------------------------------------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | RISK_DISMISSED | [MINOR] | `src/app/api/gallery/route.ts:60-87`                                           | [SRC], [URL] | Kiểm tra khả năng PostgreSQL `predicate_implied_by` bỏ qua partial index khi PostgREST biên dịch `.not("meta", "is", null).or(...)` thành prepared statement có tham số `$N`. Bác bỏ rủi ro: `@supabase/postgrest-js` (`node_modules/@supabase/postgrest-js/src/PostgrestFilterBuilder.ts:632-635`) gửi `meta=not.is.null` (PostgREST dịch sang `IS NOT NULL`), PostgreSQL dùng custom plan khi chi phí generic plan cao hơn, và kế hoạch tạo song song cặp composite index không điều kiện (`idx_conversations_user_updated`, `idx_messages_conversation_created_at`) làm chốt chặn rơi về Nested Loop Index Scan theo `conversation_id` thay vì Seq Scan. Thêm `.not("meta", "is", null)` giữ nguyên tập kết quả vì cả 5 nhánh `OR` đều đòi hỏi `meta IS NOT NULL`.     |
| 2   | RISK_DISMISSED | [MINOR] | `supabase/migrations/20261208000000_openuncensored_and_default_model.sql:5,75` | [SRC], [URL] | Kiểm tra an toàn khối `BEGIN; ... COMMIT;` kèm `ANALYZE` trong migration mới. Bác bỏ rủi ro: PostgreSQL cho phép `ANALYZE` và `CREATE INDEX IF NOT EXISTS` (không `CONCURRENTLY`) chạy trong transaction block (`https://www.postgresql.org/docs/current/sql-analyze.html`), khớp đúng quy ước migration hiện hữu tại `supabase/migrations/20261208000000_openuncensored_and_default_model.sql:5,75`; 4 biểu thức JSONB (`->>`, `->`, `=`, `IS NOT NULL`) đều `IMMUTABLE` và 4 tên index mới không trùng danh sách tại `docs/database-schema.md:236,533-540`.                                                                                                                                                                                                             |
| 3   | RISK_DISMISSED | [MINOR] | `src/app/features/image-gen/components/hooks/useStudioSettings.ts:45-109`      | [SRC], [ADV] | Kiểm tra 3 kịch bản biên của `accessResolved = quotaLoaded \|\| hasByokKey`: (a) `not_whitelisted` có BYOK: `fetchStudioBatchQuota` (`src/lib/features/image-gen/studioNetworkHelpers.ts:255-263`) chấp nhận payload `{ rank: "not_whitelisted", maxBatchSize: 1, quotas: {} }` (`maxBatchSize > 0`), sau đó `canUseNb3Features` (`src/lib/features/image-gen/modelCapabilities.ts:198`) trả `false` nên coercion hạ về `create` + NB2.1 và backend vẫn chặn HTTP 403 tại `modelCapabilities.ts:258-260`; (b) unmount giữa chừng: guard `!isUnmountedRef.current` tại `useImageStudioActions.ts:70-88` ngăn `setState` sau unmount; (c) URL `?mode=edit_mask`: `edit_mask` không nằm trong `NB3_ONLY_MODES` (`modelCapabilities.ts:172-177`) nên không bị ép về `create`. |
| 4   | DEFECT         | [MINOR] | `src/lib/features/chat/messages.ts:245-250`                                    | [SRC]        | Mục 3.1 của kế hoạch mô tả `upsertMessage()` lọc theo `conversation_id` và sắp xếp `created_at DESC`, nhưng mã nguồn thật tại `src/lib/features/chat/messages.ts:245-250` chỉ gọi `.eq("conversation_id", conversationId).eq("meta->>clientMessageId", effectiveClientId).limit(1)` (không có `.order("created_at")`). Truy vấn vẫn tận dụng cột dẫn đầu `conversation_id` của `idx_messages_conversation_created_at`, nên không ảnh hưởng tính đúng đắn kỹ thuật của index.                                                                                                                                                                                                                                                                                              |
| 5   | DEFECT         | [MINOR] | `src/app/features/gallery/components/GalleryView.test.tsx:16-25`               | [SRC]        | Kiểu cục bộ của biến `mockImages` trong `GalleryView.test.tsx:16-25` chưa khai báo thuộc tính tùy chọn `resolution?: string;`. Khi triển khai `TC-BUG3-01` (truyền `resolution: "2K"`), cần bổ sung `resolution?: string;` vào khai báo kiểu `mockImages` trong `GalleryView.test.tsx` (tệp đã nằm trong danh sách `[MODIFY]`) để vượt qua `tsc --noEmit`.                                                                                                                                                                                                                                                                                                                                                                                                                |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                             | Kết quả | Bằng chứng          | Chi tiết                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------- | ------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan Completeness Gate (7 mục + Skills + Risks) | PASS    | [CMD], [SRC]        | `node scripts/verify-plan.mjs` đạt `SECTIONS 7/7`, 47/47 `LINE_REF` pass; đủ 4 skill/rule (`database-migration`, `api-patterns`, `vikini-debug`, `03-ui.md`); 4 rủi ro Cao/Trung bình đều ánh xạ tới technical control và Wiring/Negative Probe cụ thể.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| S1: Cold-start & Build                          | PASS    | [CMD], [SRC]        | `npm run type-check` exit 0; targeted Vitest (`route.test.ts`, `useImageStudioActions.test.ts`, `GalleryView.test.tsx`) đạt 48/48 pass; không thêm dependency mới hay biến `.env` mới (`package.json:52-117`); `eslint.config.mjs:91,126-143` xác nhận `curly: ["warn", "multi-line"]` và 4 rule `vikini-design/*` ở mức `error`. Ghi chú nền: `node scripts/verify-docs.mjs` pass mục `[1/5]`..`[4/5]` (Governance limits đạt chuẩn), chỉ cảnh báo kích thước sẵn có của `docs/CHANGELOG.md` (`154,759 bytes`).                                                                                                                                                         |
| S2: Runner Lifecycle & Teardown                 | PASS    | [SRC], [CMD]        | `useImageStudioActions.ts:70-81` quản lý `isUnmountedRef` và `clearInterval`; việc gọi `setQuotaLoaded?.(true)` trong `finally` được bảo vệ bởi `!isUnmountedRef.current`. `useImageStudioActions.test.ts:92-95` dọn timer/globals bằng `afterEach` (`vi.useRealTimers()`, `vi.unstubAllGlobals()`) và dùng `fetchStudioBatchQuota` thật (không mock vòng lặp).                                                                                                                                                                                                                                                                                                          |
| S3: Database & Temporal Logic                   | PASS    | [SRC], [URL], [ADV] | Đối chiếu `docs/database-schema.md:219-255,525-548` và `docs/security.md:29-49`: bảng `conversations` và `messages` giữ nguyên RLS `service_role`-only, không thêm bảng/cột/policy mới, không thay đổi FK `ON DELETE CASCADE` hay lưu trữ `TIMESTAMPTZ`. 4 index mới dùng `CREATE INDEX IF NOT EXISTS`, không dùng `CONCURRENTLY`, chạy `ANALYZE` trong `BEGIN; ... COMMIT;`.                                                                                                                                                                                                                                                                                            |
| S4: Cross-Task State Flow                       | PASS    | [SRC], [ADV]        | Soi trực tiếp `ImageGenStudio.tsx:33-60,205`, `useImageGenStudio.ts:36-38,70-88,111-161`, `useStudioSettings.ts:25-165`, `StudioComposer.tsx:138-160`, `StudioInspector.tsx:69-138`, `GalleryDetailDialog.tsx:257-297`, `useGalleryController.ts:135-146`: `setQuotaLoaded` là state setter ổn định nên `fetchBatchQuota` không gây vòng lặp effect ở `ImageGenStudio.tsx:45-47`; `useImageGenStudio.ts` tách `setQuotaLoaded` khỏi `publicSettings`; kích thước các hook sau Prettier (`useStudioSettings.ts` ~185L, `useImageGenStudio.ts` ~270L, `useImageStudioActions.ts` ~275L) đều thấp hơn trần `350L` (`TC-13`), và `GalleryView.tsx` (~378L) dưới trần `500L`. |
| S5: Security Boundary & 3-Tier Auth             | PASS    | [SRC], [ADV]        | `src/app/api/gallery/route.ts:34-38,55,74,89-101` xác thực `await auth()`, hạ chữ thường `userId`, dùng `getSupabaseAdmin()` từ `.server.ts`, không rò rỉ thông báo lỗi DB thô (kể cả mã `57014`). `src/app/api/batch-gen-quota/route.ts:13-24` xác thực phiên và ép fail-closed `not_whitelisted` cho hồ sơ thiếu. Hoãn coercion trên client không mở lỗ hổng phân quyền vì backend luôn kiểm tra độc lập bằng `evaluateImageStudioAccess` (`src/lib/features/image-gen/modelCapabilities.ts:254-268`).                                                                                                                                                                 |
| S6: External Resilience & Serverless Cap        | PASS    | [SRC], [ADV]        | `src/lib/features/image-gen/studioNetworkHelpers.ts:242-269` bắt mọi lỗi mạng/HTTP/JSON của `/api/batch-gen-quota` và trả `null`; khối `finally` tại `useImageStudioActions.ts` đảm bảo `setQuotaLoaded?.(true)` luôn chạy để hạ quyền fail-closed cho người dùng `basic` khi API quota lỗi. Lỗi `57014` trên `GET /api/gallery` được giải quyết tận gốc bằng index DB thay vì nới timeout.                                                                                                                                                                                                                                                                              |
| Domain: UI Tokens, A11y & Bilingual             | PASS    | [SRC]               | Badge `SVG` tại `GalleryView.tsx:278-300` dùng đúng token Vikini 3.0 (`bg-(--overlay)`, `text-(--on-overlay)`), cỡ chữ `text-xs` (`>= 12px`), không dùng class `uppercase`, tái sử dụng icon `FileCode2` (`GalleryView.tsx:15`) có `aria-hidden="true"`, điều kiện `Boolean(img.svgAsset?.storagePath) && !isSvgOnly` loại trừ tuyệt đối trùng lặp với nhánh placeholder `isSvgOnly` (`GalleryView.tsx:262-266`). Nhãn kỹ thuật `"SVG"` nhất quán với `GalleryView.tsx:265` (không cần khóa dịch mới). Kế hoạch có đủ bước Visual QA qua `scripts/visual-qa-runner.mjs` + `read_file` 4 ảnh `.png`.                                                                      |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời**:
  - Cơ chế: `ImageGenStudio` gọi `fetchBatchQuota()` lần đầu lúc mount và có thể gọi lại sau batch generation (`useImageStudioActions.ts:206`).
  - `T1`: `fetchBatchQuota()` lần 1 đang in-flight (chậm) | `T2`: `fetchBatchQuota()` lần 2 hoàn tất trước, gọi `setBatchQuota(q2)` + `setQuotaLoaded(true)` | `T3`: lần 1 hoàn tất sau với `rank` giống hệt (`pro`/`admin`/`basic` bất biến trong phiên) và gọi lại `setQuotaLoaded(true)` (idempotent).
  - Kết cục: Trạng thái `quotaLoaded` ổn định ở `true`, không gây khóa kẹt hay vòng lặp render -> An toàn.
- **Trục 2 — Khoảng trống check→use (TOCTOU)**:
  - Cơ chế: Người dùng `not_whitelisted` lưu sẵn BYOK key trong `localStorage["vikini-gemini-key"]` mở `/images?mode=upscale` trước khi `GET /api/batch-gen-quota` trả về.
  - `T1`: `refreshByokStatus()` đặt `hasByokKey = true` khiến `accessResolved = true` với `batchQuota.rank = "basic"` mặc định, UI tạm hiển thị `mode = "upscale"` và NB3 | `T2`: người dùng bấm Generate trước khi `/api/batch-gen-quota` về, hoặc `/api/batch-gen-quota` trả về `{ rank: "not_whitelisted", maxBatchSize: 1, quotas: {} }` | `T3`: backend `evaluateImageStudioAccess` (`src/lib/features/image-gen/modelCapabilities.ts:258-260`) từ chối ngay HTTP 403 `"Access pending approval."`; trên client, `fetchBatchQuota` cập nhật `batchQuota.rank = "not_whitelisted"` khiến `canUseNb3Features` (`modelCapabilities.ts:198`) trả `false` và coercion hạ `mode` về `"create"`, `model` về `"gemini-nano-banana-2.1"`.
  - Kết cục: Không thể vượt quyền trên server, và UI tự đồng bộ hạ quyền ngay khi quota trả về -> An toàn.
- **Trục 3 — Thất bại giữa chừng & thất bại của bước dọn dẹp**:
  - Cơ chế: Người dùng điều hướng rời khỏi `/images` trước khi `GET /api/batch-gen-quota` hoàn tất, hoặc `/api/batch-gen-quota` trả HTTP 500 / rớt mạng.
  - `T1`: `fetchBatchQuota()` gửi `fetch("/api/batch-gen-quota")` | `T2`: (a) Component unmount đặt `isUnmountedRef.current = true`, hoặc (b) mạng lỗi khiến `fetchStudioBatchQuota` ghi `logger.warn` và trả `null` | `T3`: Ở (a), cả `if (quota && !isUnmountedRef.current)` lẫn khối `finally` kiểm tra `!isUnmountedRef.current` nên không gọi `setBatchQuota`/`setQuotaLoaded` trên component đã unmount; ở (b), khối `finally` gọi `setQuotaLoaded?.(true)` khiến `useStudioSettings` chạy coercion fail-closed (`mode` về `"create"`, `model` về NB2.1).
  - Kết cục: Không rò rỉ state update sau unmount và không treo quyền NB3 khi API lỗi -> An toàn.
- **Trục 4 — Môi trường serverless**:
  - Cơ chế: Supabase/PostgreSQL prepared statements (`db-prepared-statements = true`) trên nhiều instance Vercel serverless gọi `GET /api/gallery`.
  - `T1`: Instance A/B chạy `GET /api/gallery` 5 lượt đầu với custom plan dùng partial index `idx_messages_gallery_conv_created` / `idx_messages_gallery_created_at` | `T2`: Lượt thứ 6+, PostgreSQL cân nhắc generic plan khi tham số `$N` của `meta->>'type'` ẩn hằng `'image_gen'`/`'image_edit'` | `T3`: Nếu generic plan đắt hơn custom plan, PostgreSQL tiếp tục chọn custom plan; ngay cả khi chuyển sang generic plan, cặp composite index `idx_conversations_user_updated` + `idx_messages_conversation_created_at` vẫn khóa truy vấn vào Nested Loop Index Scan theo `conversation_id` của user thay vì Seq Scan toàn bảng `messages`.
  - Kết cục: Loại bỏ nguyên nhân timeout `57014` không phụ thuộc vào trạng thái in-memory của serverless instance -> An toàn.

- **Commands Executed (Allowlist Read-Only)**:
  1. `node scripts/verify-plan.mjs docs/plans/2026-12-10-fix-gallery-timeout-and-studio-handoff.md` (exit 0)
  2. `npm run type-check; npx vitest run src/app/api/gallery/route.test.ts src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts src/app/features/gallery/components/GalleryView.test.tsx --reporter=dot` (exit 0 — 3 files, 48/48 tests passed)
  3. `git log -n 5 --oneline; npx eslint --print-config src/app/features/image-gen/components/hooks/useStudioSettings.ts` (exit 0)
  4. `npx vitest list --filesOnly` (exit 0)
  5. `node scripts/verify-docs.mjs` (exit 1 — `[1/5]`..`[4/5]` PASS; `[5/5]` cảnh báo kích thước sẵn có của `docs/CHANGELOG.md`)
  6. `git show c4c3875 --stat` (exit 0)

#### 4. Kết Luận

- Tổng số lỗi: **0 `[BLOCKER]`**, **0 `[MAJOR]`**, **2 `[MINOR]`** (không chặn).
- Vì kế hoạch có tệp migration DB (`supabase/migrations/20261210120000_gallery_and_messages_indexes.sql`, `CRITIC_REQUIRED yes`), chuyển trạng thái sang `Awaiting Critic` để phiên `@reviewer` độc lập thực hiện Independent Critic Pass theo `.agents/rules/05-plan-review.md` §3.

[AWAITING_CRITIC]

---

### Audit Run 2 (Independent Critic Pass)

[REVIEWER_MODEL: gemini-4-argon (critic)]

CRITIC_VERDICT: AGREE

#### 1. Output verify-plan.mjs & Kiểm Chứng Độc Lập

- Lệnh kiểm chứng: `node scripts/verify-plan.mjs docs/plans/2026-12-10-fix-gallery-timeout-and-studio-handoff.md` → **exit 0**:
  - `[PASS] SECTIONS 7/7`
  - `[PASS] LINE_REF` (47/47 dẫn chiếu khớp codebase thật)
  - `[INFO] CRITIC_REQUIRED yes (supabase/migrations/20261210120000_gallery_and_messages_indexes.sql)`
  - `[PASS] CRITIC_FLOOR 5 findings with valid file:line`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`
- Độc lập đối chiếu toàn bộ giả thuyết DB/SQL, PostgREST, bảo mật multi-tenant/RLS, race condition `quotaLoaded`, giới hạn kích thước hook (`<= 350L`) và Test Contract với mã nguồn thực tế (`src/types/database.types.ts`, `supabase/migrations/*`, `src/app/api/gallery/route.{ts,test.ts}`, `src/app/api/batch-gen-quota/route.ts`, `src/lib/core/batchGenQuota.ts`, `src/lib/features/image-gen/{modelCapabilities,studioNetworkHelpers}.ts`, `src/app/features/image-gen/components/{ImageGenStudio,StudioComposer,StudioInspector}.tsx`, `src/app/features/image-gen/components/hooks/{useStudioSettings,useImageGenStudio,useImageStudioActions,imageStudioTypes}.ts`, `src/app/features/gallery/components/{GalleryView,GalleryDetailDialog}.tsx`, `docs/{database-schema,security}.md`). Không phát hiện lỗi `[BLOCKER]` hay `[MAJOR]` nào bị sót từ Audit Run 1.

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                        | Bằng chứng          | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | -------------- | ------- | ------------------------------------------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | RISK_DISMISSED | [MINOR] | `src/types/database.types.ts:50-64`                                | [SRC], [CMD], [URL] | Kiểm tra độc lập cú pháp partial index PostgreSQL, tương thích kiểu cột, xung đột tên index và hành vi `predicate_implied_by` với PostgREST. Bác bỏ rủi ro: toàn bộ cột (`conversations.{user_id,updated_at}`, `messages.{conversation_id,created_at,id,meta}`) khớp chính xác `src/types/database.types.ts:50-64,452-460`; `git show HEAD:supabase/migrations` và `docs/database-schema.md:236,533-540` xác nhận không trùng tên trong 4 index mới; cả 5 nhánh JSONB (`->>`, `->`, `=`, `IS NOT NULL`) đều `IMMUTABLE` và thêm `.not("meta", "is", null)` bảo toàn tuyệt đối tập kết quả theo logic 3 giá trị SQL; `PostgrestFilterBuilder.ts:632-635` gửi `meta=not.is.null` (PostgREST biên dịch sang `IS NOT NULL`), và ngay cả khi PostgreSQL chuyển sang generic plan trên prepared statement, cặp composite index không điều kiện (`idx_conversations_user_updated`, `idx_messages_conversation_created_at`) vẫn giữ Nested Loop Index Scan theo `user_id`/`conversation_id`. Migration bọc trong `BEGIN; ... COMMIT;` kèm `IF NOT EXISTS` và `ANALYZE` (không `CONCURRENTLY`), idempotent và rollback an toàn bằng `DROP INDEX IF EXISTS`. |
| 2   | RISK_DISMISSED | [MINOR] | `src/lib/core/batchGenQuota.ts:31-36`                              | [SRC], [ADV]        | Kiểm tra độc lập race condition `not_whitelisted` + BYOK (`hasByokKey === true`, `quotaLoaded === false`). Bác bỏ rủi ro: `BATCH_GEN_LIMITS.not_whitelisted` tại `src/lib/core/batchGenQuota.ts:35` trả `{ maxBatchSize: 1, quotas: {} }`, thỏa mãn kiểm tra `p.maxBatchSize > 0` tại `src/lib/features/image-gen/studioNetworkHelpers.ts:255-263`, do đó `fetchBatchQuota()` ghi đè `batchQuota.rank` từ `"basic"` sang `"not_whitelisted"`; lập tức `canUseNb3Features` (`src/lib/features/image-gen/modelCapabilities.ts:198`) trả `false` và coercion hạ UI về `create` + NB2.1. Trong khoảng thời gian request đang in-flight, backend `evaluateImageStudioAccess` (`src/lib/features/image-gen/modelCapabilities.ts:258-260`) vẫn từ chối độc lập với HTTP 403.                                                                                                                                                                                                                                                                                                                                                                              |
| 3   | RISK_DISMISSED | [MINOR] | `src/app/api/gallery/route.ts:34-87`                               | [SRC]               | Kiểm tra cô lập multi-tenant & RLS trên `GET /api/gallery` và bảng `conversations`/`messages`. Bác bỏ rủi ro: route xác thực `await auth()`, chuẩn hóa chữ thường `userId`, dùng `getSupabaseAdmin()` (`src/lib/core/supabase.server.ts`), ràng buộc `!inner` join trên `conversations!messages_conversation_id_fkey!inner` kèm `.eq("conversations.user_id", userId)` và không rò rỉ thông báo lỗi PostgreSQL thô khi catch (`route.ts:89-101`). Migration chỉ bổ sung index, giữ nguyên RLS `service_role`-only (`docs/security.md:34-35`, `supabase/migrations/20261012000000_rls_security_audit_cycle_2.sql:5-43`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 4   | DEFECT         | [MINOR] | `src/app/features/image-gen/components/StudioComposer.tsx:154-175` | [SRC]               | Khi người dùng `pro`/`admin` (không BYOK) hạ cánh vào `/images?mode=upscale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | layers | perception`, trong khoảng ~100ms chờ `GET /api/batch-gen-quota` hoàn tất (`quotaLoaded === false`), `mode`được giữ nguyên nhưng`nb3Unlocked`tạm thời là`false`, khiến tab mode đang chọn thoáng hiển thị `aria-selected="true"`kèm`disabled`cho đến khi quota trả về và tự mở khóa. Đây chỉ là trạng thái hiển thị thoáng qua (không làm mất`mode`handoff, không mở lỗ hổng bảo mật) nên ở mức`[MINOR]`, không chặn phê duyệt. |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                                             | Kết quả | Bằng chứng          | Chi tiết                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------- | ------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục + Skills + Risks + Test Contract) | PASS    | [CMD], [SRC]        | `verify-plan.mjs` pass 7/7 mục, 47/47 `LINE_REF`; đầy đủ 4 skill/rule bắt buộc; mọi rủi ro Cao/Trung bình gắn với technical control và probe (`WP-1..3`, `NP-1..4`); đọc toàn bộ `src/app/api/gallery/route.test.ts:1-698` xác nhận dòng `462` là inline mock chain duy nhất thiếu `"not"`.                                                                                                                                                                        |
| S1: Cold-start & Build                                          | PASS    | [CMD], [SRC]        | Chạy độc lập `npm run type-check` (exit 0) và Vitest 3 tệp liên quan (`route.test.ts`, `useImageStudioActions.test.ts`, `GalleryView.test.tsx`: 48/48 pass). Kiểm tra `eslint.config.mjs:91,126-143` xác nhận `curly` và 4 rule `vikini-design/*`. Kích thước hook dự kiến sau Prettier (`useStudioSettings.ts` ~180L, `useImageGenStudio.ts` ~271L, `useImageStudioActions.ts` ~276L) đều dưới trần `350L` (`TC-13`), `GalleryView.tsx` (~378L) dưới trần `500L`. |
| S2: Runner Lifecycle & Teardown                                 | PASS    | [SRC], [CMD]        | `useImageStudioActions.ts:70-88` bảo vệ `setBatchQuota` và `setQuotaLoaded?.(true)` trong `finally` bằng `!isUnmountedRef.current`; `setQuotaLoaded` là setter ổn định từ `useState` nên `fetchBatchQuota` không gây vòng lặp effect tại `ImageGenStudio.tsx:45-47`. `useImageStudioActions.test.ts:92-95` dọn timer/globals bằng `afterEach`.                                                                                                                     |
| S3: Database & Temporal Logic                                   | PASS    | [SRC], [URL], [ADV] | Độc lập xác nhận cột/kiểu tại `src/types/database.types.ts:50-64,452-460`, quy ước `BEGIN; ... COMMIT;` tại `supabase/migrations/20261208000000_openuncensored_and_default_model.sql:5,75`, không đổi FK `ON DELETE CASCADE` hay `TIMESTAMPTZ`, không đụng RLS/GRANT, và 2 partial index chỉ lập chỉ mục tập con nhỏ tin nhắn có ảnh/SVG nên không gây khuếch đại ghi cho tin nhắn văn bản thường.                                                                 |
| S4: Cross-Task State Flow                                       | PASS    | [SRC], [ADV]        | Đối chiếu đầy đủ chuỗi handoff `GalleryDetailDialog.tsx:257-297` → `useGalleryController.ts:135-146` → `useImageGenStudio.ts:36-37,72-88,111-161` → `useStudioSettings.ts:25-165` → `ImageGenStudio.tsx:33-60`: `?mode=edit_mask` không thuộc `NB3_ONLY_MODES` (`modelCapabilities.ts:172-177`) nên không bị ép; `?mode=upscale                                                                                                                                    | layers | perception`được bảo toàn cho`pro`/`admin`khi`quotaLoaded === false`và tự nâng lên NB3 khi quota về;`basic`hoặc lỗi quota vẫn ép fail-closed về`create` + NB2.1. |
| S5: Security Boundary & 3-Tier Auth                             | PASS    | [SRC], [ADV]        | `src/app/api/gallery/route.ts:34-101` và `src/app/api/batch-gen-quota/route.ts:13-24` đều xác thực `await auth()`, cô lập `userId` chữ thường qua `service_role` `.server.ts`, fail-closed `not_whitelisted` cho hồ sơ thiếu, không rò rỉ thông báo SQL thô, và kiểm tra quyền độc lập ở backend tại `modelCapabilities.ts:254-268`.                                                                                                                               |
| S6: External Resilience & Serverless Cap                        | PASS    | [SRC], [ADV]        | `studioNetworkHelpers.ts:242-269` bắt mọi lỗi mạng/HTTP/JSON và trả `null`, khối `finally` tại `useImageStudioActions.ts` luôn đặt `quotaLoaded = true` (khi còn mount) để hạ quyền fail-closed; lỗi `57014` trên `GET /api/gallery` được giải quyết bằng bộ 4 index DB kết hợp `.not("meta", "is", null)`.                                                                                                                                                        |
| Domain: UI Tokens, A11y & Bilingual                             | PASS    | [SRC]               | Badge `SVG` tại `GalleryView.tsx:278-300` tuân thủ token Vikini 3.0 (`bg-(--overlay)`, `text-(--on-overlay)`), `text-xs`, không `uppercase`, icon `FileCode2` (`GalleryView.tsx:15`) có `aria-hidden="true"`, điều kiện `Boolean(img.svgAsset?.storagePath) && !isSvgOnly` tránh trùng lặp với placeholder `GalleryView.tsx:262-266` và bảo toàn test hiện hữu `GalleryView.test.tsx:269-304`.                                                                     |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời**:
  - Cơ chế: `ImageGenStudio.tsx:45-47` gọi `fetchBatchQuota()` khi `isAuthed` chuyển `true`, đồng thời `useImageGenStudio.ts:72-88` chạy `setMode(modeParam)` từ URL `?mode=upscale`.
  - `T1`: Render đầu `status === "loading"` đặt `mode = "upscale"` với `quotaLoaded = false, hasByokKey = false` | `T2`: `status` chuyển `"authenticated"`, `fetchBatchQuota()` chạy song song với re-render UI | `T3`: Cả 2 `useEffect` trong `useStudioSettings.ts` đều dừng sớm vì `!accessResolved`, giữ nguyên `mode = "upscale"` cho đến khi `setBatchQuota` + `setQuotaLoaded(true)` được React 19 batch trong cùng một commit.
  - Kết cục: Tài khoản `pro`/`admin` nâng `model` lên NB3 và giữ nguyên `mode = "upscale"`; tài khoản `basic` hạ về `create` + NB2.1 -> An toàn.
- **Trục 2 — Khoảng trống check→use (TOCTOU)**:
  - Cơ chế: Tài khoản `not_whitelisted` cài sẵn BYOK key trong `localStorage["vikini-gemini-key"]` mở `/images?mode=layers`.
  - `T1`: `refreshByokStatus()` đặt `hasByokKey = true` khiến `accessResolved = true` khi `batchQuota.rank` vẫn ở giá trị khởi tạo `"basic"` | `T2`: Người dùng bấm Generate trước khi `/api/batch-gen-quota` hoàn tất, hoặc API trả về `{ rank: "not_whitelisted", maxBatchSize: 1, quotas: {} }` | `T3`: Backend `evaluateImageStudioAccess` (`modelCapabilities.ts:258-260`) từ chối HTTP 403; trên client, `fetchStudioBatchQuota` (`studioNetworkHelpers.ts:255-262`) chấp nhận `maxBatchSize: 1 > 0` (`batchGenQuota.ts:35`), cập nhật `rank = "not_whitelisted"` và coercion hạ ngay `mode` về `"create"`.
  - Kết cục: Không thể vượt quyền trên backend và UI tự đồng bộ hạ quyền -> An toàn.
- **Trục 3 — Thất bại giữa chừng & thất bại bước dọn dẹp**:
  - Cơ chế: `fetchBatchQuota()` gặp lỗi HTTP 403/500/mạng hoặc người dùng rời `/images` trước khi request hoàn tất.
  - `T1`: `fetchStudioBatchQuota()` đang chờ phản hồi `/api/batch-gen-quota` | `T2`: (a) Component unmount (`isUnmountedRef.current = true`), hoặc (b) API trả HTTP 500/403 khiến helper trả `null` | `T3`: Ở (a), guard `!isUnmountedRef.current` bỏ qua cả `setBatchQuota` lẫn `setQuotaLoaded?.(true)`; ở (b), khối `finally` vẫn gọi `setQuotaLoaded?.(true)`, giữ `rank = "basic"` và kích hoạt coercion fail-closed về `create` + NB2.1.
  - Kết cục: Không cập nhật state sau unmount và không kẹt chế độ NB3 khi API lỗi -> An toàn.
- **Trục 4 — Môi trường serverless**:
  - Cơ chế: Nhiều instance serverless chạy `GET /api/gallery` qua PostgREST với `db-prepared-statements` và migration chạy trong transaction block của Supabase CLI.
  - `T1`: Áp dụng migration `20261210120000_gallery_and_messages_indexes.sql` (`BEGIN; ... COMMIT;`, 4 `CREATE INDEX IF NOT EXISTS`, `ANALYZE`) | `T2`: Các instance serverless gửi `GET /api/gallery` vượt quá ngưỡng 5 lượt custom plan khiến PostgreSQL cân nhắc generic plan với `$1`/`$2` | `T3`: Nếu generic plan không chứng minh được partial predicate, cặp composite index không điều kiện `idx_conversations_user_updated` + `idx_messages_conversation_created_at` vẫn khóa kế hoạch vào Nested Loop Index Scan theo `user_id` → `conversation_id` thay vì Seq Scan toàn bảng.
  - Kết cục: Khắc phục bền vững lỗi `57014` không phụ thuộc vào trạng thái in-memory của instance -> An toàn.

- **Commands Executed (Allowlist Read-Only)**:
  1. `node scripts/verify-plan.mjs docs/plans/2026-12-10-fix-gallery-timeout-and-studio-handoff.md` (exit 0)
  2. `git show HEAD:supabase/migrations` (exit 0)
  3. `git show HEAD:database-migrations` (exit 0)
  4. `git show HEAD:src/app/features/image-gen/components/hooks` (exit 0)
  5. `git status` (exit 0)
  6. `npm run type-check; npx vitest run src/app/api/gallery/route.test.ts src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts src/app/features/gallery/components/GalleryView.test.tsx --reporter=dot` (exit 0 — 3 files, 48/48 passed)

#### 4. Kết Luận

- **CRITIC_VERDICT: AGREE** (0 `[BLOCKER]`, 0 `[MAJOR]`, 1 `[MINOR]` mới không chặn).
- Kế hoạch đáp ứng đầy đủ các tiêu chuẩn kỹ thuật, bảo mật, migration PostgreSQL/Supabase, kiểm thử co-located và kiểm soát rủi ro. Cập nhật trạng thái sang `Approved` và mở khóa thực thi.

[PLAN_APPROVED]
