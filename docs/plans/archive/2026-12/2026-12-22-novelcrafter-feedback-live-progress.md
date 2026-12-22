# Implementation Plan: Novelcrafter Feedback Live Progress & Streaming Status UI

- **Date**: 2026-12-22
- **Status**: Completed
- **Risk Tier**: Tier 1 — Standard Feature/Bugfix

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope / What We're NOT Doing

#### Mục Tiêu (Goal)

Hiển thị trạng thái và tiến trình trực tiếp khi tính năng Nhận xét (Feedback) một chương đang chạy trong Novelcrafter trên 3 vị trí (`ChapterFeedbackGutter`, `ChapterAiToolbar`, và `ChapterEditorWorkspace` khi bảng nhận xét đang đóng) để người dùng thấy ngay từ mili-giây 0:

1. Phiên phân tích đang kết nối, đang suy luận (kèm khối `NovelcrafterThinkingDisclosure` có thể thu gọn), đang soạn mục #1, đang viết mục kế tiếp, hoặc đang hoàn tất đánh giá.
2. Đồng hồ thời gian đã chạy (`m:ss`, `tabular-nums`), số nhận xét đã hoàn tất, bản xem trước sạch (đã gỡ thẻ XML) của mục đang viết dở, và nút Dừng ngay trong thẻ tiến trình.
3. Spinner và nhãn `Đang nhận xét ({count})...` trên `ChapterAiToolbar`, cùng banner `AI đang phân tích nhận xét cho chương này...` + nút `Xem tiến trình` + `Dừng` khi người dùng đóng bảng nhận xét lúc AI vẫn đang chạy.

#### Out of Scope / What We're NOT Doing

- Không thay đổi API route, backend, database schema, hay giao thức SSE.
- Không thay đổi luồng `feedback:cross_chapter` (tiếp tục stream vào `NovelcrafterHistoryPane`).
- Không cài đặt thêm npm package mới.
- Không chạy lệnh git thay đổi lịch sử hoặc staging.

---

### 2. Skills Loaded

- `src/components/AGENTS.md` — Quy tắc Vikini 3.0 tokens, cấm legacy tokens/`style={{}}`/`text-[...px]`, chuẩn A11y và Visual QA.
- `src/lib/AGENTS.md` — Quy tắc layer boundaries (`AF-01..AF-07`), TS strict (cấm `any`), co-located unit tests.
- `.agents/rules/02-bilingual-writing.md` — Chuẩn song ngữ VI/EN 1:1, Fixed Bilingual UI Glossary, STE-lite.
- `.agents/skills/add-translation/SKILL.md` — Thêm key đồng thời vào `src/lib/utils/translations/vi.ts` và `en.ts`.

---

### 3. Verified Versions

Xác minh từ `package.json`:

- `next`: `^16.5.1`
- `react`: `^19.2.3`
- `zustand`: `^5.0.9`
- `lucide-react`: `^0.562.0`
- `@playwright/test`: `^1.62.1`
- `@testing-library/react`: `^16.3.1`

---

### 4. Assumptions

- Single-chapter feedback (`feature === "feedback"` và `feedbackMode !== "cross_chapter"`) hiển thị trực tiếp trong `ChapterFeedbackGutter`.
- Cross-chapter feedback (`feedbackMode === "cross_chapter"`) vẫn route vào `NovelcrafterHistoryPane`, chỉ hiển thị spinner trên nút `[Feedback]` bên trái của `ChapterAiToolbar`.
- `useNovelcrafterStreamStore` luôn được reset đồng bộ bởi `useNovelcrafterStreamGuards` / `finalizeNovelcrafterStreamRun` khi kết thúc hoặc người dùng bấm Dừng.
- Các key song ngữ mới chỉ cần thêm 1:1 vào `vi.ts` và `en.ts`; `src/lib/utils/translations/index.ts` tự kiểm tra parity qua `npm run type-check`.

---

### 5. Implementation Steps (Các Bước Thực Hiện)

