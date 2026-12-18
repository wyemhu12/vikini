# Implementation Plan: App Audit Wave 3 — UI/UX, Optimistic Rollback, Song ngữ VI/EN, A11y, Dead CSS/i18n & Visual QA Gate

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini])
- **Date**: 2026-12-17
- **Revision**: 3
- **Status**: Completed
- **Sensitive Surfaces**: Không chạm Database (`supabase/`, `*.sql`), không chạm Security/Auth/Server (`*.server.ts`, `src/app/api/**`, `src/proxy.ts`, `next.config.ts`), không chạm Governance (`.agents/**`, `.husky/**`, `AGENTS.md`, `scripts/code-freeze-guard.js`), và không sửa `package.json`. Toàn bộ thay đổi nằm ở tầng UI/hooks/stores phía client, CSS, từ điển song ngữ `vi.ts`/`en.ts`, co-located unit tests và `tests/e2e/a11y.spec.ts`. (`CRITIC_REQUIRED no`).

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### 1.1 Mục Tiêu (Goal)

Khắc phục triệt để **25 hạng mục đã xác minh thuộc Đợt 2 — Wave 3** mà **KHÔNG tách file sản phẩm hiện có thành module mới**, giữ toàn bộ file nằm gọn trong ngân sách dòng `TC-13` (UI `<= 500L`, hooks `<= 350L`, `lib/` `<= 400L`, API `<= 300L`) và `TC-14` (0 unscoped Zustand selectors):

1. **Nhóm 1 — Image Studio & Gallery UI/UX (`4` mục: `A3-08`, `A3-11`, `A3-12`, `A3-15`)**:
   - Giữ thanh tìm kiếm/bộ lọc hiện diện khi bật lọc Favorites trả về danh sách rỗng (`GalleryView.tsx`), kèm `EmptyState` có nút quay lại tất cả ảnh.
   - Cho phép bật/tắt `SplitCompareSlider` tự do trên ảnh `studioMode === "perception"` và tự reset theo từng ảnh mới (`StudioStage.tsx`).
   - Tách riêng lớp animation vào/ra (`<motion.div>`) khỏi lớp `transform` zoom/pan (`<div>`) trong `ImageLightbox.tsx` để loại bỏ xung đột Framer Motion `animate={{ scale: 1 }}` với `style.transform`.
   - Ngăn `ArrowLeft`/`ArrowRight` trong `SplitCompareSlider` làm nhảy ảnh `GalleryDetailDialog`, và ngăn phím `Escape` khi mở `confirm()` đóng luôn `GalleryDetailDialog` phía sau (`useGalleryController.ts`, `SplitCompareSlider.tsx`).
2. **Nhóm 2 — Chat UI/UX & Optimistic Rollback (`3` mục: `A1-10`, `A1-13`, `A1-15`)**:
   - Rollback tin nhắn user lạc quan, dừng/xóa typewriter + `streamingAutoRouteRef` và khôi phục prompt dài vào ô nhập (khi ô nhập đang trống và không phải `regenerate`/`skipUserAppend`/`skipRestoreInput`) khi gặp lỗi trước khi stream (`HTTP 429/403/503` hoặc network error trước `processStreamResponse`) trong `useChatStreamExecution.ts`; riêng `handleContinue` (`useChatMessageActions.ts`) truyền `skipRestoreInput: true` để không đổ chuỗi hệ thống `continuePrompt` vào ô nhập.
   - Rollback danh sách tin nhắn khi `DELETE /api/messages/:id` thất bại có guard chống rò rỉ khi đổi hội thoại (`useChatModals.ts`), và rollback model hội thoại khi `setConversationModel()` thất bại có guard `modelChangeSeqRef` chống race giữa 2 lần đổi model liên tiếp (`useModelSelection.ts`).
   - Gỡ `scroll-smooth` khỏi `#main-content` trong `ChatApp.tsx`, thêm `handleWheel` và hạ ngưỡng thoát auto-scroll trong `useChatScroll.ts` (`80px -> 24px` desktop, `150px -> 48px` touch) để user kéo lên thoát auto-scroll ngay lập tức khi AI đang stream.
3. **Nhóm 3 — Novelcrafter UI/UX & Hooks (`3` mục: `A2-11`, `A2-14`, `A2-15`)**:
   - Gỡ các handler `onMouseEnter`/`onMouseLeave`/`onFocus`/`onBlur` thủ công trên `TooltipPrimitive.Trigger` của `NovelcrafterActionTooltip.tsx` và `PromptSourceTooltip.tsx` để khôi phục `delayDuration={150}` của Radix; phát hiện `disabled` trên cả con trực tiếp và con lồng 1 cấp `asChild` (như `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:194-214`), đồng thời đổi điều kiện render của `src/app/features/novelcrafter/components/PromptSourceTooltip.tsx:96` sang `!effectiveDisabled && effectiveOpen` để đóng tooltip ngay lập tức trên toàn bộ 13+ vị trí gọi.
   - Mở rộng phạm vi reset của `useChapterQuickCheck.ts` theo cả `selectedConversationId` và `activeChapter.id`, đồng thời miễn reset khi chính lượt `runQuickCheck()` vừa tạo conversation mới (`null -> createdConvId`) cho truyện nháp.
   - Bảo vệ toàn bộ state update và `finally { setIsScanning(false) }` của `useCodexAutoExtract.ts` bằng `abortRef.current === ac` để request #1 bị abort không tắt spinner của request #2.
4. **Nhóm 4 — UX, Song ngữ VI/EN, A11y, Dead CSS & Dead i18n (`14` mục: `A6-02`..`A6-15`)**:
   - Reset `hasDirtyEditor` về `false` khi unmount `GemEditor.tsx` & `PersonaEditor.tsx` (`A6-02`).
   - Hiển thị tên Gem/Persona đang áp dụng (hoặc mô tả mặc định khi chưa chọn) thay vì `conversationId.slice(0, 8)` trong `GemManager.tsx` & `PersonaManager.tsx` (`A6-03`).
   - Nâng cấp `confirm-dialog.tsx` sang `AlertDialog` (`@/components/ui/alert-dialog`: `role="alertdialog"`, `z-(--z-popover)` = `75`), bỏ prop `onInteractOutside` (không có trên `AlertDialogContentProps`), giữ `<Button>` kèm `cancelBtnRef`/`confirmBtnRef` + `onOpenAutoFocus` để focus nút Cancel khi `variant === "danger"`, và luôn render `<AlertDialogDescription>` (dùng `sr-only` khi trống) tránh cảnh báo console (`A6-04`).
   - Song ngữ hóa toàn bộ nhãn tiếng Anh hardcode tại `PersonaPreview.tsx`, `GemPreview.tsx`, `GemEditor.tsx`, `IconPicker.tsx` (giữ nguyên import `@/lib/store/languageStore` tuân thủ biên `A5-13`) (`A6-05`).
   - Đưa `localStorage.getItem` ra khỏi `useState` initializer vào `useEffect` có `try/catch` tại `SidebarSection.tsx` & `ProjectNode.tsx` (`A6-06`).
   - Định nghĩa `@utility slide-in-from-right-4` & `slide-in-from-bottom-4` trong `animations.css` và đổi class modal Desktop của `GemModal.tsx` & `PersonaModal.tsx` sang `max-sm:data-[state=open]:slide-in-from-bottom sm:data-[state=open]:zoom-in-95` (`A6-07`).
   - Gắn `htmlFor`/`id` (và `role="group" aria-labelledby` cho nhóm nút) cho đủ 15 nhãn tại `GemEditor.tsx`, `PersonaEditor.tsx`, `CreateProjectModal.tsx`, thêm `aria-pressed` cho 8 nút Tone và `type="button"` + `focus-visible:ring-2` cho nút Save của `GemEditor.tsx` (`A6-08`).
   - Thêm `aria-label` và `aria-pressed` cho 30 nút Lucide icon + 24 nút emoji trong `IconPicker.tsx` (`A6-09`).
   - Nâng cấp thanh trượt chế độ Overlay của `ImageCompareModal.tsx` thành `role="slider"` focusable bằng bàn phím (`ArrowLeft`/`ArrowRight`/`Home`/`End`) và song ngữ hóa nhãn `"VS"` (`A6-10`).
   - Thêm icon `X` vào nút `"Gỡ Gem"` (`GemQuickSwitch.tsx`) và thêm `role="status" aria-live="polite"` cho banner trạng thái (`GemManager.tsx`, `PersonaManager.tsx`) (`A6-11`).
   - Ngăn `HeaderBar.tsx` và `ChatControls.tsx` bị ẩn trên Desktop (`>= 768px`) do Framer Motion inline `transform` không bị `md:translate-y-0` ghi đè, và thêm `type="button"` cho 2 nút chọn Theme desktop (`A6-12`).
   - Dọn sạch chính xác **318 khóa dịch chết thực tế** khỏi cả `vi.ts` và `en.ts` bằng quy trình AST zero false-positive (giữ nguyên 3 mẫu động `studioPerception_*`, `studioBg_*`, `studioThink_*` và 18 khóa dùng trong test) đồng thời bổ sung **12 khóa song ngữ mới** (`A6-13`).
   - Xóa 2 file CSS chết (`tokens.css`, `shimmer.css`), gỡ import tại `globals.css` & `layout.tsx`, cập nhật `TC-11` (`theme-config.test.ts`), đổi toàn bộ 10 file dùng `scrollbar-thin` sang `.custom-scrollbar` (bổ sung `height: 5px` cho thanh cuộn ngang tại `utilities.css`), và bỏ inline scroll `style={{}}` tại `GemManager.tsx` & `PersonaManager.tsx` (`A6-14`).
   - Song ngữ hóa `aria-label="Breadcrumb"` (`projects/[id]/page.tsx`) và các fallback lỗi tiếng Anh tại `GemManager.tsx` & `PersonaManager.tsx` (`A6-15`).
5. **Nhóm 5 — Live Playwright A11y (`A7-02`) & Mandatory Visual QA Gate**:
   - Đã chạy kiểm chứng live Chromium (`npx playwright test tests/e2e/a11y.spec.ts --reporter=list`: 15/15 PASS, `0` `[a11y:info]`; và probe độc lập `axe-core@4.11.1` trên cả 7 routes × Desktop/Mobile + mobile options sheet: `violations = 0`, `aria-prohibited-attr = 0` trên `/?id=conv-e2e-123`) cùng quét TypeScript AST toàn `src/**/*.tsx`: nguyên nhân cảnh báo `[a11y:info] aria-prohibited-attr ×1` trước đây là `<EditorContent aria-label>` tại `src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx` (đã sửa ở Wave 1A, bị in xen dòng log do `fullyParallel: true` tại `playwright.config.ts:8` và thiếu tên route tại `tests/e2e/a11y.spec.ts:88`).
   - Sửa dứt điểm 3 vi phạm tĩnh `aria-prohibited-attr` còn sót lại toàn repo tại Novelcrafter Prompt Studio (`src/app/features/novelcrafter/components/prompt-studio/PromptStudioActionList.tsx:140,186`, `src/app/features/novelcrafter/components/prompt-studio/PromptStudioContextToggles.tsx:116`), đồng thời nâng `"aria-prohibited-attr"` lên luật hard-fail trong `tests/e2e/a11y.spec.ts` kèm in rõ route/viewport + CSS selector để chống hồi quy vĩnh viễn trên `/?id=conv-e2e-123` và mọi route khác.
   - Thực thi Playwright Visual QA Gate qua `node scripts/visual-qa-runner.mjs --script <path>` chụp `.png` ở Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light cho các màn hình chạm tới và gọi `read_file` soi từng ảnh bằng mắt.

#### 1.2 Out of Scope (What We're NOT Doing)

- **KHÔNG tách bất kỳ file sản phẩm nào** thành sub-component/sub-hook mới (tuân thủ yêu cầu cứng của User).
- Không sửa API routes (`src/app/api/**`), server modules (`*.server.ts`), database schema/RLS, `package.json`, hoặc governance scripts (`.agents/**`).
- Không xóa 18 khóa dịch đang được kiểm chứng bởi `requiredKeys.test.ts` / unit tests, và không xóa 9 khóa truy cập động (`studioPerception_*`, `studioBg_*`, `studioThink_*`).
- Không thay đổi giao diện chức năng ngoài phạm vi 25 mục Wave 3 (không redesign layout Chat, Gallery, Studio hay Novelcrafter).
- Không chạy lệnh git mutating (`git add`, `commit`, `push`, `checkout`, `reset`, ...).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Tài liệu / Skill đã đọc (`read_file`) | Đường dẫn                                                                  | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                          |
| :------------------------------------ | :------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Core & Coding Rules                   | `.agents/rules/00-core.md`, `.agents/rules/01-coding.md`                   | Cấm `any`, cấm `console.log`, cấm git mutating, bắt buộc `toast.error()`, tuân thủ giới hạn dòng `TC-13` (UI `<= 500L`, hooks `<= 350L`).                                                                                                   |
| Quality Gates & Plan Review           | `.agents/rules/02-quality.md`, `.agents/rules/05-plan-review.md`           | Pre-Work Protocol, Test Failure Triage (Loại C cho `TC-11` & tooltip delay spec), bắt buộc Visual QA Gate qua `scripts/visual-qa-runner.mjs` + `read_file` ảnh `.png`, Windows PowerShell `;`.                                              |
| UI & Design System Rules              | `.agents/rules/03-ui.md`                                                   | Token Vikini 3.0 (`bg-(--surface)`, `z-(--z-popover)`, cấm `style={{}}`, cấm `bg-primary`/`bg-destructive`), focus ring `focus-visible:ring-2 focus-visible:ring-(--ring)`, `aria-pressed`, Radix `AlertDialog`, Visual QA Gate 4 biến thể. |
| Bilingual & Translation Skill         | `.agents/rules/04-bilingual.md`, `.agents/skills/add-translation/SKILL.md` | Chỉ dùng `useLanguage()` + `t("key")`; `src/components/ui/IconPicker.tsx` dùng `@/lib/store/languageStore` giữ biên 1 chiều `A5-13`; STE-lite microcopy + bảng thuật ngữ cố định; đồng bộ 100% `vi.ts` và `en.ts`.                          |
| Streaming Patterns Skill              | `.agents/skills/streaming-patterns/SKILL.md`                               | Hợp đồng `useChatStreamController` / `useChatStreamExecution`, bảo toàn typewriter buffer và phân tách lỗi trước stream (`!streamResult.ok` / pre-stream throw) với lỗi giữa stream (`finalizeAssistantMessage`).                           |
| Emil Design Engineering               | `.agents/skills/emil-design-eng/SKILL.md`                                  | Tách wrapper animation khỏi `style.transform` (`ImageLightbox.tsx`), modal Desktop giữ căn giữa `scale(0.95) -> 1` thay vì trượt đáy (`GemModal`, `PersonaModal`), thời lượng panel `<= 200ms` và tôn trọng `prefers-reduced-motion`.       |
| Evidence Bar & Lessons Learned        | `.agents/agents/reviewer/evidence-bar.md`, `docs/lessons-learned.md`       | Bằng chứng `[SRC]`/`[CMD]`/`[URL]` cho mọi giả định & rủi ro, Wiring Probes + Negative Probes tường minh, cập nhật `docs/CHANGELOG.md` và `docs/lessons-learned.md` sau khi xong.                                                           |

---

### 3. Assumptions & Cross-Task Dependencies

#### 3.1 Assumptions (kèm bằng chứng xác minh)

