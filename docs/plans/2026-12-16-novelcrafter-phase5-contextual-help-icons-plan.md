# Implementation Plan: Novelcrafter Studio — Giai đoạn 5 (Biểu tượng Trợ giúp Ngữ cảnh `?` cho Mọi Tính năng)

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini])
- **Date**: 2026-12-16
- **Revision**: 2
- **Status**: Completed
- **Sensitive Surfaces**: Không chạm Database, không chạm Security/Auth/Server (`*.server.ts`, `src/app/api/**`), không chạm Governance (`.agents/**`, `.husky/**`), và không đổi `package.json`. Chỉ thêm logic thuần phía client (`src/lib/features/novelcrafter/helpTopics.ts`), component UI dùng chung (`NovelcrafterHelpButton.tsx`), tích hợp nút `?` vào các component UI hiện có trong `src/app/features/novelcrafter/components/**`, và thêm khóa dịch song ngữ trong `src/lib/utils/translations/{vi,en}.ts`. (`CRITIC_REQUIRED no`).

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### 1.1 Mục Tiêu (Goal)

Bổ sung nút biểu tượng trợ giúp hình tròn nhỏ (`HelpCircle` từ `lucide-react`) đặt cạnh tiêu đề hoặc nhãn của **mọi tính năng** trong **Novelcrafter Studio** (`/novelcrafter` và `/novelcrafter/prompts`) trên cả Desktop (`1440px`) lẫn Mobile (`375px`):

1. **Registry Trợ Giúp Tập Trung & Type-Safe (`src/lib/features/novelcrafter/helpTopics.ts`)**:
   - Định nghĩa tập bất biến **44 topic ID** (`NOVELCRAFTER_HELP_TOPIC_IDS`) chia theo **6 nhóm chức năng** (`writing`, `sidepanes`, `outline`, `matrix`, `bible_codex`, `settings_publish`).
   - Mỗi topic ánh xạ chặt bằng kiểu `TranslationKey` tới đúng 3 khóa song ngữ (`titleKey`, `summaryKey`, `howToUseKey`) và `shortcut?: string` tùy chọn.
   - Export hàm kiểm định thuần `validateHelpTopicsCatalog()` để unit test kiểm tra 100% đối xứng VI/EN, không có chuỗi rỗng, không lặp key chéo topic, và tuân thủ thuật ngữ cố định (`.agents/rules/04-bilingual.md`).
2. **Component Dùng Chung 2 Chế Độ Trình Bày (`NovelcrafterHelpButton.tsx`)**:
   - **`NovelcrafterHelpButton` (Popover mode — mặc định)**: Dùng nút `<button type="button">` hình tròn gọn (`h-5 w-5`, màu trung tính `text-(--muted)` hover sang `text-(--accent) hover:bg-(--raised)`, mở sang `text-(--accent) bg-(--soft)`) kết hợp Radix `Popover` (`@/components/ui/popover`, `modal={false}`, `collisionPadding={12}`, `avoidCollisions`, `w-[min(300px,calc(100vw-2rem))]`). Tương thích Desktop (click + `Enter`/`Space`/`Esc` trả focus về trigger) và Mobile touch (`375px`). Tự chặn `e.stopPropagation()` trên `onClick`/`onPointerDown` và `Enter`/`Space` để không kích hoạt collapse, select hoặc `@dnd-kit` drag ở thẻ cha; hỗ trợ prop tùy chọn `preserveFocus?: boolean` (`onMouseDown={(e) => e.preventDefault()}` + `onOpenAutoFocus={(e) => e.preventDefault()}`) cho `ChapterSelectionToolbar` để không làm mất vùng bôi đen của Tiptap.
   - **`NovelcrafterInlineHelpRow` (Inline Disclosure mode — dành cho bề mặt bên trong `DropdownMenu`, `Popover` nổi, hoặc `EditorSlashMenu`)**: Dùng chính nút tròn `HelpCircle` giống hệt (`aria-expanded`, `aria-controls`), mở khung giải thích ngay dưới dòng tiêu đề bên trong container cha (không Portal). Khi `open === true`, đăng ký `window.addEventListener("keydown", handler, { capture: true })` (chạy trước `ownerDocument` capture phase của Radix `DismissableLayer`) để bắt `Escape` (`e.preventDefault(); e.stopPropagation(); setOpen(false)`) kèm dọn sạch `removeEventListener` trong `useEffect` cleanup; hỗ trợ `preserveFocus?: boolean` (`onMouseDown={(e) => e.preventDefault()}`) để không làm mất focus Tiptap trong `EditorSlashMenu`.
   - Cả hai chế độ dùng chung 1 thân nội dung `HelpTopicBody` với thẻ `<p>` (tuyệt đối không tạo `<h1>`–`<h6>` để không làm lệch heading hierarchy), không dùng `style={{}}`, không dùng raw Tailwind colors, không dùng legacy tokens, không dùng `uppercase`, không dùng chữ `< 12px` (`text-xs` tối thiểu), tuyệt đối không bao giờ lồng `<button>` trong `<button>`, và đặt làm sibling bên ngoài `<DialogTitle>` trên mọi Dialog.
3. **Độ Phủ Toàn Bộ 100% Tính Năng Novelcrafter (Desktop & Mobile `375px`)**:
   - Phủ đủ 6 nhóm: Viết bản thảo & Toolbar (`15` topics), Cột trái & Cột phải (`5` topics), Tab Dàn ý (`3` topics), Tab Ma trận (`2` topics), Tab Hồ sơ Truyện & Unified Codex (`11` topics), Xuất bản / Sao lưu / Cài đặt AI & Prompt Studio (`8` topics).
   - Bảo toàn 100% hợp đồng A11y và bộ test nhạy cảm hiện có (`src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx:124` giữ nguyên đúng `5` interactive controls trong `<header>`, `NovelcrafterA11yNames.test.tsx`, `ChapterAiToolbar.test.tsx`, `StoryBibleWorkspace.test.tsx`, `UnifiedCodexWorkspace.test.tsx`, `NovelcrafterAiSettingsWorkspace.test.tsx`, `NovelcrafterOutlineDetailPanel.test.tsx`, `NovelcrafterPlotMatrixView.test.tsx`, `NovelcrafterWorkshopChatPane.test.tsx`), ngoại trừ cập nhật **Loại C (Approved Spec Change)** duy nhất tại `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:100` (`2` buttons khi `chapters={[]}`: `Thêm chương` + `nc-help-btn-outline_board`).

#### 1.2 Out of Scope (What We're NOT Doing)

- Không thay đổi cấu trúc database Supabase, không thêm migration SQL, không chạm `*.server.ts` hoặc `src/app/api/**`.
- Không thêm nút `?` trực tiếp vào thẻ `<header>` của `NovelcrafterTopBar.tsx` (bảo toàn bất biến 5 interactive controls tại `src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx:124`); hướng dẫn Xuất bản & Sao lưu đặt bên trong `NovelcrafterTopBarMenu.tsx`.
- Không tạo hệ thống tour/onboarding đa bước có lưu trạng thái database hay `localStorage`.
- Không gỡ bỏ hoặc viết lại `QuickCheckGuideSection.tsx` (tab Hướng dẫn chi tiết 5 mục của Kiểm tra nhanh); nút `?` trên `ChapterQuickCheckDialog` đóng vai trò tóm tắt nhanh tại chỗ bổ trợ cho tab Hướng dẫn chi tiết.
- Không thêm thư viện npm mới vào `package.json`.
- Không thay đổi logic nghiệp vụ AI streaming, autosave, DnD, Codex context engine, hay Plot Matrix calculation.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Tài liệu / Skill đã đọc (`read_file`)                                         | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                                                                                                                                                                                              |
| :---------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/rules/01-coding.md`                                                  | Strict TypeScript (cấm `any`), co-located test bắt buộc cho `src/lib/features/novelcrafter/helpTopics.ts`, giữ mọi file UI `<= 500` dòng và `src/lib/` `<= 400` dòng (kiểm soát riêng `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:473`, `src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx:474`, `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:469`). |
| `.agents/rules/02-quality.md`                                                 | Quy trình Pre-Work, lệnh verify PowerShell dùng `;`, Test Failure Triage (cấm hạ chuẩn test hiện có), và bắt buộc Playwright Visual QA Gate chụp Desktop `1440px` + Mobile `375px` × Dark/Light rồi dùng `read_file` soi từng ảnh.                                                                                                                                                                              |
| `.agents/rules/03-ui.md`                                                      | Chỉ dùng token ngữ nghĩa Vikini 3.0 (`--muted`, `--accent`, `--surface`, `--raised`, `--soft`, `--line`, `--text`, `--ring`), không dùng `style={{}}`, không dùng raw colors, tối thiểu `text-xs` (`12px`), `w-[min(300px,calc(100vw-2rem))]`, `Lucide` (`HelpCircle`) kèm `aria-label` và `focus-visible:ring-2 focus-visible:ring-(--ring)`.                                                                  |
| `.agents/rules/04-bilingual.md` & `.agents/skills/add-translation/SKILL.md`   | Chỉ dùng `useLanguage()` + `t("key")`; khóa dịch thêm đối xứng đồng thời trên `vi.ts` và `en.ts`; tuân thủ Fixed Bilingual UI Glossary (`Hồ sơ Truyện`, `Phân cảnh`, `Hủy`, `Model`, `Ngữ cảnh`, `Prompt`, `Gem`, `Persona`) và STE-lite microcopy.                                                                                                                                                             |
| `.agents/rules/05-plan-review.md` & `.agents/agents/reviewer/evidence-bar.md` | Khai báo đầy đủ 10 mục, `[SRC]` thật trên file repo, phân định `CRITIC_REQUIRED no`, bổ sung Wiring Probes và Negative Probes tường minh, gắn technical control cho mọi rủi ro Cao/Trung bình.                                                                                                                                                                                                                  |
| `.agents/rules/06-writing-style.md`                                           | Diễn đạt kế hoạch theo STE-lite (active voice, 1 câu 1 ý, không từ fluff, giữ nguyên đường dẫn/symbol/CLI).                                                                                                                                                                                                                                                                                                     |
| `.agents/skills/emil-design-eng/SKILL.md`                                     | Nút `?` có phản hồi nhấn nhẹ (`active:scale-95`), chỉ transition thuộc tính cụ thể (`transition-colors`), Popover giữ `origin-(--radix-popover-content-transform-origin)` từ `src/components/ui/popover.tsx:22`, không thêm animation thừa cho thao tác bàn phím.                                                                                                                                               |
| `docs/features.md` (§2.12, lines 382–425)                                     | Đối chiếu danh mục toàn bộ tính năng Novelcrafter Giai đoạn 1–4 để đảm bảo 44 topic bao phủ 100% không bỏ sót.                                                                                                                                                                                                                                                                                                  |

---

### 3. Assumptions & Cross-Task Dependencies

#### 3.1 Assumptions (kèm bằng chứng `[SRC]`)

1. **Radix Popover đã có sẵn và hỗ trợ `modal`, `collisionPadding`, `avoidCollisions`, `side`, `align`**:
   - `[SRC] src/components/ui/popover.tsx:12-28`: `PopoverContent` bọc `PopoverPrimitive.Portal` + `PopoverPrimitive.Content`, chuyển tiếp toàn bộ `...props`, đã cấu hình `z-(--z-popover)`, `origin-(--radix-popover-content-transform-origin)` và `max-w-[min(var(--radix-popover-content-available-width,100vw),calc(100vw-2rem))]`.
   - `[SRC] node_modules/@radix-ui/react-popover/dist/index.d.ts:10-16,40-53` và `[SRC] node_modules/@radix-ui/react-popper/dist/index.d.ts:22-35`: xác nhận `PopoverProps.modal?: boolean` và `PopperContentProps` hỗ trợ `side`, `align`, `sideOffset`, `avoidCollisions`, `collisionPadding`.
2. **Biểu tượng `HelpCircle` đã sẵn sàng trong `lucide-react@^0.562.0`**:
   - `[SRC] package.json:71` khai báo `"lucide-react": "^0.562.0"`.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterTopBarMenu.tsx:13` và `[SRC] src/app/features/novelcrafter/components/ChapterQuickCheckDialog.tsx:10` đang import trực tiếp `HelpCircle` từ `"lucide-react"`.
