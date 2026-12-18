# Implementation Plan: Novelcrafter Studio — Đồng Bộ Ngữ Cảnh Động Trong Dấu `?` & Hover Tooltips Thống Nhất

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini])
- **Date**: 2026-12-16
- **Revision**: 2
- **Status**: Completed
- **Sensitive Surfaces**: Không chạm Database (`supabase/`, `*.sql`), không chạm Security/Auth/Server (`*.server.ts`, `src/app/api/**`, `src/proxy.ts`, `next.config.ts`), không chạm Governance (`.agents/**`, `.husky/**`, `AGENTS.md`), và không đổi `package.json`. Chỉ cập nhật logic thuần phía client (`src/lib/features/novelcrafter/helpTopics.ts`), component UI Novelcrafter (`src/app/features/novelcrafter/components/**`), co-located tests, và khóa dịch song ngữ (`src/lib/utils/translations/{vi,en}.ts`). (`CRITIC_REQUIRED no`).

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### 1.1 Mục Tiêu (Goal)

Triển khai 2 cải tiến UX gắn kết trong **Novelcrafter Studio** (`/novelcrafter` và `/novelcrafter/prompts`):

1. **Đồng bộ động (Dynamic Live Context — Phương án 2: Gọn nhẹ) bên trong dấu `?` (`NovelcrafterHelpButton.tsx` & `helpTopics.ts`)**:
   - Mở rộng kiểu `NovelcrafterHelpTopic` trong `src/lib/features/novelcrafter/helpTopics.ts` với trường tùy chọn `defaultPromptContext?: HelpPromptContext` (`{ actionKey, actionMode?, bibleTarget? }`) cho đúng **9 chủ đề trợ giúp thuộc hành động AI** (`draft_chapter`, `write_continue`, `feedback_ai`, `brainstorm`, `selection_bubble`, `bible_synopsis`, `bible_outline`, `chapter_beats_card`, `freeform_composer`).
   - Mở rộng `NovelcrafterHelpButton` và `NovelcrafterInlineHelpRow` trong `src/app/features/novelcrafter/components/NovelcrafterHelpButton.tsx` với prop tùy chọn `promptContext?: HelpPromptContext` để các bề mặt đa chế độ truyền ngữ cảnh thực đang chọn (căn cứ state có sẵn hoặc state mới khai báo tường minh tại Mục 6.2):
     - `ChapterAiToolMenus.tsx`: tab `feedback` dùng state sẵn có `feedbackMode` (`src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx:72`) truyền `feedback:${feedbackMode}`; tab `write` thêm state mới `previewWriteMode` (`"auto" | "guided" | "tone_shift"`, mặc định `"auto"`, cập nhật khi nhập `guidedDirection` hoặc hover/focus nút chế độ) truyền `write:${previewWriteMode}`.
     - `ChapterAiBrainstormMenu.tsx`: thêm state mới `previewCategory` (`NovelcrafterBrainstormCategory`, mặc định `"plot_twists"`, cập nhật khi hover/focus/click từng chip) truyền `brainstorm:${previewCategory}`.
     - `ChapterSelectionToolbar.tsx`: dùng prop sẵn có `quickEdit.open` (`src/app/features/novelcrafter/components/ChapterSelectionToolbar.tsx:25,39`) truyền `quickEdit.open ? "rewrite:custom" : "rewrite:rephrase"`.
     - `StoryBibleSectionCard.tsx`: dùng state sẵn có `rewriteOpen` (`src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx:59`) đổi động `actionMode` giữa `"generate"` và `"rewrite"` cho `bible_synopsis` và `bible_outline`.
     - `ChapterDraftBeatsCard.tsx`: thêm state mới `previewTarget` (`"scenes" | "chapter_summary"`, mặc định `"scenes"`, cập nhật theo focus/hover giữa cụm Phân cảnh và cụm Tóm tắt chương) kết hợp props sẵn có `scenes`/`summary` để chọn `bible:scenes` hoặc `bible:chapter_summary` với `actionMode` tương ứng.
     - `NovelcrafterAiComposer.tsx`: dùng biến sẵn có `isRewrite` (`src/app/features/novelcrafter/components/NovelcrafterAiComposer.tsx:63`) đổi động giữa `write:guided` và `rewrite:custom`.
   - Khi người dùng mở popover hoặc inline panel `?` của 1 trong 9 chủ đề trên, component con `HelpLiveContextBlock` (chỉ mount khi `open === true` để tránh đăng ký store thừa khi đóng) đọc real-time từ `usePromptStudioStore((s) => s.settings)` qua `resolvePromptSourceSummary(...)` và hiển thị gọn nhẹ theo **Phương án 2**:
     - Tiêu đề `Ngữ cảnh AI đọc` / `AI Read Context` kèm tên hành động đang xem nếu cần phân biệt chế độ.
     - Huy hiệu trạng thái `Mặc định` / `Đã tùy chỉnh` (`Default` / `Customized`), kèm huy hiệu `Chỉ dẫn riêng` / `Custom Prompt` khi `summary.hasCustomDirective === true`.
     - Một danh sách chip gọn duy nhất gộp `fixedInputs` (nhãn ngắn không kèm thẻ XML) + `storyBibleNodes` + `chapterContextNodes` (tái dùng `CONTEXT_NODE_SHORT_LABELS`). Nếu người dùng tắt hết mọi thẻ ngữ cảnh (và không có `fixedInputs`), hiển thị dòng trạng thái rỗng rõ ràng.
     - **KHÔNG** hiển thị Model, GEM hoặc Persona trong khối này.
   - Tinh chỉnh lại câu mô tả `ncHelpDraftChapterSummary` trong `src/lib/utils/translations/{vi,en}.ts` để loại bỏ danh sách ngữ cảnh bị hard-code (`"dựa trên Hồ sơ Truyện, tóm tắt và danh sách Phân cảnh"`), đảm bảo văn bản luôn nhất quán khi người dùng tắt bớt ngữ cảnh trong Prompt Studio.

