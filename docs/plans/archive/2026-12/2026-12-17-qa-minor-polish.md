# Implementation Plan: Wave 3 QA Minor Polish (4 Mục `[MINOR]` + Bảo Toàn Byte Budget `CHANGELOG.md`)

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini])
- **Date**: 2026-12-17
- **Revision**: 2
- **Status**: Completed
- **Sensitive Surfaces**: Không chạm Database (`supabase/`, `*.sql`), không chạm Security/Auth/Server (`*.server.ts`, `src/app/api/**`, `src/proxy.ts`, `next.config.ts`), không chạm Governance (`.agents/**`, `.husky/**`, `AGENTS.md`), và không sửa `package.json`. Chỉ chỉnh sửa in-place 5 file client (`src/app/features/**`), 5 file unit test co-located (`*.test.ts(x)`), và 2 file tài liệu lịch sử (`docs/CHANGELOG.md`, `docs/archive/CHANGELOG-legacy.md`). (`CRITIC_REQUIRED no`).

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### 1.1 Mục Tiêu (Goal)

Khắc phục dứt điểm 4 mục `[MINOR]` từ báo cáo nghiệm thu Wave 3 của `@qa` và lưu trữ các mục cũ của `docs/CHANGELOG.md` để giữ byte budget dưới trần `35,000` bytes — tuân thủ tuyệt đối ràng buộc **không tách bất kỳ production file nào thành module mới**:

1. **Minor #1 — Chặn race window khi chuyển truyện lúc `ensureStoryConversation()` đang pending (`src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts`)**:
   - Theo dõi ngữ cảnh hiện hành bằng `selectedConversationIdRef`, `activeChapterIdRef`, và lưu chính xác ID hội thoại vừa promote bằng `promotedConversationIdRef` thay vì chỉ dựa vào cờ boolean `pendingDraftPromotionRef`.
   - Khóa kiểm tra `isStaleContext(targetConvId)` ngay sau `await ensureStoryConversation()`, trước `fetch("/api/novelcrafter/quick-check")`, sau `await fetch(...)`, sau `await res.json()`, và trong nhánh `catch` (dùng `resolvedConversationId`).
   - Khi người dùng chuyển từ truyện nháp `(null, "ch-1")` sang truyện đã lưu `("conv-B", "ch-1")` trong lúc `ensureStoryConversation()` trả về `"conv-draft-A"` (hoặc `null` / reject): hủy bỏ lượt kiểm tra nháp, không gọi `fetch`, không ghi `result`/`error`, không bắn `toast.error`, và trả `isLoading` về `false` mà vẫn giữ nguyên happy path tự promote thật sự (`null -> createdConvId`).
2. **Minor #2 — Cô lập bộ đếm thứ tự đổi model theo từng hội thoại (`src/app/features/chat/components/hooks/useModelSelection.ts`)**:
   - Đổi `modelChangeSeqRef` từ bộ đếm toàn cục `useRef(0)` sang `useRef<Map<string, number>>(new Map())` kết hợp bộ đếm đơn điệu `modelChangeCounterRef = useRef(0)` và dọn khóa trong `finally` khi `map.get(targetConvId) === seq` (tránh cả race cross-conversation, va chạm ABA khi tái dùng số thứ tự, lẫn tăng trưởng Map không giới hạn).
   - Khi Conv A đổi model chậm rồi thất bại (`seq=1`) trong lúc Conv B đổi model thành công (`seq=2`), Conv A vẫn rollback đúng về `previousModel`, còn 2 lần đổi model liên tiếp trên cùng Conv A vẫn bỏ qua lỗi trễ của lần 1.
3. **Minor #3 — Xóa lỗi cắt mép nhãn `"Kiểm tra nhanh"` trên thanh công cụ Novelcrafter (`src/app/features/novelcrafter/components/ChapterAiToolbar.tsx`)**:
   - Bỏ `flex-nowrap overflow-hidden` ở khung ngoài (`src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:240`), bỏ `flex-nowrap overflow-x-auto [scrollbar-width:none]` ở nhóm hành động AI bên trái (`src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:241`), và đổi cả khung ngoài lẫn 2 nhóm con sang bố cục `flex-wrap` có kiểm soát (`px-3 md:px-5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5`, nhóm trái `flex flex-wrap items-center gap-1.5 min-w-0`, nhóm phải `flex flex-wrap items-center gap-1.5 max-w-full`).
   - Bảo đảm toàn bộ 5 nút AI (`Viết bản nháp chương`, `Viết tiếp`, `Nhận xét`, `Kiểm tra nhanh`, `Gợi ý tình tiết`) và cụm tiện ích (`Aa Định dạng`, typography, mục tiêu, bảng nhận xét) hiển thị nguyên vẹn, không cắt chữ, không chồng chéo và `scrollWidth <= innerWidth` ở Desktop `1280px–1440px` (cả khi sidebar trái mở rộng `336px`) và Mobile `375px`.
4. **Minor #4 — Thay `<label>` trơ bằng `<p>` ngữ nghĩa trên read-only preview (`src/app/features/gems/components/GemPreview.tsx` & `src/app/features/personas/components/PersonaPreview.tsx`)**:
   - Đổi toàn bộ 3 thẻ `<label>` không gắn `htmlFor`/form control trong `GemPreview.tsx` (`lines 44, 54, 68`) và 4 thẻ `<label>` không gắn `htmlFor`/form control trong `PersonaPreview.tsx` (`lines 63, 74, 91, 101`) sang `<p className="text-xs font-semibold text-(--muted) mb-1">` giữ nguyên typography và màu token Vikini 3.0.
   - Bổ sung 2 bộ co-located unit test mới (`GemPreview.test.tsx` và `PersonaPreview.test.tsx`) xác nhận `0` phần tử `<label>` trơ và kiểm tra đủ trạng thái có dữ liệu / trống / `null`.
5. **Living Docs & `docs/CHANGELOG.md` byte budget (`< 35,000` bytes)**:
   - Lưu trữ 4 mục cũ nhất (`<= 2026-12-14`, `docs/CHANGELOG.md:145-187`, `~5.2 KB`) lên đầu `docs/archive/CHANGELOG-legacy.md` (ngay sau dòng `---` tại `docs/archive/CHANGELOG-legacy.md:6`), cập nhật mốc ngày ghi chú tại `docs/CHANGELOG.md:7` và `docs/archive/CHANGELOG-legacy.md:3` sang `2026-12-14`.
   - Thêm mục mới cho đợt Wave 3 Minor Polish lên đầu `docs/CHANGELOG.md`, giữ kích thước `~30.7 KB < 35,000` bytes và bảo toàn tổng `201` headings (`13` current + `188` legacy) xác minh bằng `node scripts/verify-docs.mjs --expected-headings=201`.

#### 1.2 Out of Scope (What We're NOT Doing)

- **KHÔNG tách bất kỳ production file nào** thành helper/subcomponent mới (`useChapterQuickCheck.ts`, `useModelSelection.ts`, `ChapterAiToolbar.tsx`, `GemPreview.tsx`, `PersonaPreview.tsx` đều sửa in-place).
- Không sửa `ChapterToolbarUtilityGroup.tsx`, `ChapterFormatMenu.tsx`, `ManuscriptTypographyMenu.tsx`, `WritingGoalSprintPopover.tsx`, hoặc `NovelcrafterMobileUtilityBar.tsx` vì xử lý `flex-wrap` ngay tại `ChapterAiToolbar.tsx` giải quyết tận gốc clipping Desktop mà không ảnh hưởng Mobile.
- Không thêm hoặc đổi chuỗi dịch trong `src/lib/utils/translations/{vi,en}.ts`.
- Không sửa API routes, server modules (`*.server.ts`), Supabase schema/migrations, `package.json`, hoặc cấu hình governance `.agents/**`.
- Không sửa swatch inline `style={{ backgroundColor: gem.color }}` trong `src/app/features/gems/components/GemPreview.tsx:60` (giữ minimal diff đúng phạm vi 4 mục minor).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Tài liệu / Skill đã đọc (`read_file`)                                         | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                                  |
| :---------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/rules/00-core.md` & `.agents/rules/01-coding.md`                     | Cấm `any` và `console.log`; giữ `useChapterQuickCheck.ts` và `useModelSelection.ts` `<= 350L` và các UI component `<= 500L` sau Prettier; cấm lệnh git mutating.                                                                                    |
| `.agents/rules/02-quality.md`                                                 | Chạy lệnh kiểm tra PowerShell 5.1 dùng `;`; tuân thủ Test Failure Triage (không hạ chuẩn test); cập nhật `docs/CHANGELOG.md` và chạy Visual QA Gate bắt buộc qua `node scripts/visual-qa-runner.mjs`.                                               |
| `.agents/rules/03-ui.md`                                                      | Giữ 100% token Vikini 3.0 (`--surface`, `--raised`, `--line`, `--text`, `--muted`, `--accent`, `--ring`), không dùng raw colors / `transition-all` / `text-[11px]`; chụp & dùng `read_file` soi ảnh Desktop `1440px` + Mobile `375px` × Dark/Light. |
| `.agents/rules/05-plan-review.md` & `.agents/agents/reviewer/evidence-bar.md` | Khai báo đủ 10 mục, dẫn chứng `[SRC]`/`[CMD]`/`[URL]` thật, xác định `CRITIC_REQUIRED no`, đưa Adversarial Timeline cho cả 2 race fixes, Wiring Probes, Negative Probes và bảng Risk gắn technical control.                                         |
| `.agents/rules/06-writing-style.md`                                           | Dùng câu chủ động, nêu rõ chủ thể kỹ thuật, 1 thao tác mỗi checklist `- [ ]`, không từ fluff.                                                                                                                                                       |
| `.agents/skills/emil-design-eng/SKILL.md`                                     | Không thêm animation thừa cho thao tác thanh công cụ tần suất cao; căn lề trái đồng bộ giữa 2 hàng khi `ChapterAiToolbar` wrap trên khung hẹp thay vì đẩy lệch cụm tiện ích.                                                                        |
| `modern-web-guidance` (`SKILL.md` + tra cứu MDN/WCAG 2026)                    | Bỏ `<label>` không gắn labelable form control (`<input>`, `<select>`, `<textarea>`) trên giao diện read-only để thỏa HTML spec & WCAG 1.3.1; dùng `flex-wrap` + `min-w-0` chống tràn ngang toolbar Flexbox.                                         |

---

### 3. Assumptions & Cross-Task Dependencies

#### 3.1 Assumptions (kèm dẫn chứng `[SRC]` / `[CMD]`)

1. **Cơ chế promote draft story thực tế trong `useChapterQuickCheck.ts` và `storyTransportApi.ts`**:
   - `[SRC] src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:35-39,51-76`: `prevContextRef` lưu `{ conversationId, chapterId }` và `pendingDraftPromotionRef` hiện chỉ là boolean `false/true`. Khi `pendingDraftPromotionRef.current === true`, mọi chuyển đổi `null -> anyNonNullId` cùng `chapterId` đều bị coi là `isSelfPromotedDraft` (`lines 60-64`) nên không abort và không reset state.
   - `[SRC] src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:95-125`: Sau `await ensureStoryConversation()`, hook chỉ kiểm tra `isUnmountedRef.current || requestIdRef.current !== reqId || controller.signal.aborted` (`line 100`) mà không đối chiếu `conversationId` trả về với `selectedConversationId` hiện hành trước khi gọi `fetch("/api/novelcrafter/quick-check")` (`line 113`).
   - `[SRC] src/app/features/novelcrafter/utils/storyTransportApi.ts:118-145`: `spawnAndBindStoryConversation` gọi `createConversation({ ..., onBeforeActivate: bindState })` và trả về `created.id`. Trong app thật, `selectedConversationId` có thể cập nhật trước khi `ensureStoryConversation()` resolve; trong test `TC-W3-09` (`src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts:230-237`), `rerender({ convId: "conv-draft-new" })` có thể diễn ra sau khi `runQuickCheck()` hoàn tất. Cả 2 thứ tự đều phải giữ nguyên happy path.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterQuickCheckHost.tsx:49-60`: Host duy nhất gọi `useChapterQuickCheck` không yêu cầu đổi signature props hay return value.