3. **Compile-time key parity cho `vi.ts` và `en.ts` được cưỡng chế sẵn bởi TypeScript**:
   - `[SRC] src/lib/utils/translations/index.ts:5,24-34`: `TranslationKey = keyof typeof en` và `_AssertTranslationsParity` báo lỗi biên dịch ngay khi `vi.ts` và `en.ts` lệch bất kỳ key nào.
4. **ESLint `vikini-design/*` đang bật ở mức `error` cho toàn bộ `src/**/\*.{ts,tsx}` (trừ test)\*\*:
   - `[SRC] eslint.config.mjs:119-144` và `[SRC] scripts/vikini-design-lint.mjs:117-144`: cưỡng chế `no-raw-tailwind-colors`, `no-legacy-tokens`, `no-sub-12px-text`, `no-uppercase`.
5. **Giới hạn kích thước các file lớn nhất sắp chạm hiện vẫn dưới ngưỡng 500 dòng**:
   - `[SRC] src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:473` (`473` dòng).
   - `[SRC] src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx:474` (`474` dòng).
   - `[SRC] src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:469` (`469` dòng).
   - `[SRC] src/app/features/novelcrafter/components/ChapterQuickCheckDialog.tsx:428` (`428` dòng).
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx:418` (`418` dòng).
   - Mọi file UI còn lại đều `<= 373` dòng (`src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:373`, `src/app/features/novelcrafter/components/NovelcrafterInheritanceTable.tsx:366`, `src/app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.tsx:360`, `src/app/features/novelcrafter/components/ChapterFindReplaceBar.tsx:356`, `src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx:349`, `src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx:344`, `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx:318`).
6. **Ràng buộc test, event dispatch & focus hiện có nhạy cảm với cấu trúc DOM**:
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx:124`: đếm chính xác `5` controls (`button, a, input`) trong `<header>`.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:90-102`: TC-07 đếm chặt `screen.getAllByRole("button")` khi `chapters={[]}` (`toHaveLength(1)` hiện tại); thêm nút `?` `outline_board` yêu cầu cập nhật **Loại C** sang `toHaveLength(2)` và xác nhận tường minh cả `Thêm chương` lẫn `nc-help-btn-outline_board`.
   - `[SRC] node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`: Radix `DismissableLayer` đăng ký `ownerDocument.addEventListener("keydown", handleKeyDown, { capture: true })` chạy trước React bubbling `onKeyDown`; `NovelcrafterInlineHelpRow` phải chặn `Escape` trên `window` ở capture phase (`window.addEventListener("keydown", ..., { capture: true })`) khi `open === true` và dọn sạch khi đóng/unmount.
   - `[SRC] src/lib/features/novelcrafter/tiptapSlashPlugin.ts:101-105` & `[SRC] src/app/features/novelcrafter/components/EditorSlashMenu.tsx:57-64`: Tiptap đóng ngay Slash Menu khi `!view.hasFocus()` và `role="listbox"` chỉ được chứa `role="option"`; do đó `EditorSlashMenu` phải tách `role="listbox"` xuống `<div>` bọc riêng danh sách options và dùng `NovelcrafterInlineHelpRow` (`preserveFocus`) thay cho Radix Popover.
   - `[SRC] src/app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx:34-39,75-76`: yêu cầu `0` thẻ `<h1>` và đúng `1` thẻ `<h2>`.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterAiSettingsWorkspace.test.tsx:83-86,193-200,270-278,373`: đếm đúng `6` nút `button[aria-expanded]` trong `PromptStudioActionList`, yêu cầu giữ đúng heading `h1`/`h2`/`h3`, và giữ `div[data-context-node]` không có button thừa.
   - `[SRC] src/app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.test.tsx:80,84`: yêu cầu đúng `1` thẻ `<aside>` trong `NovelcrafterRightPane`.
   - `[SRC] src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx:80-95`: tiêu đề mục Hồ sơ Truyện hiện nằm bên trong `<button onClick={onToggle}>` — bắt buộc đặt `<NovelcrafterHelpButton>` làm **sibling** ngay bên ngoài `<button>` đó để tránh nested `<button>`.
   - `[SRC] src/app/features/novelcrafter/components/ChapterQuickCheckDialog.tsx:232-238`, `[SRC] src/app/features/novelcrafter/components/ChapterSnapshotsModal.tsx:77-83`, `[SRC] src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx:55-58`: đặt `<NovelcrafterHelpButton>` làm **sibling bên ngoài** `<DialogTitle>` để giữ sạch `aria-labelledby` của Dialog.

#### 3.2 Cross-Task Dependencies

- Phụ thuộc vào toàn bộ các component Giai đoạn 1–4 đã tồn tại trên đĩa (`UnifiedCodexWorkspace.tsx`, `CodexEntryDetailPanel.tsx`, `CodexProgressionsSection.tsx`, `CodexAutoExtractModal.tsx`, `NovelcrafterWorkshopChatPane.tsx`, `NovelcrafterPlotMatrixView.tsx`, `PlotMatrixCellPopover.tsx`, `PromptStudioTestRunPanel.tsx`, `NovelcrafterMobileUtilityBar.tsx`, `NovelcrafterMobileAiSheet.tsx`, `SceneBeatNodeView.tsx`, `EditorSlashMenu.tsx`, `InlineAiDiffBar.tsx`, `ChapterFindReplaceBar.tsx`, `WritingGoalSprintPopover.tsx`, `FocusModeStatusBar.tsx`).
- Không có dependency chéo tới các tính năng ngoài Novelcrafter (`chat`, `image-gen`, `admin`, `projects`).

---

### 4. Bảng Verified Versions

| Package / Platform                                                  | Version trong dự án               | Nguồn xác minh                                                                                                                                                   | Ghi chú tương thích 2026                                                                                     |
| :------------------------------------------------------------------ | :-------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| `next`                                                              | `^16.5.1`                         | `[SRC] package.json:73`                                                                                                                                          | App Router `"use client"` boundary cho `NovelcrafterHelpButton.tsx`                                          |
| `react` / `react-dom`                                               | `^19.2.3`                         | `[SRC] package.json:78-79`                                                                                                                                       | `useId()` ổn định cho `aria-controls` ở `NovelcrafterInlineHelpRow`                                          |
| `typescript`                                                        | `^5.9.3`                          | `[SRC] package.json:124`                                                                                                                                         | `as const` + `keyof typeof en` bắt thiếu translation key tại compile time                                    |
| `tailwindcss`                                                       | `^4.1.18`                         | `[SRC] package.json:122`                                                                                                                                         | Dùng cú pháp arbitrary CSS var `text-(--muted)`, `bg-(--surface)`, `w-[min(300px,calc(100vw-2rem))]`         |
| `@radix-ui/react-popover`                                           | `^1.1.15`                         | `[SRC] package.json:49`, `[SRC] node_modules/@radix-ui/react-popover/dist/index.d.ts:10-53`, `[URL] https://www.radix-ui.com/primitives/docs/components/popover` | Hỗ trợ `modal={false}`, `collisionPadding`, `avoidCollisions`, keyboard `Enter`/`Space`/`Esc` chuẩn WAI-ARIA |
| `@radix-ui/react-dropdown-menu`                                     | `^2.1.16`                         | `[SRC] package.json:47`                                                                                                                                          | Dùng `NovelcrafterInlineHelpRow` bên trong `DropdownMenuContent` để tránh xung đột `DismissableLayer`        |
| `lucide-react`                                                      | `^0.562.0`                        | `[SRC] package.json:71`, `[SRC] src/app/features/novelcrafter/components/NovelcrafterTopBarMenu.tsx:13`, `[URL] https://lucide.dev/icons/circle-help`            | Xuất trực tiếp `HelpCircle` tương thích 100% trên bản `0.562.0` đang cài                                     |
| `vitest` / `@testing-library/react` / `@testing-library/user-event` | `^4.1.12` / `^16.3.1` / `^14.6.1` | `[SRC] package.json:97-98,126`                                                                                                                                   | Kiểm thử đơn vị & tương tác bàn phím/click trong `jsdom`                                                     |
| `@playwright/test` / `axe-core`                                     | `^1.62.1` / `4.11.1`              | `[SRC] package.json:95,108`                                                                                                                                      | Chụp ảnh Visual QA (`scripts/visual-qa-runner.mjs`) & kiểm tra a11y + overflow `375px` / `1440px`            |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### 5.1 Tạo mới (`[NEW]`)

1. `[NEW] src/lib/features/novelcrafter/helpTopics.ts` — Registry thuần type-safe định nghĩa 44 `NovelcrafterHelpTopicId`, `NOVELCRAFTER_HELP_TOPICS`, `getNovelcrafterHelpTopic()`, `listNovelcrafterHelpTopicsByGroup()`, và `validateHelpTopicsCatalog()` (`~295` dòng, `<= 400`).
2. `[NEW] src/lib/features/novelcrafter/helpTopics.test.ts` — Co-located unit test xác minh 100% đối xứng VI/EN, không chuỗi rỗng, không trùng key, tuân thủ thuật ngữ cố định và Negative Probes cho `validateHelpTopicsCatalog()`.
3. `[NEW] src/app/features/novelcrafter/components/NovelcrafterHelpButton.tsx` — Component dùng chung export `NovelcrafterHelpButton` (Radix Popover) và `NovelcrafterInlineHelpRow` (inline disclosure cho DropdownMenu/Popover nổi), cùng 1 nút tròn `HelpCircle` và `HelpTopicBody` (`~185` dòng, `<= 400`).
4. `[NEW] src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx` — Co-located component test kiểm chứng click, `Enter`/`Space`/`Esc` focus return, `e.stopPropagation()` không kích hoạt parent click/collapse, không lồng `<button>`, và chế độ `NovelcrafterInlineHelpRow`.

#### 5.2 Chỉnh sửa (`[MODIFY]`)

**Dịch thuật & Tài liệu sống:** 5. `[MODIFY] src/lib/utils/translations/vi.ts` — Thêm khóa chung (`novelcrafterHelpButtonAria`, `novelcrafterHelpHowToLabel`, `novelcrafterHelpCloseAria`) và `44 × 3 = 132` khóa trợ giúp tiếng Việt chuẩn glossary (`Hồ sơ Truyện`, `Phân cảnh`, `Hủy`), tổng `135` khóa. 6. `[MODIFY] src/lib/utils/translations/en.ts` — Thêm khóa tương ứng 1:1 tiếng Anh (`135` khóa tổng). 7. `[MODIFY] docs/features.md` — Bổ sung mục Contextual Help Icons (`helpTopics.ts`, `NovelcrafterHelpButton.tsx`) vào §2.12 Novelcrafter Studio. 8. `[MODIFY] docs/CHANGELOG.md` — Ghi nhận hạng mục Giai đoạn 5.

