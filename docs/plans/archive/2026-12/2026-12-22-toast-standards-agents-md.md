# Implementation Plan: Document Toast Standards in `src/components/AGENTS.md`

- **Date**: 2026-12-22
- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (modifies subtree governance file `src/components/AGENTS.md`)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope / What We're NOT Doing

#### Mục Tiêu (Goal)

Bổ sung mục **Toast Standards** ngắn gọn (~649 UTF-8 bytes, 4 sub-bullets, không dùng bảng) vào `src/components/AGENTS.md` để chuẩn hóa và khóa các quy ước Toast đã triển khai thực tế trong `src/lib/store/toastStore.ts`, `src/components/ui/ToastContainer.tsx`, `src/app/styles/themes/_shared/animations.css`, và `src/app/features/layout/components/MainLayout.tsx`:

1. Không hardcode `duration` ngắn; dùng công thức đọc tự động (`4s+1s/10w`, `+1s` error, sàn `7s` khi có `action`, trần `10s`; chỉ dùng `0` cho sticky toast chủ đích).
2. Giữ duy nhất một `<ToastContainer />` trong `MainLayout.tsx` với `MAX_VISIBLE_TOASTS = 3`, dedupe tại chỗ cho toast không có `action` (`×N`), và dọn timer khi eviction.
3. Gắn `action` với `t("tryAgain")` (bọc `setState` async bằng `isMountedRef`) cho lỗi có thể thử lại và `t("undo")` cho thao tác client đảo ngược được; giữ imperative `confirm()` cho thao tác xóa cứng DB.
4. Bảo toàn phân tách WAI-ARIA (`role="alert"`/`aria-live="assertive"` cho `error`/`warning` vs `role="status"`/`aria-live="polite"` cho `success`/`info`, `aria-atomic="true"`), tạm dừng khi hover/focus/tab ẩn (`document.hidden` đồng bộ lúc mount), đóng `Escape` an toàn với overlay, hiệu ứng thoát `120ms` `.toast-exit` (`prefers-reduced-motion`), và kéo vuốt pointer không dùng React `style={{}}`.

#### Out of Scope / What We're NOT Doing

- Không sửa runtime code tại `src/lib/store/toastStore.ts`, `src/components/ui/ToastContainer.tsx`, `src/app/styles/themes/_shared/animations.css`, `MainLayout.tsx`, hoặc các caller hiện có (mọi hành vi đã triển khai và có unit tests).
- Không sửa `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `AGENTS.md` gốc, hay bất kỳ script nào trong `.agents/scripts/`.
- Không thêm translation key mới vào `vi.ts`/`en.ts` (`tryAgain` và `undo` đã tồn tại 1:1).
- Không chạy Visual QA Playwright vì đợt này chỉ cập nhật tài liệu governance Markdown, không thay đổi UI/CSS runtime.

---

### 2. Tài Liệu Cần Tham Chiếu & Skills Loaded

#### Tài Liệu Cần Tham Chiếu (Pre-Work Reading)

- `.agents/rules/00-core.md` — Quy ước ngôn ngữ, TS strict, cấm mutating git commands.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk cho `**/AGENTS.md`, Verification Gate PowerShell 5.1 (`;`), ngân sách `AGENTS.md <= 24,000` bytes và `docs/CHANGELOG.md < 35,000` bytes.
- `.agents/rules/02-bilingual-writing.md` — Quy chuẩn STE-lite (câu chủ động, 1 khái niệm = 1 thuật ngữ, không từ hoa mỹ).
- `src/components/AGENTS.md:1-27` — File đích cần bổ sung mục **Toast Standards**.
- `scripts/verify-docs.mjs:12-13,134-149,450-488,558` — Kiểm tra giới hạn ký tự/byte (`<= 16,000` chars, `<= 24,000` bytes cho mọi `AGENTS.md`), cấm shorthand prefix, và giới hạn `< 35,000` bytes cho `docs/CHANGELOG.md`.

#### Skills Loaded & Applied

- **Rule `.agents/rules/02-bilingual-writing.md`**: Áp dụng STE-lite và danh từ kỹ thuật nhất quán cho đoạn chèn vào `src/components/AGENTS.md` và dòng cập nhật trong `docs/CHANGELOG.md`.
- **Subtree Guide `src/components/AGENTS.md`**: Giữ cấu trúc bullet hiện hữu trong `## Component, State & Bilingual Discipline` (không dùng GFM table thừa, đồng bộ giọng văn ngắn gọn).
- **Online Grounding (`[URL]`)**: Đối chiếu WAI-ARIA WCAG 2.2 SC 4.1.3 (`role="alert"` / `aria-live="assertive"` vs `role="status"` / `aria-live="polite"`, `aria-atomic="true"`, không chiếm focus, pause on hover/focus) và stack 2026 (`Next.js 16`, `Tailwind CSS v4`, `Zustand v5`).

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Facts & Assumptions

1. **Toast Store Contract (`[SRC]` `src/lib/store/toastStore.ts:26-32,66-96,149-237`)**:
   - Hằng số thực tế: `MAX_VISIBLE_TOASTS = 3`, `TOAST_BASE_DURATION_MS = 4000`, `TOAST_MS_PER_10_WORDS = 1000`, `TOAST_ERROR_BONUS_MS = 1000`, `TOAST_ACTION_MIN_DURATION_MS = 7000`, `TOAST_MAX_AUTO_DURATION_MS = 10_000`, `TOAST_EXIT_DURATION_MS = 120` (`src/lib/store/toastStore.ts:26-32`).
   - `computeToastDuration()` giữ nguyên `options.duration` nếu truyền số hữu hạn, ngược lại tính `4s + floor(words/10)*1s`, cộng `1s` cho `error`, nâng sàn `7s` khi có `action`, và chặn trần `10s`; `duration <= 0` không tạo timer (`src/lib/store/toastStore.ts:66-84,166-177,200-209`).
   - Dedupe tại chỗ chỉ áp dụng cho non-action toasts (`!options.action && !t.action`), tăng `count` và reset timer; khi đầy `MAX_VISIBLE_TOASTS`, `pickEvictionIndex()` gọi `deleteTimer(evicted.id)` (`src/lib/store/toastStore.ts:86-96,149-191`).
