# Kế Hoạch Khắc Phục Audit Mảng 5 & Mảng 6 (D5-F01..D5-F06, D6-F01..D6-F05)

- **Ngày tạo**: 2026-12-30
- **Tier**: Tier 2 — High-Risk (`*.server.ts`, Auth/Quota mutation coverage, Chat & Novelcrafter streaming A11y, Shared Store Encapsulation)
- **Status**: Draft
- **Revision**: 1
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])
- **Nguồn Audit**: `docs/audits/2026-12-30/05-architecture-quality-tests.md` (`D5-F01..D5-F06`) và `docs/audits/2026-12-30/06-a11y-design-tokens-i18n.md` (`D6-F01..D6-F05`)
- **Baseline hiện tại**: `docs/plans/archive/2026-12/2026-12-30-audit-domains-3-4-remediation-plan.md` đã `Completed`; `npm.cmd run verify` pass `601/601` test files (`4,233/4,233` tests), `0` lỗi/cảnh báo lint, type-check, security guards, docs; chunk production lớn nhất `453.7 KB`.

---

## Technical Plan

### 1. Goal & Out of Scope (Mục Tiêu & What We're NOT Doing)

#### Mục tiêu (Goal)

Khắc phục **11 phát hiện** từ kiểm toán ngày 2026-12-30 thuộc **Mảng 5 (Architecture, Code Quality & Test Reliability: `D5-F01..D5-F06`)** và **Mảng 6 (Accessibility WCAG 2.2 AA / EAA, Design Tokens & i18n: `D6-F01..D6-F05`)**:

1. **Mảng 5 — Architecture, Code Quality & Test Reliability (`D5-F01..D5-F06`)**:
   - **D5-F01 (P2)**: Mở rộng `mutate` trong `stryker.config.mjs` bổ sung `7` module bảo mật/xác thực/quota: `src/lib/features/auth/{auth,authRevocation,requireApprovedUser,getUserId}.ts`, `src/lib/core/rateLimit.ts`, `src/lib/features/novelcrafter/streamQuotaGuard.server.ts`, và `src/lib/features/live/liveQuota.server.ts` (loại trừ `*.test.ts` / `*.property.test.ts` rõ ràng, giữ `break: null` advisory và mục tiêu điểm mutation `>= 80%`).
   - **D5-F02 (P3)**: Rút trích `4` cụm helper/contract thuần sang tầng dùng chung (`src/lib/core/` và `src/types/`) kèm re-export tương thích ngược để giảm `ALLOWED_CROSS_FEATURE_EDGES` trong `tests/architecture/architectureRules.ts:91-117` từ **`25` cạnh xuống `19` cạnh** (`-6` cạnh, `-24%`, `staleEntries === []`, `0` cycle mới, `0` import ngược `core -> features`).
   - **D5-F03 (P3)**: Đóng gói trạng thái Zustand:
     - Chuyển `14` lời gọi `usePromptStudioStore.setState(...)` nội bộ trong `src/lib/features/novelcrafter/promptStudioStore.ts` vào các store action nội bộ.
     - Tách mutable callbacks (`onGemApplied`, `onPersonaApplied`, `ensureConversationId`) khỏi reactive state của `useGemStore` và `usePersonaStore` sang module-scoped non-reactive handler registries (`gemHandlers.ts`, `personaHandlers.ts`).
     - Gom các mutation vòng đời upload trong `src/lib/features/files/useFileUpload.ts` vào domain lifecycle actions trên `useFileStore` (`src/lib/features/files/store.ts`).
   - **D5-F04 (P3)**: Rà soát `shallow-module`: giữ nguyên `readStoredThinkingLevel()` (`src/lib/features/chat/streamProtocol.ts:159-161`) vì đang có caller thực `src/app/features/chat/components/hooks/useCompareChatController.ts:287` và test hợp đồng `src/lib/features/chat/streamProtocol.test.ts:109-113,467-481`; giữ nguyên public exports của `claudeClient.ts`, `groqClient.ts`, `limitsFormatting.ts` để bảo toàn mock hiện hữu.
   - **D5-F05 (P3)**: Đưa `StoryGuidedWizardCard.tsx` (`815 -> <= 800` lines) và `src/app/api/admin/users/route.ts` (`552 -> <= 500` lines) xuống dưới ngưỡng khuyến nghị bằng tách module mạch lạc (`StoryWizardBlueprintPreview.tsx`, `usersRouteHelpers.ts`). Giữ `7` tệp streaming dưới `src/app/api/chat-stream/` ở trạng thái deferred advisory-only theo `00-core.md`.
   - **D5-F06 (P3)**: Bổ sung `5` co-located unit tests: `src/lib/core/claudeClient.test.ts`, `src/lib/core/groqClient.test.ts`, `src/lib/core/supabase.server.test.ts`, `src/lib/features/files/useFiles.test.ts`, và `src/lib/features/local-llm/errors.test.ts`.

2. **Mảng 6 — Accessibility (WCAG 2.2 AA / EAA), Design Tokens & i18n (`D6-F01..D6-F05`)**:
   - **D6-F01 (P1)**: Áp dụng kiến trúc 3 vùng A11y cho Chat và Novelcrafter History nhằm chấm dứt "Screen Reader Scream":
     - (a) Completed messages container dùng `role="log"` kèm `aria-live="off"` (vô hiệu implicit polite live region của `role="log"` theo ARIA 1.2).
     - (b) Active streaming bubble (`<StreamingChatBubble />` và `<NovelcrafterStreamingCard />`) đặt **ngoài** container `role="log"`, gắn `aria-busy="true"`, gỡ nested `role="status"` / `aria-live="polite"` khỏi `StreamingActivityBar.tsx`.
     - (c) Dedicated `sr-only` milestone announcer (`role="status" aria-live="polite" aria-atomic="true"`) chỉ đọc các mốc rời rạc song ngữ (_Sent / Thinking / Responding / Completed / Stopped_).
   - **D6-F02 (P1)**: Tuân thủ WCAG 2.2 SC `2.5.7` (Dragging Movements) và SC `2.5.8` (Target Size `>= 24×24px`) trên `NovelcrafterLeftNavigator.tsx`, `NovelcrafterOutlineBoard.tsx`, và `NovelcrafterOutlineDetailPanel.tsx`: thêm nút single-pointer _Move Up / Move Down_ (disabled tại biên, `aria-label` dùng `{number}` qua `t(...)`), cấu hình `@dnd-kit` `accessibility={{ announcements, screenReaderInstructions }}` song ngữ qua helper `dndAccessibility.ts`, và nâng mọi drag handle (gồm Act, Chapter, Beat) lên tối thiểu `h-6 w-6` (`24×24px`).
   - **D6-F03 (P2)**: Nâng cấp `tests/e2e/a11y.spec.ts` mở rộng từ `7` lên `14` routes (gồm `/auth/signin`, `/features`, `/features/chat`, `/features/gems`, `/features/personas`, `/novelcrafter/prompts`, `/admin`, `/projects/proj-e2e-123`), ghi nhận chính xác hành vi redirect server-side của `/features/chat` (`-> /`) và `/admin` (`-> /auth/signin` khi thiếu JWT thật), bổ sung mock dữ liệu cho `/projects/proj-e2e-123` trong `mock-projects.ts`, và nâng `color-contrast`, `heading-order`, `region`, `aria-valid-attr-value` thành blocking assertions cùng `NAME_RULES`.
   - **D6-F04 (P2)**: Sửa mất focus khi bấm **Regenerate**: gắn `data-chat-stop-button={isStreaming ? "true" : undefined}` trên `ComposerSubmitButton.tsx`, và điều phối focus trong `ChatControls.tsx` chuyển focus sang nút Stop (fallback `#main-content` khi lỗi trước lúc stream hoặc đang ở giữa frame) để focus không rơi về `document.body`.
   - **D6-F05 (P3)**: Quốc tế hóa `3` chuỗi tiếng Anh viết cứng còn sót lại (`title="Model"` tại `src/app/features/chat/components/ComposerOptionsSheet.tsx:297`, `title="Gemini ready"` tại `src/app/features/chat/components/FilePreviewCard.tsx:171`, nhãn `"Magic"` tại `src/app/features/chat/components/ImageGenPreview.tsx:191`) với cặp khóa 1:1 trong `vi.ts` và `en.ts`.

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** tách cơ học `7` tệp streaming dưới `src/app/api/chat-stream/` (`chatStreamCore.ts`, `gemini-stream.ts`, `anthropic-stream.ts`, `chatTools.server.ts`, `openuncensored-stream.ts`, `venice-stream.ts`, `strata-stream.ts`). Các tệp này chỉ vượt ngưỡng advisory (`00-core.md`), đang ổn định và không có thay đổi hành vi wire-format trong task này.
- **KHÔNG** gỡ bỏ `19` cạnh `ALLOWED_CROSS_FEATURE_EDGES` còn lại mang phụ thuộc nghiệp vụ/persistence thật (`conversations -> fileService.server`, `googleDocsResolver -> documentParsers|geminiFiles`, `gallery -> image-gen/modelCapabilities`, `image-gen/studioHelpers -> conversationListHelpers`, `image-gen/studioPersistence -> chat/messages`, `live -> voice/audio*`, `livePromptBuilder -> conversations|storyPersistence`, `novelcrafter -> local-llm|gems|personas|conversations`). Mục tiêu là giảm an toàn bằng ratchet, không viết lại kiến trúc persistence hoặc phá vỡ `vi.mock`.
- **KHÔNG** xóa `readStoredThinkingLevel()`, `claudeClient.ts`, `groqClient.ts`, hoặc `limitsFormatting.ts` vì các symbol này còn caller thực hoặc mock test đang phụ thuộc.
- **KHÔNG** đổi tên `streamProtocolTypes.ts` hoặc `storyConstants.ts` (thuộc Mảng 5 `D5-F06` nhưng chỉ là file types/constants thuần; đổi tên sẽ kéo theo churn lớn trên hàng chục import).
- **KHÔNG** bật `break: 80` bắt buộc trên `stryker.config.mjs` (mutation run chạy on-demand vì thời gian thực thi dài, không chặn `npm run verify`).
- **KHÔNG** chỉnh sửa `src/components/AGENTS.md` (dòng 32 đang ghi `role="log" + aria-live="polite"`) hoặc các rule `.agents/**` trong plan này để tránh mở rộng phạm vi quản trị không được yêu cầu; ghi nhận khuyến nghị cập nhật tài liệu đó ở phần Risks.
- **KHÔNG** tạo mock session server-side NextAuth JWT thật cho `/admin` trong Playwright e2e (sẽ cần thay đổi auth flow/env secrets ngoài phạm vi `D6-F03`).
- **KHÔNG** cài thêm package npm mới (tái sử dụng `@stryker-mutator/core`, `@dnd-kit/core`, `axe-core`, `@playwright/test` đã có trong `package.json`).

---

### 2. Pre-Work Reading & Skills Loaded & Applied

#### Tài liệu đã đọc (`read_file`)

- `docs/audits/2026-12-30/05-architecture-quality-tests.md` (`D5-F01..D5-F06`)
- `docs/audits/2026-12-30/06-a11y-design-tokens-i18n.md` (`D6-F01..D6-F05`)
- `stryker.config.mjs:1-50`
- `tests/architecture/architectureRules.ts:1-800` (đặc biệt `ALLOWED_CROSS_FEATURE_EDGES` dòng `91-117`)
- `tests/e2e/a11y.spec.ts:1-130` và `tests/e2e/helpers/mock-projects.ts:1-60`
- `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/rules/02-bilingual-writing.md`
- `src/components/AGENTS.md`, `src/lib/AGENTS.md`
- `scripts/verify-plan.mjs:1-584`, `package.json:1-148`, `docs/plans/archive/2026-12/2026-12-30-audit-domains-3-4-remediation-plan.md` (tham chiếu format, không dùng làm bằng chứng kỹ thuật)

#### Skills Loaded & Applied