1. **`AlertDialog` primitive đã tồn tại sẵn trong `src/components/ui/alert-dialog.tsx` với `z-(--z-popover)` (`75`)** `[SRC]` `src/components/ui/alert-dialog.tsx:9-117`, `src/app/styles/themes/_shared/base.css:119-123`: `AlertDialogOverlay` và `AlertDialogContent` dùng `@radix-ui/react-alert-dialog` (`^1.1.15` tại `package.json:44`) và `z-(--z-popover)` (`75`), cao hơn `z-(--z-modal)` (`70`) của `Dialog`, nên `confirm-dialog.tsx` chỉ cần chuyển import mà không cần tạo file mới.
2. **`EmptyState` đã hỗ trợ sẵn action dạng `{ label, onClick }`** `[SRC]` `src/components/ui/empty-state.tsx:5-7,37-46`: cho phép `GalleryView.tsx` hiển thị nút `onClick={() => g.setShowFavoritesOnly(false)}` khi lọc Favorites rỗng mà không phải sửa `EmptyState`.
3. **`useChatStreamController.ts` đã duy trì sẵn `messagesRef` đồng bộ với `messages`** `[SRC]` `src/app/features/chat/components/hooks/useChatStreamController.ts:92,140-142`: truyền `messagesRef` vào `useChatStreamExecution` cho phép chụp snapshot `preSendMessages` đồng bộ trước mọi `setMessages(...)` mà không bị race do React 19 automatic batching.
4. **`src/app/features/chat/hooks/useConversationMutations.ts:158-180` rethrow lỗi trong `setConversationModel()`** `[SRC]` `src/app/features/chat/hooks/useConversationMutations.ts:167,174-177`: khi `PATCH /api/conversations` thất bại, `setConversationModel` ném `Error`, đi thẳng vào nhánh `catch` của `src/app/features/chat/components/hooks/useModelSelection.ts:146-149` để thực hiện rollback `patchConversationModel(selectedConversationId, prevModel)`.
5. **`IconPicker.tsx` đã tuân thủ biên 1 chiều `A5-13`** `[SRC]` `src/components/ui/IconPicker.tsx:8`: import `useLanguage` từ `@/lib/store/languageStore` (không import ngược từ `src/app/`).
6. **`tokens.css` và `shimmer.css` có 0 caller sản phẩm, duy nhất `TC-11` đang kiểm tra `tokens.css`** `[CMD]` `git grep` xác nhận 0 file trong `src/app/**` và `src/components/**` dùng bất kỳ class nào của `tokens.css` (`.bg-surface`, `.theme-surface-canvas`, `.bg-surface-muted`, `.bg-surface-elevated`, `.bg-control`, `.bg-control-hover`, `.border-token`, `.border-control`, `.card-surface`) hoặc `shimmer.css` (`.shimmer-block`, `.animate-fade-in`); chỉ còn import tại `src/app/globals.css:12`, `src/app/layout.tsx:2` và kiểm tra file tồn tại tại `src/lib/config/theme-config.test.ts:327-353`.
7. **Chính xác `10` file sản phẩm đang dùng `scrollbar-thin`** `[CMD]` `git grep -n "scrollbar-thin" src/` trả về đúng 10 dòng tại: `src/app/features/chat/components/FileManagerPanel.tsx:96`, `src/app/features/chat/components/FilePreviewArea.tsx:145`, `src/app/features/chat/components/InputForm.tsx:367`, `src/app/features/chat/components/SmartCode.tsx:160`, `src/app/features/gems/components/GemManager.tsx:288`, `src/app/features/gems/components/GemPreview.tsx:42`, `src/app/features/gems/components/GemQuickSwitch.tsx:167`, `src/app/features/personas/components/PersonaManager.tsx:308`, `src/app/features/personas/components/PersonaPreview.tsx:57`, `src/app/features/personas/components/PersonaQuickSwitch.tsx:166`.
8. **Phân tích AST toàn repo xác nhận chính xác `318` khóa dịch chết thực tế & `3` tiền tố động** `[CMD]` Script Node + TypeScript AST trên `src/lib/utils/translations/vi.ts` (`2,445` khóa) quét toàn bộ `src/`, `tests/`, `scripts/`, `requiredKeys.test.ts`, `index.test.ts`: chỉ tồn tại đúng 3 mẫu truy cập khóa động (`studioPerception_${pt}` tại `InspectorModeControls.tsx`, `studioBg_${bg}` và `studioThink_${lvl}` tại `StudioInspector.tsx`), `18` khóa chỉ có trong test (`requiredKeys.test.ts`, v.v. — giữ nguyên), và đúng `318` khóa có `0` tham chiếu toàn repo.
9. **Đã định vị triệt để `A7-02` bằng cả live Chromium probe và TypeScript AST scan toàn `src/**/\*.tsx`** `[CMD]`+`[SRC]`:
   - Chạy trực tiếp `npx playwright test tests/e2e/a11y.spec.ts --reporter=list` (`15/15` PASS, `0` cảnh báo `[a11y:info]`) và probe Chromium độc lập chạy `window.axe.run(document, { resultTypes: ["violations"] })` trên cả 7 routes × Desktop (`1440×900`) & Mobile (`375×812`) + `mobile options sheet` xác nhận `/?id=conv-e2e-123` hiện có **`0` violations (`aria-prohibited-attr = 0`)**.
   - Đối chiếu `git diff HEAD -- src/` xác nhận cảnh báo lịch sử `[a11y:info] aria-prohibited-attr ×1` xuất phát từ `<EditorContent editor={api.editor} aria-label={ariaLabel} />` trong `src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx` (render `<div aria-label>` không có role, đã chuyển lên `editor.view.dom` có `role="textbox"` tại `src/app/features/novelcrafter/utils/tiptapEditorHelpers.ts:311` và `src/app/features/novelcrafter/hooks/useTiptapEditorSync.ts:128` trong Wave 1A); do `playwright.config.ts:8` chạy `fullyParallel: true` và `tests/e2e/a11y.spec.ts:88` không gắn tên route vào log, cảnh báo này hiển thị xen kẽ cạnh `/?id=conv-e2e-123`.
   - Quét TypeScript Compiler API AST trên toàn bộ file `.tsx` sản phẩm trong `src/` xác nhận `0` phần tử vi phạm trong `src/app/features/chat/**`, `src/app/features/sidebar/**`, `src/components/**`, và đúng **3 vi phạm tĩnh còn sót lại toàn repo** nằm ở Novelcrafter Prompt Studio: `src/app/features/novelcrafter/components/prompt-studio/PromptStudioActionList.tsx:140,186` (`<span aria-label>` không có role) và `src/app/features/novelcrafter/components/prompt-studio/PromptStudioContextToggles.tsx:116` (`<Lock aria-label>` là `<svg>` không có `role="img"`). Nâng `"aria-prohibited-attr"` vào `NAME_RULES` của `tests/e2e/a11y.spec.ts:32-43` và gắn route/viewport vào log cảnh báo để chặn hồi quy vĩnh viễn.
10. **Ngân sách dòng `TC-13` rất sát ở 4 file, cần kiểm tra lại sau Prettier** `[CMD]` Đo số dòng thực tế hiện tại: `src/app/features/chat/components/hooks/useChatMessageActions.ts` (`346L / 350L` — đổi `handleContinue` chỉ sửa trong 1 dòng hiện có → `+0L`, giữ nguyên `346L`), `src/app/features/chat/components/hooks/useChatStreamExecution.ts` (`330L / 350L` — gộp reset typewriter & `streamingAutoRouteRef` vào `clearStreamBuffers` để gọn `cancelStream(false)` và `rollbackPreStream`, giữ dự kiến `~343–346L <= 350L`), `src/app/features/chat/components/hooks/useChatStreamController.ts` (`336L / 350L` → `337L`), `src/app/features/chat/components/InputForm.tsx` (`483L / 500L` → `483L`), `src/app/features/image-gen/components/ImageLightbox.tsx` (`466L / 500L` → `~472L`), `src/app/features/chat/components/ChatApp.tsx` (`420L / 500L`), `src/app/features/chat/components/ChatControls.tsx` (`243L / 500L` → `~256L`).

#### 3.2 Cross-Task Dependencies

- `A6-04` (`confirm-dialog.tsx` chuyển sang `AlertDialog` với `z-(--z-popover)` = `75`) phối hợp trực tiếp với `A3-15` (`useGalleryController.ts` bỏ qua `Escape`/`Arrow*` khi `useConfirmStore.getState().open === true`), giúp modal xác nhận xóa luôn nổi trên `GalleryDetailDialog` (`z-(--z-modal)` = `70`) và phím `Escape` chỉ đóng hộp thoại xác nhận.
- `A6-08` (`GemEditor.tsx` & `PersonaEditor.tsx` gắn `htmlFor` cho label chọn Icon) phụ thuộc vào việc bổ sung prop tùy chọn `id?: string` trên `IconPicker.tsx` (`A6-09`).
- `A6-03` (`GemManager.tsx` & `PersonaManager.tsx` hiển thị tên Gem/Persona đang dùng) phụ thuộc vào việc thêm `contextGemName`/`contextPersonaName` tùy chọn trong `useGemStore.ts`/`usePersonaStore.ts` và truyền từ `GemQuickSwitch.tsx`/`PersonaQuickSwitch.tsx`.
- `A6-13` (dọn 318 khóa chết + thêm 12 khóa mới) phải chạy sau khi xác nhận các khóa có sẵn được tái sử dụng (`noDescription`, `tone*`, `personaUseHeadersLists`, `gemLoadFailed`, `failedDeleteGem`, `failedSaveGem`, `personaLoadFailed`, `failedDeletePersona`, `failedSavePersona`) KHÔNG nằm trong danh sách xóa.
- `A6-14` (xóa `tokens.css` & `shimmer.css`) phụ thuộc cập nhật **Loại C** cho `TC-11` trong `src/lib/config/theme-config.test.ts`.

---

### 4. Bảng Verified Versions

| Package / Công nghệ                 | Phiên bản dự án (`package.json`) | Nguồn xác minh 2026                                                      | Ghi chú áp dụng trong Wave 3                                                                                                                                                                                  |
| :---------------------------------- | :------------------------------- | :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `next`                              | `^16.5.1`                        | `[SRC]` `package.json:68`                                                | App Router; SSR hydration guard bắt buộc tránh đọc `localStorage` trong `useState` (`A6-06`).                                                                                                                 |
| `react` / `react-dom`               | `^19.2.3`                        | `[SRC]` `package.json:73-74`                                             | `useId()` ổn định cho 15 nhãn `htmlFor`/`id` (`A6-08`); không dựa vào updater `setMessages(prev => ...)` chạy đồng bộ trước `await` (`A1-10`, `A1-13`).                                                       |
| `tailwindcss`                       | `^4.1.18`                        | `[SRC]` `package.json:54,113`, `[URL]` Tailwind v4 CSS utilities         | Tailwind v4 dùng thuộc tính CSS độc lập `translate` cho `md:translate-y-0` nên KHÔNG ghi đè Framer Motion inline `transform` (`A6-12`); `@utility` trong `animations.css` phải khai báo tường minh (`A6-07`). |
| `framer-motion`                     | `^12.23.26`                      | `[SRC]` `package.json:64`, `[URL]` Motion transform docs                 | `animate={{ scale: 1 }}` ghi đè `style.transform` trên cùng `<motion.div>` → phải tách lớp `<div>` con cho zoom/pan (`A3-12`).                                                                                |
| `@radix-ui/react-alert-dialog`      | `^1.1.15`                        | `[SRC]` `package.json:44`, `[URL]` Radix UI AlertDialog WAI-ARIA pattern | Tự cung cấp `role="alertdialog"`, focus trap, ESC và focus an toàn vào nút Cancel khi destructive (`A6-04`).                                                                                                  |
| `@radix-ui/react-tooltip`           | `^1.2.8`                         | `[SRC]` `package.json:52`                                                | Tự quản lý `delayDuration={150}` & `skipDelayDuration={300}` qua `pointerMove`/`focus` khi bỏ handler `onMouseEnter`/`onFocus` thủ công (`A2-11`).                                                            |
| `axe-core` / `@playwright/test`     | `4.11.1` / `^1.62.1`             | `[SRC]` `package.json:89,100`                                            | Luật `aria-prohibited-attr` (`actIds: ["5c01ea"]`) cấm `aria-label`/`aria-labelledby` trên phần tử không có role (`span`, `div`, `svg`) hoặc role cấm naming (`A7-02`).                                       |
| `vitest` / `@testing-library/react` | `^4.1.12` / `^16.3.1`            | `[SRC]` `package.json:91,116`                                            | Co-located unit tests cho toàn bộ 25 mục Wave 3.                                                                                                                                                              |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

> **Ràng buộc CỨNG**: Tuyệt đối KHÔNG tạo file sản phẩm mới hay tách file sản phẩm hiện có. Chỉ `[MODIFY]` file hiện hữu, `[DELETE]` 2 file CSS chết (`tokens.css`, `shimmer.css`), và `[NEW]` co-located unit test cho các file chưa có test.

#### 5.1 Mã nguồn sản phẩm (`[MODIFY]`: `51` files, `[DELETE]`: `2` files)