2. **ToastContainer & CSS Motion (`[SRC]` `src/components/ui/ToastContainer.tsx:8-13,45-116,173-310`, `src/app/styles/themes/_shared/animations.css:167-210`)**:
   - Mount duy nhất một `<ToastContainer />` cùng `<ConfirmDialogHost />` tại `src/app/features/layout/components/MainLayout.tsx:13-14`.
   - `useEffect` đồng bộ `setVisibilityPaused(document.hidden)` ngay khi mount, nghe `visibilitychange`, và reset khi unmount (`src/components/ui/ToastContainer.tsx:45-55`).
   - Thoát `120ms` bằng `exitingToasts` + `.toast-exit` với `aria-hidden="true"`, và `@media (prefers-reduced-motion: reduce)` chuyển sang fade opacity không dịch chuyển (`src/components/ui/ToastContainer.tsx:58-99,245-251`, `src/app/styles/themes/_shared/animations.css:186-210`).
   - `Escape` global bỏ qua khi `e.defaultPrevented` hoặc tồn tại `[role="dialog"], [role="alertdialog"], [data-state="open"]` (`src/components/ui/ToastContainer.tsx:13,102-116`); focused toast gọi `e.stopPropagation()` (`src/components/ui/ToastContainer.tsx:258-263`).
   - Kéo vuốt pointer (`>= 80px` hoặc flick `>= 48px` trong `<= 200ms`) cập nhật `data-dragging` và `--toast-drag-x` qua `cardRef.current?.style.setProperty`, không dùng React `style={{}}` (`src/components/ui/ToastContainer.tsx:8-12,176-243`, `src/app/styles/themes/_shared/animations.css:180-184`).
   - Phân tách WAI-ARIA: `error`/`warning` → `role="alert"` + `aria-live="assertive"`; `success`/`info` → `role="status"` + `aria-live="polite"`; luôn gắn `aria-atomic="true"` (`src/components/ui/ToastContainer.tsx:173,245-251`); badge lặp `×{repeatCount}` (`src/components/ui/ToastContainer.tsx:288-295`).
3. **Retry / Undo Call Sites (`[SRC]`)**:
   - Retry dùng `t("tryAgain")` (`src/lib/utils/translations/en.ts:899`, `src/lib/utils/translations/vi.ts:905`) kèm `isMountedRef` guard cho `setState` sau `await` tại `src/app/features/sidebar/components/SidebarItem.tsx:36-60`, `src/app/features/sidebar/components/ProjectNode.tsx:78-112`, và `src/app/features/chat/components/FileManagerPanel.tsx:44-80`.
   - Undo dùng `t("undo")` (`src/lib/utils/translations/en.ts:757`, `src/lib/utils/translations/vi.ts:765`) cho thao tác client đảo ngược được tại `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:142-151`.
4. **Byte Budgets (`[CMD]` measured 2026-12-22)**:
   - `src/components/AGENTS.md`: hiện `27` dòng (`src/components/AGENTS.md:1-27`), `3,594 chars / 3,606 UTF-8 bytes` (LF, đã bao gồm `- **Sheet vs. Dialog**: ...` ở dòng `17`). Sau khi chèn `+649 bytes` (`+1` LF = `+650 bytes`), tổng `4,243 chars / 4,256 UTF-8 bytes` (dư `19,744 bytes` dưới trần `16,000 chars / 24,000 bytes` tại `scripts/verify-docs.mjs:12-13,142-147`).
   - `docs/CHANGELOG.md`: hiện `172` dòng, `33,559 chars / 33,726 UTF-8 bytes` (LF, dưới trần `35,000 bytes` tại `scripts/verify-docs.mjs:558`). Thêm 1 bullet `- **Governance**: ...` dài `229 bytes` (`+1` LF = `+230 bytes`) sau dòng `28` của mục `## 2026-12-22: Toast System Rules Upgrade` (`docs/CHANGELOG.md:25-28`) cho tổng `33,789 chars / 33,956 UTF-8 bytes` (`< 35,000 bytes`, còn `1,044 bytes` headroom).

#### Cross-Task Dependencies & Blast Radius

- Đợt `Sheet System Upgrade` đã hoàn tất việc thêm `- **Sheet vs. Dialog**: ...` vào `src/components/AGENTS.md:17` (đẩy `- **4 Async UI States**: ...` xuống `src/components/AGENTS.md:18`) và đẩy mục `Toast System Rules Upgrade` trong `docs/CHANGELOG.md` xuống `docs/CHANGELOG.md:25-28`. Điểm neo chèn mục `- **Toast Standards**:` ngay sau `src/components/AGENTS.md:17` và trước `src/components/AGENTS.md:18` mang tính cộng thêm thuần túy (additive), không sửa các dòng lân cận.
- Blast radius: chỉ 3 file Markdown (`src/components/AGENTS.md`, `docs/CHANGELOG.md`, `docs/plans/INDEX.md`); `0` thay đổi runtime TypeScript/CSS/SQL.

---

### 4. Verified Versions

Kiểm chứng từ `package.json` (`[SRC]` `package.json:54,68,73,84,115-116`) và tài liệu 2026 (`[URL]` W3C WAI-ARIA / WCAG 2.2 SC 4.1.3, Next.js 16, Tailwind CSS v4, Zustand v5):

| Thư viện / Chuẩn                       | Phiên bản cài đặt (`package.json`)              | Ghi chú kiểm chứng 2026                                                                           |
| :------------------------------------- | :---------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| `next`                                 | `^16.5.1` (`package.json:68`)                   | App Router, Client Component boundary cho `ToastContainer` (`[URL]` `nextjs.org`)                 |
| `react`                                | `^19.2.3` (`package.json:73`)                   | `useRef` / `useEffect` cleanup cho `isMountedRef` & timers                                        |
| `zustand`                              | `^5.0.9` (`package.json:84`)                    | Selector đơn trường trong `src/components/ui/ToastContainer.tsx:34-38` (`[URL]` `pmnd.rs`)        |
| `@tailwindcss/postcss` / `tailwindcss` | `^4.1.18` (`package.json:54,113`)               | CSS-first tokens & `@starting-style` cho `.toast-enter`/`.toast-exit` (`[URL]` `tailwindcss.com`) |
| `typescript` / `vitest`                | `^5.9.3` / `^4.1.12` (`package.json:115-116`)   | Verification Gate (`type-check`, `test:run`)                                                      |
| WAI-ARIA / WCAG 2.2 SC 4.1.3           | Live Regions (`role="alert"` / `role="status"`) | Không chiếm focus, `aria-atomic="true"`, pause on hover/focus (`[URL]` `w3.org`)                  |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới & Caller-First Design Sketch