**Nhóm A — Viết bản thảo & Toolbar (15 topics trên 15 components):** 9. `[MODIFY] src/app/features/novelcrafter/components/ChapterAiToolbar.tsx` — Thêm `<NovelcrafterHelpButton topicId="draft_chapter" side="bottom" align="start" />` cạnh nút Viết bản nháp chương (giữ `<= 485` dòng, hiện `473`). 10. `[MODIFY] src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx` — Thêm `<NovelcrafterInlineHelpRow topicId="write_continue" />` ở đầu menu `write` và `<NovelcrafterInlineHelpRow topicId="feedback_ai" />` ở đầu menu `feedback` (dùng chung Desktop + Mobile AI Sheet). 11. `[MODIFY] src/app/features/novelcrafter/components/ChapterAiBrainstormMenu.tsx` — Thêm `<NovelcrafterInlineHelpRow topicId="brainstorm" />` ở đầu menu `brainstorm` (dùng chung Desktop + Mobile AI Sheet). 12. `[MODIFY] src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx` — Thêm `<NovelcrafterHelpButton topicId="feedback_ai" side="bottom" align="end" />` ở thanh tiêu đề của Bảng nhận xét (giữ `<= 485` dòng, hiện `474`). 13. `[MODIFY] src/app/features/novelcrafter/components/ChapterQuickCheckDialog.tsx` — Đặt `<NovelcrafterHelpButton topicId="quick_check" side="bottom" align="start" />` làm sibling **bên ngoài** `<DialogTitle>` (trong flex wrapper ở `DialogHeader`) để không nối `aria-label` nút `?` vào `aria-labelledby` của Dialog. 14. `[MODIFY] src/app/features/novelcrafter/components/ChapterFormatMenu.tsx` — Thêm `<NovelcrafterInlineHelpRow topicId="format_menu" />` đầu `DropdownMenuContent` (dùng chung Desktop + Mobile Utility Bar). 15. `[MODIFY] src/app/features/novelcrafter/components/ManuscriptTypographyMenu.tsx` — Thay dòng tiêu đề `novelcrafterTypographyTitle` bằng `<NovelcrafterInlineHelpRow topicId="typography" />` (dùng chung Desktop + Mobile Utility Bar). 16. `[MODIFY] src/app/features/novelcrafter/components/SceneBeatNodeView.tsx` — Thêm `<NovelcrafterHelpButton topicId="scene_beats_inline" side="bottom" align="start" />` làm sibling cạnh nút thu gọn Nhịp cảnh AI. 17. `[MODIFY] src/app/features/novelcrafter/components/EditorSlashMenu.tsx` — Tách `role="listbox"` xuống `<div>` chỉ bọc danh sách `items` (`role="option"`) nhằm tuân thủ WAI-ARIA `aria-required-children`, và đặt `<NovelcrafterInlineHelpRow topicId="scene_beats_inline" preserveFocus />` ở header **bên ngoài** `role="listbox"` (không dùng Radix Popover, giữ `onMouseDown={(e) => e.preventDefault()}` để không làm Tiptap mất focus `!view.hasFocus()`). 18. `[MODIFY] src/app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx` — Thêm `<NovelcrafterHelpButton topicId="chapter_beats_card" side="bottom" align="start" />` cạnh nhãn `novelcrafterChapterBeatsLabel`. 19. `[MODIFY] src/app/features/novelcrafter/components/ChapterSnapshotsModal.tsx` — Đặt `<NovelcrafterHelpButton topicId="snapshots" side="bottom" align="start" />` làm sibling **bên ngoài** `<DialogTitle>` trong flex wrapper ở `DialogHeader`. 20. `[MODIFY] src/app/features/novelcrafter/components/ChapterFindReplaceBar.tsx` — Thêm `<NovelcrafterHelpButton topicId="find_replace" side="bottom" align="end" />` cạnh nút đóng `X`. 21. `[MODIFY] src/app/features/novelcrafter/components/WritingGoalSprintPopover.tsx` — Thay tiêu đề `novelcrafterGoalsTitle` bằng `<NovelcrafterInlineHelpRow topicId="goals_sprint" />` (dùng chung Desktop + Mobile Utility Bar). 22. `[MODIFY] src/app/features/novelcrafter/components/FocusModeStatusBar.tsx` — Thêm `<NovelcrafterHelpButton topicId="focus_mode" side="bottom" align="end" />` cạnh nút Thoát chế độ tập trung. 23. `[MODIFY] src/app/features/novelcrafter/components/ChapterEmptyStateActions.tsx` — Thêm `<NovelcrafterHelpButton topicId="draft_chapter" side="bottom" align="start" />` cạnh nhãn `novelcrafterEmptyChapterTitle`. 24. `[MODIFY] src/app/features/novelcrafter/components/ChapterSelectionToolbar.tsx` — Thêm `<NovelcrafterHelpButton topicId="selection_bubble" side="top" align="end" preserveFocus />` ở cuối thanh nút nổi bôi đen (dùng `onMouseDown={(e) => e.preventDefault()}` + `onOpenAutoFocus={(e) => e.preventDefault()}` để không làm mất vùng bôi đen `window.getSelection()` của Tiptap). 25. `[MODIFY] src/app/features/novelcrafter/components/InlineAiDiffBar.tsx` — Thêm `<NovelcrafterHelpButton topicId="inline_ai_diff" side="top" align="end" />` trên thanh duyệt diff AI. 26. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterMobileUtilityBar.tsx` — Thêm `<NovelcrafterHelpButton topicId="focus_mode" side="bottom" align="end" />` cuối thanh tiện ích Mobile (`375px`). 27. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterMobileAiSheet.tsx` — Thêm `<NovelcrafterHelpButton topicId="draft_chapter" side="bottom" align="start" />` cạnh nút Viết bản nháp chương trong header của Mobile AI Sheet.

**Nhóm B — Cột trái & Cột phải (5 topics trên 4 components):** 28. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx` — Thêm `<NovelcrafterHelpButton topicId="chapter_navigator" side="bottom" align="start" />` cạnh nhãn `novelcrafterChaptersTab` (Desktop + Mobile Sheet). 29. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx` — Thêm `<NovelcrafterHelpButton topicId="history_cards" side="bottom" align="start" />` cạnh tiêu đề `novelcrafterHistoryTitle` (Desktop + Mobile Sheet). 30. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterAiComposer.tsx` — Thêm `<NovelcrafterHelpButton topicId="freeform_composer" side="top" align="end" />` cạnh nhãn độ dài (khi viết tiếp) hoặc chip đoạn chọn (khi viết lại). 31. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.tsx` — Thêm `<NovelcrafterHelpButton topicId="workshop_chat" side="bottom" align="start" />` ở thanh công cụ đầu pane và `<NovelcrafterHelpButton topicId="workshop_context" side="top" align="start" />` cạnh nhãn `novelcrafterWorkshopChipsLabel`.

**Nhóm C — Tab Dàn ý (`3` topics trên 2 components):** 32. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx` — Thêm `<NovelcrafterHelpButton topicId="outline_board" side="bottom" align="start" />` cạnh dòng `statsLabel`. 33. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx` — Thêm `<NovelcrafterHelpButton topicId="outline_chapter_detail" side="bottom" align="start" />` cạnh `novelcrafterChapterBeatsLabel` và `<NovelcrafterHelpButton topicId="outline_ai_context" side="top" align="start" />` cạnh `novelcrafterOutlineAiContextTitle`.

**Nhóm D — Tab Ma trận (`2` topics trên 2 components):** 34. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterPlotMatrixView.tsx` — Thêm `<NovelcrafterHelpButton topicId="plot_matrix" side="bottom" align="start" />` cạnh tiêu đề `novelcrafterMatrixTitle`. 35. `[MODIFY] src/app/features/novelcrafter/components/PlotMatrixCellPopover.tsx` — Thêm `<NovelcrafterHelpButton topicId="plot_matrix_cell" side="bottom" align="end" />` cạnh tiêu đề ô `{entityName} · {chapterTitle}`.

**Nhóm E — Tab Hồ sơ Truyện & Unified Codex (`11` topics trên 5 components):** 36. `[MODIFY] src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx` — Thêm prop tùy chọn `helpTopicId?: NovelcrafterHelpTopicId`; đặt `<NovelcrafterHelpButton topicId={helpTopicId} side="bottom" align="start" />` làm **sibling** ngay bên ngoài `<button aria-expanded={isOpen} onClick={onToggle}>` (không lồng `<button>` trong `<button>`). 37. `[MODIFY] src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx` — Truyền `helpTopicId` (`bible_braindump`, `bible_genre`, `bible_style`, `bible_synopsis`, `bible_outline`) cho 5 thẻ `StoryBibleSectionCard`. 38. `[MODIFY] src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx` — Thêm `<NovelcrafterHelpButton topicId="codex_overview" side="bottom" align="start" />` cạnh `novelcrafterCodexTitle` và `<NovelcrafterHelpButton topicId="codex_auto_extract" side="bottom" align="end" />` cạnh nút `Quét bản thảo tạo Codex`. 39. `[MODIFY] src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx` — Đặt `<NovelcrafterHelpButton topicId="codex_auto_extract" side="bottom" align="start" />` làm sibling **bên ngoài** `<DialogTitle>` trong flex wrapper ở `DialogHeader`. 40. `[MODIFY] src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx` — Thêm 3 nút `<NovelcrafterHelpButton>` cho `codex_always_include` (header controls), `codex_relations` (nhãn Quan hệ), và `codex_private_notes` (nhãn Bí mật & Ghi chú riêng tư) — giữ `<= 490` dòng (hiện `469`). 41. `[MODIFY] src/app/features/novelcrafter/components/CodexProgressionsSection.tsx` — Thêm `<NovelcrafterHelpButton topicId="codex_progressions" side="top" align="start" />` cạnh `novelcrafterCodexProgressionsTitle`.

**Nhóm F — Xuất bản, Sao lưu, Cài đặt AI & Prompt Studio (`8` topics trên 8 components):** 42. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterTopBarMenu.tsx` — Thêm `<NovelcrafterInlineHelpRow topicId="export_backup" />` thay cho `DropdownMenuLabel` đơn thuần của mục Xuất bản & Sao lưu (không thay đổi số controls trên `<header>` của `NovelcrafterTopBar.tsx`). 43. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterInheritanceTable.tsx` — Thêm `<NovelcrafterHelpButton topicId="ai_inheritance" side="bottom" align="start" />` cạnh tiêu đề `novelcrafterRoutingTitle`. 44. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterAiSettingsWorkspace.tsx` — Thêm `<NovelcrafterHelpButton topicId="prompt_inspector" side="bottom" align="start" />` cạnh nhãn `novelcrafterPromptInspectorToggleLabel`. 45. `[MODIFY] src/app/features/novelcrafter/components/prompt-studio/PromptStudioActionEditor.tsx` — Thêm `<NovelcrafterHelpButton topicId="prompt_studio_directive" side="bottom" align="start" />` cạnh nhãn `novelcrafterPromptStudioDirectiveLabel`. 46. `[MODIFY] src/app/features/novelcrafter/components/prompt-studio/PromptStudioContextToggles.tsx` — Thêm `<NovelcrafterHelpButton topicId="prompt_studio_context" side="bottom" align="start" />` cạnh nhãn `novelcrafterPromptStudioContextShort` (bên ngoài các chip `[data-context-node]`). 47. `[MODIFY] src/app/features/novelcrafter/components/prompt-studio/PromptStudioPresetBar.tsx` — Dùng `<NovelcrafterInlineHelpRow topicId="prompt_studio_presets" />` ở đầu `DropdownMenuContent`. 48. `[MODIFY] src/app/features/novelcrafter/components/prompt-studio/PromptStudioXmlPreview.tsx` — Thêm `<NovelcrafterHelpButton topicId="prompt_studio_xml_preview" side="bottom" align="start" />` cạnh nhãn `novelcrafterPromptStudioPreviewShort`. 49. `[MODIFY] src/app/features/novelcrafter/components/prompt-studio/PromptStudioTestRunPanel.tsx` — Thêm `<NovelcrafterHelpButton topicId="prompt_studio_test_run" side="top" align="start" />` cạnh `novelcrafterPromptStudioTestRunTitle`.

**Cập nhật Test theo Loại C (Approved Spec Change):** 50. `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx` — Cập nhật TC-07 (`line 100`) theo Loại C: khi `chapters={[]}`, kỳ vọng đúng `2` nút (`Thêm chương` và `nc-help-btn-outline_board`), giữ nguyên toàn bộ các assertion khác.

_(Không có file `[DELETE]`.)_

---

### 6. Caller-First Design Sketch

#### 6.1 Domain Registry (`src/lib/features/novelcrafter/helpTopics.ts`)

```ts
import type { TranslationKey } from "@/lib/utils/translations";

export type NovelcrafterHelpTopicGroup =
  | "writing"
  | "sidepanes"
  | "outline"
  | "matrix"
  | "bible_codex"
  | "settings_publish";

export const NOVELCRAFTER_HELP_TOPIC_IDS = [
  // writing (15)
  "draft_chapter",
  "write_continue",
  "feedback_ai",
  "brainstorm",
  "quick_check",
  "format_menu",
  "typography",
  "scene_beats_inline",
  "chapter_beats_card",
  "snapshots",
  "find_replace",
  "goals_sprint",
  "focus_mode",
  "selection_bubble",
  "inline_ai_diff",
  // sidepanes (5)
  "chapter_navigator",
  "history_cards",
  "freeform_composer",
  "workshop_chat",
  "workshop_context",
  // outline (3)
  "outline_board",
  "outline_chapter_detail",
  "outline_ai_context",
  // matrix (2)
  "plot_matrix",
  "plot_matrix_cell",
  // bible_codex (11)
  "bible_braindump",
  "bible_genre",
  "bible_style",
  "bible_synopsis",
  "bible_outline",
  "codex_overview",
  "codex_auto_extract",
  "codex_always_include",
  "codex_relations",
  "codex_private_notes",
  "codex_progressions",
  // settings_publish (8)
  "export_backup",
  "ai_inheritance",
  "prompt_inspector",
  "prompt_studio_directive",
  "prompt_studio_context",
  "prompt_studio_presets",
  "prompt_studio_xml_preview",
  "prompt_studio_test_run",
] as const;

export type NovelcrafterHelpTopicId = (typeof NOVELCRAFTER_HELP_TOPIC_IDS)[number];

export interface NovelcrafterHelpTopic {
  readonly id: NovelcrafterHelpTopicId;
  readonly group: NovelcrafterHelpTopicGroup;
  readonly titleKey: TranslationKey;
  readonly summaryKey: TranslationKey;
  readonly howToUseKey: TranslationKey;
  readonly shortcut?: string;
}

export interface HelpTopicsValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export function getNovelcrafterHelpTopic(id: NovelcrafterHelpTopicId): NovelcrafterHelpTopic;
export function listNovelcrafterHelpTopicsByGroup(
  group: NovelcrafterHelpTopicGroup
): readonly NovelcrafterHelpTopic[];
export function validateHelpTopicsCatalog(
  topics: Readonly<Record<string, Omit<NovelcrafterHelpTopic, "id"> & { id: string }>>,
  viDict: Readonly<Record<string, string>>,
  enDict: Readonly<Record<string, string>>
): HelpTopicsValidationResult;
```