2. **Hover Tooltips giải thích ngắn gọn thống nhất cho toàn bộ nút thao tác trong Novelcrafter**:
   - Tạo primitive dùng chung `NovelcrafterActionTooltip` kèm `NovelcrafterTooltipProvider` tại `src/app/features/novelcrafter/components/NovelcrafterActionTooltip.tsx` dựa trên `@radix-ui/react-tooltip`:
     - Dùng chung 1 `<NovelcrafterTooltipProvider delayDuration={150} skipDelayDuration={300}>` duy nhất ở gốc `NovelcrafterStudioApp.tsx` và `PromptStudioApp.tsx`.
     - Tự động phát hiện ngữ cảnh `NovelcrafterTooltipProviderContext`: khi component được render độc lập trong unit test (không bọc trong `NovelcrafterStudioApp`), tự bọc một `<TooltipPrimitive.Provider>` cục bộ để không bao giờ ném lỗi `Tooltip must be used within TooltipProvider`.
     - Dùng `TooltipPrimitive.Trigger asChild` (không tạo thêm DOM `<button>` hay wrapper element nào). Khi `content` không rỗng, luôn giữ **ổn định một cây `<TooltipPrimitive.Root>` duy nhất** dù `disabled` đổi `false <-> true` (dùng `open={disabled ? false : open}` và ẩn `Portal` khi `disabled`), không trả nhánh `if (disabled) return children` để không bao giờ unmount/remount `<PopoverTrigger>` hay làm rơi focus. Chỉ trả thẳng `children` khi `content` rỗng (tĩnh theo cấu hình).
   - Nâng cấp `PromptSourceTooltip.tsx` với prop tùy chọn `fallbackTooltip?: string`:
     - Khi `showPromptInspector === false` và không truyền `fallbackTooltip` (cấu hình tĩnh): trả về `children` nguyên trạng (bảo toàn 100% test `TC-P3-11` tại `src/app/features/novelcrafter/components/PromptSourceTooltip.test.tsx:101-127`).
     - Khi `showPromptInspector === false` và có `fallbackTooltip`: luôn render `<NovelcrafterActionTooltip content={fallbackTooltip} disabled={disabled} ...>` (giữ ổn định cây khi `disabled` toggle).
     - Khi `showPromptInspector === true`: luôn render duy nhất `<PromptSourceTooltipActive disabled={disabled} ...>` (giữ ổn định cây `<TooltipPrimitive.Root open={disabled ? false : open}>`, **0 trùng lặp tooltip**).
   - Sửa lỗi cấu trúc composition tại `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:280-297,314-331`: đưa `<PromptSourceTooltip>` vào bên trong `<Popover>` bọc trực tiếp `<PopoverTrigger asChild>` (thay vì bọc bên ngoài `<Popover>`) để Radix `Slot` chuyển tiếp ref và hover/focus handler thẳng xuống `<button>`, kèm test tích hợp không mock `PromptSourceTooltip` xác minh giữ nguyên DOM node và focus khi `disabled` toggle.
   - Phủ hover tooltip ngắn gọn song ngữ VI/EN cho toàn bộ các nút thao tác đang thiếu trên 24+ component Novelcrafter (nổi bật là 3 nút trên `StoryBibleSectionCard.tsx`, toolbar viết chương, menu AI, selection bubble, beats card, feedback gutter, inline diff bar, Codex workspace & detail, progressions, workshop chat, history pane/card, composer, outline board/detail, plot matrix & popover, top bar & menu, mobile utility bar, và Prompt Studio).
   - Giữ mọi file component UI chạm tới đều `<= 500` dòng sau Prettier bằng cách tách gọn 5 subcomponent có trách nhiệm đơn lẻ (`ChapterToolbarUtilityGroup.tsx`, `ChapterFeedbackCard.tsx`, `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, `OutlineDetailFooterActions.tsx`).

#### 1.2 Out of Scope (What We're NOT Doing)

- Không thay đổi cấu trúc database Supabase, không thêm migration SQL, không sửa `*.server.ts` hay `src/app/api/**`.
- Không hiển thị Model, GEM, hoặc Persona bên trong popover `?` (giữ đúng Phương án 2 gọn nhẹ đã chốt với User).
- Không thêm thư viện npm mới vào `package.json`.
- Không thay đổi logic dựng prompt XML (`promptBuilder.ts`), logic streaming AI, logic autosave, hay logic lưu trữ `promptStudioStore.ts`.
- Không sửa `src/components/ui/tooltip.tsx` dùng chung toàn app (giữ nguyên cho `Sidebar` và `VoiceButton` để tránh blast radius ngoài Novelcrafter).
- Không thêm nút `<button>` mới nào vào `<header>` của `NovelcrafterTopBar.tsx` (giữ đúng 5 controls theo `src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx:124`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Tài liệu / Skill đã đọc (`read_file`)                                         | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                                                                                                                                                                  |
| :---------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/rules/01-coding.md`                                                  | Cấm `any` và `console.log`; cập nhật co-located test `helpTopics.test.ts` cạnh `helpTopics.ts`; giữ mọi file UI chạm tới `<= 500` dòng sau Prettier bằng cách tách `ChapterToolbarUtilityGroup.tsx`, `ChapterFeedbackCard.tsx`, `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, `OutlineDetailFooterActions.tsx`; không tạo hook > 350L.                                        |
| `.agents/rules/02-quality.md`                                                 | Chạy lệnh verify PowerShell dùng `;`; tuân thủ Test Failure Triage (không hạ chuẩn test hiện có); bắt buộc chạy Playwright Visual QA Gate (`Desktop 1440px` + `Mobile 375px` × Dark/Light) và gọi `read_file` soi từng ảnh chụp.                                                                                                                                                    |
| `.agents/rules/03-ui.md`                                                      | Dùng 100% semantic tokens Vikini 3.0 (`--surface`, `--raised`, `--line`, `--text`, `--muted`, `--accent`, `--soft`, `--ring`), tối thiểu `text-xs` (`12px`), không `uppercase`, không `style={{}}`, không raw colors, dùng `min()` giới hạn rộng tooltip/popover.                                                                                                                   |
| `.agents/rules/04-bilingual.md` & `.agents/skills/add-translation/SKILL.md`   | Dùng duy nhất `useLanguage()` + `t("key")`; thêm khóa dịch đối xứng đồng thời trên `vi.ts` và `en.ts`; tuân thủ Fixed Bilingual UI Glossary (`Hồ sơ Truyện`, `Phân cảnh`, `Hủy`, `Ngữ cảnh`, `Prompt`, `Model`, `Gem`, `Persona`) và STE-lite microcopy.                                                                                                                            |
| `.agents/rules/05-plan-review.md` & `.agents/agents/reviewer/evidence-bar.md` | Khai báo đủ 10 mục, dẫn chứng `[SRC]`/`[URL]` thật trên codebase và `node_modules`, xác định `CRITIC_REQUIRED no`, bổ sung Wiring Probes, Negative Probes và bảng Risk gắn technical control cụ thể.                                                                                                                                                                                |
| `.agents/rules/06-writing-style.md`                                           | Viết kế hoạch rõ chủ thể, active voice, 1 câu 1 ý, không từ fluff, giữ nguyên tên symbol/path/CLI.                                                                                                                                                                                                                                                                                  |
| `.agents/skills/emil-design-eng/SKILL.md`                                     | Dùng chung `TooltipPrimitive.Provider` với `delayDuration={150}` và `skipDelayDuration={300}` kèm `data-[state=instant-open]:animate-none data-[state=instant-open]:duration-0` và `origin-(--radix-tooltip-content-transform-origin)` để rê nhanh qua toolbar không bị trễ animation; dùng native pointer handling của Radix để không kích hoạt tooltip giả trên thiết bị cảm ứng. |

---

### 3. Assumptions & Cross-Task Dependencies

#### 3.1 Assumptions (kèm dẫn chứng `[SRC]`)

1. **Hành vi `TooltipProvider`, `TooltipTrigger` và touch-safety của `@radix-ui/react-tooltip@1.2.8`**:
   - `[SRC] node_modules/@radix-ui/react-tooltip/dist/index.mjs:26-81`: `Tooltip` gọi `useTooltipProviderContext(TOOLTIP_NAME, props.__scopeTooltip)` nên sẽ ném lỗi nếu render mà không có `TooltipProvider` bao ngoài.
   - `[SRC] node_modules/@radix-ui/react-tooltip/dist/index.mjs:27-67`: `TooltipProvider` là một React Context provider chuẩn (quản lý `delayDuration`, `skipDelayDuration`, `isOpenDelayedRef`), hỗ trợ lồng cục bộ an toàn khi không có shared provider ở tổ tiên.
   - `[SRC] node_modules/@radix-ui/react-tooltip/dist/index.mjs:184-207`: `TooltipTrigger` tự bỏ qua `event.pointerType === "touch"` trong `onPointerMove`, tự đóng khi `onPointerDown` / `onClick`, và hỗ trợ mở khi focus bàn phím (`!isPointerDownRef.current`).
2. **Hành vi ghép props & bảo toàn `aria-describedby` của `@radix-ui/react-slot@1.2.4`**:
   - `[SRC] node_modules/@radix-ui/react-slot/dist/index.mjs:75-98`: `mergeProps(slotProps, childProps)` sao chép `{ ...childProps }` vào `overrideProps`, ghép chuỗi event handlers (`^on[A-Z]`), rồi trả `{ ...slotProps, ...overrideProps }`. Nhờ vậy:
     - `TooltipPrimitive.Trigger asChild` KHÔNG chèn thêm phần tử DOM nào.
     - Thuộc tính `aria-describedby={aiSummaryId}` trên nút Cài đặt AI (`src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx:237`) và `aria-describedby={descId}` trên nút Empty State (`src/app/features/novelcrafter/components/ChapterEmptyStateActions.tsx:77`) được giữ nguyên khi tooltip đóng (`slotProps["aria-describedby"]` là `undefined`).
3. **Đồng bộ real-time và đa tab của `usePromptStudioStore`**:
   - `[SRC] src/lib/features/novelcrafter/promptStudioStore.ts:83-149,163-178`: Zustand v5 store lưu `settings` và đồng bộ qua `focus` + `storage` event.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:71` và `[SRC] src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx:58`: cả hai trang gốc đã đăng ký `subscribePromptStudioWindowSync()`.
   - `[SRC] src/lib/features/novelcrafter/promptSourceSummary.ts:83-139`: hàm thuần `resolvePromptSourceSummary(actionKey, settings, { actionMode, bibleTarget })` đã có sẵn và trả đủ `fixedInputs`, `storyBibleNodes`, `chapterContextNodes`, `isCustomized`, `hasCustomDirective`.
   - `[SRC] src/app/features/novelcrafter/components/prompt-studio/promptStudioLabels.ts:20-58,129-141`: `PROMPT_ACTION_LABELS` và `CONTEXT_NODE_SHORT_LABELS` đã có sẵn đầy đủ cho 37 hành động và 11 context nodes.
4. **Root `TooltipPrimitive.Provider` đã có sẵn tại 2 trang Novelcrafter**:
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:450,712` và `[SRC] src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx:92,179`: đều bọc `<TooltipPrimitive.Provider delayDuration={150}>`. Thay bằng `<NovelcrafterTooltipProvider delayDuration={150}>` giữ nguyên cấu trúc 1 Provider duy nhất toàn cây.
5. **Lỗi composition hiện có tại `ChapterAiToolbar.tsx` cần sửa gọn**:
   - `[SRC] src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:192-211,280-297,314-331`: `PromptSourceTooltip` hiện đang bọc bên ngoài `withMenu(...)` (trả về `<Popover>...</Popover>` thay vì DOM trigger), nên khi `showPromptInspector === true` hoặc có `fallbackTooltip`, `TooltipTrigger asChild` sẽ không gắn được lên `<button>`. Đưa `PromptSourceTooltip` vào trong `withMenu` để bọc trực tiếp `<PopoverTrigger asChild>` giải quyết tận gốc.
6. **Ngưỡng kích thước file hiện tại & ràng buộc test hiện hữu**:
   - `[SRC] src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:1-546` (`546` dòng — tách `CodexChipEditor.tsx` từ `lines 41-117` và `CodexRelationsSection.tsx` từ `lines 377-465` + state/handler `relTargetId`/`relLabel`/`handleAddRelation` để đưa xuống `~395–415` dòng, dư `>= 85` dòng dưới trần `500L` sau Prettier).
   - `[SRC] src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx:1-476` (`476` dòng — tách `ChapterFeedbackCard.tsx` để giảm xuống `~260` dòng `<= 500`).
   - `[SRC] src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:1-475` (`475` dòng — tách `ChapterToolbarUtilityGroup.tsx` để giảm xuống `~410` dòng `<= 500`).
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx:1-434` (`434` dòng — tách `OutlineDetailFooterActions.tsx` từ `lines 392-431` để giữ `~405–420` dòng, dư `>= 80` dòng dưới trần `500L` sau Prettier).
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx:107-109,124`: kiểm tra `toHaveAccessibleDescription(...)` trên nút Cài đặt AI và đếm đúng `5` phần tử `button, a, input` trong `<header>`.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterA11yNames.test.tsx:78-81,97-100,114-117`: kiểm tra `aria-label` giữ nguyên trên nút Cài đặt AI, nút Mở rộng/Thu gọn tất cả và nút Đẩy sang Phân cảnh Chương.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:100`: đếm chính xác `2` `<button>` khi `chapters={[]}`.
   - `[SRC] src/app/features/novelcrafter/components/PromptSourceTooltip.test.tsx:101-127`: `TC-P3-11` render `<PromptSourceTooltip actionKey="write:auto">` không có Provider và không có `fallbackTooltip`, kỳ vọng không tạo tooltip.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx:36`: popover `?` phải có `0` thẻ heading `h1`–`h6`.
   - `[SRC] src/lib/config/theme-config.test.ts:437,547-548`: `TC-13` kiểm tra mọi hook `<= 350` dòng và không dùng `bg-(--soft)` làm hover class.
   - `[SRC] eslint.config.mjs:91,119-144`: cưỡng chế `curly: ["warn", "multi-line"]`, `vikini-design/no-raw-tailwind-colors`, `vikini-design/no-legacy-tokens`, `vikini-design/no-sub-12px-text`, `vikini-design/no-uppercase`.

#### 3.2 Cross-Task Dependencies

- Phụ thuộc trực tiếp vào `helpTopics.ts`, `NovelcrafterHelpButton.tsx` (Phase 5 đã hoàn tất), `promptSourceSummary.ts`, `promptStudioStore.ts`, và `PromptSourceTooltip.tsx`.
- Không chặn hoặc xung đột với các module bên ngoài `novelcrafter` (`chat`, `images`, `sidebar`).

---

### 4. Bảng Verified Versions

| Thư viện / Công cụ        | Phiên bản trong `package.json` (`[SRC]`)      | Xác minh 2026 & Lưu ý kỹ thuật (`[URL]` / `[SRC]`)                                                                                                                                                                                                       |
| :------------------------ | :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@radix-ui/react-tooltip` | `^1.2.8` (`package.json:54`)                  | Tương thích React 19; `asChild` dùng `@radix-ui/react-slot` không thêm DOM node; yêu cầu `TooltipProvider` bao ngoài (`node_modules/@radix-ui/react-tooltip/dist/index.mjs:81`); `https://www.radix-ui.com/primitives/docs/components/tooltip`.          |
| `@radix-ui/react-popover` | `^1.1.15` (`package.json:49`)                 | Tương thích React 19; `PopoverTrigger asChild` ghép ref/event sạch với `TooltipTrigger asChild` qua `Slot` (`node_modules/@radix-ui/react-slot/dist/index.mjs:75-98`).                                                                                   |
| `zustand`                 | `^5.0.9` (`package.json:89`)                  | React 19 strict reference equality (`===`): chọn trực tiếp `usePromptStudioStore((s) => s.settings)` rồi tính `resolvePromptSourceSummary(...)` trong `useMemo` để tránh infinite re-render (`https://zustand.docs.pmnd.rs/migrations/migrating-to-v5`). |
| `next` / `react`          | `^16.5.1` / `^19.2.3` (`package.json:73,78`)  | Component chứa `Tooltip`/`Popover` và Zustand hook chạy ở Client Component (`"use client"`).                                                                                                                                                             |
| `lucide-react`            | `^0.562.0` (`package.json:71`)                | Đủ toàn bộ icon hiện hành; không thêm SVG thủ công.                                                                                                                                                                                                      |
| `vitest` / `playwright`   | `^4.1.12` / `^1.62.1` (`package.json:95,126`) | Chạy co-located unit tests và Visual QA Gate (`scripts/visual-qa-runner.mjs`).                                                                                                                                                                           |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### `[NEW]` (7 files)

- `src/app/features/novelcrafter/components/NovelcrafterActionTooltip.tsx` — Primitive tooltip hành động dùng chung (giữ ổn định cây `<TooltipPrimitive.Root>` khi `disabled` toggle) + `NovelcrafterTooltipProvider` có context fallback an toàn cho standalone unit test.
- `src/app/features/novelcrafter/components/NovelcrafterActionTooltip.test.tsx` — Unit tests & Negative Probes cho `NovelcrafterActionTooltip` (render standalone không có Provider, `asChild` 0 DOM thừa, tree-stability khi `disabled` toggle, `content=""` bail-out, shared provider).
- `src/app/features/novelcrafter/components/ChapterToolbarUtilityGroup.tsx` — Tách cụm nút tiện ích trên `ChapterAiToolbar` kèm hover tooltip để giữ `ChapterAiToolbar.tsx <= 420` dòng.
- `src/app/features/novelcrafter/components/ChapterFeedbackCard.tsx` — Tách card nhận xét từ `ChapterFeedbackGutter` kèm hover tooltip để giữ cả hai file `<= 300` dòng.
- `src/app/features/novelcrafter/components/CodexChipEditor.tsx` — Tách component `CodexChipEditor` (`src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:41-117`) kèm tooltip nút `+`.
- `src/app/features/novelcrafter/components/CodexRelationsSection.tsx` — Tách khối Quan hệ liên kết 1-hop (`src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:146-170,377-465`) kèm tooltip nút mắt/liên kết/xóa để hạ `CodexEntryDetailPanel.tsx` xuống `~395–415` dòng sau Prettier.
- `src/app/features/novelcrafter/components/OutlineDetailFooterActions.tsx` — Tách cụm nút hành động chân bảng chi tiết chương (`src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx:392-431`) kèm `PromptSourceTooltip` và `NovelcrafterActionTooltip` để giữ `NovelcrafterOutlineDetailPanel.tsx <= 430` dòng sau Prettier.

#### `[MODIFY]` (42 files)

- `src/lib/features/novelcrafter/helpTopics.ts` — Thêm `HelpPromptContext` interface và `defaultPromptContext` cho 9 chủ đề AI; mở rộng `validateHelpTopicsCatalog` kiểm tra tính hợp lệ của `defaultPromptContext.actionKey` qua `isPromptActionKey`.
- `src/lib/features/novelcrafter/helpTopics.test.ts` — Bổ sung test xác nhận đủ 9 AI topic có `defaultPromptContext` hợp lệ + Negative Probe bắt `actionKey` không hợp lệ.
- `src/app/features/novelcrafter/components/NovelcrafterHelpButton.tsx` — Thêm prop `promptContext?: HelpPromptContext` cho `NovelcrafterHelpButton` và `NovelcrafterInlineHelpRow`; bổ sung `HelpLiveContextBlock` đọc live `usePromptStudioStore((s) => s.settings)` theo Phương án 2 gọn nhẹ.
- `src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx` — Bổ sung test live update khi đổi `usePromptStudioStore`, đổi `promptContext`, tắt hết ngữ cảnh, bật `hasCustomDirective`, và đảm bảo không hiển thị Model/GEM/Persona.
- `src/app/features/novelcrafter/components/PromptSourceTooltip.tsx` — Thêm prop `fallbackTooltip?: string`, giữ ổn định cây `<TooltipPrimitive.Root>` khi `disabled` toggle ở cả 2 chế độ (`NovelcrafterActionTooltip` khi `showPromptInspector === false` và `PromptSourceTooltipActive` khi `true`), chỉ trả `children` khi `!showPromptInspector && !fallbackTooltip?.trim()`.
- `src/app/features/novelcrafter/components/PromptSourceTooltip.test.tsx` — Bổ sung test `fallbackTooltip` khi `showPromptInspector=false`, 0 double tooltip khi `showPromptInspector=true`, test tích hợp thật với `ChapterAiToolbar` (không mock `PromptSourceTooltip`) xác minh không unmount `<PopoverTrigger>` và không mất focus khi `disabled` toggle, giữ nguyên `TC-P3-11`.
- `src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx` — Giữ nguyên các test hiện có và xác nhận tương thích hoàn toàn với `ChapterToolbarUtilityGroup`.
- `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx` — Đổi `<TooltipPrimitive.Provider delayDuration={150}>` sang `<NovelcrafterTooltipProvider delayDuration={150}>`.
- `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx` — Đổi `<TooltipPrimitive.Provider delayDuration={150}>` sang `<NovelcrafterTooltipProvider delayDuration={150}>`.
- `src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx` — Truyền dynamic `promptContext` vào `NovelcrafterHelpButton`; bọc nút `Hiển thị cho AI`/`Ẩn khỏi AI` bằng `NovelcrafterActionTooltip`; truyền `fallbackTooltip` cho các nút AI `Tạo mới`/`Tạo Dàn Ý Truyện`/`Viết lại`/`Chạy`.
- `src/app/features/novelcrafter/components/StoryBibleStructuredCards.tsx` — Bọc hover tooltip cho `+ Thêm Hồi`, `+ Thêm Chương`, `Đẩy sang Phân cảnh Chương`, `Xóa`.
- `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx` — Dùng `ChapterToolbarUtilityGroup`, sửa `withMenu` để `PromptSourceTooltip` bọc trực tiếp `<PopoverTrigger asChild>`, truyền `fallbackTooltip` cho toàn bộ nút AI, bọc `NovelcrafterActionTooltip` cho `Quick Check`, mũi tên menu `Viết tiếp`, `Bảng nhận xét`, `Dừng`, và gỡ `title` trùng lặp.
- `src/app/features/novelcrafter/components/ChapterFormatMenu.tsx` — Bọc `DropdownMenuTrigger` trong `NovelcrafterActionTooltip`.
- `src/app/features/novelcrafter/components/ManuscriptTypographyMenu.tsx` — Bọc `PopoverTrigger` trong `NovelcrafterActionTooltip`, gỡ `title` gốc.
- `src/app/features/novelcrafter/components/WritingGoalSprintPopover.tsx` — Bọc `PopoverTrigger` trong `NovelcrafterActionTooltip`.
- `src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx` — Thêm state `previewWriteMode` cho tab `write`, dùng `feedbackMode` sẵn có cho tab `feedback` để truyền dynamic `promptContext`; truyền `fallbackTooltip` cho toàn bộ nút `PromptSourceTooltip`.
- `src/app/features/novelcrafter/components/ChapterAiBrainstormMenu.tsx` — Thêm state `previewCategory` cập nhật khi hover/focus/click từng chip để truyền dynamic `promptContext`; truyền `fallbackTooltip` cho các chip gợi ý.
- `src/app/features/novelcrafter/components/ChapterEmptyStateActions.tsx` — Truyền `fallbackTooltip={desc}` cho `PromptSourceTooltip`, gỡ `title={desc}` (giữ `aria-describedby`).
- `src/app/features/novelcrafter/components/ChapterSelectionToolbar.tsx` — Dùng `quickEdit.open` sẵn có để truyền dynamic `promptContext` (`rewrite:custom` / `rewrite:rephrase`) vào `NovelcrafterHelpButton`; bọc trigger `Viết lại`/`Miêu tả` bằng `NovelcrafterActionTooltip`; truyền `fallbackTooltip` cho toàn bộ nút & mục `PromptSourceTooltip`.
- `src/app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx` — Thêm state `previewTarget` (`"scenes" | "chapter_summary"`) kết hợp `scenes`/`summary` để truyền dynamic `promptContext` vào `NovelcrafterHelpButton`; bọc nút `Đóng` bằng `NovelcrafterActionTooltip`; truyền `fallbackTooltip` cho `Tóm tắt chương`, `Tạo phân cảnh`, `Viết lại phân cảnh`.
- `src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx` — Dùng `ChapterFeedbackCard`; bọc `NovelcrafterActionTooltip` cho các nút header (`Mở`, `Đã xử lý`, `Trước`, `Sau`, `Thêm`, `Đóng`).
- `src/app/features/novelcrafter/components/InlineAiDiffBar.tsx` — Bọc `NovelcrafterActionTooltip` cho `Dừng`, `Chấp nhận`, `Hủy`, `Thử lại`, `Ngắn hơn`, `Dài hơn`.
- `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx` — Bọc `NovelcrafterActionTooltip` cho `Quét bản thảo tạo Codex` và `Thêm thẻ Codex`.
- `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx` — Dùng `CodexChipEditor` và `CodexRelationsSection` (giữ `<= 420` dòng sau Prettier); bọc `NovelcrafterActionTooltip` cho các nút header (`Hiển thị AI`, `Luôn đưa vào AI`, `Xóa`, `Đóng`), nút con mắt `description`/`appearance` (+ bổ sung `aria-label`), nút khóa/mở `Bí mật riêng tư`, và nút nhảy chương.
- `src/app/features/novelcrafter/components/CodexProgressionsSection.tsx` — Bọc `NovelcrafterActionTooltip` cho nút `Xóa mốc` và `Thêm mốc diễn tiến`.
- `src/app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.tsx` — Bọc `NovelcrafterActionTooltip` cho `Xóa chat`, 3 nút dưới câu trả lời (`Codex`, `Phân cảnh`, `Chèn bản thảo`), 4 chip ngữ cảnh Workshop, nút `Gửi` và `Dừng`.
- `src/app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx` — Bọc `NovelcrafterActionTooltip` cho nút lọc theo chương, `Mở rộng`/`Thu gọn tất cả`, và `Xóa tất cả`.
- `src/app/features/novelcrafter/components/NovelcrafterHistoryCardItem.tsx` — Bọc `NovelcrafterActionTooltip` cho `Xóa thẻ`, các nút chèn 3 mở đầu, `Áp dụng vào Hồ sơ`, `Chèn cuối chương`, `Thay đoạn đang chọn`, và `Sao chép`.
- `src/app/features/novelcrafter/components/NovelcrafterAiComposer.tsx` — Truyền dynamic `promptContext` (`isRewrite ? "rewrite:custom" : "write:guided"`); bọc nút nguồn GEM/Persona, nút Model, nút `Dừng` bằng `NovelcrafterActionTooltip` và nút `Gửi`/`Viết lại` bằng `PromptSourceTooltip` kèm `fallbackTooltip`.
- `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx` — Bọc `NovelcrafterActionTooltip` cho `Thêm chương` và các tay cầm kéo thả Hồi/Chương (`asChild` không tạo thêm button).
- `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx` — Dùng `OutlineDetailFooterActions` (giữ `<= 430` dòng sau Prettier); bọc `NovelcrafterActionTooltip` cho `Đóng`, tay cầm kéo Phân cảnh, `Xóa cảnh`, `Thêm cảnh`; bọc `Chỉnh bằng AI` (`bible:scenes`) bằng `PromptSourceTooltip` kèm `fallbackTooltip`.
- `src/app/features/novelcrafter/components/NovelcrafterPlotMatrixView.tsx` — Bọc `NovelcrafterActionTooltip` cho 3 nút chuyển cột (`Nhân vật`/`POV`/`Tuyến truyện phụ`) và 2 nút chuyển hàng (`Theo chương`/`Theo phân cảnh`).
- `src/app/features/novelcrafter/components/PlotMatrixCellPopover.tsx` — Bọc `NovelcrafterActionTooltip` cho nút `Đóng` và `Mở chương`.
- `src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx` — Bọc `NovelcrafterActionTooltip` (`asChild`) cho nút mở danh sách truyện (mobile), `Cột trái`, `Thử lưu lại`, `Cài đặt AI` (`content={aiSummary}` giữ nguyên thông tin Master GEM/Persona đang chọn từ `src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx:100-102`, gỡ `title={aiSummary}`, giữ `aria-describedby={aiSummaryId}` + `aria-label`), và `Cột phải`.
- `src/app/features/novelcrafter/components/NovelcrafterTopBarMenu.tsx` — Bọc `DropdownMenuTrigger` trong `NovelcrafterActionTooltip` (gỡ `title`).
- `src/app/features/novelcrafter/components/NovelcrafterMobileUtilityBar.tsx` — Bọc `NovelcrafterActionTooltip` cho `Phân cảnh`, `Bản lưu`, `Tìm & Thay thế`, `Tập trung`.
- `src/app/features/novelcrafter/components/prompt-studio/PromptStudioActionEditor.tsx` — Bọc `NovelcrafterActionTooltip` cho `Khôi phục` và `Lưu`.
- `src/app/features/novelcrafter/components/prompt-studio/PromptStudioTestRunPanel.tsx` — Bọc `NovelcrafterActionTooltip` cho `Chạy thử` và `Dừng`.
- `src/app/features/novelcrafter/components/prompt-studio/PromptStudioPresetBar.tsx` — Bọc `NovelcrafterActionTooltip` cho nút menu Preset và nút `Lưu bộ mẫu` (gỡ `title`).
- `src/app/features/novelcrafter/components/prompt-studio/PromptStudioXmlPreview.tsx` — Bọc `NovelcrafterActionTooltip` cho nút `Sao chép XML` (gỡ `title`).
- `src/lib/utils/translations/vi.ts` — Tinh chỉnh `ncHelpDraftChapterSummary`, thêm khóa nhãn khối ngữ cảnh động (`ncHelpLiveContext*`, `ncHelpFixedShort*`) và bộ khóa tooltip hành động (`ncTip*`) tiếng Việt.
- `src/lib/utils/translations/en.ts` — Tinh chỉnh `ncHelpDraftChapterSummary`, thêm khóa nhãn khối ngữ cảnh động (`ncHelpLiveContext*`, `ncHelpFixedShort*`) và bộ khóa tooltip hành động (`ncTip*`) tiếng Anh đối xứng 100%.
- `docs/CHANGELOG.md` — Ghi nhận bản cập nhật sau khi hoàn tất triển khai.

#### `[DELETE]`

- Không xóa file nào.

---

### 6. Caller-First Design Sketch

#### 6.1 Domain Model (`src/lib/features/novelcrafter/helpTopics.ts`)

```ts
export interface HelpPromptContext {
  readonly actionKey: NovelcrafterPromptActionKey;
  readonly actionMode?: NovelcrafterActionMode;
  readonly bibleTarget?: NovelcrafterBibleTarget;
}

export interface NovelcrafterHelpTopic {
  readonly id: NovelcrafterHelpTopicId;
  readonly group: NovelcrafterHelpTopicGroup;
  readonly titleKey: TranslationKey;
  readonly summaryKey: TranslationKey;
  readonly howToUseKey: TranslationKey;
  readonly shortcut?: string;
  readonly defaultPromptContext?: HelpPromptContext;
}
```

Ánh xạ `defaultPromptContext` cho đúng 9 AI topics:

- `draft_chapter` ➔ `{ actionKey: "bible:draft", actionMode: "generate", bibleTarget: "draft" }`
- `write_continue` ➔ `{ actionKey: "write:auto" }`
- `feedback_ai` ➔ `{ actionKey: "feedback:developmental" }`
- `brainstorm` ➔ `{ actionKey: "brainstorm:plot_twists" }`
- `selection_bubble` ➔ `{ actionKey: "rewrite:rephrase" }`
- `bible_synopsis` ➔ `{ actionKey: "bible:synopsis", actionMode: "generate", bibleTarget: "synopsis" }`
- `bible_outline` ➔ `{ actionKey: "bible:outline", actionMode: "generate", bibleTarget: "outline" }`
- `chapter_beats_card` ➔ `{ actionKey: "bible:scenes", actionMode: "generate", bibleTarget: "scenes" }`
- `freeform_composer` ➔ `{ actionKey: "write:guided" }`

#### 6.2 Dynamic Live Context trong `NovelcrafterHelpButton.tsx`

```tsx
export interface NovelcrafterHelpButtonProps {
  topicId: NovelcrafterHelpTopicId;
  promptContext?: HelpPromptContext;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  size?: "sm" | "md";
  preserveFocus?: boolean;
  className?: string;
}

export interface NovelcrafterInlineHelpRowProps {
  topicId: NovelcrafterHelpTopicId;
  promptContext?: HelpPromptContext;
  label?: React.ReactNode;
  size?: "sm" | "md";
  preserveFocus?: boolean;
  className?: string;
}
```

- `const effectivePromptContext = promptContext ?? topic.defaultPromptContext;`
- Bên trong `HelpTopicBody` (chỉ mount khi popover/panel đang mở): nếu `effectivePromptContext` tồn tại, render `<HelpLiveContextBlock promptContext={effectivePromptContext} />`:
  - Subscribe `const settings = usePromptStudioStore((s) => s.settings);`
  - `useMemo(() => resolvePromptSourceSummary(promptContext.actionKey, settings, { actionMode: promptContext.actionMode, bibleTarget: promptContext.bibleTarget }), [promptContext, settings])`
  - Render thẻ gọn `data-testid="nc-help-live-context"` (dùng `<div>`/`<p>`/`<span>`, **0 thẻ `h1`–`h6`**):
    - Hàng tiêu đề: `t("ncHelpLiveContextHeading")` + tên chế độ ngắn (`t(PROMPT_ACTION_LABELS[summary.actionKey])`) + huy hiệu `Mặc định` / `Đã tùy chỉnh` + huy hiệu `Chỉ dẫn riêng` (khi `summary.hasCustomDirective`).
    - Danh sách chip gộp (`fixedInputs` dùng `FIXED_INPUT_SHORT_LABELS` + `storyBibleNodes` + `chapterContextNodes` dùng `CONTEXT_NODE_SHORT_LABELS`); nếu tổng = 0, hiển thị `<p data-testid="nc-help-live-context-empty">{t("ncHelpLiveContextEmpty")}</p>`.

**Bảng ánh xạ state thực cho `promptContext` trên 9 chủ đề AI**:

| `topicId`            | Component gắn `?`                                      | Nguồn state (`[SRC]` hoặc state mới khai báo)                                                                                                                                           | Giá trị `promptContext` truyền vào                                                                                                                                                                                                                                             |
| :------------------- | :----------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft_chapter`      | `ChapterAiToolbar.tsx`, `ChapterEmptyStateActions.tsx` | Tĩnh (dùng `defaultPromptContext`)                                                                                                                                                      | `{ actionKey: "bible:draft", actionMode: "generate", bibleTarget: "draft" }`                                                                                                                                                                                                   |
| `write_continue`     | `ChapterAiToolMenus.tsx`                               | **State mới**: `const [previewWriteMode, setPreviewWriteMode] = useState<"auto" \| "guided" \| "tone_shift">("auto")` (cập nhật khi gõ `guidedDirection` hoặc hover/focus từng chế độ)  | `{ actionKey: \`write:${previewWriteMode}\` }`                                                                                                                                                                                                                                 |
| `feedback_ai`        | `ChapterAiToolMenus.tsx`, `ChapterFeedbackGutter.tsx`  | **State có sẵn** `feedbackMode` (`src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx:72`); ở `ChapterFeedbackGutter` dùng `defaultPromptContext`                           | `{ actionKey: \`feedback:${feedbackMode}\` }`                                                                                                                                                                                                                                  |
| `brainstorm`         | `ChapterAiBrainstormMenu.tsx`                          | **State mới**: `const [previewCategory, setPreviewCategory] = useState<NovelcrafterBrainstormCategory>("plot_twists")` (cập nhật khi `onMouseEnter`/`onFocus`/`onClick` từng chip)      | `{ actionKey: \`brainstorm:${previewCategory}\` }`                                                                                                                                                                                                                             |
| `selection_bubble`   | `ChapterSelectionToolbar.tsx`                          | **Prop có sẵn** `quickEdit.open` (`src/app/features/novelcrafter/components/ChapterSelectionToolbar.tsx:25,39`)                                                                         | `{ actionKey: quickEdit.open ? "rewrite:custom" : "rewrite:rephrase" }`                                                                                                                                                                                                        |
| `bible_synopsis`     | `StoryBibleSectionCard.tsx`                            | **State có sẵn** `rewriteOpen` (`src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx:59`)                                                                                | `{ actionKey: "bible:synopsis", actionMode: rewriteOpen ? "rewrite" : "generate", bibleTarget: "synopsis" }`                                                                                                                                                                   |
| `bible_outline`      | `StoryBibleSectionCard.tsx`                            | **State có sẵn** `rewriteOpen` (`src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx:59`)                                                                                | `{ actionKey: "bible:outline", actionMode: rewriteOpen ? "rewrite" : "generate", bibleTarget: "outline" }`                                                                                                                                                                     |
| `chapter_beats_card` | `ChapterDraftBeatsCard.tsx`                            | **State mới**: `const [previewTarget, setPreviewTarget] = useState<"scenes" \| "chapter_summary">("scenes")` (đổi theo focus/hover giữa Phân cảnh & Tóm tắt) + props `scenes`/`summary` | `previewTarget === "chapter_summary" ? { actionKey: "bible:chapter_summary", actionMode: summary.trim() ? "rewrite" : "generate", bibleTarget: "chapter_summary" } : { actionKey: "bible:scenes", actionMode: scenes.trim() ? "rewrite" : "generate", bibleTarget: "scenes" }` |
| `freeform_composer`  | `NovelcrafterAiComposer.tsx`                           | **Biến dẫn xuất có sẵn** `isRewrite` (`src/app/features/novelcrafter/components/NovelcrafterAiComposer.tsx:63`)                                                                         | `{ actionKey: isRewrite ? "rewrite:custom" : "write:guided" }`                                                                                                                                                                                                                 |

#### 6.3 Shared Tooltip Primitive & `PromptSourceTooltip` Composition (Tree-Stable Khi `disabled` Toggle)

```tsx
// NovelcrafterActionTooltip.tsx
export function NovelcrafterTooltipProvider({
  delayDuration = 150,
  skipDelayDuration = 300,
  children,
}: NovelcrafterTooltipProviderProps): React.ReactElement;

export function useHasNovelcrafterTooltipProvider(): boolean;

export function NovelcrafterActionTooltip({
  content,
  children,
  side = "top",
  align = "center",
  sideOffset = 6,
  disabled = false,
}: NovelcrafterActionTooltipProps): React.ReactElement {
  // Chỉ bail-out sớm theo cấu hình tĩnh `!content?.trim()`; KHÔNG bail-out theo `disabled`
  // để giữ ổn định cùng một cây `<TooltipPrimitive.Root>` (không unmount/remount `<PopoverTrigger>`).
  const [open, setOpen] = useState(false);
  if (disabled && open) {
    setOpen(false);
  }
  const effectiveOpen = disabled ? false : open;
  // Luôn render `<TooltipPrimitive.Root open={effectiveOpen} onOpenChange={(next) => setOpen(disabled ? false : next)}>`
  // với `<TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>`
  // và `{!disabled && <TooltipPrimitive.Portal><TooltipPrimitive.Content ...>{content}</TooltipPrimitive.Content></TooltipPrimitive.Portal>}`.
}
```

```tsx
// PromptSourceTooltip.tsx
export interface PromptSourceTooltipProps {
  actionKey: NovelcrafterPromptActionKey;
  actionMode?: NovelcrafterActionMode;
  bibleTarget?: NovelcrafterBibleTarget;
  fallbackTooltip?: string;
  children: React.ReactElement;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  disabled?: boolean;
}
```

Luồng quyết định trong `PromptSourceTooltip` (bảo toàn ổn định cây DOM/ref khi `disabled` toggle):

1. `showPromptInspector === false`:
   - Nếu `!fallbackTooltip || !fallbackTooltip.trim()` (tĩnh theo callsite) ➔ trả về `children` nguyên trạng (bảo toàn 100% `TC-P3-11`).
   - Nếu `fallbackTooltip.trim()` có giá trị ➔ **luôn** render `<NovelcrafterActionTooltip content={fallbackTooltip} side={side} align={align} disabled={disabled}>{children}</NovelcrafterActionTooltip>` (không đổi loại component khi `disabled` chuyển `false <-> true`).
2. `showPromptInspector === true`:
   - **Luôn** render `<PromptSourceTooltipActive ... disabled={disabled}>{children}</PromptSourceTooltipActive>` (bên trong giữ nguyên `<TooltipPrimitive.Root open={disabled ? false : open} onOpenChange={(next) => setOpen(disabled ? false : next)}>`, chặn `onMouseEnter`/`onFocus` khi `disabled`, và chỉ mount `<TooltipPrimitive.Portal>` khi `!disabled && open`; nếu `!useHasNovelcrafterTooltipProvider()`, tự bọc `TooltipPrimitive.Provider` cục bộ).

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Khóa dịch song ngữ VI/EN**: Cập nhật `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`: trung tính hóa `ncHelpDraftChapterSummary`, thêm khóa `ncHelpLiveContextHeading`, `ncHelpLiveContextEmpty`, 4 khóa `ncHelpFixedShort*`, và bộ khóa tooltip hành động `ncTip*` (ngắn gọn, 1 ý, active voice theo STE-lite và Fixed Bilingual UI Glossary).
- [ ] **Bước 2 — Mở rộng `helpTopics.ts` & test co-located**: Thêm `HelpPromptContext`, gắn `defaultPromptContext` cho 9 AI topics, kiểm định `isPromptActionKey` trong `validateHelpTopicsCatalog`, và cập nhật `src/lib/features/novelcrafter/helpTopics.test.ts`.
- [ ] **Bước 3 — Xây dựng `NovelcrafterActionTooltip.tsx` & test**: Tạo `NovelcrafterActionTooltip.tsx` (kèm `NovelcrafterTooltipProvider` và `useHasNovelcrafterTooltipProvider`) và viết `NovelcrafterActionTooltip.test.tsx`; chuyển `NovelcrafterStudioApp.tsx` và `PromptStudioApp.tsx` sang dùng `NovelcrafterTooltipProvider`.
- [ ] **Bước 4 — Nâng cấp `PromptSourceTooltip.tsx` & test**: Thêm `fallbackTooltip?: string`, tích hợp `NovelcrafterActionTooltip` khi `showPromptInspector === false`, bảo đảm 0 double tooltip khi `true`, giữ nguyên `TC-P3-11`, và bổ sung test trong `PromptSourceTooltip.test.tsx`.
- [ ] **Bước 5 — Nâng cấp `NovelcrafterHelpButton.tsx` & test**: Thêm prop `promptContext?: HelpPromptContext`, triển khai `HelpLiveContextBlock` theo Phương án 2 gọn nhẹ, và bổ sung test real-time store sync + Negative Probes trong `NovelcrafterHelpButton.test.tsx`.
- [ ] **Bước 6 — Tách subcomponent chống vượt trần 500 dòng sau Prettier**: Tách `ChapterToolbarUtilityGroup.tsx`, `ChapterFeedbackCard.tsx`, `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, và `OutlineDetailFooterActions.tsx`; cập nhật các file cha (`ChapterAiToolbar.tsx`, `ChapterFeedbackGutter.tsx`, `CodexEntryDetailPanel.tsx`, `NovelcrafterOutlineDetailPanel.tsx`) và xác nhận sau Prettier mọi file đều `<= 450` dòng.
- [ ] **Bước 7 — Gắn dynamic `promptContext` và hover tooltips cho cụm Viết chương & Editor**: Cập nhật `ChapterAiToolbar.tsx`, `ChapterToolbarUtilityGroup.tsx`, `ChapterFormatMenu.tsx`, `ManuscriptTypographyMenu.tsx`, `WritingGoalSprintPopover.tsx`, `ChapterAiToolMenus.tsx` (thêm `previewWriteMode` + dùng `feedbackMode`), `ChapterAiBrainstormMenu.tsx` (thêm `previewCategory`), `ChapterEmptyStateActions.tsx`, `ChapterSelectionToolbar.tsx` (dùng `quickEdit.open`), `ChapterDraftBeatsCard.tsx` (thêm `previewTarget`), `ChapterFeedbackGutter.tsx`, `ChapterFeedbackCard.tsx`, `InlineAiDiffBar.tsx`, `NovelcrafterMobileUtilityBar.tsx`.
- [ ] **Bước 8 — Gắn dynamic `promptContext` và hover tooltips cho Hồ sơ Truyện, Codex & Sidepanes**: Cập nhật `StoryBibleSectionCard.tsx` (dùng `rewriteOpen`), `StoryBibleStructuredCards.tsx`, `UnifiedCodexWorkspace.tsx`, `CodexEntryDetailPanel.tsx`, `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, `CodexProgressionsSection.tsx`, `NovelcrafterWorkshopChatPane.tsx`, `NovelcrafterHistoryPane.tsx`, `NovelcrafterHistoryCardItem.tsx`, `NovelcrafterAiComposer.tsx` (dùng `isRewrite`).
- [ ] **Bước 9 — Gắn hover tooltips cho Dàn ý, Ma trận, Top Bar & Prompt Studio**: Cập nhật `NovelcrafterOutlineBoard.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `OutlineDetailFooterActions.tsx`, `NovelcrafterPlotMatrixView.tsx`, `PlotMatrixCellPopover.tsx`, `NovelcrafterTopBar.tsx` (nút `Cài đặt AI` dùng `content={aiSummary}`), `NovelcrafterTopBarMenu.tsx`, `PromptStudioActionEditor.tsx`, `PromptStudioTestRunPanel.tsx`, `PromptStudioPresetBar.tsx`, `PromptStudioXmlPreview.tsx`.
- [ ] **Bước 10 — Kiểm định tự động & Playwright Visual QA Gate**: Chạy `npm run type-check; npm run lint; npm run test:run`, kiểm tra số dòng sau Prettier mọi file UI chạm tới `<= 500`, chạy script Visual QA qua `node scripts/visual-qa-runner.mjs` chụp Desktop `1440px` & Mobile `375px` × Dark/Light (trạng thái mở popover `?` động và hover tooltip nút `StoryBibleSectionCard` / `ChapterAiToolbar`), gọi `read_file` soi từng ảnh `.png`, và cập nhật `docs/CHANGELOG.md`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| ID      | Phạm vi / Hàm / Component                                                                        | Input & Điều kiện biên                                                                                                                                                                                                                                                                                                                                                                                                                                          | Output & Tiêu chí PASS/FAIL bắt buộc                                                                                                                                                                                                                                            |
| :------ | :----------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TC-01` | `helpTopics.ts` (`validateHelpTopicsCatalog`)                                                    | Toàn bộ 44 topics trong `NOVELCRAFTER_HELP_TOPICS`, `translations.vi`, `translations.en`.                                                                                                                                                                                                                                                                                                                                                                       | Đúng 9 AI topics có `defaultPromptContext` hợp lệ (`isPromptActionKey === true`); 35 topics còn lại có `defaultPromptContext === undefined`; `validateHelpTopicsCatalog` trả `{ ok: true, errors: [] }`.                                                                        |
| `TC-02` | `helpTopics.ts` (Negative Probe — invalid `actionKey`)                                           | Catalog giả có `defaultPromptContext: { actionKey: "write:nonexistent" as NovelcrafterPromptActionKey }`.                                                                                                                                                                                                                                                                                                                                                       | `validateHelpTopicsCatalog` trả `ok: false` và thông báo lỗi chứa `"Invalid defaultPromptContext.actionKey"`.                                                                                                                                                                   |
| `TC-03` | `NovelcrafterHelpButton` (Live store update)                                                     | Render `<NovelcrafterHelpButton topicId="draft_chapter" />`, mở popover, sau đó gọi `usePromptStudioStore.getState().setActionOverride("bible:draft", { contextNodes: ["style"], directive: "Giữ giọng tối giản" })`.                                                                                                                                                                                                                                           | Popover lập tức đổi huy hiệu từ `Mặc định` sang `Đã tùy chỉnh`, hiện huy hiệu `Chỉ dẫn riêng`, hiện chip `Phong cách văn chương`, không còn chip `Tóm tắt cốt truyện`, giữ `0` thẻ `h1`–`h6`, không hiện Model/GEM/Persona.                                                     |
| `TC-04` | `NovelcrafterHelpButton` (Empty context state)                                                   | Ghi đè `bible:outline` với `contextNodes: []` (`actionMode: "generate"`, không có `fixedInputs` và không có `requiredNodes`).                                                                                                                                                                                                                                                                                                                                   | Khối `nc-help-live-context` hiển thị `nc-help-live-context-empty` (`Chưa bật thẻ ngữ cảnh nào (chỉ dùng chỉ dẫn Prompt).`) và không render chip rỗng.                                                                                                                           |
| `TC-05` | `NovelcrafterInlineHelpRow` & `NovelcrafterHelpButton` (Dynamic `promptContext` trên state thực) | (a) `ChapterAiToolMenus` (`activeMenu="feedback"`): mở `?`, đổi `feedbackMode` từ `developmental` ➔ `line_editing` (có override `contextNodes: ["style"]`); (b) `ChapterAiToolMenus` (`activeMenu="write"`): gõ `guidedDirection` để `previewWriteMode` đổi sang `"guided"`; (c) `ChapterAiBrainstormMenu`: hover/focus chip `dialogue` để `previewCategory` đổi sang `"dialogue"`; (d) `ChapterSelectionToolbar`: chuyển `quickEdit.open` từ `false` ➔ `true`. | Khối `nc-help-live-context` cập nhật ngay tên chế độ và chip tương ứng (`Biên tập dòng` + `Đã tùy chỉnh`, `write:guided` thêm chip đầu vào `Chi tiết hướng dẫn`, `brainstorm:dialogue`, và `rewrite:custom`).                                                                   |
| `TC-06` | `NovelcrafterHelpButton` (Non-AI topic isolation)                                                | Render `<NovelcrafterHelpButton topicId="focus_mode" />` và mở popover.                                                                                                                                                                                                                                                                                                                                                                                         | Không render `data-testid="nc-help-live-context"`; popover chỉ hiện tiêu đề, shortcut, summary và cách sử dụng.                                                                                                                                                                 |
| `TC-07` | `PromptSourceTooltip` (`showPromptInspector=false` + fallback)                                   | `showPromptInspector=false`, truyền `fallbackTooltip="Tạo tóm tắt bằng AI"`, kích hoạt `focus` trên nút con.                                                                                                                                                                                                                                                                                                                                                    | Mở đúng 1 `role="tooltip"` chứa `"Tạo tóm tắt bằng AI"`, không hiển thị badge Prompt Studio hay XML pill.                                                                                                                                                                       |
| `TC-08` | `PromptSourceTooltip` (`showPromptInspector=true` + fallback)                                    | `showPromptInspector=true`, truyền cả `actionKey="bible:synopsis"` và `fallbackTooltip="Tạo tóm tắt bằng AI"`, kích hoạt `mouseEnter`.                                                                                                                                                                                                                                                                                                                          | Mở đúng **1** `role="tooltip"` (`getAllByRole("tooltip")` dài `1`) chứa thẻ Prompt Inspector đầy đủ; không có tooltip thứ 2 đè lên.                                                                                                                                             |
| `TC-09` | `PromptSourceTooltip` (`TC-P3-11` backwards compatibility)                                       | `showPromptInspector=false`, KHÔNG truyền `fallbackTooltip`, không có Provider.                                                                                                                                                                                                                                                                                                                                                                                 | Trả về `children` nguyên trạng; `queryByRole("tooltip")` là `null`; 0 listener `focus`/`storage` mới.                                                                                                                                                                           |
| `TC-10` | `NovelcrafterActionTooltip` (Standalone fallback, `asChild` & tree-stability)                    | Render `<NovelcrafterActionTooltip content="Mô tả nút"><button type="button">Nhấn</button></NovelcrafterActionTooltip>` KHÔNG bọc Provider; rerender `disabled={false -> true -> false}`; test `content="  "`.                                                                                                                                                                                                                                                  | Không throw lỗi thiếu Provider; `container.querySelectorAll("button")` dài `1`; DOM node `<button>` trước và sau khi đổi `disabled` là cùng một instance (`btnBefore === btnAfter`); click chạy `onClick` 1 lần; khi `disabled=true` hoặc `content="  "`, không render tooltip. |
| `TC-11` | Hồi quy A11y & DOM contracts hiện có                                                             | Chạy toàn bộ test suite `NovelcrafterTopBar.test.tsx`, `NovelcrafterA11yNames.test.tsx`, `ChapterAiToolbar.test.tsx`, `NovelcrafterOutlineBoard.test.tsx`, `StoryBibleWorkspace.test.tsx`, `ChapterFeedbackGutter.test.tsx`, `ChapterSelectionToolbar.test.tsx`.                                                                                                                                                                                                | `NovelcrafterTopBar` giữ đúng `5` controls trong `<header>` và giữ nguyên `toHaveAccessibleDescription(...)` + tooltip Cài đặt AI hiển thị `aiSummary`; `NovelcrafterOutlineBoard` giữ `2` buttons khi trống; 100% test suite hiện có PASS không phải hạ chuẩn.                 |
| `TC-12` | Tích hợp thật `ChapterAiToolbar` + `PromptSourceTooltip` (không mock)                            | Render stateful `ChapterAiToolbar` với `PromptSourceTooltip` thật (cả khi `showPromptInspector=false` lẫn `true`), bấm mở Popover `Nhận xét` và `Gợi ý` (`disabled` đổi `false -> true`), kiểm tra DOM ref + focus rồi bấm `Escape`.                                                                                                                                                                                                                            | Nút trigger `Nhận xét`/`Gợi ý` giữ nguyên chính xác cùng 1 DOM node (`btnBefore === btnAfter`), `document.activeElement === btn` sau khi mở Popover (không bị unmount/remount), Popover mở đúng `role="dialog"`, bấm `Escape` đóng Popover và trả focus về chính `btn`.         |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Co-Located Tests Cần Tạo / Cập Nhật

- `src/lib/features/novelcrafter/helpTopics.test.ts` (cạnh `helpTopics.ts`): `TC-01`, `TC-02`.
- `src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx`: `TC-03`, `TC-04`, `TC-05`, `TC-06` + giữ nguyên toàn bộ test Phase 5 (`TC-H03..H05`, `EditorSlashMenu`, `StoryBibleSectionCard`).
- `src/app/features/novelcrafter/components/PromptSourceTooltip.test.tsx`: `TC-07`, `TC-08`, `TC-09`, `TC-12` (test tích hợp thật `ChapterAiToolbar` không mock `PromptSourceTooltip`) + giữ nguyên `TC-PST-01..04`.
- `src/app/features/novelcrafter/components/NovelcrafterActionTooltip.test.tsx`: `TC-10`.

#### 9.2 Wiring Probes & Negative Probes (`.agents/agents/reviewer/evidence-bar.md` §4.5.3)

- **Wiring Probe 1 (Compile-time VI/EN key parity & TypeScript strict)**:
  - Chạy `npm run type-check` (kích hoạt `_AssertTranslationsParity` tại `src/lib/utils/translations/index.ts:26-34` và `strict: true` trong `tsconfig.json`).
- **Wiring Probe 2 (ESLint Design & Curly Rules active on new/modified TSX)**:
  - Chạy `npx eslint --print-config src/app/features/novelcrafter/components/NovelcrafterActionTooltip.tsx` xác nhận `vikini-design/no-raw-tailwind-colors`, `vikini-design/no-legacy-tokens`, `vikini-design/no-sub-12px-text`, `vikini-design/no-uppercase` ở mức `error`, và chạy `npm run lint` đạt `0 errors, 0 warnings`.
- **Wiring Probe 3 (File size ceiling guard <= 500 lines sau Prettier trên mọi file UI chạm tới)**:
  - Chạy `npx prettier --check` trên các file vừa chỉnh, sau đó chạy lệnh PowerShell đếm dòng xác nhận `CodexEntryDetailPanel.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `ChapterAiToolbar.tsx`, `ChapterFeedbackGutter.tsx` và mọi file UI chạm tới đều `<= 500` dòng, kèm `src/lib/config/theme-config.test.ts` (`TC-13`) PASS.
- **Negative Probe 1 (Live Store Sync & Empty Context)**:
  - Trong `NovelcrafterHelpButton.test.tsx`: tắt sạch `contextNodes: []` trên `bible:outline` (mode `generate`) ➔ xác nhận `nc-help-live-context-empty` xuất hiện và không còn chip nào; đồng thời xác nhận nội dung popover không chứa chuỗi Model/GEM/Persona.
- **Negative Probe 2 (Zero Double Tooltips when Prompt Inspector ON)**:
  - Trong `PromptSourceTooltip.test.tsx`: bật `showPromptInspector: true` với `fallbackTooltip` có nội dung khác biệt ➔ hover/focus phải chỉ có đúng `1` `role="tooltip"` (`PromptSourceTooltipActive`), tuyệt đối không tìm thấy chuỗi `fallbackTooltip` trong DOM tooltip.
- **Negative Probe 3 (Standalone Render Without Root Provider & Tree Stability on `disabled` Toggle)**:
  - Trong `NovelcrafterActionTooltip.test.tsx` & `PromptSourceTooltip.test.tsx` (`TC-10`, `TC-12`): render trực tiếp không có `NovelcrafterTooltipProvider` không throw lỗi; chuyển `disabled` `false -> true` trên nút Popover `Nhận xét`/`Gợi ý` của `ChapterAiToolbar` (không mock `PromptSourceTooltip`) phải giữ nguyên `btnBefore === btnAfter` và giữ focus + Escape đóng Popover sạch.
- **Negative Probe 4 (Invalid `defaultPromptContext.actionKey`)**:
  - Trong `helpTopics.test.ts`: truyền `actionKey` sai định dạng vào `validateHelpTopicsCatalog` ➔ trả về `ok: false`.

#### 9.3 Chuỗi Lệnh Xác Minh (Windows PowerShell 5.1)

```powershell
npm run type-check; npm run lint; npx vitest run src/lib/features/novelcrafter/helpTopics.test.ts src/app/features/novelcrafter/components/NovelcrafterActionTooltip.test.tsx src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx src/app/features/novelcrafter/components/PromptSourceTooltip.test.tsx src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx src/app/features/novelcrafter/components/NovelcrafterA11yNames.test.tsx src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx src/app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx src/lib/config/theme-config.test.ts --reporter=dot
```

Sau khi nhóm test mục tiêu xanh, chạy đầy đủ `npm run test:run -- --reporter=dot`.

#### 9.4 Playwright Visual QA Gate (Bắt Buộc — `.agents/rules/03-ui.md`)

- Chạy qua `node scripts/visual-qa-runner.mjs --script <scratch-script>` (mock auth & API bằng `page.route` giống `tests/e2e/helpers/*`).
- Chụp ảnh `.png` vào thư mục scratch ngoài git phủ đủ 4 tổ hợp **Desktop (`1440×900`)** & **Mobile (`375×812`)** × **Dark** & **Light**:
  1. Tab **Hồ sơ Truyện**: hover nút `Hiển thị cho AI` / `Tạo mới bằng AI` trên `StoryBibleSectionCard` (xác nhận hiện 1 tooltip gọn sắc nét, không bị tràn khung), và mở `?` của `Tóm tắt cốt truyện` (xác nhận thấy khối `Ngữ cảnh AI đọc` + chip ngắn + huy hiệu `Mặc định`).
  2. Tab **Viết bản thảo**: hover nút `Viết bản nháp chương` / nút tiện ích toolbar, mở `?` của `Viết bản nháp chương` sau khi thay đổi `localStorage` Prompt Studio (xác nhận cập nhật live sang `Đã tùy chỉnh` + `Chỉ dẫn riêng`), và mở menu `Nhận xét` chuyển mode kiểm tra `?` inline cập nhật live.
  3. Kiểm tra `document.documentElement.scrollWidth <= window.innerWidth` ở cả `1440px` và `375px`, kiểm tra không tràn ngang và không lộ khóa dịch thô (`ncTip*` / `ncHelp*`).
- Gọi `read_file` đọc trực tiếp từng ảnh `.png` để tự kiểm tra tương phản, căn lề, độ rõ chữ trước khi hoàn tất.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro                                                                                                                                                                                  | Mức độ         | Technical Control & Bằng Chứng Xác Minh                                                                                                                                                                                                                                                                                                                                |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render `NovelcrafterActionTooltip` trong unit test độc lập không có `TooltipProvider` gây crash                                                                                         | **Cao**        | `NovelcrafterActionTooltip.tsx` kiểm tra `useContext(NovelcrafterTooltipProviderContext)`; khi `false` tự bọc `<TooltipPrimitive.Provider>` cục bộ (`node_modules/@radix-ui/react-tooltip/dist/index.mjs:27-67`). Xác minh bằng Negative Probe 3 (`TC-10`).                                                                                                            |
| Trùng lặp 2 tooltip (Radix fallback + Prompt Inspector hoặc native `title` + Radix Tooltip)                                                                                             | **Cao**        | `PromptSourceTooltip.tsx` rẽ nhánh loại trừ lẫn nhau theo `showPromptInspector`; gỡ toàn bộ thuộc tính `title` trùng lặp trên các nút đã bọc tooltip. Xác minh bằng Negative Probe 2 (`TC-08`).                                                                                                                                                                        |
| Bọc `TooltipTrigger asChild` phá vỡ `aria-describedby` hoặc số nút trong `NovelcrafterTopBar`                                                                                           | **Cao**        | `TooltipPrimitive.Trigger asChild` dùng `Slot` (`node_modules/@radix-ui/react-slot/dist/index.mjs:75-98`) bảo toàn `childProps["aria-describedby"]` và không thêm DOM node. Xác minh bằng `src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx:107,124` và `src/app/features/novelcrafter/components/NovelcrafterA11yNames.test.tsx:78-81` (`TC-11`). |
| Unmount/remount `<PopoverTrigger>` và rơi focus khi `disabled` toggle trên `ChapterAiToolbar` (`src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:192-199,280-297,314-331`) | **Cao**        | `NovelcrafterActionTooltip` và `PromptSourceTooltipActive` giữ ổn định cây `<TooltipPrimitive.Root open={disabled ? false : open}>` khi `disabled` đổi `false <-> true` (không nhánh `if (disabled) return children`). Xác minh bằng test tích hợp không mock `PromptSourceTooltip` (`TC-12`, Negative Probe 3).                                                       |
| Vượt ngưỡng `500` dòng sau Prettier trên các file UI lớn (`ChapterAiToolbar`, `ChapterFeedbackGutter`, `CodexEntryDetailPanel`, `NovelcrafterOutlineDetailPanel`)                       | **Trung bình** | Tách 5 subcomponent đơn trách nhiệm (`ChapterToolbarUtilityGroup.tsx`, `ChapterFeedbackCard.tsx`, `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, `OutlineDetailFooterActions.tsx`) đưa mọi file UI chạm tới về `<= 430` dòng (dư `>= 70L` dưới trần `500L`). Xác minh bằng Wiring Probe 3 sau Prettier và `theme-config.test.ts` (`TC-13`).                       |
| `PromptSourceTooltip` bọc ngoài `<Popover>` trong `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:280,314` không nhận hover                                              | **Trung bình** | Đưa `PromptSourceTooltip` vào bên trong `<Popover>` bọc trực tiếp `<PopoverTrigger asChild>` trong `withMenu(...)`. Xác minh qua `TC-12` (không mock `PromptSourceTooltip`), `ChapterAiToolbar.test.tsx` (`TC-U05`), và Playwright Visual QA hover probe.                                                                                                              |
| Re-render thừa hoặc infinite loop trên Zustand v5 khi nhiều dấu `?` gắn store                                                                                                           | **Trung bình** | `HelpLiveContextBlock` chỉ mount khi popover/panel `open === true`; selector chỉ đọc `s => s.settings` (tham chiếu ổn định) và tính `resolvePromptSourceSummary` trong `useMemo` (`src/lib/features/novelcrafter/promptStudioStore.ts:83-133`). Xác minh bằng `TC-03` và `TC-06`.                                                                                      |
| Tooltip bị kẹt trên Mobile touch (`375px`) sau khi chạm nút                                                                                                                             | **Trung bình** | Dùng uncontrolled `TooltipPrimitive.Root` để tận dụng cơ chế bỏ qua `event.pointerType === "touch"` và đóng khi `pointerDown`/`click` có sẵn của Radix (`node_modules/@radix-ui/react-tooltip/dist/index.mjs:185-206`). Xác minh trong Playwright Mobile `375px`.                                                                                                      |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: gemini]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- **Revision 1** (chưa có lỗi lượt trước).
- Output `node scripts/verify-plan.mjs docs/plans/2026-12-16-novelcrafter-dynamic-help-and-tooltips-plan.md` (exit code `0`):
  - `[PASS] SECTIONS 7/7`
  - Toàn bộ `LINE_REF` kiểm tra đều `[PASS]`
  - `[INFO] CRITIC_REQUIRED no`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

#### Critic Findings

| #   | Loại           | Mức       | `file:line`                                                                             | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | -------------- | --------- | --------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | `[MAJOR]` | `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:192-199,280-297,314-331` | `[SRC][ADV]` | Kế hoạch chuyển `<PromptSourceTooltip disabled={isStreaming \|\| activeMenu === "feedback"}>` vào trong `<Popover>` bọc trực tiếp `<PopoverTrigger asChild><button>`, nhưng đồng thời quy định `if (disabled) return children` (Mục 6.3). Khi user click mở `Popover`, `activeMenu` đổi `null -> "feedback"` làm `disabled` đổi `false -> true`, React sẽ đổi kiểu phần tử con từ `NovelcrafterActionTooltip`/`PromptSourceTooltipActive` sang `PopoverTrigger` trực tiếp ➔ **UNMOUNT/REMOUNT `<PopoverTrigger>` và `<button>`**, làm rơi focus khỏi trigger (phá vỡ `ChapterAiToolbar.tsx:198` và phím `Escape` trả focus) và detach `PopoverAnchor` ref giữa lúc Popover đang mở. Lưu ý `ChapterAiToolbar.test.tsx:32-34` đang mock `PromptSourceTooltip` thành pass-through nên test cũ không bắt được lỗi runtime này. Cần giữ nguyên cây `<TooltipPrimitive.Root open={disabled ? false : ...}>` khi `disabled` toggle (chỉ ẩn `Portal`/chặn mở) và thêm test không mock `PromptSourceTooltip` xác minh giữ nguyên DOM node + focus. |
| 2   | DEFECT         | `[MAJOR]` | `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:41-117,190-541`     | `[SRC]`      | `CodexEntryDetailPanel.tsx` hiện dài `546` dòng; tách `CodexChipEditor` (`lines 41-117`, `77` dòng) và cập nhật import chỉ hạ xuống `470` dòng. Kế hoạch yêu cầu bọc `NovelcrafterActionTooltip` cho `9` vị trí nút (`Hiển thị AI`, `Luôn đưa vào AI`, `Xóa`, `Đóng`, mắt `description`/`appearance` + `aria-label`, mắt `relations` + `aria-label`, `Liên kết`, `Bí mật riêng tư`, nhảy chương); với định dạng Prettier (`printWidth: 100`) và các ternary `content={... ? t("...") : t("...")}`, tổng cộng thêm `+36` đến `+52` dòng ➔ `506–522` dòng, vượt ngưỡng Hard Max `500` dòng cho UI component (`.agents/rules/01-coding.md:102`). Cần tách thêm 1 subcomponent đơn trách nhiệm (ví dụ `CodexRelationsSection.tsx` từ `lines 377-465` + state/handler liên quan) để đưa `CodexEntryDetailPanel.tsx` xuống an toàn `~395–415` dòng.                                                                                                                                                                                             |
| 3   | DEFECT         | `[MAJOR]` | `src/app/features/novelcrafter/components/ChapterAiBrainstormMenu.tsx:27-33`            | `[SRC]`      | Thiết kế dynamic `promptContext` trong Mục 1.1 lệch state thực tế trên 4 component đa hành động: (a) `ChapterAiBrainstormMenu.tsx:27-33` chỉ có `brainstormTopic`, **không tồn tại** state `activeCategory`; (b) `ChapterAiToolMenus.tsx:68-77` không có state mode cho tab `write` (chỉ có `feedbackMode` cho tab `feedback` ở `:72`); (c) `ChapterSelectionToolbar.tsx:51-62` ngoài `quickEdit.open` không có state theo dõi `rewrite`/`expand`/`describe`/`feedback`; (d) `ChapterDraftBeatsCard.tsx:34-49` không có state chuyển giữa `bible:scenes` và `bible:chapter_summary`. Cần đặc tả rõ cơ chế state mới (ví dụ `previewContext` cập nhật khi focus/hover nút AI kèm mặc định rõ ràng, không dùng tên biến ảo chưa khai báo) hoặc giới hạn dynamic `promptContext` đúng theo các state thực + bổ sung cơ chế chuyển cụ thể vào Mục 6.2 & Test Contract.                                                                                                                                                                        |
| 4   | DEFECT         | `[MINOR]` | `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx:1-434`     | `[SRC]`      | File hiện `434` dòng; bọc `6` `NovelcrafterActionTooltip` + `2` `PromptSourceTooltip` (~38–48 dòng) sẽ đẩy file lên `~472–485` dòng (sát trần `500` dòng). Nên ghi chú phương án tách gọn footer action nếu Prettier đẩy sát ngưỡng.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 5   | DEFECT         | `[MINOR]` | `src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx:233-247`               | `[SRC]`      | Khi gỡ `title={aiSummary}` trên nút `Cài đặt AI`, kế hoạch chưa ghi rõ `content` của `NovelcrafterActionTooltip` sẽ giữ chuỗi `aiSummary` (hiển thị GEM/Persona đang chọn) hay thay bằng mô tả tĩnh. Nên chốt giữ `aiSummary` (hoặc ghép ngắn gọn) để không mất thông tin trạng thái đang xem nhanh khi hover.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 6   | RISK_DISMISSED | `[MINOR]` | `node_modules/@radix-ui/react-slot/dist/index.mjs:75-98`                                | `[SRC]`      | `mergeProps(slotProps, childProps)` ưu tiên `childProps` cho các prop không phải handler/style/className và gọi `childPropValue` trước `slotPropValue` cho handler. Nhờ vậy `aria-describedby={aiSummaryId}` (`NovelcrafterTopBar.tsx:237`), `aria-describedby={descId}` (`ChapterEmptyStateActions.tsx:77`), `{...listeners}` của `@dnd-kit` (`NovelcrafterOutlineBoard.tsx:151`), và số lượng DOM buttons (`NovelcrafterTopBar.test.tsx:124`, `NovelcrafterOutlineBoard.test.tsx:100`) đều được bảo toàn.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 7   | RISK_DISMISSED | `[MINOR]` | `src/lib/features/novelcrafter/helpTopics.ts:1-516`                                     | `[SRC]`      | File hiện `516` dòng nhưng phần lớn (`lines 14-423`) là bảng dữ liệu catalog `NOVELCRAFTER_HELP_TOPICS` thuộc diện miễn trừ file cấu hình/data-driven (`.agents/rules/01-coding.md:134`). Việc bổ sung `defaultPromptContext` cho 9 entries và kiểm tra `isPromptActionKey` trong `validateHelpTopicsCatalog` không phá vỡ ranh giới kiến trúc.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                 | Kết quả | Bằng chứng   | Chi tiết                                                                                                                                                                                                                                               |
| ----------------------------------- | ------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan Completeness Gate (7/7 mục)    | `PASS`  | `[CMD]`      | `verify-plan.mjs` đạt `[PASS] SECTIONS 7/7`, đủ bảng Verified Versions, Test Contract (`TC-01..11`), Wiring/Negative Probes, Playwright Visual QA Gate, và Risk Table gắn technical control.                                                           |
| Skills Loaded & Applied             | `PASS`  | `[SRC]`      | Ánh xạ đủ `.agents/rules/01-coding.md`, `02-quality.md`, `03-ui.md`, `04-bilingual.md`, `add-translation/SKILL.md`, `emil-design-eng/SKILL.md`.                                                                                                        |
| S1: Cold-start & Build              | `PASS`  | `[CMD][SRC]` | `npm run type-check` exit `0`; `npx eslint --print-config src/app/features/novelcrafter/components/PromptSourceTooltip.tsx` exit `0` xác nhận `no-explicit-any: 2`, `no-console: 2`, `curly: 1`; không thêm package hay biến `.env`.                   |
| S2: Runner Lifecycle & Teardown     | `FAIL`  | `[SRC][ADV]` | Lỗi #1: `PromptSourceTooltip` trả `children` khi `disabled` chuyển `false -> true` gây unmount/remount `<PopoverTrigger>` lúc mở Popover trên `ChapterAiToolbar.tsx:280,314`. Test hiện hữu `ChapterAiToolbar.test.tsx:32` mock mất lỗi này.           |
| S3: Database & Temporal Logic       | `N/A`   | `[SRC]`      | Task thuần client UI/catalog (`helpTopics.ts`, `components/`, `translations/`), không thay đổi bảng Supabase, RPC hay migration SQL.                                                                                                                   |
| S4: Cross-Task State Flow           | `FAIL`  | `[SRC]`      | Lỗi #3: 4 component (`ChapterAiBrainstormMenu.tsx:27-33`, `ChapterAiToolMenus.tsx:68-77`, `ChapterSelectionToolbar.tsx:51-62`, `ChapterDraftBeatsCard.tsx:34-49`) không có các biến state mode mà Mục 1.1 giả định sẽ truyền động vào `promptContext`. |
| S5: Security Boundary & 3-Tier Auth | `N/A`   | `[SRC]`      | Không chỉnh sửa `src/app/api/**`, `*.server.ts`, auth session, RLS hay cấu hình bảo mật.                                                                                                                                                               |
| S6: External Resilience & Cap       | `N/A`   | `[SRC]`      | Không gọi thêm API LLM ngoài, không sửa streaming SSE hay `maxDuration`.                                                                                                                                                                               |
| Domain: Bilingual & Size Ceiling    | `FAIL`  | `[SRC][CMD]` | Song ngữ VI/EN có parity compile-time tại `src/lib/utils/translations/index.ts:26-34` và Phương án 2 gọn nhẹ đạt yêu cầu, nhưng Lỗi #2: `CodexEntryDetailPanel.tsx` sẽ vượt trần `500` dòng sau khi bọc `9` tooltip nếu chỉ tách `CodexChipEditor`.    |

#### 3. Adversarial Timelines & Commands Executed

**Adversarial Timelines (4 trục)**:

1. **Đồng thời / Chuyển trạng thái UI cùng nhịp click (`Popover` + `PromptSourceTooltip` `disabled` toggle)**:
   - Cơ chế: `ChapterAiToolbar.tsx` `withMenu` bọc `<Popover> -> <PromptSourceTooltip disabled={isStreaming || activeMenu === "feedback"}> -> <PopoverTrigger asChild><button>`
   - T1: User nhấn nút `Nhận xét` khi `activeMenu === null` (`disabled === false`, `<TooltipPrimitive.Root>` đang bọc `<PopoverTrigger>`).
   - T2: `Popover` chuyển `open = true`, gọi `onSelectMenu("feedback")`, khiến `PromptSourceTooltip` re-render với `disabled === true`.
   - T3: Nhánh `if (disabled) return children;` thay đổi loại component trả về từ `<NovelcrafterActionTooltip>` sang `<PopoverTrigger>`, buộc React unmount `<button>` cũ và mount `<button>` mới.
   - Kết cục: Mất `document.activeElement` khỏi nút trigger, hỏng cơ chế giữ focus để `Escape` đóng Popover sạch, và làm `PopoverAnchor` mất ref tạm thời ➔ **Lỗi (`[MAJOR]`)**.
2. **Khoảng trống check→use (TOCTOU — Store sync giữa tab Prompt Studio và popover `?`)**:
   - Cơ chế: `HelpLiveContextBlock` đọc `usePromptStudioStore((s) => s.settings)` với `subscribePromptStudioWindowSync()` (`NovelcrafterStudioApp.tsx:71`).
   - T1: Người dùng sửa `bible:draft` ở tab `/novelcrafter/prompts`, ghi vào `localStorage`.
   - T2: Người dùng quay lại tab `/novelcrafter` (kích hoạt `storage` + `focus` event) và bấm mở popover `?`.
   - T3: `ensurePromptStudioHydrated()` cập nhật `settings` trong Zustand; `HelpLiveContextBlock` đang subscribe `s => s.settings` re-render tức thì và `useMemo` tính lại `resolvePromptSourceSummary`.
   - Kết cục: Popover `?` hiển thị đúng cấu hình mới nhất, không giữ dữ liệu cũ ➔ **An toàn**.
3. **Thất bại giữa chừng & Dọn dẹp (`TooltipProvider` fallback + `Escape` listener)**:
   - Cơ chế: Render độc lập `NovelcrafterActionTooltip` trong test không có `NovelcrafterTooltipProvider` và unmount `NovelcrafterInlineHelpRow` khi mở panel.
   - T1: Unit test render component con trực tiếp không có root provider; hoặc mở `NovelcrafterInlineHelpRow` rồi unmount giữa chừng.
   - T2: `useContext(NovelcrafterTooltipProviderContext)` trả `false` ➔ bọc `<TooltipPrimitive.Provider>` cục bộ; `NovelcrafterInlineHelpRow` chạy cleanup `window.removeEventListener("keydown", ..., { capture: true })` (`NovelcrafterHelpButton.tsx:207-209`).
   - T3: `TooltipProvider` tự clear `skipDelayTimerRef` trong cleanup effect (`node_modules/@radix-ui/react-tooltip/dist/index.mjs:38-41`).
   - Kết cục: Không throw runtime error và không rò rỉ timer/event listener ➔ **An toàn**.
4. **Môi trường serverless**: `N/A` — toàn bộ thay đổi chạy ở Client Components và pure helper phía trình duyệt (`localStorage`/Zustand), không tạo state in-memory trên server.

**Commands Executed**:

- `node scripts/verify-plan.mjs docs/plans/2026-12-16-novelcrafter-dynamic-help-and-tooltips-plan.md` ➔ exit `0` (`VERIFY_PLAN: PASS (0 failures, 0 warnings)`)
- `npm run type-check` ➔ exit `0`
- `npx vitest run src/lib/features/novelcrafter/helpTopics.test.ts src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx src/app/features/novelcrafter/components/PromptSourceTooltip.test.tsx src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx src/app/features/novelcrafter/components/NovelcrafterA11yNames.test.tsx src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx src/app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx src/lib/config/theme-config.test.ts --reporter=dot` ➔ exit `0` (`9` test files, `98` tests passed)
- `npx eslint --print-config src/app/features/novelcrafter/components/PromptSourceTooltip.tsx` ➔ exit `0`
- `git grep -n "ncHelpDraftChapterSummary" src/lib/utils/translations/` ➔ exit `0`
- `git grep -n -E "ncHelpBible(Synopsis|Outline)|ncHelpChapterBeatsCard" src/lib/utils/translations/vi.ts` ➔ exit `0`

#### 4. Kết Luận

Yêu cầu `@planner` xử lý 3 lỗi `[MAJOR]` (và cân nhắc 2 góp ý `[MINOR]`) ở Revision 2 trước khi thẩm định lại:

1. Sửa cơ chế `disabled` của `NovelcrafterActionTooltip` và `PromptSourceTooltip` để không đổi cấu trúc cây / không unmount `<PopoverTrigger>` khi `disabled` bật tắt trên `ChapterAiToolbar`, kèm test case không mock `PromptSourceTooltip`.
2. Bổ sung phương án tách thêm 1 subcomponent từ `CodexEntryDetailPanel.tsx` (ví dụ `CodexRelationsSection.tsx`) để bảo đảm `<= 500` dòng sau Prettier khi bọc đủ 9 tooltip.
3. Khớp đặc tả dynamic `promptContext` trong Mục 1.1 & Mục 6.2 với state thực tế của `ChapterAiBrainstormMenu`, `ChapterAiToolMenus`, `ChapterSelectionToolbar`, `ChapterDraftBeatsCard` (khai báo tường minh state mới nếu thêm, không dùng biến ảo `activeCategory`).

[CHANGES_REQUESTED]

### Audit Run 2

[REVIEWER_MODEL: gemini]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-16-novelcrafter-dynamic-help-and-tooltips-plan.md` (exit code `0`):
  - `[PASS] SECTIONS 7/7`
  - Toàn bộ `LINE_REF` kiểm tra đều `[PASS]` (bao gồm toàn bộ line-ref mới trên `ChapterAiToolMenus.tsx:72`, `ChapterSelectionToolbar.tsx:25,39`, `StoryBibleSectionCard.tsx:59`, `NovelcrafterAiComposer.tsx:63`, `CodexEntryDetailPanel.tsx:41-117,146-170,377-465`, `NovelcrafterOutlineDetailPanel.tsx:392-431`, `NovelcrafterTopBar.tsx:100-102`)
  - `[INFO] CRITIC_REQUIRED no`
  - `[PASS] CRITIC_FLOOR 7 findings with valid file:line`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

| # lỗi Audit Run 1                                                               | Trạng thái | Bằng chứng   | Kiểm chứng trên Revision 2 & codebase                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------- | ---------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lỗi #1 (`[MAJOR]`) — Unmount/remount `<PopoverTrigger>` khi `disabled` toggle   | **ĐÃ SỬA** | `[SRC][ADV]` | Mục 6.3 quy định rõ `NovelcrafterActionTooltip` và `PromptSourceTooltipActive` giữ nguyên cây `<TooltipPrimitive.Root open={effectiveOpen}>` khi `disabled` chuyển `false <-> true` (chỉ bail-out theo cấu hình tĩnh `!content?.trim()` hoặc `!showPromptInspector && !fallbackTooltip?.trim()`), kèm `TC-12` (không mock `PromptSourceTooltip`) xác minh `btnBefore === btnAfter` và giữ focus + `Escape` trên `ChapterAiToolbar.tsx:192-199,280-297,314-331`. |
| Lỗi #2 (`[MAJOR]`) — `CodexEntryDetailPanel.tsx` vượt trần `500` dòng           | **ĐÃ SỬA** | `[SRC]`      | Tách thêm `CodexRelationsSection.tsx` (`CodexEntryDetailPanel.tsx:146-170,377-465`, ~114 dòng) bên cạnh `CodexChipEditor.tsx` (`lines 41-117`, 77 dòng), giảm `CodexEntryDetailPanel.tsx` từ `546` dòng xuống `~367` dòng trước khi bọc tooltips và `~402` dòng sau Prettier (`<= 500` dòng). Đã đưa vào Mục 5 (`[NEW]`), Bước 6, Bước 8, và Wiring Probe 3 (`npx prettier --check`).                                                                           |
| Lỗi #3 (`[MAJOR]`) — Đặc tả dynamic `promptContext` lệch state thực tế          | **ĐÃ SỬA** | `[SRC]`      | Bảng ánh xạ 9 chủ đề AI tại Mục 6.2 khớp trực tiếp state sẵn có (`feedbackMode` tại `ChapterAiToolMenus.tsx:72`, `quickEdit.open` tại `ChapterSelectionToolbar.tsx:25,39`, `rewriteOpen` tại `StoryBibleSectionCard.tsx:59`, `isRewrite` tại `NovelcrafterAiComposer.tsx:63`) và khai báo tường minh 3 state mới (`previewWriteMode`, `previewCategory`, `previewTarget`), loại bỏ biến ảo `activeCategory`, kèm mở rộng `TC-05`.                               |
| Góp ý #4 (`[MINOR]`) — `NovelcrafterOutlineDetailPanel.tsx` sát trần `500` dòng | **ĐÃ SỬA** | `[SRC]`      | Tách `OutlineDetailFooterActions.tsx` (`NovelcrafterOutlineDetailPanel.tsx:392-431`), giữ file cha ở `~405–430` dòng sau Prettier.                                                                                                                                                                                                                                                                                                                              |
| Góp ý #5 (`[MINOR]`) — Nội dung tooltip nút `Cài đặt AI` khi gỡ `title`         | **ĐÃ SỬA** | `[SRC]`      | Mục 5, Bước 9 và `TC-11` chốt `content={aiSummary}` (`NovelcrafterTopBar.tsx:100-102`), gỡ `title={aiSummary}`, bảo toàn `aria-describedby={aiSummaryId}`.                                                                                                                                                                                                                                                                                                      |

#### Critic Findings

| #   | Loại           | Mức       | `file:line`                                                                           | Bằng chứng | Lý do                                                                                                                                                                                                                                                                                                                    |
| --- | -------------- | --------- | ------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | DEFECT         | `[MINOR]` | `src/app/features/novelcrafter/components/PromptSourceTooltip.tsx:176-202`            | `[SRC]`    | Trong design sketch `NovelcrafterActionTooltip` (Mục 6.3), khi triển khai cần đảm bảo gọi `useState` và `useHasNovelcrafterTooltipProvider` trước lệnh bail-out `if (!content?.trim()) return children;` (hoặc tách inner component tương tự `PromptSourceTooltipActive`) để không vi phạm `react-hooks/rules-of-hooks`. |
| 2   | DEFECT         | `[MINOR]` | `node_modules/@radix-ui/react-tooltip/dist/index.mjs:184-207`                         | `[SRC]`    | Risk Table vẫn mô tả `"Dùng uncontrolled TooltipPrimitive.Root"` trong khi Mục 6.3 đã chuyển `NovelcrafterActionTooltip` sang controlled `open={effectiveOpen}` + `onOpenChange`. Không ảnh hưởng hành vi thực tế vì `TooltipTrigger` tự bỏ qua `pointerType === "touch"` ở `index.mjs:185` cho cả 2 chế độ.             |
| 3   | RISK_DISMISSED | `[MINOR]` | `node_modules/@radix-ui/react-tooltip/dist/index.mjs:89-125`                          | `[SRC]`    | Với `TooltipPrimitive.Root` controlled (`open={effectiveOpen}` + `onOpenChange`), `useControllableState` vẫn giữ nguyên cơ chế `delayDuration={150}`, `skipDelayDuration={300}` từ `TooltipProvider` và không unmount `TooltipTrigger` khi `disabled` bật tắt.                                                           |
| 4   | RISK_DISMISSED | `[MINOR]` | `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx:392-431` | `[SRC]`    | Tách `OutlineDetailFooterActions.tsx` (40 dòng JSX) đưa `NovelcrafterOutlineDetailPanel.tsx` về `~405–430` dòng sau khi bọc tooltip, đủ khoảng đệm dưới trần `500` dòng sau Prettier.                                                                                                                                    |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                 | Kết quả | Bằng chứng   | Chi tiết                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7 mục)    | `PASS`  | `[CMD]`      | `verify-plan.mjs` exit `0`, `[PASS] SECTIONS 7/7`, đủ bảng Verified Versions, Test Contract (`TC-01..12`), Wiring/Negative Probes, Playwright Visual QA Gate, và Risk Table gắn technical control.                                                                                                                         |
| Skills Loaded & Applied             | `PASS`  | `[SRC]`      | Ánh xạ đủ `.agents/rules/01-coding.md`, `02-quality.md`, `03-ui.md`, `04-bilingual.md`, `add-translation/SKILL.md`, `emil-design-eng/SKILL.md`.                                                                                                                                                                            |
| S1: Cold-start & Build              | `PASS`  | `[CMD][SRC]` | `npm run type-check` exit `0`; `npx eslint --print-config` xác nhận rules hoạt động trên TSX mục tiêu; không thêm package hay biến `.env`.                                                                                                                                                                                 |
| S2: Runner Lifecycle & Teardown     | `PASS`  | `[SRC][ADV]` | `NovelcrafterActionTooltip` và `PromptSourceTooltipActive` giữ ổn định cây `<TooltipPrimitive.Root>` khi `disabled` toggle (`node_modules/@radix-ui/react-tooltip/dist/index.mjs:89-125`); `TC-12` kiểm chứng không unmount trigger/focus; cleanup listener giữ nguyên tại `NovelcrafterHelpButton.tsx:207-209`.           |
| S3: Database & Temporal Logic       | `N/A`   | `[SRC]`      | Task thuần client UI/catalog (`helpTopics.ts`, `components/`, `translations/`), không thay đổi bảng Supabase, RPC hay migration SQL.                                                                                                                                                                                       |
| S4: Cross-Task State Flow           | `PASS`  | `[SRC]`      | 9 chủ đề AI ánh xạ khớp state thật (`ChapterAiToolMenus.tsx:72`, `ChapterSelectionToolbar.tsx:25,39`, `StoryBibleSectionCard.tsx:59`, `NovelcrafterAiComposer.tsx:63`, `promptStudioStore.ts:83-149`) và khai báo tường minh 3 state mới; selector `s => s.settings` + `useMemo` tránh vòng lặp re-render trên Zustand v5. |
| S5: Security Boundary & 3-Tier Auth | `N/A`   | `[SRC]`      | Không chỉnh sửa `src/app/api/**`, `*.server.ts`, auth session, RLS hay cấu hình bảo mật.                                                                                                                                                                                                                                   |
| S6: External Resilience & Cap       | `N/A`   | `[SRC]`      | Không gọi thêm API LLM ngoài, không sửa streaming SSE hay `maxDuration`.                                                                                                                                                                                                                                                   |
| Domain: Bilingual & Size Ceiling    | `PASS`  | `[SRC][CMD]` | Song ngữ VI/EN có parity compile-time (`src/lib/utils/translations/index.ts:26-34`), Phương án 2 gọn nhẹ không trộn Model/GEM/Persona, `CodexEntryDetailPanel.tsx` (`~402L`) và `NovelcrafterOutlineDetailPanel.tsx` (`~430L`) đều `<= 500` dòng sau Prettier; baseline `9` test files / `98` tests xanh.                  |

#### 3. Adversarial Timelines & Commands Executed

**Adversarial Timelines (4 trục)**:

1. **Đồng thời / Chuyển trạng thái UI cùng nhịp click (`Popover` + `PromptSourceTooltip` `disabled` toggle — đã xử lý)**:
   - Cơ chế: `ChapterAiToolbar.tsx` `withMenu` bọc `<Popover> -> <PromptSourceTooltip disabled={isStreaming || activeMenu === "feedback"}> -> <PopoverTrigger asChild><button>`
   - T1: User nhấn nút `Nhận xét` khi `activeMenu === null` (`disabled === false`).
   - T2: `Popover` gọi `onSelectMenu("feedback")`, làm `disabled` chuyển `false -> true`.
   - T3: `NovelcrafterActionTooltip` / `PromptSourceTooltipActive` giữ nguyên `<TooltipPrimitive.Root open={false}>` + `<TooltipPrimitive.Trigger asChild>` và chỉ ẩn `<TooltipPrimitive.Portal>`, không đổi loại phần tử con.
   - Kết cục: Cùng 1 DOM node `<button>` được giữ nguyên, `document.activeElement` không bị rơi, `PopoverAnchor` không detach, nhấn `Escape` đóng Popover sạch (xác minh bởi `TC-12`) ➔ **An toàn**.
2. **Khoảng trống check→use (TOCTOU — Store sync đa tab)**:
   - Cơ chế: `HelpLiveContextBlock` subscribe `usePromptStudioStore((s) => s.settings)` kết hợp `subscribePromptStudioWindowSync()` (`NovelcrafterStudioApp.tsx:71`).
   - T1: Sửa override tại `/novelcrafter/prompts` ghi vào `localStorage`.
   - T2: Chuyển tab về `/novelcrafter` kích hoạt `storage`/`focus` và mở `?`.
   - T3: `ensurePromptStudioHydrated()` cập nhật store ➔ `HelpLiveContextBlock` tính lại `resolvePromptSourceSummary` qua `useMemo` ngay lập tức.
   - Kết cục: Hiển thị đúng cấu hình mới nhất ➔ **An toàn**.
3. **Thất bại giữa chừng & Dọn dẹp (`TooltipProvider` fallback + `Escape` listener)**:
   - Cơ chế: Render độc lập không có root Provider trong unit test và unmount khi đang mở inline help.
   - T1: Test render component con trực tiếp hoặc đóng/unmount giữa chừng.
   - T2: `useContext(NovelcrafterTooltipProviderContext)` trả `false` ➔ tự bọc `<TooltipPrimitive.Provider>` cục bộ; `NovelcrafterInlineHelpRow` gỡ capture keydown listener (`NovelcrafterHelpButton.tsx:207-209`).
   - T3: `TooltipProvider` hủy `skipDelayTimerRef` trong cleanup effect (`node_modules/@radix-ui/react-tooltip/dist/index.mjs:38-41`).
   - Kết cục: Không crash và không rò rỉ timer/listener ➔ **An toàn**.
4. **Môi trường serverless**: `N/A` — toàn bộ thay đổi thuộc client-side UI và catalog thuần.

**Commands Executed (Audit Run 2)**:

- `node scripts/verify-plan.mjs docs/plans/2026-12-16-novelcrafter-dynamic-help-and-tooltips-plan.md` ➔ exit `0` (`VERIFY_PLAN: PASS (0 failures, 0 warnings)`)

#### 4. Kết Luận

Kế hoạch Revision 2 đã khắc phục toàn bộ 3 lỗi `[MAJOR]` và 2 góp ý `[MINOR]` từ Audit Run 1, còn `0` lỗi `[BLOCKER]` và `0` lỗi `[MAJOR]` (`CRITIC_REQUIRED no`). Khi triển khai, lưu ý 2 mục `[MINOR]` ở bảng `Critic Findings` (đặt React hooks trước early return trong `NovelcrafterActionTooltip.tsx`). Đủ điều kiện mở khóa triển khai.

[PLAN_APPROVED]