#### Danh Sách Files Phạm Vi

- [MODIFY] `src/components/AGENTS.md` — Chèn mục `- **Toast Standards**:` (4 sub-bullets, `649 UTF-8 bytes`, `+1` LF = `650 bytes`) ngay sau dòng `- **Sheet vs. Dialog**: ...` (`src/components/AGENTS.md:17`) và trước `- **4 Async UI States**: ...` (`src/components/AGENTS.md:18`) trong `## Component, State & Bilingual Discipline`.
- [MODIFY] `docs/CHANGELOG.md` — Thêm 1 dòng bullet `- **Governance**: ...` (`229 bytes`, `+1` LF = `230 bytes`) vào cuối mục `## 2026-12-22: Toast System Rules Upgrade` (`docs/CHANGELOG.md:25-28`, ngay sau dòng `28` `- **Retry/Undo Wiring**: ...`).
- [MODIFY] `docs/plans/INDEX.md` — Đồng bộ tự động qua `node scripts/sync-plans-index.mjs` sau khi cập nhật/archive plan.

#### Exact Replacement Text cho `src/components/AGENTS.md`

Chèn ngay sau dòng `17` (`- **Sheet vs. Dialog**: ...`) và trước dòng `18` (`- **4 Async UI States**: ...`) của `src/components/AGENTS.md`:

```markdown
- **Toast Standards**:
  - Omit short `duration`; auto reading-time (`4s+1s/10w`, `+1s` error, `7s` action floor, `10s` cap; `0` sticky).
  - Single `<ToastContainer />` (`MainLayout.tsx`): `MAX_VISIBLE_TOASTS = 3`, non-action `×N` dedupe, eviction timer cleanup.
  - Pass `action` (`t("tryAgain")` + `isMountedRef` retries; `t("undo")` reversible client); keep `confirm()` for DB deletes.
  - Keep `alert`/`assertive` (`error`/`warning`), `status`/`polite` (`success`/`info`), `aria-atomic="true"`, hover/focus/mount `document.hidden` pause, overlay-safe `Escape`, `120ms` `.toast-exit` (`prefers-reduced-motion`), pointer swipe (no `style={{}}`).
```

- **Độ dài đo được**: `648 chars / 649 UTF-8 bytes` (`+1` LF = `650 bytes`; tổng file sau chèn `4,243 chars / 4,256 UTF-8 bytes`, nằm gọn trong mục tiêu `450–650 bytes`, `0` GFM tables, `0` shorthand prefixes, `0` legacy V2 filenames).

#### Exact Addition cho `docs/CHANGELOG.md`

Thêm 1 bullet (`229 chars / 229 UTF-8 bytes`, `+1` LF = `230 bytes`) ngay sau dòng `28` (`- **Retry/Undo Wiring**: ...`) của `docs/CHANGELOG.md`:

```markdown
- **Governance**: Documented Vikini Toast Standards in `src/components/AGENTS.md` (auto reading-time duration, single host/queue dedupe, Retry/Undo + `isMountedRef`, WAI-ARIA split, pause, `Escape`, `.toast-exit`, pointer swipe).
```

---

### 6. Implementation Steps (Các Bước Thực Hiện Tuần Tự)

- [ ] **Bước 1**: Dùng `edit_file` trên `src/components/AGENTS.md` để chèn khối `- **Toast Standards**:` (4 sub-bullets ở Mục 5) ngay sau dòng `- **Sheet vs. Dialog**: ...` (`src/components/AGENTS.md:17`) và trước `- **4 Async UI States**: ...` (`src/components/AGENTS.md:18`).
- [ ] **Bước 2**: Dùng `edit_file` trên `docs/CHANGELOG.md` để thêm 1 dòng bullet `- **Governance**: ...` ngay sau dòng `28` (`- **Retry/Undo Wiring**: ...`) của mục `## 2026-12-22: Toast System Rules Upgrade` (`docs/CHANGELOG.md:25-28`).
- [ ] **Bước 3**: Chạy `node scripts/sync-plans-index.mjs` để cập nhật `docs/plans/INDEX.md` theo quy định (không sửa tay `INDEX.md`).
- [ ] **Bước 4**: Chạy Verification Gate đầy đủ (PowerShell 5.1 `;`) để xác nhận `verify-docs.mjs --strict-shorthand`, byte budgets, và bộ kiểm thử không thoái lui.

---

### 7. Test Contract, Verification Plan & Rủi Ro Tiềm Ẩn

#### Test Contract

Vì thay đổi chỉ gồm 3 file Markdown governance/docs (không tạo/sửa file trong `src/lib/core/`, `src/lib/features/`, `.agents/scripts/`), không yêu cầu thêm `*.test.ts` mới; hợp đồng kiểm thử tập trung vào bộ kiểm tra tự động hiện có và kiểm tra giới hạn tài liệu:

| Đầu vào / Kiểm tra                                   | Kết quả kỳ vọng                                                                                                 | Điều kiện biên / Thất bại phải chặn                                                                                                                                            |
| :--------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node scripts/verify-docs.mjs --strict-shorthand`    | Exit `0`, tất cả `[1/5]..[5/5]` `PASS`                                                                          | Fail nếu có link gãy, shorthand `rules/`/`skills/`, legacy V2 path, `src/components/AGENTS.md > 16,000 chars` hoặc `> 24,000 bytes`, hoặc `docs/CHANGELOG.md >= 35,000 bytes`. |
| Byte-count probe trên `src/components/AGENTS.md`     | Tổng `<= 4,500 bytes` (`4,256 bytes` = `3,606 + 650`), phần thêm `649 bytes` (`+1` LF)                          | Cảnh báo/sửa nếu vượt ngân sách `<= 24,000 bytes` hoặc chèn nhầm bảng thừa.                                                                                                    |
| Byte-count probe trên `docs/CHANGELOG.md`            | `< 35,000 bytes` (`33,956 bytes` = `33,726 + 230`, headroom `1,044 bytes`)                                      | Fail ngay nếu chạm hoặc vượt `35,000 bytes` (bắt buộc archive entry cũ trước nếu cần).                                                                                         |
| `npm run type-check; npm run lint; npm run test:run` | Exit `0`, `0` lỗi TS/ESLint, `100%` test suites xanh (bao gồm `toastStore.test.ts` & `ToastContainer.test.tsx`) | Không `.skip`/`.only` hoặc làm yếu bất kỳ assertion nào.                                                                                                                       |

#### Verification Plan

1. **Wiring Probes**:
   - Đọc lại toàn bộ `src/components/AGENTS.md` sau khi chỉnh sửa để xác nhận đủ 4 sub-bullets **Toast Standards** đúng vị trí, giữ nguyên 100% các mục khác (`Design Tokens`, `Visual QA`).
   - Chạy `node scripts/verify-docs.mjs --strict-shorthand` xác nhận `[4/5]` (`AGENTS.md <= 24,000 bytes`) và `[5/5]` (`CHANGELOG.md < 35,000 bytes`) đều `PASS`.
2. **Negative Probes**:
   - Xác nhận trong `src/components/AGENTS.md` không chứa shorthand `rules/`/`skills/`/`workflows/` thiếu tiền tố `.agents/`, không chứa tên rule V2 đã xóa (`01-coding.md`, `03-ui.md`, ...), và không chứa React inline `style={{}}` làm ví dụ khuyến khích.
   - Xác nhận `git diff --stat -- src/components/AGENTS.md docs/CHANGELOG.md docs/plans/INDEX.md` chỉ ghi nhận thay đổi đúng 3 file khai báo trong phạm vi đợt này.
3. **Full Verification Gate (PowerShell 5.1)**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand
   ```

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản đối kháng                                                                                                                                                              | Biện pháp phòng ngừa kỹ thuật                                                                                                                                                                                                                                                         |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`docs/CHANGELOG.md` chạm trần `35,000 bytes`**: Hiện file đã ở `33,726 bytes`; nếu ghi mục mới dài có thể đẩy file sát hoặc vượt `35,000 bytes` làm gãy `scripts/verify-docs.mjs:558`. | Gộp 1 dòng bullet ngắn (`229 bytes`, `+1` LF = `230 bytes`) sau dòng `28` của mục `## 2026-12-22: Toast System Rules Upgrade` sẵn có (`docs/CHANGELOG.md:25-28`), giữ tổng `33,956 bytes` (`1,044 bytes` headroom), và bắt buộc chạy `verify-docs.mjs --strict-shorthand` kiểm chứng. |
| **Lệch điểm neo `src/components/AGENTS.md` sau `Sheet System Upgrade`**: Dòng `17` đã là `- **Sheet vs. Dialog**: ...` và dòng `18` là `- **4 Async UI States**: ...`.                   | Chèn additive sau dòng `- **Sheet vs. Dialog**: ...` (`src/components/AGENTS.md:17`) và trước `- **4 Async UI States**: ...` (`src/components/AGENTS.md:18`) bằng ngữ cảnh neo đầy đủ, không sửa các dòng lân cận.                                                                    |
| **Lệch chuẩn giữa tài liệu và runtime code (`Toast Standards` drift)**: Ghi sai hằng số hoặc hành vi thực tế sẽ dẫn hướng sai cho các agent về sau.                                      | Mọi hằng số (`MAX_VISIBLE_TOASTS = 3`, `4s+1s/10w`, `+1s`, `7s`, `10s`, `120ms`, `document.hidden`, `alert`/`status`) đều đối chiếu trực tiếp `file:line` trong `toastStore.ts`, `ToastContainer.tsx`, `animations.css`, và `MainLayout.tsx`.                                         |

---

## Audit History

### Audit Run 1

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Flight Check (`[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-toast-standards-agents-md.md`)**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `SECTIONS 7/7` | `CRITIC_REQUIRED: yes (src/components/AGENTS.md)`.
- **Independent Baseline Guards (`[CMD]`)**:
  - `node scripts/verify-docs.mjs --strict-shorthand`: PASS (`src/components/AGENTS.md` = `3,594 chars / 3,606 UTF-8 bytes` / `<= 24,000B`; `docs/CHANGELOG.md` = `33,559 chars / 33,726 UTF-8 bytes` / `< 35,000B`).
  - `npx vitest run src/lib/store/toastStore.test.ts src/components/ui/ToastContainer.test.tsx --reporter=dot`: PASS (`2` files, `20/20` tests).
  - `git grep -n "ToastContainer" src/`: PASS (duy nhất 1 mount runtime tại `src/app/features/layout/components/MainLayout.tsx:14`).