#### 6.2 Shared UI Components (`src/app/features/novelcrafter/components/NovelcrafterHelpButton.tsx`)

```tsx
export interface NovelcrafterHelpButtonProps {
  topicId: NovelcrafterHelpTopicId;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  size?: "sm" | "md";
  preserveFocus?: boolean;
  className?: string;
}

export interface NovelcrafterInlineHelpRowProps {
  topicId: NovelcrafterHelpTopicId;
  label?: React.ReactNode;
  size?: "sm" | "md";
  preserveFocus?: boolean;
  className?: string;
}

// Cách gọi ở surface chính (Card, Panel, Toolbar):
<div className="flex items-center gap-1.5 min-w-0">
  <span className="text-xs font-semibold text-(--text)">{t("novelcrafterCodexRelationsLabel")}</span>
  <NovelcrafterHelpButton topicId="codex_relations" side="top" align="start" />
</div>

// Cách gọi trên Dialog (sibling bên ngoài <DialogTitle> để giữ sạch aria-labelledby):
<div className="flex items-center gap-2 min-w-0">
  <DialogTitle className="flex items-center gap-2 min-w-0">...</DialogTitle>
  <NovelcrafterHelpButton topicId="snapshots" side="bottom" align="start" />
</div>

// Cách gọi ở thẻ có nút collapse (StoryBibleSectionCard — sibling, cấm lồng <button>):
<div className="flex items-start gap-1.5 flex-1 min-w-0">
  <button type="button" aria-expanded={isOpen} onClick={onToggle} className="...">
    ...
  </button>
  {helpTopicId && <NovelcrafterHelpButton topicId={helpTopicId} className="mt-1" />}
</div>

// Cách gọi bên trong DropdownMenu, Popover nổi hoặc EditorSlashMenu:
<NovelcrafterInlineHelpRow
  topicId="typography"
  label={<span className="text-xs font-semibold text-(--text)">{t("novelcrafterTypographyTitle")}</span>}
/>
```

**Hành vi cốt lõi của `NovelcrafterHelpButton` & `NovelcrafterInlineHelpRow`**:

- **Nút kích hoạt chung (`HelpTriggerIconButton`)**:
  - `type="button"`, `aria-label={t("novelcrafterHelpButtonAria").replace("{feature}", title)}`, `data-testid={`nc-help-btn-${topicId}`}`.
  - Styling chuẩn Vikini 3.0: `inline-flex items-center justify-center rounded-full shrink-0 transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)` kết hợp `size === "md" ? "h-6 w-6" : "h-5 w-5"` và màu `isOpen ? "text-(--accent) bg-(--soft)" : "text-(--muted) hover:text-(--accent) hover:bg-(--raised)"`.
  - Icon: `<HelpCircle aria-hidden="true" className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} />`.
  - Sự kiện: `onClick={(e) => { e.stopPropagation(); ... }}`, `onPointerDown={(e) => e.stopPropagation()}`, `onMouseDown={preserveFocus ? (e) => e.preventDefault() : undefined}`, `onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); }}`.
- **Popover mode (`NovelcrafterHelpButton`)**:
  - `<Popover open={open} onOpenChange={setOpen} modal={false}>` + `<PopoverTrigger asChild>` + `<PopoverContent side={side} align={align} sideOffset={6} collisionPadding={12} avoidCollisions data-testid={`nc-help-popover-${topicId}`} onOpenAutoFocus={preserveFocus ? (e) => e.preventDefault() : undefined} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} className="w-[min(300px,calc(100vw-2rem))] p-3.5 space-y-2.5 bg-(--surface) border-(--line) text-(--text)">`.
- **Inline mode (`NovelcrafterInlineHelpRow`)**:
  - Dùng `useState(false)` + `useId()` (`aria-expanded={open}`, `aria-controls={panelId}`), dừng `e.stopPropagation()` trên `onClick`/`onPointerDown`.
  - **Capture-phase `Escape` guard**: Khi `open === true`, đăng ký `window.addEventListener("keydown", onCaptureKeyDown, { capture: true })` trong `useEffect` (chạy trước `ownerDocument` capture phase của Radix `useEscapeKeydown` tại `node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`): nếu `e.key === "Escape"`, gọi `e.preventDefault(); e.stopPropagation(); setOpen(false);` và dọn sạch `window.removeEventListener("keydown", onCaptureKeyDown, { capture: true })` trong `useEffect` cleanup. Nhờ vậy nhấn `Escape` lần 1 chỉ đóng inline help mà giữ mở `DropdownMenu`/`Popover`/`EditorSlashMenu` cha; nhấn `Escape` lần 2 đóng menu/popover cha bình thường.

---

### 7. Các Bước Thực Hiện Tuần Tự

#### Bước 1 — Dịch thuật song ngữ VI/EN & Domain Registry

- [ ] Thêm `3` khóa dùng chung (`novelcrafterHelpButtonAria`, `novelcrafterHelpHowToLabel`, `novelcrafterHelpCloseAria`) và `132` khóa nội dung cho `44` topics (`ncHelp<PascalId>Title`, `ncHelp<PascalId>Summary`, `ncHelp<PascalId>HowTo`) đồng thời vào `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`, tuân thủ STE-lite và Fixed Bilingual UI Glossary (`Hồ sơ Truyện`, `Phân cảnh`, `Hủy`, `Model`, `Ngữ cảnh`, `Prompt`, `Gem`, `Persona`).
- [ ] Tạo `src/lib/features/novelcrafter/helpTopics.ts` định nghĩa `NOVELCRAFTER_HELP_TOPIC_IDS`, `NOVELCRAFTER_HELP_TOPICS`, `getNovelcrafterHelpTopic()`, `listNovelcrafterHelpTopicsByGroup()`, và `validateHelpTopicsCatalog()`.
- [ ] Tạo co-located test `src/lib/features/novelcrafter/helpTopics.test.ts` kiểm thử đầy đủ đối xứng VI/EN, không chuỗi rỗng, không trùng key, glossary check và Negative Probes.
- [ ] Chạy `npm run type-check; npx vitest run src/lib/features/novelcrafter/helpTopics.test.ts`.

#### Bước 2 — Component Dùng Chung `NovelcrafterHelpButton`

- [ ] Tạo `src/app/features/novelcrafter/components/NovelcrafterHelpButton.tsx` export `NovelcrafterHelpButton` (hỗ trợ `preserveFocus`) và `NovelcrafterInlineHelpRow` (hỗ trợ `preserveFocus` + `window` capture-phase `Escape` listener có `useEffect` cleanup; không dùng `style={{}}`, không raw colors, không `<h1>`–`<h6>`, không `< 12px`, không `uppercase`).
- [ ] Tạo co-located test `src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx` kiểm thử Popover mode (click, `Enter`/`Space`/`Esc`, focus restoration, `stopPropagation`, `preserveFocus`), Inline mode nằm trong Radix `DropdownMenu` và Radix `Popover` thật (nhấn `Escape` lần 1 chỉ đóng inline help và giữ mở menu/popover cha, nhấn `Escape` lần 2 đóng menu/popover cha, kiểm tra cleanup khi unmount), và Negative Probe kiểm tra DOM không lồng `<button>` trong `<button>` + `EditorSlashMenu` tách `role="listbox"` đúng chuẩn WAI-ARIA.
- [ ] Chạy `npm run type-check; npx vitest run src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx`.

#### Bước 3 — Tích hợp Nhóm A (Viết bản thảo & Toolbar + Mobile Parity)

- [ ] Gắn `NovelcrafterHelpButton` / `NovelcrafterInlineHelpRow` vào `ChapterAiToolbar.tsx` (`draft_chapter`, giữ `<= 485` dòng), `ChapterAiToolMenus.tsx` (`write_continue`, `feedback_ai`), `ChapterAiBrainstormMenu.tsx` (`brainstorm`), `ChapterFeedbackGutter.tsx` (`feedback_ai`, giữ `<= 485` dòng), `ChapterQuickCheckDialog.tsx` (`quick_check`, sibling ngoài `<DialogTitle>`), `ChapterFormatMenu.tsx` (`format_menu`), `ManuscriptTypographyMenu.tsx` (`typography`).
- [ ] Gắn vào `SceneBeatNodeView.tsx` (`scene_beats_inline`), `EditorSlashMenu.tsx` (tách `role="listbox"` bọc riêng `items` + đặt `<NovelcrafterInlineHelpRow topicId="scene_beats_inline" preserveFocus />` ở header ngoài `role="listbox"`), `ChapterDraftBeatsCard.tsx` (`chapter_beats_card`), `ChapterSnapshotsModal.tsx` (`snapshots`, sibling ngoài `<DialogTitle>`), `ChapterFindReplaceBar.tsx` (`find_replace`), `WritingGoalSprintPopover.tsx` (`goals_sprint`), `FocusModeStatusBar.tsx` (`focus_mode`), `ChapterEmptyStateActions.tsx` (`draft_chapter`), `ChapterSelectionToolbar.tsx` (`selection_bubble`, `preserveFocus`), `InlineAiDiffBar.tsx` (`inline_ai_diff`), `NovelcrafterMobileUtilityBar.tsx` (`focus_mode`), `NovelcrafterMobileAiSheet.tsx` (`draft_chapter`).
- [ ] Chạy `npm run type-check` và các test Nhóm A (`ChapterAiToolbar.test.tsx`, `ChapterFeedbackGutter.test.tsx`, `ChapterQuickCheckDialog.test.tsx`, `ChapterSelectionToolbar.test.tsx`, `ChapterFindReplaceBar.test.tsx`, `ChapterSnapshotsModal.test.tsx`, `WritingGoalSprintPopover.test.tsx`, `ManuscriptTypographyMenu.test.tsx`, `NovelcrafterMobileAiSheet.test.tsx`).

#### Bước 4 — Tích hợp Nhóm B, C, D (Cột trái/phải, Dàn ý, Ma trận)

- [ ] Gắn vào `NovelcrafterLeftNavigator.tsx` (`chapter_navigator`), `NovelcrafterHistoryPane.tsx` (`history_cards`), `NovelcrafterAiComposer.tsx` (`freeform_composer`), `NovelcrafterWorkshopChatPane.tsx` (`workshop_chat`, `workshop_context`).
- [ ] Gắn vào `NovelcrafterOutlineBoard.tsx` (`outline_board`), `NovelcrafterOutlineDetailPanel.tsx` (`outline_chapter_detail`, `outline_ai_context`), và cập nhật Loại C cho `NovelcrafterOutlineBoard.test.tsx` (`TC-07`: `toHaveLength(2)` kiểm tra rõ nút `Thêm chương` + `nc-help-btn-outline_board`).
- [ ] Gắn vào `NovelcrafterPlotMatrixView.tsx` (`plot_matrix`), `PlotMatrixCellPopover.tsx` (`plot_matrix_cell`).
- [ ] Chạy `npm run type-check` và các test Nhóm B–D (`NovelcrafterLeftNavigator.test.tsx`, `NovelcrafterHistoryPane.test.tsx`, `NovelcrafterAiComposer.test.tsx`, `NovelcrafterWorkshopChatPane.test.tsx`, `NovelcrafterOutlineBoard.test.tsx`, `NovelcrafterOutlineDetailPanel.test.tsx`, `NovelcrafterPlotMatrixView.test.tsx`).