2. **Hành vi `modelChangeSeqRef` hiện tại trong `useModelSelection.ts`**:
   - `[SRC] src/app/features/chat/components/hooks/useModelSelection.ts:124,146-158`: `modelChangeSeqRef` là `useRef(0)` dùng chung toàn cục. Tại `line 153`, nhánh `catch` kiểm tra `seq === modelChangeSeqRef.current`, khiến đổi model trên Conv B (`seq=2`) vô hiệu hóa rollback của Conv A (`seq=1`) nếu Conv A reject sau đó.
   - `[SRC] src/app/features/chat/components/ChatApp.tsx:159-169`: Caller duy nhất truyền `selectedConversationId`, `currentConversationModel`, `patchConversationModel`, `setConversationModel` — không cần đổi props hay return shape của `useModelSelection`.
3. **Nguyên nhân toán học gây clipping `"Kiểm tra nhanh"` trên `ChapterAiToolbar.tsx` ở Desktop `1440px`**:
   - `[SRC] src/app/features/layout/utils/shellNav.ts:67-71`: Khi sidebar mở, `getShellPaddingClass(false)` chiếm `21rem = 336px` (`64px` AppRail + `272px` context panel). Trên viewport `1440px`, bề rộng còn lại cho `ChapterAiToolbar` là `1,104px` (`1,048px` sau `md:px-6` + `gap-2`); trên `1280px` chỉ còn `944px`.
   - `[SRC] src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:240-241,314-348`, `src/app/features/novelcrafter/components/ChapterToolbarUtilityGroup.tsx:20-120`, `src/app/features/novelcrafter/components/ChapterFormatMenu.tsx:65-74`, `src/app/features/novelcrafter/components/ManuscriptTypographyMenu.tsx:61-75,235-249`: Nhóm trái (5 nút AI tiếng Việt + `?` + divider) cần `~720px`, trong khi nhóm phải (`Aa Định dạng`, `Có chân (Serif) · MD · Chuẩn`, `Pilcrow`, 4 icon utility, `Mục tiêu`, `Nhận xét (0)`) gắn `shrink-0` chiếm `~688px` (tổng `~1,408px > 1,048px`). Do khung ngoài dùng `flex-nowrap overflow-hidden` và nhóm trái dùng `flex-nowrap overflow-x-auto [scrollbar-width:none] min-w-0`, nhóm trái bị ép xuống `~450–530px` khiến nhãn `"Kiểm tra nhanh"` bị cắt thành `"Kiểm tra nh..."` ngay sát `Aa Định dạng` và `"Gợi ý tình tiết"` bị ẩn hoàn toàn.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterWriteStage.tsx:340-349`: `ChapterAiToolbar` chỉ mount từ `md` trở lên (`hidden md:block shrink-0`), còn Mobile (`375px`) dùng `NovelcrafterMobileUtilityBar` độc lập.
4. **Thẻ `<label>` trơ trong `GemPreview.tsx` & `PersonaPreview.tsx` và route Visual QA thực tế**:
   - `[SRC] src/app/features/gems/components/GemPreview.tsx:43-77`: Có đúng 3 thẻ `<label>` trơ (không có `htmlFor`, không bọc form control) tại `lines 44, 54, 68`.
   - `[SRC] src/app/features/personas/components/PersonaPreview.tsx:61-110`: Có đúng 4 thẻ `<label>` trơ tại `lines 63, 74, 91, 101`.
   - `[SRC] src/app/features/gems/components/GemManager.tsx:385` và `src/app/features/personas/components/PersonaManager.tsx:406`: Hai preview được render trong trang `/features/gems` (`src/app/features/gems/page.tsx:18-28`, `/gems` redirect sang `/features/gems` theo `next.config.ts:117-118`) và `/features/personas` (`src/app/features/personas/page.tsx:18-28`).
5. **Ngân sách số dòng (`TC-13`) và byte budget `docs/CHANGELOG.md` hiện tại**:
   - `[SRC] src/lib/config/theme-config.test.ts:470-477,564`: `TC-13` ép mọi hook `use*.ts(x)` trong `src/app/` phải `<= 350` dòng. Dự kiến sau chỉnh sửa & Prettier:
     - `useChapterQuickCheck.ts`: `190L` hiện tại ➔ `~235L` (`<= 350L`, dư `~115L`).
     - `useModelSelection.ts`: `209L` hiện tại ➔ `~220L` (`<= 350L`, dư `~130L`).
     - `ChapterAiToolbar.tsx`: `402L` hiện tại ➔ `~404L` (`<= 500L`, dư `~96L`).
     - `GemPreview.tsx`: `80L` hiện tại ➔ `80L` (`<= 500L`).
     - `PersonaPreview.tsx`: `113L` hiện tại ➔ `113L` (`<= 500L`).
   - `[CMD] node scripts/verify-docs.mjs` (exit `0`): `Current CHANGELOG size: 34976 bytes (target: < 35,000 bytes)`, `Current Headings: 16, Legacy Headings: 184, Total: 200`.
   - `[SRC] docs/CHANGELOG.md:6-7,145-187` & `docs/archive/CHANGELOG-legacy.md:1-8` & `scripts/verify-docs.mjs:377-409`: Di chuyển 4 mục `<= 2026-12-14` (~5.2 KB) từ cuối `docs/CHANGELOG.md` sang đầu `docs/archive/CHANGELOG-legacy.md` (ngay sau `---` dòng 6) rồi thêm 1 mục mới (~1.0 KB) sẽ đưa `docs/CHANGELOG.md` xuống `~30,700` bytes (`< 35,000`) với tổng headings chính xác `13 + 188 = 201`.

#### 3.2 Cross-Task Dependencies

- 4 mục code (`Minor #1`, `#2`, `#3`, `#4`) hoàn toàn độc lập về mặt runtime; `Minor #5` (`CHANGELOG.md` + `CHANGELOG-legacy.md`) cập nhật sau khi 4 mục code và tests đã chạy xanh `npm run verify` và Visual QA Gate.
- `eslint.config.mjs:32-33` áp dụng `react-hooks/rules-of-hooks` và `react-hooks/exhaustive-deps` mức `error` lên cả 2 hooks; `src/lib/config/theme-config.test.ts:454-497` (`TC-13`) và `scripts/vikini-design-lint.mjs` áp dụng lên cả 3 UI components.

---

### 4. Bảng Verified Versions

| Thành phần / Tiêu chuẩn                 | Phiên bản / Quy chuẩn xác minh                                                                                                                                                                            | Nguồn xác minh (`[SRC]` / `[URL]`)                                                                                                    |
| :-------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ |
| `next`                                  | `^16.5.1`                                                                                                                                                                                                 | `[SRC] package.json:68`                                                                                                               |
| `react` / `react-dom`                   | `^19.2.3`                                                                                                                                                                                                 | `[SRC] package.json:73-74`                                                                                                            |
| `typescript`                            | `^5.9.3` (`strict: true`)                                                                                                                                                                                 | `[SRC] package.json:115`                                                                                                              |
| `tailwindcss`                           | `^4.1.18`                                                                                                                                                                                                 | `[SRC] package.json:113`                                                                                                              |
| `vitest`                                | `^4.1.12`                                                                                                                                                                                                 | `[SRC] package.json:116`                                                                                                              |
| `@playwright/test`                      | `^1.62.1`                                                                                                                                                                                                 | `[SRC] package.json:89`                                                                                                               |
| `eslint-plugin-react-hooks`             | `^7.0.1`                                                                                                                                                                                                  | `[SRC] package.json:104`                                                                                                              |
| HTML `<label>` spec & WCAG 1.3.1 (2026) | `<label>` chỉ gắn với labelable form controls (`<input>`, `<select>`, `<textarea>`, `<button>`, `<meter>`, `<output>`, `<progress>`); read-only caption dùng `<p>` / semantic text thay cho `<label>` trơ | `[URL] https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/label`                                                    |
| CSS Flexbox Overflow & Wrapping (2026)  | Flex item mặc định `min-width: auto`; dùng `flex-wrap` + `min-w-0` và loại bỏ `overflow-hidden` / `overflow-x-auto` ẩn khi cần hiển thị đủ nhãn nút trên desktop                                          | `[URL] https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_flexible_box_layout/Controlling_ratios_of_flex_items_along_the_main_axis` |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

> **Ràng buộc bất biến**: `0` production file mới; không tách module trên production code.