- **`.agents/skills/add-translation/SKILL.md`**: Thêm cặp khóa camelCase 1:1 vào cả `src/lib/utils/translations/vi.ts` và `en.ts`; dùng `useLanguage()` + `t("key")`; tuân thủ glossary (`Model`, `Gemini`, `Phân cảnh`, `Chương`, `Hồi`, `Suy luận`).
- **`.agents/skills/vikini-investigate/SKILL.md`**: Chạy `/blast-radius` qua `git grep` và `read_file` cho tất cả caller/mock của `prompt-builder.ts`, `fileUploadHelpers.ts`, `fileValidation.ts`, `liveTypes.ts`, `useGemStore`, `usePersonaStore`, `usePromptStudioStore`, `useFileStore`, `StreamingActivityBar`, `StoryGuidedWizardCard`, `admin/users/route.ts`, `onReorderChapters`, `onReorderActs`, `readStoredThinkingLevel`.
- **`.agents/skills/streaming-patterns/SKILL.md`**: Bảo toàn 100% SSE wire format và hành vi `useChatStreamStore` / `useNovelcrafterStreamStore` khi bổ sung `streamStatus` / `lastRunOutcome` phục vụ `D6-F01`.

---

### 3. Assumptions, Blast-Radius & Cross-Task Dependencies

#### Verified Facts & Assumptions (`[SRC]` / `[CMD]` / `[URL]`)

1. **D5-F01 — StrykerJS targets & existing co-located tests**:
   - `[CMD]` Kiểm tra file tồn tại và co-located tests xác nhận cả `7` module mới đều tồn tại kèm đủ `*.test.ts`:
     - `src/lib/features/auth/auth.ts` (`287` lines) + `auth.test.ts`
     - `src/lib/features/auth/authRevocation.ts` (`167` lines) + `authRevocation.test.ts`
     - `src/lib/features/auth/requireApprovedUser.ts` (`48` lines) + `requireApprovedUser.test.ts`
     - `src/lib/features/auth/getUserId.ts` (`33` lines) + `getUserId.test.ts`
     - `src/lib/core/rateLimit.ts` (`209` lines) + `rateLimit.test.ts`
     - `src/lib/features/novelcrafter/streamQuotaGuard.server.ts` (`56` lines) + `streamQuotaGuard.server.test.ts`
     - `src/lib/features/live/liveQuota.server.ts` (`163` lines) + `liveQuota.server.test.ts` + `liveQuota.server.property.test.ts`
   - `[URL]` Tài liệu StrykerJS v10 (`@stryker-mutator/core` + `@stryker-mutator/vitest-runner`) dùng tiền tố `!` trong `mutate` để loại trừ test files (`!src/**/*.test.ts`, `!src/**/*.property.test.ts`) và giữ `coverageAnalysis: "perTest"`.
   - `[SRC]` `stryker.config.mjs:17,23-30` hiện có `6` file nguồn và `break: null`. Sau mở rộng: `13` file nguồn + `2` pattern loại trừ test rõ ràng (`!src/**/*.test.ts`, `!src/**/*.spec.ts`).

2. **D5-F02 — Prunable Cross-Feature Edges (`25 -> 19`, `-6` edges)**:
   - `[SRC]` `tests/architecture/architectureRules.ts:91-117` có đúng `25` cạnh.
   - `[SRC]` `src/lib/features/personas/prompt-builder.ts:1-71` chỉ import `PersonaTone` từ `@/types/persona` và `neutralizeClosingXmlTag` từ `@/lib/utils/promptSanitization` — không có phụ thuộc `features/`. Rút trích sang `src/lib/core/personaPromptBuilder.ts` (re-export từ `prompt-builder.ts`) cắt **`3` cạnh**:
     1. `live/livePromptBuilder.server.ts -> personas/prompt-builder.ts` (`src/lib/features/live/livePromptBuilder.server.ts:8`)
     2. `novelcrafter/promptBuilder.ts -> personas/prompt-builder.ts` (`src/lib/features/novelcrafter/promptBuilder.ts:4-7`)
     3. `novelcrafter/streamRouting.server.ts -> personas/prompt-builder.ts` (`src/lib/features/novelcrafter/streamRouting.server.ts:9`)
   - `[SRC]` `src/lib/features/projects/knowledgeUploadHelpers.ts:6-9` chỉ import `extractUploadErrorMessage` và `UPLOAD_ABORTED_SENTINEL` từ `src/lib/features/files/fileUploadHelpers.ts:7,166`. Rút trích sang `src/lib/core/uploadErrorHelpers.ts` (0 phụ thuộc) cắt **`1` cạnh**.
   - `[SRC]` `src/lib/features/chat/googleDocsResolver.server.ts:20` chỉ import `sanitizeFilename` từ `src/lib/features/files/fileValidation.ts:86-95` (0 phụ thuộc). Rút trích sang `src/lib/core/fileSanitization.ts` cắt **`1` cạnh**.
   - `[SRC]` `src/lib/features/hub/limitsPresenter.ts:9` chỉ import `type { DailyLiveUsage, DynamicFeaturesLimitsResponse }` từ `src/lib/features/live/liveTypes.ts:153-195`. Chuyển `2` interface thuần này sang `src/types/live.ts` (re-export từ `liveTypes.ts`) cắt **`1` cạnh**.
   - `[SRC]` `src/lib/features/image-gen/studioHelpers.ts:29` import `FrontendMessage` từ `src/lib/features/chat/conversationListHelpers.ts:2`, vốn phụ thuộc `./thinkingStats` (`ThinkingStatsSnapshot`, `LocalStreamProgress`). Giữ nguyên để tránh churn kiểu lan rộng (`src/types/chat.ts:1-9` chỉ là facade re-export).
   - Các module mới dưới `src/lib/core/` tuân thủ `tsconfig.strict-core.json` (`noUncheckedIndexedAccess: true`) và `AF-03` (0 import ngược lên `src/lib/features/` hay `src/app/`).

3. **D5-F03 — Store Encapsulation & Exact Callers**:
   - `[SRC]` `src/lib/features/novelcrafter/promptStudioStore.ts:104,159,183,189,201,211,413,429,443,449,462,476,486,494` có đúng `14` lệnh `usePromptStudioStore.setState(...)` từ `safeLocalStorage`, `pushPromptStudioToCloud`, và `hydratePromptStudioFromCloud`.
   - `[SRC]` `src/app/features/gems/stores/useGemStore.ts:16-18,55-62` và `src/app/features/personas/stores/usePersonaStore.ts:16-18,55-62` lưu `onGemApplied`, `onPersonaApplied`, `ensureConversationId` trong Zustand reactive state.
   - `[CMD]` `git grep` xác nhận các file đọc/ghi callback gồm: `src/app/features/chat/components/hooks/useGemPersonaSync.ts:29-64`, `src/app/features/chat/components/hooks/useGemPersonaSync.test.ts:9-77`, `src/app/features/gems/components/GemManager.tsx:36,41,103`, `src/app/features/gems/components/GemManager.test.tsx:93-94,106,227`, `src/app/features/personas/components/PersonaManager.tsx:35,40`, `src/app/features/personas/components/PersonaManager.test.tsx:96-97,109,227`. `src/app/features/chat/components/ComposerActiveStrip.test.tsx:56-68` chỉ mock `triggerGemApplied` / `triggerPersonaApplied`, nên **tương thích 100%**.
   - `[SRC]` `src/lib/features/files/useFileUpload.ts:134,164,168,191,195,199,263,278-279,282,286,291,298,301,310,316,321,331,354` thực hiện `19` lệnh `useFileStore.getState().*` trên `src/lib/features/files/store.ts` (lưu ý: tệp thực tế là `store.ts`, không phải `useFileStore.ts`).

4. **D5-F04, D5-F05, D5-F06 — Verified Line Counts & Callers**:
   - `[CMD]` `git grep -n "readStoredThinkingLevel" src/ tests/` xác nhận `readStoredThinkingLevel()` (`src/lib/features/chat/streamProtocol.ts:159-161`) đang được gọi tại `src/app/features/chat/components/hooks/useCompareChatController.ts:287` và kiểm thử trực tiếp tại `src/lib/features/chat/streamProtocol.test.ts:109,111,113,469,480`. Không được xóa.
   - `[CMD]` Đếm dòng thực tế (`[System.IO.File]::ReadAllLines`):
     - `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx`: **`815` dòng** (trích Step 3 preview lines ~`679-786` sang `StoryWizardBlueprintPreview.tsx` đưa file về ~`695` dòng `<= 800`).
     - `src/app/api/admin/users/route.ts`: **`552` dòng** (trích helpers lines ~`33-216` sang `usersRouteHelpers.ts` đưa file về ~`365` dòng `<= 500`).
     - `src/app/api/chat-stream/chatStreamCore.ts`: **`1,145` dòng** (deferred advisory-only).
     - `src/app/api/chat-stream/streaming/gemini-stream.ts`: **`1,121` dòng** (deferred advisory-only).
     - `src/lib/core/claudeClient.ts` (`39` dòng), `src/lib/core/groqClient.ts` (`25` dòng), `src/lib/core/supabase.server.ts` (`58` dòng), `src/lib/features/files/useFiles.ts` (`58` dòng), `src/lib/features/local-llm/errors.ts` (`47` dòng) đều chưa có `*.test.ts`.
   - `[SRC]` `src/lib/core/supabase.server.ts:11,24-43` giữ cache singleton `cachedAdminClient` ở module scope — test mới phải dùng `vi.resetModules()` trong `beforeEach` để test riêng cả missing URL, missing key, env fallback, và singleton reuse.

5. **D6-F01 — Streaming 3-Region A11y & Live Code Drift**:
   - `[SRC]` `src/app/features/chat/components/ChatApp.tsx:401-403` (audit cũ ghi `403-405`) đặt `role="log" aria-live="polite" aria-relevant="additions"` lên `#main-content` bao trùm `<StreamingChatBubble />`.
   - `[SRC]` `src/app/features/chat/components/StreamingActivityBar.tsx:186,205-206` đặt nested `role="status" aria-live="polite"`. Hai test đang assert `getAllByRole("status")` là `src/app/features/chat/components/StreamingActivityBar.test.tsx:52` và `src/app/features/chat/components/ChatBubble.test.tsx:544` — cần cập nhật theo **Loại C** khi gỡ nested live region.
   - `[SRC]` `src/app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx:183-188` bọc `<NovelcrafterStreamingCard />` trong `role="log" aria-live="polite"`.
   - `[SRC]` `src/lib/features/chat/chatStreamStore.ts:12-36` và `src/lib/features/novelcrafter/novelcrafterStreamStore.ts:26-37` chưa lưu outcome rời rạc (`completed` vs `stopped`). Thêm `streamStatus` / `lastRunOutcome` giúp announcer phân biệt chính xác `Completed` và `Stopped` không cần heuristic timer.

6. **D6-F02 — `@dnd-kit` Accessibility & Target Size**:
   - `[SRC]` `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx:333` (`p-1` ~`22×22px`, audit cũ ghi `317`), `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx:155` (`px-1` ~`22px` rộng, audit cũ ghi `135`) và `266` (`p-0.5` ~`18×18px` cho Act handle), `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx:388` (`p-0.5` ~`18×18px`, audit cũ ghi `379`).
   - `[SRC]` `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:56` dùng regex `getAllByRole("button", { name: /Bến cũ|Lá thư|Gió mùa cuối/ })` kỳ vọng `length === 3`. Do đó `aria-label` của nút Move Up / Move Down phải dùng số thứ tự (`{number}`), không ghép tiêu đề chương vào tên nút, đúng quy ước `novelcrafterOutlineBeatInputAria` (`src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.test.tsx:18`).
   - `[SRC]` Trong `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx:161`, nút Move Up / Move Down phải đặt **ngoài** thẻ `<button>` của card chương (là anh em trong `<li>`) để tránh vi phạm HTML5 `nested-interactive`.
   - `[URL]` Trong `@dnd-kit/core@6.3.1`, prop chuẩn là `accessibility={{ screenReaderInstructions, announcements }}` trên `<DndContext>` (không truyền flat prop cũ).

