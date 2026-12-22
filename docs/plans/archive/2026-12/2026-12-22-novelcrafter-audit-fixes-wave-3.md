# Implementation Plan: Novelcrafter Audit Fixes — Wave 3 (P2)

- **Date**: 2026-12-22
- **Risk Tier**: Tier 2 — High-Risk (cập nhật `src/app/api/AGENTS.md` kích hoạt `**/AGENTS.md`, và bổ sung safe logging trong 5 module server `codexEncryption.server.ts`, `codexExtract.server.ts`, `storyPersistence.server.ts`, `novelcrafterStreamRunner.server.ts`, `workshopChat.server.ts`)
- **Status**: Completed
- **Revision**: 2
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Hoàn tất toàn bộ 6 nhóm hạng mục **Wave 3 (P2)** và quy trình đóng/lưu trữ kế hoạch sau kiểm toán Novelcrafter, đưa bề mặt Codex về `0` lỗi `axe-core` serious/critical, xóa bỏ toàn bộ nhãn tiếng Anh viết cứng còn sót, củng cố độ phủ kiểm thử co-located, chuẩn hóa ghi log an toàn cho các khối `catch` còn sót, tách nhỏ `NovelcrafterStudioApp.tsx` xuống dưới `650` dòng, và đồng bộ tài liệu quản trị:

1. **Khắc phục 3 lỗi `axe-core` A11y Codex từ Visual QA & gắn nhãn toàn bộ trường nhập liệu Codex**:
   - `CodexEntryList.tsx`: thay `div[role="list"]` + con `<button>` trực tiếp bằng `<ul className="space-y-2 list-none" role="list">` + `<li key={entry.id}>` bọc `<button>` để triệt tiêu lỗi critical `aria-required-children`; thay `text-(--faint)` sang `text-(--muted)` cho vai trò (`entry.role`), số chương xuất hiện, và biểu tượng ẩn AI để triệt tiêu lỗi serious `color-contrast` ở Dark/Light mode.
   - `CodexEntryDetailPanel.tsx`: dùng `useId()` liên kết `<label htmlFor>` với `<input id>` / `<textarea id>` cho toàn bộ 6 trường (Name, Role, Summary, Description, Appearance, Private notes) để triệt tiêu lỗi critical `label`.
   - `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, `CodexProgressionsSection.tsx`, `CodexAutoExtractModal.tsx`, `UnifiedCodexWorkspace.tsx`: gắn nhãn tường minh cho toàn bộ `<input>` còn thiếu (`useId()` cho Aliases & Tags trong `CodexChipEditor`, `aria-label` cho ô nhập nhãn quan hệ trong `CodexRelationsSection` và ô nhập mốc diễn tiến trong `CodexProgressionsSection`), nâng các dòng chữ `text-(--faint)` dễ thiếu tương phản lên `text-(--muted)`, bỏ `opacity-75` trên số đếm danh mục tại `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:285` (tránh tụt tương phản Light Mode `< 4.5:1`), và bổ sung `aria-pressed` cho các nút lọc danh mục/phạm vi.
2. **Loại bỏ toàn bộ nhãn Codex viết cứng (Bilingual VI/EN 1:1)**:
   - Thay `+ Aliases:` tại `src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx:212` bằng `t("novelcrafterCodexAliasesLabel")` (khóa đã tồn tại trong `src/lib/utils/translations/vi.ts:1406` & `src/lib/utils/translations/en.ts:1404`).
   - Thêm 2 khóa dịch đối xứng 1:1 (`novelcrafterCodexMentionsCount`, `novelcrafterChapterShort`) vào `src/lib/utils/translations/{vi,en}.ts` (tuân thủ bảng thuật ngữ cố định `Chương` / `Ch.` tại `.agents/rules/02-bilingual-writing.md`) và áp dụng cho `src/app/features/novelcrafter/components/CodexEntryList.tsx:104`, `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:389`, và `src/app/features/novelcrafter/components/CodexProgressionsSection.tsx:83,141`.
3. **Mở rộng độ phủ kiểm thử co-located**:
   - Tạo mới `src/lib/features/novelcrafter/storySchemas.test.ts` kiểm thử đầy đủ `StoryBibleSchema`, `NovelcrafterChapterSchema`, `NovelcrafterRoutingConfigSchema`, `NovelcrafterHistoryCardSchema`, `NovelcrafterStoryStateSchema`, và `createDefaultStoryState` cùng các ranh giới giới hạn và trường hợp dữ liệu không hợp lệ.
   - Cập nhật `UnifiedCodexWorkspace.test.tsx`, `NovelcrafterA11yNames.test.tsx`, `requiredKeys.test.ts`, và `codexEncryption.server.test.ts` để xác minh cấu trúc danh sách `list`/`listitem`, nhãn form `getByLabelText`, chuỗi Codex đa ngôn ngữ, và tính an toàn khi ghi log không rò rỉ ciphertext/bí mật.
4. **Kiểm toán 100% khối `catch {` trong Novelcrafter & bổ sung safe logging có kiểm soát**:
   - Rà soát đủ 27 khối `catch {` trên 13 tệp trong `src/app/features/novelcrafter/` và `src/lib/features/novelcrafter/`.
   - Giữ nguyên im lặng (kèm chú thích rõ lý do) đối với các probe không phải lỗi (ProseMirror `.view`/`coordsAtPos`, dò `window.localStorage`/`window.indexedDB`, parse JSON từng phần khi stream, cleanup test, đóng stream đã đóng).
   - Chỉ bổ sung `logger.debug` / `logger.warn` cho các lỗi vận hành thực sự bị nuốt im lặng hoặc cần tín hiệu chẩn đoán (lỗi giải mã/JSON server, lỗi callback `onFirstModelOutput`, lỗi đọc/ghi/xóa `localStorage` & `IndexedDB`, frame SSE JSON hỏng, fallback preview sang sample). Tuyệt đối không ghi văn bản truyện, ciphertext, secret, hay API key; không dùng `console.log`; không đổi kiểu trả về hay hành vi ném lỗi.
5. **Tách mô-đun `NovelcrafterStudioApp.tsx` (hiện `813` dòng > ngưỡng khuyến nghị `800`)**:
   - Trích xuất custom hook gắn kết `src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.ts` (kèm co-located test `useStudioWorkspaceActions.test.ts`) chứa vòng lặp phím tắt toàn cục & chuỗi `Escape`, `previewSource` memo, các hàm `handleAppendToChapter`, `handleReplaceSelection`, `handleApplyToBible`, `jumpToBibleSection`, và `handleExportManuscript` / `handleImportBackupFile`.
   - Đưa `NovelcrafterStudioApp.tsx` xuống khoảng `~625` dòng (`< 650` dòng), giữ nguyên `100%` hành vi chạy thực tế và `0` vi phạm `AF-01..AF-07`.
6. **Đồng bộ `src/app/api/AGENTS.md`**:
   - Chuyển `src/app/api/novelcrafter/quick-check/route.ts:6` từ nhóm `30s` (`src/app/api/AGENTS.md:20`) lên nhóm `60s` (`src/app/api/AGENTS.md:19`) khớp đúng mã nguồn `export const maxDuration = 60;`.
7. **Hoàn tất Changelog, Visual QA Gate & Lưu trữ kế hoạch**:
   - Cập nhật `docs/CHANGELOG.md` (giữ chặt `< 35,000` bytes; hiện tại `33,159` bytes).
   - Chạy đầy đủ Verification Gate + Visual QA Playwright Gate xác nhận **`0` horizontal overflow và `0` lỗi `axe-core` serious/critical trên toàn bộ 16 ảnh chụp** (bao gồm Codex Desktop & Mobile × Dark/Light khi mở panel chi tiết).
   - Đánh dấu `- [x]` và `Status: Completed`, chuyển cả `2026-12-22-novelcrafter-audit-fixes-wave-1-2.md` và `2026-12-22-novelcrafter-audit-fixes-wave-3.md` vào `docs/plans/archive/2026-12/`, chạy `node scripts/sync-plans-index.mjs` cập nhật `docs/plans/INDEX.md`.

#### Out of Scope (What We're NOT Doing)

- **Không thay đổi CSDL / SQL Migration**: Không chỉnh sửa bất kỳ tệp nào trong `supabase/**`.
- **Không thay đổi logic nghiệp vụ, hợp đồng API hay chữ ký trả về của các route/service Novelcrafter**: Item 4 chỉ thêm safe logging/comment, giữ nguyên 100% status code, error code, và return value; Item 5 chỉ tách code nội bộ của `NovelcrafterStudioApp.tsx`.
- **Không nâng cấp dependency trong `package.json`**: Giữ nguyên phiên bản đã cài đặt.
- **Không chạm vào các feature ngoài Novelcrafter** (trừ 2 khóa dịch 1:1 trong `src/lib/utils/translations/{vi,en}.ts`, `requiredKeys.test.ts`, và 2 dòng trong `src/app/api/AGENTS.md`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Pre-Work Reading đã đọc trực tiếp (`read_file`)

- `.agents/rules/00-core.md` — Quy tắc TypeScript strict (cấm `any`), cấm `console.log`, cấm silent catch, co-located tests, Git chỉ đọc.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk (`@planner ↔ @reviewer` + Independent Critic Pass), lệnh kiểm chứng PowerShell 5.1 (`;`), Visual QA Playwright Gate, phân loại test Loại A/B/C, giới hạn dung lượng `docs/CHANGELOG.md` (`< 35,000` bytes).
- `.agents/rules/02-bilingual-writing.md` — Tiêu chuẩn đa ngôn ngữ VI/EN, Bảng thuật ngữ cố định (`Chương` cho `Chapter`, `Hồ sơ Truyện` cho `Story Bible`), và quy chuẩn viết kỹ thuật STE-lite.
- `src/app/api/AGENTS.md` — Bảng phân tầng `maxDuration` tại dòng `17-21`.
- `src/components/AGENTS.md` — Token Vikini 3.0 Tailwind v4 (`text-(--muted)` thay `text-(--faint)` ở nền tương phản thấp), A11y (`<button>`, `aria-pressed`, `focus-visible:ring-2`), Visual QA Playwright (`1440×900` & `375×812` × Dark/Light).
- `src/lib/AGENTS.md` — Ranh giới tự động `AF-01..AF-07` (`tests/architecture/fitness.test.ts`), bắt buộc `/blast-radius` và co-located `*.test.ts`.
- `package.json`, `scripts/verify-plan.mjs`, `scripts/sync-plans-index.mjs`, `src/lib/utils/logger.ts`, `src/app/styles/themes/_shared/base.css`, `docs/CHANGELOG.md`, `docs/plans/INDEX.md`.

#### Skills Loaded & Applied

- **`.agents/skills/add-translation/SKILL.md`**: Áp dụng cho `src/lib/utils/translations/{vi,en}.ts` và `requiredKeys.test.ts` — đặt tên khóa camelCase, thêm đối xứng 1:1 vào cả `vi.ts` và `en.ts`, chỉ đọc qua `useLanguage()` + `t("key")`, xác minh khớp khóa qua `npm run type-check`.
- **`.agents/skills/api-patterns/SKILL.md`**: Áp dụng để xác nhận việc đồng bộ `src/app/api/AGENTS.md` và safe logging trong `*.server.ts` không phá vỡ chuẩn `AppError` / `{ success, error: { message, code } }` và không làm rò rỉ dữ liệu nhạy cảm.
- **`.agents/skills/vikini-investigate/SKILL.md`**: Áp dụng Mode 4 (`/blast-radius`) để quét toàn bộ callers tĩnh/mock cho mọi component Codex, `NovelcrafterStudioApp.tsx`, `storySchemas.ts`, và các module sửa `catch` trước khi lên thiết kế.

---

### 3. Assumptions & Cross-Task Dependencies

#### Bằng Chứng Khảo Sát Trực Tiếp (`[SRC]` / `[CMD]`)

1. **Item 1 — 3 lỗi `axe-core` Codex & các trường nhập liệu thiếu nhãn**:
   - `[SRC]` `src/app/features/novelcrafter/components/CodexEntryList.tsx:37-49,84,95,104`: Dùng `<div className="space-y-2" role="list">` chứa con trực tiếp `<button>` (gây lỗi critical `aria-required-children`), và dùng `text-(--faint)` (`#8f8278` tại `src/app/styles/themes/_shared/base.css:89`) trên `--surface` / `--soft` cho `entry.role` (dòng 95) và số chương (dòng 104) gây lỗi serious `color-contrast` ở Dark mode.
   - `[SRC]` `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:165-186,202-214,270-294,316-358`: 6 cặp `<label>`/`<span>` và `<input>`/`<textarea>` (Name, Role, Summary, Description, Appearance, Private notes) không có `htmlFor`/`id` (gây lỗi critical `label`). Category `<select>` (dòng 84) đã có `aria-label` và POV checkbox (dòng 190) đã bọc trong `<label>`.
   - `[SRC]` `src/app/features/novelcrafter/components/CodexChipEditor.tsx:43,65-89`: `<input type="text">` (dòng 65) chỉ có `<div ...>{label}</div>` (dòng 43) và `placeholder`, thiếu `htmlFor`/`id`; nút `+` (dòng 84) dùng `aria-label={label}` sẽ trùng tên với input sau khi liên kết label nên cần đổi sang `${t("ncTipCodexChipAdd")}: ${label}`.
   - `[SRC]` `src/app/features/novelcrafter/components/CodexRelationsSection.tsx:134,143-149`: `<select>` (dòng 134) đã có `aria-label`, nhưng `<input type="text">` (dòng 143) chưa có `aria-label` hay `<label>`.
   - `[SRC]` `src/app/features/novelcrafter/components/CodexProgressionsSection.tsx:70,73,136,145-158`: `<input type="text">` (dòng 145) chưa có `aria-label`; số đếm (dòng 70) và gợi ý (dòng 73) dùng `text-(--faint)` dễ giảm tương phản.
   - `[SRC]` `src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx:69-85,174`: Nút chọn scope chưa có `aria-pressed`; mô tả (dòng 174) dùng `text-(--faint)`.
   - `[SRC]` `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:235,243,254-288`: Search `<input>` và visibility `<select>` đã có `aria-label`; các nút lọc category chưa có `aria-pressed`, và số đếm danh mục dòng `285` (`<span className="tabular-nums opacity-75">{count}</span>`) bị giảm tương phản xuống `3.40:1–4.09:1` (`< 4.5:1` WCAG AA) ở Light Mode nên phải bỏ `opacity-75`.
2. **Item 2 — Nhãn Codex viết cứng & khóa dịch hiện có**:
   - `[SRC]` `src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx:212`: `+ Aliases: {u.addAliases.join(", ")}` — khóa `novelcrafterCodexAliasesLabel` đã tồn tại tại `[SRC]` `src/lib/utils/translations/vi.ts:1406` (`"Tên gọi khác"`) và `src/lib/utils/translations/en.ts:1404` (`"Aliases"`).
   - `[SRC]` `src/app/features/novelcrafter/components/CodexEntryList.tsx:104`: `· {mentions.items.length} ch` (viết cứng `ch`).
   - `[SRC]` `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:389`: `` `Ch.${item.chapterNumber} · ${item.proseCount}×` `` (viết cứng `Ch.`).
   - `[SRC]` `src/app/features/novelcrafter/components/CodexProgressionsSection.tsx:83,141`: `` `Ch.${chInfo.idx + 1}: ${chInfo.title}` `` và `` `Ch.${idx + 1} · ${ch.title}` `` (viết cứng `Ch.`).
   - `[CMD]` `git grep -n "Ch\.\| ch<" src/app/features/novelcrafter/` xác nhận chỉ còn đúng 4 vị trí trên mang nhãn `Ch.` / `ch` viết cứng trong UI Novelcrafter.
3. **Item 3 — Độ phủ kiểm thử co-located hiện tại**:
   - `[CMD]` `git ls-files "src/lib/features/novelcrafter/*.test.*"` xác nhận chưa tồn tại `src/lib/features/novelcrafter/storySchemas.test.ts` (file `src/lib/features/novelcrafter/streamSchemas.test.ts:12-32` mới chỉ kiểm tra `version` trên `NovelcrafterChapterSchema`).
   - `[SRC]` `src/lib/features/novelcrafter/storySchemas.ts:36-263` và `src/lib/features/novelcrafter/storyConstants.ts:153-169` định nghĩa đầy đủ schema và hằng số biên (`MAX_CHAPTERS = 100`, `MAX_HISTORY_CARDS = 50`, `MAX_CHARACTER_CARDS = 15`, `MAX_WORLD_ELEMENTS = 15`, `MAX_OUTLINE_ITEMS = 40`, `MAX_FEEDBACK_ITEMS_PER_CHAPTER = 50`, `MAX_CHAPTER_SNAPSHOTS = 5`, `MAX_CHAPTER_PROSE_CHARS = 150_000`).
4. **Item 4 — Kiểm kê đủ 27 khối `catch {` trên 13 tệp Novelcrafter**:
   - `[CMD]` `git grep -n "catch\s*{" src/app/features/novelcrafter/ src/lib/features/novelcrafter/` trả về chính xác 27 vị trí trên 13 tệp:
     - **Probe / Guard hợp lệ (14 vị trí — giữ im lặng + comment giải thích rõ)**:
       - `src/app/features/novelcrafter/hooks/useInlineAiDiff.ts:39` (Tiptap `.view` getter probe)
       - `src/app/features/novelcrafter/utils/tiptapEditorHelpers.ts:42,56` (`.view` & `coordsAtPos` DOM probe)
       - `src/lib/features/novelcrafter/codexExtract.ts:124,130` (`JSON.parse` full → fallback `{...}` → ném `Error`)
       - `src/lib/features/novelcrafter/draftStorage.ts:22` (`window.localStorage` availability probe)
       - `src/lib/features/novelcrafter/feedbackParser.ts:102,248` (streaming partial JSON probe & regex quote fallback)
       - `src/lib/features/novelcrafter/indexedDbDraftStore.ts:50,85` (test cleanup `db.close()` & `window.indexedDB` probe)
       - `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:90,228` (closed-stream `enqueue`/`close` guard)
       - `src/lib/features/novelcrafter/storyBackupJson.ts:75` (trả kết quả có cấu trúc `{ ok: false, code: "INVALID_JSON" }`)
       - `src/lib/features/novelcrafter/workshopChat.server.ts:74,198` (closed-stream `enqueue`/`close` guard) _(15 vị trí tính cả 2 dòng `codexExtract.ts`)_
     - **Cần bổ sung Safe Logging (`logger.warn` / `logger.debug`, tuyệt đối không log prose/ciphertext/secrets — 12 vị trí trên 9 tệp)**:
       - `src/app/features/novelcrafter/utils/novelcrafterSseParser.ts:22` → `logger.debug` khi bỏ qua SSE frame JSON hỏng (không log `dataRaw`).
       - `src/lib/features/novelcrafter/codexEncryption.server.ts:59` → `codexEncLogger.warn` (`fieldName` + error name) trước khi ném `AppError(500, "STORY_STATE_CORRUPTED")`.
       - `src/lib/features/novelcrafter/codexExtract.server.ts:125` → `codexExtractLogger.warn` (`model`, `routedModel`, `textLength`) trước khi ném `AppError(502, "CODEX_EXTRACT_INVALID_JSON")`.
       - `src/lib/features/novelcrafter/draftStorage.ts:45,68,100,123` → `draftStorageLogger.warn` (tên thao tác + `err instanceof Error ? err.name : "unknown"`, không log nội dung truyện).
       - `src/lib/features/novelcrafter/indexedDbDraftStore.ts:247,277` → `idbDraftLogger.warn` (thao tác `read`/`delete` + `err instanceof Error ? err.name : "unknown"`, không log nội dung truyện).
       - `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:101` → `streamLogger.warn` khi callback `onFirstModelOutput` ném lỗi.
       - `src/lib/features/novelcrafter/promptStudioPreview.ts:261` → `previewLogger.debug` (`key` + error name) khi rơi về sample preview.
       - `src/lib/features/novelcrafter/storyPersistence.server.ts:214` → `dbLogger.warn` (`conversationId` + error name) khi bundle normalized hiện tại giải mã thất bại trong lúc lưu.
       - `src/lib/features/novelcrafter/workshopChat.server.ts:85` → `workshopLogger.warn` khi callback `onFirstModelOutput` ném lỗi.
   - `[CMD]` `git grep -n "console\.warn" src/lib/features/novelcrafter/ src/app/features/novelcrafter/` trả về `0` kết quả — không có test nào assert `console.warn` không được gọi.
   - `[SRC]` `src/lib/utils/logger.ts:1-217`: `logger` có `0` import nội bộ (không tạo chu trình `AF-05` hay cạnh chéo `AF-06`), hỗ trợ `logger.withContext(...)` chuẩn cả phía server lẫn client.
5. **Item 5 — Cấu trúc `NovelcrafterStudioApp.tsx` (813 dòng)**:
   - `[SRC]` `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:304-475,481-484,619-655`: `NovelcrafterModalsHost.tsx` (`1-97`) đã tách sẵn lớp modal/overlay; phần phình to nằm ở `172` dòng keyboard/actions/previewSource (`304-475`) và `37` dòng closure export/import nội tuyến trong JSX (`619-655`). Lưu ý `currentTitle` đang khai báo tại dòng `484` **sau** hai lệnh `return` sớm (`481-482`), do đó bắt buộc nâng `const currentTitle = ...` lên **trước** dòng `481` để gọi `useStudioWorkspaceActions(...)` vô điều kiện đúng `react-hooks/rules-of-hooks`. Tách các logic này sang `useStudioWorkspaceActions.ts` rút gọn `NovelcrafterStudioApp.tsx` xuống `~630` dòng (`< 650`) mà không sinh wrapper JSX nông.
6. **Item 6 & Item 7 — `maxDuration`, `CHANGELOG.md` & Archive**:
   - `[SRC]` `src/app/api/novelcrafter/quick-check/route.ts:6`: `export const maxDuration = 60;`.
   - `[SRC]` `src/app/api/AGENTS.md:19-20`: Hiện đang liệt kê `src/app/api/novelcrafter/quick-check/route.ts:6` sai ở nhóm `30s` (dòng 20).
   - `[CMD]` `(Get-Item docs/CHANGELOG.md).Length` = `33,159` bytes (`1,841` bytes dự phòng dưới trần `35,000` bytes).

#### Kết Quả `/blast-radius` Cho Các Module & Component Sửa Đổi

_(Quét bằng `[CMD]` `git grep` trên toàn bộ `src/` và `tests/`.)_

| Caller                                                                                                                | `file:line`                                                                                                                                                                                                      | Tầng | Cách tham chiếu          | Usage Pattern                                                                 | Compatible?                                                                            |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `UnifiedCodexWorkspace.tsx`                                                                                           | `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:26-29,300,311,347,366`                                                                                                                       | 1    | `static import`          | Render `CodexEntryList`, `CodexEntryDetailPanel`, `CodexAutoExtractModal`     | `Yes` (props không đổi)                                                                |
| `CodexEntryDetailPanel.tsx`                                                                                           | `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:26-28,217,225,299,361`                                                                                                                       | 1    | `static import`          | Render `CodexChipEditor`, `CodexRelationsSection`, `CodexProgressionsSection` | `Yes` (props không đổi)                                                                |
| `src/app/novelcrafter/page.tsx`                                                                                       | `src/app/novelcrafter/page.tsx:4,11`                                                                                                                                                                             | 1    | `static import`          | Render `<NovelcrafterStudioApp />`                                            | `Yes` (export mặc định & không nhận prop)                                              |
| `UnifiedCodexWorkspace.test.tsx`                                                                                      | `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.test.tsx:6-7`                                                                                                                                    | 1    | `static import` (test)   | Kiểm thử `UnifiedCodexWorkspace` & `CodexEntryDetailPanel`                    | `Yes` (cập nhật thêm assertion A11y & i18n)                                            |
| `streamSchemas.ts`, `types.ts`, `storyBackupJson.ts`, `workshopChatPrompt.ts`                                         | `src/lib/features/novelcrafter/types.ts:6`, `src/lib/features/novelcrafter/streamSchemas.ts:53`, `src/lib/features/novelcrafter/storyBackupJson.ts:11`, `src/lib/features/novelcrafter/workshopChatPrompt.ts:15` | 1    | `static import`          | Tái xuất / dùng schema từ `storySchemas.ts`                                   | `Yes` (`storySchemas.ts` không sửa; chỉ thêm `storySchemas.test.ts`)                   |
| `storyEncryption.server.ts`, `codexEncryption.server.test.ts`                                                         | `src/lib/features/novelcrafter/codexEncryption.server.test.ts:9-13`                                                                                                                                              | 1    | `static import`          | Gọi `decryptCodexJsonField` / `decryptCodexRows`                              | `Yes` (chỉ thêm `logger.warn`, giữ nguyên `AppError` 500 `STORY_STATE_CORRUPTED`)      |
| `POST /api/novelcrafter/codex-extract`, `codexExtract.server.test.ts`                                                 | `src/app/api/novelcrafter/codex-extract/route.ts:15,88`, `src/lib/features/novelcrafter/codexExtract.server.test.ts:1-20`                                                                                        | 1    | `static import` / `mock` | Gọi `runCodexAutoExtract`                                                     | `Yes` (chỉ thêm `logger.warn`, giữ nguyên `AppError` 502 `CODEX_EXTRACT_INVALID_JSON`) |
| `POST /api/novelcrafter/state`, `chapterPersistence.server.ts`, `storyPersistence.server.test.ts`                     | `src/app/api/novelcrafter/state/route.ts:11`, `src/lib/features/novelcrafter/chapterPersistence.server.ts:21`                                                                                                    | 1    | `static import` / `mock` | Gọi `saveStoryState`                                                          | `Yes` (chỉ thêm `dbLogger.warn`, giữ nguyên luồng `existingCorrupted`)                 |
| `POST /api/novelcrafter/stream`, `POST /api/novelcrafter/workshop-chat`                                               | `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:101`, `src/lib/features/novelcrafter/workshopChat.server.ts:85`                                                                                | 1    | `static import`          | SSE stream `onFirstModelOutput` callback                                      | `Yes` (chỉ thêm `logger.warn`, không làm đứt stream)                                   |
| `draftStorage.test.ts`, `indexedDbDraftStore.test.ts`, `promptStudioPreview.test.ts`, `novelcrafterSseParser.test.ts` | Co-located test suites tương ứng                                                                                                                                                                                 | 1    | `static import`          | Kiểm thử fallback khi storage/JSON lỗi                                        | `Yes` (return value giữ nguyên 100%, `0` spy xung đột trên `console.warn`)             |

- **Co-Located Tests Affected**: Chạy toàn bộ suite Novelcrafter (`src/lib/features/novelcrafter/*.test.ts`, `src/app/features/novelcrafter/**/*.test.{ts,tsx}`, `src/lib/utils/translations/requiredKeys.test.ts`, `tests/architecture/fitness.test.ts`) sau khi thực thi.

---

### 4. Bảng Verified Versions

_(Đối chiếu trực tiếp giữa `package.json` cục bộ và `search_web` npm 2026 — không nâng cấp package trong kế hoạch này.)_

| Package                  | Installed (`package.json`) | Verified Latest (2026) | Source / Notes                                                                                                          |
| ------------------------ | -------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `next`                   | `^16.5.1`                  | `16.5.x`               | `[SRC]` `package.json:68` (Next.js 16 App Router, `maxDuration` route config)                                           |
| `react` / `react-dom`    | `^19.2.3`                  | `19.2.x`               | `[SRC]` `package.json:73-74` (`useId()` cho liên kết `<label htmlFor>` ↔ `<input id>`)                                  |
| `zod`                    | `^4.6.7`                   | `4.6.7`                | `[SRC]` `package.json:83`; `[URL]` https://www.npmjs.com/package/zod (`storySchemas.ts` Zod v4)                         |
| `axe-core`               | `4.11.1`                   | `4.14.1`               | `[SRC]` `package.json:100`; `[URL]` https://www.npmjs.com/package/axe-core (Visual QA A11y gate)                        |
| `@testing-library/react` | `^16.3.1`                  | `16.3.3`               | `[SRC]` `package.json:91`; `[URL]` https://www.npmjs.com/package/@testing-library/react (`getByLabelText`, `getByRole`) |
| `vitest`                 | `^4.1.12`                  | `5.1.2`                | `[SRC]` `package.json:116`; `[URL]` https://www.npmjs.com/package/vitest                                                |
| `@playwright/test`       | `^1.62.1`                  | `1.66.x`               | `[SRC]` `package.json:89` (Visual QA runner)                                                                            |
| `tailwindcss`            | `^4.1.18`                  | `4.x`                  | `[SRC]` `package.json:113` (Vikini 3.0 CSS tokens `text-(--muted)`)                                                     |
| `node` (engine)          | `24.x`                     | `24.x` LTS             | `[SRC]` `package.json:119`                                                                                              |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Item 1 & Item 2 — Codex A11y Violations, Form Labels & Bilingual VI/EN Parity

- `[MODIFY]` `src/app/features/novelcrafter/components/CodexEntryList.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/CodexChipEditor.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/CodexRelationsSection.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/CodexProgressionsSection.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx`
- `[MODIFY]` `src/lib/utils/translations/vi.ts`
- `[MODIFY]` `src/lib/utils/translations/en.ts`

#### Item 4 — Silent Catch Audit & Safe Logging Cleanup

- `[MODIFY]` `src/app/features/novelcrafter/hooks/useInlineAiDiff.ts`
- `[MODIFY]` `src/app/features/novelcrafter/utils/novelcrafterSseParser.ts`
- `[MODIFY]` `src/app/features/novelcrafter/utils/tiptapEditorHelpers.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/codexEncryption.server.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/codexExtract.server.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/codexExtract.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/draftStorage.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/feedbackParser.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/indexedDbDraftStore.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/promptStudioPreview.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/storyPersistence.server.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/workshopChat.server.ts`

#### Item 5 — Modularize `NovelcrafterStudioApp.tsx`

- `[NEW]` `src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.ts`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`

#### Item 6 — Sync API Governance Doc

- `[MODIFY]` `src/app/api/AGENTS.md`

#### Item 3 — Co-Located Tests

- `[NEW]` `src/lib/features/novelcrafter/storySchemas.test.ts`
- `[NEW]` `src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.test.ts`
- `[MODIFY]` `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterA11yNames.test.tsx`
- `[MODIFY]` `src/lib/utils/translations/requiredKeys.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/codexEncryption.server.test.ts`

#### Item 7 — Changelog & Plan Index Sync

- `[MODIFY]` `docs/CHANGELOG.md`
- `[MODIFY]` `docs/plans/INDEX.md`

---

### 6. Caller-First Design Sketch

#### A. Codex A11y & Bilingual Labels (Items 1–2)

1. **Khóa dịch mới đối xứng 1:1 (`src/lib/utils/translations/{vi,en}.ts`)**:

   ```ts
   // vi.ts (đặt cạnh nhóm novelcrafterCodex* tại ~dòng 2002)
   novelcrafterCodexMentionsCount: "{count} chương",
   novelcrafterChapterShort: "Chương {n}",

   // en.ts (đặt cùng vị trí tương ứng tại ~dòng 2010)
   novelcrafterCodexMentionsCount: "{count} ch",
   novelcrafterChapterShort: "Ch.{n}",
   ```

   - `src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx:212` tái sử dụng khóa đã có:
     `+ {t("novelcrafterCodexAliasesLabel")}: {u.addAliases.join(", ")}`.

2. **Cấu trúc ngữ nghĩa & tương phản `CodexEntryList.tsx`**:

   ```tsx
   <ul className="space-y-2 list-none" role="list">
     {entries.map((entry) => (
       <li key={entry.id}>
         <button type="button" data-testid={`codex-card-${entry.id}`} ...>
           {/* ... */}
           {entry.role && (
             <span className="text-(--muted) truncate max-w-[140px]">· {entry.role}</span>
           )}
           {mentions && mentions.items.length > 0 && (
             <span className="text-(--muted) tabular-nums">
               {`· ${t("novelcrafterCodexMentionsCount").replace("{count}", String(mentions.items.length))}`}
             </span>
           )}
         </button>
       </li>
     ))}
   </ul>
   ```

3. **Liên kết `useId()` trong `CodexEntryDetailPanel.tsx` và `CodexChipEditor.tsx`**:
   - Trong `CodexEntryDetailPanel`: khai báo `const fieldIdPrefix = useId();` → `nameId`, `roleId`, `summaryId`, `privateNotesId`, và `${fieldIdPrefix}-${field.key}` cho `description` / `appearance`.
   - Đối với Private Notes (`src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:316-358`): tách `<label htmlFor={privateNotesId}>` chứa icon + text tiêu đề riêng khỏi `<NovelcrafterHelpButton>` (nằm cùng flex container, không lồng bên trong `<label>`) để click nút trợ giúp không kích hoạt focus vào `<textarea id={privateNotesId}>`.
   - Trong `CodexChipEditor`: khai báo `const inputId = useId();`, đổi `<div ...>{label}</div>` thành `<label htmlFor={inputId} className="block text-xs font-medium text-(--muted)">{label}</label>`, gắn `id={inputId}` lên `<input>`, và đặt nút `+` dùng `aria-label={`${t("ncTipCodexChipAdd")}: ${label}`}` để không trùng accessible name với `<input>`.
   - Trong `src/app/features/novelcrafter/components/CodexRelationsSection.tsx:143`: thêm `aria-label={t("novelcrafterCodexRelationsNotePlaceholder")}` lên `<input>`.
   - Trong `src/app/features/novelcrafter/components/CodexProgressionsSection.tsx:70,73,83,141,145`: đổi `text-(--faint)` sang `text-(--muted)` tại dòng `70,73`; thay `Ch.${...}` bằng `t("novelcrafterChapterShort").replace("{n}", ...)`; thêm `aria-label={t("novelcrafterCodexProgressionsPlaceholder")}` lên `<input>` dòng `145`.
   - Trong `src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx:69,174`: thêm `aria-pressed={scope === sc}`; đổi `text-(--faint)` sang `text-(--muted)` tại dòng `174`.
   - Trong `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:254,272,285`: thêm `aria-pressed={categoryFilter === "all"}` (dòng `254`) và `aria-pressed={active}` (dòng `272`), đồng thời bỏ `opacity-75` khỏi `<span className="tabular-nums">{count}</span>` (dòng `285`) để đảm bảo độ tương phản WCAG AA `>= 4.5:1` trên cả Light & Dark mode.

#### B. Safe Logging Policy cho Silent Catch Audit (Item 4)

- **Bất biến bảo mật (Security Invariant)**:
  - KHÔNG BAO GIỜ ghi `ciphertext`, `rawText`, `collected.text`, `dataRaw`, `storyState`, `chapter.content`, khóa mã hóa, hay API key vào bất kỳ lời gọi `logger.*` nào.
  - Chỉ ghi metadata chẩn đoán: tên thao tác, `fieldName` / `conversationId` / `model` / `key`, độ dài chuỗi (nếu cần), và `err instanceof Error ? err.name : "unknown"` (hoặc `err.message` chỉ đối với callback nội bộ như `onFirstModelOutput` không chứa prose người dùng).
- **Quy ước logger theo module**:
  - `codexEncryption.server.ts`: `const codexEncLogger = logger.withContext("codexEncryption");` → tại dòng `59`, `catch (err: unknown)` gọi `codexEncLogger.warn("Failed to decrypt codex field", { fieldName, reason: err instanceof Error ? err.name : "unknown" });` trước khi `throw new AppError(...)`.
  - `codexExtract.server.ts`: `const codexExtractLogger = logger.withContext("codexExtract");` → tại dòng `125`, `catch (err: unknown)` gọi `codexExtractLogger.warn("Model returned invalid JSON for codex extract", { model: collected.model, routedModel: collected.routedModel, outputChars: collected.text.length, reason: err instanceof Error ? err.name : "unknown" });` trước khi `throw new AppError(..., 502, "CODEX_EXTRACT_INVALID_JSON")`.
  - `storyPersistence.server.ts`: dùng sẵn `dbLogger` (dòng `40`) → tại dòng `214`, `catch (err: unknown)` gọi `dbLogger.warn("Existing normalized story failed decryption during save", { conversationId, reason: err instanceof Error ? err.name : "unknown" });`.
  - `novelcrafterStreamRunner.server.ts`: dùng sẵn `streamLogger` (dòng `39`) → tại dòng `101`, `catch (cbErr: unknown)` gọi `streamLogger.warn("onFirstModelOutput callback failed:", cbErr instanceof Error ? cbErr.message : "unknown");`.
  - `workshopChat.server.ts`: dùng sẵn `workshopLogger` (dòng `23`) → tại dòng `85`, `catch (cbErr: unknown)` gọi `workshopLogger.warn("onFirstModelOutput callback failed:", cbErr instanceof Error ? cbErr.message : "unknown");`.
  - `draftStorage.ts`: `const draftStorageLogger = logger.withContext("draftStorage");` → tại dòng `45,68,100,123`, `catch (err: unknown)` gọi `draftStorageLogger.warn(\`${op} failed\`, err instanceof Error ? err.name : "unknown");`.
  - `indexedDbDraftStore.ts`: `const idbDraftLogger = logger.withContext("indexedDbDraftStore");` → tại dòng `247,277`, `catch (err: unknown)` gọi `idbDraftLogger.warn(\`IndexedDB ${op} failed\`, err instanceof Error ? err.name : "unknown");`.
  - `novelcrafterSseParser.ts`: `const sseParserLogger = logger.withContext("novelcrafterSseParser");` → tại dòng `22`, `catch (err: unknown)` gọi `sseParserLogger.debug("Ignored malformed SSE JSON frame", { eventType, reason: err instanceof Error ? err.name : "unknown" });`.
  - `promptStudioPreview.ts`: `const previewLogger = logger.withContext("promptStudioPreview");` → tại dòng `261`, `catch (err: unknown)` gọi `previewLogger.debug("Prompt Studio preview fell back to sample", { key, reason: err instanceof Error ? err.name : "unknown" });`.
  - Các probe/guard hợp lệ còn lại (`src/app/features/novelcrafter/hooks/useInlineAiDiff.ts:39`, `src/app/features/novelcrafter/utils/tiptapEditorHelpers.ts:42,56`, `src/lib/features/novelcrafter/codexExtract.ts:124`, `src/lib/features/novelcrafter/feedbackParser.ts:102,248`, `src/lib/features/novelcrafter/draftStorage.ts:22`, `src/lib/features/novelcrafter/indexedDbDraftStore.ts:85`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:90`, `src/lib/features/novelcrafter/workshopChat.server.ts:74`): bổ sung chú thích ngắn giải thích vì sao probe/guard bỏ qua lỗi có chủ đích.

#### C. Modularization Hook `useStudioWorkspaceActions.ts` (Item 5)

```ts
// src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.ts
"use client";

export interface UseStudioWorkspaceActionsParams {
  story: ReturnType<typeof useNovelcrafterStory>;
  controls: ReturnType<typeof useStudioWorkspaceControls>;
  inlineDiff: ReturnType<typeof useInlineAiDiff>;
  panes: ReturnType<typeof useDockedPanes>;
  layout: Pick<ReturnType<typeof useStudioLayout>, "navigatorMode" | "historyMode">;
  view: NovelcrafterView;
  setView: (view: NovelcrafterView) => void;
  aiSettingsTab: null | "defaults" | "studio";
  isStreaming: boolean;
  selection: EditorSelectionRange | null;
  setSelection: (sel: EditorSelectionRange | null) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (open: boolean) => void;
  setActiveBibleSection: (section: NovelcrafterBibleSectionId) => void;
  setBibleJumpRequest: (
    req: { section: NovelcrafterBibleSectionId; entityId?: string | null; nonce: number } | null
  ) => void;
  chapterIdsOrder: string[];
  allowedModelIds: Set<string>;
  currentTitle: string;
  language: "vi" | "en";
  t: (key: TranslationKey) => string;
}

export interface StudioWorkspaceActions {
  previewSource: PromptStudioPreviewSource;
  handleAppendToChapter: (text: string) => void;
  handleReplaceSelection: (text: string) => void;
  handleApplyToBible: (target: NovelcrafterBibleTarget, text: string) => void;
  jumpToBibleSection: (section: NovelcrafterBibleSectionId, entityId?: string) => void;
  handleExportManuscript: (options: ManuscriptExportOptions) => void;
  handleImportBackupFile: (file: File) => void;
}
```

- **Bất biến Rules of Hooks & Exhaustive Deps**:
  1. Trong `NovelcrafterStudioApp.tsx`: nâng `const currentTitle = story.currentStory?.title || t("novelcrafterDefaultStoryTitle");` lên **trước** hai nhánh `return` sớm (`src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:481-482`) để lời gọi `useStudioWorkspaceActions(...)` luôn thực thi vô điều kiện ở mọi lượt render (`react-hooks/rules-of-hooks`).
  2. Trong `useStudioWorkspaceActions.ts`: đưa đầy đủ 5 tham số setter (`setMobileSidebarOpen`, `setSelection`, `setActiveBibleSection`, `setView`, `setBibleJumpRequest`) vào mảng dependency của `useEffect` (keyboard/Escape) và từng `useCallback` (`handleReplaceSelection`, `jumpToBibleSection`) để đạt `0` cảnh báo `react-hooks/exhaustive-deps`.
  3. Bọc cả `handleExportManuscript` (deps: `[controls, currentTitle, language, story.latestStateRef, t]`) và `handleImportBackupFile` (deps: `[allowedModelIds, controls, inlineDiff, story, t]`) trong `useCallback` để giữ tham chiếu ổn định cho `NovelcrafterTopBar`.
- Không tạo bất kỳ `*.server.*` import hay chu trình `AF-01..AF-07` nào; `NovelcrafterStudioApp.tsx` giảm từ `813` dòng xuống khoảng `~630` dòng (`< 650`).

#### D. Đồng Bộ `src/app/api/AGENTS.md` (Item 6)

- Di chuyển `` `src/app/api/novelcrafter/quick-check/route.ts:6` `` từ dòng `20` (`30s`) sang dòng `19` (`60s`):
  - Dòng 19: `- **\`60s\` (Background Jobs, Quick Check & RAG Ingestion)\*\*: \`src/app/api/cron/cleanup/route.ts:9\`, \`src/app/api/novelcrafter/codex-extract/route.ts:6\`, \`src/app/api/novelcrafter/quick-check/route.ts:6\`, \`src/app/api/projects/[id]/knowledge/route.ts:7\``
  - Dòng 20: `- **\`30s\` (Standard AI & Live Endpoints)\*\*: \`src/app/api/describe-image/route.ts:18\`, \`src/app/api/features/limits/route.ts:6\`, \`src/app/api/live/token/route.ts:6\``

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [x] **Bước 1 (Item 2 — Translations 1:1)**: Thêm 2 khóa `novelcrafterCodexMentionsCount` và `novelcrafterChapterShort` vào cả `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`, và bổ sung 2 khóa này vào `REQUIRED_KEYS` tại `src/lib/utils/translations/requiredKeys.test.ts`.
- [x] **Bước 2 (Items 1 & 2 — Codex A11y & Labels)**:
  - Cập nhật `CodexEntryList.tsx` (`<ul>`/`<li>` + `role="list"`, `text-(--muted)` cho role/mentions/EyeOff, và `t("novelcrafterCodexMentionsCount")`).
  - Cập nhật `CodexEntryDetailPanel.tsx` (`useId()` liên kết `<label htmlFor>` ↔ `<input id>` / `<textarea id>` cho Name, Role, Summary, Description, Appearance, Private notes, và dùng `t("novelcrafterChapterShort")` tại dòng `389`).
  - Cập nhật `CodexChipEditor.tsx` (`useId()` liên kết `<label htmlFor>` ↔ `<input id>`, tách `aria-label` của nút `+`).
  - Cập nhật `CodexRelationsSection.tsx` (thêm `aria-label` cho `<input>` quan hệ).
  - Cập nhật `CodexProgressionsSection.tsx` (đổi `text-(--faint)` → `text-(--muted)`, thêm `aria-label` cho `<input>`, dùng `t("novelcrafterChapterShort")` tại dòng `83,141`).
  - Cập nhật `CodexAutoExtractModal.tsx` (dùng `t("novelcrafterCodexAliasesLabel")` tại dòng `212`, `text-(--muted)` tại dòng `174`, `aria-pressed` trên nút scope).
  - Cập nhật `UnifiedCodexWorkspace.tsx` (thêm `aria-pressed` trên các nút lọc category và bỏ `opacity-75` trên `<span className="tabular-nums">{count}</span>` tại dòng `285`).
- [x] **Bước 3 (Item 4 — Silent Catch Audit & Safe Logging)**:
  - Bổ sung `logger.warn` / `logger.debug` (chỉ metadata an toàn, 0 prose/ciphertext/secrets) cho 12 điểm trên 9 tệp (`codexEncryption.server.ts`, `codexExtract.server.ts`, `storyPersistence.server.ts`, `novelcrafterStreamRunner.server.ts`, `workshopChat.server.ts`, `draftStorage.ts`, `indexedDbDraftStore.ts`, `novelcrafterSseParser.ts`, `promptStudioPreview.ts`).
  - Bổ sung chú thích ngắn cho các probe/guard hợp lệ còn lại (`useInlineAiDiff.ts`, `tiptapEditorHelpers.ts`, `codexExtract.ts`, `feedbackParser.ts`, `src/lib/features/novelcrafter/draftStorage.ts:22`, `src/lib/features/novelcrafter/indexedDbDraftStore.ts:85`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:90`, `src/lib/features/novelcrafter/workshopChat.server.ts:74`).
- [x] **Bước 4 (Item 5 — Modularize `NovelcrafterStudioApp.tsx`)**:
  - Tạo `src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.ts` (đủ 5 tham số setter trong dependency arrays của `useEffect`/`useCallback`, bọc `handleExportManuscript` và `handleImportBackupFile` trong `useCallback`).
  - Trong `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`, nâng `const currentTitle = ...` lên trước 2 lệnh `return` sớm (dòng `481-482`) rồi gọi `useStudioWorkspaceActions(...)` vô điều kiện; kiểm tra số dòng `NovelcrafterStudioApp.tsx` `< 650`.
- [x] **Bước 5 (Item 6 — Sync `src/app/api/AGENTS.md`)**:
  - Di chuyển `src/app/api/novelcrafter/quick-check/route.ts:6` từ dòng `20` (`30s`) sang dòng `19` (`60s`) trong `src/app/api/AGENTS.md`.
- [x] **Bước 6 (Item 3 — Co-Located Tests)**:
  - Tạo `src/lib/features/novelcrafter/storySchemas.test.ts` và `src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.test.ts`.
  - Cập nhật `UnifiedCodexWorkspace.test.tsx`, `NovelcrafterA11yNames.test.tsx`, và `codexEncryption.server.test.ts`.
- [x] **Bước 7 (Item 7 — Verification Gate, Visual QA Playwright Gate, Changelog & Archive)**:
  - Cập nhật `docs/CHANGELOG.md` (xác minh `(Get-Item docs/CHANGELOG.md).Length -lt 35000`).
  - Chạy đầy đủ Verification Gate: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.
  - Chạy Visual QA Playwright Gate qua `node scripts/visual-qa-runner.mjs --script <temp-script-outside-git>`, xác nhận `0` overflow ngang và `0` lỗi `axe-core` serious/critical trên đủ `16` ảnh chụp (Desktop `1440×900` & Mobile `375×812` × Dark/Light, gồm cả Codex list + Codex detail panel), và gọi `read_file` thẩm định từng ảnh PNG.
  - Đánh dấu `- [x]` và `Status: Completed`, di chuyển cả `2026-12-22-novelcrafter-audit-fixes-wave-1-2.md` và `2026-12-22-novelcrafter-audit-fixes-wave-3.md` sang `docs/plans/archive/2026-12/`, chạy `node scripts/sync-plans-index.mjs` cập nhật `docs/plans/INDEX.md`, và chạy lại `node scripts/verify-docs.mjs --strict-shorthand`.

---

### 8. Test Contract

| Suite / Case                                     | Input                                                                                                                                                                                                                                                                                | Expected Output                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Boundary / Failure Modes                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storySchemas.test.ts` (`TC-W3-01`)              | `{}` / full valid objects cho `StoryBibleSchema`, `NovelcrafterChapterSchema`, `NovelcrafterRoutingConfigSchema`, `NovelcrafterHistoryCardSchema`, `NovelcrafterStoryStateSchema`; `createDefaultStoryState()` & custom title                                                        | Defaults đầy đủ (`styleMode: "custom"`, `pov: "third_person_limited"`, `tense: "past"`, `codexMigrated: true`, `version: 1`, `chapters[0].id === "ch-1"`); `createDefaultStoryState()` vượt qua `NovelcrafterStoryStateSchema.parse()`                                                                                                                                                                                                                                                     | Reject: `chapters: []`, `chapters.length === MAX_CHAPTERS + 1`, `historyCards.length === MAX_HISTORY_CARDS + 1`, `characterCards > 15`, `worldElements > 15`, `outlineItems > 40`, `feedbackItems > 50`, `snapshots > 5`, `chapter.version === 0` / `-1` / `1.5`, `title === ""` hoặc `> 200`, `braindump > 50_000`, `content > MAX_CHAPTER_PROSE_CHARS`, `updatedAt < 0`, `feature: "feedback"` trên `NovelcrafterHistoryCardSchema`, alias `> MAX_CODEX_ALIAS_CHARS` |
| `UnifiedCodexWorkspace.test.tsx` (`TC-W3-02`)    | Render `UnifiedCodexWorkspace` + `CodexEntryDetailPanel` + `CodexAutoExtractModal` với bảng từ điển cục bộ tiếng Việt cho khóa Codex kèm fallback `CODEX_VI_DICT[key] ?? key` (giữ nguyên `"delete"` và `"close"` để không ảnh hưởng assertion cũ tại dòng `81,116,129`, `0` Loại C) | `CodexEntryList` dùng `<ul>` (`role="list"`) + `<li>` (`role="listitem"`), `0` con trực tiếp `<button>` dưới `role="list"`; role & mention count dùng `text-(--muted)`; badge số lượng trên nút lọc category KHÔNG mang class `opacity-75`; `getByLabelText` khớp đủ 8 trường form (Name, Role, Summary, Aliases, Tags, Description, Appearance, Private notes) + input của Relations & Progressions; hiển thị `"1 chương"`, `"Chương 1 · 1×"`, `"Chương 1: ..."`, `"+ Tên gọi khác: ..."` | Không xuất hiện chuỗi cứng `"+ Aliases:"`, `" ch"`, `"Ch.1"`, class `text-(--faint)` trên text role/mentions, hay `opacity-75` trên số đếm category; nút `+` trong `CodexChipEditor` không gây xung đột `getByLabelText`                                                                                                                                                                                                                                               |
| `NovelcrafterA11yNames.test.tsx` (`TC-W3-03`)    | Render `CodexEntryList`, `CodexEntryDetailPanel`, `CodexAutoExtractModal` với từ điển tiếng Việt                                                                                                                                                                                     | Mọi control tương tác & form field đều có accessible name hợp lệ qua `getByRole` / `getByLabelText`; nút scope trong `CodexAutoExtractModal` phản ánh `aria-pressed="true"/"false"`                                                                                                                                                                                                                                                                                                        | Nếu thiếu `htmlFor`/`id` hoặc `aria-label` hoặc sai `role="listitem"`, query A11y thất bại ngay                                                                                                                                                                                                                                                                                                                                                                        |
| `requiredKeys.test.ts` (`TC-W3-04`)              | Kiểm tra `vi` và `en` trên `REQUIRED_KEYS` (gồm `novelcrafterCodexMentionsCount`, `novelcrafterChapterShort`)                                                                                                                                                                        | Cả 2 ngôn ngữ có chuỗi không rỗng và khác tên khóa                                                                                                                                                                                                                                                                                                                                                                                                                                         | Thiếu khóa ở 1 ngôn ngữ bị bắt ngay ở cả `tsc --noEmit` lẫn `vitest`                                                                                                                                                                                                                                                                                                                                                                                                   |
| `codexEncryption.server.test.ts` (`TC-W3-05`)    | Gọi `decryptCodexJsonField` với ciphertext GCM giả mạo (đúng định dạng hex nhưng sai auth tag)                                                                                                                                                                                       | Ném `AppError(500, "STORY_STATE_CORRUPTED")` và `logger.warn` được gọi đúng 1 lần kèm `fieldName`                                                                                                                                                                                                                                                                                                                                                                                          | **Negative Probe**: toàn bộ tham số truyền vào `logger.warn` KHÔNG được chứa chuỗi ciphertext đầu vào hoặc `DATA_ENCRYPTION_KEY`                                                                                                                                                                                                                                                                                                                                       |
| `useStudioWorkspaceActions.test.ts` (`TC-W3-06`) | Kích hoạt phím tắt (`Ctrl+F`, `Ctrl+H`, `Escape` khi có inline diff / find-replace / focus mode / drawer), `handleAppendToChapter`, `handleReplaceSelection`, `handleApplyToBible` (`scenes`, `chapter_summary`, `draft`, `characters`, `synopsis`), `jumpToBibleSection`            | Gọi đúng callback tương ứng, giữ nguyên thứ tự ưu tiên `Escape` (inline diff → find/replace → focus mode → drawer), không xử lý phím tắt khi `aiSettingsTab !== null`                                                                                                                                                                                                                                                                                                                      | Khi `text` rỗng/whitespace, `handleAppendToChapter` không gọi `updateChapter`; khi không có `selection`, `handleReplaceSelection` fallback về `handleAppendToChapter`                                                                                                                                                                                                                                                                                                  |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Wiring Probes (Khẳng Định Kết Nối Hoạt Động Đúng)

1. **Wiring Probe 1 (Targeted Wave 3 Suites)**:
   `npx vitest run src/lib/features/novelcrafter/storySchemas.test.ts src/app/features/novelcrafter/components/UnifiedCodexWorkspace.test.tsx src/app/features/novelcrafter/components/NovelcrafterA11yNames.test.tsx src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.test.ts src/lib/utils/translations/requiredKeys.test.ts src/lib/features/novelcrafter/codexEncryption.server.test.ts --reporter=dot`
2. **Wiring Probe 2 (Architecture Fitness & Line Cap)**:
   - `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` → xanh `8/8` (`AF-01..AF-07`).
   - `(Get-Content src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx).Count` → `< 650`.
   - `(Get-Item docs/CHANGELOG.md).Length` → `< 35000`.
3. **Wiring Probe 3 (Full Verification Gate — PowerShell 5.1)**:
   `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`

#### Negative Probes (Khẳng Định Chặn Lỗi & Không Hồi Quy)

1. **Negative Probe 1 (Zero Hardcoded Codex Labels)**: `git grep -n "+ Aliases:\|Ch\.\| ch<" src/app/features/novelcrafter/components/Codex*.tsx` trả về `0` kết quả.
2. **Negative Probe 2 (Zero Plaintext/Secret Leakage in Safe Logs)**: Xác minh trong `codexEncryption.server.test.ts` (và review diff các tệp `*.server.ts` / `draftStorage.ts` / `indexedDbDraftStore.ts`) rằng mọi lệnh `logger.warn`/`logger.debug` mới chỉ chứa metadata (`fieldName`, `conversationId`, `model`, `reason: err.name`), tuyệt đối không log ciphertext, prose, hay secret; `git grep -n "console\.log" src/app/features/novelcrafter/ src/lib/features/novelcrafter/` trả `0` kết quả.
3. **Negative Probe 3 (Zero Runtime Contract Regression on Silent-Catch Cleanup)**: Toàn bộ test hiện có (`storyPersistence.server.test.ts`, `codexExtract.server.test.ts`, `novelcrafterStreamRunner.server.test.ts`, `workshopChat.server.test.ts`, `draftStorage.test.ts`, `indexedDbDraftStore.test.ts`, `promptStudioPreview.test.ts`, `novelcrafterSseParser.test.ts`) pass `100%` không sửa bất kỳ assertion hiện hành nào (0 Loại C).
4. **Negative Probe 4 (Zero Weakened Assertions / `.skip` / `.only`)**: Không dùng `.skip`/`.only`, không hạ thấp bất kỳ assertion cũ nào.

#### Visual QA Playwright Gate (Bắt Buộc — Xác Nhận 0 Lỗi `axe-core` Trên Đủ 16 Ảnh Chụp)

- Chạy kịch bản Playwright qua `node scripts/visual-qa-runner.mjs --script <temp-script-outside-git>` (tuân thủ `stdio: "ignore"`, `server.unref()`, watchdog `taskkill`/`SIGKILL`, `process.exit()`).
- Chụp đủ **16 ảnh** (`4` bề mặt Novelcrafter: Write, Story Bible + Unified Codex mở sẵn detail panel & entry có role/mentions/progressions, Plot Matrix, Mobile AI Dock/Sheet × **Desktop `1440×900`** & **Mobile `375×812`** × **Dark** & **Light**) ra thư mục ngoài git.
- Trên **từng ảnh chụp**, khẳng định tự động:
  - `document.documentElement.scrollWidth <= window.innerWidth` (**0** horizontal overflow).
  - `axe-core` (**0** lỗi `serious` hoặc `critical`, đặc biệt xác nhận `aria-required-children = 0`, `color-contrast = 0`, `label = 0` trên Codex list + Codex detail panel ở cả Desktop và Mobile × Dark/Light).
- Gọi trực tiếp `read_file` trên từng file `.png` để thẩm định trực quan nhãn tiếng Việt (`Chương`, `chương`, `Tên gọi khác`), độ tương phản, căn lề, và không tràn khung trước khi đánh dấu hoàn thành.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản đối kháng (Adversarial Timeline)                                                                                                                                                                            | Hậu quả nếu không xử lý                                                                                                                                                | Biện pháp kiểm soát kỹ thuật (Technical Control)                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Timeline 1**: Liên kết `<label htmlFor={inputId}>` trong `CodexChipEditor.tsx` trong khi nút `+` vẫn giữ `aria-label={label}`                                                                                               | Hai phần tử (`<input>` và `<button>`) có cùng accessible name → `getByLabelText(label)` lỗi nhiều kết quả và trình đọc màn hình đọc mơ hồ                              | Đổi `aria-label` của nút `+` sang `${t("ncTipCodexChipAdd")}: ${label}` để `<input>` có accessible name duy nhất là `label`                                                                                                                                                            |
| **Timeline 2**: Bọc `<NovelcrafterHelpButton>` bên trong `<label htmlFor={privateNotesId}>` ở `CodexEntryDetailPanel.tsx`                                                                                                     | Nhấn nút `?` mở trợ giúp vô tình focus/cuộn tới `<textarea>` Private Notes và vi phạm chuẩn interactive-inside-label                                                   | Đặt `<label htmlFor={privateNotesId}>` chỉ bọc icon + chữ tiêu đề, để `<NovelcrafterHelpButton>` nằm cạnh bên trong cùng phần tử `div`/`span`                                                                                                                                          |
| **Timeline 3**: Thay `div[role="list"]` thành `<ul>` nhưng quên reset style hoặc bỏ `role="list"`                                                                                                                             | Trình duyệt hiện dấu chấm `•` làm lệch bố cục thẻ Codex, hoặc Safari/VoiceOver mất ngữ nghĩa list khi đặt `list-none`                                                  | Dùng `<ul className="space-y-2 list-none" role="list">` + `<li key={entry.id}>` bọc `<button>` — vừa giữ giao diện sạch vừa đạt chuẩn ARIA + `axe-core`                                                                                                                                |
| **Timeline 4**: Thêm `logger.warn` trong `codexEncryption.server.ts`, `codexExtract.server.ts`, `storyPersistence.server.ts`, hoặc `draftStorage.ts` nhưng vô tình truyền nguyên đối tượng lỗi hoặc chuỗi input               | Rò rỉ văn bản truyện người dùng, ciphertext GCM, hoặc bí mật vào log server/browser                                                                                    | Chỉ log object metadata cố định (`fieldName`, `conversationId`, `model`, `outputChars`, `reason: err instanceof Error ? err.name : "unknown"`); khóa chặt bằng Negative Probe trong `codexEncryption.server.test.ts`                                                                   |
| **Timeline 5**: Tách `useStudioWorkspaceActions.ts` khỏi `NovelcrafterStudioApp.tsx` nhưng gọi hook sau early return dòng `481-482` (do `currentTitle` nằm ở dòng `484`), hoặc bỏ sót 5 tham số setter trong dependency array | Lỗi `react-hooks/rules-of-hooks`, cảnh báo `react-hooks/exhaustive-deps`, mất đồng bộ flush bản thảo khi Export/Import, hoặc phím `Escape` không đóng đúng lớp overlay | Nâng `const currentTitle = ...` lên trước dòng `481` để gọi hook vô điều kiện; đưa đủ 5 setter vào deps của `useEffect`/`useCallback` và bọc `handleExportManuscript`/`handleImportBackupFile` bằng `useCallback`; kiểm chứng qua `npm run lint` + `useStudioWorkspaceActions.test.ts` |
| **Timeline 6**: Cập nhật `docs/CHANGELOG.md` vượt trần `35,000` bytes hoặc chạy `sync-plans-index.mjs` trước khi đổi `Status: Completed` và chuyển file vào `archive/2026-12/`                                                | `node scripts/verify-docs.mjs --strict-shorthand` thất bại hoặc `docs/plans/INDEX.md` vẫn liệt kê kế hoạch ở mục Active                                                | Viết mục Wave 3 súc tích (`~700–900` bytes, tổng `~34,000 < 35,000` bytes), chuyển đúng cả 2 kế hoạch Wave 1–2 và Wave 3 vào `docs/plans/archive/2026-12/` rồi mới chạy `node scripts/sync-plans-index.mjs` và `verify-docs.mjs`                                                       |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent @reviewer ([REVIEWER_MODEL: Gemini 4 Neon (High)])
- **Date**: 2026-12-22
- **Verification Output (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-novelcrafter-audit-fixes-wave-3.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`src/app/api/AGENTS.md` + 5 `*.server.ts` modules).
  - `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` → `8/8 passed` (`AF-01..AF-07`).
  - `node scripts/verify-docs.mjs --strict-shorthand` → `ALL DOCUMENTATION VERIFICATION CHECKS PASSED` (`CHANGELOG.md` hiện `33,167` bytes; `src/app/api/AGENTS.md` hiện `2,034` bytes).
  - `git grep -n "catch\s*{" src/app/features/novelcrafter/ src/lib/features/novelcrafter/` → khớp đúng `27` vị trí trên `13` tệp.
- **Prior Findings Check**: Chạy lần đầu (Revision 1) — không có lỗi kỳ trước.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                       | Bằng chứng                                                                                                                                              | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ---------------- | --------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:285`        | `[SRC]` `UnifiedCodexWorkspace.tsx:278-286`; `[SRC]` `src/app/styles/themes/hoanghon.css:24,28,30,32` & `muc.css:24,28`; `[ADV]` WCAG 2.1 contrast math | Số đếm danh mục `<span className="tabular-nums opacity-75">{count}</span>` nằm trên nút `text-(--muted)` / `bg-(--surface)` (inactive) và `text-(--accent)` / `bg-(--soft)` (active). Ở Light Mode, `opacity-75` làm giảm tương phản xuống `4.09:1` (Hoàng Hôn Light), `3.96:1` (Mực/Rêu/Sen/Than Light) khi inactive và `3.40:1` (Hoàng Hôn Light) khi active — tất cả đều `< 4.5:1` WCAG AA, gây trượt lỗi serious `color-contrast` của `axe-core` ngay tại Visual QA Gate. Cần bỏ `opacity-75` khỏi `UnifiedCodexWorkspace.tsx:285` trong mục thiết kế & các bước thực thi Item 1.                                                                                                                                                                                                                                                                                                                                                                                      |
| 2   | `DEFECT`         | `[MAJOR]` | `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:481-484`    | `[SRC]` `NovelcrafterStudioApp.tsx:349-359,434,474,481-484`                                                                                             | Hai bẫy thực thi khi tách `useStudioWorkspaceActions.ts` (Item 5): (a) `currentTitle` đang được khai báo ở dòng `484` **sau** hai nhánh `return` sớm (`status === "loading"` / `!isAuthed` tại dòng `481-482`); nếu gọi hook mới sau dòng `484` sẽ vi phạm `react-hooks/rules-of-hooks` — kế hoạch cần chỉ rõ phải đưa `const currentTitle = ...` lên **trước** dòng `481` để gọi `useStudioWorkspaceActions` vô điều kiện; (b) Mục 6.C dòng 324 yêu cầu giữ nguyên y hệt dependency array, nhưng `setMobileSidebarOpen`, `setSelection`, `setActiveBibleSection`, `setView`, `setBibleJumpRequest` vốn là setter cục bộ của `useState` trong `NovelcrafterStudioApp` nên trước đây bị lược bỏ; khi chuyển thành tham số của `useStudioWorkspaceActions`, `react-hooks/exhaustive-deps` sẽ cảnh báo nếu không bổ sung đủ các setter này vào deps của `useEffect`/`useCallback` (và nên bọc `handleExportManuscript`/`handleImportBackupFile` trong `useCallback` đủ deps). |
| 3   | `DEFECT`         | `[MINOR]` | `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.test.tsx:13-20` | `[SRC]` `UnifiedCodexWorkspace.test.tsx:13-20,81,116,129`                                                                                               | Các test hiện có tại dòng `81, 116, 129` đang khẳng định nút theo khóa thô `name: "delete"` và `name: "close"` nhờ mock `t: (key) => key`. Khi bổ sung `TC-W3-02` với chuỗi tiếng Việt, cần ghi rõ dùng bản đồ từ điển cục bộ cho các khóa Codex kèm fallback `DICT[key] ?? key` (không đổi `"delete"` / `"close"`) để giữ nguyên `100%` assertion cũ (`0` Loại C).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 4   | `DEFECT`         | `[MINOR]` | `src/lib/utils/translations/vi.ts:1406`                                         | `[SRC]` `vi.ts:1406` & `en.ts:1404`                                                                                                                     | Kế hoạch dẫn chiếu `vi.ts:1405` và `en.ts:1403` cho `novelcrafterCodexAliasesLabel` (thực tế hai dòng đó là `novelcrafterCodexJumpToBible`; `novelcrafterCodexAliasesLabel` nằm ở `vi.ts:1406` và `en.ts:1404`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 5   | `RISK_DISMISSED` | `N/A`     | `src/lib/features/novelcrafter/codexEncryption.server.ts:59`                    | `[SRC]` `src/lib/utils/logger.ts:177-184`; `[CMD]` `git grep -n "vi\.mock.*logger" src/ tests/`                                                         | Đã xác minh `logger.withContext("codexEncryption").warn(...)` ủy quyền động tới `logger.warn(...)` nên `vi.spyOn(logger, "warn")` trong `TC-W3-05` hoạt động chính xác; `logger.ts` có `0` import nội bộ nên không gây chu trình `AF-05` hay cạnh chéo `AF-06`; không có test mock `@/lib/utils/logger` nào bị vỡ bởi top-level `logger.withContext` trên 9 tệp Item 4; không có plaintext/ciphertext/secret lọt vào log.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 6   | `RISK_DISMISSED` | `N/A`     | `src/app/api/novelcrafter/quick-check/route.ts:6`                               | `[SRC]` `quick-check/route.ts:6`, `src/app/api/AGENTS.md:19-20`; `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`                              | Đã xác minh `export const maxDuration = 60;` đúng tại `quick-check/route.ts:6`, dung lượng `src/app/api/AGENTS.md` là `2,034` bytes (`<< 24,000` bytes), `docs/CHANGELOG.md` là `33,167` bytes (`< 35,000` bytes), và `2026-12-22-novelcrafter-audit-fixes-wave-1-2.md` đã ở `Status: Completed` (`line 5`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint)**: `[FAIL — 1 MAJOR]` — `useStudioWorkspaceActions.ts` có nguy cơ lỗi `react-hooks/rules-of-hooks` (`currentTitle` khai báo sau early return ở `NovelcrafterStudioApp.tsx:481-484`) và `react-hooks/exhaustive-deps` cho 5 tham số setter nếu giữ nguyên deps cũ.
- **S2 (Lifecycle / Visual QA A11y)**: `[FAIL — 1 MAJOR]` — `CodexEntryList` (`<ul>`/`<li>` + `text-(--muted)`), `CodexEntryDetailPanel` (`useId()`), `CodexChipEditor` (`useId()` + tách `aria-label` nút `+`), `CodexRelationsSection`, `CodexProgressionsSection`, và `CodexAutoExtractModal` đều xử lý đúng `aria-required-children` và `label`, nhưng `UnifiedCodexWorkspace.tsx:285` (`opacity-75`) vẫn vi phạm `color-contrast` (`3.40:1–4.09:1 < 4.5:1`) ở Light Mode.
- **S3 (DB / Persistence)**: `N/A` (không có migration; `storyPersistence.server.ts:214` giữ nguyên luồng `existingCorrupted` & chỉ thêm metadata `dbLogger.warn`).
- **S4 (State / Hook Equivalence)**: `[PASS]` — Ngoài lưu ý hoisting `currentTitle` & setter deps ở S1, toàn bộ 6 hành động và `previewSource` tách sang `useStudioWorkspaceActions.ts` giữ nguyên hành vi và rút `NovelcrafterStudioApp.tsx` từ `813` xuống `~632` dòng (`< 650`).
- **S5 (Security & Privacy)**: `[PASS]` — 100% 12 điểm logging mới ở Item 4 chỉ ghi metadata (`fieldName`, `conversationId`, `model`, `outputChars`, `err.name`), `0` rò rỉ prose/ciphertext/API key, có Negative Probe trong `codexEncryption.server.test.ts`.
- **S6 (Governance Caps & Archive)**: `[PASS]` — `src/app/api/AGENTS.md` (`2,034` bytes `<= 24,000`), `docs/CHANGELOG.md` (`33,167` bytes `< 35,000`), `scripts/sync-plans-index.mjs` chỉ tự lưu trữ từ root `docs/plans/` nên quy trình tự di chuyển 2 plan từ `active/` sang `archive/2026-12/` rồi chạy `sync-plans-index.mjs` là chính xác.

[CHANGES_REQUESTED]

### Audit Run 2

- **Reviewer**: Subagent @reviewer ([REVIEWER_MODEL: Gemini 4 Neon (High)])
- **Date**: 2026-12-22
- **Verification Output (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-novelcrafter-audit-fixes-wave-3.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR 6 findings with valid file:line`.
- **Prior Findings Check (`Audit Run 1` → `Revision 2`)**:
  - Finding #1 (`[MAJOR]` `UnifiedCodexWorkspace.tsx:285` `opacity-75` Light Mode contrast) → **ĐÃ SỬA** (bổ sung bỏ `opacity-75` tại Goal #1, Mục 3, Mục 6.A, Bước 2 và `TC-W3-02`).
  - Finding #2 (`[MAJOR]` `NovelcrafterStudioApp.tsx:481-484` hoisting `currentTitle` & `exhaustive-deps` trong `useStudioWorkspaceActions.ts`) → **ĐÃ SỬA** (bổ sung nâng `currentTitle` lên trước dòng `481`, đưa đủ 5 tham số setter vào dependency array, và bọc `handleExportManuscript`/`handleImportBackupFile` bằng `useCallback` đủ deps tại Mục 3, Mục 6.C, Bước 4 và Timeline 5).
  - Finding #3 (`[MINOR]` `UnifiedCodexWorkspace.test.tsx:13-20` xung đột mock `"delete"`/`"close"`) → **ĐÃ SỬA** (`TC-W3-02` quy định dùng `CODEX_VI_DICT[key] ?? key` giữ nguyên `"delete"` và `"close"`, `0` Loại C).
  - Finding #4 (`[MINOR]` số dòng `vi.ts:1406` & `en.ts:1404`) → **ĐÃ SỬA** (cập nhật chính xác tại Goal #2 và Mục 3).

#### Critic Findings

| #   | Loại             | Mức   | file:line                                                                    | Bằng chứng                                                                                            | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ---------------- | ----- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A` | `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:285`     | `[SRC]` `UnifiedCodexWorkspace.tsx:278-286`; `[SRC]` `src/app/styles/themes/hoanghon.css:24,28,30,32` | Revision 2 đã bổ sung xóa `opacity-75` khỏi số đếm danh mục (`<span className="tabular-nums">{count}</span>`), đưa tương phản Light Mode về `>= 6.0:1` (vượt chuẩn WCAG AA `4.5:1`) và khóa kiểm thử trong `TC-W3-02`.                                                                                                                                                                                                                      |
| 2   | `RISK_DISMISSED` | `N/A` | `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:481-484` | `[SRC]` `NovelcrafterStudioApp.tsx:304-484,619-655`                                                   | Revision 2 đã chỉ rõ nâng `currentTitle` lên trước 2 nhánh `return` sớm tại dòng `481-482`, bổ sung đủ 5 setter vào `useEffect`/`useCallback` deps của `useStudioWorkspaceActions.ts`, và bọc `handleExportManuscript` (`[controls, currentTitle, language, story.latestStateRef, t]`) cùng `handleImportBackupFile` (`[allowedModelIds, controls, inlineDiff, story, t]`) bằng `useCallback` — sạch `rules-of-hooks` và `exhaustive-deps`. |
| 3   | `RISK_DISMISSED` | `N/A` | `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.test.tsx:81` | `[SRC]` `UnifiedCodexWorkspace.test.tsx:13-20,81,116,129`                                             | Revision 2 đã chốt mock `CODEX_VI_DICT[key] ?? key` trong `TC-W3-02`, bảo toàn `100%` assertion hiện hành (`"delete"` tại dòng `81`, `"close"` tại dòng `116, 129`) mà không phát sinh sửa đổi Loại C.                                                                                                                                                                                                                                      |
| 4   | `RISK_DISMISSED` | `N/A` | `src/lib/utils/translations/vi.ts:1406`                                      | `[SRC]` `vi.ts:1406`, `en.ts:1404`; `[CMD]` `node scripts/verify-plan.mjs`                            | Số dòng dẫn chiếu cho `novelcrafterCodexAliasesLabel` đã khớp chính xác mã nguồn sống; toàn bộ `LINE_REF` trong kế hoạch đều `PASS`.                                                                                                                                                                                                                                                                                                        |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint)**: `[PASS]` — `useStudioWorkspaceActions.ts` tuân thủ `rules-of-hooks` và `exhaustive-deps`, kiểu `language: "vi" | "en"` và `TranslationKey` khớp `useLanguage()` (`src/lib/store/languageStore.ts:14`) & `exportManuscriptAction.ts:26-27,82,86`.
- **S2 (Lifecycle / Visual QA A11y)**: `[PASS]` — Toàn bộ 3 nhóm lỗi `axe-core` (`aria-required-children`, `label`, `color-contrast` bao gồm cả `UnifiedCodexWorkspace.tsx:285` ở Light Mode) đã được triệt tiêu hoàn toàn trong thiết kế và phủ kiểm thử `TC-W3-02`/`TC-W3-03` + Visual QA 16 ảnh.
- **S3 (DB / Persistence)**: `N/A` (không có migration; bảo toàn luồng `storyPersistence.server.ts:214`).
- **S4 (State / Hook Equivalence)**: `[PASS]` — Toàn bộ 6 hành động, `previewSource`, và `Escape` cascade bảo toàn hành vi; `NovelcrafterStudioApp.tsx` giảm từ `813` xuống `~630` dòng (`< 650`).
- **S5 (Security & Privacy)**: `[PASS]` — Toàn bộ `12` điểm `logger.warn`/`logger.debug` ở Item 4 chỉ ghi metadata an toàn (`0` prose/ciphertext/secret), xác minh bằng Negative Probe `TC-W3-05`.
- **S6 (Governance Caps & Archive)**: `[PASS]` — `src/app/api/AGENTS.md` (`2,034` bytes `<= 24,000`), `docs/CHANGELOG.md` (`33,167` bytes `< 35,000`), và quy trình archive + `sync-plans-index.mjs` đầy đủ.

[AWAITING_CRITIC]

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: Subagent @reviewer ([REVIEWER_MODEL: Gemini 4 Neon (High) (critic)])
- **Date**: 2026-12-22
- **Verification Output (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-novelcrafter-audit-fixes-wave-3.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`src/app/api/AGENTS.md` + 5 `*.server.ts` modules).
  - `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` → `8/8 passed` (`AF-01..AF-07`).
  - `node scripts/verify-docs.mjs --strict-shorthand` → `ALL DOCUMENTATION VERIFICATION CHECKS PASSED` (`docs/CHANGELOG.md` = `33,167` bytes `< 35,000`; `src/app/api/AGENTS.md` = `2,034` bytes `<= 24,000`).
  - `git grep -n "catch\s*{" src/app/features/novelcrafter/ src/lib/features/novelcrafter/` → xác nhận đủ `28` vị trí trên `14` tệp (toàn bộ `28` vị trí đã được liệt kê đích danh ở Mục 3, và `13` tệp cần sửa đã khai báo đủ trong Mục 5; `storyBackupJson.ts:75` đã trả lỗi có cấu trúc nên không cần sửa).
  - `git grep -n "novelcrafterCodexMentionsCount\|novelcrafterChapterShort" src/` → `0` xung đột khóa dịch; `git grep -n "ncTipCodexChipAdd\|novelcrafterCodexRelationsNotePlaceholder\|novelcrafterCodexProgressionsPlaceholder\|novelcrafterCodexAliasesLabel" src/lib/utils/translations/` → khớp đối xứng 1:1 trong cả `vi.ts` và `en.ts`.
- **Prior Findings Check (`Audit Run 1` & `Audit Run 2` → độc lập đối chiếu live source)**:
  - `UnifiedCodexWorkspace.tsx:285` (`opacity-75` Light Mode contrast) → **ĐÃ SỬA** và xác minh đối chiếu `hoanghon.css:21-34`.
  - `NovelcrafterStudioApp.tsx:481-484` (hoisting `currentTitle` & `exhaustive-deps` trong `useStudioWorkspaceActions.ts`) → **ĐÃ SỬA** và xác minh đối chiếu `NovelcrafterStudioApp.tsx:304-484,619-655` + `exportManuscriptAction.ts:22-28,80-87`.
  - `UnifiedCodexWorkspace.test.tsx:13-20,81,116,129` (bảo toàn `"delete"`/`"close"` với `CODEX_VI_DICT[key] ?? key`) → **ĐÃ SỬA** (`0` Loại C).
  - `vi.ts:1406` & `en.ts:1404` (`novelcrafterCodexAliasesLabel`) → **ĐÃ SỬA** và khớp chính xác mã nguồn sống.

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                    | Bằng chứng                                                                                                                                                                                                                                                                                                                                                | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ---------------- | --------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A`     | `src/app/api/novelcrafter/quick-check/route.ts:6`                            | `[SRC]` `quick-check/route.ts:6`, `src/app/api/AGENTS.md:19-20`; `[CMD]` `(Get-Item src/app/api/AGENTS.md).Length` = `2,034` bytes                                                                                                                                                                                                                        | Đã kiểm chứng độc lập `export const maxDuration = 60;` tại dòng `6` và `src/app/api/AGENTS.md` hiện ghi nhầm ở nhóm `30s` (dòng `20`); cập nhật lên nhóm `60s` (dòng `19`) đồng bộ chuẩn với mã nguồn và vẫn rất thấp dưới trần `24,000` bytes.                                                                                                                                                                                                                                                                                                                               |
| 2   | `RISK_DISMISSED` | `N/A`     | `src/lib/features/novelcrafter/codexEncryption.server.ts:59`                 | `[SRC]` `codexEncryption.server.ts:49-66`, `codexExtract.server.ts:122-131`, `storyPersistence.server.ts:40,210-216`, `novelcrafterStreamRunner.server.ts:39,95-106`, `workshopChat.server.ts:23,79-90`, `src/lib/utils/logger.ts:177-184`; `[CMD]` `git grep -n "vi\.mock.*logger"` & `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` | Cả 5 tệp `*.server.ts` trong Item 4 đều chỉ ghi metadata an toàn (`fieldName`, `model`/`routedModel`/`outputChars`, `conversationId`, `reason: err.name` hoặc thông điệp callback nội bộ `onFirstModelOutput`), tuyệt đối không log prose/ciphertext/API key, không đổi `AppError` hay return value, `logger.ts` không có import nội bộ (`0` vi phạm `AF-01..AF-07`), và không xung đột bất kỳ `vi.mock("@/lib/utils/logger")` hay spy `console.warn` nào trong suite test hiện hữu.                                                                                          |
| 3   | `RISK_DISMISSED` | `N/A`     | `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:481-484` | `[SRC]` `NovelcrafterStudioApp.tsx:304-484,619-655`, `exportManuscriptAction.ts:22-28,80-87`, `src/lib/store/languageStore.ts:13-44`                                                                                                                                                                                                                      | Đã đối chiếu toàn bộ biến sử dụng trong các khối trích xuất sang `useStudioWorkspaceActions.ts`: hoisting `currentTitle` trước dòng `481-482` tránh lỗi `react-hooks/rules-of-hooks`, `UseStudioWorkspaceActionsParams` phủ đủ 100% phụ thuộc (gồm 5 setter state cho `exhaustive-deps` và deps của `handleExportManuscript`/`handleImportBackupFile`), kiểu `language: "vi"                                                                                                                                                                                                  | "en"`&`TranslationKey`khớp tuyệt đối, và số dòng`NovelcrafterStudioApp.tsx`giảm từ`813`xuống`~627` (`< 650`) với `0` thay đổi hành vi. |
| 4   | `RISK_DISMISSED` | `N/A`     | `src/app/features/novelcrafter/components/CodexEntryDetailPanel.tsx:165-186` | `[SRC]` `CodexEntryList.tsx:37-116`, `CodexEntryDetailPanel.tsx:84,165-395`, `CodexChipEditor.tsx:43-89`, `CodexRelationsSection.tsx:134-149`, `CodexProgressionsSection.tsx:70-158`, `CodexAutoExtractModal.tsx:69-213`, `UnifiedCodexWorkspace.tsx:235-288`, `vi.ts:1406,1991,2002,2372`, `en.ts:1404,1999,2010,2381`                                   | Kiểm tra độc lập 100% phần tử `<input>`/`<textarea>`/`<select>` trên cả 7 component Codex xác nhận mọi trường đều có nhãn tường minh không trùng tên (tách `aria-label` nút `+` khỏi `<label>` trong `CodexChipEditor`, giữ `<NovelcrafterHelpButton>` ngoài `<label htmlFor={privateNotesId}>`), `<ul role="list">` + `<li>` triệt tiêu `aria-required-children`, bỏ `opacity-75` + nâng `text-(--faint)` → `text-(--muted)` đạt WCAG AA ở cả Dark & Light mode, và 2 khóa dịch mới (`novelcrafterCodexMentionsCount`, `novelcrafterChapterShort`) không trùng khóa hiện có. |
| 5   | `RISK_DISMISSED` | `N/A`     | `scripts/sync-plans-index.mjs:91-150`                                        | `[SRC]` `scripts/sync-plans-index.mjs:91-150`, `docs/plans/active/2026-12-22-novelcrafter-audit-fixes-wave-1-2.md:5`; `[CMD]` `(Get-Item docs/CHANGELOG.md).Length` = `33,167` bytes                                                                                                                                                                      | Xác nhận `sync-plans-index.mjs` chỉ tự di chuyển file ở root `docs/plans/`, nên bước tự chuyển 2 kế hoạch đã `Status: Completed` từ `active/` sang `archive/2026-12/` trước khi chạy `sync-plans-index.mjs` là chính xác; `docs/CHANGELOG.md` còn `1,833` bytes dự phòng dưới trần `35,000` bytes (mục Wave 3 ~700–900 bytes vẫn an toàn `< 35,000`).                                                                                                                                                                                                                         |
| 6   | `DEFECT`         | `[MINOR]` | `src/lib/features/novelcrafter/storyBackupJson.ts:75`                        | `[SRC]` `storyBackupJson.ts:75`, `codexExtract.ts:124,130`; `[CMD]` `git grep -n "catch\s*{" src/app/features/novelcrafter/ src/lib/features/novelcrafter/`                                                                                                                                                                                               | Ghi chú số đếm văn xuôi tại Mục 3 ghi `27` vị trí trên `13` tệp, trong khi `git grep` thực tế trả về `28` vị trí trên `14` tệp (tính cả `storyBackupJson.ts:75` đã trả `{ ok: false, code: "INVALID_JSON" }` và đủ 2 dòng `124,130` của `codexExtract.ts`). Toàn bộ `28` vị trí đều đã được kê đích danh trong Mục 3 và đủ `13` tệp thực sự chỉnh sửa đã khai báo ở Mục 5 — chỉ là lỗi đếm prose `[MINOR]`, không ảnh hưởng phạm vi hay an toàn thực thi.                                                                                                                     |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint)**: `[PASS]` — `useStudioWorkspaceActions.ts` sạch `rules-of-hooks` (hoisting `currentTitle`) và `exhaustive-deps` (đủ 5 setter + `useCallback`), `storySchemas.test.ts` khớp 100% schema/constants trong `storySchemas.ts` & `storyConstants.ts`, `fitness.test.ts` xanh `8/8`.
- **S2 (Lifecycle / Visual QA A11y)**: `[PASS]` — Đủ 3 nhóm lỗi `axe-core` (`aria-required-children`, `label`, `color-contrast` gồm cả `UnifiedCodexWorkspace.tsx:285` Light Mode) và 4 nhãn Codex viết cứng được xử lý trọn vẹn, khóa bởi unit test + Visual QA 16 ảnh chụp.
- **S3 (DB / Persistence)**: `N/A` (không thay đổi migration/schema DB; `storyPersistence.server.ts:214` bảo toàn luồng `existingCorrupted`).
- **S4 (State / Hook Equivalence)**: `[PASS]` — Trích xuất `useStudioWorkspaceActions.ts` giữ nguyên hoàn toàn thứ tự `Escape`, `previewSource`, và 6 action handler; `NovelcrafterStudioApp.tsx` giảm xuống `~627` dòng (`< 650`).
- **S5 (Security & Privacy)**: `[PASS]` — Toàn bộ `12` điểm safe logging mới chỉ ghi metadata không nhạy cảm (`0` prose/ciphertext/secret), xác minh bằng Negative Probe `TC-W3-05` trong `codexEncryption.server.test.ts`.
- **S6 (Governance Caps & Archive)**: `[PASS]` — `src/app/api/AGENTS.md` (`2,034` bytes `<= 24,000`), `docs/CHANGELOG.md` (`33,167` bytes `< 35,000`), quy trình đóng/lưu trữ Wave 1–2 & Wave 3 + `sync-plans-index.mjs` chính xác.

[PLAN_APPROVED]