- **Prior Findings Check**: Không có (đây là `Audit Run 1`).

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                    | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :-- | :--------------- | :-------- | :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `docs/CHANGELOG.md:17-28`                                  | `[SRC]` `docs/CHANGELOG.md:17-28`, `[CMD]` `node -e` (`33,559 chars / 33,726 bytes`, `172` dòng nội dung, LF)                                                                                                                                                                                                                                                                                                 | Điểm neo dòng và phép tính ngân sách của `docs/CHANGELOG.md` bị lệch so với file hiện tại: `docs/CHANGELOG.md:19-22` thuộc mục `## 2026-12-22: Novelcrafter Audit Fixes — Wave 1 (P0) & Wave 2 (P1)` (dòng `22` là dòng trống trước `---`), KHÔNG phải `Toast System Rules Upgrade`. Mục `## 2026-12-22: Toast System Rules Upgrade (\`toastStore\` + \`ToastContainer\`)`thực tế ở`docs/CHANGELOG.md:25-28`(bullet cuối tại dòng`28`). Đồng thời, file hiện có `33,726 bytes`(không phải`33,167 bytes`), và dòng `- **Governance**: ...`đề xuất dài`229 bytes`(+1 LF =`230 bytes`, không phải `~185 bytes`), cho tổng sau chèn `33,956 bytes` (`1,044 bytes`headroom dưới trần`35,000 bytes`). Thực thi theo Bước 2 ("ngay sau dòng `22`") sẽ chèn nhầm bullet Toast sang mục Novelcrafter Wave 1–2. |
| 2   | `DEFECT`         | `[MAJOR]` | `src/components/AGENTS.md:16-18`                           | `[SRC]` `src/components/AGENTS.md:1-27`, `[CMD]` `node -e` (`3,594 chars / 3,606 bytes`, `27` dòng nội dung, LF)                                                                                                                                                                                                                                                                                              | Điểm neo chèn và số liệu byte của `src/components/AGENTS.md` bị lỗi thời sau khi `Sheet System Upgrade` đã thêm `- **Sheet vs. Dialog**: ...` vào `src/components/AGENTS.md:17`. File hiện có `27` dòng nội dung (`1-27`, không phải `1-26`), dài `3,594 chars / 3,606 UTF-8 bytes` (không phải `3,156 chars / 3,166 bytes`). Chỉ dẫn Mục 5 ("sau dòng `16` `- **Primitives**: ...` và trước dòng `17` `- **4 Async UI States**: ...`") không khớp file thực tế vì `- **4 Async UI States**: ...` đã dịch xuống dòng `18`. Cần cập nhật điểm neo tường minh và tổng dự kiến `4,243 chars / 4,256 bytes` (`3,606 + 650`).                                                                                                                                                                              |
| 3   | `DEFECT`         | `[MINOR]` | `scripts/verify-docs.mjs:558`                              | `[CMD]` `git status --short`, `node scripts/verify-docs.mjs --strict-shorthand`                                                                                                                                                                                                                                                                                                                               | Negative Probe 2 trong Mục 7 kiểm tra `git diff --stat` toàn repo kỳ vọng chỉ thấy 3 file khai báo, nhưng working tree hiện đã có nhiều file thay đổi chưa commit từ các đợt trước. Nên thu hẹp lệnh kiểm tra sang `git diff --stat -- src/components/AGENTS.md docs/CHANGELOG.md docs/plans/INDEX.md` để xác minh chính xác phạm vi đợt này.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 4   | `RISK_DISMISSED` | —         | `src/lib/store/toastStore.ts:26-32,66-96,149-209`          | `[SRC]` `src/lib/store/toastStore.ts:26-32,66-96,149-209`, `[CMD]` `npx vitest run src/lib/store/toastStore.test.ts src/components/ui/ToastContainer.test.tsx --reporter=dot` (`20/20` passed)                                                                                                                                                                                                                | Toàn bộ hằng số và logic trong 2 sub-bullet đầu của `Toast Standards` khớp 100% runtime: `MAX_VISIBLE_TOASTS = 3`, `computeToastDuration()` (`4s + floor(words/10)*1s`, `+1s` error, sàn `7s` khi có `action`, trần `10s`, `duration <= 0` sticky), dedupe tại chỗ chỉ cho non-action toasts (`!options.action && !t.action`), và `pickEvictionIndex()` + `deleteTimer(evicted.id)`.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 5   | `RISK_DISMISSED` | —         | `src/components/ui/ToastContainer.tsx:8-13,45-116,173-295` | `[SRC]` `src/components/ui/ToastContainer.tsx:8-13,45-116,173-295`, `src/app/styles/themes/_shared/animations.css:167-210`, `src/app/features/layout/components/MainLayout.tsx:13-14`, `[CMD]` `git grep -n "ToastContainer" src/`                                                                                                                                                                            | Xác minh duy nhất 1 `<ToastContainer />` trong `MainLayout.tsx:14`; phân tách WAI-ARIA (`error`/`warning` → `role="alert"` + `aria-live="assertive"`, `success`/`info` → `role="status"` + `aria-live="polite"`, `aria-atomic="true"`); đồng bộ `document.hidden` khi mount; `Escape` an toàn với `OPEN_OVERLAY_SELECTOR`; thoát `120ms` `.toast-exit` + `prefers-reduced-motion`; pointer swipe dùng `--toast-drag-x` qua `cardRef.current?.style.setProperty` (không dùng React `style={{}}`).                                                                                                                                                                                                                                                                                                      |
| 6   | `RISK_DISMISSED` | —         | `src/lib/utils/translations/en.ts:757,899`                 | `[SRC]` `src/lib/utils/translations/en.ts:757,899`, `src/lib/utils/translations/vi.ts:765,905`, `src/app/features/sidebar/components/SidebarItem.tsx:36-60`, `src/app/features/sidebar/components/ProjectNode.tsx:78-112`, `src/app/features/chat/components/FileManagerPanel.tsx:44-80`, `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:142-151`, `scripts/verify-docs.mjs:12-13,134-149` | Xác minh `tryAgain`/`undo` tồn tại 1:1 EN/VI, cả 3 caller Retry đều có `isMountedRef` guard cho `setState` sau `await`, và `useImageGenStudio` dùng `t("undo")`. Khối chèn `Toast Standards` đo thực tế đúng `648 chars / 649 UTF-8 bytes`, `0` GFM tables, `0` shorthand prefixes; tổng sau chèn của `src/components/AGENTS.md` (`4,256B <= 24,000B`) và `docs/CHANGELOG.md` (`33,956B < 35,000B`) đều đạt ngưỡng governance.                                                                                                                                                                                                                                                                                                                                                                        |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / Architecture)**: `PASS` — `[CMD]` `npx vitest run src/lib/store/toastStore.test.ts src/components/ui/ToastContainer.test.tsx --reporter=dot` (`20/20` pass); chỉ sửa tài liệu Markdown, không chạm runtime TS/CSS.
- **S2 (Lifecycle / Execution Anchors)**: **FAIL** — Finding #1 & #2 (`docs/CHANGELOG.md:22` trỏ nhầm sang mục Novelcrafter Wave 1–2 thay vì `docs/CHANGELOG.md:28`; `src/components/AGENTS.md:16-17` không còn nối trực tiếp tới `- **4 Async UI States**:` vì dòng `17` hiện là `- **Sheet vs. Dialog**:`).
- **S3 (DB / Migration)**: `N/A` (không thay đổi schema, migration, hay API).
- **S4 (UI Layout & Visual State)**: `N/A` (không thay đổi runtime UI/CSS; hành vi Toast hiện hữu đã kiểm chứng đối chiếu khớp 100%).
- **S5 (Security / Auth / Boundary)**: `PASS` — `[SRC]` `src/components/AGENTS.md:1-27` (chỉ tài liệu governance client UI, không chạm auth/secrets/`*.server.*`).
- **S6 (Governance Caps)**: **FAIL (số liệu plan bị lệch baseline)** — `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` hiện `PASS` (`src/components/AGENTS.md` `3,606B + 650B = 4,256B <= 24,000B`; `docs/CHANGELOG.md` `33,726B + 230B = 33,956B < 35,000B`), nhưng plan ghi sai baseline (`3,166B` / `33,167B`) và sai độ dài bullet CHANGELOG (`~185B` thay vì `229B` / `+230B` LF).