7. **D6-F03 — `tests/e2e/a11y.spec.ts` Routes & Auth Redirects**:
   - `[CMD]` Xác minh tất cả `13` file `page.tsx` đều tồn tại (`src/app/page.tsx`, `images`, `gallery`, `describe`, `novelcrafter`, `auth/signin`, `features`, `features/chat`, `features/gems`, `features/personas`, `novelcrafter/prompts`, `admin`, `projects/[id]`).
   - `[SRC]` `src/app/features/chat/page.tsx:1-14` redirect server-side về `/`.
   - `[SRC]` `src/app/admin/page.tsx:7-22` gọi `requireAdminUser()` server-side; với client-only mock session (`mockAuthenticatedSession`), thiếu JWT thật nên `AdminPage` redirect về `/auth/signin`. Cần chú thích rõ hành vi này trong `tests/e2e/a11y.spec.ts` để test không giả định render `<AdminDashboard />` khi chưa có admin JWT thật.
   - `[SRC]` `tests/e2e/helpers/mock-projects.ts:32-44` hiện trả `projects: []` và chưa mock `GET /api/projects/:id/knowledge`; `src/app/projects/[id]/page.tsx:53-77` cần cả danh sách project chứa `proj-e2e-123` lẫn endpoint `/knowledge` để axe quét màn hình có `KnowledgePanel` đầy đủ.
   - `[SRC]` Pre-check thực tế ngày 2026-12-30 xác nhận **`0` blocking violations** trên toàn bộ `14` routes cho `NAME_RULES` + `color-contrast` + `heading-order` + `region` + `aria-valid-attr-value`.

8. **D6-F04 & D6-F05 — Focus on Regenerate & Hardcoded Strings**:
   - `[SRC]` `src/app/features/chat/components/ComposerSubmitButton.tsx:66-76` giữ nguyên node `<button type="submit">` khi chuyển Send ↔ Stop (`disabled={!isStreaming && !isReady}`). Gắn `data-chat-stop-button={isStreaming ? "true" : undefined}` giúp `ChatControls.tsx` focus chính xác nút Stop mà không cần prop-drill callback qua 4 tầng (`ChatApp` -> `ChatConversationView` -> `ChatMessagesArea` -> `ChatBubble` -> `ChatBubbleFooter` -> `MessageActions`).
   - `[SRC]` `src/app/features/chat/components/ChatControls.tsx:224` truyền `disabled={creatingConversation || regenerating || Boolean(isComparing)}` vào `InputForm`, nhưng khi `isStreaming === true` nút Stop vẫn enabled. `src/app/features/chat/components/ChatApp.tsx:390` đã có `tabIndex={-1}` trên `#main-content` làm fallback an toàn nếu chưa kịp stream.
   - `[SRC]` `3` chuỗi cứng thực tế: `src/app/features/chat/components/ComposerOptionsSheet.tsx:297` (`title="Model"`), `src/app/features/chat/components/FilePreviewCard.tsx:171` (`title="Gemini ready"`), `src/app/features/chat/components/ImageGenPreview.tsx:191` (`"Magic"`, audit cũ ghi `167`).
   - `[CMD]` `src/lib/utils/translations/vi.ts` có `3,705` dòng, `en.ts` có `3,704` dòng; `docs/CHANGELOG.md` hiện `27,729` bytes (còn `7,271` bytes dưới trần `35,000` bytes).

#### Phân Tích Blast-Radius (`/blast-radius`)

| Shared Symbol / Module                                                           | Caller (`file:line`)                                                                                                                                                                                                                                                                             |  Tầng   | Cách tham chiếu          | Usage Pattern                                                                                                   | Compatible? (`Yes`/`No` + Kế hoạch đồng bộ)                                                                                       |
| :------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-----: | :----------------------- | :-------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `buildPersonaSystemPrompt` (`src/lib/features/personas/prompt-builder.ts`)       | `src/lib/features/live/livePromptBuilder.server.ts:8`, `src/lib/features/novelcrafter/promptBuilder.ts:4`, `src/lib/features/novelcrafter/streamRouting.server.ts:9`, `src/lib/features/personas/personas.ts:4`, `src/lib/features/personas/prompt-builder.test.ts:2`                            |   `1`   | `static import`          | Re-export từ `prompt-builder.ts` + cập nhật 3 cross-feature callers sang `@/lib/core/personaPromptBuilder`      | `Yes` (tương thích ngược 100%, 0 mock impact)                                                                                     |
| `UPLOAD_ABORTED_SENTINEL` / `extractUploadErrorMessage` (`fileUploadHelpers.ts`) | `src/lib/features/projects/knowledgeUploadHelpers.ts:6`, `src/components/features/projects/KnowledgePanel.tsx:28`, `src/components/features/projects/KnowledgePanel.test.tsx:9`, `src/lib/features/files/fileUploadHelpers.test.ts:6`                                                            |   `1`   | `static import`          | Re-export từ `fileUploadHelpers.ts` + cập nhật `knowledgeUploadHelpers.ts` sang `@/lib/core/uploadErrorHelpers` | `Yes`                                                                                                                             |
| `sanitizeFilename` (`fileValidation.ts`)                                         | `src/lib/features/chat/googleDocsResolver.server.ts:20`, `src/lib/features/files/fileValidation.server.ts:18`, `src/lib/features/files/fileValidation.test.ts:10`                                                                                                                                |   `1`   | `static import`          | Re-export từ `fileValidation.ts` + cập nhật `googleDocsResolver.server.ts` sang `@/lib/core/fileSanitization`   | `Yes`                                                                                                                             |
| `DailyLiveUsage`, `DynamicFeaturesLimitsResponse` (`liveTypes.ts`)               | `src/lib/features/hub/limitsPresenter.ts:9`, `src/app/features/hub/components/FeatureLimitsTab.tsx:5`, `src/app/features/live/components/VikiniLiveOverlay.tsx:16`, `src/lib/features/live/liveQuota.server.ts:8`                                                                                |   `1`   | `type import`            | Re-export từ `liveTypes.ts` + cập nhật `limitsPresenter.ts` sang `@/types/live`                                 | `Yes` (type-only)                                                                                                                 |
| `useGemStore` / `usePersonaStore` callbacks                                      | `src/app/features/chat/components/hooks/useGemPersonaSync.ts:29-64`, `src/app/features/gems/components/GemManager.tsx:36`, `src/app/features/personas/components/PersonaManager.tsx:35`, `src/app/features/chat/components/ComposerActiveStrip.test.tsx:56-68`                                   | `1`–`2` | `static import` + `mock` | Di chuyển sang `gemHandlers.ts`/`personaHandlers.ts`; giữ nguyên `triggerGemApplied`/`triggerPersonaApplied`    | `No` cho 4 test cũ (`useGemPersonaSync.test.ts`, `GemManager.test.tsx`, `PersonaManager.test.tsx`) -> cập nhật đồng bộ trong plan |
| `usePromptStudioStore` internal actions                                          | `src/lib/features/novelcrafter/promptStudioStore.ts:104-494`, `src/lib/features/novelcrafter/promptStudioStore.test.ts:249`                                                                                                                                                                      |   `1`   | `internal action`        | Bổ sung internal actions; giữ nguyên public store API và `setState` từ test                                     | `Yes`                                                                                                                             |
| `useFileStore` (`src/lib/features/files/store.ts`)                               | `src/lib/features/files/useFileUpload.ts:134-354`, `store.test.ts`, `useFileUpload.test.ts`                                                                                                                                                                                                      |   `1`   | `static import`          | Thêm domain lifecycle actions; giữ nguyên action cũ để tương thích ngược                                        | `Yes`                                                                                                                             |
| `StreamingActivityBar`                                                           | `src/app/features/chat/components/ChatBubble.tsx:391`, `src/app/features/chat/components/StreamingActivityBar.test.tsx:52`, `src/app/features/chat/components/ChatBubble.test.tsx:544`                                                                                                           |   `1`   | `static import`          | Gỡ `role="status" aria-live="polite"` bên trong bubble đang stream                                              | `No` cho 2 test assert `getAllByRole("status")` -> cập nhật theo Loại C                                                           |
| `finishStreamRun` (`novelcrafterStreamStore.ts`)                                 | `src/app/features/novelcrafter/hooks/useNovelcrafterStream.ts:129`, `src/app/features/novelcrafter/hooks/useNovelcrafterStreamGuards.ts:45`, `src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.ts:339`, `src/app/features/novelcrafter/hooks/useNovelcrafterStreamGuards.test.ts:8` |   `1`   | `static import` + `mock` | Thêm tham số tùy chọn `outcome?: "completed" \| "stopped" \| "error"` (mặc định `"completed"`)                  | `Yes`                                                                                                                             |
| `setupMockProjects` (`tests/e2e/helpers/mock-projects.ts`)                       | `tests/e2e/a11y.spec.ts:75` (và các spec e2e khác)                                                                                                                                                                                                                                               |   `1`   | `static import`          | Thêm tham số options tùy chọn (mặc định giữ `projects: []`)                                                     | `Yes`                                                                                                                             |

- **Co-Located Tests Affected**: `src/lib/features/novelcrafter/promptStudioStore.test.ts`, `src/app/features/chat/components/hooks/useGemPersonaSync.test.ts`, `src/app/features/gems/components/GemManager.test.tsx`, `src/app/features/personas/components/PersonaManager.test.tsx`, `src/lib/features/files/store.test.ts`, `src/lib/features/files/useFileUpload.test.ts`, `src/app/features/novelcrafter/components/StoryGuidedWizardCard.test.tsx`, `src/app/api/admin/users/route.test.ts`, `src/app/features/chat/components/ChatMessagesArea.test.tsx`, `src/app/features/chat/components/StreamingActivityBar.test.tsx`, `src/app/features/chat/components/ChatBubble.test.tsx`, `src/app/features/novelcrafter/components/NovelcrafterHistoryPane.test.tsx`, `src/lib/features/novelcrafter/novelcrafterStreamStore.test.ts`, `src/app/features/novelcrafter/hooks/useNovelcrafterStreamGuards.test.ts`, `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.test.tsx`, `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx`, `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.test.tsx`, `src/app/features/chat/components/ComposerSubmitButton.test.tsx`, `src/app/features/chat/components/ChatControls.test.tsx`, `src/app/features/chat/components/ComposerOptionsSheet.test.tsx`, `src/app/features/chat/components/FilePreviewCard.test.tsx`, `tests/architecture/fitness.test.ts`.

---

### 4. Verified Versions

| Package / Spec                                             | `package.json` Version | Online Verified Contract (2026)                                                                                           | Evidence                                                                                            |
| :--------------------------------------------------------- | :--------------------- | :------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------- |
| `@stryker-mutator/core` & `@stryker-mutator/vitest-runner` | `^10.3.0`              | `mutate` supports negation patterns (`!src/**/*.test.ts`); `coverageAnalysis: "perTest"` with `vitest.configFile`         | `[SRC]` `package.json:103-104`, `[URL]` `https://stryker-mutator.io/docs/stryker-js/configuration/` |
| `@dnd-kit/core`                                            | `^6.3.1`               | Unified `accessibility={{ announcements, screenReaderInstructions }}` prop on `<DndContext>` (replaces legacy flat props) | `[SRC]` `package.json:45`, `[URL]` `https://docs.dndkit.com/guides/accessibility`                   |
| `@dnd-kit/sortable`                                        | `^10.0.0`              | `SortableContext`, `sortableKeyboardCoordinates`, `verticalListSortingStrategy`, `rectSortingStrategy`                    | `[SRC]` `package.json:46`                                                                           |
| `axe-core`                                                 | `4.11.1` (pinned)      | Blocking rule IDs `color-contrast`, `heading-order`, `region`, `aria-valid-attr-value`                                    | `[SRC]` `package.json:112`, `[URL]` `https://github.com/dequelabs/axe-core`                         |
| `@playwright/test`                                         | `^1.62.1`              | Multi-viewport axe injection via `page.addScriptTag({ path: AXE_PATH })`                                                  | `[SRC]` `package.json:101`                                                                          |
| `zustand`                                                  | `^5.0.9`               | Store actions with `set`/`get`, module-scoped non-reactive registries for callbacks                                       | `[SRC]` `package.json:87`                                                                           |
| `next` / `react`                                           | `^16.5.3` / `^19.2.3`  | App Router `page.tsx`, client components, Server Component auth redirect outside `try/catch`                              | `[SRC]` `package.json:71,74`                                                                        |
| `vitest`                                                   | `^4.1.12`              | `vi.resetModules()`, `vi.useFakeTimers()`, co-located `*.test.ts(x)`                                                      | `[SRC]` `package.json:131`                                                                          |
| W3C WCAG 2.2 Level AA                                      | Standard               | SC `2.5.7` Dragging Movements (single-pointer alt), SC `2.5.8` Target Size `>= 24×24 CSS px`, SC `4.1.3` Status Messages  | `[URL]` `https://www.w3.org/TR/WCAG22/`                                                             |