#### Bước 5 — Tích hợp Nhóm E & F (Hồ sơ Truyện, Unified Codex, Xuất bản, Cài đặt AI & Prompt Studio)

- [ ] Gắn vào `StoryBibleSectionCard.tsx` (sibling ngoài `<button>` collapse) và truyền 5 `helpTopicId` từ `StoryBibleWorkspace.tsx` (`bible_braindump`, `bible_genre`, `bible_style`, `bible_synopsis`, `bible_outline`).
- [ ] Gắn vào `UnifiedCodexWorkspace.tsx` (`codex_overview`, `codex_auto_extract`), `CodexAutoExtractModal.tsx` (`codex_auto_extract`, sibling ngoài `<DialogTitle>`), `CodexEntryDetailPanel.tsx` (`codex_always_include`, `codex_relations`, `codex_private_notes`, giữ `<= 490` dòng), `CodexProgressionsSection.tsx` (`codex_progressions`).
- [ ] Gắn vào `NovelcrafterTopBarMenu.tsx` (`export_backup`, dùng `NovelcrafterInlineHelpRow`, không chạm `NovelcrafterTopBar.tsx`), `NovelcrafterInheritanceTable.tsx` (`ai_inheritance`), `NovelcrafterAiSettingsWorkspace.tsx` (`prompt_inspector`), `PromptStudioActionEditor.tsx` (`prompt_studio_directive`), `PromptStudioContextToggles.tsx` (`prompt_studio_context`), `PromptStudioPresetBar.tsx` (`prompt_studio_presets`, dùng `NovelcrafterInlineHelpRow`), `PromptStudioXmlPreview.tsx` (`prompt_studio_xml_preview`), `PromptStudioTestRunPanel.tsx` (`prompt_studio_test_run`).
- [ ] Chạy `npm run type-check` và các test Nhóm E–F (`StoryBibleWorkspace.test.tsx`, `UnifiedCodexWorkspace.test.tsx`, `NovelcrafterTopBar.test.tsx`, `NovelcrafterA11yNames.test.tsx`, `NovelcrafterInheritanceTable.test.tsx`, `NovelcrafterAiSettingsWorkspace.test.tsx`, `PromptStudioApp.test.tsx`).

#### Bước 6 — Living Docs, Full Verification & Visual QA Gate