- [MODIFY] `src/app/features/gallery/components/GalleryView.tsx` — (`A3-08`) Giữ thanh filter khi `showFavoritesOnly` rỗng; hiển thị `EmptyState` dành riêng cho Favorites kèm nút tắt lọc.
- [MODIFY] `src/app/features/image-gen/components/StudioStage.tsx` — (`A3-11`) Đổi `compareMode` sang state `compareOverride` gắn theo `activeImage?.id` để ảnh `perception` bật mặc định và tắt/bật được tự do.
- [MODIFY] `src/app/features/image-gen/components/ImageLightbox.tsx` — (`A3-12`) Tách `<motion.div>` entry/exit animation ra khỏi `<div>` sở hữu `style.transform` zoom/pan.
- [MODIFY] `src/app/features/gallery/components/hooks/useGalleryController.ts` — (`A3-15`) Guard listener `keydown` khi `useConfirmStore.getState().open`, `e.defaultPrevented`, hoặc focus nằm trong `[role="slider"]`/input.
- [MODIFY] `src/app/features/image-gen/components/SplitCompareSlider.tsx` — (`A3-15`) Gọi `e.stopPropagation()` trên `ArrowLeft`/`ArrowRight` (và bổ sung `Home`/`End`).
- [MODIFY] `src/lib/features/chat/streamProtocolTypes.ts` — (`A1-10`) Thêm `skipRestoreInput?: boolean` vào `CoreSendOptions` (`+1L`, `140L <= 400L`).
- [MODIFY] `src/app/features/chat/components/hooks/chatStreamHookTypes.ts` — (`A1-10`) Bổ sung `messagesRef` vào `UseChatStreamExecutionParams`.
- [MODIFY] `src/app/features/chat/components/hooks/useChatStreamController.ts` — (`A1-10`) Truyền `messagesRef` vào `useChatStreamExecution`.
- [MODIFY] `src/app/features/chat/components/hooks/useChatStreamExecution.ts` — (`A1-10`) Gộp `stopTypewriter(false)` + `resetTypewriterBuffer()` + `streamingAutoRouteRef.current = null` vào `clearStreamBuffers(..., stopWriter)`; rollback `messages` về `preSendMessages` và khôi phục `input` (trừ `regenerate`/`skipUserAppend`/`skipRestoreInput`) khi thất bại trước stream (`~343–346L <= 350L`).
- [MODIFY] `src/app/features/chat/components/hooks/useChatMessageActions.ts` — (`A1-10`) Trong `handleContinue` (`:332`), truyền `skipRestoreInput: true` để lỗi trước stream không đổ `continuePrompt` vào ô nhập (`+0L`, giữ `346L <= 350L`).
- [MODIFY] `src/app/features/chat/components/hooks/useChatModals.ts` — (`A1-13`) Nhận `messages: FrontendMessage[]` từ `ChatApp.tsx`, giữ `messagesRef` & `selectedConversationIdRef` đồng bộ, đọc snapshot `(removedMsg, removedIdx, targetConvId)` đồng bộ từ `messagesRef.current` **trước** `setMessages(...)`/`await fetch(...)`, và chỉ rollback đúng vị trí khi `selectedConversationIdRef.current === targetConvId` và chưa trùng `id`.
- [MODIFY] `src/app/features/chat/components/hooks/useModelSelection.ts` — (`A1-13`) Nhận `currentConversationModel`, dùng `modelChangeSeqRef` chống race giữa 2 lần đổi model liên tiếp và chỉ rollback `patchConversationModel(targetConvId, prevModel)` khi `seq === modelChangeSeqRef.current`.
- [MODIFY] `src/app/features/chat/components/hooks/useChatScroll.ts` — (`A1-15`) Thêm `handleWheel`, hạ `scrollUpThreshold` (`24px` desktop / `48px` touch) và đồng bộ `lastScrollTopRef` sau mỗi programmatic scroll.
- [MODIFY] `src/app/features/chat/components/ChatApp.tsx` — (`A1-13`, `A1-15`) Truyền `messages: chat.messages` vào `useChatModals`, `currentConversationModel: currentModel` vào `useModelSelection`, bỏ `scroll-smooth` và gắn `onWheel={scroll.handleWheel}` trên `#main-content`.
- [MODIFY] `src/app/features/chat/components/ChatControls.tsx` — (`A6-12`) Tái sử dụng `useIsDesktop()` (`src/app/features/layout/hooks/useIsDesktop.ts:8-21`) giữ `animate={{ y: isDesktop || showMobileControls ? 0 : "100%" }}` trên Desktop và gỡ `md:translate-y-0` vô tác dụng (`~245L <= 500L`).
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterActionTooltip.tsx` — (`A2-11`) Bỏ `onMouseEnter`/`onMouseLeave`/`onFocus`/`onBlur` thủ công trên trigger; kiểm tra `disabled` trên con trực tiếp và con lồng 1 cấp `asChild` (`src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:194-214`) để đóng tooltip ngay.
- [MODIFY] `src/app/features/novelcrafter/components/PromptSourceTooltip.tsx` — (`A2-11`) Bỏ `onMouseEnter`/`onMouseLeave`/`onFocus`/`onBlur` thủ công trên trigger; kiểm tra `disabled` (kể cả lồng 1 cấp `asChild`) và đổi điều kiện render tại `:96` sang `!effectiveDisabled && effectiveOpen`.
- [MODIFY] `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts` — (`A2-14`) Reset kết quả & abort khi đổi `selectedConversationId` hoặc `activeChapter.id`, miễn reset cho chuyển đổi `null -> createdConvId` của chính lượt `runQuickCheck()`.
- [MODIFY] `src/app/features/novelcrafter/hooks/useCodexAutoExtract.ts` — (`A2-15`) Bảo vệ mọi state update và `finally { setIsScanning(false) }` bằng `abortRef.current === ac`, dọn `abortRef.current = null` khi unmount/đóng modal.
- [MODIFY] `src/app/features/gems/components/GemEditor.tsx` — (`A6-02`, `A6-05`, `A6-08`) Reset `setHasDirtyEditor(false)` khi unmount; dùng `t("readOnly")`; thêm `useId()` + `htmlFor`/`id` cho 4 nhãn; thêm `type="button"` và `focus-visible:ring-2` cho nút Save.
- [MODIFY] `src/app/features/personas/components/PersonaEditor.tsx` — (`A6-02`, `A6-08`) Reset `setHasDirtyEditor(false)` khi unmount; thêm `useId()` + `htmlFor`/`id` & `role="group" aria-labelledby` cho 7 nhãn; thêm `aria-pressed` cho 8 nút Tone.
- [MODIFY] `src/app/features/gems/stores/useGemStore.ts` — (`A6-03`) Thêm `contextGemName: string | null` vào state, `openGemModal(conversationId, gemName)`, `closeGemModal`, `triggerGemApplied`.
- [MODIFY] `src/app/features/personas/stores/usePersonaStore.ts` — (`A6-03`) Thêm `contextPersonaName: string | null` vào state, `openPersonaModal(conversationId, personaName)`, `closePersonaModal`, `triggerPersonaApplied`.
- [MODIFY] `src/app/features/gems/components/GemManager.tsx` — (`A6-03`, `A6-07`, `A6-11`, `A6-14`, `A6-15`) Hiển thị tên Gem đang áp dụng thay vì `conversationId.slice(0, 8)`; thêm `role="status" aria-live="polite"`; thay `scrollbar-thin` + inline `style={{}}` bằng `touch-pan-y overscroll-contain custom-scrollbar`; dùng `t("gemLoadFailed")`/`t("failedDeleteGem")`/`t("failedSaveGem")`.
- [MODIFY] `src/app/features/personas/components/PersonaManager.tsx` — (`A6-03`, `A6-07`, `A6-11`, `A6-14`, `A6-15`) Hiển thị tên Persona đang áp dụng thay vì `conversationId.slice(0, 8)`; thêm `role="status" aria-live="polite"`; thay `scrollbar-thin` + inline `style={{}}` bằng `touch-pan-y overscroll-contain custom-scrollbar`; dùng `t("personaLoadFailed")`/`t("failedDeletePersona")`/`t("failedSavePersona")`.
- [MODIFY] `src/app/features/gems/components/GemQuickSwitch.tsx` — (`A6-03`, `A6-11`, `A6-14`) Truyền `currentGem?.name ?? null` khi gọi `openGemModal`; thêm icon `<X aria-hidden="true" />` vào nút `"Gỡ Gem"`; đổi `scrollbar-thin` sang `custom-scrollbar`.
- [MODIFY] `src/app/features/personas/components/PersonaQuickSwitch.tsx` — (`A6-03`, `A6-14`) Truyền `currentPersona?.name ?? null` khi gọi `openPersonaModal`; đổi `scrollbar-thin` sang `custom-scrollbar`.
- [MODIFY] `src/components/ui/confirm-dialog.tsx` — (`A6-04`) Chuyển từ `Dialog` (`z=70`) sang `AlertDialog` (`@/components/ui/alert-dialog`, `role="alertdialog"`, `z=75`), bỏ prop `onInteractOutside` (không có trên `AlertDialogContentProps`), giữ `<Button>` + `cancelBtnRef`/`confirmBtnRef` + `onOpenAutoFocus` (focus Cancel khi `variant === "danger"`, bỏ `autoFocus` khỏi nút), và luôn render `<AlertDialogDescription>` (dùng `sr-only` khi trống).
- [MODIFY] `src/app/features/gems/components/GemPreview.tsx` — (`A6-05`, `A6-07`, `A6-14`) Thay `"No description"` → `t("noDescription")`, `"No instructions"` → `t("noInstructions")`, đổi `scrollbar-thin` sang `custom-scrollbar`.
- [MODIFY] `src/app/features/personas/components/PersonaPreview.tsx` — (`A6-05`, `A6-07`, `A6-14`) Thay `TONE_LABELS` hardcode bằng map `TranslationKey` (`tone*`); thay `"No description"`, `"Emojis"`/`"No Emojis"`, `"Headers & Lists"`/`"No Headers"`, `"No custom instructions"` bằng `t(...)`; đổi `scrollbar-thin` sang `custom-scrollbar`.
- [MODIFY] `src/components/ui/IconPicker.tsx` — (`A6-05`, `A6-08`, `A6-09`) Giữ `@/lib/store/languageStore`; thay `"Emojis"` → `t("iconPickerEmojis")`; hỗ trợ prop `id?: string` trên trigger; thêm `aria-label` + `aria-pressed` cho 30 nút Lucide icon và 24 nút emoji.
- [MODIFY] `src/app/features/sidebar/components/SidebarSection.tsx` — (`A6-06`) Khởi tạo `useState(defaultExpanded)`, hydrate `localStorage` trong `useEffect` kèm `try/catch` (cả read và write).
- [MODIFY] `src/app/features/sidebar/components/ProjectNode.tsx` — (`A6-06`) Khởi tạo `useState(false)`, hydrate `localStorage` trong `useEffect` kèm `try/catch` (cả read và write).
- [MODIFY] `src/app/features/gems/components/GemModal.tsx` — (`A6-07`) Thay `data-[state=open]:!slide-in-from-bottom sm:data-[state=open]:!slide-in-from-left-1/2` bằng `max-sm:data-[state=open]:slide-in-from-bottom sm:data-[state=open]:zoom-in-95`.
- [MODIFY] `src/app/features/personas/components/PersonaModal.tsx` — (`A6-07`) Thay `data-[state=open]:!slide-in-from-bottom sm:data-[state=open]:!slide-in-from-left-1/2` bằng `max-sm:data-[state=open]:slide-in-from-bottom sm:data-[state=open]:zoom-in-95`.
- [MODIFY] `src/app/styles/themes/_shared/animations.css` — (`A6-07`) Thêm `@utility slide-in-from-right-4` và `@utility slide-in-from-bottom-4`.
- [MODIFY] `src/components/features/projects/CreateProjectModal.tsx` — (`A6-08`) Dùng `useId()` gắn `htmlFor`/`id` cho Name/Description và `span` + `role="group" aria-labelledby` cho Icon/Color.
- [MODIFY] `src/app/features/gallery/components/ImageCompareModal.tsx` — (`A6-10`) Nâng cấp thanh Overlay thành `role="slider"` + `tabIndex={0}` + `onKeyDown` (`ArrowLeft`/`ArrowRight`/`Home`/`End`) + `aria-label={t("compareSliderLabel")}`; đổi `"VS"` → `t("compareVs")`.
- [MODIFY] `src/app/features/layout/components/HeaderBar.tsx` — (`A6-12`) Tái sử dụng `useIsDesktop()` (`src/app/features/layout/hooks/useIsDesktop.ts:8-21`) để desktop luôn giữ `y: 0` (gỡ `md:translate-y-0` vô tác dụng); thêm `type="button"` cho 2 nút Theme desktop.
- [MODIFY] `src/lib/utils/translations/vi.ts` — (`A3-08`, `A6-05`, `A6-10`, `A6-13`, `A6-15`) Thêm 12 khóa song ngữ mới và xóa 318 khóa chết đã xác minh.
- [MODIFY] `src/lib/utils/translations/en.ts` — (`A3-08`, `A6-05`, `A6-10`, `A6-13`, `A6-15`) Thêm 12 khóa song ngữ mới và xóa 318 khóa chết đã xác minh (đối xứng 1:1 với `vi.ts`).
- [MODIFY] `src/app/globals.css` — (`A6-14`) Gỡ `@import "./styles/themes/_shared/tokens.css";`.
- [MODIFY] `src/app/layout.tsx` — (`A6-14`) Gỡ `import "@/app/features/styles/shimmer.css";`.
- [MODIFY] `src/app/styles/themes/_shared/utilities.css` — (`A6-14`) Bổ sung `height: 5px;` vào `.custom-scrollbar::-webkit-scrollbar` hỗ trợ scroll ngang.
- [MODIFY] `src/app/features/chat/components/FileManagerPanel.tsx` — (`A6-14`) Đổi `scrollbar-thin scrollbar-thumb-(--line)` sang `custom-scrollbar`.
- [MODIFY] `src/app/features/chat/components/FilePreviewArea.tsx` — (`A6-14`) Đổi `scrollbar-thin scrollbar-thumb-(--line)` sang `custom-scrollbar`.
- [MODIFY] `src/app/features/chat/components/InputForm.tsx` — (`A6-14`) Đổi `scrollbar-thin scrollbar-thumb-(--line)` sang `custom-scrollbar`.
- [MODIFY] `src/app/features/chat/components/SmartCode.tsx` — (`A6-14`) Đổi `scrollbar-thin scrollbar-thumb-(--line)` sang `custom-scrollbar`.
- [MODIFY] `src/app/projects/[id]/page.tsx` — (`A6-15`) Đổi `aria-label="Breadcrumb"` sang `aria-label={t("breadcrumbAria")}`.
- [MODIFY] `src/app/features/novelcrafter/components/prompt-studio/PromptStudioActionList.tsx` — (`A7-02`) Sửa 2 thẻ `<span aria-label>` không có role (dùng `<span className="sr-only">` đặt bên trong `<button>`).
- [MODIFY] `src/app/features/novelcrafter/components/prompt-studio/PromptStudioContextToggles.tsx` — (`A7-02`) Sửa `<Lock aria-label>` (`<svg>` không có `role="img"`) thành `<Lock aria-hidden="true" />` + `<span className="sr-only">`.
- [DELETE] `src/app/styles/themes/_shared/tokens.css` — (`A6-14`) File CSS dead legacy (0 callers).
- [DELETE] `src/app/features/styles/shimmer.css` — (`A6-14`) File CSS dead legacy (0 callers).

#### 5.2 Co-Located Unit Tests, E2E A11y & Living Docs (`[NEW]`: `7` files, `[MODIFY]`: `25` files)

- [MODIFY] `src/app/features/gallery/components/GalleryView.test.tsx` — (`A3-08`) Test lọc Favorites rỗng giữ thanh filter và nút tắt lọc.
- [MODIFY] `src/app/features/image-gen/components/StudioStage.test.tsx` — (`A3-11`) Test bật mặc định và tắt/bật lại Split Compare trên `perception`, reset khi đổi ảnh.
- [MODIFY] `src/app/features/image-gen/components/ImageLightbox.test.tsx` — (`A3-12`) Test lớp zoom/pan tách riêng khỏi `<motion.div>` và giữ `scale(1.25)` khi zoom.
- [MODIFY] `src/app/features/gallery/components/hooks/useGalleryController.test.ts` — (`A3-15`) Test `ArrowLeft`/`ArrowRight` bị chặn khi target thuộc `[role="slider"]` và `Escape` không đóng `selectedImage` khi `confirmStore.open === true`.
- [NEW] `src/app/features/image-gen/components/SplitCompareSlider.test.tsx` — (`A3-15`) Test `ArrowLeft`/`ArrowRight`/`Home`/`End` cập nhật `aria-valuenow` và gọi `stopPropagation()`.
- [MODIFY] `src/app/features/chat/components/hooks/useChatStreamController.test.ts` — (`A1-10`) Test lỗi trước stream (429/503/network) rollback user message lạc quan, dọn `streamingAutoRouteRef`/typewriter và khôi phục `input` (kể cả không ghi đè nếu user đã gõ tiếp và không khôi phục khi `skipRestoreInput: true`).
- [NEW] `src/app/features/chat/components/hooks/useChatMessageActions.test.ts` — (`A1-10`) Test `handleContinue` truyền `skipRestoreInput: true` vào `coreSend`.
- [NEW] `src/app/features/chat/components/hooks/useChatModals.test.ts` — (`A1-13`) Test `confirmDeleteMessage` rollback tin nhắn đúng vị trí khi HTTP 500/network fail (kể cả reject đồng bộ trong cùng microtask dưới React 19), KHÔNG chèn tin nhắn hội thoại A vào hội thoại B sau khi đổi hội thoại, và không nhân bản id.
- [MODIFY] `src/app/features/chat/components/hooks/useModelSelection.test.ts` — (`A1-13`) Test `handleModelChange` rollback về `currentConversationModel` khi `setConversationModel` reject và KHÔNG ghi đè model mới nếu request cũ hơn reject muộn (`modelChangeSeqRef`).
- [MODIFY] `src/app/features/chat/components/hooks/useChatScroll.test.ts` — (`A1-15`) Test `handleWheel` đi lên (`deltaY < 0`) và ngưỡng kéo lên `24px` hủy auto-scroll trong khi đang stream.
- [MODIFY] `src/app/features/chat/components/ChatControls.test.tsx` — (`A6-12`) Test Desktop (`matchMedia("(min-width: 768px)")`) giữ `y: 0` khi `showMobileControls={false}` và không còn `md:translate-y-0`.
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterActionTooltip.test.tsx` — (`A2-11`, Loại C) Test hover tôn trọng `delayDuration={150}` (0ms chưa mở, 150ms mở), focus mở ngay, và chuyển nút con sang `disabled` đóng tooltip ngay lập tức.
- [MODIFY] `src/app/features/novelcrafter/components/PromptSourceTooltip.test.tsx` — (`A2-11`, Loại C) Test hover tôn trọng `delayDuration={150}` và nút con `disabled` đóng tooltip ngay lập tức.
- [MODIFY] `src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts` — (`A2-14`) Test chuyển Truyện A (`ch-1`) → Truyện B (`ch-1`) xóa sạch kết quả cũ; giữ nguyên request đang chạy khi truyện nháp (`null`) lưu lần đầu thành `createdConvId`.
- [NEW] `src/app/features/novelcrafter/hooks/useCodexAutoExtract.test.ts` — (`A2-15`) Test scan #2 abort scan #1 vẫn giữ `isScanning === true` cho đến khi scan #2 hoàn tất.
- [NEW] `src/app/features/gems/components/GemEditor.test.tsx` — (`A6-02`, `A6-05`, `A6-08`) Test unmount reset `hasDirtyEditor = false`, label `htmlFor`, nút Save `type="button"`, nhãn `readOnly` song ngữ.
- [MODIFY] `src/app/features/personas/components/PersonaEditor.test.tsx` — (`A6-02`, `A6-08`) Test unmount reset `hasDirtyEditor = false`, `htmlFor`/`id`, Tone `aria-pressed`.
- [MODIFY] `src/app/features/gems/components/GemManager.test.tsx` — (`A6-03`, `A6-11`, `A6-15`) Test tiêu đề phụ không lộ UUID `slice(0,8)`, banner có `role="status"`, fallback lỗi song ngữ.
- [MODIFY] `src/app/features/personas/components/PersonaManager.test.tsx` — (`A6-03`, `A6-11`, `A6-15`) Test tiêu đề phụ không lộ UUID `slice(0,8)`, banner có `role="status"`, fallback lỗi song ngữ.
- [NEW] `src/components/ui/confirm-dialog.test.tsx` — (`A6-04`) Test `role="alertdialog"`, `z-(--z-popover)`, nút Cancel nhận focus mặc định khi `variant="danger"`, ESC không đóng khi `loading`.
- [MODIFY] `src/components/ui/IconPicker.test.tsx` — (`A6-05`, `A6-09`) Test tiêu đề emoji song ngữ, `aria-label` + `aria-pressed` cho Lucide & Emoji buttons, prop `id`.
- [NEW] `src/app/features/sidebar/components/SidebarSection.test.tsx` — (`A6-06`) Test khởi tạo SSR-safe không đọc `localStorage` trước mount, hydrate trong `useEffect`, chịu lỗi `SecurityError` từ `localStorage`.
- [MODIFY] `src/app/features/sidebar/components/ProjectNode.test.tsx` — (`A6-06`) Test hydrate `localStorage` trong `useEffect` và chịu lỗi `SecurityError`.
- [MODIFY] `src/app/features/gallery/components/ImageCompareModal.test.tsx` — (`A6-10`) Test Overlay `role="slider"` nhận `ArrowLeft`/`ArrowRight`/`Home`/`End`, nhãn `compareVs` song ngữ.
- [MODIFY] `src/app/features/gems/components/GemQuickSwitch.test.tsx` — (`A6-03`, `A6-11`) Test nút `"Gỡ Gem"` có icon SVG và `openGemModal` nhận tên Gem.
- [MODIFY] `src/app/features/personas/components/PersonaQuickSwitch.test.tsx` — (`A6-03`) Test `openPersonaModal` nhận `(conversationId, currentPersona?.name ?? null)`.
- [MODIFY] `src/app/features/layout/HeaderBar.test.tsx` — (`A6-12`) Test 2 nút Theme có `type="button"` và Desktop giữ `y: 0` ngay cả khi `showMobileControls={false}`.
- [MODIFY] `src/lib/config/theme-config.test.ts` — (`A6-14`, Loại C) Cập nhật `TC-11` xác nhận `tokens.css` & `shimmer.css` đã xóa, không còn import ở `globals.css`/`layout.tsx`, 0 legacy callers và 0 `scrollbar-thin`.
- [MODIFY] `src/lib/utils/translations/index.test.ts` — (`A6-05`, `A6-13`) Kiểm tra 12 khóa mới tồn tại cả VI/EN và đối xứng 100% sau khi xóa 318 khóa chết.
- [MODIFY] `tests/e2e/a11y.spec.ts` — (`A7-02`) Đưa `"aria-prohibited-attr"` vào danh sách luật fail bắt buộc và log selector + HTML trích đoạn cho mọi vi phạm axe.
- [MODIFY] `docs/CHANGELOG.md` — Ghi nhận hoàn tất App Audit Wave 3.
- [MODIFY] `docs/lessons-learned.md` — Ghi bài học về Framer Motion/Tailwind v4 transform conflict, Radix `AlertDialog` focus safety, và optimistic rollback.

---

### 6. Caller-First Design Sketch

#### 6.1 Nhóm 1 (`A3-08`, `A3-11`, `A3-12`, `A3-15`)

```ts
// GalleryView.tsx (A3-08)
const isEmptyLibrary = !g.loading && !g.error && g.images.length === 0 && !g.showFavoritesOnly;
// EmptyState:
const emptyTitle =
  g.showFavoritesOnly && g.images.length === 0 ? g.t("galleryNoFavorites") : g.t("galleryNoImages");
const emptyAction =
  g.showFavoritesOnly && g.images.length === 0
    ? { label: g.t("galleryShowAllImages"), onClick: () => g.setShowFavoritesOnly(false) }
    : g.images.length === 0
      ? { label: g.t("galleryEmptyAction"), href: "/images" }
      : undefined;
```

```ts
// StudioStage.tsx (A3-11) — pure image-scoped override, zero useEffect
const [compareOverride, setCompareOverride] = useState<{
  imageId: string | undefined;
  enabled: boolean;
} | null>(null);
const defaultCompare = activeImage?.studioMode === "perception";
const compareEnabled =
  compareOverride && compareOverride.imageId === activeImage?.id
    ? compareOverride.enabled
    : defaultCompare;
const showSplitCompare = hasSourceCompare && compareEnabled;
// Toolbar prop:
onToggleSplitCompare={() =>
  setCompareOverride({ imageId: activeImage?.id, enabled: !compareEnabled })
}
```

```tsx
// ImageLightbox.tsx (A3-12) — decouple entry/exit animation from zoom/pan transform
<motion.div
  key={currentIndex}
  initial={{ opacity: 0, scale: 0.95 }}
  animate={{ opacity: 1, scale: 1 }}
  exit={{ opacity: 0, scale: 0.95 }}
  transition={TRANSITION.EXIT_FAST}
  className="relative"
>
  <div
    data-testid="lightbox-zoom-layer"
    style={{
      transform: `scale(${scale}) translate(${position.x / scale}px, ${position.y / scale}px)`,
      cursor: scale > 1 ? (isDragging ? "grabbing" : "grab") : "default",
    }}
    onMouseDown={handleMouseDown}
    onMouseMove={handleMouseMove}
    onDoubleClick={handleDoubleClick}
  >
    <img ... />
  </div>
</motion.div>
```

```ts
// useGalleryController.ts (A3-15)
const handleKeyDown = (e: KeyboardEvent) => {
  if (e.defaultPrevented || useConfirmStore.getState().open) return;
  const target = e.target as HTMLElement | null;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    if (target?.closest('[role="slider"], input, textarea, select, [contenteditable="true"]')) {
      return;
    }
    e.preventDefault();
    if (e.key === "ArrowLeft") handlePrevImage();
    else handleNextImage();
  } else if (e.key === "Escape") {
    setSelectedImage(null);
  }
};
```

#### 6.2 Nhóm 2 (`A1-10`, `A1-13`, `A1-15`)

```ts
// src/app/features/chat/components/hooks/useChatStreamExecution.ts (A1-10) — giữ <= 350L sau Prettier
// 1) clearStreamBuffers(assistantValue, activityValue = null, stopWriter = false):
//    - Nếu stopWriter === true: gọi stopTypewriter(false); resetTypewriterBuffer();
//    - Đặt if (streamingAutoRouteRef) streamingAutoRouteRef.current = null;
//    - Gọi clearStreamRuntimeState(...) như hiện tại.
//    (Tái dùng luôn trong cancelStream(false) -> gọn -4L trong cancelStream và -2L trong rollbackPreStream)
// 2) Trong coreSend():
const preSendMessages = messagesRef.current;
let didStartStream = false;
const rollbackPreStream = () => {
  if (isUnmountedRef.current) return;
  clearStreamBuffers(null, null, true);
  setMessages(preSendMessages);
  if (!options.regenerate && !options.skipUserAppend && !options.skipRestoreInput) {
    setInput((cur) => (cur ? cur : text));
  }
};
// Khi !streamResult.ok -> reportError(streamResult.error); rollbackPreStream(); return;
// Trước processStreamResponse -> didStartStream = true;
// Trong catch -> if (didPrepareMessages) {
//                  if (didStartStream) void finalizeAssistantMessage("error", activeConvIdRef.current || convId);
//                  else rollbackPreStream();
//                }
// Trong src/app/features/chat/components/hooks/useChatMessageActions.ts:332 (handleContinue):
//   await coreSend(tRef.current("continuePrompt"), { skipSaveUserMessage: false, skipRestoreInput: true });
```