1. **`[MODIFY] src/lib/features/novelcrafter/feedbackParser.ts`**
   - Export `interface FeedbackStreamProgress` và hàm pure `parseFeedbackStreamProgress(rawText: string)`.
   - Tái sử dụng `stripOuterCodeFences`, `parseFeedbackItems`, `FEEDBACK_OK_CATEGORY`, `extractXmlTag`, `unescapeXmlPromptText`.
   - Tính `completedCount`, `isNoIssuesStreaming`, `hasInFlightItem`, `inFlightCategory`, `inFlightCommentPreview`, `receivedChars`.
2. **`[MODIFY] src/lib/features/novelcrafter/feedbackParser.test.ts`**
   - Thêm unit tests cho chuỗi rỗng, đang suy luận/XML mở dở, `NO_ISSUES`, nhiều mục hoàn tất kèm mục kế tiếp đang viết dở, code fences, unescape XML entities.
3. **`[MODIFY] src/lib/features/novelcrafter/novelcrafterStreamStore.ts`** & **`[MODIFY] src/app/features/novelcrafter/utils/novelcrafterStreamTypes.ts`**
   - Bổ sung optional fields `feedbackMode?: NovelcrafterFeedbackMode`, `targetChapterId?: string`, `startedAtMs?: number` cho `NovelcrafterStreamingMeta` và `StreamingCardMeta`.
   - `beginStreamRun` tự gán `startedAtMs: meta.startedAtMs ?? Date.now()`.
4. **`[MODIFY] src/lib/features/novelcrafter/novelcrafterStreamStore.test.ts`**
   - Kiểm tra auto-stamp `startedAtMs`, lưu `feedbackMode`/`targetChapterId`, và giữ nguyên khi `updateStreamMeta` được gọi.
5. **`[MODIFY] src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.ts`** & **`[MODIFY] src/app/features/novelcrafter/hooks/useNovelcrafterStream.ts`**
   - `createInitialStreamingMeta` nhận thêm `feedbackMode` và `targetChapterId?` (chỉ spread khi có giá trị để giữ nguyên test `toEqual` cũ).
   - `applyMetaSseEvent` nhận thêm `feedbackMode` và không ghi đè `startedAtMs`/`targetChapterId`.
   - `useNovelcrafterStream` truyền `opts.activeChapterId` vào `createInitialStreamingMeta`.
6. **`[MODIFY] src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.test.ts`**
   - Thêm test bảo toàn `feedbackMode` và `targetChapterId` khi khởi tạo và nhận SSE `meta`.
7. **`[MODIFY] src/lib/utils/translations/vi.ts`** & **`[MODIFY] src/lib/utils/translations/en.ts`**
   - Thêm đồng bộ 10 key `novelcrafterFeedbackRunningBtn`, `novelcrafterFeedbackRunningBanner`, `novelcrafterFeedbackViewProgressBtn`, `novelcrafterFeedbackStreamConnecting`, `novelcrafterFeedbackStreamThinking`, `novelcrafterFeedbackStreamDraftingFirst`, `novelcrafterFeedbackStreamWritingNext`, `novelcrafterFeedbackStreamFoundSoFar`, `novelcrafterFeedbackStreamWritingChars`, `novelcrafterFeedbackStreamCheckingOk`.
8. **`[NEW] src/app/features/novelcrafter/components/ChapterFeedbackStreamingCard.tsx`** & **`[NEW] src/app/features/novelcrafter/components/ChapterFeedbackStreamingCard.test.tsx`**
   - Component `React.memo` đăng ký trực tiếp `useNovelcrafterStreamStore`, chỉ render khi single-chapter feedback đang stream.
   - Hiển thị header (spinner + subLabel + đồng hồ `m:ss` `tabular-nums` + nút Stop tùy chọn), `NovelcrafterCardMetaBadges`, dòng trạng thái `role="status" aria-live="polite"`, skeleton 2 thanh khi đang kết nối, `NovelcrafterThinkingDisclosure` khi có thinking, và khung xem trước XML-free khi đang soạn mục dở.
   - Co-located unit tests dùng `vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] })` + `afterEach(() => vi.useRealTimers())` tuân thủ `AF-07`.
