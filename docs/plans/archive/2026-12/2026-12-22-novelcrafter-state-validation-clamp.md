# Implementation Plan: Novelcrafter State `<= 100,000` Char Validation Fix & Pre-PUT Ephemeral Clamping

- **Date**: 2026-12-22
- **Status**: Completed
- **Risk Tier**: Tier 1 — Standard Feature/Bugfix

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope / What We're NOT Doing

#### Mục Tiêu (Goal)

Sửa dứt điểm lỗi production `PUT /api/novelcrafter/state` trả về `400 VALIDATION_ERROR: Too big: expected string to have <=100000 characters` (`Retry save (Ctrl+S)` / `Failed to save story state`) do `historyCards[].thinking` từ các model suy luận dài (như DeepSeek V4.1 Flash Uncensored) không bị cắt giới hạn khi tạo thẻ, đồng thời bổ sung cơ chế tự phục hồi trước khi `PUT`, giới hạn live transcript Workshop, và log rõ đường dẫn field Zod trong API route.

#### Out of Scope / What We're NOT Doing

- Không bao giờ cắt hoặc làm mất nội dung do người dùng tự viết (`chapters[].content`, `scenes`, `summary`, `storyBible`, `plotMatrix`).
- Không thay đổi database schema, migration, hoặc giao diện UI/CSS.
- Không chạy lệnh git thay đổi lịch sử hoặc staging.

---

### 2. Skills Loaded

- `src/lib/AGENTS.md` — Quy tắc layer boundaries (`AF-01..AF-07`), TS strict (cấm `any`), co-located unit tests.
- `src/app/api/AGENTS.md` — Chuẩn route handler mỏng, Auth/Zod/AppError.
- `.agents/skills/api-patterns/SKILL.md` — Chuẩn phản hồi lỗi `ValidationError` và `errorFromAppError`.
- `.agents/skills/vikini-debug/SKILL.md` — Quy trình `/debug` và `/post-fix` ghi bài học vào `docs/memory/episodes/novelcrafter.md`.
- `docs/memory/INDEX.md` & `docs/memory/episodes/novelcrafter.md` — Bộ nhớ ngữ cảnh Novelcrafter.

---

### 3. Verified Versions

Xác minh từ `package.json`:

- `next`: `^16.5.1`
- `zod`: `^4.6.7`
- `vitest`: `^4.1.12`

---

### 4. Assumptions

- `NovelcrafterHistoryCardSchema.thinking` (`z.string().max(100_000).optional()` tại `src/lib/features/novelcrafter/storySchemas.ts:184`) là ràng buộc chuỗi `<= 100,000` ký tự duy nhất trong `NovelcrafterPutStateRequestSchema`.
- Chỉ clamp dữ liệu AI tạm thời (`historyCards` và `workshopMessages`) không bao giờ làm mất văn bản truyện của tác giả.
- Các bản nháp đã bị kẹt sẵn ở client (chứa `historyCards[].thinking > 100_000`) sẽ tự phục hồi ngay ở lần `PUT` tiếp theo sau khi sửa `putStoryStateOnServer`.

---

### 5. Implementation Steps (Các Bước Thực Hiện)

1. **`[MODIFY] src/lib/features/novelcrafter/stateLimits.ts`**
   - Import `MAX_WORKSHOP_MESSAGE_CHARS`, `MAX_WORKSHOP_THINKING_CHARS` từ `./codexSchemas` và `type NovelcrafterHistoryCard`, `type NovelcrafterStoryState` từ `./types`.
   - Export `clampHistoryCardToLimits(card: NovelcrafterHistoryCard)` (trả lại nguyên reference nếu không đổi).
   - Export `clampEphemeralHistoryAndWorkshop(state: NovelcrafterStoryState)` (chỉ clamp `historyCards` và `workshopMessages`, không đụng `chapters`, `storyBible`, `plotMatrix`; trả lại nguyên reference nếu không đổi).