- [ ] Cập nhật `docs/features.md` (§2.12) và `docs/CHANGELOG.md`.
- [ ] Chạy trọn bộ verification: `npm run type-check; npm run lint; npm run test:run`.
- [ ] Chạy Playwright Visual QA qua `node scripts/visual-qa-runner.mjs --script <scratch-script>` chụp `.png` ở Desktop (`1440×900`) & Mobile (`375×812`) × Dark & Light trên cả 4 tab (`Viết`, `Dàn ý`, `Ma trận`, `Hồ sơ`) + `Cài đặt AI` / `Prompt Studio`, kiểm tra `scrollWidth <= innerWidth`, mở vài Popover/Inline Help trên cả Desktop lẫn Mobile, rồi dùng `read_file` tự soi từng ảnh `.png`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| ID         | Thành phần / Luồng                                                                                                 | Input & Điều kiện biên                                                                                                                                                                                                                                | Output & Tiêu chí PASS/FAIL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Failure Mode bắt buộc kiểm tra                                                                                                                                                                  |
| :--------- | :----------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-H01** | `helpTopics.ts` — Completeness & Key Parity                                                                        | `NOVELCRAFTER_HELP_TOPIC_IDS` (`44` IDs), `translations.vi`, `translations.en`                                                                                                                                                                        | `validateHelpTopicsCatalog(NOVELCRAFTER_HELP_TOPICS, vi, en)` trả `{ ok: true, errors: [] }`. Mọi `titleKey`/`summaryKey`/`howToUseKey` tồn tại trên cả `vi` và `en`, `trim().length > 0`, không dùng chung key giữa 2 topic khác nhau.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Nếu thiếu key, rỗng chuỗi, hoặc trùng key -> `ok === false` và `errors` nêu rõ `topicId` + tên khóa lỗi.                                                                                        |
| **TC-H02** | `helpTopics.ts` — Glossary & STE-lite Guard                                                                        | Toàn bộ chuỗi `vi` và `en` của 44 topics                                                                                                                                                                                                              | Không chứa `"Huỷ"` (sai dấu thanh của `"Hủy"`), `"Mô hình"`, `"cơ sở kiến thức"`, `"cơ sở tri thức"`, hay fluff (`"mượt mà"`, `"mạnh mẽ"`, `"toàn diện"`, `"seamlessly"`, `"robust"`, `"crucial"`). Các chuỗi nhắc tới Story Bible/Scene Beats dùng đúng `"Hồ sơ Truyện"` / `"Phân cảnh"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Negative Probe truyền từ điển giả có `"Huỷ"` hoặc chuỗi rỗng `""` vào `validateHelpTopicsCatalog()` phải trả `{ ok: false }` với thông báo lỗi cụ thể.                                          |
| **TC-H03** | `NovelcrafterHelpButton` — Popover Interaction & Keyboard A11y                                                     | Click nút `?`, hoặc focus rồi nhấn `Enter`/`Space`, sau đó nhấn `Escape`                                                                                                                                                                              | Mở `data-testid="nc-help-popover-<id>"` hiển thị đủ Tiêu đề (`<p>`), Tóm tắt, Cách dùng (và `<kbd>` nếu có `shortcut`). `aria-label` chứa tên tính năng. Nhấn `Escape` đóng Popover và trả `document.activeElement` về đúng nút `?`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Nếu Popover không đóng bằng `Escape`, hoặc tạo thẻ `<h1>`–`<h6>`, hoặc `aria-label` trống -> FAIL.                                                                                              |
| **TC-H04** | `NovelcrafterHelpButton` — Parent Event Isolation & No Nested Button                                               | Render `<NovelcrafterHelpButton>` làm sibling cạnh nút collapse trong `StoryBibleSectionCard` và trong 1 wrapper `div onClick={parentClick}`                                                                                                          | Click hoặc `pointerDown` lên nút `?` mở Popover nhưng `parentClick` gọi `0` lần và `onToggle` collapse không chạy. `button.closest("button")` trên mọi `<button>` trong DOM trả về chính nó (zero nested `<button>`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Nếu click `?` làm đóng/mở thẻ cha hoặc tồn tại `<button>` lồng `<button>` -> FAIL.                                                                                                              |
| **TC-H05** | `NovelcrafterInlineHelpRow` — Radix `DropdownMenu`/`Popover` Capture-Phase `Escape` & `EditorSlashMenu` Focus/ARIA | Click nút `?` bên trong Radix `DropdownMenu` thật (`NovelcrafterTopBarMenu`, `ChapterFormatMenu`, `PromptStudioPresetBar`), Radix `Popover` thật (`ManuscriptTypographyMenu`, `WritingGoalSprintPopover`, `ChapterAiToolMenus`), và `EditorSlashMenu` | Mở panel `data-testid="nc-help-panel-<id>"` với `aria-expanded="true"` ngay bên trong container cha; menu/popover cha VẪN MỞ. Nhấn `Escape` lần 1 (`window` capture phase) CHỈ đóng inline help mà menu/popover cha VẪN MỞ; nhấn `Escape` lần 2 đóng menu/popover cha; unmount gỡ sạch `window` listener. Trong `EditorSlashMenu`, header chứa nút `?` nằm **ngoài** `role="listbox"` (mọi con trực tiếp của `role="listbox"` là `role="option"`), `mousedown` trên `?` gọi `preventDefault()` giữ focus Tiptap.                                                                                                                                                                                                                                | Nếu nhấn `Escape` lần 1 làm đóng menu/popover cha, hoặc leak `window` listener sau khi đóng/unmount, hoặc `EditorSlashMenu` chứa nút không phải `role="option"` trong `role="listbox"` -> FAIL. |
| **TC-H06** | Zero Regression & Loại C Approved Spec Change trên Bộ Test Hiện Có                                                 | Chạy toàn bộ test suite Novelcrafter hiện có                                                                                                                                                                                                          | `NovelcrafterTopBar.test.tsx` (`header` đúng `5` controls), `NovelcrafterA11yNames.test.tsx`, `ChapterAiToolbar.test.tsx`, `StoryBibleWorkspace.test.tsx` (`0` `h1`, `1` `h2`), `UnifiedCodexWorkspace.test.tsx`, `NovelcrafterAiSettingsWorkspace.test.tsx` (`6` accordion buttons, `0` button thừa trong chip không có XML), `NovelcrafterOutlineDetailPanel.test.tsx`, `NovelcrafterPlotMatrixView.test.tsx`, `NovelcrafterWorkshopChatPane.test.tsx` (`1` `<aside>`) đạt 100% PASS không sửa assertion. Riêng `NovelcrafterOutlineBoard.test.tsx` TC-07 (`line 100`, **Loại C Approved Spec Change**): với `chapters={[]}`, kỳ vọng đúng `2` buttons (`Thêm chương` và `nc-help-btn-outline_board`), giữ nguyên toàn bộ các assertion khác. | Bất kỳ regression nào ngoài cập nhật Loại C đã duyệt tại `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:100` -> FAIL (Loại A, sửa code ứng dụng).                  |
| **TC-H07** | Mobile & Desktop Responsive + Visual QA                                                                            | Viewport `1440×900` & `375×812` × Dark & Light qua `scripts/visual-qa-runner.mjs`                                                                                                                                                                     | `document.documentElement.scrollWidth <= window.innerWidth` ở mọi tab và khi Popover `?` đang mở; bounding box của Popover nằm gọn trong viewport (`left >= 0`, `right <= innerWidth`); ảnh `.png` đã soi qua `read_file` không bị cắt chữ, không raw key, đủ độ tương phản ở cả Dark/Light.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Tràn ngang, Popover bị cắt khỏi màn hình, hoặc raw translation key -> FAIL.                                                                                                                     |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Co-Located Unit & Component Tests

- `src/lib/features/novelcrafter/helpTopics.test.ts` (co-located cạnh `helpTopics.ts`):
  - Kiểm tra `NOVELCRAFTER_HELP_TOPIC_IDS` có đủ 44 IDs, không trùng lặp, mọi nhóm có `>= 2` topic.
  - Kiểm tra `getNovelcrafterHelpTopic()` và `listNovelcrafterHelpTopicsByGroup()` trả về đúng metadata.
  - Chạy `validateHelpTopicsCatalog(NOVELCRAFTER_HELP_TOPICS, translations.vi, translations.en)` kỳ vọng `{ ok: true, errors: [] }`.
  - **Negative Probes**:
    1. Truyền bản sao `viDict` bị xóa 1 key -> `ok === false`, `errors` chứa tên key thiếu.
    2. Truyền bản sao `viDict` có giá trị chuỗi rỗng `"   "` -> `ok === false`.
    3. Truyền bản sao `viDict` chứa `"Huỷ"` hoặc `"mượt mà"` -> `ok === false` (bắt lỗi glossary/STE-lite).
    4. Truyền catalog có 2 topic dùng trùng `summaryKey` -> `ok === false`.
- `src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx` (co-located cạnh `NovelcrafterHelpButton.tsx`):
  - Kiểm tra `NovelcrafterHelpButton`: render nút `HelpCircle` tròn, có `aria-label`, click mở Popover với đủ Title / Summary / HowTo / Shortcut `<kbd>`, `Escape` đóng và trả focus về nút.
  - Kiểm tra `stopPropagation`: click/pointerDown vào nút `?` bên trong wrapper `onClick={spy}` không gọi `spy`.
  - Kiểm tra không tạo heading `<h1>`–`<h6>` trong Popover.
  - Kiểm tra `NovelcrafterInlineHelpRow` tích hợp trực tiếp bên trong Radix `DropdownMenu` thật và Radix `Popover` thật: mở menu/popover ➔ bấm `?` mở inline help (`aria-expanded="true"`) ➔ nhấn `Escape` lần 1 đóng inline help nhưng menu/popover cha vẫn mở ➔ nhấn `Escape` lần 2 đóng menu/popover cha; spy `window.removeEventListener` xác nhận dọn sạch capture listener khi đóng và khi unmount.
  - Kiểm tra `EditorSlashMenu`: mọi phần tử tương tác bên trong `role="listbox"` đều có `role="option"`, nút `?` nằm ngoài `role="listbox"` và `mouseDown` bị `preventDefault()` để không làm mất focus editor.
  - Kiểm tra `preserveFocus` trên `NovelcrafterHelpButton`: `mouseDown` gọi `preventDefault()` và mở Popover không chuyển focus khỏi phần tử đang có focus.
  - **Negative Probe (Nested Button Guard)**: render `StoryBibleSectionCard` có `helpTopicId="bible_braindump"` và duyệt toàn bộ `container.querySelectorAll("button")` khẳng định `btn.parentElement?.closest("button") === null` và click `?` không gọi `onToggle`.

#### 9.2 Lệnh Xác Minh Chuẩn (PowerShell 5.1 dùng `;`)

```powershell
npm run type-check; npm run lint; npx vitest run src/lib/features/novelcrafter/helpTopics.test.ts src/app/features/novelcrafter/components/NovelcrafterHelpButton.test.tsx src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx src/app/features/novelcrafter/components/ChapterAiToolbar.test.tsx src/app/features/novelcrafter/components/ChapterFeedbackGutter.test.tsx src/app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx src/app/features/novelcrafter/components/UnifiedCodexWorkspace.test.tsx src/app/features/novelcrafter/components/NovelcrafterAiSettingsWorkspace.test.tsx src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.test.tsx src/app/features/novelcrafter/components/NovelcrafterPlotMatrixView.test.tsx src/app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.test.tsx src/app/features/novelcrafter/components/NovelcrafterA11yNames.test.tsx
```

Và trước khi hoàn tất task:

```powershell
npm run type-check; npm run lint; npm run test:run
```

#### 9.3 Wiring Probes & Negative Probes (`.agents/agents/reviewer/evidence-bar.md` §4.5.3)

1. **Wiring Probe 1 — ESLint Vikini Design Tokens & Strict TS**:
   - Lệnh: `npx eslint --print-config src/app/features/novelcrafter/components/NovelcrafterHelpButton.tsx` (sau khi tạo file) và hiện kiểm chứng trên `ChapterAiToolbar.tsx` xác nhận 5 rules đang bật ở mức `error` (`2`): `vikini-design/no-raw-tailwind-colors`, `vikini-design/no-legacy-tokens`, `vikini-design/no-sub-12px-text`, `vikini-design/no-uppercase`, `@typescript-eslint/no-explicit-any`.
2. **Wiring Probe 2 — TypeScript Bidirectional Translation Parity**:
   - `[SRC] src/lib/utils/translations/index.ts:24-34` + lệnh `npm run type-check`: xác nhận compiler kiểm tra chéo `vi.ts` và `en.ts`.
3. **Negative Probe 1 — Catalog Validator (`helpTopics.test.ts`)**:
   - Kiểm chứng thực thi `validateHelpTopicsCatalog` với key thiếu, chuỗi rỗng, trùng key và từ cấm glossary (`"Huỷ"`, `"mượt mà"`) trả `ok: false`.
4. **Negative Probe 2 — Nested `<button>` & Parent Collapse Isolation (`NovelcrafterHelpButton.test.tsx`)**:
   - Render `StoryBibleSectionCard` với `helpTopicId="bible_braindump"`, kiểm tra mọi `<button>` không nằm trong `<button>` cha và click nút `?` không kích hoạt `onToggle`.
5. **Negative Probe 3 — Radix `DismissableLayer` Escape Capture & `EditorSlashMenu` ARIA/Focus (`NovelcrafterHelpButton.test.tsx`)**:
   - Render `NovelcrafterInlineHelpRow` bên trong Radix `DropdownMenu` thật và Radix `Popover` thật, nhấn `Escape` khi inline help mở và xác nhận menu/popover cha không bị đóng nhầm, đồng thời `removeEventListener` dọn sạch sau unmount; render `EditorSlashMenu` xác nhận không có phần tử phi-`option` bên trong `role="listbox"`.
6. **Visual QA Gate (Playwright + `read_file`)**:
   - Chạy `node scripts/visual-qa-runner.mjs --script <scratch-script>` chụp ảnh Desktop (`1440×900`) & Mobile (`375×812`) × Dark & Light ở trạng thái mở Popover `?` và Inline Help, xác nhận `scrollWidth <= innerWidth` và đọc trực tiếp từng ảnh `.png` bằng `read_file`.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro                                                                                                                                                                                                                                                                                            | Mức độ         | Technical Control cụ thể (`[SRC]` / Probe)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1 — Radix `DropdownMenu`/`Popover` cha bị tự đóng khi mở Popover con hoặc nhấn `Escape` (do `ownerDocument` capture phase)**                                                                                                                                                                   | **Cao**        | Bắt buộc dùng `NovelcrafterInlineHelpRow` (không Portal) với `window.addEventListener("keydown", handler, { capture: true })` (chạy trước `node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`) kèm `useEffect` cleanup cho mọi điểm gắn trong `DropdownMenu`/`Popover` nổi (`ChapterFormatMenu.tsx`, `ManuscriptTypographyMenu.tsx`, `WritingGoalSprintPopover.tsx`, `ChapterAiToolMenus.tsx`, `ChapterAiBrainstormMenu.tsx`, `NovelcrafterTopBarMenu.tsx`, `PromptStudioPresetBar.tsx`). Kiểm chứng trực tiếp bằng **TC-H05** và **Negative Probe 3**.                                                                                                                                                                                                          |
| **R2 — Lồng `<button>` trong `<button>` tại thẻ có header là `<button>` (ví dụ `StoryBibleSectionCard`, `SceneBeatNodeView`) gây lỗi HTML/A11y và kích hoạt collapse ngoài ý muốn**                                                                                                               | **Cao**        | Đặt `<NovelcrafterHelpButton>` làm **sibling** bên ngoài `<button onClick={onToggle}>` (`src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx:80-95`, `src/app/features/novelcrafter/components/SceneBeatNodeView.tsx:51-64`), đồng thời chặn `stopPropagation` trên `click`/`pointerDown`/`Enter`/`Space`. Kiểm chứng bắt buộc bằng **Negative Probe 2 (`TC-H04`)**.                                                                                                                                                                                                                                                                                                                                                                                              |
| **R3 — Phá test hiện có nhạy cảm với số lượng button, heading level hoặc cấu trúc chip**                                                                                                                                                                                                          | **Cao**        | Không thêm button vào `<header>` của `NovelcrafterTopBar.tsx` (`src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx:124`); không dùng `<h1>`–`<h6>` trong `HelpTopicBody` (`src/app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx:34-39`, `src/app/features/novelcrafter/components/NovelcrafterAiSettingsWorkspace.test.tsx:193-200`); không thêm button vào bên trong `PromptStudioActionList` hoặc chip `[data-context-node]` (`src/app/features/novelcrafter/components/NovelcrafterAiSettingsWorkspace.test.tsx:83-86,270-278,373`); cập nhật **Loại C** tường minh cho `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:100` (`2` buttons khi rỗng). Kiểm chứng bằng **TC-H06**.                               |
| **R4 — Vượt giới hạn Hard Max `500` dòng trên 3 file UI đã sát ngưỡng (`src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:473`, `src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx:474`, `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:469`)** | **Trung bình** | Tích hợp tối giản qua 1 dòng `<NovelcrafterHelpButton topicId="..." />` mỗi vị trí (dự kiến sau sửa: `~477`, `~477`, `~478` dòng — tất cả `<= 490 < 500`). Nếu bất kỳ file nào tiệm cận `495` dòng khi format Prettier, tách label maps thuần của file đó sang file `*Labels.ts` cùng thư mục (hoặc kiểm tra line count sau edit).                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **R5 — Popover tràn màn hình hoặc gây cuộn ngang trên Mobile `375px`**                                                                                                                                                                                                                            | **Trung bình** | `PopoverContent` dùng `w-[min(300px,calc(100vw-2rem))]` + `collisionPadding={12}` + `avoidCollisions` (`src/components/ui/popover.tsx:22`, `node_modules/@radix-ui/react-popper/dist/index.d.ts:28-30`). Kiểm chứng bằng **TC-H07** Playwright `scrollWidth <= innerWidth` + soi ảnh `.png` ở `375×812`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **R6 — Thiếu khóa dịch VI/EN, chuỗi rỗng, hoặc lệch thuật ngữ cố định (`Hủy` / `Hồ sơ Truyện` / `Phân cảnh`)**                                                                                                                                                                                    | **Trung bình** | TypeScript cưỡng chế compile-time parity qua `TranslationKey` (`src/lib/utils/translations/index.ts:24-34`) kết hợp `validateHelpTopicsCatalog()` chạy trong `helpTopics.test.ts` (**TC-H01**, **TC-H02**, **Negative Probe 1**).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **R7 — Vi phạm design token / typography lint (`vikini-design/*`) hoặc inline `style={{}}`**                                                                                                                                                                                                      | **Trung bình** | Dùng độc quyền Vikini 3.0 tokens (`--muted`, `--accent`, `--surface`, `--raised`, `--soft`, `--line`, `--text`, `--ring`) và `text-xs` (`12px`), xác minh bằng `npm run lint` + **Wiring Probe 1** (`eslint.config.mjs:119-144`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **R8 — Mất focus Tiptap / mất vùng bôi đen hoặc sai ARIA trên `EditorSlashMenu`, `ChapterSelectionToolbar` và 3 Dialog**                                                                                                                                                                          | **Cao**        | Trong `src/app/features/novelcrafter/components/EditorSlashMenu.tsx:57-64`, tách `role="listbox"` bọc riêng `role="option"` và dùng `<NovelcrafterInlineHelpRow preserveFocus />` để tránh `!view.hasFocus()` tại `src/lib/features/novelcrafter/tiptapSlashPlugin.ts:101-105`; trong `ChapterSelectionToolbar.tsx` dùng `preserveFocus` (`onMouseDown` + `onOpenAutoFocus` `preventDefault()`); trên 3 Dialog (`src/app/features/novelcrafter/components/ChapterQuickCheckDialog.tsx:232-238`, `src/app/features/novelcrafter/components/ChapterSnapshotsModal.tsx:77-83`, `src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx:55-58`) đặt `<NovelcrafterHelpButton>` làm sibling bên ngoài `<DialogTitle>`. Kiểm chứng bằng **TC-H05** & **Negative Probe 3**. |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: gemini]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-16-novelcrafter-phase5-contextual-help-icons-plan.md`:
  - Exit code `0` (`[PASS] SECTIONS 7/7`, toàn bộ `LINE_REF` PASS, `[INFO] CRITIC_REQUIRED no`, `VERIFY_PLAN: PASS (0 failures, 0 warnings)`).
- Kiểm chứng lỗi cũ: Không áp dụng (Revision 1).

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                      | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | -------------- | ------- | -------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MAJOR] | `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:100` | [SRC], [CMD] | TC-07 trong test hiện có khẳng định chặt `expect(screen.getAllByRole("button")).toHaveLength(1)` khi `chapters={[]}` (baseline PASS qua `vitest`). Kế hoạch §5 #32 thêm `<NovelcrafterHelpButton topicId="outline_board" />` cạnh `statsLabel` sẽ nâng số `<button>` lên `2`, gây FAIL trực tiếp và mâu thuẫn với TC-H06 (chưa khai báo `[MODIFY] NovelcrafterOutlineBoard.test.tsx` theo Loại C Approved Spec Change). Cần bổ sung file test này vào §5 `[MODIFY]` và ghi rõ Loại C trong TC-H06 (`toHaveLength(2)` + kiểm tra tường minh cả nút `Thêm chương` lẫn `nc-help-btn-outline_board`).                                                                                                                                                                                                   |
| 2   | DEFECT         | [MAJOR] | `node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`              | [SRC], [ADV] | Radix `DismissableLayer` (`node_modules/@radix-ui/react-dismissable-layer/dist/index.mjs:59-67`) đăng ký `ownerDocument.addEventListener("keydown", ..., { capture: true })`, chạy **trước** React bubbling `onKeyDown`. Thiết kế §6.2 / TC-H05 / R1 dùng `e.stopPropagation()` ở React `onKeyDown` trong `NovelcrafterInlineHelpRow` không thể chặn `DismissableLayer` đóng `DropdownMenu`/`Popover` cha khi nhấn `Escape`. Cần đăng ký `window.addEventListener("keydown", handler, { capture: true })` (chạy trước `ownerDocument` capture theo DOM Event Dispatch) chỉ khi `open === true` với `e.preventDefault(); e.stopPropagation(); setOpen(false)` kèm cleanup trong `useEffect`, và kiểm thử TC-H05 bên trong Radix `DropdownMenu`/`Popover` thật.                                       |
| 3   | DEFECT         | [MAJOR] | `src/lib/features/novelcrafter/tiptapSlashPlugin.ts:101-105`                     | [SRC], [ADV] | Hai lỗi tại `src/app/features/novelcrafter/components/EditorSlashMenu.tsx:57-64`: (a) gắn `<NovelcrafterHelpButton>` (Radix Popover + `FocusScope` tại `node_modules/@radix-ui/react-focus-scope/dist/index.mjs:81-84`) sẽ tự động chuyển focus sang `PopoverContent`, làm Tiptap mất focus (`!view.hasFocus()`), khiến `tiptapSlashPlugin` đặt `slashState.active = false` và unmount ngay `EditorSlashMenu` cùng Popover vừa mở; (b) đặt thanh header chứa `<button>` không có `role="option"` bên trong thẻ gốc `role="listbox"` vi phạm WAI-ARIA `aria-required-children` (trượt `axe-core`). Cần tách `role="listbox"` vào `<div>` bọc riêng danh sách `items`, và dùng `NovelcrafterInlineHelpRow` (giữ `onMouseDown={(e) => e.preventDefault()}`) thay cho Popover để không làm blur Tiptap. |
| 4   | DEFECT         | [MINOR] | `src/app/features/novelcrafter/components/ChapterQuickCheckDialog.tsx:232-238`   | [SRC]        | Trên 3 hộp thoại (`ChapterQuickCheckDialog.tsx:232-238`, `ChapterSnapshotsModal.tsx:77-83`, `CodexAutoExtractModal.tsx:55-58`), `DialogTitle` gắn `id={context.titleId}` cho `aria-labelledby` của Dialog (`node_modules/@radix-ui/react-dialog/dist/index.mjs:226,247`); cần ghi rõ đặt `<NovelcrafterHelpButton>` làm **sibling bên ngoài** `<DialogTitle>` để không ghép `aria-label` nút `?` vào tên hộp thoại. Ngoài ra, trong `ChapterSelectionToolbar.tsx:105-109` + `useSelectionBubblePosition.ts:51-72`, nên dùng `onOpenAutoFocus={(e) => e.preventDefault()}` trên Popover (hoặc inline row) để cuộn trang khi đang mở trợ giúp không làm mất `window.getSelection()`.                                                                                                                  |
| 5   | RISK_DISMISSED | [MINOR] | `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx:473`              | [SRC], [CMD] | Đã kiểm chứng giới hạn dòng thực tế (`ChapterAiToolbar.tsx:473`, `ChapterFeedbackGutter.tsx:474`, `CodexEntryDetailPanel.tsx:469`, `NovelcrafterStudioApp.tsx:438` không sửa) đều còn dư địa giữ `<= 500` dòng sau tích hợp (`+2..10` dòng). Hệ tầng z-index an toàn (`src/app/styles/themes/_shared/base.css:119-121`: `--z-drawer: 60 < --z-modal: 70 < --z-popover: 75`), `focusScopesStack` (`node_modules/@radix-ui/react-focus-scope/dist/index.mjs:180-196`) tạm dừng focus-trap của Dialog khi Popover mở, và bộ scanner tĩnh `src/lib/config/theme-config.test.ts:355-524` cùng 5 ESLint rules (`vikini-design/*`, `@typescript-eslint/no-explicit-any`) đều bật ở mức `error` (`2`).                                                                                                      |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                                 | Kết quả | Bằng chứng                                                                                                                   | Chi tiết                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7 mục)                    | PASS    | [CMD] `verify-plan.mjs`                                                                                                      | Đủ 7 nhóm mục bắt buộc (`SECTIONS 7/7`), toàn bộ `LINE_REF` khớp codebase, `CRITIC_REQUIRED no`.                                                                                                                                                                                                                                                                              |
| S1: Cold-start & Build                              | PASS    | [CMD] `npm run type-check`, `npx eslint --print-config`, [SRC] `package.json:47,49,71`                                       | Baseline `tsc --noEmit` exit `0`; không thêm dependency hay biến `.env`; ESLint `vikini-design/*` và `@typescript-eslint/no-explicit-any` có hiệu lực mức `2` trên `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx`.                                                                                                                                           |
| S2: Runner Lifecycle & Teardown                     | FAIL    | [SRC] `node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`                                                    | Thiếu cơ chế listener `window` capture phase kèm cleanup `useEffect` cho `Escape` trong `NovelcrafterInlineHelpRow` (xem Critic Finding #2); khi thêm listener toàn cục cần quy định rõ teardown `removeEventListener` và kiểm tra trong `NovelcrafterHelpButton.test.tsx`.                                                                                                   |
| S3: Database & Temporal Logic                       | N/A     | [SRC] `docs/plans/...` §1.2                                                                                                  | Kế hoạch thuần client UI & từ điển dịch thuật, không chạm bảng Supabase, migration SQL hay logic múi giờ.                                                                                                                                                                                                                                                                     |
| S4: Cross-Task State Flow                           | FAIL    | [SRC] `NovelcrafterOutlineBoard.test.tsx:100`, `tiptapSlashPlugin.ts:101-105`, `EditorSlashMenu.tsx:57-64`                   | Phát hiện 2 xung đột runtime/test trên code thật: (1) `NovelcrafterOutlineBoard.test.tsx:100` đếm chính xác `1` button khi rỗng chương; (2) `EditorSlashMenu` unmount ngay khi Popover `FocusScope` làm mất focus ProseMirror và vi phạm `role="listbox"` children (Critic Findings #1, #3).                                                                                  |
| S5: Security Boundary & 3-Tier Auth                 | N/A     | [SRC] `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:44-45`                                             | Không tạo/sửa API route, không chạm `*.server.ts`, auth guard hay RLS; dữ liệu trợ giúp là hằng số tĩnh biên dịch.                                                                                                                                                                                                                                                            |
| S6: External Resilience & Serverless Cap            | N/A     | [SRC] `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:124-135`                                           | Không gọi LLM/network hay thay đổi SSE stream / `maxDuration`.                                                                                                                                                                                                                                                                                                                |
| Domain: Bilingual, Glossary & Novelcrafter Coverage | PASS    | [SRC] `src/lib/utils/translations/index.ts:24-34`, `docs/features.md:382-425`, `src/lib/config/theme-config.test.ts:355-524` | 44 topic IDs phủ đủ 6 nhóm tính năng Novelcrafter Giai đoạn 1–4; compile-time parity VI/EN được kiểm chứng trong `index.ts`; validator + Negative Probe khóa từ cấm (`Huỷ`, `Mô hình`, fluff) và thuật ngữ cố định (`Hồ sơ Truyện`, `Phân cảnh`, `Hủy`); Visual QA Gate nêu rõ `scripts/visual-qa-runner.mjs` + `1440×900` & `375×812` × Dark/Light + `read_file` ảnh `.png`. |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời**: `N/A` — Không có thao tác ghi đồng thời lên DB/Redis/SSE; trạng thái mở Popover/Inline Help cục bộ trong từng component.
- **Trục 2 — Khoảng trống check→use (TOCTOU) / Event Dispatch Order**:
  - Cơ chế: `NovelcrafterInlineHelpRow` xử lý phím `Escape` bên trong Radix `DropdownMenu` / `Popover` (`ChapterFormatMenu`, `NovelcrafterTopBarMenu`, `PromptStudioPresetBar`, `WritingGoalSprintPopover`, `ManuscriptTypographyMenu`).
  - T1: Người dùng mở `DropdownMenu`, nhấn nút `?` mở `NovelcrafterInlineHelpRow` (`open = true`).
  - T2: Người dùng nhấn phím `Escape`. Trình duyệt phát `keydown` ở pha **capture** trên `window` → `ownerDocument` trước khi tới target và React root bubbling.
  - T3: `useEscapeKeydown` của Radix (`node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`) bắt sự kiện tại `ownerDocument` capture và gọi `onDismiss()` (`react-dismissable-layer/dist/index.mjs:63-66`) trước khi React `onKeyDown` kịp gọi `e.stopPropagation()`.
  - Kết cục: Menu cha bị đóng lập tức cùng panel help ➔ **Lỗi (`[MAJOR]`)**.
- **Trục 3 — Thất bại giữa chừng / Focus Transfer trong Tiptap Slash Menu**:
  - Cơ chế: `<NovelcrafterHelpButton>` (Radix Popover) gắn bên trong `EditorSlashMenu.tsx`.
  - T1: Người dùng gõ `/` trong Tiptap → `tiptapSlashPlugin` đặt `slashState.active = true` → `EditorSlashMenu` hiện ra.
  - T2: Người dùng click nút `?` trong `EditorSlashMenu` → Radix `PopoverContent` mount `FocusScope` và gọi `focus(container)` (`node_modules/@radix-ui/react-focus-scope/dist/index.mjs:81-84`), làm ProseMirror `view.hasFocus()` chuyển sang `false`.
  - T3: `tiptapSlashPlugin.ts:102-104` nhận `!view.hasFocus()` và đặt `slashState.active = false` → `EditorSlashMenu.tsx:52-54` trả `null`, tháo toàn bộ cây DOM kể cả Popover đang mở.
  - Kết cục: Menu `/` và Popover trợ giúp biến mất ngay khi mở ➔ **Lỗi (`[MAJOR]`)**.
- **Trục 4 — Môi trường serverless**: `N/A` — Toàn bộ component và registry chạy thuần client (`"use client"`), không dùng state in-memory phía server.

**Commands Executed** (allowlist read-only):

1. `node scripts/verify-plan.mjs docs/plans/2026-12-16-novelcrafter-phase5-contextual-help-icons-plan.md` — exit `0` (`VERIFY_PLAN: PASS`, `CRITIC_REQUIRED no`).
2. `npm run type-check` — exit `0`.
3. `npx eslint --print-config src/app/features/novelcrafter/components/ChapterAiToolbar.tsx` — exit `0` (xác nhận 4 rules `vikini-design/*` và `@typescript-eslint/no-explicit-any` ở mức `2`).
4. `git ls-files src/app/features/novelcrafter/components` & `git status -s src/app/features/novelcrafter/components` — exit `0`.
5. `git grep -n -- --z-popover src/`, `git grep -n -- --z-modal src/`, `git grep -n "EditorSlashMenu\|slashState" src/app/features/novelcrafter/` — exit `0`.
6. `npx vitest run src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx src/lib/config/theme-config.test.ts --reporter=dot` — exit `0` (`2` files, `67` tests passed).

#### 4. Kết Luận

Còn 3 lỗi `[MAJOR]` có bằng chứng `[SRC]`/`[CMD]`/`[ADV]` cần `@planner` cập nhật ở Revision 2:

1. Bổ sung `[MODIFY] src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx` vào §5 và ghi nhận **Loại C Approved Spec Change** trong TC-H06 cho TC-07 (`line 100`: `toHaveLength(2)` kiểm tra rõ nút `Thêm chương` + `nc-help-btn-outline_board`).
2. Sửa cơ chế chặn `Escape` trong `NovelcrafterInlineHelpRow` (§6.2, TC-H05, §9.1, R1) sang `window.addEventListener("keydown", ..., { capture: true })` (có `preventDefault()` + `stopPropagation()` + `useEffect` cleanup) để chặn được `ownerDocument` capture của Radix `DismissableLayer`, đồng thời kiểm thử TC-H05 trên Radix `DropdownMenu`/`Popover` thật.
3. Sửa tích hợp `EditorSlashMenu.tsx` (§5 #17, §7 Bước 3) sang dùng `NovelcrafterInlineHelpRow` (không dùng Radix Popover để tránh `FocusScope` làm blur Tiptap và unmount menu qua `tiptapSlashPlugin.ts:102`) và tách `role="listbox"` xuống `<div>` chỉ bọc các `role="option"` để không vi phạm `aria-required-children`.
4. (Khuyến nghị `[MINOR]`) Ghi rõ đặt `<NovelcrafterHelpButton>` làm sibling ngoài `<DialogTitle>` trên 3 Dialog (`ChapterQuickCheckDialog`, `ChapterSnapshotsModal`, `CodexAutoExtractModal`) và dùng `onOpenAutoFocus={(e) => e.preventDefault()}` (hoặc inline row) tại `ChapterSelectionToolbar`.

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: gemini]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-16-novelcrafter-phase5-contextual-help-icons-plan.md`:
  - Exit code `0` (`[PASS] SECTIONS 7/7`, toàn bộ `LINE_REF` PASS, `[INFO] CRITIC_REQUIRED no`, `[PASS] CRITIC_FLOOR 5 findings with valid file:line`, `VERIFY_PLAN: PASS (0 failures, 0 warnings)`).

| Lỗi Audit Run 1                                                                                   | Mức     | Trạng thái | Bằng chứng đối chiếu                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------- | ------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #1 `NovelcrafterOutlineBoard.test.tsx:100` thiếu Loại C & `[MODIFY]`                              | [MAJOR] | ĐÃ SỬA     | `[SRC]` `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:90-102`; đã khai báo `[MODIFY]` mục #50, TC-H06 (Loại C: `toHaveLength(2)` kiểm tra rõ `Thêm chương` + `nc-help-btn-outline_board`), và thêm vào lệnh `vitest` §9.2.                                                                                                                                                |
| #2 `NovelcrafterInlineHelpRow` `Escape` thua `ownerDocument` capture của Radix `DismissableLayer` | [MAJOR] | ĐÃ SỬA     | `[SRC]` `node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`, `node_modules/@radix-ui/react-dismissable-layer/dist/index.mjs:59-67`; đã chuyển sang `window.addEventListener("keydown", ..., { capture: true })` khi `open === true` với `e.preventDefault(); e.stopPropagation(); setOpen(false)` + cleanup `useEffect`, kèm Negative Probe 3 trên Radix `DropdownMenu`/`Popover` thật. |
| #3 `EditorSlashMenu.tsx` mất focus Tiptap (`!view.hasFocus()`) & sai ARIA `role="listbox"`        | [MAJOR] | ĐÃ SỬA     | `[SRC]` `src/lib/features/novelcrafter/tiptapSlashPlugin.ts:101-105`, `src/app/features/novelcrafter/components/EditorSlashMenu.tsx:57-64`; đã tách `role="listbox"` bọc riêng danh sách `role="option"` và chuyển header sang `<NovelcrafterInlineHelpRow topicId="scene_beats_inline" preserveFocus />` (không dùng Popover `FocusScope`).                                                            |
| #4 Sibling ngoài `<DialogTitle>` trên 3 Dialog & `preserveFocus` tại `ChapterSelectionToolbar`    | [MINOR] | ĐÃ SỬA     | `[SRC]` `ChapterQuickCheckDialog.tsx:232-238`, `ChapterSnapshotsModal.tsx:77-83`, `CodexAutoExtractModal.tsx:55-58`, `useSelectionBubblePosition.ts:51-72`; đã quy định rõ sibling ngoài `<DialogTitle>` và bổ sung prop `preserveFocus` (`onMouseDown` + `onOpenAutoFocus` `preventDefault()`).                                                                                                        |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                  | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | -------------- | ------- | ---------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MINOR] | `src/app/features/novelcrafter/components/EditorSlashMenu.tsx:44-50`         | [SRC]        | `EditorSlashMenu` hiện kẹp `clampedTop = Math.min(anchorCoords.top, window.innerHeight - 240)` theo chiều cao cố định của 5 item. Khi `<NovelcrafterInlineHelpRow>` mở rộng (~90–120px) ở gần mép dưới viewport, nên bổ sung `max-h-[min(360px,calc(100dvh-2rem))] overflow-y-auto` trên container ngoài của `EditorSlashMenu` để tránh cắt phần nội dung trợ giúp (không chặn phê duyệt).                                                                                                                                                                                                                                                                                       |
| 2   | RISK_DISMISSED | [MINOR] | `node_modules/@radix-ui/react-dismissable-layer/dist/index.mjs:59-67`        | [SRC], [ADV] | Đã kiểm tra tương tác `preserveFocus` (`onOpenAutoFocus={(e) => e.preventDefault()}`) trên `ChapterSelectionToolbar.tsx`: `useEscapeKeydown` của Radix Popover gắn trên `ownerDocument` capture và chỉ kiểm tra `isHighestLayer`, không đòi hỏi focus nằm trong `PopoverContent`, nên nhấn `Escape` vẫn đóng Popover trợ giúp bình thường mà không làm mất vùng bôi đen của Tiptap.                                                                                                                                                                                                                                                                                              |
| 3   | RISK_DISMISSED | [MINOR] | `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:158-191` | [SRC], [ADV] | Đã đối chiếu chuỗi điều phối `Escape` toàn cục (`NovelcrafterStudioApp.tsx:170-188`, `NovelcrafterAiSettingsWorkspace.tsx:78`, `src/app/features/novelcrafter/utils/novelcrafterKeyboard.ts:52,86-88`): khi `NovelcrafterInlineHelpRow` gọi `e.preventDefault()` + `e.stopPropagation()` ở `window` capture, cả `DismissableLayer` (`ownerDocument` capture), `useTiptapManuscriptEditor.ts:224` (`handleKeyDown`) và handler bubble trên `window` đều bỏ qua sự kiện (`defaultPrevented === true`); khi `NovelcrafterHelpButton` Popover mở, `hasActiveOverlayInDom()` nhận diện `[role="dialog"][data-state="open"]` nên không kích hoạt đóng workspace hoặc thoát Focus Mode. |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                                 | Kết quả | Bằng chứng                                                                                                                                              | Chi tiết                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7 mục)                    | PASS    | [CMD] `verify-plan.mjs`                                                                                                                                 | Đủ 7 nhóm mục bắt buộc (`SECTIONS 7/7`), toàn bộ `LINE_REF` khớp codebase, `CRITIC_REQUIRED no`, danh sách 50 file `[NEW]`/`[MODIFY]` rõ phạm vi.                                                                                                                                                       |
| S1: Cold-start & Build                              | PASS    | [CMD] `npm run type-check`, `npx eslint --print-config`, [SRC] `package.json:47,49,71`                                                                  | Baseline `tsc --noEmit` exit `0`; không thêm dependency hay biến `.env`; 5 ESLint rules (`vikini-design/*`, `@typescript-eslint/no-explicit-any`) đã xác minh mức `2`.                                                                                                                                  |
| S2: Runner Lifecycle & Teardown                     | PASS    | [SRC] `node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`, [ADV]                                                                        | `NovelcrafterInlineHelpRow` chỉ gắn `window` capture listener khi `open === true`, gỡ sạch `window.removeEventListener(..., { capture: true })` trong `useEffect` cleanup, và kiểm chứng bằng spy khi đóng/unmount trong `NovelcrafterHelpButton.test.tsx`.                                             |
| S3: Database & Temporal Logic                       | N/A     | [SRC] `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:43`                                                                           | Kế hoạch thuần client UI & từ điển dịch thuật, không chạm bảng Supabase, migration SQL hay logic múi giờ.                                                                                                                                                                                               |
| S4: Cross-Task State Flow                           | PASS    | [SRC] `NovelcrafterOutlineBoard.test.tsx:90-102`, `tiptapSlashPlugin.ts:101-105`, `EditorSlashMenu.tsx:57-64`, `StoryBibleSectionCard.tsx:80-95`, [ADV] | Đã xử lý triệt để toàn bộ xung đột DOM/focus/test: Loại C tại `NovelcrafterOutlineBoard.test.tsx:100`, `NovelcrafterInlineHelpRow` (`preserveFocus` + tách `role="listbox"`) tại `EditorSlashMenu`, sibling ngoài `<button>` tại `StoryBibleSectionCard` và ngoài `<DialogTitle>` trên 3 Dialog.        |
| S5: Security Boundary & 3-Tier Auth                 | N/A     | [SRC] `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:44-45`                                                                        | Không tạo/sửa API route, không chạm `*.server.ts`, auth guard hay RLS; dữ liệu trợ giúp là hằng số tĩnh biên dịch.                                                                                                                                                                                      |
| S6: External Resilience & Serverless Cap            | N/A     | [SRC] `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:124-135`                                                                      | Không gọi LLM/network hay thay đổi SSE stream / `maxDuration`.                                                                                                                                                                                                                                          |
| Domain: Bilingual, Glossary & Novelcrafter Coverage | PASS    | [SRC] `src/lib/utils/translations/index.ts:24-34`, `docs/features.md:382-425`, `src/lib/config/theme-config.test.ts:355-524`                            | 44 topic IDs phủ đủ 6 nhóm tính năng Novelcrafter; compile-time parity VI/EN trong `index.ts`; Negative Probes kiểm chứng glossary (`Hồ sơ Truyện`, `Phân cảnh`, `Hủy`) và STE-lite; Visual QA Gate dùng `scripts/visual-qa-runner.mjs` + `1440×900` & `375×812` × Dark/Light + `read_file` ảnh `.png`. |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời**: `N/A` — Không có thao tác ghi đồng thời lên DB/Redis/SSE; trạng thái mở trợ giúp cục bộ theo từng nút.
- **Trục 2 — Event Dispatch Order (`Escape` trên `NovelcrafterInlineHelpRow`)**:
  - Cơ chế: `window.addEventListener("keydown", onCaptureKeyDown, { capture: true })` khi `open === true`.
  - T1: Người dùng mở Radix `DropdownMenu` (`ChapterFormatMenu`, `NovelcrafterTopBarMenu`, `PromptStudioPresetBar`) hoặc `Popover` (`WritingGoalSprintPopover`, `ManuscriptTypographyMenu`), rồi bấm `?` mở inline help (`open = true`).
  - T2: Người dùng nhấn `Escape` lần 1. Sự kiện đi vào `window` capture phase trước `ownerDocument` capture (`node_modules/@radix-ui/react-use-escape-keydown/dist/index.mjs:12`).
  - T3: `onCaptureKeyDown` gọi `e.preventDefault(); e.stopPropagation(); setOpen(false);`, `useEffect` cleanup gỡ listener. `DismissableLayer` không nhận sự kiện chưa bị chặn nên menu/popover cha giữ mở; nhấn `Escape` lần 2 đóng menu/popover cha đúng chuẩn.
  - Kết cục: Đóng đúng từng lớp, không rò rỉ listener ➔ **An toàn**.
- **Trục 3 — Focus Transfer & Unmount trong `EditorSlashMenu` / `ChapterSelectionToolbar`**:
  - Cơ chế: `NovelcrafterInlineHelpRow` với `preserveFocus` trong `EditorSlashMenu`; `NovelcrafterHelpButton` với `preserveFocus` trong `ChapterSelectionToolbar`.
  - T1: Người dùng mở `/` (`EditorSlashMenu`) hoặc bôi đen văn bản (`ChapterSelectionToolbar`).
  - T2: Người dùng click nút `?` → `onMouseDown={(e) => e.preventDefault()}` giữ nguyên focus trong ProseMirror (`view.hasFocus() === true`) và giữ nguyên `window.getSelection()`.
  - T3: `tiptapSlashPlugin.ts:102` thấy `view.hasFocus() === true` nên không đóng `EditorSlashMenu`; `role="listbox"` chỉ bọc `role="option"` nên không lỗi `axe-core`.
  - Kết cục: Trợ giúp mở ổn định không làm đóng menu `/` hay mất vùng bôi đen ➔ **An toàn**.
- **Trục 4 — Môi trường serverless**: `N/A` — Toàn bộ component và registry chạy thuần client (`"use client"`).

**Commands Executed** (Audit Run 2, allowlist read-only):

1. `node scripts/verify-plan.mjs docs/plans/2026-12-16-novelcrafter-phase5-contextual-help-icons-plan.md` — exit `0` (`VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED no`).
2. `npm run type-check` — exit `0`.

#### 4. Kết Luận

Toàn bộ 3 lỗi `[MAJOR]` và góp ý `[MINOR]` từ Audit Run 1 đã được sửa đầy đủ, kiểm chứng bằng `[SRC]`/`[CMD]`/`[ADV]`, không phát sinh lỗi `[BLOCKER]` hay `[MAJOR]` mới và `CRITIC_REQUIRED no`. Kế hoạch đủ điều kiện triển khai (khuyến nghị `[MINOR]` thêm `max-h-[min(360px,calc(100dvh-2rem))] overflow-y-auto` trên container ngoài `EditorSlashMenu.tsx` khi triển khai).

[PLAN_APPROVED]