9. **`[MODIFY] src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx`** & **`[MODIFY] src/app/features/novelcrafter/components/ChapterFeedbackGutter.test.tsx`**
   - Thêm optional prop `onStopStream?: () => void`.
   - Khi single-chapter feedback chuyển `false -> true`, tự chuyển `statusFilter` sang `"open"` và cuộn list lên đầu.
   - Render `ChapterFeedbackStreamingCard` trên đầu danh sách và ẩn empty-state khi đang stream ở tab `"open"`.
10. **`[MODIFY] src/app/features/novelcrafter/components/ChapterAiToolbar.tsx`** & **`[MODIFY] src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx`**
    - Dùng 2 boolean selector từ `useNovelcrafterStreamStore` để hiện spinner + `aria-busy` trên nút `[Feedback]` khi bất kỳ feedback nào đang chạy, và đổi nút `[Feedback (N)]` sang spinner + accent style + nhãn `novelcrafterFeedbackRunningBtn` khi single-chapter feedback đang chạy.
11. **`[MODIFY] src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx`**
    - Truyền `onStopStream` vào `ChapterFeedbackGutter`.
    - Hiển thị slim banner `data-testid="feedback-closed-gutter-banner"` khi single-chapter feedback đang chạy nhưng gutter đang đóng (và không ở focus mode hoặc direct prose stream).
12. **`[NEW] tests/e2e/visual-qa-feedback-progress.mjs`** (tạm thời, xóa trước khi đóng plan)
    - Kiểm tra Playwright Visual QA trên Desktop (`1440×900`) và Mobile (`375×812`) × cả 2 theme `theme-hoanghon-dark` và `theme-hoanghon-light` (trạng thái gutter/sheet mở và banner khi đóng).

---

### 6. Test Contract

- `parseFeedbackStreamProgress`: trả đúng 0 khi rỗng; nhận diện `<feedback_ok>`; đếm đúng mục hoàn tất; trích xuất category + comment sạch từ `<feedback_item>` chưa đóng và loại bỏ thẻ XML dở / code fences.
- `useNovelcrafterStreamStore`: tự gắn `startedAtMs`, giữ `feedbackMode` và `targetChapterId` qua `updateStreamMeta`, reset sạch khi `finishStreamRun`/`resetStreamStore`.
- `novelcrafterStreamHelpers`: bảo toàn `feedbackMode`/`targetChapterId` cho feedback stream và không làm hỏng assertion `toEqual` cũ cho non-feedback stream.
- `ChapterFeedbackStreamingCard`: ẩn khi không phải single-chapter feedback; hiển thị đủ 7 pha thông điệp; đếm giờ `m:ss`; render thinking disclosure và XML-free preview; bấm Stop gọi `onStopStream`.
- `ChapterFeedbackGutter`: tự chuyển về tab `"open"` khi feedback bắt đầu stream; ẩn empty state khi đang stream; truyền `onStopStream` xuống card; giữ xanh `TC-P1-13` và `NO_ISSUES`.
- `ChapterAiToolbar`: hiện spinner + `aria-busy` trên nút `[Feedback]` cho cả single-chapter và cross-chapter; đổi nhãn `[Feedback (N)]` thành `Đang nhận xét (N)...` chỉ cho single-chapter.
- Visual QA Playwright: `scrollWidth <= innerWidth`, `0` lỗi `axe-core` serious/critical trên Desktop `1440×900` & Mobile `375×812` × Dark/Light; kiểm tra trực quan mọi PNG qua `read_file`.

---

### 7. Verification Plan

1. Chạy `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-novelcrafter-feedback-live-progress.md` trước khi sửa code.
2. Chạy targeted Vitest trong lúc phát triển và Visual QA qua `node scripts/visual-qa-runner.mjs --script tests/e2e/visual-qa-feedback-progress.mjs`, sau đó kiểm tra từng ảnh PNG bằng `read_file` và xóa file tạm.
3. Chạy full verification: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.
4. Cập nhật `docs/CHANGELOG.md` (`< 35,000` bytes), đổi `Status: Completed`, lưu trữ plan vào `docs/plans/archive/2026-12/2026-12-22-novelcrafter-feedback-live-progress.md`, chạy `node scripts/sync-plans-index.mjs` và kiểm tra lại `node scripts/verify-docs.mjs --strict-shorthand`.

[PLAN_APPROVED]