---

### 5. Files Needed (Files Cần Chỉnh Sửa / Tạo Mới)

#### `[NEW]` (21 files)

- `[NEW]` `src/lib/core/personaPromptBuilder.ts` — pure `buildPersonaSystemPrompt` & `PersonaPromptInput` (`D5-F02`).
- `[NEW]` `src/lib/core/personaPromptBuilder.test.ts` — co-located test (`D5-F02`).
- `[NEW]` `src/lib/core/uploadErrorHelpers.ts` — `UPLOAD_ABORTED_SENTINEL` & `extractUploadErrorMessage` (`D5-F02`).
- `[NEW]` `src/lib/core/uploadErrorHelpers.test.ts` — co-located test (`D5-F02`).
- `[NEW]` `src/lib/core/fileSanitization.ts` — `sanitizeFilename` (`D5-F02`).
- `[NEW]` `src/lib/core/fileSanitization.test.ts` — co-located test (`D5-F02`).
- `[NEW]` `src/types/live.ts` — `DailyLiveUsage` & `DynamicFeaturesLimitsResponse` interfaces (`D5-F02`).
- `[NEW]` `src/lib/core/claudeClient.test.ts` — singleton, caching, key rotation, missing env (`D5-F06`).
- `[NEW]` `src/lib/core/groqClient.test.ts` — singleton, fallback `LLAMA3_API_KEY`, baseURL, missing env (`D5-F06`).
- `[NEW]` `src/lib/core/supabase.server.test.ts` — singleton, env priority, missing URL/key (`D5-F06`).
- `[NEW]` `src/lib/features/files/useFiles.test.ts` — SWR unwrap shapes, error fallback, null conversationId (`D5-F06`).
- `[NEW]` `src/lib/features/local-llm/errors.test.ts` — error codes, HTTP statuses, `tokenInfo`, re-exports (`D5-F06`).
- `[NEW]` `src/app/features/novelcrafter/components/StoryWizardBlueprintPreview.tsx` — Step 3 blueprint preview extracted from `StoryGuidedWizardCard.tsx` (`D5-F05`).
- `[NEW]` `src/app/api/admin/users/usersRouteHelpers.ts` — `ProfileRow`, `ProfileUpdates`, `parseListParams`, `isSelfIdentifier`, `isSelfProfile`, `deduplicateIds`, `resolveTargetProfiles` (`D5-F05`).
- `[NEW]` `src/app/features/gems/stores/gemHandlers.ts` — non-reactive module-scoped registry for `onGemApplied` & `ensureConversationId` (`D5-F03`).
- `[NEW]` `src/app/features/personas/stores/personaHandlers.ts` — non-reactive module-scoped registry for `onPersonaApplied` & `ensureConversationId` (`D5-F03`).
- `[NEW]` `src/app/features/chat/components/ChatStreamStatusAnnouncer.tsx` — dedicated `sr-only` milestone live region for Chat (`D6-F01`).
- `[NEW]` `src/app/features/chat/components/ChatStreamStatusAnnouncer.test.tsx` — co-located test (`D6-F01`).
- `[NEW]` `src/app/features/novelcrafter/components/NovelcrafterStreamAnnouncer.tsx` — dedicated `sr-only` milestone live region for Novelcrafter History (`D6-F01`).
- `[NEW]` `src/app/features/novelcrafter/components/NovelcrafterStreamAnnouncer.test.tsx` — co-located test (`D6-F01`).
- `[NEW]` `src/app/features/novelcrafter/components/dndAccessibility.ts` — shared builder for localized `@dnd-kit` `announcements` & `screenReaderInstructions` (`D6-F02`).

#### `[MODIFY]` (66 files)

- `[MODIFY]` `stryker.config.mjs` (`D5-F01`)
- `[MODIFY]` `tests/architecture/architectureRules.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/personas/prompt-builder.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/live/livePromptBuilder.server.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/novelcrafter/promptBuilder.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/novelcrafter/streamRouting.server.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/files/fileUploadHelpers.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/projects/knowledgeUploadHelpers.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/files/fileValidation.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/chat/googleDocsResolver.server.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/live/liveTypes.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/hub/limitsPresenter.ts` (`D5-F02`)
- `[MODIFY]` `src/lib/features/novelcrafter/promptStudioStore.ts` (`D5-F03`)
- `[MODIFY]` `src/lib/features/novelcrafter/promptStudioStore.test.ts` (`D5-F03`)
- `[MODIFY]` `src/app/features/gems/stores/useGemStore.ts` (`D5-F03`)
- `[MODIFY]` `src/app/features/personas/stores/usePersonaStore.ts` (`D5-F03`)
- `[MODIFY]` `src/app/features/chat/components/hooks/useGemPersonaSync.ts` (`D5-F03`)
- `[MODIFY]` `src/app/features/chat/components/hooks/useGemPersonaSync.test.ts` (`D5-F03`)
- `[MODIFY]` `src/app/features/gems/components/GemManager.tsx` (`D5-F03`)
- `[MODIFY]` `src/app/features/gems/components/GemManager.test.tsx` (`D5-F03`)
- `[MODIFY]` `src/app/features/personas/components/PersonaManager.tsx` (`D5-F03`)
- `[MODIFY]` `src/app/features/personas/components/PersonaManager.test.tsx` (`D5-F03`)
- `[MODIFY]` `src/lib/features/files/store.ts` (`D5-F03`)
- `[MODIFY]` `src/lib/features/files/store.test.ts` (`D5-F03`)
- `[MODIFY]` `src/lib/features/files/useFileUpload.ts` (`D5-F03`)
- `[MODIFY]` `src/lib/features/files/useFileUpload.test.ts` (`D5-F03`)
- `[MODIFY]` `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx` (`D5-F05`)
- `[MODIFY]` `src/app/features/novelcrafter/components/StoryGuidedWizardCard.test.tsx` (`D5-F05`)
- `[MODIFY]` `src/app/api/admin/users/route.ts` (`D5-F05`)
- `[MODIFY]` `src/app/api/admin/users/route.test.ts` (`D5-F05`)
- `[MODIFY]` `src/lib/features/chat/chatStreamStore.ts` (`D6-F01`)
- `[MODIFY]` `src/app/features/chat/components/hooks/useChatStreamExecution.ts` (`D6-F01`)
- `[MODIFY]` `src/app/features/chat/components/ChatApp.tsx` (`D6-F01`)
- `[MODIFY]` `src/app/features/chat/components/ChatMessagesArea.tsx` (`D6-F01`)
- `[MODIFY]` `src/app/features/chat/components/ChatMessagesArea.test.tsx` (`D6-F01`)
- `[MODIFY]` `src/app/features/chat/components/StreamingActivityBar.tsx` (`D6-F01`)
- `[MODIFY]` `src/app/features/chat/components/StreamingActivityBar.test.tsx` (`D6-F01`)
- `[MODIFY]` `src/app/features/chat/components/ChatBubble.test.tsx` (`D6-F01`)
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStreamStore.ts` (`D6-F01`)
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStreamStore.test.ts` (`D6-F01`)
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useNovelcrafterStreamGuards.ts` (`D6-F01`)
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useNovelcrafterStreamGuards.test.ts` (`D6-F01`)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx` (`D6-F01`)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterHistoryPane.test.tsx` (`D6-F01`)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx` (`D6-F02`)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.test.tsx` (`D6-F02`)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx` (`D6-F02`)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx` (`D6-F02`)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx` (`D6-F02`)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.test.tsx` (`D6-F02`)
- `[MODIFY]` `tests/e2e/a11y.spec.ts` (`D6-F03`)
- `[MODIFY]` `tests/e2e/helpers/mock-projects.ts` (`D6-F03`)
- `[MODIFY]` `src/app/features/chat/components/ComposerSubmitButton.tsx` (`D6-F04`)
- `[MODIFY]` `src/app/features/chat/components/ComposerSubmitButton.test.tsx` (`D6-F04`)
- `[MODIFY]` `src/app/features/chat/components/ChatControls.tsx` (`D6-F04`)
- `[MODIFY]` `src/app/features/chat/components/ChatControls.test.tsx` (`D6-F04`)
- `[MODIFY]` `src/app/features/chat/components/ComposerOptionsSheet.tsx` (`D6-F05`)
- `[MODIFY]` `src/app/features/chat/components/ComposerOptionsSheet.test.tsx` (`D6-F05`)
- `[MODIFY]` `src/app/features/chat/components/FilePreviewCard.tsx` (`D6-F05`)
- `[MODIFY]` `src/app/features/chat/components/FilePreviewCard.test.tsx` (`D6-F05`)
- `[MODIFY]` `src/app/features/chat/components/ImageGenPreview.tsx` (`D6-F05`)
- `[MODIFY]` `src/lib/utils/translations/vi.ts` (`D6-F01`, `D6-F02`, `D6-F05`)
- `[MODIFY]` `src/lib/utils/translations/en.ts` (`D6-F01`, `D6-F02`, `D6-F05`)
- `[MODIFY]` `docs/audits/2026-12-30/05-architecture-quality-tests.md` (close D5 findings)
- `[MODIFY]` `docs/audits/2026-12-30/06-a11y-design-tokens-i18n.md` (close D6 findings)
- `[MODIFY]` `docs/CHANGELOG.md` (append entry; currently `27,729` bytes < `35,000` bytes)

---

### 6. Caller-First Design Sketch

#### A. StrykerJS Mutation Scope (`D5-F01`)

```js
// stryker.config.mjs
mutate: [
  "src/lib/core/brandedTypes.ts",
  "src/lib/core/batchGenQuota.ts",
  "src/lib/core/limits.ts",
  "src/lib/core/encryption.ts",
  "src/lib/core/ssrfGuard.server.ts",
  "src/lib/core/rateLimit.ts",
  "src/lib/features/auth/auth.ts",
  "src/lib/features/auth/authRevocation.ts",
  "src/lib/features/auth/requireApprovedUser.ts",
  "src/lib/features/auth/getUserId.ts",
  "src/lib/features/novelcrafter/streamQuotaGuard.server.ts",
  "src/lib/features/live/liveQuota.server.ts",
  "src/lib/utils/xssProtection.ts",
  "!src/**/*.test.ts",
  "!src/**/*.spec.ts",
],
```

#### B. Cross-Feature Ratchet (`D5-F02`: `25 -> 19` edges)

- `src/lib/core/personaPromptBuilder.ts`: xuất `PersonaPromptInput`, `buildPersonaSystemPrompt`. `src/lib/features/personas/prompt-builder.ts` re-export lại. Cập nhật `livePromptBuilder.server.ts`, `novelcrafter/promptBuilder.ts`, `streamRouting.server.ts` (`-3` edges).
- `src/lib/core/uploadErrorHelpers.ts`: xuất `UPLOAD_ABORTED_SENTINEL`, `extractUploadErrorMessage`. `fileUploadHelpers.ts` re-export lại. Cập nhật `knowledgeUploadHelpers.ts` (`-1` edge).
- `src/lib/core/fileSanitization.ts`: xuất `sanitizeFilename`. `fileValidation.ts` re-export lại. Cập nhật `googleDocsResolver.server.ts` (`-1` edge).
- `src/types/live.ts`: xuất `DailyLiveUsage`, `DynamicFeaturesLimitsResponse`. `liveTypes.ts` re-export lại. Cập nhật `limitsPresenter.ts` (`-1` edge).
- Xóa đúng `6` cạnh tương ứng khỏi `ALLOWED_CROSS_FEATURE_EDGES` (`tests/architecture/architectureRules.ts:91-117`).

#### C. Store Encapsulation (`D5-F03`)