#### Yêu Cầu Sửa Đổi Cho Revision 2

1. **`[MAJOR]` Sửa điểm neo và phép tính byte của `docs/CHANGELOG.md`** (Mục 3, 5, 6, 7): Đổi tham chiếu mục `## 2026-12-22: Toast System Rules Upgrade` từ `docs/CHANGELOG.md:19-22` / dòng `22` sang `docs/CHANGELOG.md:25-28` (chèn ngay sau dòng `28` `- **Retry/Undo Wiring**: ...`); cập nhật baseline hiện tại `33,559 chars / 33,726 UTF-8 bytes`, độ dài dòng `- **Governance**: ...` là `229 bytes` (`+230 bytes` gồm LF), và tổng sau chèn `33,956 bytes` (`1,044 bytes` headroom `< 35,000 bytes`).
2. **`[MAJOR]` Sửa điểm neo và phép tính byte của `src/components/AGENTS.md`** (Mục 2, 3, 5, 6, 7): Cập nhật phạm vi tham chiếu từ `src/components/AGENTS.md:1-26` thành `src/components/AGENTS.md:1-27`, baseline hiện tại `3,594 chars / 3,606 UTF-8 bytes` (ghi nhận `Sheet System Upgrade` đã thêm `- **Sheet vs. Dialog**: ...` ở dòng `17`), chỉ rõ điểm neo mới (chèn ngay sau dòng `17` `- **Sheet vs. Dialog**: ...` và trước dòng `18` `- **4 Async UI States**: ...`, hoặc giữa dòng `16` và `17`), và tổng dự kiến `4,243 chars / 4,256 bytes`.
3. **`[MINOR]` Thu hẹp Negative Probe `git diff --stat`** (Mục 7): Đổi sang `git diff --stat -- src/components/AGENTS.md docs/CHANGELOG.md docs/plans/INDEX.md` (do working tree hiện có các thay đổi chưa commit từ các đợt trước).

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Flight Check (`[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-toast-standards-agents-md.md`)**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `SECTIONS 7/7` | `CRITIC_REQUIRED: yes (src/components/AGENTS.md)`.
- **Prior Findings Check (Audit Run 1 → Revision 2)**:
  - **#1 (`[MAJOR]` — Điểm neo & phép tính byte `docs/CHANGELOG.md`)**: **`ĐÃ SỬA`** — Đã đối chiếu trực tiếp `docs/CHANGELOG.md:25-28` (`172` dòng nội dung, `33,559 chars / 33,726 UTF-8 bytes`, LF); toàn bộ Mục 3, 5, 6, 7 chuyển chính xác sang chèn sau dòng `28` (`- **Retry/Undo Wiring**: ...`) của `## 2026-12-22: Toast System Rules Upgrade`, với bullet `229 bytes` (`+1` LF = `+230 bytes`) và tổng `33,789 chars / 33,956 UTF-8 bytes` (`1,044 bytes` headroom `< 35,000 bytes`).
  - **#2 (`[MAJOR]` — Điểm neo & phép tính byte `src/components/AGENTS.md`)**: **`ĐÃ SỬA`** — Đã đối chiếu trực tiếp `src/components/AGENTS.md:1-27` (`27` dòng nội dung, `3,594 chars / 3,606 UTF-8 bytes`, LF); toàn bộ Mục 2, 3, 5, 6, 7 chuyển chính xác sang chèn additive sau dòng `17` (`- **Sheet vs. Dialog**: ...`) và trước dòng `18` (`- **4 Async UI States**: ...`), với khối chèn `648 chars / 649 UTF-8 bytes` (`+1` LF = `+650 bytes`) và tổng `4,243 chars / 4,256 UTF-8 bytes` (dư `19,744 bytes` dưới trần `24,000 bytes`).
  - **#3 (`[MINOR]` — Negative Probe `git diff --stat`)**: **`ĐÃ SỬA`** — Mục 7 đã thu hẹp lệnh kiểm tra sang `git diff --stat -- src/components/AGENTS.md docs/CHANGELOG.md docs/plans/INDEX.md`.

#### Critic Findings