2. **`[MODIFY] src/lib/features/novelcrafter/stateLimits.test.ts`**
   - Thêm test cho `thinking > 100_000`, `content > 150_000` (kèm `CARD_TRUNCATION_NOTICE`), workshop messages `> 20_000`, bảo toàn nguyên vẹn chapter prose, và reference equality khi không cần clamp.
3. **`[MODIFY] src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.ts`**
   - Import và bọc kết quả `createNovelcrafterHistoryCard()` bằng `clampHistoryCardToLimits()`.
4. **`[MODIFY] src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.test.ts`**
   - Thêm test xác minh thẻ mới tạo từ `thinking` 120k và `content` 160k tự clamp hợp lệ theo `NovelcrafterHistoryCardSchema`.
5. **`[MODIFY] src/app/features/novelcrafter/utils/storyTransportApi.ts`**
   - Gọi `clampEphemeralHistoryAndWorkshop(preparedState)` ngay trước `enforceStatePayloadBudget()` trong `putStoryStateOnServer()`.
6. **`[MODIFY] src/app/features/novelcrafter/utils/storyTransportApi.test.ts`**
   - Thêm test xác minh `putStoryStateOnServer()` tự phục hồi payload có `historyCards[0].thinking` 120k trước khi gửi `PUT`.
7. **`[MODIFY] src/app/features/novelcrafter/hooks/useNovelcrafterVoiceBridge.ts`**
   - Giới hạn `id` (`100` ký tự) và `content` (`MAX_WORKSHOP_MESSAGE_CHARS`) trong `handleSaveWorkshopTranscript`.
8. **`[MODIFY] src/app/features/novelcrafter/hooks/useNovelcrafterVoiceBridge.test.ts`**
   - Thêm test xác minh live transcript quá dài được clamp đúng `MAX_WORKSHOP_MESSAGE_CHARS`.
9. **`[MODIFY] src/app/api/novelcrafter/state/route.ts`**
   - Đính kèm đường dẫn `firstIssue.path.join(".")` vào message `ValidationError` khi `NovelcrafterPutStateRequestSchema.safeParse()` thất bại.
10. **`[MODIFY] src/app/api/novelcrafter/state/route.test.ts`**
    - Thêm integration test xác minh `historyCards[0].thinking` dài `100_001` ký tự trả `400 VALIDATION_ERROR` kèm `"state.historyCards.0.thinking"`.

---

### 6. Test Contract

- `clampHistoryCardToLimits`: cắt `thinking` 120k → 100k, `content` 160k → 150k kèm notice, pass `NovelcrafterHistoryCardSchema.safeParse()`, giữ nguyên reference khi hợp lệ.
- `clampEphemeralHistoryAndWorkshop`: cắt `historyCards` & `workshopMessages` quá hạn, giữ nguyên `chapters`/`storyBible`/`plotMatrix`, giữ nguyên reference khi không có trường vượt hạn.
- `createNovelcrafterHistoryCard`: thẻ tạo từ stream dài luôn pass `NovelcrafterHistoryCardSchema.safeParse()`.
- `putStoryStateOnServer`: tự clamp `historyCards[0].thinking` 120k → 100k trong JSON body gửi lên `/api/novelcrafter/state`.
- `useNovelcrafterVoiceBridge`: live transcript turn quá dài bị cắt theo `MAX_WORKSHOP_MESSAGE_CHARS` và `id` ≤ 100 ký tự.
- `PUT /api/novelcrafter/state`: lỗi Zod trả `400 VALIDATION_ERROR` có đường dẫn field `state.historyCards.0.thinking`.

---

### 7. Verification Plan

1. Chạy `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-novelcrafter-state-validation-clamp.md`.
2. Chạy targeted Vitest gồm 5 file test liên quan + `tests/architecture/fitness.test.ts`.
3. Ghi bài học `/post-fix` vào `docs/memory/episodes/novelcrafter.md`, cập nhật `docs/CHANGELOG.md` (`< 35,000` bytes), lưu trữ plan sang `docs/plans/archive/2026-12/` và chạy `node scripts/sync-plans-index.mjs`.
4. Chạy full verification gate: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.

[PLAN_APPROVED]