- **`promptStudioStore.ts`**: Thêm các action nội bộ trên `PromptStudioStoreState`:
  - `recordPersistError(timestamp?: number): void`
  - `setCloudSyncState(patch: { ownerHash?: string | null; cloudVersion?: number | null; cloudSyncStatus?: PromptStudioCloudSyncStatus; cloudSyncErrorAt?: number | null; settings?: PromptStudioSettings }): void`
  - Đổi toàn bộ `14` lệnh `usePromptStudioStore.setState(...)` bên trong tệp sang `usePromptStudioStore.getState().recordPersistError(...)` / `.setCloudSyncState(...)`. Giữ nguyên chữ ký `usePromptStudioStore` để không phá caller/test.
- **`gemHandlers.ts` & `personaHandlers.ts`**:
  ```ts
  // Module-scoped non-reactive handler registry (zero callback objects in Zustand state)
  export type GemAppliedHandler = (conversationId: string, gem: GemInfo | null) => void;
  export type EnsureConversationIdFn = () => Promise<string>;
  export function setGemAppliedHandler(fn: GemAppliedHandler | null): void;
  export function notifyGemApplied(conversationId: string, gem: GemInfo | null): void;
  export function setGemEnsureConversationId(fn: EnsureConversationIdFn | null): void;
  export function getGemEnsureConversationId(): EnsureConversationIdFn | null;
  export function useHasGemEnsureConversationId(): boolean; // tiny useSyncExternalStore boolean snapshot for reactive canEnsureDraft
  ```

  - `useGemStore` / `usePersonaStore` chỉ giữ dữ liệu tuần tự hóa (`isOpen`, `contextConversationId`, `contextGemName`/`contextPersonaName`, `hasDirtyEditor`). `triggerGemApplied` / `triggerPersonaApplied` cập nhật `contextGemName` / `contextPersonaName` rồi gọi `notifyGemApplied` / `notifyPersonaApplied`.
- **`src/lib/features/files/store.ts`**: Bổ sung domain lifecycle actions:
  - `startUploadBatch(items: FileUploadProgress[]): void`
  - `removeBatchFromQueue(tempIds: readonly string[]): void`
  - `markItemUploading(tempId: string, resetProgress?: boolean): void`
  - `markItemProcessing(tempId: string): void`
  - `failUploadItem(tempId: string, errorMessage: string): void`
  - `useFileUpload.ts` gọi các action này thay vì chuỗi `setStatus` + `updateProgress` + vòng lặp `removeFromQueue` nhỏ lẻ.

#### D. 3-Region Streaming A11y (`D6-F01`)

- **`chatStreamStore.ts`**: Thêm `streamStatus: "idle" | "streaming" | "completed" | "stopped" | "error"` và `setStreamStatus(status)`. Cập nhật từ `useChatStreamExecution.ts`: `"streaming"` khi bắt đầu (`line 197`), `"stopped"` khi `cancelStream` (`lines 133-150`), `"completed"` hoặc `"error"` khi stream kết thúc (`lines 290-300`).
- **`novelcrafterStreamStore.ts`**: Thêm `lastRunOutcome: "idle" | "streaming" | "completed" | "stopped" | "error"`. `beginStreamRun` đặt `"streaming"`; `finishStreamRun(runId, outcome = "completed")` đặt `outcome`. `src/app/features/novelcrafter/hooks/useNovelcrafterStreamGuards.ts:45` truyền `"stopped"`.
- **`ChatApp.tsx`**: Gỡ `role="log" aria-live="polite" aria-relevant="additions"` khỏi `#main-content`. Mount `<ChatStreamStatusAnnouncer />` ngoài `#main-content` (`role="status" aria-live="polite" aria-atomic="true" className="sr-only"`).
- **`ChatMessagesArea.tsx`**: Bọc **chỉ** `visibleMessages` trong `<div role="log" aria-live="off" aria-relevant="additions">`. Đặt `<StreamingChatBubble />` là **sibling ngoài** div `role="log"` (giữ `aria-busy="true"` trên `src/app/features/chat/components/ChatBubble.tsx:323`).
- **`StreamingActivityBar.tsx`**: Gỡ `role="status"` và `aria-live="polite"` khỏi dòng `186` và `205-206`; giữ nguyên `data-testid="streaming-activity-bar"` và hiển thị trực quan.
- **`NovelcrafterHistoryPane.tsx`**: Tách `<NovelcrafterStreamingCard />` (gắn `aria-busy="true"`) **ngoài** `<div role="log" aria-live="off">` bao quanh danh sách `visibleCards`. Mount `<NovelcrafterStreamAnnouncer />` bên cạnh.
- **Milestone transition map** (chỉ phát khi giá trị `phase` hoặc `status` đổi, KHÔNG phát trên token delta):
  - `streaming` + `connecting` (hoặc null) -> `a11yStreamSent` (`"Đã gửi yêu cầu."` / `"Prompt sent."`)
  - `streaming` + `thinking` -> `a11yStreamThinking` (`"AI đang suy luận."` / `"AI is thinking."`)
  - `streaming` + `responding` (hoặc token đầu tiên trong Novelcrafter) -> `a11yStreamResponding` (`"AI đang phản hồi."` / `"AI is responding."`)
  - `completed` -> `a11yStreamCompleted` (`"Đã hoàn tất phản hồi."` / `"Response completed."`)
  - `stopped` -> `a11yStreamStopped` (`"Đã dừng phản hồi."` / `"Response stopped."`)
  - `error` -> `a11yStreamError` (`"Đã xảy ra lỗi khi phản hồi."` / `"Response failed."`)

#### E. `@dnd-kit` Single-Pointer & Target Size (`D6-F02`)

- **`dndAccessibility.ts`**: Xuất `buildDndAccessibility(t, resolveLabel, scope)`: trả về `{ screenReaderInstructions: { draggable }, announcements: { onDragStart, onDragOver, onDragEnd, onDragCancel } }` hoàn toàn qua `t(...)`.
- **Target Size (`>= 24×24px`)**:
  - `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx:333`: drag handle `h-6 w-6 inline-flex items-center justify-center`. Thêm 2 nút `ArrowUp` / `ArrowDown` (`h-6 w-6`, `disabled={index === 0}` / `disabled={index === chapters.length - 1}`) gọi `onReorderChapters(chapter.id, prevChapter.id, prevChapter.actTitle ?? null)` / `nextChapter`.
  - `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx:155,266`: nâng cả chapter handle và act handle lên `h-6 w-6 inline-flex items-center justify-center`. Thêm nút Move Up / Move Down cạnh handle (bên **ngoài** `<button>` card chương!) cho cả Act (`onReorderActs`) và Chapter (`onReorderChapters`). `aria-label` dùng số thứ tự `{number}`.
  - `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx:388`: nâng beat handle lên `h-6 w-6 inline-flex items-center justify-center`. Thêm nút Move Up / Move Down (`h-6 w-6`, disabled tại `idx === 0` / `idx === beatDrafts.length - 1`) gọi `reorderSceneBeats(chapter.scenes, idx, idx ± 1)`.

#### F. Focus Handoff on Regenerate (`D6-F04`) & Hardcoded Copy (`D6-F05`)

- **`ComposerSubmitButton.tsx`**: Thêm `data-chat-stop-button={isStreaming ? "true" : undefined}` trên `<button type="submit">`.
- **`ChatControls.tsx`**: Thêm `wasRegeneratingRef` + `pendingRegenerateFocusRef`. Khi `regenerating` chuyển `false -> true`: đặt `pendingRegenerateFocusRef.current = true`. Khi `pendingRegenerateFocusRef.current && isStreaming`: trong `requestAnimationFrame`, gọi `document.querySelector<HTMLButtonElement>("[data-chat-stop-button='true']")?.focus()`, nếu không thấy thì `#main-content?.focus()`, rồi reset ref. Nếu `regenerating` chuyển `true -> false` khi chưa hề stream và `document.activeElement === document.body`: focus `#main-content`. Hủy `cancelAnimationFrame` khi unmount.
- **New Bilingual Keys (`vi.ts` & `en.ts`, matched 1:1)**:
  - `a11yStreamSent`: `"Đã gửi yêu cầu."` / `"Prompt sent."`
  - `a11yStreamThinking`: `"AI đang suy luận."` / `"AI is thinking."`
  - `a11yStreamResponding`: `"AI đang phản hồi."` / `"AI is responding."`
  - `a11yStreamCompleted`: `"Đã hoàn tất phản hồi."` / `"Response completed."`
  - `a11yStreamStopped`: `"Đã dừng phản hồi."` / `"Response stopped."`
  - `a11yStreamError`: `"Đã xảy ra lỗi khi phản hồi."` / `"Response failed."`
  - `ncDndInstructions`: `"Nhấn Space hoặc Enter để nhấc mục này. Dùng phím mũi tên để đổi vị trí. Nhấn Space hoặc Enter lần nữa để thả, hoặc Escape để hủy."` / `"Press Space or Enter to pick up this item. Use arrow keys to reorder. Press Space or Enter again to drop, or Escape to cancel."`
  - `ncDndPickedUp`: `"Đã nhấc {item}."` / `"Picked up {item}."`
  - `ncDndMovedOver`: `"Đang di chuyển {item} tới vị trí {over}."` / `"Moved {item} over {over}."`
  - `ncDndDropped`: `"Đã đặt {item} tại vị trí {over}."` / `"Dropped {item} at {over}."`
  - `ncDndCancelled`: `"Đã hủy thao tác di chuyển {item}."` / `"Cancelled moving {item}."`
  - `ncMoveChapterUpAria`: `"Di chuyển chương {number} lên"` / `"Move chapter {number} up"`
  - `ncMoveChapterDownAria`: `"Di chuyển chương {number} xuống"` / `"Move chapter {number} down"`
  - `ncMoveActUpAria`: `"Di chuyển hồi {number} lên"` / `"Move act {number} up"`
  - `ncMoveActDownAria`: `"Di chuyển hồi {number} xuống"` / `"Move act {number} down"`
  - `ncMoveBeatUpAria`: `"Di chuyển phân cảnh {number} lên"` / `"Move scene beat {number} up"`
  - `ncMoveBeatDownAria`: `"Di chuyển phân cảnh {number} xuống"` / `"Move scene beat {number} down"`
  - `composerModelLabel`: `"Model"` / `"Model"`
  - `fileStatusGeminiReady`: `"Gemini đã sẵn sàng"` / `"Gemini ready"`
  - `imageEnhancerMagic`: `"Tối ưu Prompt"` / `"Magic"`

#### G. `tests/e2e/a11y.spec.ts` Upgrade (`D6-F03`)

- Mở rộng `ROUTES` thành đủ `14` đường dẫn: `/`, `/?id=conv-e2e-123`, `/images`, `/gallery`, `/describe`, `/novelcrafter`, `/auth/signin`, `/features`, `/features/chat`, `/features/gems`, `/features/personas`, `/novelcrafter/prompts`, `/admin`, `/projects/proj-e2e-123`.
- Chú thích rõ: `/features/chat` redirect về `/`; `/admin` redirect về `/auth/signin` dưới client-only mock session vì `AdminPage` yêu cầu JWT admin thật phía server.
- Bổ sung `BLOCKING_RULES = new Set([...NAME_RULES, "color-contrast", "heading-order", "region", "aria-valid-attr-value"])`.
- Thêm tham số tùy chọn `setupMockProjects(page, { projects?, documents? })` và override tại `a11y.spec.ts` với `proj-e2e-123` + mock `**/api/projects/proj-e2e-123/knowledge` để quét đầy đủ `KnowledgePanel`. Giữ `newExpects >= oldExpects`, zero `try/catch` trong test.

---

### 7. Implementation Steps (Các Bước Thực Hiện Tuần Tự)