| #   | Loại             | Mức | `file:line`                                                | Bằng chứng                                                                                                                                                                                                                                                                    | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :-- | :--------------- | :-- | :--------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | —   | `docs/CHANGELOG.md:25-28`                                  | `[SRC]` `docs/CHANGELOG.md:25-28`, `[CMD]` `node -e` (`172` dòng nội dung, `33,559 chars / 33,726 UTF-8 bytes`, LF), `scripts/verify-docs.mjs:558`                                                                                                                            | Revision 2 trỏ chính xác tới cuối mục `## 2026-12-22: Toast System Rules Upgrade` (`docs/CHANGELOG.md:28`, `- **Retry/Undo Wiring**: ...`), tính đúng kích thước bullet (`229B + 1B LF = 230B`) và tổng sau chèn (`33,956B < 35,000B`, còn `1,044B` headroom); không còn nguy cơ chèn nhầm sang mục Wave 1–2.                                                                                                                 |
| 2   | `RISK_DISMISSED` | —   | `src/components/AGENTS.md:17-18`                           | `[SRC]` `src/components/AGENTS.md:1-27`, `[CMD]` `node -e` (`27` dòng nội dung, `3,594 chars / 3,606 UTF-8 bytes`, LF), `scripts/verify-docs.mjs:12-13,134-149`                                                                                                               | Điểm neo chèn giữa dòng `17` (`- **Sheet vs. Dialog**: ...`) và dòng `18` (`- **4 Async UI States**: ...`) khớp tuyệt đối với file hiện hành; khối `Toast Standards` (`648 chars / 649 UTF-8 bytes`, `0` GFM tables, `0` shorthand prefixes) đưa tổng lên `4,243 chars / 4,256 UTF-8 bytes` (an toàn dưới trần `16,000 chars / 24,000 bytes`).                                                                                |
| 3   | `RISK_DISMISSED` | —   | `src/lib/store/toastStore.ts:26-32,66-96,149-209`          | `[SRC]` `src/lib/store/toastStore.ts:26-32,66-96,149-209`, `[CMD]` `npx vitest run src/lib/store/toastStore.test.ts src/components/ui/ToastContainer.test.tsx --reporter=dot` (`20/20` passed)                                                                                | Nội dung 4 sub-bullets của `Toast Standards` được giữ nguyên toàn vẹn trong Revision 2 và khớp 100% hằng số/hành vi thực tế (`MAX_VISIBLE_TOASTS = 3`, `4s+1s/10w`, `+1s` error, sàn `7s` action, trần `10s`, `0` sticky, non-action `×N` dedupe, eviction timer cleanup).                                                                                                                                                    |
| 4   | `RISK_DISMISSED` | —   | `src/components/ui/ToastContainer.tsx:8-13,45-116,173-295` | `[SRC]` `src/components/ui/ToastContainer.tsx:8-13,45-116,173-295`, `src/app/styles/themes/_shared/animations.css:167-210`, `src/app/features/layout/components/MainLayout.tsx:13-14`, `src/lib/utils/translations/en.ts:757,899`, `src/lib/utils/translations/vi.ts:765,905` | Đã tái xác minh không có drift giữa tài liệu và runtime UI: single `<ToastContainer />` trong `MainLayout.tsx:14`, WAI-ARIA split (`alert`/`assertive` vs `status`/`polite`, `aria-atomic="true"`), hover/focus/mount `document.hidden` pause, overlay-safe `Escape`, `120ms` `.toast-exit` + `prefers-reduced-motion`, pointer swipe không dùng React `style={{}}`, và khóa `tryAgain`/`undo` + `isMountedRef` ở các caller. |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / Architecture)**: `PASS` — `[CMD]` `npx vitest run src/lib/store/toastStore.test.ts src/components/ui/ToastContainer.test.tsx --reporter=dot` (`20/20` pass); chỉ sửa 3 file Markdown governance/docs, không thay đổi runtime code.
- **S2 (Lifecycle / Execution Anchors)**: `PASS` — `[SRC]` `src/components/AGENTS.md:17-18`, `docs/CHANGELOG.md:25-28`: cả hai điểm neo `edit_file` khớp 100% nội dung file hiện hành, chèn additive thuần túy không sửa dòng lân cận.
- **S3 (DB / Migration)**: `N/A` (không thay đổi schema, migration, hay API route).
- **S4 (UI Layout & Visual State)**: `N/A` (không thay đổi runtime UI/CSS; mọi quy tắc đều khớp 100% với implementation hiện hữu).
- **S5 (Security / Auth / Boundary)**: `PASS` — `[SRC]` `src/components/AGENTS.md:1-27` (thuần tài liệu governance client UI, không chạm auth/secrets/`*.server.*`).
- **S6 (Governance Caps)**: `PASS` — `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`, `node -e`: `src/components/AGENTS.md` `3,606B + 650B = 4,256B <= 24,000B`; `docs/CHANGELOG.md` `33,726B + 230B = 33,956B < 35,000B` (`1,044B` headroom).

[AWAITING_CRITIC]

---