| Trạng thái | Đường dẫn file                                                       | Số dòng hiện tại ➔ dự kiến            | Mục đích thay đổi                                                                                                                                                                                                           |
| :--------- | :------------------------------------------------------------------- | :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[MODIFY]` | `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts`        | `190L` ➔ `~235L` (`<= 350L`)          | Minor #1: thêm `selectedConversationIdRef`, `activeChapterIdRef`, `promotedConversationIdRef`, helper `isStaleContext(...)`, và vòng đời dọn `pendingDraftPromotionRef` khóa theo `requestIdRef.current === reqId`.         |
| `[MODIFY]` | `src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts`   | `244L` ➔ `~410L` (test exempt)        | Minor #1: bổ sung `TC-M1-01..06` phủ race `null -> conv-B` (`ch-1`), draft reject rồi chuyển truyện, rapid double-run trên draft, `null -> conv-story-B` hậu `fetch`, và happy path self-promotion theo cả 2 thứ tự commit. |
| `[MODIFY]` | `src/app/features/chat/components/hooks/useModelSelection.ts`        | `209L` ➔ `~220L` (`<= 350L`)          | Minor #2: đổi `modelChangeSeqRef` sang `Map<string, number>` theo `targetConvId` + `modelChangeCounterRef` đơn điệu + cleanup có điều kiện trong `finally`.                                                                 |
| `[MODIFY]` | `src/app/features/chat/components/hooks/useModelSelection.test.ts`   | `199L` ➔ `~290L` (test exempt)        | Minor #2: bổ sung unit tests cross-conversation rollback (Conv A fail sau khi Conv B switch thành công) và giữ nguyên same-conversation race + ABA safety.                                                                  |
| `[MODIFY]` | `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx`      | `402L` ➔ `~406L` (`<= 500L`)          | Minor #3: chuyển thanh công cụ sang `flex-wrap` không `overflow-hidden` / không `overflow-x-auto` ẩn, gắn `data-testid="chapter-ai-toolbar-row"`, `chapter-ai-toolbar-actions`, `chapter-ai-toolbar-utilities`.             |
| `[MODIFY]` | `src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx` | `112L` ➔ `~148L` (test exempt)        | Minor #3: bổ sung `TC-M3-01` xác nhận `chapter-ai-toolbar-row` & `chapter-ai-toolbar-actions` dùng `flex-wrap`, không chứa `overflow-x-auto`/`flex-nowrap`/`overflow-hidden`, và giữ nguyên `TC-U04` (`"Gợi ý"`).           |
| `[MODIFY]` | `src/app/features/gems/components/GemPreview.tsx`                    | `80L` ➔ `80L` (`<= 500L`)             | Minor #4: đổi 3 thẻ `<label>` read-only (`lines 44, 54, 68`) sang `<p className="text-xs font-semibold text-(--muted) mb-1">`.                                                                                              |
| `[NEW]`    | `src/app/features/gems/components/GemPreview.test.tsx`               | `0L` ➔ `~85L` (test exempt)           | Minor #4: co-located unit test xác nhận `0` `<label>` trơ, đầy đủ 3 caption `<p>`, hiển thị nội dung/fallback và `gem={null}`.                                                                                              |
| `[MODIFY]` | `src/app/features/personas/components/PersonaPreview.tsx`            | `113L` ➔ `113L` (`<= 500L`)           | Minor #4: đổi 4 thẻ `<label>` read-only (`lines 63, 74, 91, 101`) sang `<p className="text-xs font-semibold text-(--muted) mb-1">`.                                                                                         |
| `[NEW]`    | `src/app/features/personas/components/PersonaPreview.test.tsx`       | `0L` ➔ `~95L` (test exempt)           | Minor #4: co-located unit test xác nhận `0` `<label>` trơ, đầy đủ 4 caption `<p>`, hiển thị nội dung/fallback và `persona={null}`.                                                                                          |
| `[MODIFY]` | `docs/CHANGELOG.md`                                                  | `187L` ➔ `~155L` (`~30.7 KB < 35 KB`) | Item #5: chuyển 4 mục `<= 2026-12-14` sang archive, cập nhật ngày mốc ghi chú, và thêm mục Wave 3 Minor Polish lên đầu.                                                                                                     |
| `[MODIFY]` | `docs/archive/CHANGELOG-legacy.md`                                   | `3,145L` ➔ `~3,190L`                  | Item #5: chèn nguyên vẹn 4 mục `<= 2026-12-14` vào đầu archive (ngay sau dòng `---` dòng 6) theo thứ tự mới nhất trước, cập nhật ngày mốc dòng 3.                                                                           |

---

### 6. Caller-First Design Sketch

#### 6.1 Minor #1 — `useChapterQuickCheck.ts` (Không đổi caller API `src/app/features/novelcrafter/components/NovelcrafterQuickCheckHost.tsx:49-54`)

```ts
// Refs nội bộ bổ sung bên cạnh abortRef / requestIdRef / isUnmountedRef / prevContextRef:
const selectedConversationIdRef = useRef<string | null>(selectedConversationId);
const activeChapterIdRef = useRef<string>(activeChapter.id);
const pendingDraftPromotionRef = useRef(false);
const promotedConversationIdRef = useRef<string | null>(null);

// Trong useEffect([selectedConversationId, activeChapter.id]):
// 1. Cập nhật prevContextRef, selectedConversationIdRef, activeChapterIdRef.
// 2. Xác định isExpectedPromotedDraft:
//    prev.chapterId === activeChapter.id &&
//    prev.conversationId === null &&
//    selectedConversationId !== null &&
//    (pendingDraftPromotionRef.current ||
//      promotedConversationIdRef.current === selectedConversationId)
// 3. Xóa pendingDraftPromotionRef = false; nếu promotedConversationIdRef === selectedConversationId thì xóa về null.
// 4. Nếu !isExpectedPromotedDraft: xóa promotedConversationIdRef = null, abort, bump requestIdRef, reset state.

// Trong runQuickCheck():
const startedFromDraft =
  selectedConversationIdRef.current === null && selectedConversationId === null;
const startedChapterId = activeChapter.id;
let resolvedConversationId: string | null = selectedConversationId;

const isStaleContext = (targetConvId: string | null): boolean => {
  if (isUnmountedRef.current || requestIdRef.current !== reqId || controller.signal.aborted) {
    return true;
  }
  if (activeChapterIdRef.current !== startedChapterId) {
    return true;
  }
  const currentConvId = selectedConversationIdRef.current;
  if (targetConvId === null) {
    return currentConvId !== null;
  }
  return currentConvId !== null && currentConvId !== targetConvId;
};

const clearDeferredStaleState = (): void => {
  if (!isUnmountedRef.current && requestIdRef.current === reqId) {
    setResult(null);
    setError(null);
    setCheckedChapterId(null);
  }
};

try {
  if (startedFromDraft) {
    pendingDraftPromotionRef.current = true;
    promotedConversationIdRef.current = null;
  }
  const conversationId = selectedConversationId || (await ensureStoryConversation());
  resolvedConversationId = conversationId;
  if (requestIdRef.current === reqId) {
    pendingDraftPromotionRef.current = false;
  }

  if (isStaleContext(conversationId)) {
    clearDeferredStaleState();
    return;
  }

  if (!conversationId) {
    const msg = t("novelcrafterQuickCheckErrorGeneric");
    setError(msg);
    toast.error(msg);
    return;
  }

  if (startedFromDraft && selectedConversationIdRef.current === null) {
    promotedConversationIdRef.current = conversationId;
  }

  const res = await fetch("/api/novelcrafter/quick-check", { /* ... */ signal: controller.signal });
  if (isStaleContext(conversationId)) {
    clearDeferredStaleState();
    return;
  }
  // ... kiểm tra res.ok, res.json(), lặp lại if (isStaleContext(conversationId)) { clearDeferredStaleState(); return; } ...
  setResult(json.data);
  setCheckedChapterId(startedChapterId);
} catch (err: unknown) {
  if (requestIdRef.current === reqId) {
    pendingDraftPromotionRef.current = false;
  }
  const errName = err instanceof Error ? err.name : "";
  if (errName === "AbortError" || controller.signal.aborted || isUnmountedRef.current) {
    return;
  }
  if (isStaleContext(resolvedConversationId)) {
    clearDeferredStaleState();
    return;
  }
  logger.error("[useChapterQuickCheck] Request failed:", err);
  const msg = t("novelcrafterQuickCheckErrorGeneric");
  setError(msg);
  toast.error(msg);
} finally {
  if (requestIdRef.current === reqId) {
    pendingDraftPromotionRef.current = false;
    if (!isUnmountedRef.current) {
      setIsLoading(false);
    }
  }
}
```

**Adversarial Timelines (Minor #1)**:

- **Cơ chế**: Draft Quick Check Promotion vs. Story Switch TOCTOU
  - `T1`: User ở draft `(null, "ch-1")` gọi `runQuickCheck()` ➔ `pendingDraftPromotionRef = true`, `promotedConversationIdRef = null`, `ensureStoryConversation()` đang pending.
  - `T2`: User chuyển sang Story B `("conv-B", "ch-1")` ➔ `useEffect` đặt `selectedConversationIdRef.current = "conv-B"`, tiêu thụ `pendingDraftPromotionRef = false` (tạm hoãn reset vì chưa biết ID tạo ra có phải `"conv-B"` không).
  - `T3`: `ensureStoryConversation()` resolve `"conv-draft-A"` (hoặc `null`, hoặc reject) ➔ `isStaleContext(resolvedConversationId)` thấy `currentConvId ("conv-B") !== "conv-draft-A"` ➔ gọi `clearDeferredStaleState()` (chỉ khi `!isUnmountedRef.current && requestIdRef.current === reqId`), không gọi `fetch`, không bắn `toast.error`, và `finally` đặt `isLoading = false`.
  - **Kết cục**: Story B không bị dính request, kết quả hay toast lỗi của draft ➔ **An toàn**.
- **Cơ chế**: Self-Promotion thật sự (Cả 2 thứ tự commit) & `null -> conv-story-B` hậu `fetch`
  - `T1`: User ở draft `(null, "ch-1")` gọi `runQuickCheck()`.
  - `T2a` (App thật): `createConversation` đổi prop sang `"conv-draft-A"` trước khi `ensureStoryConversation()` resolve ➔ `useEffect` giữ request vì `pendingDraftPromotionRef === true` ➔ `ensureStoryConversation()` trả `"conv-draft-A"` ➔ `isStaleContext("conv-draft-A")` thấy `currentConvId === "conv-draft-A"` (trả `false`) ➔ `fetch` chạy và áp `result`.
  - `T2b` (Commit trễ / `TC-W3-09` & `TC-M1-04`): `ensureStoryConversation()` trả `"conv-draft-A"` khi `selectedConversationIdRef.current` vẫn là `null` ➔ hạ `pendingDraftPromotionRef = false` (khi `requestIdRef.current === reqId`) và ghi `promotedConversationIdRef = "conv-draft-A"` ➔ `fetch` chạy và áp `result` ➔ nếu sau đó `rerender({ convId: "conv-draft-A" })`, `useEffect` khớp `promotedConversationIdRef === "conv-draft-A"` nên giữ `result` và xóa `promotedConversationIdRef = null`; nếu `rerender({ convId: "conv-story-B" })`, cả `pendingDraftPromotionRef` (`false`) lẫn `promotedConversationIdRef === "conv-story-B"` (`false`) đều không khớp nên reset ngay `result`/`error`.
  - **Kết cục**: Bảo toàn 100% happy path và khóa luôn kẽ hở `null -> conv-story-B` hậu `fetch` ➔ **An toàn**.
- **Cơ chế**: Draft Reject rồi chuyển Story B (`TC-M1-05`) & Rapid Double-Run trên Draft (`TC-M1-06`)
  - `T1` (Reject rồi chuyển): Draft `(null, "ch-1")` gọi `runQuickCheck()`, `ensureStoryConversation()` reject ➔ nhánh `catch`/`finally` hạ `pendingDraftPromotionRef = false` (theo `requestIdRef.current === reqId`) và đặt `error` trên draft ➔ user chuyển `("conv-B", "ch-1")` ➔ `useEffect` thấy `pendingDraftPromotionRef === false` và `promotedConversationIdRef === null` ➔ xóa sạch `error` cho Story B.
  - `T2` (Rapid double-run): `reqId=1` đang chờ `ensure1`, `reqId=2` abort `reqId=1`, nâng `requestIdRef = 2`, đặt `pendingDraftPromotionRef = true` ➔ `ensure1` settle muộn thấy `requestIdRef.current (2) !== 1` nên KHÔNG hạ `pendingDraftPromotionRef` của `reqId=2` ➔ `reqId=2` self-promote `null -> "conv-2"` không bị false-abort.
  - **Kết cục**: Không rò `error` sang Story B và không mất cờ self-promotion khi chạy nhanh 2 lượt ➔ **An toàn**.

#### 6.2 Minor #2 — `useModelSelection.ts` (Không đổi caller API `src/app/features/chat/components/ChatApp.tsx:159-169`)

```ts
const modelChangeCounterRef = useRef(0);
const modelChangeSeqRef = useRef<Map<string, number>>(new Map());