- [ ] **Step 1 (`D6-F05` + Bilingual Keys)**: Thêm toàn bộ `20` cặp khóa song ngữ 1:1 vào `src/lib/utils/translations/vi.ts` và `en.ts`. Thay `3` chuỗi cứng trong `src/app/features/chat/components/ComposerOptionsSheet.tsx:297`, `src/app/features/chat/components/FilePreviewCard.tsx:171`, `src/app/features/chat/components/ImageGenPreview.tsx:191`; cập nhật `ComposerOptionsSheet.test.tsx` và `FilePreviewCard.test.tsx`.
- [ ] **Step 2 (`D5-F01` Stryker Scope)**: Cập nhật `stryker.config.mjs` bổ sung `7` module bảo mật/xác thực/quota và `2` glob loại trừ `*.test.ts`/`*.spec.ts`.
- [ ] **Step 3 (`D5-F02` Ratchet Cross-Feature Edges `25 -> 19`)**: Tạo `src/lib/core/personaPromptBuilder.ts`, `src/lib/core/uploadErrorHelpers.ts`, `src/lib/core/fileSanitization.ts`, `src/types/live.ts` cùng các co-located `*.test.ts`. Re-export tương thích ngược từ `prompt-builder.ts`, `fileUploadHelpers.ts`, `fileValidation.ts`, `liveTypes.ts`. Cập nhật `6` import cross-feature và cắt `6` cạnh đã xử lý khỏi `ALLOWED_CROSS_FEATURE_EDGES` trong `tests/architecture/architectureRules.ts`.
- [ ] **Step 4 (`D5-F03` Store Encapsulation)**:
  - Thêm internal actions `recordPersistError` / `setCloudSyncState` trong `promptStudioStore.ts`, thay toàn bộ `14` lời gọi `usePromptStudioStore.setState(...)` nội bộ và cập nhật `promptStudioStore.test.ts`.
  - Tạo `gemHandlers.ts` và `personaHandlers.ts`; rút callback mutable khỏi `useGemStore.ts` và `usePersonaStore.ts`; cập nhật `useGemPersonaSync.ts`, `GemManager.tsx`, `PersonaManager.tsx` cùng `3` file test tương ứng.
  - Bổ sung domain lifecycle actions trong `src/lib/features/files/store.ts`; chuyển `useFileUpload.ts` sang dùng chúng; cập nhật `store.test.ts` và `useFileUpload.test.ts`.
- [ ] **Step 5 (`D5-F06` Co-Located Tests)**: Viết `5` unit test mới: `src/lib/core/claudeClient.test.ts`, `src/lib/core/groqClient.test.ts`, `src/lib/core/supabase.server.test.ts`, `src/lib/features/files/useFiles.test.ts`, `src/lib/features/local-llm/errors.test.ts`.
- [ ] **Step 6 (`D5-F05` Advisory File Size Splits)**: Tách `StoryWizardBlueprintPreview.tsx` từ `StoryGuidedWizardCard.tsx` (`<= 800` dòng) và `usersRouteHelpers.ts` từ `src/app/api/admin/users/route.ts` (`<= 500` dòng). Chạy test co-located `StoryGuidedWizardCard.test.tsx` và `admin/users/route.test.ts`.
- [ ] **Step 7 (`D6-F01` 3-Region Streaming A11y)**: Thêm `streamStatus` vào `chatStreamStore.ts` (+ `useChatStreamExecution.ts`) và `lastRunOutcome` vào `novelcrafterStreamStore.ts` (+ `useNovelcrafterStreamGuards.ts`). Tạo `ChatStreamStatusAnnouncer.tsx` và `NovelcrafterStreamAnnouncer.tsx` kèm test. Sửa `ChatApp.tsx`, `ChatMessagesArea.tsx`, `StreamingActivityBar.tsx`, `NovelcrafterHistoryPane.tsx` và cập nhật `4` test tương ứng (`src/app/features/chat/components/StreamingActivityBar.test.tsx` và `src/app/features/chat/components/ChatBubble.test.tsx` theo Loại C).
- [ ] **Step 8 (`D6-F02` WCAG 2.2 `2.5.7` & `2.5.8`)**: Tạo `dndAccessibility.ts`. Nâng drag handles lên `>= 24×24px`, thêm nút Move Up / Move Down single-pointer (disabled tại biên, `aria-label` dùng `{number}`), truyền `accessibility` vào `<DndContext>` trong `NovelcrafterLeftNavigator.tsx`, `NovelcrafterOutlineBoard.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, và bổ sung test.
- [ ] **Step 9 (`D6-F04` Regenerate Focus Management)**: Gắn `data-chat-stop-button` trong `ComposerSubmitButton.tsx`, bổ sung logic focus handoff trong `ChatControls.tsx` (kèm cleanup `cancelAnimationFrame`), cập nhật `ComposerSubmitButton.test.tsx` và `ChatControls.test.tsx`.
- [ ] **Step 10 (`D6-F03` Upgrade `tests/e2e/a11y.spec.ts`)**: Cập nhật `tests/e2e/helpers/mock-projects.ts` và `tests/e2e/a11y.spec.ts` (`14` routes + `4` rule blocking mới).
- [ ] **Step 11 (Docs & Full Gate)**: Cập nhật trạng thái findings trong `docs/audits/2026-12-30/05-architecture-quality-tests.md` và `docs/audits/2026-12-30/06-a11y-design-tokens-i18n.md`, ghi `docs/CHANGELOG.md` (giữ `< 35,000` bytes), chạy `npm.cmd run verify` và kiểm tra Visual QA / Playwright nếu Chromium khả dụng (hoặc ghi rõ môi trường CI Job 3).

---

### 8. Test Contract

#### Unit, Component & Architecture Contracts

| Domain                                                                                        | Inputs / Trigger                                                                                                             | Expected Outputs                                                                                                                                                                                                                                                  | Boundary / Failure Modes                                                                       |
| :-------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| `stryker.config.mjs` (`D5-F01`)                                                               | Parse config module                                                                                                          | `mutate` chứa đủ `13` source files + `2` `!` test exclusions                                                                                                                                                                                                      | Không có file đường dẫn chết, không mutate `*.test.ts`                                         |
| `personaPromptBuilder`, `uploadErrorHelpers`, `fileSanitization`, `src/types/live` (`D5-F02`) | Chuỗi rỗng, path traversal `../../etc/passwd`, JSON lỗi, non-JSON HTML `502`, control chars `\x00`                           | Kết quả giữ nguyên 100% hành vi gốc; re-export khớp identity (`===`)                                                                                                                                                                                              | `ALLOWED_CROSS_FEATURE_EDGES.size === 19`, `fitness.test.ts` `staleEntries === []`, `0` cycles |
| `promptStudioStore` / `gemHandlers` / `personaHandlers` / `files/store` (`D5-F03`)            | QuotaExceeded khi persist, 409 conflict, unmount cleanup, retry upload, batch remove                                         | Zero external `setState` trong `promptStudioStore.ts`; `useGemStore.getState()` không còn callback fields; `useFileStore` revoke objectURL khi remove batch                                                                                                       | Gọi `notifyGemApplied` khi chưa đăng ký handler -> no-op an toàn                               |
| `claudeClient`, `groqClient`, `supabase.server`, `useFiles`, `local-llm/errors` (`D5-F06`)    | Missing env vars, key rotation, `LLAMA3_API_KEY` fallback, unwrapped SWR payload, `!res.ok`, `conversationId = null`         | Throw lỗi rõ ràng khi thiếu env; cache reuse khi cùng key; rebuild khi đổi key; `useFiles` trả `[]` khi HTTP lỗi                                                                                                                                                  | `vi.resetModules()` tách biệt singleton state giữa các test                                    |
| `StoryGuidedWizardCard` & `admin/users/route` (`D5-F05`)                                      | Wizard Step 1->3 render & apply; `GET/POST/PATCH/DELETE /api/admin/users`                                                    | Hành vi và exports không đổi; `StoryGuidedWizardCard.tsx <= 800` dòng, `route.ts <= 500` dòng                                                                                                                                                                     | Error states & self-protection giữ nguyên                                                      |
| Streaming 3-Region A11y (`D6-F01`)                                                            | Chuyển trạng thái `idle -> streaming (connecting -> thinking -> responding) -> completed/stopped/error` + `50` token delta   | Token deltas gây `0` thay đổi text trong `ChatStreamStatusAnnouncer` / `NovelcrafterStreamAnnouncer`; completed log có `aria-live="off"`; streaming bubble nằm ngoài `role="log"` với `aria-busy="true"`; `0` nested `role="status"` trong `StreamingActivityBar` | Unmount giữa chừng không leak subscription hay ném lỗi                                         |
| `@dnd-kit` Single-Pointer & Size (`D6-F02`)                                                   | Click Move Up / Move Down trên item đầu, giữa, cuối                                                                          | Disabled ở index `0` (Up) và `length - 1` (Down); gọi đúng reorder handler với act target; drag handles có `h-6 w-6` (`>= 24×24px`); `accessibility` strings qua `t(...)`                                                                                         | Không có nested `<button>` bên trong `<button>` tại `OutlineBoard`                             |
| Regenerate Focus (`D6-F04`)                                                                   | `regenerating` `false -> true`, rồi `isStreaming` `false -> true` (và nhánh lỗi `regenerating` `true -> false` không stream) | Focus chuyển tới `[data-chat-stop-button="true"]` khi stream bắt đầu, hoặc fallback `#main-content` nếu abort trước khi stream                                                                                                                                    | Unmount cancel `requestAnimationFrame`; không focus `document.body`                            |
| Bilingual Hardcoded Copy (`D6-F05`)                                                           | Render `ComposerOptionsSheet`, `FilePreviewCard` (`gemini_ready: true`), `ImageGenPreview` (`enhancer: true`)                | Dùng `t("composerModelLabel")`, `t("fileStatusGeminiReady")`, `t("imageEnhancerMagic")`; `vi.ts` và `en.ts` khớp 1:1                                                                                                                                              | `npm.cmd run type-check` pass key parity check                                                 |
| `tests/e2e/a11y.spec.ts` (`D6-F03`)                                                           | `14` routes × `2` viewports + mobile composer sheet                                                                          | `0` blocking violations cho `NAME_RULES`, `color-contrast`, `heading-order`, `region`, `aria-valid-attr-value`                                                                                                                                                    | Không có `try/catch` nuốt lỗi trong test                                                       |

#### Invariants (requires / ensures)

- **Architecture & Boundary Invariant (`D5-F02`, `D5-F03`)**:
  - `requires`: Các helper chuyển sang `src/lib/core/` (`personaPromptBuilder.ts`, `uploadErrorHelpers.ts`, `fileSanitization.ts`) không import từ `src/lib/features/` hoặc `src/app/`; các kiểu chuyển sang `src/types/live.ts` là pure TypeScript types.
  - `ensures`: `AF-01..AF-07` đều pass (`0` upward imports, `0` value cycles, `ALLOWED_CROSS_FEATURE_EDGES.size === 19`, `staleEntries === []`), `tsconfig.strict-core.json` pass với `0` lỗi, và không có callback mutable trong `useGemStore` / `usePersonaStore` state.
- **Auth & Quota Mutation Scope Invariant (`D5-F01`, `D5-F05`)**:
  - `requires`: Toàn bộ `7` module mới trong `stryker.config.mjs` tồn tại và có co-located `*.test.ts`; việc tách `usersRouteHelpers.ts` không thay đổi `requireAdminUser()`, `enforceAdminMutationRateLimit()`, self-protection hay `bumpAuthVersion()`.
  - `ensures`: `stryker.config.mjs` loại trừ toàn bộ `*.test.ts` / `*.spec.ts` và mọi test case trong `src/app/api/admin/users/route.test.ts` giữ nguyên số lượng assertions và pass `100%`.
- **Streaming Non-Interference & Keyboard Safety Invariant (`D6-F01`, `D6-F02`, `D6-F04`)**:
  - `requires`: Container đang nhận token 30fps không nằm trong bất kỳ ancestor hay descendant nào có `aria-live="polite"|"assertive"` hoặc `role="log"` mặc định polite.
  - `ensures`: Chỉ `sr-only` announcer phát thông báo tại các mốc rời rạc (`Sent`/`Thinking`/`Responding`/`Completed`/`Stopped`/`Error`), mọi thao tác sắp xếp có nút single-pointer `>= 24×24px` vô hiệu ở biên, và Regenerate không để focus rơi vào `document.body`.
- **Bilingual & Mock Safety Invariant (`D6-F05`, `D6-F03`)**:
  - `requires`: Mọi khóa i18n mới tồn tại đồng thời ở `vi.ts` và `en.ts`.
  - `ensures`: `vi.ts` và `en.ts` khớp 1:1 (`0` duplicate/missing key), và `tests/e2e/a11y.spec.ts` không weaken bất kỳ assertion hiện có nào (`newExpects >= oldExpects`).

---

### 9. Verification Plan (Kế Hoạch Kiểm Thử Co-Located & Probes)