### Audit Run 3 — Independent Critic Pass

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon (critic)]`
- **Pre-Flight Check (`[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-toast-standards-agents-md.md`)**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `SECTIONS 7/7` | `CRITIC_REQUIRED: yes (src/components/AGENTS.md)`.
- **Independent Verification Commands (`[CMD]`)**:
  - `node scripts/verify-docs.mjs --strict-shorthand`: `PASS` (`[1/5]..[5/5]`, zero broken links, zero legacy paths, zero shorthand prefixes, `CHANGELOG.md` = `33,726 bytes < 35,000 bytes`).
  - `node -e` byte/line probe trên file live và 2 fenced blocks của plan: `src/components/AGENTS.md` = `27` dòng LF, `3,594 chars / 3,606 UTF-8 bytes`; khối chèn `Toast Standards` = `648 chars / 649 UTF-8 bytes` (`+1` LF = `650B`) ➔ tổng `4,243 chars / 4,256 UTF-8 bytes`. `docs/CHANGELOG.md` = `172` dòng LF, `33,559 chars / 33,726 UTF-8 bytes`; bullet `- **Governance**:` = `229 chars / 229 UTF-8 bytes` (`+1` LF = `230B`) ➔ tổng `33,789 chars / 33,956 UTF-8 bytes` (`1,044B` headroom).
  - `git grep -n "ToastContainer" src/`: xác nhận duy nhất 1 mount runtime tại `src/app/features/layout/components/MainLayout.tsx:14` (các match còn lại là định nghĩa component, unit test, và comment trong `confirm-dialog.tsx:21`).
  - `npx vitest run src/lib/store/toastStore.test.ts src/components/ui/ToastContainer.test.tsx --reporter=dot`: `PASS` (`2` files, `20/20` tests).
  - `git ls-files docs/plans/INDEX.md scripts/sync-plans-index.mjs`: xác nhận cả file index và script đồng bộ đều tồn tại.
- **Prior Findings Verification (Audit Run 1 → Revision 2)**:
  - **#1 (`[MAJOR]` — `docs/CHANGELOG.md` anchor & byte math)**: **`ĐÃ SỬA`** — Khớp trực tiếp `docs/CHANGELOG.md:25-28` và phép đo độc lập (`33,726B + 230B = 33,956B < 35,000B`).
  - **#2 (`[MAJOR]` — `src/components/AGENTS.md` anchor & byte math)**: **`ĐÃ SỬA`** — Khớp trực tiếp `src/components/AGENTS.md:17-18` và phép đo độc lập (`3,606B + 650B = 4,256B <= 24,000B`).
  - **#3 (`[MINOR]` — `git diff --stat` scope)**: **`ĐÃ SỬA`** — Đã thu hẹp chính xác vào 3 file khai báo trong Mục 7.

#### Critic Findings

| #   | Loại             | Mức | `file:line`                                                | Bằng chứng                                                                                                                                                                                                                                                                                                                                                           | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :-- | :--------------- | :-- | :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | —   | `src/components/AGENTS.md:17-18`                           | `[SRC]` `src/components/AGENTS.md:1-27`, `scripts/verify-docs.mjs:12-13,134-149,453-487`, `[CMD]` `node -e` & `node scripts/verify-docs.mjs --strict-shorthand`                                                                                                                                                                                                      | Điểm neo chèn additive ngay sau `- **Sheet vs. Dialog**: ...` (`line 17`) và trước `- **4 Async UI States**: ...` (`line 18`) khớp chính xác file live (`27` dòng LF, `3,594 chars / 3,606B`). Khối `Toast Standards` (`648 chars / 649B`, `+1B` LF = `650B`) chứa `0` GFM tables, `0` shorthand prefixes, `0` legacy paths, đưa tổng lên `4,243 chars / 4,256B` (dư `19,744B` dưới trần `24,000B` và `11,757 chars` dưới trần `16,000 chars`).                                                                                                                                                                                                                                                                |
| 2   | `RISK_DISMISSED` | —   | `docs/CHANGELOG.md:25-28`                                  | `[SRC]` `docs/CHANGELOG.md:25-28`, `scripts/verify-docs.mjs:558`, `[CMD]` `node -e` (`172` dòng LF, `33,559 chars / 33,726B`)                                                                                                                                                                                                                                        | Mục `## 2026-12-22: Toast System Rules Upgrade (\`toastStore\` + \`ToastContainer\`)`thực sự nằm ở dòng`25-28`với bullet cuối`- **Retry/Undo Wiring**: ...`ở dòng`28`. Thêm bullet `- **Governance**: ...` (`229B + 1B LF = 230B`) ngay sau dòng `28`đưa tổng lên`33,956B`, giữ an toàn `1,044B`headroom dưới trần`< 35,000B`của`verify-docs.mjs:558`.                                                                                                                                                                                                                                                                                                                                                         |
| 3   | `RISK_DISMISSED` | —   | `src/lib/store/toastStore.ts:26-32,66-96,149-209`          | `[SRC]` `src/lib/store/toastStore.ts:26-32,66-96,149-209`, `[CMD]` `npx vitest run src/lib/store/toastStore.test.ts src/components/ui/ToastContainer.test.tsx --reporter=dot` (`20/20` passed)                                                                                                                                                                       | Đối chiếu từng hằng số và nhánh logic: `MAX_VISIBLE_TOASTS = 3`, `computeToastDuration()` (`4000 + floor(words/10)*1000`, `+1000` cho `error`, sàn `7000` khi có `action`, trần `10_000`, giữ nguyên finite override, `duration <= 0` không tạo timer), dedupe tại chỗ chỉ khi `!options.action && !t.action` kèm `count` và reset timer, và `pickEvictionIndex()` + `deleteTimer(evicted.id)` đều khớp 100% nội dung đề xuất.                                                                                                                                                                                                                                                                                 |
| 4   | `RISK_DISMISSED` | —   | `src/components/ui/ToastContainer.tsx:8-13,45-116,173-310` | `[SRC]` `src/components/ui/ToastContainer.tsx:8-13,45-116,173-310`, `src/app/styles/themes/_shared/animations.css:167-210`, `src/app/features/layout/components/MainLayout.tsx:13-14`, `[CMD]` `git grep -n "ToastContainer" src/`                                                                                                                                   | Xác minh độc lập toàn bộ chuẩn UI/a11y/motion trong sub-bullet 2 & 4: duy nhất 1 `<ToastContainer />` tại `MainLayout.tsx:14`; phân tách `error`/`warning` (`role="alert"` + `aria-live="assertive"`) vs `success`/`info` (`role="status"` + `aria-live="polite"`) kèm `aria-atomic="true"` và `aria-hidden="true"` khi exiting; đồng bộ `setVisibilityPaused(document.hidden)` lúc mount + hover/focus pause; `Escape` global kiểm tra `e.defaultPrevented` & `OPEN_OVERLAY_SELECTOR` + focused `e.stopPropagation()`; `.toast-exit` `120ms` + `prefers-reduced-motion`; và pointer swipe cập nhật `data-dragging` + `--toast-drag-x` qua `cardRef.current?.style.setProperty` không dùng React `style={{}}`. |
| 5   | `RISK_DISMISSED` | —   | `src/lib/utils/translations/en.ts:757,899`                 | `[SRC]` `src/lib/utils/translations/en.ts:757,899`, `src/lib/utils/translations/vi.ts:765,905`, `src/app/features/sidebar/components/SidebarItem.tsx:36-60`, `src/app/features/sidebar/components/ProjectNode.tsx:78-112`, `src/app/features/chat/components/FileManagerPanel.tsx:44-80`, `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:142-151` | Xác minh `undo` (`"Undo"` / `"Hoàn tác"`) và `tryAgain` (`"Try Again"` / `"Thử lại"`) khớp 1:1 EN/VI; cả 3 call site Retry (`SidebarItem`, `ProjectNode`, `FileManagerPanel`) đều bọc `setState` sau `await` bằng `isMountedRef.current`; `useImageGenStudio` dùng `t("undo")` cho thao tác đảo ngược phía client; quy tắc giữ imperative `confirm()` cho xóa cứng DB đồng nhất với `src/components/AGENTS.md:16-17`.                                                                                                                                                                                                                                                                                          |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / Architecture)**: `PASS` — `[CMD]` `npx vitest run src/lib/store/toastStore.test.ts src/components/ui/ToastContainer.test.tsx --reporter=dot` (`20/20` passed); phạm vi thuần 3 file Markdown (`src/components/AGENTS.md`, `docs/CHANGELOG.md`, `docs/plans/INDEX.md`), `0` thay đổi runtime TS/CSS.
- **S2 (Lifecycle / Execution Anchors)**: `PASS` — `[SRC]` `src/components/AGENTS.md:17-18`, `docs/CHANGELOG.md:25-28`: cả hai điểm neo khớp chính xác nội dung live, chèn additive thuần túy không sửa dòng lân cận.
- **S3 (DB / Migration)**: `N/A` (không chạm database schema, SQL migration, hay API route).
- **S4 (UI Layout & Visual State)**: `N/A` (không thay đổi runtime UI/CSS; mọi hành vi Toast trong tài liệu đã xác minh khớp 100% code live).
- **S5 (Security / Auth / Boundary)**: `PASS` — `[SRC]` `src/components/AGENTS.md:1-27` (chỉ tài liệu governance client UI, không rò rỉ boundary `*.server.*`/auth/secrets).
- **S6 (Governance Caps)**: `PASS` — `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`, `node -e`: `src/components/AGENTS.md` `4,256B <= 24,000B` (`4,243 <= 16,000` chars); `docs/CHANGELOG.md` `33,956B < 35,000B` (`1,044B` headroom).

CRITIC_VERDICT: AGREE

[PLAN_APPROVED]