// Trong handleModelChange(newModelId):
const targetConvId = selectedConversationId;
const previousModel = currentConversationModel ?? null;
const seq = ++modelChangeCounterRef.current;
modelChangeSeqRef.current.set(targetConvId, seq);
try {
  patchConversationModel(targetConvId, newModelId);
  await setConversationModel(targetConvId, newModelId);
} catch (e: unknown) {
  if (
    modelChangeSeqRef.current.get(targetConvId) === seq &&
    previousModel &&
    previousModel !== newModelId
  ) {
    patchConversationModel(targetConvId, previousModel);
  }
  logger.error("Failed to change model:", e);
  toast.error(t("error"));
} finally {
  if (modelChangeSeqRef.current.get(targetConvId) === seq) {
    modelChangeSeqRef.current.delete(targetConvId);
  }
}
```

**Adversarial Timelines (Minor #2)**:

- **Cơ chế**: Cross-Conversation Concurrent Model Switch
  - `T1`: Conv A đổi `M1 -> M2` (chậm): `seq=1`, `map.set("conv-A", 1)`.
  - `T2`: User chuyển sang Conv B, đổi `M3 -> M4` (nhanh, thành công): `seq=2`, `map.set("conv-B", 2)` ➔ `finally` xóa `"conv-B"` (`"conv-A" => 1` còn nguyên).
  - `T3`: Conv A reject lỗi mạng ➔ `map.get("conv-A") === 1 === seq` ➔ gọi `patchConversationModel("conv-A", M1)` rollback chính xác Conv A, hiển thị `toast.error`, rồi `finally` xóa `"conv-A"`.
  - **Kết cục**: Conv A rollback đúng, Conv B giữ nguyên `M4` ➔ **An toàn**.
- **Cơ chế**: Same-Conversation Race + ABA Collision Prevention
  - `T1`: Conv A đổi `M1 -> M2` (chậm): `seq=1`, `map.set("conv-A", 1)`.
  - `T2`: Conv A đổi `M2 -> M3` (nhanh, thành công): `seq=2`, `map.set("conv-A", 2)` ➔ `finally` xóa `"conv-A"`.
  - `T3`: Conv A đổi `M3 -> M4` (đang chạy): `seq=3` (counter đơn điệu không bao giờ lặp lại `1`), `map.set("conv-A", 3)`.
  - `T4`: Lần 1 (`seq=1`) reject muộn ➔ `map.get("conv-A")` là `3 !== 1` ➔ không rollback đè lên `M4`.
  - **Kết cục**: Chặn đứng stale rollback và va chạm ABA ➔ **An toàn**.

#### 6.3 Minor #3 — `ChapterAiToolbar.tsx` (Không đổi props `ChapterAiToolbarProps`)

| Vị trí (`ChapterAiToolbar.tsx`)   | Trước                                                                                   | Sau                                                                                                                          | Lý do                                                                                                                                                  |
| :-------------------------------- | :-------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Line `240` (outer toolbar row)    | `px-3 md:px-6 py-2 flex items-center justify-between gap-2 flex-nowrap overflow-hidden` | `px-3 md:px-5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5` (+ `data-testid="chapter-ai-toolbar-row"`) | Cho phép nhóm tiện ích xuống hàng gọn khi bề rộng `<= ~1,408px` thay vì cắt mép nhóm hành động AI, gắn `data-testid` để khóa kiểm thử container ngoài. |
| Line `241` (left AI action group) | `flex items-center gap-1.5 flex-nowrap overflow-x-auto [scrollbar-width:none] min-w-0`  | `flex flex-wrap items-center gap-1.5 min-w-0` (+ `data-testid="chapter-ai-toolbar-actions"`)                                 | Hiển thị đủ 100% nhãn 5 nút AI (`Kiểm tra nhanh`, `Gợi ý tình tiết`), không dùng cuộn ngang ẩn trên Desktop.                                           |
| Line `340` (right utility group)  | `flex items-center gap-1.5 shrink-0`                                                    | `flex flex-wrap items-center gap-1.5 max-w-full` (+ `data-testid="chapter-ai-toolbar-utilities"`)                            | Tránh tràn ngang trên `md` (`768px`) đồng thời giữ toàn cụm trên 1 hàng gọn ở `1280px–1440px` căn lề trái hài hòa với hàng trên khi wrap.              |

#### 6.4 Minor #4 — `GemPreview.tsx` & `PersonaPreview.tsx`

- Trong `src/app/features/gems/components/GemPreview.tsx:44,54,68` và `src/app/features/personas/components/PersonaPreview.tsx:63,74,91,101`: đổi `<label className="text-xs font-semibold text-(--muted) block mb-1">...</label>` thành `<p className="text-xs font-semibold text-(--muted) mb-1">...</p>`.
- Giữ nguyên cấu trúc `<h2>` tên Gem/Persona, khối giá trị `<div>`, fallback khi rỗng, và trả `null` khi prop là `null`.

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 (Minor #1 — Code)**: Cập nhật in-place `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts` thêm `selectedConversationIdRef`, `activeChapterIdRef`, `promotedConversationIdRef`, helper `isStaleContext(targetConvId)` + `clearDeferredStaleState()`, hạ `pendingDraftPromotionRef.current = false` có điều kiện `requestIdRef.current === reqId` ngay sau `await ensureStoryConversation()`, trong `catch` và trong `finally`, và chỉ ghi `promotedConversationIdRef.current = conversationId` khi `startedFromDraft && selectedConversationIdRef.current === null`, bảo đảm `<= 350` dòng sau Prettier.
- [ ] **Bước 2 (Minor #1 — Tests)**: Cập nhật `src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts` bổ sung `TC-M1-01..06` (race `null -> conv-B` khi `ensureStoryConversation()` pending resolve `"conv-draft-A"`/`null`/reject, self-promotion trong lúc await, `null -> conv-story-B` hậu `fetch`, draft reject rồi chuyển `"conv-B"`, và rapid double-run trên draft không xóa cờ self-promotion của lượt 2).
- [ ] **Bước 3 (Minor #2 — Code)**: Cập nhật in-place `src/app/features/chat/components/hooks/useModelSelection.ts` chuyển `modelChangeSeqRef` sang `Map<string, number>` + `modelChangeCounterRef` đơn điệu + dọn khóa trong `finally`, bảo đảm `<= 350` dòng sau Prettier.
- [ ] **Bước 4 (Minor #2 — Tests)**: Cập nhật `src/app/features/chat/components/hooks/useModelSelection.test.ts` bổ sung test case cross-conversation (Conv A fail sau khi Conv B switch thành công) và same-conversation ABA safety.
- [ ] **Bước 5 (Minor #3 — Code & Tests)**: Cập nhật in-place `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx` (`lines 240-241, 340`) sang bố cục `flex-wrap` không clipping kèm `data-testid="chapter-ai-toolbar-row"`, `chapter-ai-toolbar-actions`, `chapter-ai-toolbar-utilities`, và cập nhật `src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx` bổ sung `TC-M3-01` kiểm tra layout classes + nút `"Kiểm tra nhanh"` và `"Gợi ý"` (giữ nguyên `TC-U04`).
- [ ] **Bước 6 (Minor #4 — Code & Tests)**: Cập nhật in-place `src/app/features/gems/components/GemPreview.tsx` (`3` `<label>` ➔ `<p>`) và `src/app/features/personas/components/PersonaPreview.tsx` (`4` `<label>` ➔ `<p>`); tạo mới `src/app/features/gems/components/GemPreview.test.tsx` và `src/app/features/personas/components/PersonaPreview.test.tsx`.
- [ ] **Bước 7 (Living Docs & Byte Budget)**: Chuyển 4 mục `<= 2026-12-14` (`docs/CHANGELOG.md:145-187`) lên đầu `docs/archive/CHANGELOG-legacy.md` (ngay sau dòng 6), cập nhật mốc ngày ghi chú trên cả 2 file, và thêm mục mới cho Wave 3 Minor Polish lên đầu `docs/CHANGELOG.md`.
- [ ] **Bước 8 (Automated Verification)**: Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --expected-headings=201`, kiểm tra số dòng sau Prettier với `npx vitest run src/lib/config/theme-config.test.ts`.
- [ ] **Bước 9 (Mandatory Playwright Visual QA Gate)**: Viết script tạm trong thư mục artifact scratch và chạy qua `node scripts/visual-qa-runner.mjs --script <path>` chụp `.png` cho `/novelcrafter` (cả sidebar trái mở ở `1440×900` và `1280×800`, kèm `375×812`), `/features/gems` (mở preview `GemPreview`), và `/features/personas` (mở preview `PersonaPreview`) ở cả Dark & Light theme, xác minh `scrollWidth <= innerWidth`, xác minh bounding box của nút `"Kiểm tra nhanh"` không bị cắt/chồng bởi `Aa Định dạng`, xác minh `0` `<label>` trơ trong preview DOM, rồi dùng `read_file` soi trực tiếp từng ảnh `.png`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| ID                     | Thành phần                    | Input / Kịch bản                                                                                                                                                                                                                                                                                                  | Output & Assertion Bắt Buộc (Pass/Fail)                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| :--------------------- | :---------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-M1-01`             | `useChapterQuickCheck`        | Bắt đầu ở `(null, "ch-1")`, gọi `runQuickCheck()` với `ensureStoryConversation` deferred; trong lúc pending, `rerender({ convId: "conv-B" })` (vẫn `"ch-1"`); sau đó `ensureStoryConversation` resolve `"conv-draft-A"`.                                                                                          | `fetch` được gọi `0` lần; `result === null`; `error === null`; `isLoading === false`; `toast.error` gọi `0` lần.                                                                                                                                                                                                                                                                                                                                                                   |
| `TC-M1-02` (NP)        | `useChapterQuickCheck`        | Giống `TC-M1-01`, nhưng `ensureStoryConversation` resolve `null` hoặc reject `new Error("Create failed")` sau khi đã chuyển sang `"conv-B"`.                                                                                                                                                                      | `fetch` gọi `0` lần; `result === null`; `error === null`; `isLoading === false`; `toast.error` gọi `0` lần (không rò lỗi nháp sang Story B).                                                                                                                                                                                                                                                                                                                                       |
| `TC-M1-03`             | `useChapterQuickCheck`        | Self-promotion trong lúc `ensureStoryConversation` đang chạy: hook ở `(null, "ch-1")`, trong lúc await `rerender({ convId: "conv-draft-new" })`, rồi `ensureStoryConversation` resolve `"conv-draft-new"` và `fetch` trả `latencyMs: 222`.                                                                        | `fetch` gọi `1` lần với `conversationId: "conv-draft-new"`; `result?.latencyMs === 222`; `error === null`; `isLoading === false`.                                                                                                                                                                                                                                                                                                                                                  |
| `TC-M1-04` (NP)        | `useChapterQuickCheck`        | `runQuickCheck()` trên draft `(null, "ch-1")` hoàn tất khi prop vẫn `null` (`pendingDraftPromotionRef = false`, `promotedConversationIdRef = "conv-draft-new"`), sau đó `rerender({ convId: "conv-story-B" })` (khác `"conv-draft-new"`).                                                                         | `result` lập tức reset về `null` và `error === null` (không giữ nhầm kết quả nháp trên Story B).                                                                                                                                                                                                                                                                                                                                                                                   |
| `TC-M1-05` (NP)        | `useChapterQuickCheck`        | `ensureStoryConversation()` reject `new Error("Create failed")` trên draft `(null, "ch-1")` (đặt `error` và `toast.error` trên draft), sau đó user chuyển `rerender({ convId: "conv-B" })` (vẫn `"ch-1"`).                                                                                                        | `useEffect` reset ngay `error === null` và `result === null` trên Story B (vì `pendingDraftPromotionRef` đã hạ về `false` trong `catch`/`finally`).                                                                                                                                                                                                                                                                                                                                |
| `TC-M1-06` (NP)        | `useChapterQuickCheck`        | Chạy nhanh 2 lượt trên draft `(null, "ch-1")`: `reqId=1` deferred `ensure1`, lập tức gọi `reqId=2` deferred `ensure2`; `ensure1` resolve `"conv-1"` (hoặc reject) trước, sau đó `rerender({ convId: "conv-2" })` (self-promotion của `reqId=2`) rồi `ensure2` resolve `"conv-2"` và `fetch` trả `latencyMs: 255`. | `reqId=1` không hạ `pendingDraftPromotionRef` của `reqId=2` và không gọi `fetch`; `reqId=2` không bị false-abort, gọi `fetch` `1` lần với `"conv-2"` và áp `result?.latencyMs === 255`.                                                                                                                                                                                                                                                                                            |
| `TC-M2-01`             | `useModelSelection`           | Conv A (`"conv-A"`, model `M1`) gọi `handleModelChange(M2)` (deferred reject); lập tức chuyển prop sang Conv B (`"conv-B"`, model `M3`) gọi `handleModelChange(M4)` (resolve OK); sau đó Conv A reject lỗi mạng.                                                                                                  | `patchConversationModel` nhận lần lượt `("conv-A", M2)`, `("conv-B", M4)`, và **rollback `("conv-A", M1)`**; `toast.error("error")` gọi `1` lần; không gọi patch lại `"conv-B"`.                                                                                                                                                                                                                                                                                                   |
| `TC-M2-02` (NP)        | `useModelSelection`           | Cùng Conv A: gọi lần 1 `M1 -> M2` (deferred reject), gọi lần 2 `M2 -> M3` (resolve OK, kích hoạt cleanup `finally`), gọi lần 3 `M3 -> M4` (pending), rồi lần 1 reject muộn.                                                                                                                                       | Lần 1 reject muộn KHÔNG gọi rollback `("conv-A", M1)` (không bị ABA collision sau cleanup `finally`); `patchConversationModel` chỉ gọi đúng 3 lần cho 3 optimistic updates.                                                                                                                                                                                                                                                                                                        |
| `TC-M3-01`             | `ChapterAiToolbar`            | Render `<ChapterAiToolbar>` có `onOpenQuickCheck` và `utilityControls` trong `src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx`.                                                                                                                                                                | `[data-testid="chapter-ai-toolbar-row"]`, `[data-testid="chapter-ai-toolbar-actions"]`, và `[data-testid="chapter-ai-toolbar-utilities"]` có class `flex-wrap`, KHÔNG chứa `overflow-x-auto`, `flex-nowrap` hay `overflow-hidden`; tất cả nút `"Viết bản nháp chương"`, `"Viết tiếp"`, `"Nhận xét"`, `"Kiểm tra nhanh"`, `"Gợi ý"` (khớp `DICT.novelcrafterSlotBrainstorm` tại `src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx:13,69`) cùng tồn tại trong DOM. |
| `TC-M3-02` (Visual QA) | `/novelcrafter` live page     | Desktop `1440×900` và `1280×800` khi sidebar trái MỞ (`336px`), Dark & Light.                                                                                                                                                                                                                                     | `getBoundingClientRect()` của nút `"Kiểm tra nhanh"` và `"Gợi ý tình tiết"` nằm trọn trong viewport & container cha (`btn.right <= parent.right`), không giao cắt (`overlap = 0`) với `[data-testid="chapter-format-menu-trigger"]`, và `document.documentElement.scrollWidth <= window.innerWidth`.                                                                                                                                                                               |
| `TC-M4-01`             | `GemPreview`                  | Render với `gem` đủ trường (`description`, `color`, `instructions`, `isPremade: true`), `gem` thiếu trường tùy chọn, và `gem={null}`.                                                                                                                                                                             | `container.querySelectorAll("label").length === 0`; cả 3 nhãn mục render bằng thẻ `<p>` (`tagName === "P"`) giữ class `text-xs font-semibold text-(--muted)`; `gem={null}` trả DOM rỗng.                                                                                                                                                                                                                                                                                           |
| `TC-M4-02`             | `PersonaPreview`              | Render với `persona` đủ trường (gồm `userContext`), `persona` rỗng trường tùy chọn, và `persona={null}`.                                                                                                                                                                                                          | `container.querySelectorAll("label").length === 0`; tất cả nhãn mục render bằng thẻ `<p>` (`tagName === "P"`) giữ class `text-xs font-semibold text-(--muted)`; `persona={null}` trả DOM rỗng.                                                                                                                                                                                                                                                                                     |
| `TC-DOC-01`            | `docs/CHANGELOG.md` & archive | Chạy `node scripts/verify-docs.mjs --expected-headings=201`.                                                                                                                                                                                                                                                      | Exit `0`, `Current CHANGELOG size < 35,000` bytes (dự kiến `~30,700` bytes), `Current Headings: 13`, `Legacy Headings: 188`, `Total: 201`.                                                                                                                                                                                                                                                                                                                                         |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Co-Located Unit Tests

- `src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts` (`TC-M1-01..06` + bảo toàn 100% test hiện có `TC-NC-05`, `NP-10`, `TC-W3-09`).
- `src/app/features/chat/components/hooks/useModelSelection.test.ts` (`TC-M2-01..02` + bảo toàn 100% test hiện có `TC-DM-03`, `NP-15`, `TC-W3-06`).
- `src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx` (`TC-M3-01` + bảo toàn `TC-U04..06`).
- `src/app/features/gems/components/GemPreview.test.tsx` (`TC-M4-01`).
- `src/app/features/personas/components/PersonaPreview.test.tsx` (`TC-M4-02`).

#### 9.2 Wiring Probes & Negative Probes (`.agents/agents/reviewer/evidence-bar.md` §4.5.3)

- **Wiring Probes**:
  - `npx eslint --print-config src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts` xác nhận `react-hooks/exhaustive-deps` và `@typescript-eslint/no-explicit-any` có hiệu lực mức `error`.
  - `npx vitest run src/lib/config/theme-config.test.ts` xác nhận `TC-12`/`TC-13` (hook `<= 350L`, zero dead hovers, zero `transition-all`, zero legacy tokens) quét thật trên cả 5 file production vừa sửa.
  - `node scripts/verify-docs.mjs --expected-headings=201` xác nhận `CHANGELOG.md < 35,000` bytes và `0` broken links.
- **Negative Probes**:
  - `TC-M1-02`, `TC-M1-04`, `TC-M1-05`, `TC-M1-06`: khẳng định chuyển `null -> conv-B` (cả khi `ensureStoryConversation()` fail/reject, hậu `fetch`, hay reject trên draft rồi mới chuyển) KHÔNG bao giờ rò `error`/`toast.error`/`result` sang Story B, và lượt bị hủy `reqId=1` không xóa `pendingDraftPromotionRef` của `reqId=2`.
  - `TC-M2-02`: khẳng định lỗi trễ từ lần đổi model #1 KHÔNG rollback đè lần đổi #3 trên cùng hội thoại sau khi lần #2 đã xóa key trong `finally`.
  - `TC-M4-01` & `TC-M4-02`: khẳng định `container.querySelectorAll("label").length === 0` (nếu còn bất kỳ `<label>` trơ nào thì test fail ngay).

#### 9.3 Verification Commands (Windows PowerShell 5.1 — bắt buộc dùng `;`)

```powershell
npx vitest run src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts src/app/features/chat/components/hooks/useModelSelection.test.ts src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx src/app/features/gems/components/GemPreview.test.tsx src/app/features/personas/components/PersonaPreview.test.tsx src/lib/config/theme-config.test.ts; npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --expected-headings=201
```

#### 9.4 Visual QA Gate (Bắt Buộc — `.agents/rules/03-ui.md`)

- Chạy script Playwright tạm (nằm trong artifact scratch dir, không stage vào git) qua runner chống treo:
  `node scripts/visual-qa-runner.mjs --script <artifact-scratch>/visual-qa-minor-polish.mjs`
- Mock session/API bằng `page.route` (tái dùng mẫu `tests/e2e/helpers/*`) để render dữ liệu đầy đủ trên 3 route:
  1. `/novelcrafter` (sidebar trái MỞ mặc định, bài viết có chương): chụp Desktop `1440×900` (Dark & Light), Desktop `1280×800` (Dark), và Mobile `375×812` (Dark & Light). Kiểm tra DOM: `scrollWidth <= innerWidth`, bounding box nút `"Kiểm tra nhanh"` & `"Gợi ý tình tiết"` không bị cắt và không chạm `[data-testid="chapter-format-menu-trigger"]`.
  2. `/features/gems` (bấm nút Xem trước mở `GemPreview` với Gem đầy đủ trường): chụp Desktop `1440×900` & Mobile `375×812` × Dark/Light, xác minh `0` `<label>` trơ trong khối preview.
  3. `/features/personas` (bấm nút Xem trước mở `PersonaPreview` với Persona đầy đủ trường): chụp Desktop `1440×900` & Mobile `375×812` × Dark/Light, xác minh `0` `<label>` trơ trong khối preview.
- Gọi `read_file` đọc trực tiếp **100% ảnh `.png`** vừa chụp để kiểm tra trực quan bố cục, căn lề, khoảng cách, không cắt chữ, không lỗi tương phản Dark/Light trước khi nghiệm thu.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro                                                                                                                                                         | Mức độ         | Phương án phòng ngừa & Technical Control (`[SRC]` / Probe)                                                                                                                                                                                                                                                                                                                               |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1**: Sửa `useChapterQuickCheck.ts` vô tình phá vỡ happy path self-promotion, rò `error` draft sang Story B, hoặc bị `reqId` cũ xóa nhầm cờ của `reqId` mới. | **Trung bình** | Khóa hạ `pendingDraftPromotionRef = false` theo `requestIdRef.current === reqId` sau `ensureStoryConversation()` + `catch` + `finally`, dùng `promotedConversationIdRef` + `isStaleContext(targetConvId)` + `clearDeferredStaleState()`; khóa hồi quy bằng `TC-W3-09` (`src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts:202-243`) và `TC-M1-01..06`.                    |
| **R2**: Xóa khóa `targetConvId` khỏi `Map` trong `finally` của `useModelSelection.ts` gây ABA collision nếu tái dùng bộ đếm per-conversation từ `1`.           | **Trung bình** | Dùng `modelChangeCounterRef` tăng đơn điệu toàn cục (`++modelChangeCounterRef.current`) làm giá trị lưu vào `modelChangeSeqRef.current.set(targetConvId, seq)`, khóa bằng Negative Probe `TC-M2-02` trong `src/app/features/chat/components/hooks/useModelSelection.test.ts`.                                                                                                            |
| **R3**: `ChapterAiToolbar` chuyển sang `flex-wrap` làm tăng chiều cao thanh công cụ quá mức hoặc tạo tràn ngang trên `768px` / Mobile `375px`.                 | **Trung bình** | Giữ `ChapterAiToolbar` trong khung `hidden md:block shrink-0` (`src/app/features/novelcrafter/components/NovelcrafterWriteStage.tsx:341`), dùng `gap-y-1.5` gọn (`6px`), bỏ `shrink-0` ở nhóm phải (thay bằng `flex-wrap max-w-full`), khóa bằng `TC-M3-01` + Visual QA Gate `TC-M3-02` đo `scrollWidth <= innerWidth` và soi ảnh thật bằng `read_file` tại `1440px`, `1280px`, `375px`. |
| **R4**: File hook hoặc UI component vượt trần `TC-13` (`350L` / `500L`) sau khi Prettier format.                                                               | **Thấp**       | Tất cả 5 file production có dư địa lớn (`235/350L`, `220/350L`, `406/500L`, `80/500L`, `113/500L`); xác minh trực tiếp bằng `npx vitest run src/lib/config/theme-config.test.ts` (`src/lib/config/theme-config.test.ts:470-477`).                                                                                                                                                        |
| **R5**: Lưu trữ `docs/CHANGELOG.md` làm mất hoặc trùng heading so với `docs/archive/CHANGELOG-legacy.md`.                                                      | **Thấp**       | Di chuyển nguyên khối 4 mục `<= 2026-12-14` (`docs/CHANGELOG.md:145-187`) sang ngay sau `---` dòng 6 của `docs/archive/CHANGELOG-legacy.md`, khóa bằng `node scripts/verify-docs.mjs --expected-headings=201` (`scripts/verify-docs.mjs:398-409`).                                                                                                                                       |

---

## Audit History

<!-- @reviewer appends Audit Run blocks below this line. -->

### Audit Run 1

[REVIEWER_MODEL: gemini]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Revision `1` (không có lỗi cũ từ vòng trước).
- Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-qa-minor-polish.md` (exit `0`):
  - `[PASS] SECTIONS 7/7`
  - Toàn bộ `56/56` `LINE_REF` kiểm tra đạt `PASS`.
  - `[INFO] CRITIC_REQUIRED no`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

#### Critic Findings

| #   | Loại           | Mức       | `file:line`                                                                                                                                                 | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | :------------- | :-------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | `[MAJOR]` | `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:51-76,96-111,156-166`                                                                          | `[SRC]`, `[ADV]` | Mục `6.1` bỏ sót quy tắc xóa `pendingDraftPromotionRef.current = false` (có điều kiện `requestIdRef.current === reqId`) ngay khi `await ensureStoryConversation()` resolve hoặc reject trong `catch`, và thiếu reset `promotedConversationIdRef.current = null` đầu lượt draft mới. Trong code hiện tại (`lines 96-111, 156-166`), cờ `pendingDraftPromotionRef` vẫn giữ `true` khi resolve có `conversationId` hoặc khi `catch` lỗi, còn `line 101` lại xóa không điều kiện khi `requestIdRef.current !== reqId`. Hậu quả: (a) `TC-M1-04` sẽ **FAIL** vì `pendingDraftPromotionRef.current \|\| promotedConversationIdRef.current === selectedConversationId` đánh giá thành `true \|\| false = true` nên không reset `result`; (b) khi `ensureStoryConversation()` reject trên draft rồi user chuyển sang `("conv-B", "ch-1")`, `useEffect` coi là self-promotion và rò `error` của draft sang Story B; (c) khi chạy nhanh 2 lượt trên draft (`reqId=1` bị `reqId=2` hủy), `reqId=1` xóa `pendingDraftPromotionRef` không điều kiện sẽ làm `reqId=2` bị false-abort khi self-promote trước lúc resolve. Cần bổ sung đặc tả chính xác vào mục `6.1`, Bước 1, và thêm Negative Probe cho kịch bản draft reject rồi chuyển Story B vào mục `8` (`TC-M1-02`/`TC-M1-05`). |
| 2   | DEFECT         | `[MINOR]` | `src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx:13,69`                                                                                  | `[SRC]`          | `DICT.novelcrafterSlotBrainstorm` trong unit test hiện là `"Gợi ý"` và được `TC-U04` (`line 69`) khóa cứng, trong khi bảng `TC-M3-01` của plan ghi `"Gợi ý tình tiết"` (chuỗi live tại `src/lib/utils/translations/vi.ts:1143`). Cần chỉnh `TC-M3-01` đối chiếu `"Gợi ý"` để giữ nguyên `TC-U04` (giữ `"Gợi ý tình tiết"` cho Visual QA live `TC-M3-02`), và gắn `data-testid="chapter-ai-toolbar-row"` tại `ChapterAiToolbar.tsx:240` để khóa kiểm tra container ngoài tường minh.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 3   | RISK_DISMISSED | `[MINOR]` | `src/app/features/chat/components/hooks/useModelSelection.ts:142-158`                                                                                       | `[SRC]`, `[ADV]` | Đã đối chiếu guard `!selectedConversationId` tại `line 142` và mô phỏng đồng thời: `modelChangeCounterRef` tăng đơn điệu + `Map<string, number>` theo `targetConvId` + xóa có điều kiện trong `finally` xử lý đúng cross-conversation rollback, same-conversation race và chặn ABA collision.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 4   | RISK_DISMISSED | `[MINOR]` | `src/components/ui/popover.tsx:16`, `src/components/ui/dropdown-menu.tsx:61`, `src/app/features/novelcrafter/components/NovelcrafterWriteStage.tsx:340-366` | `[SRC]`          | `ChapterAiToolbar` nằm trong khối `hidden md:block shrink-0` phía trên `flex-1 min-h-0` (không sticky), và cả `PopoverContent` lẫn `DropdownMenuContent` đều render qua Radix Portal; đổi sang `flex-wrap` không cắt menu và không ảnh hưởng Mobile `375px`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 5   | RISK_DISMISSED | `[MINOR]` | `docs/CHANGELOG.md:145-187`, `docs/archive/CHANGELOG-legacy.md:3-8`, `scripts/verify-docs.mjs:377-409`                                                      | `[SRC]`, `[CMD]` | Baseline `verify-docs.mjs` xác nhận `34,976` bytes và `16 + 184 = 200` headings; đoạn `145-187` chứa đúng 4 headings `<= 2026-12-14`, nên chuyển 4 mục sang archive và thêm 1 mục mới cho đúng `13 + 188 = 201` headings và `< 35,000` bytes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                                  | Kết quả | Bằng chứng                                                                                                                                                                                                                                                    | Chi tiết                                                                                                                                                                                                                                                                          |
| :--------------------------------------------------- | :------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7 mục + `verify-plan.mjs`) | PASS    | `[CMD]` `node scripts/verify-plan.mjs docs/plans/2026-12-17-qa-minor-polish.md` (exit `0`)                                                                                                                                                                    | Đủ 7/7 mục bắt buộc, `56/56` `LINE_REF` khớp codebase, `CRITIC_REQUIRED no`, đúng ràng buộc không tách production file.                                                                                                                                                           |
| Skills Loaded & Applied                              | PASS    | `[SRC]` `.agents/rules/02-quality.md`, `eslint.config.mjs:119-144`                                                                                                                                                                                            | Đã ánh xạ `03-ui.md`, `emil-design-eng`, `modern-web-guidance`; không chạm API/DB/streaming/translations nên không cần thêm skill miền khác.                                                                                                                                      |
| S1: Cold-start & Build                               | PASS    | `[CMD]` `npm run type-check` (exit `0`), `[SRC]` `package.json:68-116`, `vitest.config.ts:8`                                                                                                                                                                  | Type-check baseline sạch; không thêm dependency mới hay biến môi trường mới; Vitest mặc định `happy-dom`.                                                                                                                                                                         |
| S2: Runner Lifecycle & Teardown                      | FAIL    | `[SRC]` `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:96-111,156-166`, `[ADV]`                                                                                                                                                                 | Thiếu dọn cờ `pendingDraftPromotionRef.current = false` theo `requestIdRef.current === reqId` sau `await ensureStoryConversation()` và trong `catch`, gây rò trạng thái `error`/false-abort khi hủy hoặc chuyển truyện.                                                           |
| S3: Database & Temporal Logic                        | N/A     | —                                                                                                                                                                                                                                                             | Kế hoạch chỉ sửa 5 file client `src/app/features/**`, 5 file unit test và 2 file changelog; không đụng `supabase/` hay schema DB.                                                                                                                                                 |
| S4: Cross-Task State Flow                            | FAIL    | `[SRC]` `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:51-76,96-111`, `[ADV]`                                                                                                                                                                   | Sự kết hợp giữa `useEffect` (`pendingDraftPromotionRef \|\| promotedConversationIdRef === selectedConversationId`) và `runQuickCheck` chưa hạ `pendingDraftPromotionRef` sau khi `ensureStoryConversation()` resolve khiến `TC-M1-04` bị trượt và `error` draft lọt sang Story B. |
| S5: Security Boundary & 3-Tier Auth                  | N/A     | —                                                                                                                                                                                                                                                             | Không sửa API route, `*.server.ts`, auth session, RLS hay Redis.                                                                                                                                                                                                                  |
| S6: External Resilience & Serverless Cap             | N/A     | —                                                                                                                                                                                                                                                             | Không sửa AI provider client hay route có `maxDuration`.                                                                                                                                                                                                                          |
| Domain (Vikini UI Tokens, `TC-13`, Docs)             | PASS    | `[CMD]` `npx vitest run src/lib/config/theme-config.test.ts` (`63/63` pass), `[CMD]` `npx eslint --print-config src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts` (exit `0`), `[SRC]` `GemPreview.tsx:44,54,68`, `PersonaPreview.tsx:63,74,91,101` | Quy tắc `react-hooks/exhaustive-deps` (`[2]`) và `@typescript-eslint/no-explicit-any` (`[2]`) đang hiệu lực; các hook/UI component nằm xa trần `350L`/`500L` của `TC-13`; không tạo chuỗi hardcode ngoài i18n.                                                                    |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời (`useChapterQuickCheck` rapid re-run trên draft)**:
  - Cơ chế: Rapid double-run `runQuickCheck()` trên `(null, "ch-1")`
  - `T1`: `reqId=1` đặt `pendingDraftPromotionRef = true`, chờ `ensureStoryConversation()` #1 | `T2`: `reqId=2` abort #1, đặt `requestIdRef = 2`, `pendingDraftPromotionRef = true`, chờ #2 | `T3`: #1 trả về và nếu xóa `pendingDraftPromotionRef = false` không kiểm tra `requestIdRef.current === reqId` (theo code cũ `useChapterQuickCheck.ts:101`) thì cờ của #2 bị mất, sau đó #2 self-promote prop `null -> conv-2` bị `useEffect` hủy nhầm.
  - Kết cục: **Lỗi `[MAJOR]`** — cần khóa `if (requestIdRef.current === reqId) pendingDraftPromotionRef.current = false`.
- **Trục 2 — Khoảng trống check→use / TOCTOU (`useChapterQuickCheck` hậu `ensureStoryConversation()` & `TC-M1-04`)**:
  - Cơ chế: Draft resolve trước commit prop rồi user chuyển Story B
  - `T1`: `(null, "ch-1")` chạy `runQuickCheck()`, `pendingDraftPromotionRef = true`, `ensureStoryConversation()` resolve `"conv-draft-new"` trong khi prop vẫn `null`, đặt `promotedConversationIdRef = "conv-draft-new"` | `T2`: Vì mục `6.1` không đặt lại `pendingDraftPromotionRef = false` sau resolve, `fetch` hoàn tất với `pendingDraftPromotionRef` vẫn `true` | `T3`: `rerender({ convId: "conv-story-B" })` chạy `useEffect`, điều kiện `pendingDraftPromotionRef.current \|\| promotedConversationIdRef.current === "conv-story-B"` trả `true`.
  - Kết cục: **Lỗi `[MAJOR]`** — `result` của draft không được reset khi chuyển sang Story B (`TC-M1-04` thất bại).
- **Trục 3 — Thất bại giữa chừng & dọn dẹp (`ensureStoryConversation()` reject trên draft + `useModelSelection` cleanup)**:
  - Cơ chế A (`useChapterQuickCheck` reject): `T1`: `(null, "ch-1")` chạy `runQuickCheck()`, `pendingDraftPromotionRef = true` | `T2`: `ensureStoryConversation()` reject -> vào `catch` đặt `error` nhưng không hạ `pendingDraftPromotionRef` | `T3`: User chuyển sang `("conv-B", "ch-1")` -> `useEffect` thấy `pendingDraftPromotionRef === true` nên giữ nguyên `error` của draft trên Story B.
  - Kết cục A: **Lỗi `[MAJOR]`** — phải hạ `pendingDraftPromotionRef.current = false` (khi `requestIdRef.current === reqId`) trong `catch` và sau `await ensureStoryConversation()`.
  - Cơ chế B (`useModelSelection` cross-conversation & ABA): `T1`: Conv A (`seq=1`) đang chờ | `T2`: Conv B (`seq=2`) thành công và `finally` xóa `"conv-B"`, `"conv-A" => 1` giữ nguyên | `T3`: Conv A reject -> khớp `map.get("conv-A") === 1` -> rollback đúng Conv A; trên cùng Conv A, `seq=3` không bao giờ trùng `seq=1` sau khi `seq=2` xóa key.
  - Kết cục B: **An toàn**.
- **Trục 4 — Môi trường serverless**: `N/A` (toàn bộ 4 mục sửa chỉ chạy trên client React hooks/components và file Markdown docs).

- **Commands Executed**:
  1. `node scripts/verify-plan.mjs docs/plans/2026-12-17-qa-minor-polish.md` (exit `0`)
  2. `npm run type-check; node scripts/verify-docs.mjs` (exit `0`)
  3. `npx vitest run src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts src/app/features/chat/components/hooks/useModelSelection.test.ts src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx --reporter=dot` (exit `0`, `3` files / `12` tests pass)
  4. `npx vitest run src/lib/config/theme-config.test.ts --reporter=dot` (exit `0`, `1` file / `63` tests pass)
  5. `npx eslint --print-config src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts` (exit `0`)
  6. `git grep -n "novelcrafterSlotBrainstorm" src/lib/utils/translations/` (exit `0`)
  7. `git ls-files src/app/features/gems/components/ src/app/features/personas/components/` (exit `0`)
  8. `git grep -n "## 2026-" docs/CHANGELOG.md` (exit `0`)
  9. `git grep -n "GemPreview" src/ tests/; git grep -n "PersonaPreview" src/ tests/` (exit `0`)

#### 4. Kết Luận

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: gemini]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-qa-minor-polish.md` (exit `0`):
  - `[PASS] SECTIONS 7/7`
  - Toàn bộ `58/58` `LINE_REF` kiểm tra đạt `PASS`.
  - `[INFO] CRITIC_REQUIRED no`
  - `[PASS] CRITIC_FLOOR 5 findings with valid file:line`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

| #   | Lỗi từ Audit Run 1                                                                                                                                                                                                                                                                                                                       | Trạng thái | Bằng chứng đối chiếu                                                                                                                                                                                                                                                                                                                                         |
| --- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `[MAJOR]` `useChapterQuickCheck.ts:51-76,96-111,156-166` — thiếu hạ `pendingDraftPromotionRef.current = false` theo `requestIdRef.current === reqId` sau `ensureStoryConversation()` / `catch` / `finally`, thiếu xóa `promotedConversationIdRef = null` đầu lượt draft mới, và thiếu Negative Probe cho draft reject / rapid double-run | **ĐÃ SỬA** | `[SRC]` `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:51-76,96-111,156-166`, `[ADV]` — Revision 2 bổ sung đầy đủ vòng đời ref (`startedFromDraft`, `clearDeferredStaleState`, khóa `requestIdRef.current === reqId` ở sau `await`, `catch`, `finally`, xóa `promotedConversationIdRef = null` trước `await`) và thêm `TC-M1-05` + `TC-M1-06`. |
| 2   | `[MINOR]` `ChapterAiToolbar.test.tsx:13,69` — lệch chuỗi mock `"Gợi ý"` với `"Gợi ý tình tiết"` trong `TC-M3-01` và thiếu `data-testid` container ngoài                                                                                                                                                                                  | **ĐÃ SỬA** | `[SRC]` `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:240`, `src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx:13,69` — Revision 2 thêm `data-testid="chapter-ai-toolbar-row"` và đồng bộ `TC-M3-01` theo `"Gợi ý"` (giữ nguyên `TC-U04`, giữ `"Gợi ý tình tiết"` cho Visual QA live `TC-M3-02`).                          |

#### Critic Findings

| #   | Loại           | Mức       | `file:line`                                                                                                                                                                                                     | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | :------------- | :-------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | RISK_DISMISSED | `[MINOR]` | `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:51-76,96-111,156-170`                                                                                                                              | `[SRC]`, `[ADV]` | Mô phỏng lại toàn bộ 6 kịch bản `TC-M1-01..06` và `TC-W3-09`: hạ `pendingDraftPromotionRef = false` có điều kiện `requestIdRef.current === reqId` sau `await`/`catch`/`finally` và chỉ ghi `promotedConversationIdRef` khi `startedFromDraft && selectedConversationIdRef.current === null` đóng kín cả race `null -> conv-B`, `TC-M1-04`, draft reject rồi chuyển truyện, lẫn rapid double-run trên draft. |
| 2   | RISK_DISMISSED | `[MINOR]` | `src/app/features/chat/components/hooks/useModelSelection.ts:124,142-158`                                                                                                                                       | `[SRC]`, `[ADV]` | Guard `!selectedConversationId` tại `line 142` bảo đảm `targetConvId` luôn là chuỗi hợp lệ; `modelChangeCounterRef` đơn điệu + `Map<string, number>` + dọn khóa có điều kiện trong `finally` xử lý an toàn cross-conversation rollback và ABA collision.                                                                                                                                                    |
| 3   | RISK_DISMISSED | `[MINOR]` | `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:240-241,340`, `src/app/features/gems/components/GemPreview.tsx:44,54,68`, `src/app/features/personas/components/PersonaPreview.tsx:63,74,91,101` | `[SRC]`, `[CMD]` | Toàn bộ 5 file production giữ nguyên in-place không tách module mới, nằm dưới trần `TC-13` (`350L`/`500L` xác minh qua `theme-config.test.ts:470-477`), Radix Portal giữ nguyên popovers/dropdowns khi `flex-wrap`, và 7 thẻ `<label>` trơ khớp chính xác các dòng trong `GemPreview.tsx` & `PersonaPreview.tsx`.                                                                                           |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                                  | Kết quả | Bằng chứng                                                                                                                                                                                                       | Chi tiết                                                                                                                                                                                                                                              |
| :--------------------------------------------------- | :------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7 mục + `verify-plan.mjs`) | PASS    | `[CMD]` `node scripts/verify-plan.mjs docs/plans/2026-12-17-qa-minor-polish.md` (exit `0`)                                                                                                                       | Đủ 7/7 mục bắt buộc, `58/58` `LINE_REF` đạt `PASS`, `CRITIC_REQUIRED no`, `0` production file mới.                                                                                                                                                    |
| Skills Loaded & Applied                              | PASS    | `[SRC]` `.agents/rules/02-quality.md`, `eslint.config.mjs:119-144`                                                                                                                                               | Đã ánh xạ `03-ui.md`, `emil-design-eng`, `modern-web-guidance`; không chạm API/DB/streaming/translations.                                                                                                                                             |
| S1: Cold-start & Build                               | PASS    | `[CMD]` `npm run type-check` (exit `0`), `[SRC]` `package.json:68-116`, `vitest.config.ts:8`                                                                                                                     | Type-check baseline sạch; không thêm package hay biến môi trường mới; Vitest dùng `happy-dom`.                                                                                                                                                        |
| S2: Runner Lifecycle & Teardown                      | PASS    | `[SRC]` `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:41-48,96-111,156-170`, `src/app/features/chat/components/hooks/useModelSelection.ts:146-158`, `[ADV]`                                       | Cleanup `AbortController` khi unmount, `pendingDraftPromotionRef` khóa theo `requestIdRef.current === reqId` ở `try`/`catch`/`finally`, `clearDeferredStaleState()` an toàn unmount/stale, và xóa khóa `Map` trong `finally` của `useModelSelection`. |
| S3: Database & Temporal Logic                        | N/A     | —                                                                                                                                                                                                                | Kế hoạch không chạm `supabase/`, `database-migrations/`, hay schema DB.                                                                                                                                                                               |
| S4: Cross-Task State Flow                            | PASS    | `[SRC]` `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:51-76`, `src/app/features/novelcrafter/utils/storyTransportApi.ts:118-145`, `src/app/features/chat/components/ChatApp.tsx:159-169`, `[ADV]` | Đồng bộ ref ngữ cảnh `(selectedConversationIdRef, activeChapterIdRef, promotedConversationIdRef)` tương thích cả 2 thứ tự commit draft promotion và chặn rò state sang Story B; không đổi props/return signature của cả 2 hooks.                      |
| S5: Security Boundary & 3-Tier Auth                  | N/A     | —                                                                                                                                                                                                                | Không chạm API route, `*.server.ts`, auth session, RLS hay Redis.                                                                                                                                                                                     |
| S6: External Resilience & Serverless Cap             | N/A     | —                                                                                                                                                                                                                | Không chạm AI provider client hay route có `maxDuration`.                                                                                                                                                                                             |
| Domain (Vikini UI Tokens, `TC-13`, Docs)             | PASS    | `[CMD]` `npx vitest run src/lib/config/theme-config.test.ts` (`63/63` pass), `[CMD]` `node scripts/verify-docs.mjs` (exit `0`), `[SRC]` `docs/CHANGELOG.md:145-187`, `scripts/verify-docs.mjs:377-409`           | Token Vikini 3.0 bảo toàn, trần dòng `TC-13` an toàn (`235/350L`, `220/350L`, `406/500L`, `80/500L`, `113/500L`), `CHANGELOG.md` archive đúng 4 mục `<= 2026-12-14` (`13 + 188 = 201` headings, `< 35,000` bytes).                                    |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời (`TC-M1-06` & `TC-M2-01`)**:
  - Cơ chế A (`useChapterQuickCheck` rapid double-run): `T1`: `reqId=1` chờ `ensure1` (`pendingDraftPromotionRef=true`) | `T2`: `reqId=2` abort `reqId=1`, nâng `requestIdRef=2`, đặt `pendingDraftPromotionRef=true`, `promotedConversationIdRef=null` | `T3`: `ensure1` resolve/reject -> `requestIdRef.current !== 1` nên bỏ qua dọn cờ, `reqId=2` self-promote `null -> conv-2` không bị false-abort. Kết cục: **An toàn**.
  - Cơ chế B (`useModelSelection` cross-conversation): `T1`: Conv A (`seq=1`) đang chờ | `T2`: Conv B (`seq=2`) thành công, `finally` xóa `"conv-B"` | `T3`: Conv A reject -> khớp `map.get("conv-A") === 1` -> rollback đúng Conv A. Kết cục: **An toàn**.
- **Trục 2 — Khoảng trống check→use / TOCTOU (`TC-M1-01`, `TC-M1-03`, `TC-M1-04`)**:
  - Cơ chế: Draft `(null, "ch-1")` -> switch `("conv-B", "ch-1")` khi `ensureStoryConversation()` pending hoặc hậu `fetch` | `T1`: `ensureStoryConversation()` resolve `"conv-draft-A"` | `T2`: `pendingDraftPromotionRef` hạ về `false` ngay sau `await`; nếu prop đã sang `"conv-B"`, `isStaleContext("conv-draft-A")` trả `true` -> `clearDeferredStaleState()` không gọi `fetch`; nếu prop còn `null`, lưu `promotedConversationIdRef = "conv-draft-A"` để `rerender("conv-draft-A")` giữ kết quả còn `rerender("conv-story-B")` reset ngay. Kết cục: **An toàn**.
- **Trục 3 — Thất bại giữa chừng & dọn dẹp (`TC-M1-02`, `TC-M1-05`, `TC-M2-02`)**:
  - Cơ chế: `ensureStoryConversation()` reject khi đang ở draft hoặc sau khi chuyển `"conv-B"` | `T1`: `catch` hạ `pendingDraftPromotionRef = false` theo `requestIdRef.current === reqId` | `T2`: Nếu đã chuyển `"conv-B"`, `isStaleContext(null)` trả `true` -> không log/toast/setError; nếu vẫn ở draft, đặt `error` trên draft rồi khi user chuyển `"conv-B"` sau đó `useEffect` thấy cả 2 ref promotion đều rỗng nên reset `error = null`. Với `useModelSelection`, counter đơn điệu `modelChangeCounterRef` ngăn ABA sau khi `finally` xóa key. Kết cục: **An toàn**.
- **Trục 4 — Môi trường serverless**: `N/A` (toàn bộ thay đổi chạy trên client React hooks/components và file Markdown docs).

- **Commands Executed**:
  1. `node scripts/verify-plan.mjs docs/plans/2026-12-17-qa-minor-polish.md` (exit `0`) — xác minh lại trên Revision 2.
  2. Kế thừa kết quả baseline không đổi trên codebase từ Audit Run 1 (`npm run type-check`, `node scripts/verify-docs.mjs`, `vitest run` 3 test suites + `theme-config.test.ts`, `eslint --print-config`).

#### 4. Kết Luận

[PLAN_APPROVED]