#### Verification Commands (PowerShell 5.1)

1. `npm.cmd run verify` (chạy `type-check` gồm `tsconfig.strict-core.json`, `lint`, `vitest run`, `verify-docs.mjs --strict-shorthand`, `verify-security-guards.mjs`).
2. Targeted Vitest runs cho `fitness.test.ts` và các file test mới/sửa (`--reporter=dot`):
   `npx vitest run tests/architecture/fitness.test.ts src/lib/core/claudeClient.test.ts src/lib/core/groqClient.test.ts src/lib/core/supabase.server.test.ts src/lib/features/files/useFiles.test.ts src/lib/features/local-llm/errors.test.ts --reporter=dot`
3. E2E A11y gate (chạy trên máy có Chromium hoặc CI Job 3):
   `npx playwright test tests/e2e/a11y.spec.ts`
4. Line count check (`D5-F05`):
   `[System.IO.File]::ReadAllLines('src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx').Length` (`<= 800`) và `route.ts` (`<= 500`).
5. Visual QA (nếu Playwright Chromium cục bộ khả dụng):
   Chạy `node scripts/visual-qa-runner.mjs --script <path>` chụp `Desktop 1440×900` và `Mobile 375×812` × Dark/Light cho Novelcrafter Left Navigator / Outline Board / Outline Detail Panel (kiểm tra nút Move Up/Down & `>= 24×24px` drag handles không tràn layout ở `375px`) và đọc từng PNG bằng `read_file`.
6. Optional mutation baseline (`D5-F01`, on-demand ngoài `npm run verify`):
   `npm.cmd run test:mutate` (ghi nhận điểm mutation cho `13` module).

#### Wiring Probes

- `git grep -n "usePromptStudioStore\.setState" src/lib/features/novelcrafter/promptStudioStore.ts` -> **0 kết quả**.
- `git grep -n "onGemApplied\|onPersonaApplied" src/app/features/gems/stores/useGemStore.ts src/app/features/personas/stores/usePersonaStore.ts` -> **0 kết quả** trong reactive store state.
- `git grep -n "useFileStore\.getState" src/lib/features/files/useFileUpload.ts` -> chỉ gọi các domain lifecycle actions (`startUploadBatch`, `removeBatchFromQueue`, `markItemUploading`, `markItemProcessing`, `failUploadItem`, `completeUpload`, `clearRecentlyCompleted`, `clearQueue`, `setPreviewUrl`), không còn cặp `updateProgress(id, 0); setStatus(id, "uploading")`.
- `git grep -n "data-chat-stop-button" src/app/features/chat/components/` -> xác nhận tồn tại ở cả `ComposerSubmitButton.tsx` và `ChatControls.tsx`.
- `git grep -n "ChatStreamStatusAnnouncer" src/app/features/chat/components/ChatApp.tsx` -> xác nhận đã gắn ngoài `#main-content`.
- `git grep -n "NovelcrafterStreamAnnouncer" src/app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx` -> xác nhận đã gắn ngoài `role="log"`.

#### Negative Probes

- `git grep -n 'aria-live="polite"' src/app/features/chat/components/ChatApp.tsx src/app/features/chat/components/StreamingActivityBar.tsx src/app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx` -> **0 kết quả** bọc token stream.
- `git grep -n 'title="Model"\|title="Gemini ready"\|>Magic<' src/app/features/chat/components/` -> **0 kết quả**.
- `git grep -n "ALLOWED_CROSS_FEATURE_EDGES" -A 30 tests/architecture/architectureRules.ts` -> đúng `19` dòng cạnh, `0` cạnh `personas/prompt-builder.ts`, `0` cạnh `hub/limitsPresenter.ts -> live/liveTypes.ts`, `0` cạnh `projects/knowledgeUploadHelpers.ts -> files/fileUploadHelpers.ts`, `0` cạnh `chat/googleDocsResolver.server.ts -> files/fileValidation.ts`.
- `git grep -n "console\.warn.*a11y:info" tests/e2e/a11y.spec.ts` -> xác nhận `color-contrast`, `heading-order`, `region`, `aria-valid-attr-value` không còn bị đẩy xuống `console.warn`.
- Chạy `tests/architecture/fitness.test.ts` -> xác nhận `0` stale entries, `0` cycle mới, `0` `core -> features`.

---

### 10. Risks & Mitigations (Adversarial Timelines & Controls)

| Rủi ro / Kịch bản lỗi (Adversarial Timeline)                                                                                                                         | Tác động                                                                            | Phương án phòng ngừa (Technical Controls)                                                                                                                                                                                                     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. `role="log"` ngầm bật `aria-live="polite"`** (bỏ quên `aria-live="off"` hoặc để `<StreamingChatBubble />` bên trong `role="log"`)                               | Screen reader vẫn đọc dồn 30fps token dù đã xóa `aria-live` trên `#main-content`    | Ghi tường minh `aria-live="off"` trên container completed messages và đặt streaming bubble/card là sibling bên ngoài; viết assertion trực tiếp trong `ChatMessagesArea.test.tsx` và `NovelcrafterHistoryPane.test.tsx`.                       |
| **2. Thêm `data-testid`/nút Move Up/Down phá layout mobile `375px` hoặc regex test `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.test.tsx:56`** | Tràn ngang mobile hoặc fail test cũ; nguy cơ nested `<button>` bên trong `<button>` | Đặt nút Move Up/Down bên ngoài card `<button>` trong `<li>`, kích thước compact `h-6 w-6`, dùng `aria-label` theo số thứ tự `{number}` (không ghép tên chương), và kiểm tra Visual QA ở `375px`.                                              |
| **3. `gemHandlers` / `personaHandlers` giữ stale callback sau unmount/HMR hoặc React không cập nhật `canEnsureDraft`**                                               | Tạo draft conversation lỗi hoặc nút Apply bị disabled sai trên Landing modal        | Đăng ký/hủy đối xứng trong `useEffect` cleanup; dùng `useSyncExternalStore` boolean snapshot (`useHasGemEnsureConversationId`) chỉ subscribe trạng thái có/không handler (không lưu function trong Zustand state).                            |
| **4. Focus handoff trên Regenerate cướp focus khi người dùng đang gõ ở chỗ khác hoặc bị bỏ lỡ do async microtask**                                                   | Mất focus về `document.body` hoặc nhảy focus bất ngờ                                | Chỉ đặt `pendingRegenerateFocusRef` khi `regenerating` bật lên và `document.activeElement` nằm trong `#main-content` hoặc là `document.body` sau unmount; hủy `cancelAnimationFrame` khi unmount; fallback `#main-content` (`tabIndex={-1}`). |
| **5. `a11y.spec.ts` fail giả trên `/admin` hoặc `/projects/proj-e2e-123` do thiếu mock API/JWT**                                                                     | CI Job 3 đỏ liên tục                                                                | Ghi rõ hành vi redirect của `/admin` (`AdminPage` yêu cầu server JWT -> redirect `/auth/signin`) và mock đầy đủ `proj-e2e-123` + `/api/projects/proj-e2e-123/knowledge` trong `mock-projects.ts` / `a11y.spec.ts`.                            |
| **6. `src/components/AGENTS.md:32` còn ghi quy ước cũ `role="log" + aria-live="polite"`**                                                                            | Các task UI sau vô tình khôi phục lại lỗi "Screen Reader Scream"                    | Ghi chú rõ trong `docs/CHANGELOG.md` và báo cáo hoàn tất đề xuất PM duyệt cập nhật `src/components/AGENTS.md:32` ở task governance riêng (ngoài phạm vi code plan này).                                                                       |
| **7. `docs/CHANGELOG.md` chạm trần `35,000` bytes (`27,729` -> thêm ~`2-3 KB` còn dư `~4-5 KB`)**                                                                    | Cảnh báo `verify-docs.mjs` ở task kế tiếp                                           | Giữ mục CHANGELOG ngắn gọn (~`1,800` bytes), xác minh bằng `node scripts/verify-docs.mjs --strict-shorthand`.                                                                                                                                 |
| **8. `stryker.config.mjs` chạy quá lâu hoặc tạo mutant vào `*.property.test.ts`**                                                                                    | Quá tải CPU khi chạy `npm run test:mutate`                                          | Loại trừ `!src/**/*.test.ts` và `!src/**/*.spec.ts`, giữ `concurrency: 2` và `break: null` (chỉ chạy on-demand ngoài `npm run verify`).                                                                                                       |
| **9. Re-render hoặc vòng lặp trong `StoryWizardBlueprintPreview` / `usersRouteHelpers`**                                                                             | Sai hành vi wizard hoặc admin API (`403` self-protection)                           | Tách thuần túy (zero behavior change), giữ nguyên mọi handler/export (`GET`, `POST`, `PATCH`, `DELETE`) và xác minh bằng `StoryGuidedWizardCard.test.tsx` + `src/app/api/admin/users/route.test.ts`.                                          |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Date**: 2026-12-30
- **Verdict Summary**: `0 [BLOCKER]`, `5 [MAJOR]`, `5 [MINOR]` (`7` `RISK_DISMISSED`) — `[CHANGES_REQUESTED]`
- **Note on Header Status**: Header `- **Status**: Draft` kept unchanged per parent orchestrator instruction for Audit Run 1 (Code Freeze rule). Plan is NOT approved (`[PLAN_APPROVED]` withheld until all `[MAJOR]` findings are fixed and verified).