```ts
// src/app/features/chat/components/hooks/useChatModals.ts (A1-13)
// Truyền `messages: chat.messages` từ src/app/features/chat/components/ChatApp.tsx:146-156 vào UseChatModalsOptions.
// Đồng bộ refs trực tiếp (đã kiểm chứng eslint.config.mjs:32-33 chỉ bật rules-of-hooks & exhaustive-deps,
// khớp mẫu src/app/features/chat/components/hooks/useModelSelection.ts:68-71):
const messagesRef = useRef(messages);
const selectedConversationIdRef = useRef(selectedConversationId);
messagesRef.current = messages;
selectedConversationIdRef.current = selectedConversationId;

const confirmDeleteMessage = useCallback(async () => {
  if (!messageToDelete) return;
  const targetId = messageToDelete;
  const targetConvId = selectedConversationIdRef.current;
  // Đọc snapshot ĐỒNG BỘ trước setMessages & await fetch (tránh React 19 deferred updater race):
  const removedIdx = messagesRef.current.findIndex((m) => m.id === targetId);
  const removedMsg = removedIdx >= 0 ? messagesRef.current[removedIdx] : null;
  try {
    setMessages((prev) => prev.filter((m) => m.id !== targetId));
    const res = await fetch(`/api/messages/${targetId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to delete message");
    toast.success(t("success"));
  } catch (e: unknown) {
    if (removedMsg && selectedConversationIdRef.current === targetConvId) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === removedMsg.id)) return prev;
        const next = [...prev];
        next.splice(Math.min(Math.max(removedIdx, 0), next.length), 0, removedMsg);
        return next;
      });
    }
    logger.error("Delete message error:", e);
    toast.error(t("error"));
  } finally {
    setShowDeleteMessageModal(false);
    setMessageToDelete(null);
  }
}, [messageToDelete, t, setMessages]);
```

```ts
// src/app/features/chat/components/hooks/useModelSelection.ts (A1-13) — rollback có modelChangeSeqRef chống race
const modelChangeSeqRef = useRef(0);
// Trong handleModelChange(newModelId):
const targetConvId = selectedConversationId;
const previousModel = currentConversationModel ?? null;
const seq = ++modelChangeSeqRef.current;
try {
  patchConversationModel(targetConvId, newModelId);
  await setConversationModel(targetConvId, newModelId);
} catch (e: unknown) {
  if (seq === modelChangeSeqRef.current && previousModel && previousModel !== newModelId) {
    patchConversationModel(targetConvId, previousModel);
  }
  logger.error("Failed to change model:", e);
  toast.error(t("error"));
}
```

```ts
// src/app/features/chat/components/hooks/useChatScroll.ts (A1-15):
const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
  if (e.deltaY < 0) {
    shouldAutoScrollRef.current = false;
    userScrollTimestampRef.current = Date.now();
  }
}, []);
// scrollUpThreshold: touch 48, desktop 24; bottomThreshold: touch 40, desktop 20.
// Sau mỗi programmatic scrollRef.current.scrollTop = scrollRef.current.scrollHeight:
// cập nhật lastScrollTopRef.current = scrollRef.current.scrollTop.
```

#### 6.3 Nhóm 3 (`A2-11`, `A2-14`, `A2-15`)

```ts
// src/app/features/novelcrafter/components/NovelcrafterActionTooltip.tsx & PromptSourceTooltip.tsx (A2-11)
function isTriggerChildDisabled(node: React.ReactElement): boolean {
  const props = node.props as {
    disabled?: boolean;
    asChild?: boolean;
    children?: React.ReactNode;
  } | null;
  if (props?.disabled) return true;
  if (props?.asChild && React.isValidElement(props.children)) {
    return Boolean((props.children.props as { disabled?: boolean } | null)?.disabled);
  }
  return false;
}
const effectiveDisabled = disabled || isTriggerChildDisabled(children);
// Bỏ onMouseEnter/onMouseLeave/onFocus/onBlur khỏi <TooltipPrimitive.Trigger asChild>.
// Radix tự quản delayDuration={150} & skipDelayDuration={300}; useEffect đóng khi effectiveDisabled=true.
// Riêng src/app/features/novelcrafter/components/PromptSourceTooltip.tsx:96 đổi sang:
//   {!effectiveDisabled && effectiveOpen && (
```

```ts
// useChapterQuickCheck.ts (A2-14)
// Lưu createdConvIdRef khi !selectedConversationId && conversationId trong runQuickCheck()
// Effect phụ thuộc [selectedConversationId, activeChapter.id]:
//   reset khi activeChapter.id đổi HOẶC (selectedConversationId đổi && không phải null -> createdConvIdRef.current)
```

```ts
// useCodexAutoExtract.ts (A2-15)
// Chỉ setProposals/setErrorMessage/toast.error khi abortRef.current === ac && !ac.signal.aborted
// finally: if (abortRef.current === ac) { abortRef.current = null; setIsScanning(false); }
```

#### 6.4 Nhóm 4 (`A6-02`..`A6-15`) & Khóa Song Ngữ Mới

```tsx
// src/components/ui/confirm-dialog.tsx (A6-04) — AlertDialog chuẩn Radix, không dùng onInteractOutside / AlertDialogAction
const cancelBtnRef = useRef<HTMLButtonElement>(null);
const confirmBtnRef = useRef<HTMLButtonElement>(null);
// <AlertDialog open={open} onOpenChange={(next) => !next && !loading && settle(false)}>
//   <AlertDialogContent
//     className={isDanger ? "max-w-md border-(--danger)/30 ..." : "max-w-md"}
//     onEscapeKeyDown={(e) => loading && e.preventDefault()}
//     onOpenAutoFocus={(e) => {
//       e.preventDefault();
//       (isDanger ? cancelBtnRef : confirmBtnRef).current?.focus();
//     }}
//   >
//     <AlertDialogHeader>
//       <div className="flex items-center gap-3">
//         {isDanger && <span ...><AlertTriangle ... /></span>}
//         <AlertDialogTitle>{options?.title}</AlertDialogTitle>
//       </div>
//       <AlertDialogDescription className={options?.description ? "pt-1" : "sr-only"}>
//         {options?.description || options?.title || ""}
//       </AlertDialogDescription>
//     </AlertDialogHeader>
//     <AlertDialogFooter className="mt-2 gap-2">
//       <Button ref={cancelBtnRef} variant="outline" onClick={() => settle(false)} disabled={loading}>{cancelLabel}</Button>
//       <Button ref={confirmBtnRef} variant={isDanger ? "destructive" : "default"} onClick={handleConfirm} disabled={loading}>...</Button>
//     </AlertDialogFooter>
//   </AlertDialogContent>
// </AlertDialog>
// Lý do: AlertDialogContentProps bỏ onInteractOutside (Radix chặn click ngoài mặc định); giữ <Button>
// thay vì <AlertDialogAction> để không tự đóng trước khi async onConfirm hoàn tất; override onOpenAutoFocus
// vì không render <AlertDialogCancel>; luôn render <AlertDialogDescription> để tránh DescriptionWarning.
```

```ts
// src/app/features/layout/components/HeaderBar.tsx & src/app/features/chat/components/ChatControls.tsx (A6-12)
// Tái sử dụng hook có sẵn tại src/app/features/layout/hooks/useIsDesktop.ts:8-21
// (đã có guard typeof window.matchMedia === "function" an toàn cho SSR/jsdom, mặc định true tránh nhấp nháy Desktop):
import { useIsDesktop } from "@/app/features/layout/hooks/useIsDesktop";
const isDesktop = useIsDesktop();
// HeaderBar: animate={{ y: isDesktop || showMobileControls ? 0 : "-100%" }} (gỡ md:translate-y-0)
// ChatControls: animate={{ y: isDesktop || showMobileControls ? 0 : "100%" }} (gỡ md:translate-y-0)
```

| Key (camelCase)            | `vi.ts`                         | `en.ts`                     | Nơi sử dụng                        |
| :------------------------- | :------------------------------ | :-------------------------- | :--------------------------------- |
| `galleryNoFavorites`       | `"Chưa có ảnh yêu thích nào"`   | `"No favorite images yet"`  | `GalleryView.tsx` (`A3-08`)        |
| `galleryShowAllImages`     | `"Xem tất cả ảnh"`              | `"Show all images"`         | `GalleryView.tsx` (`A3-08`)        |
| `readOnly`                 | `"Chỉ đọc"`                     | `"Read Only"`               | `GemEditor.tsx` (`A6-05`)          |
| `noInstructions`           | `"Chưa có hướng dẫn"`           | `"No instructions"`         | `GemPreview.tsx` (`A6-05`)         |
| `noCustomInstructions`     | `"Chưa có hướng dẫn tùy chỉnh"` | `"No custom instructions"`  | `PersonaPreview.tsx` (`A6-05`)     |
| `personaPreviewEmojisOn`   | `"Có Emoji"`                    | `"Emojis"`                  | `PersonaPreview.tsx` (`A6-05`)     |
| `personaPreviewEmojisOff`  | `"Không Emoji"`                 | `"No Emojis"`               | `PersonaPreview.tsx` (`A6-05`)     |
| `personaPreviewHeadersOff` | `"Không tiêu đề & danh sách"`   | `"No Headers & Lists"`      | `PersonaPreview.tsx` (`A6-05`)     |
| `iconPickerEmojis`         | `"Biểu tượng cảm xúc"`          | `"Emojis"`                  | `IconPicker.tsx` (`A6-05`)         |
| `compareSliderLabel`       | `"Thanh so sánh hai ảnh"`       | `"Image comparison slider"` | `ImageCompareModal.tsx` (`A6-10`)  |
| `compareVs`                | `"So với"`                      | `"VS"`                      | `ImageCompareModal.tsx` (`A6-10`)  |
| `breadcrumbAria`           | `"Đường dẫn điều hướng"`        | `"Breadcrumb"`              | `projects/[id]/page.tsx` (`A6-15`) |

> **Khóa sẵn có được tái sử dụng** (KHÔNG xóa trong `A6-13`): `noDescription`, `toneDefault`, `toneProfessional`, `toneFriendly`, `toneCandid`, `toneQuirky`, `toneEfficient`, `toneCynical`, `toneLawyer`, `personaUseHeadersLists`, `gemLoadFailed`, `failedDeleteGem`, `failedSaveGem`, `personaLoadFailed`, `failedDeletePersona`, `failedSavePersona`, cùng 9 khóa động `studioPerception_*`, `studioBg_*`, `studioThink_*` và 18 khóa dùng trong test (`requiredKeys.test.ts`, v.v.).

**Quy trình xóa 318 khóa dịch chết Zero False-Positive (`A6-13`)**:

1. Quét AST `src/lib/utils/translations/vi.ts` lấy toàn bộ `2,445` khóa.
2. Quét toàn bộ mã nguồn ngoài thư mục `translations/` (`src/`, `tests/`, `scripts/`, `requiredKeys.test.ts`, `index.test.ts`) tìm mọi mẫu template động `t(\`...\${...}\`)`→ xác nhận đúng 3 tiền tố:`studioPerception*`, `studioBg*`, `studioThink\_`.
3. Xác định tập khóa có `0` xuất hiện theo ranh giới định danh `(?<![A-Za-z0-9_])<key>(?![A-Za-z0-9_])` và không thuộc 3 tiền tố động → chính xác **318 khóa** (gồm nhóm legacy `studio*` cũ như `studioTitle`, `studioModelFlashDesc`, `studioEditSug*`, `studioTag*`, `studioLoading*`, nhóm `novelcrafter*` cũ đã thay thế ở Phase 3/4/5 như `novelcrafterSubToolbar*`, `novelcrafterAddCharacterCard*`, `novelcrafterCharacterField*`, `ncTipFeedback*`, và các khóa mồ côi như `exploreGems`, `whitelistOnly`, `appliedGemNone`, `descSuggestion*`, `fileLoadingPreview`, `rotateImage`, `tagAddLabel`, v.v.).
4. Xóa đồng thời đúng 318 khóa đó khỏi cả `vi.ts` và `en.ts`, thêm 12 khóa mới ở bảng trên, rồi chạy `npm run type-check` (`_AssertTranslationsParity` + strict `TranslationKey`) và `npx vitest run src/lib/utils/translations/`.

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Nhóm 1 (Image Studio & Gallery UI/UX: `A3-08`, `A3-11`, `A3-12`, `A3-15`)**:
  - Sửa `GalleryView.tsx`, `StudioStage.tsx`, `ImageLightbox.tsx`, `useGalleryController.ts`, `SplitCompareSlider.tsx`.
  - Cập nhật `GalleryView.test.tsx`, `StudioStage.test.tsx`, `ImageLightbox.test.tsx`, `useGalleryController.test.ts` và thêm `SplitCompareSlider.test.tsx`.
  - Chạy `npm run type-check; npx vitest run src/app/features/gallery src/app/features/image-gen`.

- [ ] **Bước 2 — Nhóm 2 (Chat Optimistic Rollback & Scroll: `A1-10`, `A1-13`, `A1-15`)**:
  - Sửa `streamProtocolTypes.ts`, `chatStreamHookTypes.ts`, `useChatStreamController.ts`, `useChatStreamExecution.ts` (giữ `<= 350L` sau Prettier), `useChatMessageActions.ts` (`handleContinue` truyền `skipRestoreInput: true`, giữ `346L <= 350L`), `useChatModals.ts`, `useModelSelection.ts`, `useChatScroll.ts`, `ChatApp.tsx`.
  - Cập nhật `useChatStreamController.test.ts`, `useChatMessageActions.test.ts`, `useChatModals.test.ts`, `useModelSelection.test.ts`, `useChatScroll.test.ts`.
  - Chạy `npm run type-check; npx vitest run src/app/features/chat/components/hooks/useChatStreamController.test.ts src/app/features/chat/components/hooks/useChatMessageActions.test.ts src/app/features/chat/components/hooks/useChatModals.test.ts src/app/features/chat/components/hooks/useModelSelection.test.ts src/app/features/chat/components/hooks/useChatScroll.test.ts`.

- [ ] **Bước 3 — Nhóm 3 (Novelcrafter Tooltips & Hooks: `A2-11`, `A2-14`, `A2-15`)**:
  - Sửa `NovelcrafterActionTooltip.tsx`, `PromptSourceTooltip.tsx`, `useChapterQuickCheck.ts`, `useCodexAutoExtract.ts`.
  - Cập nhật `NovelcrafterActionTooltip.test.tsx`, `PromptSourceTooltip.test.tsx`, `useChapterQuickCheck.test.ts` và thêm `useCodexAutoExtract.test.ts`.
  - Chạy `npm run type-check; npx vitest run src/app/features/novelcrafter/components/NovelcrafterActionTooltip.test.tsx src/app/features/novelcrafter/components/PromptSourceTooltip.test.tsx src/app/features/novelcrafter/hooks/useChapterQuickCheck.test.ts src/app/features/novelcrafter/hooks/useCodexAutoExtract.test.ts`.

- [ ] **Bước 4 — Nhóm 4A (Từ điển VI/EN & Dọn Dead i18n/CSS: `A6-13`, `A6-14`, `A6-07`)**:
  - Thêm 12 khóa mới và xóa 318 khóa chết khỏi `src/lib/utils/translations/vi.ts` và `en.ts`; cập nhật `src/lib/utils/translations/index.test.ts`.
  - Xóa `src/app/styles/themes/_shared/tokens.css` và `src/app/features/styles/shimmer.css`; gỡ import ở `globals.css` & `layout.tsx`; thêm `height: 5px` ở `utilities.css`; thêm `@utility slide-in-from-right-4` & `slide-in-from-bottom-4` ở `animations.css`.
  - Thay `scrollbar-thin` bằng `custom-scrollbar` trên đủ 10 file (`FileManagerPanel.tsx`, `FilePreviewArea.tsx`, `InputForm.tsx`, `SmartCode.tsx`, `GemManager.tsx`, `GemPreview.tsx`, `GemQuickSwitch.tsx`, `PersonaManager.tsx`, `PersonaPreview.tsx`, `PersonaQuickSwitch.tsx`) và gỡ inline scroll `style={{}}` ở `GemManager.tsx` & `PersonaManager.tsx`.
  - Cập nhật `TC-11` trong `src/lib/config/theme-config.test.ts` (Loại C).

- [ ] **Bước 5 — Nhóm 4B (UX, Song ngữ, A11y: `A6-02`..`A6-12`, `A6-15`)**:
  - Sửa `GemEditor.tsx`, `PersonaEditor.tsx`, `useGemStore.ts`, `usePersonaStore.ts`, `GemManager.tsx`, `PersonaManager.tsx`, `GemQuickSwitch.tsx`, `PersonaQuickSwitch.tsx`, `GemModal.tsx`, `PersonaModal.tsx`, `GemPreview.tsx`, `PersonaPreview.tsx`, `confirm-dialog.tsx`, `IconPicker.tsx`, `SidebarSection.tsx`, `ProjectNode.tsx`, `CreateProjectModal.tsx`, `ImageCompareModal.tsx`, `HeaderBar.tsx`, `ChatControls.tsx`, `projects/[id]/page.tsx`.
  - Cập nhật & tạo mới các co-located tests (`GemEditor.test.tsx`, `PersonaEditor.test.tsx`, `GemManager.test.tsx`, `PersonaManager.test.tsx`, `confirm-dialog.test.tsx`, `IconPicker.test.tsx`, `SidebarSection.test.tsx`, `ProjectNode.test.tsx`, `ImageCompareModal.test.tsx`, `GemQuickSwitch.test.tsx`, `PersonaQuickSwitch.test.tsx`, `HeaderBar.test.tsx`, `ChatControls.test.tsx`).

- [ ] **Bước 6 — Nhóm 5 (`A7-02` Live A11y + Mandatory Playwright Visual QA Gate)**:
  - Sửa 3 vi phạm tĩnh `aria-prohibited-attr` còn sót tại `PromptStudioActionList.tsx` & `PromptStudioContextToggles.tsx`; nâng `"aria-prohibited-attr"` thành hard-fail kèm route/viewport trong `tests/e2e/a11y.spec.ts`.
  - Chạy `npx playwright test tests/e2e/a11y.spec.ts` kiểm chứng `/?id=conv-e2e-123` (Desktop & Mobile) cùng tất cả 7 routes + mobile options sheet đạt **0 violations & 0 `aria-prohibited-attr`**.
  - Tạo script Visual QA tạm trong thư mục scratch (`~/.gemini/antigravity/brain/<conv-id>/scratch/wave3-visual-qa.mjs`), chạy `node scripts/visual-qa-runner.mjs --script <path>` chụp `.png` ở Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light cho Chat (`/?id=conv-e2e-123`), Gallery & Compare (`/gallery`), Image Studio (`/images`), Gems/Personas modals (`/gems`), Novelcrafter (`/novelcrafter`), sau đó gọi `read_file` đọc trực tiếp từng ảnh `.png` để nghiệm thu bố cục/chữ/tương phản.

- [ ] **Bước 7 — Verification Gate, Design Lint & Living Docs**:
  - Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/vikini-design-lint.mjs`.
  - Kiểm tra số dòng thực tế sau Prettier của mọi file chạm tới bảo đảm `TC-13` & `TC-14` đạt 100%.
  - Cập nhật `docs/CHANGELOG.md` và `docs/lessons-learned.md`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| Mã TC      | Mục Wave 3                         | Đầu vào / Điều kiện biên                                                                                                                                                                                                                                                                                         | Hành vi đầu ra bắt buộc (Pass Criteria)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Failure Modes & Tiêu chí Fail                                                                                                                           |
| :--------- | :--------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TC-W3-01` | `A3-08`                            | Gallery có ảnh thường nhưng `GET /api/gallery?favorites=true` trả `[]` khi user bật nút Favorites                                                                                                                                                                                                                | Thanh tìm kiếm + nút Favorites vẫn hiển thị (`isEmptyLibrary === false`), `EmptyState` hiện `galleryNoFavorites` + nút `galleryShowAllImages` gọi `setShowFavoritesOnly(false)`.                                                                                                                                                                                                                                                                                                                                                  | Fail nếu thanh bộ lọc bị ẩn hoặc user không thể tắt Favorites mà không reload.                                                                          |
| `TC-W3-02` | `A3-11`                            | `StudioStage` với ảnh `studioMode: "perception"` có `sourceAsset.url` và `url`                                                                                                                                                                                                                                   | Mặc định hiển thị `SplitCompareSlider`; click nút toggle Split Compare lần 1 tắt slider (hiện `<img>` thường), click lần 2 bật lại; đổi sang ảnh `perception` khác tự reset về bật.                                                                                                                                                                                                                                                                                                                                               | Fail nếu slider luôn hiện sau khi bấm tắt hoặc cần `useEffect` gây nhấp nháy 2 frame.                                                                   |
| `TC-W3-03` | `A3-12`                            | `ImageLightbox` phóng to (`scale = 1.25`) và kéo pan (`x = 40, y = -20`)                                                                                                                                                                                                                                         | `<motion.div>` entry/exit không chứa inline `style.transform` zoom/pan; phần tử con `[data-testid="lightbox-zoom-layer"]` giữ đúng `transform: scale(1.25) translate(32px, -16px)`.                                                                                                                                                                                                                                                                                                                                               | Fail nếu `animate={{ scale: 1 }}` và `style.transform` zoom nằm chung 1 node.                                                                           |
| `TC-W3-04` | `A3-15`                            | `GalleryDetailDialog` đang mở; (a) focus nằm trên `SplitCompareSlider` và nhấn `ArrowLeft`/`ArrowRight`; (b) `confirm()` đang mở (`useConfirmStore.getState().open === true`) và nhấn `Escape`                                                                                                                   | (a) Slider đổi `aria-valuenow` ±5, gọi `stopPropagation()`, Gallery KHÔNG chuyển ảnh trước/sau; (b) `selectedImage` KHÔNG bị đặt về `null` khi confirm dialog đang mở.                                                                                                                                                                                                                                                                                                                                                            | Fail nếu nhấn mũi tên làm nhảy ảnh hoặc nhấn `Escape` đóng luôn lightbox phía sau.                                                                      |
| `TC-W3-05` | `A1-10`                            | `coreSend("Prompt dài...")` gặp HTTP `429`/`403`/`503` hoặc network throw trước khi `processStreamResponse` chạy; và `handleContinue()` gọi `coreSend(continuePrompt, { skipRestoreInput: true })` gặp lỗi pre-stream                                                                                            | `messages` rollback về chính xác `preSendMessages` (không còn tin user lạc quan), `stopTypewriter(false)` + `resetTypewriterBuffer()` + `streamingAutoRouteRef.current = null` được gọi, `streamingAssistant` = `null`, `input` khôi phục `"Prompt dài..."` nếu user chưa gõ chữ mới; `regenerate: true` và `skipRestoreInput: true` (`handleContinue`) KHÔNG ghi đè `input`.                                                                                                                                                     | Fail nếu còn sót bubble user thất bại, rò `streamingAutoRouteRef`/typewriter, mất prompt dài, hoặc đổ `continuePrompt` vào ô nhập.                      |
| `TC-W3-06` | `A1-13`                            | (a) `confirmDeleteMessage()` khi `DELETE /api/messages/:id` trả HTTP `500` hoặc reject (cả trường hợp giữ nguyên hội thoại và trường hợp user đổi từ `conv-A` sang `conv-B` trước khi request fail); (b) `handleModelChange` đổi `M1 -> M2` (req #1 chậm rồi reject) rồi đổi ngay `M2 -> M3` (req #2 thành công) | (a) Giữ nguyên `conv-A`: tin nhắn khôi phục đúng vị trí ban đầu (không nhân bản) + `toast.error`; đã đổi sang `conv-B`: KHÔNG chèn tin nhắn `conv-A` vào `conv-B`; (b) Khi chỉ 1 request fail: `patchConversationModel(id, M1)` được gọi + `toast.error`; khi req #1 reject muộn sau req #2 (`seq !== modelChangeSeqRef.current`): KHÔNG rollback ghi đè `M3`.                                                                                                                                                                    | Fail nếu tin nhắn biến mất vĩnh viễn sau 500, rò tin nhắn sang hội thoại khác, hoặc request cũ fail ghi đè model mới.                                   |
| `TC-W3-07` | `A1-15`                            | Đang stream (`isStreaming = true`), container có `scrollHeight = 2000, clientHeight = 600`; (a) user gửi sự kiện `wheel` với `deltaY < 0`; (b) user kéo lên `30px` (`> 24px`)                                                                                                                                    | `shouldAutoScrollRef` lập tức chuyển `false`, token stream tiếp theo KHÔNG giật `scrollTop` xuống cuối; `#main-content` trong `ChatApp.tsx` không có class `scroll-smooth`.                                                                                                                                                                                                                                                                                                                                                       | Fail nếu auto-scroll tiếp tục kéo xuống đáy sau khi user cuộn lên 30px hoặc lăn chuột lên.                                                              |
| `TC-W3-08` | `A2-11` (Loại C)                   | `NovelcrafterActionTooltip` & `PromptSourceTooltip` bọc `<button disabled={isBusy}>` hoặc trigger lồng 1 cấp `<PopoverTrigger asChild><button disabled={isBusy} /></PopoverTrigger>` trong `NovelcrafterTooltipProvider` (`delayDuration={150}`)                                                                 | (a) `pointerMove` lúc `t = 0ms` chưa mở tooltip; sau `150ms` mở tooltip; (b) `focus` mở tooltip ngay; (c) khi nút con (trực tiếp hoặc lồng 1 cấp `asChild`) đổi `disabled: false -> true` mà không bắn `mouseLeave`, tooltip đóng lập tức (kể cả trong `PromptSourceTooltip` qua `!effectiveDisabled && effectiveOpen`).                                                                                                                                                                                                          | Fail nếu tooltip bật ở `0ms` khi hover hoặc kẹt mở sau khi nút con trực tiếp/lồng `asChild` bị disable.                                                 |
| `TC-W3-09` | `A2-14`                            | `useChapterQuickCheck` đã có kết quả ở Truyện A (`conv-A`, `ch-1`) → đổi sang Truyện B (`conv-B`, `ch-1`); trường hợp biên: Truyện nháp (`null`, `ch-1`) chạy Quick Check làm tạo `conv-new`                                                                                                                     | Chuyển `conv-A -> conv-B` (dù cùng `ch-1`) xóa `result = null`, `error = null`, abort request cũ; chuyển `null -> conv-new` từ chính `ensureStoryConversation()` KHÔNG hủy kết quả của chính nó.                                                                                                                                                                                                                                                                                                                                  | Fail nếu kết quả Truyện A rò sang Truyện B hoặc truyện nháp tự abort chính mình.                                                                        |
| `TC-W3-10` | `A2-15`                            | `useCodexAutoExtract`: gọi `runScan("chapter")` (#1 đang pending) rồi gọi tiếp `runScan("story")` (#2); #1 bị abort và kết thúc `finally` trước #2                                                                                                                                                               | `isScanning` vẫn là `true` sau khi #1 bị abort; chỉ chuyển `false` khi #2 settle; dữ liệu muộn của #1 bị bỏ qua hoàn toàn.                                                                                                                                                                                                                                                                                                                                                                                                        | Fail nếu `isScanning` tụt về `false` trong lúc scan #2 đang chạy.                                                                                       |
| `TC-W3-11` | `A6-02`, `A6-03`, `A6-11`, `A6-15` | `GemEditor`/`PersonaEditor` sửa bẩn (`dirty = true`) rồi unmount; `GemManager`/`PersonaManager` mở từ hội thoại có `conversationId = "12345678-abcd-..."`; nút `"Gỡ Gem"` trong `GemQuickSwitch`                                                                                                                 | Unmount editor đặt `hasDirtyEditor = false`; tiêu đề phụ hiển thị tên Gem/Persona đang dùng (hoặc mô tả mặc định), tuyệt đối không chứa `"12345678"`; banner trạng thái có `role="status" aria-live="polite"`; nút `"Gỡ Gem"` chứa icon SVG; mọi fallback lỗi & `Breadcrumb` đều dùng `t(...)`.                                                                                                                                                                                                                                   | Fail nếu đóng modal vẫn báo `"Discard unsaved changes?"` sau Cancel hoặc lộ 8 ký tự UUID.                                                               |
| `TC-W3-12` | `A6-04`                            | Gọi `confirm({ title: "Xóa?", variant: "danger" })` (không truyền `description`) và `confirm({ title: "Xác nhận", variant: "default", onConfirm: asyncFn })`                                                                                                                                                     | Render `role="alertdialog"` với `z-(--z-popover)`, 0 prop `onInteractOutside`, 0 `DescriptionWarning` (luôn render `<AlertDialogDescription>` có `sr-only` khi trống); với `variant="danger"`, `onOpenAutoFocus` đặt `document.activeElement` vào nút Cancel (không gắn `autoFocus` lên nút); khi `onConfirm` đang pending (`loading=true`), dialog giữ mở (vì dùng `<Button>` chứ không dùng `<AlertDialogAction>`) và `Escape` không đóng dialog.                                                                               | Fail nếu lỗi `TS2322` do `onInteractOutside`, phát sinh `DescriptionWarning`, đóng sớm trước async `onConfirm`, hoặc focus mặc định rơi vào nút xóa đỏ. |
| `TC-W3-13` | `A6-05`, `A6-08`, `A6-09`, `A6-10` | Chuyển ngôn ngữ `vi` trên `PersonaPreview`, `GemPreview`, `GemEditor`, `IconPicker`, `ImageCompareModal`, `CreateProjectModal`                                                                                                                                                                                   | 0 chuỗi tiếng Anh hardcode (`"Default"`, `"No description"`, `"No instructions"`, `"Emojis"`, `"(Read Only)"`, `"Headers & Lists"`, `"VS"`); mọi `<label>` đều liên kết `htmlFor`/`id` hoặc dùng `span` + `role="group" aria-labelledby`; nút Tone có `aria-pressed`; nút Save `GemEditor` có `type="button"` + `focus-visible:ring-2`; 30 nút Lucide + 24 nút emoji có `aria-label` + `aria-pressed`; Overlay slider của `ImageCompareModal` có `role="slider"` + `tabIndex={0}` phản hồi `ArrowLeft`/`ArrowRight`/`Home`/`End`. | Fail nếu bất kỳ chuỗi tiếng Anh hardcode nào lọt ra bản `vi` hoặc nút thiếu ARIA.                                                                       |
| `TC-W3-14` | `A6-06`, `A6-12`                   | `SidebarSection` & `ProjectNode` khi `localStorage.getItem`/`setItem` ném `SecurityError`; `HeaderBar` & `ChatControls` ở Desktop (`matchMedia("(min-width: 768px)").matches = true`) với `showMobileControls={false}`                                                                                           | Render khởi đầu khớp SSR (không throw `SecurityError`), hydrate giá trị lưu sau mount; cả `HeaderBar` lẫn `ChatControls` giữ `animate.y === 0` ở Desktop (không còn `md:translate-y-0` vô tác dụng) và 2 nút Theme desktop của `HeaderBar` có `type="button"`.                                                                                                                                                                                                                                                                    | Fail nếu đọc `localStorage` trong `useState` initializer, crash khi storage bị chặn, hoặc ẩn header/composer trên Desktop.                              |
| `TC-W3-15` | `A6-07`, `A6-13`, `A6-14` (Loại C) | Kiểm tra `animations.css`, `vi.ts`/`en.ts`, `tokens.css`, `shimmer.css`, `globals.css`, `layout.tsx`, 10 file `scrollbar-thin`                                                                                                                                                                                   | `animations.css` chứa `slide-in-from-right-4` & `slide-in-from-bottom-4`; `GemModal`/`PersonaModal` không chứa `slide-in-from-left-1/2`; `tokens.css` & `shimmer.css` không còn tồn tại; 0 `scrollbar-thin` toàn `src/`; `vi.ts` và `en.ts` đối xứng 100% (318 khóa chết đã xóa, 12 khóa mới đã thêm, 0 lỗi `tsc --noEmit`).                                                                                                                                                                                                      | Fail nếu còn `tokens.css`/`shimmer.css`, còn `scrollbar-thin`, còn inline scroll `style={{}}`, hoặc lệch khóa `vi.ts`/`en.ts`.                          |
| `TC-W3-16` | `A7-02` + Visual QA                | Chạy live `npx playwright test tests/e2e/a11y.spec.ts` trên 7 routes × 2 viewports + Visual QA script qua `scripts/visual-qa-runner.mjs`                                                                                                                                                                         | `tests/e2e/a11y.spec.ts` PASS với **0 `NAME_RULES` violations & 0 `aria-prohibited-attr`** trên `/?id=conv-e2e-123` và mọi route khác; toàn bộ ảnh `.png` (Desktop `1440×900` & Mobile `375×812` × Dark/Light) được đọc bằng `read_file`, 0 tràn ngang (`scrollWidth <= innerWidth`), 0 raw key, 0 lỗi tương phản.                                                                                                                                                                                                                | Fail nếu còn bất kỳ `[a11y:info] aria-prohibited-attr` hoặc chưa inspect ảnh `.png`.                                                                    |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Co-Located Tests

Toàn bộ logic thay đổi ở hooks/UI đều có unit test đồng vị trí (`*.test.ts` / `*.test.tsx` nằm cạnh file nguồn — liệt kê đầy đủ tại mục 5.2, gồm `7` test file `[NEW]` và `23` test file `[MODIFY]`).

#### 9.2 Lệnh Xác Minh Chuẩn (Windows PowerShell 5.1 — dùng `;`)

```powershell
# 1. Type-check, ESLint, Unit Tests toàn repo
npm run type-check; npm run lint; npm run test:run

# 2. Design Token & CSS Lint (Vikini 3.0)
node scripts/vikini-design-lint.mjs

# 3. Live Playwright A11y Gate (gồm /?id=conv-e2e-123 Desktop & Mobile, hard-fail aria-prohibited-attr)
npx playwright test tests/e2e/a11y.spec.ts

# 4. Mandatory Playwright Visual QA Gate (anti-hang runner + read_file từng .png)
node scripts/visual-qa-runner.mjs --script C:\Users\wyemh\.gemini\antigravity\brain\<conv-id>\scratch\wave3-visual-qa.mjs
```

#### 9.3 Wiring Probes & Negative Probes (`.agents/agents/reviewer/evidence-bar.md` §4.5.3)

- **Wiring Probes**:
  1. `npx tsc --noEmit` — xác nhận `TranslationKey` compile-time gate & `_AssertTranslationsParity` kích hoạt trên 100% file sau khi xóa 318 khóa chết và thêm 12 khóa mới (`A6-13`).
  2. `npx vitest run src/lib/config/theme-config.test.ts` — xác nhận `TC-11` (xóa `tokens.css`/`shimmer.css`, 0 `scrollbar-thin`), `TC-12` (0 dead hovers, 0 `transition-all`), `TC-13` (mọi hook `<= 350L`), và `TC-14` (0 unscoped Zustand store calls) đều đang wired và PASS.
  3. `git grep -n "scrollbar-thin\|slide-in-from-left-1/2\|tokens\.css\|shimmer\.css" src/` — xác nhận output rỗng (`0` kết quả trên production code).
  4. `node scripts/vikini-design-lint.mjs` — xác nhận 0 vi phạm design token Vikini 3.0 trên mọi file UI chạm vào.
- **Negative Probes**:
  1. **NP-W3-01 (ConfirmDialog danger focus)**: Trong `confirm-dialog.test.tsx`, mở `confirm({ variant: "danger", title: "Delete" })` rồi bắn `Enter` vào `document.activeElement` — khẳng định promise resolve về `false` (hủy an toàn), KHÔNG resolve `true`.
  2. **NP-W3-02 (Pre-stream rollback & `continuePrompt` guard)**: Trong `useChatStreamController.test.ts` và `useChatMessageActions.test.ts`, mock `/api/chat-stream` trả HTTP `429` và network `TypeError` — khẳng định tin nhắn user lạc quan bị gỡ khỏi `messages`, `streamingAutoRouteRef.current === null`, `input` khôi phục prompt gốc; khi user đã gõ nội dung mới hoặc khi `handleContinue` truyền `skipRestoreInput: true`, KHÔNG ghi đè `input`.
  3. **NP-W3-03 (Tooltip delay & disabled trap)**: Trong `NovelcrafterActionTooltip.test.tsx` và `PromptSourceTooltip.test.tsx`, dùng fake timers: sau `pointerMove` ở `t = 50ms` khẳng định `queryByRole("tooltip")` là `null` (chưa nhảy sớm); sau khi nút con (trực tiếp hoặc lồng 1 cấp `asChild`) chuyển sang `disabled={true}` mà không bắn `mouseLeave`, khẳng định `queryByRole("tooltip")` là `null`.
  4. **NP-W3-04 (Stale abort spinner & TOCTOU optimistic rollback)**: Trong `useCodexAutoExtract.test.ts`, scan #1 reject `AbortError` sau khi scan #2 bắt đầu vẫn giữ `isScanning === true`; trong `useChatModals.test.ts`, xóa thất bại sau khi chuyển `conv-A -> conv-B` KHÔNG chèn tin nhắn `conv-A` vào `conv-B`; trong `useModelSelection.test.ts`, req đổi model #1 reject muộn sau req #2 KHÔNG ghi đè model mới.
  5. **NP-W3-05 (Dead CSS & Legacy Token scanner)**: Trong `theme-config.test.ts` (`TC-11`), giữ nguyên scanner regex quét toàn bộ `src/app` + `src/components` kèm negative probe phát hiện `bg-surface` / `scrollbar-thin` giả lập để chứng minh bộ quét không bỏ lọt.
  6. **NP-W3-06 (Zero `aria-prohibited-attr`)**: Trong `tests/e2e/a11y.spec.ts`, `"aria-prohibited-attr"` nằm trong tập hard-fail (nếu bất kỳ `<div aria-label>`/`<span aria-label>`/`<svg aria-label>` thiếu role tồn tại trên DOM thật, test phải FAIL ngay lập tức kèm selector).

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Mức độ         | Rủi ro tiềm ẩn                                                                                                                                                                                                                                                                                            | Kiểm soát kỹ thuật (Technical Control + `[SRC]` / Probe)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| :------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Cao**        | **Vượt trần dòng `TC-13` (`<= 350L` cho hooks, `<= 500L` cho UI) sau khi Prettier format** — đặc biệt `useChatMessageActions.ts` (`346L`), `useChatStreamExecution.ts` (`330L`), `useChatStreamController.ts` (`336L`), `InputForm.tsx` (`483L`), `ImageLightbox.tsx` (`466L`) trong khi bị cấm tách file | `src/app/features/chat/components/hooks/useChatMessageActions.ts:332` chỉ thêm `skipRestoreInput: true` trong object hiện có (`+0L` → giữ nguyên `346L`); `src/app/features/chat/components/hooks/useChatStreamExecution.ts:77-128` gộp `stopWriter` + `streamingAutoRouteRef.current = null` vào `clearStreamBuffers` để giữ tổng dòng `~343–346L <= 350L`; `useChatStreamController.ts` `+1L` (`337L`), `InputForm.tsx` `+0L` (`483L`), `ImageLightbox.tsx` `+6L` (`472L`); chạy `npx vitest run src/lib/config/theme-config.test.ts` (`TC-13` tại `src/lib/config/theme-config.test.ts:437-465`) làm hard gate ngay sau khi sửa và sau Prettier.     |
| **Cao**        | **Xóa nhầm khóa dịch truy cập động hoặc khóa dùng trong test khi dọn 318 khóa chết (`A6-13`)**                                                                                                                                                                                                            | Bảo lưu toàn bộ 3 tiền tố động đã xác minh bằng AST (`studioPerception_`, `studioBg_`, `studioThink_`), 18 khóa chỉ dùng trong test (`src/lib/utils/translations/requiredKeys.test.ts:6-63`), và các khóa tái sử dụng cho Wave 3; chạy `npm run type-check` (`_AssertTranslationsParity` + `TranslationKey` tại `src/lib/utils/translations/index.ts:5,24-33`) + `npx vitest run src/lib/utils/translations/` làm hard gate.                                                                                                                                                                                                                            |
| **Cao**        | **Mở `confirm()` (`AlertDialog`) đè lên `GalleryDetailDialog`/`GemModal`/`PersonaModal` gây xung đột focus trap hoặc `Escape` đóng 2 lớp cùng lúc (`A6-04`, `A3-15`)**                                                                                                                                    | Dùng `@/components/ui/alert-dialog` (`src/components/ui/alert-dialog.tsx:21,39`, `z-(--z-popover)` = `75` > `z-(--z-modal)` = `70`), guard `useConfirmStore.getState().open` tại `src/app/features/gallery/components/hooks/useGalleryController.ts:109-124`, kiểm chứng bằng `TC-W3-04`, `TC-W3-12` và `NP-W3-01`.                                                                                                                                                                                                                                                                                                                                     |
| **Trung bình** | **Draft story tự abort Quick Check của chính nó khi `selectedConversationId` chuyển `null -> newId` (`A2-14`)**                                                                                                                                                                                           | Theo dõi `createdConvIdRef` trong `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:74-78` để miễn reset duy nhất cho chuyển đổi `null -> createdConvIdRef.current`, vẫn reset sạch khi chuyển `conv-A -> conv-B` cùng `ch-1`; kiểm chứng bằng `TC-W3-09`.                                                                                                                                                                                                                                                                                                                                                                                   |
| **Trung bình** | **Thay đổi `NovelcrafterActionTooltip` & `PromptSourceTooltip` (`A2-11`) phá vỡ các unit test jsdom cũ bắn `fireEvent.mouseEnter` không chờ 150ms**                                                                                                                                                       | Cập nhật theo **Loại C (Approved Spec Change)** tại `NovelcrafterActionTooltip.test.tsx` & `PromptSourceTooltip.test.tsx` với `vi.useFakeTimers()` + `pointerMove` + `advanceTimersByTime(150)` và kiểm chứng bằng `TC-W3-08` & `NP-W3-03`.                                                                                                                                                                                                                                                                                                                                                                                                             |
| **Trung bình** | **Tái phát `aria-prohibited-attr` trên các trang chính hoặc Prompt Studio (`A7-02`)**                                                                                                                                                                                                                     | Đã xác minh live Chromium (`npx playwright test tests/e2e/a11y.spec.ts` + probe độc lập `axe-core@4.11.1`) đạt `0` vi phạm trên `/?id=conv-e2e-123` (lỗi lịch sử tại `src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx` đã sửa ở Wave 1A). Sửa dứt điểm 3 lỗi tĩnh còn lại tại `src/app/features/novelcrafter/components/prompt-studio/PromptStudioActionList.tsx:140,186` & `src/app/features/novelcrafter/components/prompt-studio/PromptStudioContextToggles.tsx:116` và nâng `"aria-prohibited-attr"` thành hard-fail kèm in route/viewport + CSS selector trong `tests/e2e/a11y.spec.ts:32-43,82-93` (`TC-W3-16`, `NP-W3-06`). |
| **Trung bình** | **Xóa `tokens.css` làm fail `TC-11` trong `theme-config.test.ts` (`A6-14`)**                                                                                                                                                                                                                              | Cập nhật `TC-11` tại `src/lib/config/theme-config.test.ts:327-353` theo Loại C: chuyển từ kiểm tra nội dung `tokens.css` sang khẳng định `tokens.css` & `shimmer.css` đã bị xóa hoàn toàn và giữ nguyên bộ quét 0 legacy token callers + bổ sung quét 0 `scrollbar-thin` (`NP-W3-05`).                                                                                                                                                                                                                                                                                                                                                                  |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: primary-reviewer (inherit)]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Revision 1 (chưa có lỗi cũ từ vòng trước).
- Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-audit-wave-3-ui-ux-a11y-visual-qa.md` (exit code `0`):

```text
[PASS] SECTIONS 7/7
[PASS] LINE_REF ... (46/46 line refs verified)
[INFO] CRITIC_REQUIRED no
[INFO] CRITIC_FLOOR skipped (no audit run)
VERIFY_PLAN: PASS (0 failures, 0 warnings)
```

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                 | Bằng chứng                                                                                                                                                                                                                               | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------- | ------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MAJOR] | `src/components/ui/confirm-dialog.tsx:55`                                   | `[SRC]` `node_modules/@radix-ui/react-alert-dialog/dist/index.d.mts:23`, `node_modules/@radix-ui/react-alert-dialog/dist/index.mjs:71-74,105-138`                                                                                        | `A6-04` có 3 sai lệch chữ ký/hành vi Radix `AlertDialog`: (a) `AlertDialogContentProps` omit `onInteractOutside`, nên giữ dòng 55 `onInteractOutside` sẽ lỗi `TS2322` khi chuyển sang `AlertDialogContent`; (b) `AlertDialogContent` ghi đè `onOpenAutoFocus` bằng `event.preventDefault(); cancelRef.current?.focus()`, nên chỉ chuyển prop `autoFocus` trên `<Button>` (không dùng `<AlertDialogCancel>` và không override `onOpenAutoFocus` bằng refs `cancelBtnRef`/`confirmBtnRef`) sẽ làm focus không rơi vào nút Cancel, gây fail `TC-W3-12` & `NP-W3-01` (đồng thời không được dùng `<AlertDialogAction>` vì nó wrap `DialogPrimitive.Close` gây đóng sớm trước khi async `onConfirm` hoàn tất); (c) khi `options?.description` bị bỏ trống (như `src/app/features/gallery/components/hooks/useGalleryController.ts:150`), `DescriptionWarning` phát `console.warn` nếu không luôn render `<AlertDialogDescription>` (có fallback `sr-only`). |
| 2   | DEFECT         | [MAJOR] | `tests/e2e/a11y.spec.ts:47`                                                 | `[SRC]` `src/app/features/novelcrafter/components/prompt-studio/PromptStudioActionList.tsx:140,186`, `src/app/features/novelcrafter/components/prompt-studio/PromptStudioContextToggles.tsx:116`, `tests/e2e/helpers/mock-chat.ts:10-54` | `A7-02`: 2 file Prompt Studio thuộc `/novelcrafter` và không mount trên trang Chat `/?id=conv-e2e-123`. Kế hoạch thừa nhận chưa xác định được node DOM thực tế gây `[a11y:info] aria-prohibited-attr ×1` trên `/?id=conv-e2e-123` và đẩy sang bước chạy live ("nếu live probe phát hiện phần tử cụ thể khác... sửa dứt điểm"). Dưới **Plan Scope Guard** (`.agents/rules/05-plan-review.md` §1.2), mọi file `src/` phát hiện muộn ngoài danh sách `[MODIFY]` tại §5.1 sẽ bị hook chặn (`ask`). Cần xác định trước nguồn gốc hoặc tách rõ cơ chế xử lý/khai báo file ứng viên kèm bằng chứng `[SRC]`/`[CMD]`.                                                                                                                                                                                                                                                                                                                                          |
| 3   | DEFECT         | [MAJOR] | `src/app/features/chat/components/hooks/useChatModals.ts:191-205`           | `[SRC]` `src/app/features/chat/components/hooks/useModelSelection.ts:132-160`, `[ADV]` Timeline TOCTOU                                                                                                                                   | `A1-13`: Mục 6.2 chỉ ghi 2 dòng comment thay vì thiết kế rollback cụ thể và thiếu 2 chốt chặn đồng thời/TOCTOU: (a) trong `confirmDeleteMessage`, nếu user xóa `m2` ở Conversation A rồi chuyển sang Conversation B trước khi `DELETE /api/messages/m2` trả HTTP 500, rollback không kiểm tra `selectedConversationIdRef.current === targetConvId` (và chống trùng `id`) sẽ chèn nhầm `m2` vào Conversation B; (b) trong `useModelSelection.ts:143-149`, nếu user đổi model `A -> B` (req #1 chậm) rồi `B -> C` (req #2 xong) sau đó req #1 fail, rollback mù về `prevModel` (`A`) sẽ ghi đè `C` nếu thiếu sequence guard (`modelChangeSeqRef`) + kiểm tra hội thoại hiện tại.                                                                                                                                                                                                                                                                        |
| 4   | DEFECT         | [MAJOR] | `src/app/features/chat/components/hooks/useChatStreamExecution.ts:247-276`  | `[SRC]` `src/app/features/chat/components/hooks/useChatPartialPersistence.ts:135`, `src/app/features/chat/components/hooks/useChatMessageActions.ts:318-335`, `[ADV]` Timeline Pre-stream                                                | `A1-10`: `rollbackPreStream()` ở §6.2 còn 2 lỗ hổng: (a) `clearStreamBuffers(null, null)` tại `useChatStreamExecution.ts:77-104` không đặt lại `streamingAutoRouteRef.current = null` và không gọi `stopTypewriter(false)`/`resetTypewriterBuffer()`, khác với `finalizeAssistantMessage` và `cancelStream(false)`; (b) `handleContinue` tại `useChatMessageActions.ts:332` gọi `coreSend(tRef.current("continuePrompt"), { skipSaveUserMessage: false })` mà không đặt `regenerate`/`skipUserAppend`, nên điều kiện `!options.regenerate && !options.skipUserAppend` sẽ ghi đè chuỗi nội bộ `continuePrompt` vào ô nhập của user khi gặp HTTP 429 trước stream. Ngoài ra file hiện `330L / 350L` (`TC-13`), cần chốt diff gọn (kể cả sau Prettier) và cập nhật `handleContinue` hoặc thêm cờ `skipRestoreInput`.                                                                                                                                     |
| 5   | DEFECT         | [MINOR] | `src/app/features/personas/components/PersonaQuickSwitch.test.tsx:283-317`  | `[SRC]` `src/app/features/personas/components/PersonaQuickSwitch.tsx:213`, `src/app/features/gems/components/GemQuickSwitch.test.tsx:282-312`                                                                                            | `A6-03` cập nhật `PersonaQuickSwitch.tsx` truyền `(conversationId, currentPersona?.name ?? null)` vào `openPersonaModal`, nhưng §5.2 chỉ liệt kê `[MODIFY] GemQuickSwitch.test.tsx` mà bỏ sót `PersonaQuickSwitch.test.tsx` (chưa bổ sung test kiểm tra tham số tên Persona).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 6   | DEFECT         | [MINOR] | `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:194-214`     | `[SRC]` `src/app/features/novelcrafter/components/PromptSourceTooltip.tsx:96`, `src/app/features/novelcrafter/components/NovelcrafterActionTooltip.tsx:56-62`                                                                            | `A2-11`: `ChapterAiToolbar` bọc `<PopoverTrigger asChild><button .../></PopoverTrigger>` bên trong `PromptSourceTooltip`/`NovelcrafterActionTooltip`; chỉ đọc trực tiếp `children.props.disabled` sẽ bỏ sót trạng thái `disabled` của nút con lồng 1 cấp `asChild` nếu caller quên truyền prop `disabled` trên tooltip. Đồng thời `PromptSourceTooltip.tsx:96` phải đổi `{!disabled && effectiveOpen && (` sang `{!effectiveDisabled && effectiveOpen && (`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 7   | DEFECT         | [MINOR] | `src/app/features/chat/components/ChatControls.tsx:135-142`                 | `[SRC]` `src/app/features/layout/components/HeaderBar.tsx:61-66`, `src/app/features/chat/components/hooks/useChatLayoutState.ts:54-61`                                                                                                   | `A6-12`: `ChatControls.tsx:135,142` lặp lại đúng mẫu `animate={{ y: showMobileControls ? 0 : "100%" }}` kèm `md:translate-y-0` (vô hiệu trong Tailwind v4 khi inline `transform` tồn tại); nếu user ẩn thanh điều khiển ở mobile rồi phóng to viewport sang desktop (`>= 768px`), composer bị đẩy xuống ngoài màn hình tương tự `HeaderBar`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 8   | RISK_DISMISSED | [MINOR] | `src/app/features/gallery/components/hooks/useGalleryController.ts:109-124` | `[SRC]` `node_modules/@radix-ui/react-dismissable-layer/dist/index.mjs:59-67`, `src/app/features/gallery/components/GalleryDetailDialog.tsx:99`, `[CMD]` `git grep`                                                                      | Đã xác minh 4 điểm rủi ro còn lại an toàn: (a) Radix `DismissableLayer` kiểm tra `isHighestLayer === true` nên `Escape` trên `AlertDialog` không đóng `GalleryDetailDialog` khi kết hợp guard `useConfirmStore.getState().open` ở `useGalleryController.ts`; (b) `src/components/ui/IconPicker.tsx:8` giữ import `@/lib/store/languageStore` tuân thủ biên `A5-13`; (c) `tokens.css` & `shimmer.css` có `0` caller class sản phẩm và đúng `10` file `scrollbar-thin` khớp 10/10 qua `git grep`; (d) chỉ có đúng 3 mẫu khóa dịch động `t(\`...\`)` (`studioPerception*`, `studioBg*`, `studioThink\_`) trong toàn `src/`.                                                                                                                                                                                                                                                                                                                              |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng                                                                                                                                                                                                              | Chi tiết                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục)           | PASS    | `[CMD]` `node scripts/verify-plan.mjs` (exit 0)                                                                                                                                                                         | Đủ 7/7 heading chuẩn, 46/46 `file:line` hợp lệ, không tách file sản phẩm (`0` `[NEW]` production files), `CRITIC_REQUIRED no` đúng tiêu chí `.agents/rules/05-plan-review.md` §3, đã khai báo Visual QA Gate qua `scripts/visual-qa-runner.mjs` + `read_file` ảnh `.png`.                                                                                         |
| S1: Cold-start & Build                   | FAIL    | `[CMD]` `npm run type-check` (exit 0 baseline), `[SRC]` `node_modules/@radix-ui/react-alert-dialog/dist/index.d.mts:23`                                                                                                 | Baseline sạch, nhưng chuyển `confirm-dialog.tsx:55` sang `AlertDialogContent` mà không gỡ `onInteractOutside` gây lỗi biên dịch `TS2322` (Defect #1).                                                                                                                                                                                                             |
| S2: Runner Lifecycle & Teardown          | FAIL    | `[SRC]` `src/app/features/chat/components/hooks/useChatStreamExecution.ts:77-104`, `src/app/features/chat/components/hooks/useChatPartialPersistence.ts:135`                                                            | `useCodexAutoExtract.ts` (`A2-15`) và `useChapterQuickCheck.ts` (`A2-14`) có cleanup abort hợp lệ, nhưng `rollbackPreStream()` của `A1-10` bỏ sót `streamingAutoRouteRef.current = null` và `stopTypewriter`/`resetTypewriterBuffer` (Defect #4).                                                                                                                 |
| S3: Database & Temporal Logic            | N/A     | `[SRC]` Plan §1.2, `git grep`                                                                                                                                                                                           | Không chạm Supabase schema, migrations, SQL hay RLS policies; chỉ sửa client UI, hooks, stores, CSS và từ điển i18n.                                                                                                                                                                                                                                              |
| S4: Cross-Task State Flow                | FAIL    | `[SRC]` `src/app/features/chat/components/hooks/useChatModals.ts:191-205`, `src/app/features/chat/components/hooks/useModelSelection.ts:132-160`, `src/app/features/chat/components/hooks/useChatMessageActions.ts:332` | Thiếu guard chuyển hội thoại khi rollback `confirmDeleteMessage` (`A1-13`), thiếu sequence guard khi rollback `handleModelChange` (`A1-13`), và `handleContinue` gặp lỗi 429 ghi đè `continuePrompt` vào ô nhập (`A1-10`) (Defect #3, #4).                                                                                                                        |
| S5: Security Boundary & 3-Tier Auth      | N/A     | `[SRC]` Plan §5.1                                                                                                                                                                                                       | Không sửa API routes (`src/app/api/**`), `*.server.ts`, auth middleware/proxy hay `next.config.ts`.                                                                                                                                                                                                                                                               |
| S6: External Resilience & Serverless Cap | N/A     | `[SRC]` Plan §5.1                                                                                                                                                                                                       | Không thay đổi provider AI, serverless `maxDuration` hay backend retry/timeout.                                                                                                                                                                                                                                                                                   |
| Domain: Vikini UI/A11y/i18n              | FAIL    | `[SRC]` `node_modules/@radix-ui/react-alert-dialog/dist/index.mjs:71-74,124-138`, `tests/e2e/a11y.spec.ts:47`, `src/lib/config/theme-config.test.ts:327-465`                                                            | `A6-05` (`IconPicker.tsx` biên `A5-13`), `A6-13` (3 tiền tố động + `_AssertTranslationsParity`), `A6-14` (0 callers `tokens.css`/`shimmer.css` + 10 file `scrollbar-thin`) và `TC-11`/`TC-13` baseline đạt; tuy nhiên `A6-04` focus `AlertDialog` sai cơ chế Radix (Defect #1) và `A7-02` chưa xác định nguyên nhân thực tế trên `/?id=conv-e2e-123` (Defect #2). |

#### 3. Adversarial Timelines & Commands Executed

**Adversarial Timelines (4 trục)**:

1. **Đồng thời (`A1-13` `useModelSelection.ts` + `A2-15` `useCodexAutoExtract.ts`)**:
   - Cơ chế: Đổi model liên tiếp trong `useModelSelection.ts:143-149`.
   - `T1`: User đổi model `A -> B` (gọi `patchConversationModel(id, B)` và `setConversationModel(id, B)` #1 đang pending).
   - `T2`: User đổi tiếp `B -> C` (req #2 trả 200 OK, UI giữ `C`).
   - `T3`: Req #1 bị lỗi mạng/500, nhánh `catch` chạy `patchConversationModel(id, A)` mà không kiểm tra sequence counter.
   - Kết cục: Model hiển thị bị tụt ngược về `A` dù server đã lưu `C` -> **Lỗi (`[MAJOR]`, Defect #3)**.
   - _(Ghi chú: `useCodexAutoExtract.ts` có chốt `abortRef.current === ac` nên đạt an toàn trên trục đồng thời.)_
2. **Khoảng trống check→use / TOCTOU (`A1-13` `useChatModals.ts`)**:
   - Cơ chế: Xóa tin nhắn lạc quan `confirmDeleteMessage` tại `useChatModals.ts:191-205`.
   - `T1`: User ở hội thoại `conv-A` nhấn Xóa tin nhắn `m2` (index 1); hook gỡ lạc quan `m2` và gửi `DELETE /api/messages/m2`.
   - `T2`: Khi request đang bay, user chuyển sang hội thoại `conv-B` (`messages` đổi thành danh sách của `conv-B`).
   - `T3`: `DELETE /api/messages/m2` trả HTTP 500; nhánh `catch` chèn lại `m2` vào vị trí index 1 của state `messages` hiện tại.
   - Kết cục: Tin nhắn của `conv-A` bị rò sang danh sách tin nhắn của `conv-B` -> **Lỗi (`[MAJOR]`, Defect #3)**.
3. **Thất bại giữa chừng & dọn dẹp (`A1-10` `useChatStreamExecution.ts` + `A6-04` `confirm-dialog.tsx`)**:
   - Cơ chế 1: `coreSend` gặp HTTP 429 khi user bấm Continue (`useChatMessageActions.ts:332`).
   - `T1`: `handleContinue` gọi `coreSend(t("continuePrompt"), { skipSaveUserMessage: false })` (không có `regenerate: true`).
   - `T2`: `/api/chat-stream` trả HTTP 429 (`!streamResult.ok`).
   - `T3`: `rollbackPreStream()` chạy `setInput((cur) => (cur ? cur : text))` và không xóa `streamingAutoRouteRef.current`.
   - Kết cục: Chuỗi hệ thống `continuePrompt` bị đổ vào ô nhập chat và ref `streamingAutoRouteRef` không được dọn -> **Lỗi (`[MAJOR]`, Defect #4)**.
   - Cơ chế 2: Mở `confirm({ variant: "danger" })` từ `GalleryDetailDialog` (`useGalleryController.ts:150`).
   - `T1`: `AlertDialogContent` mount với `<Button autoFocus>` (không có `<AlertDialogCancel>` và không override `onOpenAutoFocus`).
   - `T2`: Radix `AlertDialogContent` gọi `event.preventDefault(); cancelRef.current?.focus()` với `cancelRef.current === null`.
   - `T3`: Người dùng nhấn `Enter` (hoặc test `NP-W3-01` kiểm tra `document.activeElement`).
   - Kết cục: Nút Cancel không nhận focus mặc định; `DescriptionWarning` phát `console.warn` vì thiếu `description` -> **Lỗi (`[MAJOR]`, Defect #1)**.
4. **Môi trường serverless**: `N/A` — toàn bộ thay đổi Wave 3 nằm ở client-side React/CSS/i18n/tests, không chứa server route hay state in-memory phía server.

**Commands Executed (Read-Only Allowlist)**:

- `node scripts/verify-plan.mjs docs/plans/2026-12-17-audit-wave-3-ui-ux-a11y-visual-qa.md` → exit `0` (`VERIFY_PLAN: PASS (0 failures, 0 warnings)`)
- `npm run type-check` → exit `0` (baseline sạch)
- `npx vitest run src/lib/config/theme-config.test.ts --reporter=dot` → exit `0` (`63 passed`)
- `git grep -n "aria-label" src/app/features/chat/ src/components/ src/app/features/layout/ src/app/features/sidebar/` → exit `0`
- `git grep -n -E "aria-label|aria-labelledby|aria-roledescription|aria-braillelabel" src/app/features/chat/ src/components/ src/app/features/layout/ src/app/features/sidebar/` → exit `0`
- `git grep -n -E "aria-labelledby|aria-roledescription" src/app/features/chat/ src/app/features/sidebar/ src/app/features/layout/ src/components/ui/` → exit `0`
- `git grep -n "role=" src/app/features/chat/ src/app/features/sidebar/ src/app/features/layout/ src/components/ui/` → exit `0`
- `git grep -n -E "tokens\.css|shimmer\.css|shimmer-block|animate-fade-in|scrollbar-thin" src/ tests/ scripts/` → exit `0`
- `git grep -n -E "openGemModal|openPersonaModal" src/` → exit `0`
- `git grep -n -F 't(\`' src/`→ exit`0`(xác nhận đúng 3 tiền tố động`studioPerception*`, `studioBg*`, `studioThink\_`)
- `git grep -n "slide-in-from-" src/` → exit `0`
- `git grep -n -E "429|503|NETWORK_ERROR|ok: false" src/app/features/chat/components/hooks/useChatStreamController.test.ts` → exit `0`

#### 4. Kết Luận

Tồn tại **4 lỗi `[MAJOR]`** (`A6-04` Radix `AlertDialog` compile/focus/warning mismatch; `A7-02` chưa xác định node thực tế trên `/?id=conv-e2e-123` gây rủi ro Plan Scope Guard; `A1-13` thiếu thiết kế rollback cụ thể & TOCTOU/sequence guards; `A1-10` thiếu cleanup `streamingAutoRouteRef`/typewriter và edge case `handleContinue` ghi đè input) cùng **3 góp ý `[MINOR]`** (`PersonaQuickSwitch.test.tsx`, `asChild` nested disabled trong `A2-11`, `ChatControls.tsx` `md:translate-y-0`). Yêu cầu `@planner` cập nhật Revision 2 trước khi thẩm định lại.

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: primary-reviewer (inherit)]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-audit-wave-3-ui-ux-a11y-visual-qa.md` (exit code `0`):

```text
[PASS] SECTIONS 7/7
[PASS] LINE_REF ... (56/56 line refs verified)
[INFO] CRITIC_REQUIRED no
[PASS] CRITIC_FLOOR 8 findings with valid file:line
VERIFY_PLAN: PASS (0 failures, 0 warnings)
```

| Lỗi Audit Run 1                                                                                          | Trạng thái       | Bằng chứng đối chiếu                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #1 `[MAJOR]` `A6-04` (`confirm-dialog.tsx` `onInteractOutside`, `onOpenAutoFocus`, `DescriptionWarning`) | **ĐÃ SỬA**       | `[SRC]` `node_modules/@radix-ui/react-alert-dialog/dist/index.d.mts:23`, `index.mjs:71-74,105-138` — §6.4 bỏ `onInteractOutside`, giữ `<Button>` + `cancelBtnRef`/`confirmBtnRef` + override `onOpenAutoFocus`, luôn render `<AlertDialogDescription>` có `sr-only`.                                                                                                                                                                                       |
| #2 `[MAJOR]` `A7-02` (`/?id=conv-e2e-123` `aria-prohibited-attr`)                                        | **ĐÃ SỬA**       | `[CMD]` `git diff HEAD -- src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx`, `[SRC]` `src/app/features/novelcrafter/utils/tiptapEditorHelpers.ts:311`, `src/app/features/novelcrafter/hooks/useTiptapEditorSync.ts:128`, `playwright.config.ts:8` — xác nhận `<EditorContent aria-label>` đã chuyển lên `role="textbox"` ở Wave 1A và 3 lỗi tĩnh còn lại ở Prompt Studio + hard-fail trong `tests/e2e/a11y.spec.ts` khớp phạm vi §5.1. |
| #3 `[MAJOR]` `A1-13` (`useChatModals.ts` + `useModelSelection.ts` TOCTOU/race)                           | **SỬA MỘT PHẦN** | `useModelSelection.ts` đã thêm `modelChangeSeqRef` (`ĐÃ SỬA`); tuy nhiên `useChatModals.ts` chuyển việc chụp snapshot `removedMsg`/`removedIdx` vào bên trong updater `setMessages((prev) => ...)` — gây hồi quy **React 19 deferred updater race** (xem Defect #1 bên dưới).                                                                                                                                                                              |
| #4 `[MAJOR]` `A1-10` (`useChatStreamExecution.ts` + `useChatMessageActions.ts`)                          | **ĐÃ SỬA**       | `[SRC]` `src/lib/features/chat/streamProtocolTypes.ts:50-58`, `src/app/features/chat/components/hooks/useChatMessageActions.ts:332` — gộp `stopWriter` + `streamingAutoRouteRef.current = null` vào `clearStreamBuffers` và truyền `skipRestoreInput: true` ở `handleContinue` (`+0L`, giữ `346L <= 350L`).                                                                                                                                                |
| #5 `[MINOR]` `PersonaQuickSwitch.test.tsx`                                                               | **ĐÃ SỬA**       | `[CMD]` `git ls-files src/app/features/personas/components/PersonaQuickSwitch.test.tsx` — đã bổ sung vào §5.2.                                                                                                                                                                                                                                                                                                                                             |
| #6 `[MINOR]` `A2-11` (`asChild` nested disabled + `PromptSourceTooltip.tsx:96`)                          | **ĐÃ SỬA**       | `[SRC]` `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:194-214`, `src/app/features/novelcrafter/components/PromptSourceTooltip.tsx:96` — đã thêm `isTriggerChildDisabled` và sửa điều kiện render sang `!effectiveDisabled && effectiveOpen`.                                                                                                                                                                                              |
| #7 `[MINOR]` `A6-12` (`ChatControls.tsx` `md:translate-y-0`)                                             | **ĐÃ SỬA**       | `[SRC]` `src/app/features/chat/components/ChatControls.tsx:135-142` — đã bổ sung `ChatControls.tsx` + `ChatControls.test.tsx`.                                                                                                                                                                                                                                                                                                                             |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                               | Bằng chứng                                                                                                                                                                                                                           | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | -------------- | ------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | DEFECT         | [MAJOR] | `src/app/features/chat/components/hooks/useChatModals.ts:191-205`         | `[SRC]` `package.json:73`, `src/app/features/chat/components/ChatApp.tsx:146-156`, `[ADV]` Timeline React 19                                                                                                                         | **Hồi quy trong Revision 2 (`A1-13`)**: §6.2 gỡ `messages` khỏi `useChatModals` và gán `removedMsg = prev[idx]; removedIdx = idx;` **bên trong updater `setMessages((prev) => ...)`**, mâu thuẫn trực tiếp với chính §4 (`react ^19.2.3`: _"không dựa vào updater `setMessages(prev => ...)` chạy đồng bộ trước `await`"_). Dưới React 19 automatic batching, updater không chạy đồng bộ trước `await fetch(...)`: nếu `DELETE /api/messages/:id` reject trong cùng batch/microtask (lỗi offline hoặc mock reject ở `useChatModals.test.ts`), `catch` chạy khi `removedMsg === null`, bỏ qua rollback, rồi React mới flush updater xóa tin nhắn vĩnh viễn (fail `TC-W3-06`). **Khắc phục**: truyền `messages: chat.messages` từ `ChatApp.tsx` vào `useChatModals`, giữ `messagesRef` đồng bộ (`messagesRef.current = messages`), và đọc snapshot `(removedMsg, removedIdx)` đồng bộ từ `messagesRef.current` **trước** khi gọi `setMessages(...)` và `await fetch(...)`. |
| 2   | DEFECT         | [MINOR] | `src/app/features/chat/components/hooks/useChatModals.ts:191`             | `[CMD]` `git ls-files src/app/features/chat/components/hooks/`                                                                                                                                                                       | Trong §5.2, hai file `src/app/features/chat/components/hooks/useChatMessageActions.test.ts` và `src/app/features/chat/components/hooks/useChatModals.test.ts` hiện **chưa tồn tại** trong repo nhưng đang gắn nhãn `[MODIFY]` thay vì `[NEW]` (tổng §5.2 thực tế là `[NEW]: 7 files, [MODIFY]: 25 files`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 3   | DEFECT         | [MINOR] | `src/app/features/layout/hooks/useIsDesktop.ts:5-20`                      | `[SRC]` `src/app/features/layout/hooks/useIsDesktop.ts:8-18`, `src/app/features/layout/components/HeaderBar.tsx:61`                                                                                                                  | Dự án đã có sẵn hook `useIsDesktop()` (`(min-width: 768px)`, có sẵn guard `typeof window.matchMedia !== "function"` an toàn cho jsdom và mặc định `true` tránh nhấp nháy SSR trên Desktop). §6.4 viết lại `window.matchMedia(...)` thủ công không có guard `typeof window.matchMedia === "function"` ở `HeaderBar.tsx` & `ChatControls.tsx`; nên tái sử dụng `useIsDesktop()` để gọn code và tránh lỗi `TypeError` trên test jsdom thiếu mock `matchMedia`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 4   | RISK_DISMISSED | [MINOR] | `src/app/features/chat/components/hooks/useChatStreamExecution.ts:77-128` | `[SRC]` `src/lib/features/chat/streamProtocolTypes.ts:50-58`, `src/app/features/chat/components/hooks/useChatMessageActions.ts:332`, `[CMD]` `git diff HEAD -- src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx` | Các bản sửa Revision 2 cho `A6-04` (`confirm-dialog.tsx`), `A7-02` (đã xác minh `ChapterManuscriptEditor.tsx` bỏ `aria-label` trên `<EditorContent>` ở Wave 1A + 3 lỗi tĩnh Prompt Studio), và `A1-10` (`clearStreamBuffers(..., stopWriter)` + `skipRestoreInput: true` giữ `useChatMessageActions.ts` ở `346L <= 350L`) đã khớp mã nguồn thật; biên dòng `useChatStreamExecution.ts` (`~346–350L / 350L`) sát trần nhưng đã có hard gate `TC-13` sau Prettier.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng                                                                                                                                                                                                                                                                                                            | Chi tiết                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục)           | PASS    | `[CMD]` `node scripts/verify-plan.mjs` (exit 0)                                                                                                                                                                                                                                                                       | Đủ 7/7 heading, 56/56 `file:line` hợp lệ, 0 tách file sản phẩm mới, `CRITIC_REQUIRED no`, Visual QA Gate đầy đủ (`scripts/visual-qa-runner.mjs` + `read_file` `.png`).                                                                                                                                              |
| S1: Cold-start & Build                   | PASS    | `[SRC]` `node_modules/@radix-ui/react-alert-dialog/dist/index.d.mts:23`, `src/lib/features/chat/streamProtocolTypes.ts:50-58`, `[CMD]` `npm run type-check` (Audit Run 1 baseline exit 0)                                                                                                                             | Lỗi `TS2322` `onInteractOutside` ở `confirm-dialog.tsx` đã xử lý; kiểu `CoreSendOptions.skipRestoreInput` khớp `streamProtocolTypes.ts`.                                                                                                                                                                            |
| S2: Runner Lifecycle & Teardown          | PASS    | `[SRC]` `src/app/features/chat/components/hooks/useChatStreamExecution.ts:77-128`, `src/app/features/novelcrafter/hooks/useCodexAutoExtract.ts:34-116`                                                                                                                                                                | `rollbackPreStream` dọn đủ `stopTypewriter(false)`, `resetTypewriterBuffer()`, `streamingAutoRouteRef.current = null` và `clearStreamRuntimeState`; `useCodexAutoExtract` và `useChapterQuickCheck` có abort guard đầy đủ.                                                                                          |
| S3: Database & Temporal Logic            | N/A     | `[SRC]` Plan §1.2                                                                                                                                                                                                                                                                                                     | Không chạm Supabase schema, migrations, SQL hay RLS policies.                                                                                                                                                                                                                                                       |
| S4: Cross-Task State Flow                | FAIL    | `[SRC]` `package.json:73`, `src/app/features/chat/components/hooks/useChatModals.ts:191-205`, `[ADV]` Timeline React 19                                                                                                                                                                                               | `useModelSelection.ts` (`modelChangeSeqRef`) và `A1-10` (`handleContinue` `skipRestoreInput: true`) đã đạt, nhưng `useChatModals.ts` chụp snapshot `removedMsg`/`removedIdx` bên trong updater `setMessages((prev) => ...)` vi phạm hành vi deferred batching của React 19 (Defect #1).                             |
| S5: Security Boundary & 3-Tier Auth      | N/A     | `[SRC]` Plan §5.1                                                                                                                                                                                                                                                                                                     | Không sửa API routes, `*.server.ts`, auth proxy/middleware hay `next.config.ts`.                                                                                                                                                                                                                                    |
| S6: External Resilience & Serverless Cap | N/A     | `[SRC]` Plan §5.1                                                                                                                                                                                                                                                                                                     | Không thay đổi provider AI, serverless `maxDuration` hay backend retry/timeout.                                                                                                                                                                                                                                     |
| Domain: Vikini UI/A11y/i18n              | PASS    | `[SRC]` `node_modules/@radix-ui/react-alert-dialog/dist/index.mjs:71-74,124-138`, `src/app/features/novelcrafter/utils/tiptapEditorHelpers.ts:311`, `src/app/features/novelcrafter/hooks/useTiptapEditorSync.ts:128`, `[CMD]` `git diff HEAD -- src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx` | `A6-04` (`onOpenAutoFocus` + `AlertDialogDescription`), `A7-02` (nguyên nhân lịch sử xác minh + 3 lỗi tĩnh Prompt Studio + hard-fail), `A2-11` (`isTriggerChildDisabled` + `!effectiveDisabled && effectiveOpen`), `A6-12` (`HeaderBar` + `ChatControls`), `A6-05`/`A6-13`/`A6-14` đều có bằng chứng khớp codebase. |

#### 3. Adversarial Timelines & Commands Executed

**Adversarial Timelines (4 trục)**:

1. **Đồng thời (`A1-13` `useModelSelection.ts`)**:
   - Cơ chế: Đổi model liên tiếp `M1 -> M2` (req #1 chậm) rồi `M2 -> M3` (req #2 thành công) với `modelChangeSeqRef`.
   - `T1`: Req #1 lấy `seq = 1`, `previousModel = M1`, patch `M2`.
   - `T2`: Req #2 lấy `seq = 2`, patch `M3`, `setConversationModel` trả 200 OK.
   - `T3`: Req #1 reject; nhánh `catch` kiểm tra `seq === modelChangeSeqRef.current` (`1 !== 2`) nên bỏ qua rollback.
   - Kết cục: UI giữ đúng `M3` -> **An toàn**.
2. **Khoảng trống check→use / React 19 Deferred Updater (`A1-13` `useChatModals.ts`)**:
   - Cơ chế: `confirmDeleteMessage` chụp `removedMsg`/`removedIdx` bên trong `setMessages((prev) => ...)` theo §6.2 Revision 2.
   - `T1`: User bấm Xóa tin nhắn `m2`; `setMessages((prev) => { removedMsg = prev[idx]; ... })` được React 19 xếp hàng (chưa thực thi đồng bộ), sau đó gọi `await fetch("/api/messages/m2", { method: "DELETE" })`.
   - `T2`: `fetch` reject ngay trong cùng microtask (offline / mock reject) trước khi React 19 flush batch render; nhảy vào `catch` khi `removedMsg === null`.
   - `T3`: `if (removedMsg && ...)` sai nên không rollback; ngay sau đó React flush updater đã xếp hàng ở `T1` và lọc bỏ `m2`.
   - Kết cục: Tin nhắn `m2` biến mất vĩnh viễn dù `DELETE` thất bại -> **Lỗi (`[MAJOR]`, Defect #1)**.
3. **Thất bại giữa chừng & dọn dẹp (`A1-10` `useChatStreamExecution.ts` + `A6-04` `confirm-dialog.tsx`)**:
   - Cơ chế: `handleContinue` gặp HTTP 429 trước stream (`skipRestoreInput: true`); `confirm({ variant: "danger" })` không truyền `description`.
   - `T1`: `handleContinue` gọi `coreSend(continuePrompt, { skipSaveUserMessage: false, skipRestoreInput: true })` → HTTP 429 → `rollbackPreStream()` gọi `clearStreamBuffers(null, null, true)` và bỏ qua khôi phục `input`.
   - `T2`: `confirm({ variant: "danger", title: "Xóa?" })` mở `AlertDialogContent` → `onOpenAutoFocus` gọi `e.preventDefault(); cancelBtnRef.current?.focus()` và `<AlertDialogDescription className="sr-only">` đã mount.
   - `T3`: `streamingAutoRouteRef.current === null`, `input` sạch, `document.activeElement === cancelBtnRef.current`, 0 `DescriptionWarning`.
   - Kết cục: Cả 2 cơ chế an toàn -> **An toàn**.
4. **Môi trường serverless**: `N/A` — toàn bộ thay đổi thuộc client-side UI/hooks/stores/CSS/i18n/tests.

**Commands Executed (Read-Only Allowlist)**:

- `node scripts/verify-plan.mjs docs/plans/2026-12-17-audit-wave-3-ui-ux-a11y-visual-qa.md` → exit `0` (`VERIFY_PLAN: PASS (0 failures, 0 warnings)`)
- `git diff HEAD -- src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx` → exit `0` (xác nhận `-<EditorContent editor={api.editor} aria-label={ariaLabel} />`)
- `git ls-files src/app/features/chat/components/hooks/ src/app/features/chat/components/ChatControls.test.tsx src/app/features/personas/components/PersonaQuickSwitch.test.tsx` → exit `0` (xác nhận `useChatMessageActions.test.ts` và `useChatModals.test.ts` chưa tồn tại)
- `git ls-files src/app/features/gallery/components/ src/app/features/image-gen/components/ src/app/features/gems/components/ src/app/features/personas/components/ src/app/features/sidebar/components/ src/app/features/layout/ src/components/ui/confirm-dialog.test.tsx src/components/ui/IconPicker.test.tsx` → exit `0` (xác nhận danh sách `[NEW]`/`[MODIFY]` và phát hiện `useIsDesktop.ts`)

#### 4. Kết Luận

Đã giải quyết dứt điểm 3/4 lỗi `[MAJOR]` (`A6-04`, `A7-02`, `A1-10`) và toàn bộ 3 góp ý `[MINOR]` của Audit Run 1. Còn **1 lỗi `[MAJOR]`** do hồi quy trong Revision 2 ở `A1-13` (`useChatModals.ts` chụp `removedMsg`/`removedIdx` bên trong updater `setMessages((prev) => ...)` gây race dưới React 19 automatic batching) kèm 2 chỉnh sửa nhỏ `[MINOR]` (đổi nhãn `[NEW]` cho `useChatMessageActions.test.ts` & `useChatModals.test.ts` ở §5.2; tái sử dụng `useIsDesktop()` từ `src/app/features/layout/hooks/useIsDesktop.ts` ở `HeaderBar.tsx` & `ChatControls.tsx`). Yêu cầu `@planner` cập nhật Revision 3 (chỉ cần sửa gọn 1 lỗi `[MAJOR]` này + 2 mục `[MINOR]`) để thẩm định và phê duyệt.

[CHANGES_REQUESTED]

---

### Audit Run 3

[REVIEWER_MODEL: primary-reviewer (inherit)]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-audit-wave-3-ui-ux-a11y-visual-qa.md` (exit code `0`):

```text
[PASS] SECTIONS 7/7
[PASS] LINE_REF ... (60/60 line refs verified)
[INFO] CRITIC_REQUIRED no
[PASS] CRITIC_FLOOR 4 findings with valid file:line
VERIFY_PLAN: PASS (0 failures, 0 warnings)
```

| Lỗi Audit Run 2                                                                               | Trạng thái | Bằng chứng đối chiếu                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #1 `[MAJOR]` `A1-13` (`useChatModals.ts` chụp snapshot bên trong updater `setMessages`)       | **ĐÃ SỬA** | `[SRC]` `src/app/features/chat/components/ChatApp.tsx:146-156`, `src/app/features/chat/components/hooks/useModelSelection.ts:68-71`, `eslint.config.mjs:32-33` — §5.1 truyền `messages: chat.messages` vào `useChatModals`; §6.2 đồng bộ `messagesRef.current = messages` + `selectedConversationIdRef.current = selectedConversationId` và đọc `(removedIdx, removedMsg)` đồng bộ từ `messagesRef.current` **trước** `setMessages(...)` & `await fetch(...)`. |
| #2 `[MINOR]` §5.2 nhãn `[MODIFY]` cho 2 file test chưa tồn tại                                | **ĐÃ SỬA** | `[CMD]` `git ls-files src/app/features/chat/components/hooks/` — đã đổi nhãn sang `[NEW]` cho `useChatMessageActions.test.ts` và `useChatModals.test.ts` (`[NEW]: 7 files, [MODIFY]: 25 files`).                                                                                                                                                                                                                                                               |
| #3 `[MINOR]` `A6-12` viết lại `matchMedia` không guard ở `HeaderBar.tsx` & `ChatControls.tsx` | **ĐÃ SỬA** | `[SRC]` `src/app/features/layout/hooks/useIsDesktop.ts:8-21` — cả `HeaderBar.tsx` và `ChatControls.tsx` tái sử dụng `useIsDesktop()` (có sẵn guard `typeof window.matchMedia !== "function"` và default `true` cho SSR).                                                                                                                                                                                                                                       |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                               | Bằng chứng                                                                                                                                                                         | Lý do                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | -------------- | ------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | RISK_DISMISSED | [MINOR] | `src/app/features/chat/components/hooks/useChatModals.ts:191-205`         | `[SRC]` `eslint.config.mjs:32-33`, `src/app/features/chat/components/hooks/useModelSelection.ts:68-71`, `src/app/features/chat/components/ChatApp.tsx:146-156`                     | Gán `messagesRef.current = messages` và `selectedConversationIdRef.current = selectedConversationId` trong thân hook khớp cấu hình `eslint.config.mjs:32-33` (chỉ bật `rules-of-hooks` và `exhaustive-deps`) và mẫu hiện hữu tại `useModelSelection.ts:68-71`, loại bỏ hoàn toàn race do React 19 deferred updater đồng thời giữ `confirmDeleteMessage` ổn định không phụ thuộc `messages`. |
| 2   | RISK_DISMISSED | [MINOR] | `src/app/features/layout/hooks/useIsDesktop.ts:8-21`                      | `[SRC]` `src/app/features/layout/hooks/useIsDesktop.ts:5-20`, `src/app/features/layout/components/HeaderBar.tsx:61`, `src/app/features/chat/components/ChatControls.tsx:135`       | Tái sử dụng `useIsDesktop()` cho cả `HeaderBar.tsx` và `ChatControls.tsx` giúp dùng chung truy vấn `(min-width: 768px)`, bảo vệ jsdom thiếu `matchMedia`, giữ tổng dòng `ChatControls.tsx` ở `~245L <= 500L` và không phát sinh file mới.                                                                                                                                                   |
| 3   | RISK_DISMISSED | [MINOR] | `src/app/features/chat/components/hooks/useChatStreamExecution.ts:77-128` | `[SRC]` `src/lib/features/chat/streamProtocolTypes.ts:50-58`, `src/app/features/chat/components/hooks/useChatMessageActions.ts:332`, `src/lib/config/theme-config.test.ts:437-465` | Biên dòng `useChatStreamExecution.ts` (`~343–346L / 350L`) và `useChatMessageActions.ts` (`346L / 350L`) sát trần `TC-13` nhưng đã có hard gate `npx vitest run src/lib/config/theme-config.test.ts` chạy ngay sau sửa và sau Prettier; toàn bộ ràng buộc không tách file sản phẩm (`0` `[NEW]` production files) và `CRITIC_REQUIRED no` đều giữ vững.                                     |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng                                                                                                                                                                                                                                                                                                                                | Chi tiết                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục)           | PASS    | `[CMD]` `node scripts/verify-plan.mjs` (exit 0)                                                                                                                                                                                                                                                                                           | Đủ 7/7 heading chuẩn, 60/60 `file:line` hợp lệ, 0 file sản phẩm `[NEW]` (giữ nguyên cấu trúc file theo yêu cầu User), `CRITIC_REQUIRED no`, Visual QA Gate đầy đủ (`scripts/visual-qa-runner.mjs` + `read_file` ảnh `.png` 4 biến thể).                                                                                                                                                             |
| S1: Cold-start & Build                   | PASS    | `[CMD]` `npm run type-check` (Audit Run 1 baseline exit 0), `[SRC]` `node_modules/@radix-ui/react-alert-dialog/dist/index.d.mts:23`, `src/lib/features/chat/streamProtocolTypes.ts:50-58`, `eslint.config.mjs:32-33`                                                                                                                      | Không còn lỗi kiểu `TS2322` (`onInteractOutside`), kiểu `CoreSendOptions.skipRestoreInput` khớp, không có lỗi ESLint hook rules.                                                                                                                                                                                                                                                                    |
| S2: Runner Lifecycle & Teardown          | PASS    | `[SRC]` `src/app/features/chat/components/hooks/useChatStreamExecution.ts:77-128`, `src/app/features/novelcrafter/hooks/useCodexAutoExtract.ts:34-116`, `src/app/features/novelcrafter/hooks/useChapterQuickCheck.ts:36-55`                                                                                                               | `rollbackPreStream` dọn đủ typewriter, `streamingAutoRouteRef` và stream buffers; `useCodexAutoExtract` và `useChapterQuickCheck` có abort guard và unmount cleanup đầy đủ.                                                                                                                                                                                                                         |
| S3: Database & Temporal Logic            | N/A     | `[SRC]` Plan §1.2                                                                                                                                                                                                                                                                                                                         | Không chạm Supabase schema, migrations, SQL hay RLS policies.                                                                                                                                                                                                                                                                                                                                       |
| S4: Cross-Task State Flow                | PASS    | `[SRC]` `src/app/features/chat/components/ChatApp.tsx:146-156`, `src/app/features/chat/components/hooks/useChatModals.ts:191-205`, `src/app/features/chat/components/hooks/useModelSelection.ts:132-160`, `[ADV]` Timeline React 19                                                                                                       | `useChatModals.ts` đọc snapshot đồng bộ từ `messagesRef.current` kèm guard `selectedConversationIdRef` + chống trùng `id`; `useModelSelection.ts` có `modelChangeSeqRef`; `handleContinue` có `skipRestoreInput: true`.                                                                                                                                                                             |
| S5: Security Boundary & 3-Tier Auth      | N/A     | `[SRC]` Plan §5.1                                                                                                                                                                                                                                                                                                                         | Không sửa API routes, `*.server.ts`, auth middleware/proxy hay `next.config.ts`.                                                                                                                                                                                                                                                                                                                    |
| S6: External Resilience & Serverless Cap | N/A     | `[SRC]` Plan §5.1                                                                                                                                                                                                                                                                                                                         | Không thay đổi provider AI, serverless `maxDuration` hay backend retry/timeout.                                                                                                                                                                                                                                                                                                                     |
| Domain: Vikini UI/A11y/i18n              | PASS    | `[SRC]` `node_modules/@radix-ui/react-alert-dialog/dist/index.mjs:71-74,124-138`, `src/app/features/layout/hooks/useIsDesktop.ts:8-21`, `src/components/ui/IconPicker.tsx:8`, `src/lib/config/theme-config.test.ts:327-465`, `[CMD]` `git grep` & `git diff HEAD -- src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx` | Đáp ứng `A6-04` (`AlertDialog` focus + `AlertDialogDescription`), `A7-02` (nguyên nhân lịch sử + 3 lỗi tĩnh Prompt Studio + hard-fail), `A6-05` (biên `A5-13`), `A6-12` (`useIsDesktop`), `A6-13` (3 tiền tố động + `_AssertTranslationsParity`), `A6-14` (0 callers `tokens.css`/`shimmer.css` + 10 `scrollbar-thin`), `A2-11` (`isTriggerChildDisabled` + `!effectiveDisabled && effectiveOpen`). |

#### 3. Adversarial Timelines & Commands Executed

**Adversarial Timelines (4 trục)**:

1. **Đồng thời (`A1-13` `useModelSelection.ts` & `A2-15` `useCodexAutoExtract.ts`)**:
   - Cơ chế: Đổi model liên tiếp `M1 -> M2` (req #1 chậm) rồi `M2 -> M3` (req #2 OK) với `modelChangeSeqRef`.
   - `T1`: Req #1 gán `seq = 1`, `previousModel = M1`, patch `M2`.
   - `T2`: Req #2 gán `seq = 2`, patch `M3`, server trả 200 OK.
   - `T3`: Req #1 reject; `seq === modelChangeSeqRef.current` (`1 !== 2`) sai nên bỏ qua rollback.
   - Kết cục: UI giữ `M3` -> **An toàn**.
2. **Khoảng trống check→use / React 19 Deferred Batching (`A1-13` `useChatModals.ts`)**:
   - Cơ chế: Xóa tin nhắn lạc quan với snapshot đồng bộ từ `messagesRef.current` và guard `selectedConversationIdRef`.
   - `T1`: User ở `conv-A` nhấn Xóa `m2` (index 1); đọc đồng bộ `removedIdx = 1`, `removedMsg = m2` từ `messagesRef.current`, sau đó gọi `setMessages(prev => prev.filter(...))` và `await fetch("/api/messages/m2", { method: "DELETE" })`.
   - `T2`: (a) `fetch` reject ngay trong cùng microtask khi vẫn ở `conv-A` -> `removedMsg` đã có giá trị, nhánh `catch` khôi phục `m2` tại index 1 (chống trùng `id`); (b) user đổi sang `conv-B` trước khi `fetch` fail -> `selectedConversationIdRef.current !== targetConvId`, bỏ qua rollback.
   - `T3`: `conv-A` khôi phục đúng `m2`; `conv-B` không bị rò tin nhắn của `conv-A`.
   - Kết cục: Không mất tin nhắn và không rò chéo hội thoại -> **An toàn**.
3. **Thất bại giữa chừng & dọn dẹp (`A1-10` `useChatStreamExecution.ts` + `A6-04` `confirm-dialog.tsx`)**:
   - Cơ chế: Lỗi pre-stream trên `handleContinue` (`skipRestoreInput: true`); `confirm({ variant: "danger" })` không có `description`.
   - `T1`: `coreSend` gặp HTTP 429 → `rollbackPreStream()` gọi `clearStreamBuffers(null, null, true)` (dừng typewriter, xóa `streamingAutoRouteRef`) và bỏ qua khôi phục `input`.
   - `T2`: `AlertDialogContent` mở → `onOpenAutoFocus` đặt focus vào `cancelBtnRef.current`, `<AlertDialogDescription className="sr-only">` đã mount.
   - `T3`: Trạng thái stream sạch, focus an toàn ở Cancel, 0 `DescriptionWarning`.
   - Kết cục: Tài nguyên và focus được bảo toàn -> **An toàn**.
4. **Môi trường serverless**: `N/A` — toàn bộ thay đổi Wave 3 nằm ở client-side UI/hooks/stores/CSS/i18n/tests.

**Commands Executed (Read-Only Allowlist)**:

- `node scripts/verify-plan.mjs docs/plans/2026-12-17-audit-wave-3-ui-ux-a11y-visual-qa.md` → exit `0` (`VERIFY_PLAN: PASS (0 failures, 0 warnings)`)

#### 4. Kết Luận

Toàn bộ lỗi `[MAJOR]` và góp ý `[MINOR]` qua 3 vòng thẩm định đã được giải quyết và đối chiếu bằng `[SRC]`/`[CMD]`/`[ADV]`; không còn lỗi `[BLOCKER]`/`[MAJOR]`, `CRITIC_REQUIRED no`. Kế hoạch đạt chuẩn để triển khai.

[PLAN_APPROVED]