#### Automated Checks Run (`[CMD]`)

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-30-audit-domains-5-6-remediation-plan.md` -> `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`googleDocsResolver.server.ts`, `livePromptBuilder.server.ts`, `streamRouting.server.ts`).
- `npx.cmd vitest run tests/architecture/fitness.test.ts --reporter=dot` -> `1 passed (1), 8 passed (8)` (baseline `ALLOWED_CROSS_FEATURE_EDGES.size === 25`).
- Manifest PowerShell check -> `NEW=21 (0 collisions)`, `MOD=66 (0 missing)`, `vi/en` key collisions `[]`, `promptStudioStore setState=14`, `useFileUpload useFileStore.getState=19`, `StoryGuidedWizardCard.tsx=815` lines, `src/app/api/admin/users/route.ts=552` lines, `docs/CHANGELOG.md=27,729` bytes, all `13` Stryker targets + co-located `*.test.ts` exist, all `5` `D5-F06` targets exist without `*.test.ts`.

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                                                       | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| :-: | :--------------- | :-------: | :------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `DEFECT`         | `[MAJOR]` | `tests/architecture/fitness.test.ts:198`                                        | `[SRC]` Line `198` asserts `expect(ALLOWED_CROSS_FEATURE_EDGES.size).toBe(25);`. `[CMD]` Absent from `§5 [MODIFY]` (`66` files) and `§7 Step 3`.                                                                                                                                                                                                                                                                                                                              | Lowering `ALLOWED_CROSS_FEATURE_EDGES` from `25` to `19` immediately breaks `TC-AF-06` in `npm run test:run`. Add `tests/architecture/fitness.test.ts` to `[MODIFY]` and Step 3 (`toBe(25)` -> `toBe(19)`).                                                                                                                                                                                                                                                                                                                                                  |
|  2  | `DEFECT`         | `[MAJOR]` | `src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.ts:339`          | `[SRC]` `git grep -n "finishStreamRun"` shows 3 production callers: `useNovelcrafterStreamGuards.ts:45` (listed), `novelcrafterStreamHelpers.ts:339` (MISSING from `[MODIFY]` & Step 7), and `src/app/features/novelcrafter/hooks/useNovelcrafterStream.ts:129` (MISSING from `[MODIFY]` & Step 7). Also lines `342-346` normalize `controller.signal.aborted` to `"stopped"` **after** line `339`.                                                                           | Missing callers default `outcome` to `"completed"`, so `NovelcrafterStreamAnnouncer` falsely announces `"Đã hoàn tất phản hồi."` / `"Response completed."` on stream errors, story-creation failures, and aborts. Add both files to `[MODIFY]` + Step 7, and normalize `terminationReason` before calling `finishStreamRun(runId, outcome)`.                                                                                                                                                                                                                 |
|  3  | `DEFECT`         | `[MAJOR]` | `src/app/features/chat/components/ChatBubble.tsx:332`                           | `[SRC]` Line `332` emits `<div role="status" aria-label={typingStatusText \|\| t("aiIsTyping")}>` inside `showStandaloneTyping`, and `ChatBubble.tsx` is missing from `[MODIFY]`. Also in `src/app/features/chat/components/hooks/useChatStreamExecution.ts:197-315`, `rollbackPreStream()` (`lines 204-215`, called on `!streamResult.ok` at `line 277`) and `if (!convId && createConversation) return;` (`line 240`) never transition `streamStatus` out of `"streaming"`. | Violates the plan's own invariant (zero nested `role="status"` / `aria-live="polite"` inside streaming bubble) and can leave `ChatStreamStatusAnnouncer` stuck on `"Prompt sent."` or overwrite `"stopped"` with `"error"` on `AbortError`. Add `ChatBubble.tsx` (guarding `role="status"` off while `isStreaming` while checking `ChatBubble.test.tsx:572` for non-streaming regenerate) and specify `"error"` / `"idle"` / `"stopped"` transitions in `useChatStreamExecution.ts` plus `streamStatus: "idle"` / `lastRunOutcome: "idle"` in reset actions. |
|  4  | `DEFECT`         | `[MAJOR]` | `src/app/features/gems/stores/useGemStore.ts:16-18`                             | `[SRC]` Plan `§6.C` sketches `useHasGemEnsureConversationId()` via `useSyncExternalStore` without the 3rd arg (`getServerSnapshot`). `GemManager.tsx:36,41,103` and `PersonaManager.tsx:35,40,104` are `"use client"` components SSR-rendered by Next.js 16 on `/features/gems` and `/features/personas`.                                                                                                                                                                     | React 19 throws `Missing getServerSnapshot, which is required for server-rendered content` during SSR when `getServerSnapshot` is omitted. Explicitly require `useSyncExternalStore(subscribe, getSnapshot, () => false)` and read `getGemEnsureConversationId()` / `getPersonaEnsureConversationId()` with null guard inside `apply*ToConversation`.                                                                                                                                                                                                        |
|  5  | `DEFECT`         | `[MAJOR]` | `src/app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx:183-210`  | `[SRC]` Plan `§6.D` moves `<NovelcrafterStreamingCard />` outside `<div role="log" aria-live="off">` without specifying that it MUST stay inside the single scrollable container (`flex-1 min-h-0 overflow-y-auto`). Also `src/app/features/chat/components/ImageGenPreview.test.tsx:1-65` exists and mocks `useLanguage`, yet is missing from `[MODIFY]` & Step 1 even though `§8` requires testing `t("imageEnhancerMagic")`.                                               | Moving `<NovelcrafterStreamingCard />` outside the scroll container freezes long streaming prose and crowds history cards offscreen; omitting `ImageGenPreview.test.tsx` leaves the `D6-F05` `"Magic"` contract untested. Explicitly nest `<NovelcrafterStreamingCard />` + `<div role="log" aria-live="off">{visibleCards}</div>` inside the scroll wrapper, and add `ImageGenPreview.test.tsx` to `[MODIFY]` & Step 1.                                                                                                                                     |
|  6  | `DEFECT`         | `[MINOR]` | `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx:333`    | `[SRC]` Sidebar is `lg:w-[252px]`; inline row already holds `24px` drag handle + two `p-1.5` (`26px`) edit/delete buttons (`~76px` chrome).                                                                                                                                                                                                                                                                                                                                   | Adding two always-visible `h-6 w-6` (`24px`) Move Up/Down buttons inline leaves `~88px` for chapter title. Consider placing Move Up/Down in the existing `opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-within:opacity-100` action cluster (always visible on mobile/touch, keyboard-focusable on desktop) or a compact secondary row.                                                                                                                                                                                                           |
|  7  | `DEFECT`         | `[MINOR]` | `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx:108-112` | `[SRC]` `handleDragEnd` passes `actGroups ? (targetChapter?.actTitle ?? null) : undefined` to `onReorderChapters`.                                                                                                                                                                                                                                                                                                                                                            | Clarify that chapter Move Up/Down buttons pass `prevChapter.actTitle ?? null` / `nextChapter.actTitle ?? null` only when `actGroups !== null`, and `undefined` otherwise.                                                                                                                                                                                                                                                                                                                                                                                    |
|  8  | `DEFECT`         | `[MINOR]` | `src/app/features/chat/components/ChatControls.tsx:224`                         | `[SRC]` `§6.F` unconditionally sets `pendingRegenerateFocusRef.current = true` on `regenerating: false -> true`, whereas `§10` row 4 restricts it to `activeElement` in `#main-content` or `document.body`. Note `useChatMessageActions.ts:245-286` unmounts `MessageActions` in the same batch as `setRegenerating(true)` and `setIsStreaming(true)`.                                                                                                                        | Reconcile `§6.F` with `§10` row 4 so the executor does not pick the wrong guard; also note mobile `shouldReduce && !controlsVisible` applies `pointer-events-none` on the wrapper.                                                                                                                                                                                                                                                                                                                                                                           |
|  9  | `DEFECT`         | `[MINOR]` | `src/app/features/gems/components/GemManager.test.tsx:88`                       | `[SRC]` `git grep` shows `useGemStore.setState` at lines `88,106,146,194,227,243` and `usePersonaStore.setState` in `PersonaManager.test.tsx:91,109,149,195,227,243`.                                                                                                                                                                                                                                                                                                         | Update the plan's caller references (currently citing only `106,227` / `109,227`) so executor cleans all callback fields across every `setState` call.                                                                                                                                                                                                                                                                                                                                                                                                       |
| 10  | `DEFECT`         | `[MINOR]` | `src/lib/features/novelcrafter/novelcrafterStreamStore.ts:35`                   | `[SRC]` `§6.D` maps Novelcrafter `responding` on first `streamingText` token, without explicitly mapping `streamingThinking.length > 0 && streamingText.length === 0` -> `a11yStreamThinking`. Also `stryker.config.mjs:23-30` excludes `!src/**/*.test.ts` (covers `.property.test.ts` implicitly).                                                                                                                                                                          | Specify the `thinking` milestone trigger for `NovelcrafterStreamAnnouncer` so thinking models do not skip from `Sent` to `Responding`; optionally list `!src/**/*.property.test.ts` explicitly in `stryker.config.mjs` to match `§1`.                                                                                                                                                                                                                                                                                                                        |
| 11  | `RISK_DISMISSED` |   `N/A`   | `tests/architecture/architectureRules.ts:91-117`                                | `[SRC]` `git grep` confirms the 6 importers import only the extracted symbols (`googleDocsResolver.server.ts:20`, `hub/limitsPresenter.ts:9`, `livePromptBuilder.server.ts:8`, `novelcrafter/promptBuilder.ts:4-7`, `novelcrafter/streamRouting.server.ts:9`, `knowledgeUploadHelpers.ts:6-9`). `promptSanitization.ts` has 0 imports.                                                                                                                                        | Zero `AF-03` upward imports, zero `AF-02` `.server` leaks, zero `AF-05` cycles; ratchet `25 -> 19` leaves zero stale edges once `fitness.test.ts:198` is updated (#1).                                                                                                                                                                                                                                                                                                                                                                                       |
| 12  | `RISK_DISMISSED` |   `N/A`   | `src/app/api/admin/users/route.ts:215`                                          | `[SRC]` `git grep -n "export "` confirms only `runtime`, `dynamic`, `GET`, `POST`, `PATCH`, `DELETE` are exported.                                                                                                                                                                                                                                                                                                                                                            | Next.js 16 route export rules are preserved when extracting helpers to `usersRouteHelpers.ts`; both `StoryGuidedWizardCard.tsx` (`815 -> ~695`) and `route.ts` (`552 -> ~365`) drop below advisory caps.                                                                                                                                                                                                                                                                                                                                                     |
| 13  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx:161`     | `[SRC]` Card `<button>` sits inside `<li>` alongside the drag handle `<button>`. `NovelcrafterOutlineBoard.test.tsx:56` matches `/Bến cũ\|Lá thư\|Gió mùa cuối/`.                                                                                                                                                                                                                                                                                                             | Placing Move Up/Down as siblings inside `<li>` prevents `nested-interactive`; `{number}`-based `aria-label` preserves existing regex test.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 14  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/layout/components/MainLayout.tsx:9`                           | `[SRC]` Root `MainLayout` renders `<main id="main">`; `a11y.spec.ts` expands `7 -> 14` routes (`newExpects > oldExpects`).                                                                                                                                                                                                                                                                                                                                                    | All expanded routes satisfy `settle()`'s `main, [role='main']` wait.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 15  | `RISK_DISMISSED` |   `N/A`   | `src/lib/utils/translations/vi.ts:1`                                            | `[CMD]` All `20` new keys have `0` collisions in `vi.ts` and `en.ts`; checked against `.agents/rules/02-bilingual-writing.md`.                                                                                                                                                                                                                                                                                                                                                | Zero `"Vui lòng"`, `"đẩy sang"`, `"nhảy tới"`, `"Mô hình"`; `Model`, `Prompt`, `Gemini` kept verbatim; `Phân cảnh`, `Chương`, `Hồi`, `Suy luận` match canonical glossary.                                                                                                                                                                                                                                                                                                                                                                                    |
| 16  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/chat/components/ComposerSubmitButton.tsx:66-76`               | `[SRC]` `ChatControls.tsx:225` passes `isStreaming={isStreaming \|\| Boolean(isComparing)}`; `isDisabled = !isStreaming && !isReady` is `false` while streaming.                                                                                                                                                                                                                                                                                                              | Stop button stays mounted and enabled during Regenerate; `data-chat-stop-button="true"` target is valid.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 17  | `RISK_DISMISSED` |   `N/A`   | `stryker.config.mjs:23-30`                                                      | `[CMD]` Verified all `13` Stryker targets have co-located `*.test.ts` and all `5` `D5-F06` modules exist without `*.test.ts`.                                                                                                                                                                                                                                                                                                                                                 | No dead globs or duplicate test files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

#### Mental Simulation & Adversarial Summary (`S1`–`S6`)

- **S1 (Build / Type / Route Exports)**: `PASS` with fix #1 (`tests/architecture/fitness.test.ts:198`) and #5 (`ImageGenPreview.test.tsx`). `src/app/api/admin/users/route.ts` exports remain Next.js 16 valid; `tsconfig.strict-core.json` (`noUncheckedIndexedAccess: true`) safe for `personaPromptBuilder.ts`, `uploadErrorHelpers.ts`, `fileSanitization.ts`.
- **S2 (Lifecycle / SSR / Hydration / Streaming)**: `FAIL` -> fix #2 (`finishStreamRun` call sites + abort ordering), #3 (`ChatBubble.tsx:332` + `useChatStreamExecution.ts` error/idle/stopped transitions), #4 (`useSyncExternalStore` missing `getServerSnapshot`), and #5 (`NovelcrafterStreamingCard` scroll wrapper).
- **S3 (DB / Migrations / RLS)**: `N/A` (no SQL/schema/RLS changes).
- **S4 (State / Stores / Test Mocks)**: `PASS` with fix #4 (`gemHandlers`/`personaHandlers` SSR snapshot) and minor #9 (`GemManager.test.tsx` / `PersonaManager.test.tsx` all `setState` lines). `ComposerActiveStrip.test.tsx` compatible; `promptStudioStore.ts` `14` internal `setState` and `useFileUpload.ts` `19` `useFileStore.getState` counts verified.
- **S5 (Security / Layer Boundaries)**: `PASS`. Zero `AF-01..AF-04` violations; `D5-F02` cuts `6` cross-feature edges cleanly (`25 -> 19`) with zero upward imports or `.server` leaks; `usersRouteHelpers.ts` extraction preserves `requireAdminUser`, rate limiting, self-protection, and `bumpAuthVersion`.
- **S6 (Caps / Bilingual / Budgets)**: `PASS` with minor #6 (`NovelcrafterLeftNavigator` `252px` row crowding). `StoryGuidedWizardCard.tsx` (`815 -> ~695`), `admin/users/route.ts` (`552 -> ~365`), `docs/CHANGELOG.md` (`27,729` bytes `< 35,000` bytes). All `20` VI/EN keys comply with `02-bilingual-writing.md`.

[CHANGES_REQUESTED]
