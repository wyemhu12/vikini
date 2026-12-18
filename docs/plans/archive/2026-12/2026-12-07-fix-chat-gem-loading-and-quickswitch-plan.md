# Implementation Plan: Fix Chat GEM Loading Regression, Silent Error Swallowing & Landing QuickSwitch Draft Flow

- **Date**: 2026-12-07
- **Author**: Subagent @planner ([PLANNER_MODEL: gemini-4-argon])
- **Status**: Completed
- **Revision**: 2
- **CRITIC_REQUIRED**: no

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục tiêu (Goal)

Khắc phục dứt điểm 3 nguyên nhân khiến GEM không hoạt động trong chat thường của Vikini:

1. **Sửa lỗi truy vấn cột không tồn tại ở backend (`src/lib/features/gems/gems.ts:198-206`)**: Loại bỏ cột không tồn tại `instruction, instructions` khỏi truy vấn `supabase.from("gems").select(...)` trong `getGemInstructionsForConversation()`, giữ nguyên defense-in-depth kiểm tra `is_premade` / `user_id`, và đọc `gem_versions` theo chế độ fail-closed (`throw DatabaseError` khi `gem_versions` lỗi DB thay vì im lặng trả `""`).
2. **Chấm dứt nuốt lỗi âm thầm ở server & client (`src/app/api/chat-stream/chatStreamCore.ts:505-508`, `src/app/features/chat/components/hooks/useChatStreamReader.ts:53-118`)**: Ghi log lỗi GEM qua `coreLogger.error(...)` trên server, trả mã lỗi an toàn `"GEM_LOAD_FAILED"` trong `gemMeta.error` ở môi trường production (không rò rỉ schema DB), và xử lý SSE `meta` event `type: "gem"` ở client (`logger.error` + `toast.error(t("gemStreamLoadFailed"))` song ngữ VI/EN, không chặn luồng stream).
3. **Sửa luồng chọn GEM/Persona & mở Modal từ Landing (`conversationId === null`)**:
   - Ổn định `draftCoordinator` trong `useChatAttachments.ts` bằng refs kết hợp `onBeforeActivate` (`src/app/features/chat/hooks/useConversationMutations.ts:99-107`), `isUnmountedRef`, `navigationEpochRef`, và generation guard trong `src/lib/features/chat/draftConversation.ts:42-74` để không mất `inFlightPromise` khi `createConversation` đổi reference, không reset nhầm trong cửa sổ `await mutate()`, và không kéo ngược URL (`router.push`) nếu user đã chuyển hội thoại, quay về Home, hoặc unmount.
   - Truyền `ensureConversationId` xuyên suốt `ChatControls` → `ComposerLeadingControls` / `ComposerOptionsSheet` → `GemQuickSwitch` & `PersonaQuickSwitch`, cho phép tự tạo draft conversation (single-flight, chống double-click, chặn tạo draft khi `gemId/personaId === null`) rồi `PATCH /api/conversations` và cập nhật optimistic chip mà vẫn giữ `showLanding === true` ở 0 tin nhắn; tin nhắn đầu tiên dùng lại đúng `selectedConversationId` đã gắn `gem_id`.
   - Truyền `conversationId` vào `openGemModal(conversationId)` / `openPersonaModal(conversationId)` trong QuickSwitch, thêm `onBeforeOpenModal` để `ComposerOptionsSheet` đóng sheet trước khi mở `GemModal`/`PersonaModal` trên Mobile (tránh chồng 2 Radix modal Dialog), đồng thời đăng ký `ensureConversationId` vào `useGemStore` / `usePersonaStore` bằng `useEffect` tách riêng trong `useGemPersonaSync` để `GemManager` / `PersonaManager` (khi `inModal === true` từ Landing) ẩn banner `libraryOpenFromChat` theo `!canApply`, cho phép bấm "Dùng" tạo draft conversation on-demand, parse JSON an toàn, toast song ngữ + `logger.error`, và dọn sạch `setTimeout(..., 300)` khi unmount.
4. **Đồng bộ Living Docs**: Cập nhật `docs/database-schema.md` (sửa bảng `gems`/`gem_versions` khớp `src/types/database.types.ts:278-354`), `docs/contracts.md`, `docs/CHANGELOG.md`, `docs/lessons-learned.md` (`/post-fix`), và `docs/plans/README.md`.

#### Out of Scope (What We're NOT Doing)

- **Không tạo/thay đổi Supabase SQL migration hoặc thay đổi schema PostgreSQL**: Schema thực tế (`gems` lưu metadata, `gem_versions` lưu `instructions`) là đúng thiết kế; chỉ sửa query sai và tài liệu bị lệch.
- **Không refactor kiến trúc CRUD của `/api/gems` hay `/api/admin/gems`**: Đã kiểm tra `src/app/api/gems/route.ts:1-214` và `src/app/api/admin/gems/route.ts:1-295`; các route này chỉ dùng `.select("*")` trên `gems` và đọc `instructions` từ `gem_versions`.
- **Không thay đổi luồng `GemManager` / `PersonaManager` trên trang standalone `/features/gems` và `/features/personas` (`inModal === false`)**: Khi không có `conversationId` trên URL ở trang standalone, thẻ vẫn giữ chế độ xem trước (`canApply === false`) và hiển thị `libraryOpenFromChat`.
- **Không tự tạo draft conversation khi user mới chỉ mở Modal quản lý GEM/Persona**: Chỉ gọi `ensureConversationId()` khi user thực sự chọn/áp dụng một GEM hoặc Persona.
- **Không thay đổi logic `projectId` mặc định của `createConversation` trong `useConversationMutations.ts`**, và không đổi giao diện/layout các chip không liên quan trong composer.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài liệu đã đọc trực tiếp bằng `read_file`

- Governance & Rules: `.agents/rules/00-core.md`, `.agents/rules/01-coding.md`, `.agents/rules/02-quality.md`, `.agents/rules/03-ui.md`, `.agents/rules/04-bilingual.md`, `.agents/rules/05-plan-review.md`, `.agents/agents/reviewer/evidence-bar.md`, `.agents/scripts/plan-scope.js`, `scripts/verify-plan.mjs`, `eslint.config.mjs`.
- Domain Docs: `docs/database-schema.md`, `docs/contracts.md`, `docs/lessons-learned.md`, `docs/CHANGELOG.md`, `docs/plans/README.md`.
- Source & Tests: `src/types/database.types.ts`, `src/lib/features/gems/gems.ts`, `src/lib/features/gems/gems.test.ts`, `src/lib/features/chat/conversations.ts`, `src/lib/features/chat/draftConversation.ts`, `src/lib/features/chat/draftConversation.test.ts`, `src/lib/features/chat/streamProtocol.ts`, `src/lib/features/chat/streamProtocol.test.ts`, `src/lib/features/personas/personas.ts`, `src/app/api/chat-stream/chatStreamCore.ts`, `src/app/api/chat-stream/chatStreamCore.test.ts`, `src/app/api/chat-stream/chatStreamHelpers.ts`, `src/app/api/chat-stream/conversationLoader.ts`, `src/app/api/chat-stream/streaming/{gemini,openai,anthropic,deepseek,strata}-stream.ts`, `src/app/api/gems/route.ts`, `src/app/api/admin/gems/route.ts`, `src/app/api/conversations/route.ts`, `src/app/features/chat/components/{ChatApp,ChatControls,chatControlsProps,ComposerLeadingControls,ComposerOptionsSheet,DashboardView,InputForm}.tsx/.ts`, `src/app/features/chat/components/hooks/{useChatStreamReader,useChatStreamController,useChatStreamExecution,useChatMessageActions,useChatAttachments,useGemPersonaSync,useUrlSync}.ts`, `src/app/features/chat/hooks/{useConversation,useConversationMutations}.ts`, `src/app/features/gems/{stores/useGemStore.ts,components/{GemQuickSwitch,GemModal,GemManager,GemList}.tsx}`, `src/app/features/personas/{stores/usePersonaStore.ts,components/{PersonaQuickSwitch,PersonaModal,PersonaManager,PersonaList}.tsx}`, `src/lib/utils/translations/{vi,en,index}.ts`, `src/lib/config/theme-config.test.ts`.

#### Skills Loaded & Applied

| Skill (`SKILL.md` đã đọc bằng `read_file`)   | Phạm vi áp dụng trong nhiệm vụ                                                                                                                                      | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/skills/vikini-debug/SKILL.md`       | Quy trình chẩn đoán nguyên nhân gốc 6 bước (`/debug`) và ghi bài học `/post-fix`                                                                                    | Xác minh root cause từ `src/types/database.types.ts:313-326` (cột `instruction`/`instructions` không tồn tại trên `gems`), so sánh với `assertGemAccessible()` tại `src/lib/features/chat/conversations.ts:360-377`, và bổ sung bài học `/post-fix` vào `docs/lessons-learned.md` + `docs/CHANGELOG.md`.                                                                                                                                                                                                    |
| `.agents/skills/streaming-patterns/SKILL.md` | Xử lý SSE `event: meta` (`type: "gem"`) giữa server `sendInitialMetaEvents` và client `useChatStreamReader`                                                         | Giữ nguyên wire format `event: meta\ndata: {...}\n\n` từ `src/app/api/chat-stream/streaming/gemini-stream.ts:125-131` (dùng chung cho cả 5 stream engines), mở rộng `ParsedSSEEvent["data"]` và xử lý nhánh `data?.type === "gem"` non-blocking trong `useChatStreamReader.ts`.                                                                                                                                                                                                                             |
| `.agents/skills/api-patterns/SKILL.md`       | Xử lý lỗi an toàn production (`getSafeErrorMessage`) và `AppError` / `DatabaseError` / `ForbiddenError` trong `chatStreamCore.ts` & `gems.ts`                       | Không rò rỉ thông điệp lỗi PostgreSQL/PostgREST xuống SSE `gemMeta.error` khi `NODE_ENV === "production"` (dùng mã an toàn `"GEM_LOAD_FAILED"`), log đầy đủ bằng `coreLogger.error` ở server.                                                                                                                                                                                                                                                                                                               |
| `.agents/skills/add-translation/SKILL.md`    | Thêm chuỗi cảnh báo toast song ngữ mới cho lỗi tải GEM trong luồng chat (`gemStreamLoadFailed`)                                                                     | Thêm đồng thời khóa `gemStreamLoadFailed` vào cả `vi.ts` (`"Không thể tải hướng dẫn của Gem cho tin nhắn này. Hãy thử lại hoặc chọn lại Gem."`) và `en.ts` (`"Failed to load Gem instructions for this message. Try again or reselect the Gem."`) theo STE-lite `[What failed] + [Next step]`, giữ nguyên thuật ngữ `Gem`, đồng bộ `toast.error(t("personaApplyFailed"))` trong `PersonaManager.tsx`, xác nhận parity compile-time qua `src/lib/utils/translations/index.ts:24-33` và `npm run type-check`. |
| `.agents/skills/vikini-investigate/SKILL.md` | Phân tích `/blast-radius` 5 bước (static, dynamic, DI/interface, 3-tier callers, mocked tests) trước khi sửa `src/lib/features/gems/gems.ts` và `streamProtocol.ts` | Xác nhận tất cả callers của `getGemInstructionsForConversation`, `useChatAttachments`, `useGemStore`, `usePersonaStore`, `ComposerOptionsState`, `GemQuickSwitch`, `PersonaQuickSwitch` tương thích ngược 100% (xem mục 3).                                                                                                                                                                                                                                                                                 |

---

### 3. Assumptions, Blast-Radius Analysis & Cross-Task Dependencies

#### Assumptions (kèm bằng chứng `[SRC]`)

1. **Schema thực tế của bảng `gems` và `gem_versions`**: Bảng `gems` chỉ gồm 11 cột `color, created_at, deleted_at, description, icon, id, is_premade, name, slug, updated_at, user_id` (`src/types/database.types.ts:313-326`); trường `instructions` nằm duy nhất ở bảng `gem_versions` (`src/types/database.types.ts:278-286`). Hàm `assertGemAccessible()` trong `src/lib/features/chat/conversations.ts:365-369` đã xác nhận mẫu truy vấn đúng: `.select("id, user_id, is_premade")`.
2. **Tất cả 5 AI stream engines dùng chung `sendInitialMetaEvents`**: `src/app/api/chat-stream/streaming/gemini-stream.ts:125-131` phát `event: meta` với `{ type: "gem", gemId, hasSystemInstruction, systemInstructionChars, error }`, và 4 engine còn lại đều import trực tiếp `sendInitialMetaEvents` (`src/app/api/chat-stream/streaming/openai-stream.ts:12`, `src/app/api/chat-stream/streaming/anthropic-stream.ts:8`, `src/app/api/chat-stream/streaming/deepseek-stream.ts:7`, `src/app/api/chat-stream/streaming/strata-stream.ts:28`). Do đó chỉ cần cập nhật `chatStreamCore.ts` để thống nhất cho mọi provider.
3. **Landing state giữ nguyên sau khi tạo draft conversation**: `src/app/features/chat/components/ChatApp.tsx:210-211` tính `showLanding = !isRemixMode && !showProjectView && (!selectedConversationId || renderedMessages.length === 0)`. Khi `ensureConversationId()` tạo conversation mới (0 tin nhắn) và gọi `setSelectedConversationIdAndUrl(conv.id)`, `renderedMessages.length` vẫn bằng `0` nên UI giữ nguyên chế độ Landing; khi gửi tin nhắn đầu tiên, `src/app/features/chat/components/hooks/useChatStreamExecution.ts:139-142` tái sử dụng trực tiếp `selectedConversationId` đã gắn `gem_id`, và `src/app/api/chat-stream/conversationLoader.ts:61-64` vẫn đặt `shouldGenerateTitle = true` vì `title === "New Chat"`.
4. **Cửa sổ bất đồng bộ giữa `setActiveId` và `await mutate()` trong `useConversationMutations.ts` + `useChatAttachments.ts`**: `src/app/features/chat/hooks/useConversationMutations.ts:71-126` đưa `creatingConversation` vào dependency array của `createConversation` (dòng 117), đồng thời tại dòng 99-107 gọi `options.onBeforeActivate?.(conv.id)` → `setActiveId(conv.id)` → `await mutate()` → `return conv`. Nếu `useChatAttachments.ts` đặt `createConversation` trong `useMemo` hoặc chạy `draftCoordinator.reset()` ngay khi `selectedConversationId` đổi từ `null` sang `conv.id` trong lúc `await mutate()` đang bay, `inFlightPromise` sẽ bị ngắt và nếu user chuyển hội thoại/unmount giữa chừng, callback hoàn tất sau sẽ gọi `setSelectedConversationIdAndUrl(conv.id)` kéo ngược URL hoặc ghi stale `createdId` trong `src/lib/features/chat/draftConversation.ts:56`. Cần phối hợp `onBeforeActivate` (`src/lib/features/chat/conversationListHelpers.ts:45-52`), `isUnmountedRef`, `navigationEpochRef`, `pendingDraftIdRef` cùng bộ đếm `generation` trong `createDraftCoordinator` (đã xác minh `src/lib/features/files/useFileUpload.ts:205-217` bỏ qua lỗi sau khi `isStale() === true`).
5. **Radix Modal Dialog chồng nhau trên Mobile (`ComposerOptionsSheet` + `GemModal`/`PersonaModal`)**: `src/components/ui/sheet.tsx:8-58` dựng trên Radix `DialogPrimitive.Root` (`modal={true}`, `z-(--z-drawer)`), anh em với `GemModal`/`PersonaModal` trong `src/app/features/layout/components/LazyModals.tsx:41-45` (`z-(--z-modal)`). Tương tự mẫu `handleAttach` tại `src/app/features/chat/components/ComposerOptionsSheet.tsx:186-190`, cần đóng sheet qua `onBeforeOpenModal={() => onOpenChange(false)}` trước khi gọi `openGemModal`/`openPersonaModal`.
6. **Ràng buộc lint & kích thước file tự động**: `eslint.config.mjs:32-33,71,74,126-128,142` cấm `any`, floating promises, thiếu `exhaustive-deps`, dead/legacy/raw Tailwind colors và `uppercase`. `src/lib/config/theme-config.test.ts:453-460,510-520` (`TC-13`, `TC-14`) khóa mọi hook `use*.ts(x)` trong `src/app/` tối đa `350` dòng và cấm `use*Store()` không có selector.

#### Blast-Radius Analysis (Mode 4 `/blast-radius`)

| Symbol / Module thay đổi                                                                 | Caller                                                                                                    | `file:line`                                                                                                                                                                                                                                                                                                                                                            | Tầng (1/2/3) | Cách tham chiếu | Usage Pattern                                            | Compatible?                                                                                                                                                                                    |
| :--------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- | :-------------- | :------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getGemInstructionsForConversation` (`src/lib/features/gems/gems.ts:162`)                | `chatStreamCore.ts` (`buildSystemPrompt`)                                                                 | `src/app/api/chat-stream/chatStreamCore.ts:39,478`                                                                                                                                                                                                                                                                                                                     | `1`          | `static import` | `Promise.all` gọi với `(userId, conversationId, gemId)`  | `Yes` — giữ nguyên chữ ký; trả instructions thật hoặc reject `DatabaseError`/`ForbiddenError` vào nhánh `.catch()` tại dòng 480                                                                |
| `getGemInstructionsForConversation` (`src/lib/features/gems/gems.ts:162`)                | `POST /api/chat-stream`                                                                                   | `src/app/api/chat-stream/route.test.ts:22-24` (`route.ts`)                                                                                                                                                                                                                                                                                                             | `2`          | `static import` | Route gọi `handleChatStreamCore`                         | `Yes` — không đổi contract HTTP/SSE                                                                                                                                                            |
| `getGemInstructionsForConversation` (`src/lib/features/gems/gems.ts:162`)                | `chatStreamCore.test.ts`                                                                                  | `src/app/api/chat-stream/chatStreamCore.test.ts:73-75`                                                                                                                                                                                                                                                                                                                 | `1`          | `mock`          | `vi.mock("@/lib/features/gems/gems")`                    | `Yes` — cập nhật thêm test cases reject & log                                                                                                                                                  |
| `getGemInstructionsForConversation` (`src/lib/features/gems/gems.ts:162`)                | `gems.test.ts`                                                                                            | `src/lib/features/gems/gems.test.ts:21,184-286`                                                                                                                                                                                                                                                                                                                        | `1`          | `static import` | Unit tests trực tiếp với `mockFrom`                      | `Yes` — mở rộng assertion `.select(...)` & fail-closed                                                                                                                                         |
| `ParsedSSEEvent` (`src/lib/features/chat/streamProtocol.ts:37`)                          | `useChatStreamReader.ts`                                                                                  | `src/app/features/chat/components/hooks/useChatStreamReader.ts:8`                                                                                                                                                                                                                                                                                                      | `1`          | `static import` | Type annotation cho `handleStreamMetaEvent`              | `Yes` — chỉ thêm optional fields                                                                                                                                                               |
| `createDraftCoordinator` (`src/lib/features/chat/draftConversation.ts:42`)               | `useChatAttachments.ts`, `draftConversation.test.ts`                                                      | `src/app/features/chat/components/hooks/useChatAttachments.ts:5,29`, `src/lib/features/chat/draftConversation.test.ts:2`                                                                                                                                                                                                                                               | `1`          | `static import` | Single-flight coordinator kèm `reset()`                  | `Yes` — thêm internal `generation` counter, giữ nguyên public API                                                                                                                              |
| `useChatAttachments` (`src/app/features/chat/components/hooks/useChatAttachments.ts:18`) | `ChatApp.tsx` & `chatControlsProps.ts`                                                                    | `src/app/features/chat/components/ChatApp.tsx:109`, `src/app/features/chat/components/chatControlsProps.ts:8,69`                                                                                                                                                                                                                                                       | `1`          | `static import` | Truyền `attachments.ensureConversationId` xuống composer | `Yes` — return shape không đổi; `createConversation` nhận thêm optional `onBeforeActivate` vốn đã có trong `CreateConversationOptions` (`src/lib/features/chat/conversationListHelpers.ts:50`) |
| `useGemStore` / `usePersonaStore`                                                        | `LazyModals`, `useGemPersonaSync`, `GemQuickSwitch`, `GemManager`, `PersonaQuickSwitch`, `PersonaManager` | `src/app/features/layout/components/LazyModals.tsx:5-6`, `src/app/features/chat/components/hooks/useGemPersonaSync.ts:5-6`, `src/app/features/gems/components/GemQuickSwitch.tsx:5`, `src/app/features/gems/components/GemManager.tsx:8`, `src/app/features/personas/components/PersonaQuickSwitch.tsx:5`, `src/app/features/personas/components/PersonaManager.tsx:9` | `1`          | `static import` | Scoped Zustand selectors                                 | `Yes` — chỉ bổ sung optional state/action `ensureConversationId`                                                                                                                               |
| `ComposerOptionsState` (`src/app/features/chat/components/ComposerOptionsSheet.tsx:29`)  | `ComposerLeadingControls.tsx`, `ComposerLeadingControls.test.tsx`, `ComposerOptionsSheet.test.tsx`        | `src/app/features/chat/components/ComposerLeadingControls.tsx:22,28`, `src/app/features/chat/components/ComposerLeadingControls.test.tsx:6`, `src/app/features/chat/components/ComposerOptionsSheet.test.tsx:5`                                                                                                                                                        | `1`          | `qua interface` | `extends ComposerOptionsState`                           | `Yes` — `ensureConversationId?` là optional                                                                                                                                                    |
| `GemQuickSwitch` / `PersonaQuickSwitch`                                                  | `ComposerLeadingControls.tsx`, `ComposerOptionsSheet.tsx`, `*.test.tsx`                                   | `src/app/features/chat/components/ComposerLeadingControls.tsx:158-159`, `src/app/features/chat/components/ComposerOptionsSheet.tsx:233-244`, `src/app/features/gems/components/GemQuickSwitch.test.tsx:5`, `src/app/features/personas/components/PersonaQuickSwitch.test.tsx:5`                                                                                        | `1`          | `static import` | Render trong desktop toolbar & mobile bottom sheet       | `Yes` — `ensureConversationId?` và `onBeforeOpenModal?` đều là optional                                                                                                                        |

- **Co-Located Tests Affected**:
  - Cập nhật: `src/lib/features/gems/gems.test.ts`, `src/app/api/chat-stream/chatStreamCore.test.ts`, `src/lib/features/chat/streamProtocol.test.ts`, `src/lib/features/chat/draftConversation.test.ts`, `src/app/features/chat/components/hooks/useChatStreamController.test.ts`, `src/app/features/gems/components/GemQuickSwitch.test.tsx`, `src/app/features/personas/components/PersonaQuickSwitch.test.tsx`, `src/app/features/chat/components/ComposerLeadingControls.test.tsx`, `src/app/features/chat/components/ComposerOptionsSheet.test.tsx`.
  - Tạo mới: `src/app/features/chat/components/hooks/useChatAttachments.test.ts`, `src/app/features/chat/components/hooks/useGemPersonaSync.test.ts`, `src/app/features/gems/components/GemManager.test.tsx`, `src/app/features/personas/components/PersonaManager.test.tsx`.
  - Re-run xác nhận không hồi quy: `src/app/api/gems/route.test.ts`, `src/app/api/chat-stream/route.test.ts`, `src/app/features/chat/components/ChatControls.test.tsx`, `src/lib/config/theme-config.test.ts`.

#### Cross-Task Dependencies

- Không phụ thuộc PR/migration ngoài nào. Toàn bộ chuỗi sửa lỗi khép kín trong 1 PR duy nhất.

---

### 4. Bảng Verified Versions

| Package / Runtime       | Phiên bản trong repo (`[SRC]`) | Trạng thái xác minh 2026 (`[URL]` / `[SRC]`)                                                                                                                                                 | Ghi chú tương thích cho task                                                                                            |
| :---------------------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| `@supabase/supabase-js` | `^2.89.0` (`package.json:52`)  | Verified 2026 — PostgREST trả `code: "42703"` (`undefined_column`, HTTP 400) khi `.select(...)` chứa cột không tồn tại ([Supabase Error Docs](https://supabase.com/docs/guides/api)) `[URL]` | Xác nhận trực tiếp cơ chế gây lỗi của `.select("id, user_id, is_premade, instruction, instructions")` trên bảng `gems`. |
| `next`                  | `^16.4.0` (`package.json:64`)  | Verified 2026 (`package.json:64`, `AGENTS.md`) `[SRC]`                                                                                                                                       | App Router API routes & Client Components không thay đổi route structure.                                               |
| `react` / `react-dom`   | `^19.2.3` (`package.json:69`)  | Verified 2026 ([React 19 / Zustand 5 Compatibility](https://zustand.docs.pmnd.rs/)) `[URL]`                                                                                                  | Dùng `useEffect` đồng bộ refs trong `useChatAttachments` thay vì mutate ref trong render body.                          |
| `zustand`               | `^5.0.9` (`package.json:81`)   | Verified 2026 — v5.x tương thích React 19, bỏ default export, dùng scoped selector ([Zustand v5 Docs](https://zustand.docs.pmnd.rs/)) `[URL]`                                                | Mọi lời gọi `useGemStore` / `usePersonaStore` bắt buộc truyền selector đơn (`TC-14` `PERF-03`).                         |
| `tailwindcss`           | `^4.1.18` (`package.json:114`) | Verified 2026 (`package.json:114`, `.agents/rules/03-ui.md:34-39`) `[SRC]`                                                                                                                   | Dùng token `focus-visible:ring-(--ring)`, `bg-(--raised)`, `text-(--text)` — không dùng dead shadcn tokens.             |
| `vitest`                | `^4.1.12` (`package.json:118`) | Verified 2026 (`package.json:118`) `[SRC]`                                                                                                                                                   | Chạy unit/component tests co-located qua `npx vitest run <paths>`.                                                      |
| `@playwright/test`      | `^1.62.1` (`package.json:87`)  | Verified 2026 (`package.json:87`, `.agents/rules/03-ui.md:121-128`) `[SRC]`                                                                                                                  | Chạy Visual QA qua `node scripts/visual-qa-runner.mjs --script <path>` chống treo Windows.                              |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Backend & Shared Logic

- [MODIFY] `src/lib/features/gems/gems.ts` — Sửa `.select("id, user_id, is_premade")` trong `getGemInstructionsForConversation()`, bỏ fallback cột không tồn tại trên bảng `gems`, và đọc `gem_versions` fail-closed (`throw DatabaseError` khi lỗi DB).
- [MODIFY] `src/lib/features/gems/gems.test.ts` — Bổ sung assertions xác minh cột `.select(...)` của bảng `gems` không chứa `instruction`/`instructions`, test fail-closed khi `gems` hoặc `gem_versions` lỗi DB, và test gem thuộc user chưa có version trả `""`.
- [MODIFY] `src/app/api/chat-stream/chatStreamCore.ts` — Log lỗi load GEM bằng `coreLogger.error(...)` với `unknown` narrowing trong `buildSystemPrompt()`, và sanitize `gemLoadError` thành `"GEM_LOAD_FAILED"` ở production (non-empty ở mọi môi trường).
- [MODIFY] `src/app/api/chat-stream/chatStreamCore.test.ts` — Bổ sung tests cho cả nhánh GEM load thành công (bọc `<task_instructions>`) và nhánh GEM reject (`coreLogger.error` được gọi, `gemMeta.error` non-empty & được sanitize trong production, stream vẫn trả `200`).
- [MODIFY] `src/lib/features/chat/streamProtocol.ts` — Bổ sung optional fields `gemId?: string | null`, `hasSystemInstruction?: boolean`, `systemInstructionChars?: number` vào `ParsedSSEEvent["data"]`.
- [MODIFY] `src/lib/features/chat/streamProtocol.test.ts` — Thêm test parse SSE `meta` event `type: "gem"` có và không có `error`.
- [MODIFY] `src/lib/features/chat/draftConversation.ts` — Thêm bộ đếm `generation` trong `createDraftCoordinator` để `reset()` giữa chừng khi `inFlightPromise` đang bay ngăn promise cũ ghi stale `createdId`, ngăn gọi `onConversationCreated`, và ngăn `finally` xóa nhầm `inFlightPromise` của cycle mới.
- [MODIFY] `src/lib/features/chat/draftConversation.test.ts` — Thêm test cho `reset()` giữa chừng khi `createConversation` đang pending (không cache stale `createdId` và không phá single-flight của cycle tiếp theo).

#### Client Streaming, Draft Coordinator & Stores

- [MODIFY] `src/app/features/chat/components/hooks/useChatStreamReader.ts` — Thêm `import { logger } from "@/lib/utils/logger";` và xử lý `data?.type === "gem"` khi `data.error` có nội dung không rỗng: gọi `logger.error(...)` và `toast.error(t("gemStreamLoadFailed"))` (non-blocking, thêm `t` vào `useCallback` deps).
- [MODIFY] `src/app/features/chat/components/hooks/useChatStreamController.test.ts` — Thêm test nhận SSE `meta` `type: "gem"` có lỗi (`toast.error` + `logger.error` được gọi, stream vẫn hoàn tất) và không lỗi (không gọi toast/log).
- [MODIFY] `src/app/features/chat/components/hooks/useChatAttachments.ts` — Ổn định `draftCoordinator` qua `useMemo(..., [])` kết hợp `onBeforeActivate`, `isUnmountedRef`, `navigationEpochRef`, `pendingDraftIdRef` và refs đồng bộ trong `useEffect`; trả ngay `selectedConversationIdRef.current` nếu hội thoại đã tồn tại; không reset giữa chừng khi `setActiveId(conv.id)` đang đợi `mutate()`; hủy bằng `AbortError` và không gọi `setSelectedConversationIdAndUrl` nếu user chuyển hội thoại, quay Home, hoặc unmount trong lúc chờ.
- [NEW] `src/app/features/chat/components/hooks/useChatAttachments.test.ts` — Unit tests cho `useChatAttachments`: single-flight giữ nguyên khi `createConversation` đổi reference lúc đang tạo và trong cửa sổ `setActiveId` → `await mutate()`; trả ngay `selectedConversationId` khi đã có ID; hủy an toàn (không gọi `setSelectedConversationIdAndUrl`, không cache stale ID) khi user chuyển sang hội thoại khác, quay về `null`, hoặc unmount giữa chừng.
- [MODIFY] `src/app/features/gems/stores/useGemStore.ts` — Thêm `ensureConversationId: (() => Promise<string>) | null` và `setEnsureConversationId` action.
- [MODIFY] `src/app/features/personas/stores/usePersonaStore.ts` — Thêm `ensureConversationId: (() => Promise<string>) | null` và `setEnsureConversationId` action.
- [MODIFY] `src/app/features/chat/components/hooks/useGemPersonaSync.ts` — Nhận optional `ensureConversationId?: () => Promise<string>` và đồng bộ/dọn sạch về `null` trên `useGemStore` & `usePersonaStore` trong `useEffect` tách riêng khỏi `setOnGemApplied`/`setOnPersonaApplied`.
- [NEW] `src/app/features/chat/components/hooks/useGemPersonaSync.test.ts` — Unit tests & Negative Probe (`NP-06`) kiểm chứng đăng ký `ensureConversationId` trên cả 2 stores khi mount, giữ `null` khi không truyền, không reset thừa khi `refreshConversations` thay đổi, và xóa sạch về `null` trên cả `useGemStore` lẫn `usePersonaStore` khi unmount.

#### Client UI Components & Component Tests

- [MODIFY] `src/app/features/chat/components/ChatApp.tsx` — Truyền `ensureConversationId: attachments.ensureConversationId` vào `useGemPersonaSync(...)`.
- [MODIFY] `src/app/features/chat/components/ChatControls.tsx` — Truyền `ensureConversationId={ensureConversationId}` xuống `<ComposerLeadingControls />`.
- [MODIFY] `src/app/features/chat/components/ComposerOptionsSheet.tsx` — Thêm `ensureConversationId?: () => Promise<string>` vào `ComposerOptionsState`, truyền `ensureConversationId={props.ensureConversationId}` và `onBeforeOpenModal={() => onOpenChange(false)}` xuống `<GemQuickSwitch />` và `<PersonaQuickSwitch />` để đóng sheet trước khi mở `GemModal`/`PersonaModal` (tránh chồng 2 Radix modal Dialog trên Mobile).
- [MODIFY] `src/app/features/chat/components/ComposerLeadingControls.tsx` — Truyền `ensureConversationId={props.ensureConversationId}` xuống `<GemQuickSwitch />` và `<PersonaQuickSwitch />`.
- [MODIFY] `src/app/features/chat/components/ComposerLeadingControls.test.tsx` — Xác minh `ensureConversationId` được forward đúng xuống `GemQuickSwitch`, `PersonaQuickSwitch`, và `ComposerOptionsSheet`.
- [MODIFY] `src/app/features/chat/components/ComposerOptionsSheet.test.tsx` — Xác minh `ensureConversationId` và `onBeforeOpenModal` được forward xuống `GemQuickSwitch` và `PersonaQuickSwitch`, và gọi `onBeforeOpenModal` đóng sheet qua `onOpenChange(false)`.
- [MODIFY] `src/app/features/gems/components/GemQuickSwitch.tsx` — Nhận `ensureConversationId` và `onBeforeOpenModal`, tạo draft conversation khi `conversationId === null` (chặn tạo draft nếu `gemId === null`) kèm `isApplyingRef` + `isApplying` double-click guard và `isMountedRef` guard, bỏ qua `AbortError` khi user điều hướng/unmount, disable item buttons khi đang apply, bổ sung `focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none`, log + `toast.error` khi thiếu cả `conversationId` lẫn `ensureConversationId`, và gọi `onBeforeOpenModal?.()` trước `openGemModal(conversationId)`.
- [MODIFY] `src/app/features/gems/components/GemQuickSwitch.test.tsx` — Bổ sung tests cho Landing (`conversationId={null}` + `ensureConversationId`), double-click guard, guard `gemId === null` không tạo draft rác, lỗi tạo draft, bỏ qua `AbortError`, thiếu `ensureConversationId`, và thứ tự `onBeforeOpenModal` → `openGemModal(conversationId)`.
- [MODIFY] `src/app/features/personas/components/PersonaQuickSwitch.tsx` — Đồng bộ đầy đủ với `GemQuickSwitch.tsx`: nhận `ensureConversationId` và `onBeforeOpenModal`, `isApplyingRef` + `isApplying` + `isMountedRef` guard, chặn tạo draft khi `personaId === null`, không silent-return khi thiếu context, và gọi `onBeforeOpenModal?.()` trước `openPersonaModal(conversationId)`.
- [MODIFY] `src/app/features/personas/components/PersonaQuickSwitch.test.tsx` — Bổ sung tests tương đương `GemQuickSwitch.test.tsx`.
- [MODIFY] `src/app/features/gems/components/GemManager.tsx` — Thêm `import { logger } from "@/lib/utils/logger";`, đọc `ensureConversationId` từ `useGemStore`, bật `canApply = Boolean(conversationId || (inModal && ensureConversationId))`, đổi điều kiện ẩn banner `libraryOpenFromChat` sang `{!canApply && ...}`, resolve draft conversation on-demand khi bấm Dùng ở Landing modal (chặn tạo draft nếu `gemId === null`), bọc safe JSON parsing cho `PATCH /api/conversations`, thêm `isApplyingRef` + `isMountedRef` + `closeTimerRef` (`clearTimeout` khi unmount), và dùng `logger.error` + `toast.error(t("gemApplyFailed"))` (bỏ qua `AbortError`).
- [NEW] `src/app/features/gems/components/GemManager.test.tsx` — Tests cho `GemManager`: `inModal={true}` ở Landing không hiện `libraryOpenFromChat`, gọi `ensureConversationId()` đúng 1 lần khi bấm Dùng (0 lần khi chỉ mở modal), non-JSON HTTP 502 và HTTP 500 đều hiện `toast.error(t("gemApplyFailed"))` + `logger.error`, unmount trước 300ms hủy `setTimeout` không gọi `closeGemModal`, và standalone `inModal={false}` với `conversationId === null` giữ `canApply === false`.
- [MODIFY] `src/app/features/personas/components/PersonaManager.tsx` — Đồng bộ đầy đủ với `GemManager.tsx`: thêm `import { logger } from "@/lib/utils/logger";`, đọc `ensureConversationId` từ `usePersonaStore`, bật `canApply = Boolean(conversationId || (inModal && ensureConversationId))`, đổi điều kiện ẩn banner `libraryOpenFromChat` sang `{!canApply && ...}`, resolve draft conversation on-demand (chặn tạo draft nếu `personaId === null`), bọc safe JSON parsing, thêm `isApplyingRef` + `isMountedRef` + `closeTimerRef` (`clearTimeout` khi unmount), và đổi `toast.error(message)` thô sang `logger.error` + `toast.error(t("personaApplyFailed"))` (bỏ qua `AbortError`).
- [NEW] `src/app/features/personas/components/PersonaManager.test.tsx` — Tests tương đương `GemManager.test.tsx`.

#### Translations & Living Docs

- [MODIFY] `src/lib/utils/translations/vi.ts` — Thêm khóa `gemStreamLoadFailed: "Không thể tải hướng dẫn của Gem cho tin nhắn này. Hãy thử lại hoặc chọn lại Gem."`.
- [MODIFY] `src/lib/utils/translations/en.ts` — Thêm khóa `gemStreamLoadFailed: "Failed to load Gem instructions for this message. Try again or reselect the Gem."` khớp 100% key với `vi.ts`.
- [MODIFY] `docs/database-schema.md` — Sửa sơ đồ ERD (`gems`, `gem_versions`) và mục 2.5/2.6 khớp thực tế `src/types/database.types.ts:278-354` (xóa cột `instructions`, `latest_version` trên `gems`, bổ sung `deleted_at` trên `gems` và `created_by` trên `gem_versions`).
- [MODIFY] `docs/contracts.md` — Ghi rõ quy ước sanitize `error` (`"GEM_LOAD_FAILED"` ở production) và hành vi non-blocking toast của `MetaEventPayload` `type: "gem"`.
- [MODIFY] `docs/CHANGELOG.md` — Ghi nhận bản sửa lỗi GEM loading, SSE observability và Landing QuickSwitch.
- [MODIFY] `docs/lessons-learned.md` — Ghi bài học `/post-fix` theo `.agents/skills/vikini-debug/SKILL.md`.
- [MODIFY] `docs/plans/README.md` — Bổ sung bản kế hoạch vào ma trận trạng thái.

---

### 6. Caller-First Design Sketch

#### 6.1 Backend: `getGemInstructionsForConversation` (`src/lib/features/gems/gems.ts`)

```ts
// Call site (src/app/api/chat-stream/chatStreamCore.ts:478) — giữ nguyên 100% signature:
const prompt = await getGemInstructionsForConversation(userId, conversationId, preloaded?.gemId);

// Core query contract inside getGemInstructionsForConversation():
// 1. Validate conversation ownership if preloadedGemId === undefined
// 2. Query ONLY real columns from `gems` (src/types/database.types.ts:313-326):
const { data: gem, error: gemErr } = await supabase
  .from("gems")
  .select("id, user_id, is_premade")
  .eq("id", gemId)
  .maybeSingle();

if (gemErr) {
  throw new DatabaseError(`getGemInstructionsForConversation gem failed: ${gemErr.message}`);
}
if (!gem) return "";

const gemRow = gem as { id?: string; user_id?: string | null; is_premade?: boolean | null };
if (!gemRow.is_premade && gemRow.user_id !== userId) {
  throw new ForbiddenError("You do not have permission to access this gem");
}

// 3. Fail-closed read from `gem_versions` (src/types/database.types.ts:278-286):
const { data: latestVersion, error: versionErr } = await supabase
  .from("gem_versions")
  .select("version,instructions")
  .eq("gem_id", gemId)
  .order("version", { ascending: false })
  .limit(1)
  .maybeSingle();

if (versionErr) {
  throw new DatabaseError(
    `getGemInstructionsForConversation version failed: ${versionErr.message}`
  );
}
const versionRow = latestVersion as { version?: number; instructions?: string } | null;
return typeof versionRow?.instructions === "string" ? versionRow.instructions : "";
```

#### 6.2 Server Observability & Client SSE Reader (`chatStreamCore.ts` & `useChatStreamReader.ts`)

```ts
// Server (chatStreamCore.ts — inside buildSystemPrompt):
} else {
  const rawGemError =
    gemResult.error instanceof Error
      ? gemResult.error.message
      : String(gemResult.error ?? "Unknown error");
  coreLogger.error(
    `[GEM LOAD FAILED] Conversation ${conversationId} (gemId=${preloaded?.gemId ?? "unknown"}):`,
    rawGemError
  );
  gemLoadError =
    process.env.NODE_ENV === "production"
      ? "GEM_LOAD_FAILED"
      : rawGemError || "GEM_LOAD_FAILED";
}

// Client (src/app/features/chat/components/hooks/useChatStreamReader.ts):
// Add import { logger } from "@/lib/utils/logger"; at top of file, and include `t` in deps
if (data?.type === "gem" && typeof data.error === "string" && data.error.trim().length > 0) {
  logger.error("[ChatStream] Failed to load GEM instructions:", {
    gemId: data.gemId ?? null,
    error: data.error,
  });
  toast.error(t("gemStreamLoadFailed"));
}
```

#### 6.3 Stable Single-Flight `ensureConversationId` (`draftConversation.ts` & `useChatAttachments.ts`)

```ts
// 1. Inside createDraftCoordinator (src/lib/features/chat/draftConversation.ts:42-74):
// Add `let generation = 0;` so `reset()` invalidates any stale in-flight completion.
const myGen = generation;
inFlightPromise = (async () => {
  try {
    const conv = await options.createConversation();
    if (!conv?.id) throw new Error("Failed to create conversation");
    if (myGen === generation) {
      createdId = conv.id;
      options.onConversationCreated?.(conv.id);
    }
    return conv.id;
  } finally {
    if (myGen === generation) inFlightPromise = null;
  }
})();
// reset(): generation += 1; createdId = null; inFlightPromise = null;

// 2. Inside useChatAttachments() (src/app/features/chat/components/hooks/useChatAttachments.ts):
const isUnmountedRef = useRef(false);
const navigationEpochRef = useRef(0);
const pendingDraftIdRef = useRef<string | null>(null);
const selectedConversationIdRef = useRef(selectedConversationId);
const landingModelRef = useRef(landingModel);
const createConversationRef = useRef(createConversation);
const setSelectedConversationIdAndUrlRef = useRef(setSelectedConversationIdAndUrl);

useEffect(() => {
  landingModelRef.current = landingModel;
  createConversationRef.current = createConversation;
  setSelectedConversationIdAndUrlRef.current = setSelectedConversationIdAndUrl;
}, [landingModel, createConversation, setSelectedConversationIdAndUrl]);

const draftCoordinator = useMemo(
  () =>
    createDraftCoordinator({
      createConversation: async () => {
        const startEpoch = navigationEpochRef.current;
        const conv = await createConversationRef.current({
          model: landingModelRef.current,
          onBeforeActivate: (newId: string) => {
            if (isUnmountedRef.current || navigationEpochRef.current !== startEpoch) return;
            pendingDraftIdRef.current = newId;
            selectedConversationIdRef.current = newId;
          },
        });
        if (!conv?.id) return null;
        if (isUnmountedRef.current || navigationEpochRef.current !== startEpoch) {
          throw new DOMException("Draft creation cancelled by navigation", "AbortError");
        }
        setSelectedConversationIdAndUrlRef.current(conv.id);
        return { id: conv.id };
      },
    }),
  []
);

useEffect(() => {
  isUnmountedRef.current = false;
  return () => {
    isUnmountedRef.current = true;
    navigationEpochRef.current += 1;
    pendingDraftIdRef.current = null;
    draftCoordinator.reset();
  };
}, [draftCoordinator]);

useEffect(() => {
  // Self-promotion `null -> newId` signaled by onBeforeActivate: do NOT reset during `await mutate()`
  if (selectedConversationId && selectedConversationId === pendingDraftIdRef.current) {
    pendingDraftIdRef.current = null;
    selectedConversationIdRef.current = selectedConversationId;
    return;
  }
  navigationEpochRef.current += 1;
  pendingDraftIdRef.current = null;
  selectedConversationIdRef.current = selectedConversationId;
  draftCoordinator.reset();
}, [selectedConversationId, draftCoordinator]);

const ensureConversationId = useCallback(async (): Promise<string> => {
  if (selectedConversationIdRef.current) {
    return selectedConversationIdRef.current;
  }
  return draftCoordinator.ensureConversationId();
}, [draftCoordinator]);
```

#### 6.4 QuickSwitch, Mobile Sheet & Modal Caller Contract

```tsx
// ComposerOptionsSheet.tsx (Mobile: close sheet BEFORE opening GemModal/PersonaModal):
<GemQuickSwitch
  currentGem={props.currentGem}
  conversationId={props.conversationId}
  ensureConversationId={props.ensureConversationId}
  onBeforeOpenModal={() => onOpenChange(false)}
  showPrefix={false}
/>
<PersonaQuickSwitch
  currentPersona={props.currentPersona}
  conversationId={props.conversationId}
  ensureConversationId={props.ensureConversationId}
  onBeforeOpenModal={() => onOpenChange(false)}
  showPrefix={false}
/>

// GemQuickSwitch.tsx "Manage GEMs" button (and PersonaQuickSwitch.tsx equivalent):
onClick={() => {
  setOpen(false);
  onBeforeOpenModal?.();
  openGemModal(conversationId);
}}

// useGemPersonaSync.ts (separate useEffect for ensureConversationId):
useEffect(() => {
  const fn = ensureConversationId ?? null;
  setGemEnsureConversationId(fn);
  setPersonaEnsureConversationId(fn);
  return () => {
    useGemStore.getState().setEnsureConversationId(null);
    usePersonaStore.getState().setEnsureConversationId(null);
  };
}, [ensureConversationId, setGemEnsureConversationId, setPersonaEnsureConversationId]);

// GemManager.tsx & PersonaManager.tsx:
const ensureConversationId = useGemStore((s) => s.ensureConversationId);
const canEnsureDraft = inModal && typeof ensureConversationId === "function";
const canApply = Boolean(conversationId || canEnsureDraft);
// Hide info banner by `!canApply` (NOT `!conversationId`):
// {!canApply && <p className="mb-4 text-sm text-(--muted)">{t("libraryOpenFromChat")}</p>}
// Guard null clear when no conversation exists: if (!targetConversationId && gemId === null) return;
// Safe JSON parse for PATCH response + bilingual toast.error(t("gemApplyFailed")) / t("personaApplyFailed") + logger.error;
// Managed closeTimerRef with clearTimeout in unmount cleanup + isMountedRef check before closeGemModal()/closePersonaModal().
```

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [x] **Bước 1 — Sửa Backend GEM Query & Unit Tests (`gems.ts`, `gems.test.ts`)**:
  - Sửa `getGemInstructionsForConversation()` tại `src/lib/features/gems/gems.ts:198-230` sang `.select("id, user_id, is_premade")`, bỏ dead fallback đọc cột `instruction`/`instructions` trên `gems`, và truy vấn `gem_versions` fail-closed (`throw DatabaseError` khi `versionErr` tồn tại).
  - Cập nhật `src/lib/features/gems/gems.test.ts` khẳng định chính xác cột `.select(...)` của bảng `gems`, thêm test cho own gem, premade gem, foreign private gem (`ForbiddenError` không chạm `gem_versions`), `gems` query lỗi (`DatabaseError`), `gem_versions` query lỗi (`DatabaseError`), và gem chưa có version (`""`).
- [x] **Bước 2 — Sửa Server Logging, Error Sanitization & Client SSE Handling (`chatStreamCore.ts`, `streamProtocol.ts`, `useChatStreamReader.ts`, `vi.ts`, `en.ts`)**:
  - Thêm `coreLogger.error(...)` với `unknown` narrowing và sanitize `gemLoadError` ở production trong `src/app/api/chat-stream/chatStreamCore.ts:495-508`.
  - Bổ sung khóa song ngữ `gemStreamLoadFailed` vào cả `src/lib/utils/translations/vi.ts` (`"Không thể tải hướng dẫn của Gem cho tin nhắn này. Hãy thử lại hoặc chọn lại Gem."`) và `src/lib/utils/translations/en.ts` (`"Failed to load Gem instructions for this message. Try again or reselect the Gem."`).
  - Cập nhật `ParsedSSEEvent["data"]` trong `src/lib/features/chat/streamProtocol.ts:37-66`, thêm `import { logger } from "@/lib/utils/logger";` tại `src/app/features/chat/components/hooks/useChatStreamReader.ts:1-20` và thêm nhánh `data?.type === "gem"` tại `src/app/features/chat/components/hooks/useChatStreamReader.ts:53-137` (`logger.error` + `toast.error(t("gemStreamLoadFailed"))`, non-blocking, kèm `t` trong deps).
  - Cập nhật `chatStreamCore.test.ts`, `streamProtocol.test.ts`, và `useChatStreamController.test.ts`.
- [x] **Bước 3 — Ổn định Draft Coordinator & Kết nối Store/Sync (`draftConversation.ts`, `useChatAttachments.ts`, `useGemStore.ts`, `usePersonaStore.ts`, `useGemPersonaSync.ts`, `ChatApp.tsx`)**:
  - Thêm generation guard vào `createDraftCoordinator()` tại `src/lib/features/chat/draftConversation.ts:42-74` và cập nhật `src/lib/features/chat/draftConversation.test.ts`.
  - Sửa `src/app/features/chat/components/hooks/useChatAttachments.ts` giữ `draftCoordinator` ổn định qua refs, tận dụng `onBeforeActivate` (`src/app/features/chat/hooks/useConversationMutations.ts:99-107`) + `isUnmountedRef` + `navigationEpochRef` + `pendingDraftIdRef` để không reset giữa cửa sổ `await mutate()` và không hijack URL khi user đổi hội thoại / quay Home / unmount.
  - Tạo `src/app/features/chat/components/hooks/useChatAttachments.test.ts`.
  - Bổ sung `ensureConversationId` / `setEnsureConversationId` vào `useGemStore.ts` và `usePersonaStore.ts`; tách riêng `useEffect` đồng bộ `ensureConversationId` trong `useGemPersonaSync.ts`, nối tại `ChatApp.tsx`, và tạo `src/app/features/chat/components/hooks/useGemPersonaSync.test.ts`.
- [x] **Bước 4 — Sửa QuickSwitch, Mobile Sheet & Modal Flow cho Landing (`ChatControls.tsx`, `ComposerLeadingControls.tsx`, `ComposerOptionsSheet.tsx`, `GemQuickSwitch.tsx`, `PersonaQuickSwitch.tsx`, `GemManager.tsx`, `PersonaManager.tsx`)**:
  - Forward `ensureConversationId` qua `ChatControls.tsx` → `ComposerLeadingControls.tsx` & `ComposerOptionsSheet.tsx` → `GemQuickSwitch.tsx` & `PersonaQuickSwitch.tsx`, và truyền `onBeforeOpenModal={() => onOpenChange(false)}` từ `src/app/features/chat/components/ComposerOptionsSheet.tsx:232-245` xuống cả hai QuickSwitch để đóng sheet trước khi mở modal trên Mobile.
  - Cập nhật `GemQuickSwitch.tsx` và `PersonaQuickSwitch.tsx`: resolve `conversationId ?? (await ensureConversationId())` (chặn tạo draft khi `gemId/personaId === null`) kèm `isApplyingRef` + `isApplying` double-click guard, `isMountedRef` guard, bỏ qua `AbortError` khi điều hướng/unmount, focus-visible ring chuẩn `03-ui.md`, log + `toast.error` khi thiếu cả hai, và gọi `onBeforeOpenModal?.()` trước `openGemModal(conversationId)` / `openPersonaModal(conversationId)`.
  - Cập nhật `GemManager.tsx` và `PersonaManager.tsx`: thêm `logger` import, hỗ trợ `canApply` on-demand khi `inModal && ensureConversationId`, đổi điều kiện ẩn banner `libraryOpenFromChat` sang `{!canApply && ...}` (`src/app/features/gems/components/GemManager.tsx:282-284`, `src/app/features/personas/components/PersonaManager.tsx:311-313`), chặn tạo draft khi `gemId/personaId === null`, bọc safe JSON parsing cho `PATCH /api/conversations`, thêm `isApplyingRef` + `isMountedRef` + `closeTimerRef` (`clearTimeout` khi unmount), và đồng bộ `logger.error` + `toast.error(t("gemApplyFailed"))` / `toast.error(t("personaApplyFailed"))`.
  - Cập nhật/tạo mới tests: `ComposerLeadingControls.test.tsx`, `ComposerOptionsSheet.test.tsx`, `GemQuickSwitch.test.tsx`, `PersonaQuickSwitch.test.tsx`, `GemManager.test.tsx`, `PersonaManager.test.tsx`.
- [x] **Bước 5 — Cập nhật Living Docs & Post-Fix Protocol**:
  - Cập nhật `docs/database-schema.md` (sơ đồ ERD và mục 2.5/2.6), `docs/contracts.md`, `docs/CHANGELOG.md`, `docs/lessons-learned.md` (`/post-fix`), và `docs/plans/README.md`.
- [x] **Bước 6 — Prettier, Static Verification & Playwright Visual QA Gate**:
  - Chạy `npx prettier --check` trên toàn bộ file sửa/tạo mới, chạy `npm run type-check; npm run lint; npm run test:run` (bao gồm `theme-config.test.ts` `TC-13`/`TC-14`).
  - Chạy Playwright Visual QA qua `node scripts/visual-qa-runner.mjs --script <scratch-script>` kiểm tra Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light cho trạng thái Landing QuickSwitch popover, active GEM chip, và `GemModal`, rồi dùng `read_file` soi trực tiếp từng ảnh `.png`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| Mã TC       | Phạm vi / Hàm                                                                                          | Input & Trạng thái khởi tạo                                                                                                                                                                                                                                                                                                                                                                       | Output / Hành vi mong đợi (Pass Criteria)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Failure Modes & Boundary Conditions (Fail Criteria)                                                                                                                                                                              |
| :---------- | :----------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-GEM-01` | `getGemInstructionsForConversation` (`gems.ts`)                                                        | `userId="user@example.com"`, `convId="conv-1"`, premade gem hoặc own gem có `gem_versions.instructions="Be concise"`                                                                                                                                                                                                                                                                              | Trả về `"Be concise"`. Truy vấn bảng `gems` gọi `.select(...)` chỉ chứa tập cột `id`, `user_id`, `is_premade` (TUYỆT ĐỐI không chứa `instruction` hoặc `instructions`).                                                                                                                                                                                                                                                                                                                                                         | Fail nếu `.select(...)` chứa cột không tồn tại hoặc trả chuỗi rỗng khi `gem_versions` có nội dung.                                                                                                                               |
| `TC-GEM-02` | `getGemInstructionsForConversation` (`gems.ts`)                                                        | (a) Foreign private gem (`is_premade=false`, `user_id="victim@example.com"`); (b) `gems` trả DB error; (c) `gem_versions` trả DB error; (d) `gem_versions` trả `{ data: null, error: null }`                                                                                                                                                                                                      | (a) Reject `ForbiddenError`, KHÔNG gọi `from("gem_versions")`; (b) Reject `DatabaseError`, KHÔNG gọi `from("gem_versions")`; (c) Reject `DatabaseError` (fail-closed); (d) Trả `""`.                                                                                                                                                                                                                                                                                                                                            | Fail nếu rò rỉ instructions sang tenant khác hoặc nuốt lỗi DB của `gem_versions` trả `""`.                                                                                                                                       |
| `TC-GEM-03` | `handleChatStreamCore` (`chatStreamCore.ts`)                                                           | (a) `getGemInstructionsForConversation` trả `"Act as tutor"`; (b) reject `DatabaseError("column ... does not exist")` ở `NODE_ENV="test"` và `NODE_ENV="production"`; (c) reject `new Error("")`                                                                                                                                                                                                  | (a) `sysPrompt` truyền vào stream engine chứa `<task_instructions>\nAct as tutor\n</task_instructions>`, `gemMeta.error === ""`; (b) & (c) `coreLogger.error` được gọi, HTTP vẫn `200` (non-blocking), `gemMeta.error` là `"GEM_LOAD_FAILED"` ở `production` và non-empty string ở non-prod.                                                                                                                                                                                                                                    | Fail nếu `coreLogger.error` không được gọi, nếu `gemMeta.error` rỗng khi có exception, hoặc rò rỉ raw DB error ở production.                                                                                                     |
| `TC-GEM-04` | `useChatStreamReader` / `useChatStreamController`                                                      | (a) SSE `event: meta` `{"type":"gem","gemId":"g1","hasSystemInstruction":false,"systemInstructionChars":0,"error":"GEM_LOAD_FAILED"}` kèm token `"Hello"`; (b) SSE `meta` `type:"gem"` với `error:""`                                                                                                                                                                                             | (a) Gọi `logger.error` đúng 1 lần và `toast.error` đúng 1 lần với chuỗi dịch thật (`!== "gemStreamLoadFailed"`), `streamError === null`, assistant message vẫn hoàn tất với `"Hello"`; (b) KHÔNG gọi `toast.error` hay `logger.error`.                                                                                                                                                                                                                                                                                          | Fail nếu nuốt lỗi `data.error`, hiển thị raw key `"gemStreamLoadFailed"`, hoặc đánh dấu `hasStreamError` làm hỏng stream.                                                                                                        |
| `TC-GEM-05` | `useChatAttachments` & `createDraftCoordinator`                                                        | (a) `selectedConversationId=null`, `createConversation` gọi `onBeforeActivate("c-new")` → `setActiveId("c-new")` → chờ `mutate()` (đổi function ref giữa chừng), gọi đồng thời 2 lần `ensureConversationId()`; (b) user đổi sang `"c-other"`, quay Home `null`, hoặc unmount trong lúc `mutate()` đang chờ; (c) `selectedConversationId="c-existing"`                                             | (a) `createConversation` gọi đúng `1` lần, không bị `reset()` giữa cửa sổ `mutate()`, cả 2 promise resolve cùng `"c-new"`, `setSelectedConversationIdAndUrl("c-new")` gọi `1` lần; (b) Reject `AbortError`, KHÔNG gọi `setSelectedConversationIdAndUrl("c-new")`, KHÔNG cache stale `"c-new"` ở cycle sau; (c) Trả ngay `"c-existing"`, không gọi `createConversation`.                                                                                                                                                         | Fail nếu gọi `createConversation` 2 lần, kéo ngược URL sau điều hướng/unmount, hoặc `reset()` giữa chừng làm promise cũ ghi đè `createdId`/`inFlightPromise` của cycle mới.                                                      |
| `TC-GEM-06` | `GemQuickSwitch` & `PersonaQuickSwitch` Landing                                                        | (a) `conversationId=null`, `ensureConversationId` trả `"c-draft"`, user chọn Gem/Persona (và bấm double-click nhanh); (b) `ensureConversationId` reject lỗi thường vs `AbortError`; (c) `conversationId=null` và `ensureConversationId=undefined`; (d) bấm "Manage GEMs"/"Manage Personas" khi `conversationId="c1"` và `null` kèm `onBeforeOpenModal`; (e) `conversationId=null` khi gỡ (`null`) | (a) Gọi `ensureConversationId` 1 lần, gửi `PATCH /api/conversations` với `{ id: "c-draft", gemId/personaId }` đúng 1 lần (double-click bị chặn), gọi `triggerGemApplied`/`triggerPersonaApplied`, đóng popover; (b) Lỗi thường gọi `logger.error` + `toast.error`, `AbortError` không toast lỗi oan; (c) gọi `logger.error` + `toast.error`, không gửi `PATCH`; (d) gọi `onBeforeOpenModal()` TRƯỚC `open*Modal(conversationId)`; (e) không gọi `ensureConversationId`.                                                         | Fail nếu silent return, gọi `PATCH` 2 lần khi double-click, tạo draft khi `id === null`, quên gọi `onBeforeOpenModal` / quên truyền `conversationId` vào `open*Modal`, hoặc nút thiếu `type="button"`.                           |
| `TC-GEM-07` | `GemManager` & `PersonaManager` Modal vs Page                                                          | (a) `inModal={true}`, `conversationId=null`, store có `ensureConversationId`: mở modal (chưa bấm Dùng), sau đó bấm Dùng; (b) `inModal={true}`, `PATCH` lỗi HTTP 500 JSON và HTTP 502 non-JSON HTML; (c) `inModal={true}` unmount trong < 300ms sau khi apply thành công; (d) `inModal={false}`, `conversationId=null` (trang standalone)                                                          | (a) Khi mới mở: KHÔNG hiện banner `libraryOpenFromChat`, `ensureConversationId` gọi `0` lần và thẻ hiển thị nút Dùng (`canApply=true`); khi bấm Dùng: gọi `ensureConversationId` 1 lần → `PATCH` → `trigger*Applied`; (b) Cả 500 JSON và 502 non-JSON đều gọi `logger.error` + `toast.error(t("gemApplyFailed"))` / `toast.error(t("personaApplyFailed"))` (song ngữ); (c) Timer bị `clearTimeout`, `close*Modal` KHÔNG bị gọi sau unmount; (d) `canApply=false`, hiện `libraryOpenFromChat`, không gọi `ensureConversationId`. | Fail nếu hiện banner `libraryOpenFromChat` ở Landing modal, tạo conversation rác lúc mới mở hoặc lúc `clearGem(null)`, crash `SyntaxError` khi non-JSON 502, toast chuỗi tiếng Anh thô, hoặc rò rỉ timer đóng modal sau unmount. |
| `TC-GEM-08` | Prop Forwarding (`ComposerLeadingControls`, `ComposerOptionsSheet`) & Store Sync (`useGemPersonaSync`) | (a) Render `ComposerLeadingControls` & `ComposerOptionsSheet` với `conversationId={null}`, `ensureConversationId={fn}`, `onOpenChange`; (b) Mount, rerender đổi `refreshConversations`, rồi unmount `useGemPersonaSync`                                                                                                                                                                           | (a) Desktop toolbar & mobile sheet forward `ensureConversationId={fn}` xuống `GemQuickSwitch` & `PersonaQuickSwitch`; mobile sheet truyền `onBeforeOpenModal` gọi `onOpenChange(false)`; (b) `useGemPersonaSync` ghi `fn` vào cả `useGemStore` & `usePersonaStore`, giữ nguyên khi `refreshConversations` đổi ref, và xóa về `null` trên cả 2 stores khi unmount (`NP-06`).                                                                                                                                                     | Fail nếu mobile sheet không đóng trước khi mở modal, đánh rơi `ensureConversationId`, hoặc `useGemPersonaSync` để lại stale closure sau unmount.                                                                                 |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Danh sách file test co-located

- `src/lib/features/gems/gems.test.ts` (mở rộng `TC-GEM-01`, `TC-GEM-02`)
- `src/app/api/chat-stream/chatStreamCore.test.ts` (mở rộng `TC-GEM-03`)
- `src/lib/features/chat/streamProtocol.test.ts` (mở rộng parse `meta` `type: "gem"`)
- `src/lib/features/chat/draftConversation.test.ts` (mở rộng generation guard cho `TC-GEM-05`)
- `src/app/features/chat/components/hooks/useChatStreamController.test.ts` (mở rộng `TC-GEM-04`)
- `src/app/features/chat/components/hooks/useChatAttachments.test.ts` (file test mới, `TC-GEM-05`)
- `src/app/features/chat/components/hooks/useGemPersonaSync.test.ts` (file test mới, `TC-GEM-08`, `NP-06`)
- `src/app/features/gems/components/GemQuickSwitch.test.tsx` (mở rộng `TC-GEM-06`)
- `src/app/features/personas/components/PersonaQuickSwitch.test.tsx` (mở rộng `TC-GEM-06`)
- `src/app/features/gems/components/GemManager.test.tsx` (file test mới, `TC-GEM-07`)
- `src/app/features/personas/components/PersonaManager.test.tsx` (file test mới, `TC-GEM-07`)
- `src/app/features/chat/components/ComposerLeadingControls.test.tsx` (mở rộng `TC-GEM-08`)
- `src/app/features/chat/components/ComposerOptionsSheet.test.tsx` (mở rộng `TC-GEM-08`)

#### 9.2 Lệnh kiểm chứng (Windows PowerShell 5.1 — dùng `;`, cấm `&&`)

```powershell
npx prettier --check src/lib/features/gems/gems.ts src/lib/features/gems/gems.test.ts src/app/api/chat-stream/chatStreamCore.ts src/app/api/chat-stream/chatStreamCore.test.ts src/lib/features/chat/streamProtocol.ts src/lib/features/chat/streamProtocol.test.ts src/lib/features/chat/draftConversation.ts src/lib/features/chat/draftConversation.test.ts src/app/features/chat/components/hooks/useChatStreamReader.ts src/app/features/chat/components/hooks/useChatStreamController.test.ts src/app/features/chat/components/hooks/useChatAttachments.ts src/app/features/chat/components/hooks/useChatAttachments.test.ts src/app/features/gems/stores/useGemStore.ts src/app/features/personas/stores/usePersonaStore.ts src/app/features/chat/components/hooks/useGemPersonaSync.ts src/app/features/chat/components/hooks/useGemPersonaSync.test.ts src/app/features/chat/components/ChatApp.tsx src/app/features/chat/components/ChatControls.tsx src/app/features/chat/components/ComposerLeadingControls.tsx src/app/features/chat/components/ComposerLeadingControls.test.tsx src/app/features/chat/components/ComposerOptionsSheet.tsx src/app/features/chat/components/ComposerOptionsSheet.test.tsx src/app/features/gems/components/GemQuickSwitch.tsx src/app/features/gems/components/GemQuickSwitch.test.tsx src/app/features/personas/components/PersonaQuickSwitch.tsx src/app/features/personas/components/PersonaQuickSwitch.test.tsx src/app/features/gems/components/GemManager.tsx src/app/features/gems/components/GemManager.test.tsx src/app/features/personas/components/PersonaManager.tsx src/app/features/personas/components/PersonaManager.test.tsx src/lib/utils/translations/vi.ts src/lib/utils/translations/en.ts
npm run type-check; npm run lint; npx vitest run src/lib/features/gems/gems.test.ts src/app/api/chat-stream/chatStreamCore.test.ts src/app/api/chat-stream/route.test.ts src/app/api/gems/route.test.ts src/lib/features/chat/streamProtocol.test.ts src/lib/features/chat/draftConversation.test.ts src/app/features/chat/components/hooks/useChatStreamController.test.ts src/app/features/chat/components/hooks/useChatAttachments.test.ts src/app/features/chat/components/hooks/useGemPersonaSync.test.ts src/app/features/gems/components/GemQuickSwitch.test.tsx src/app/features/personas/components/PersonaQuickSwitch.test.tsx src/app/features/gems/components/GemManager.test.tsx src/app/features/personas/components/PersonaManager.test.tsx src/app/features/chat/components/ComposerLeadingControls.test.tsx src/app/features/chat/components/ComposerOptionsSheet.test.tsx src/app/features/chat/components/ChatControls.test.tsx src/lib/config/theme-config.test.ts --reporter=dot
npm run test:run -- --reporter=dot
```

#### 9.3 Wiring Probes (WP) & Negative Probes (NP)

- **WP-01 (Translation Parity Compile Gate)**: `src/lib/utils/translations/index.ts:24-33` thực thi `_AssertTranslationsParity` khi chạy `npm run type-check`, xác minh `gemStreamLoadFailed` khớp giữa `vi.ts` và `en.ts`.
- **WP-02 (Hook Ceiling & Scoped Zustand Gate)**: `npx vitest run src/lib/config/theme-config.test.ts` chạy `TC-13` (mọi hook `use*.ts` trong `src/app/` `<= 350` dòng sau Prettier) và `TC-14` (`0` lời gọi `use*Store()` không selector).
- **WP-03 (ESLint Strict Rules on Target Files)**: `npx eslint --print-config src/app/features/gems/components/GemQuickSwitch.tsx` và `npx eslint . --max-warnings 0` xác nhận `react-hooks/exhaustive-deps`, `@typescript-eslint/no-explicit-any`, `vikini-design/no-legacy-tokens`, `vikini-design/no-uppercase` ở mức `error`.
- **NP-01 (Schema Column Guard — `gems.test.ts`)**: Mock `supabase.from("gems").select` kiểm tra danh sách cột truyền vào; nếu bất kỳ cột nào ngoài `["id", "user_id", "is_premade"]` (như `instruction`, `instructions`) xuất hiện thì mock giả lập PostgREST error `code: "42703"` (`column gems.instruction does not exist`) và test khẳng định `.select` chỉ nhận đúng cột hợp lệ.
- **NP-02 (IDOR & Fail-Closed DB Guard — `gems.test.ts`)**: (a) Foreign private gem (`is_premade=false`, `user_id !== userId`) bị chặn bằng `ForbiddenError` trước khi query `gem_versions`; (b) `gem_versions` trả lỗi DB bị reject bằng `DatabaseError` thay vì im lặng trả `""`.
- **NP-03 (Production Error Leak Guard — `chatStreamCore.test.ts`)**: Khi `NODE_ENV="production"` và `getGemInstructionsForConversation` throw `DatabaseError("column gems.foo does not exist")`, khẳng định `gemMeta.error === "GEM_LOAD_FAILED"` (KHÔNG chứa `"column"` hay `"gems"`), đồng thời `coreLogger.error` vẫn ghi nhận đủ chi tiết trên server.
- **NP-04 (Double-Click, Navigation-Cancel & Missing Context Guard — `GemQuickSwitch.test.tsx`, `PersonaQuickSwitch.test.tsx`, `useChatAttachments.test.ts`, `draftConversation.test.ts`)**: (a) Click liên tiếp 2 lần vào 1 Gem trong khi `ensureConversationId()` đang pending chỉ gọi `ensureConversationId` `1` lần và `PATCH /api/conversations` `1` lần; (b) `conversationId=null` và `ensureConversationId=undefined` không im lặng — gọi `logger.error` + `toast.error`; (c) Chuyển hội thoại / quay Home / unmount trong lúc `await mutate()` đang chạy hủy bằng `AbortError`, không gọi `setSelectedConversationIdAndUrl`, và không để promise cũ ghi đè `createdId` hay `inFlightPromise` của cycle mới.
- **NP-05 (Standalone Page No-Orphan, Non-JSON 502 & Timer Teardown Guard — `GemManager.test.tsx`, `PersonaManager.test.tsx`)**: (a) Ở `inModal={false}` và `conversationId=null`, dù store có `ensureConversationId`, `canApply` vẫn là `false` và không gọi `ensureConversationId()`; (b) Khi `PATCH` trả HTTP `502` HTML không phải JSON, không crash `SyntaxError` và hiển thị `toast.error(t("gemApplyFailed"))` / `toast.error(t("personaApplyFailed"))` + `logger.error`; (c) Unmount modal trước 300ms hủy `closeTimerRef` không gọi `closeGemModal`/`closePersonaModal`.
- **NP-06 (Store Stale-Closure Cleanup Guard — `useGemPersonaSync.test.ts`)**: Unmount `useGemPersonaSync` bắt buộc đặt cả `useGemStore.getState().ensureConversationId` và `usePersonaStore.getState().ensureConversationId` về `null`, và tách `useEffect` đảm bảo không reset khi `refreshConversations` đổi reference.

#### 9.4 Visual QA Gate (Playwright Screenshot Inspection — `.agents/rules/03-ui.md:121-128`)

Vì task chỉnh sửa UI (`GemQuickSwitch.tsx`, `PersonaQuickSwitch.tsx`, `GemManager.tsx`, `PersonaManager.tsx`, `ComposerLeadingControls.tsx`, `ComposerOptionsSheet.tsx`):

1. Tạo script tạm trong thư mục scratch ngoài git (`<artifact-dir>/scratch/visual-qa-gem-quickswitch.mjs`) mock auth/API qua `page.route` (`/api/auth/session`, `/api/conversations`, `/api/gems`, `/api/personas`, `/api/projects`) để màn hình Landing render đầy đủ dữ liệu.
2. Chạy qua anti-hang runner: `node scripts/visual-qa-runner.mjs --script <scratch-script>` (tự quản lý `next dev` với `stdio: "ignore"`, `taskkill /F /T /PID`, và byte-restore `next-env.d.ts`).
3. Chụp `.png` tại **Desktop (`1440×900`)** và **Mobile (`375×812`)** × **Dark** và **Light** cho 3 trạng thái:
   - (a) Landing với `GemQuickSwitch` popover đang mở (trên Mobile mở qua `ComposerOptionsSheet` → chip `Gem`),
   - (b) Landing sau khi chọn 1 Gem (xác minh vẫn ở Landing, chip hiển thị `Gem: <tên>`, focus ring rõ nét),
   - (c) `GemModal` mở từ nút `"Quản lý Gems"` trên Landing (xác minh thẻ hiển thị nút `"Dùng"` thay vì `"Xem trước"` và không hiện cảnh báo `libraryOpenFromChat`).
4. Kiểm tra `document.documentElement.scrollWidth <= window.innerWidth`, kiểm tra bounding box popover nằm trọn trong viewport (`left >= 0 && right <= innerWidth`), chạy `axe-core` cho accessible names, và gọi `read_file` đọc trực tiếp mọi ảnh `.png` để kiểm tra bố cục/tương phản/dịch thuật bằng mắt trước khi hoàn tất.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa (Risk Table & Adversarial Timelines)

#### Bảng Rủi Ro & Technical Controls

| Rủi ro                                                                                                                                   | Mức độ         | Technical Control cụ thể (`[SRC]` / Verification Probe)                                                                                                                                                                                                                                                                                                                                            |
| :--------------------------------------------------------------------------------------------------------------------------------------- | :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rò rỉ thông tin schema PostgreSQL/PostgREST xuống client qua SSE `gemMeta.error`                                                         | **Cao**        | Sanitize `gemLoadError` thành `"GEM_LOAD_FAILED"` khi `process.env.NODE_ENV === "production"` trong `chatStreamCore.ts`, đồng thời log đầy đủ bằng `coreLogger.error` (`NP-03`).                                                                                                                                                                                                                   |
| Tạo 2 conversation trùng, kéo ngược URL, hoặc throw lỗi khi user chọn đồng thời GEM + Persona / chuyển hội thoại trong cửa sổ `mutate()` | **Cao**        | Dùng `onBeforeActivate` (`src/app/features/chat/hooks/useConversationMutations.ts:99-107`) + `isUnmountedRef` + `navigationEpochRef` + `pendingDraftIdRef` trong `useChatAttachments.ts`, thêm `generation` guard trong `createDraftCoordinator` (`src/lib/features/chat/draftConversation.ts:42-74`), kết hợp `isApplyingRef` trong `GemQuickSwitch`/`PersonaQuickSwitch` (`TC-GEM-05`, `NP-04`). |
| Hồi quy IDOR đọc nhầm GEM riêng tư của tenant khác hoặc nuốt lỗi `gem_versions` DB                                                       | **Cao**        | Giữ kiểm tra `!gemRow.is_premade && gemRow.user_id !== userId` trước khi query `gem_versions` (`src/lib/features/gems/gems.ts:216-218`) và throw `DatabaseError` khi `gem_versions` lỗi (`NP-01`, `NP-02`).                                                                                                                                                                                        |
| Tạo conversation "New Chat" rác khi mở Modal, hoặc rò rỉ timer/stale closure khi unmount                                                 | **Trung bình** | Không tạo draft khi mở Modal hay khi `gemId/personaId === null`; chỉ gọi `ensureConversationId()` khi bấm "Dùng" trong `GemManager`/`PersonaManager` (`inModal === true`); hủy `closeTimerRef` khi unmount (`NP-05`); xóa `ensureConversationId` trên cả 2 stores trong cleanup của `useGemPersonaSync` (`NP-06`).                                                                                 |
| Mở rộng hook vượt trần `350` dòng (`TC-13`) hoặc dùng Zustand selector thiếu (`TC-14`)                                                   | **Trung bình** | Kiểm soát số dòng của `useChatStreamReader.ts` (~260L), `useChatAttachments.ts` (~115L), `useGemPersonaSync.ts` (~65L); dùng scoped selectors; chạy `npx prettier --check` và `theme-config.test.ts` (`WP-02`).                                                                                                                                                                                    |
| Mobile `ComposerOptionsSheet` chồng Radix modal Dialog với `GemModal`/`PersonaModal` hoặc đánh rơi `ensureConversationId`                | **Trung bình** | Truyền `ensureConversationId` và `onBeforeOpenModal={() => onOpenChange(false)}` qua `src/app/features/chat/components/ComposerOptionsSheet.tsx:29-48,232-245` (khớp mẫu `handleAttach` tại `src/app/features/chat/components/ComposerOptionsSheet.tsx:186-190`), kiểm chứng bằng `TC-GEM-08` và Playwright Visual QA Mobile `375×812` Dark/Light.                                                 |

#### Adversarial Timelines (4 Trục Đối Kháng — `evidence-bar.md` §4.5.2)

1. **Trục 1 — Đồng thời & Cửa sổ `setActiveId` → `await mutate()` (Concurrent Landing Actions)**:
   - Cơ chế: `generation` guard trong `createDraftCoordinator` (`src/lib/features/chat/draftConversation.ts:42-74`) + `onBeforeActivate` / `navigationEpochRef` / `pendingDraftIdRef` (`src/app/features/chat/components/hooks/useChatAttachments.ts`) + `isApplyingRef` (`GemQuickSwitch.tsx`, `PersonaQuickSwitch.tsx`).
   - `T1`: User ở Landing (`selectedConversationId = null`) bấm chọn Gem A → `ensureConversationId()` khởi chạy `POST /api/conversations` (`setCreatingConversation(true)` làm `createConversation` đổi reference). | `T2`: (a) `POST` trả `"conv-1"`, `onBeforeActivate("conv-1")` ghi `pendingDraftIdRef = "conv-1"` trước `setActiveId("conv-1")` và `await mutate()`; đồng thời user bấm Persona B; (b) Hoặc trong lúc `await mutate()` đang chờ, user click sang `"conv-2"` hoặc quay về Home `null`. | `T3`: Ở (a), `useEffect([selectedConversationId])` nhận diện self-promotion (`selectedConversationId === pendingDraftIdRef.current`) nên không reset `draftCoordinator`; cả Gem A và Persona B cùng nhận `"conv-1"`. Ở (b), `useEffect` tăng `navigationEpochRef`, gọi `draftCoordinator.reset()` (tăng `generation`); khi `await mutate()` cũ resolve, `useChatAttachments` phát hiện `navigationEpochRef !== startEpoch`, bỏ qua `setSelectedConversationIdAndUrl("conv-1")` và ném `AbortError` (không cache stale `createdId`, không xóa `inFlightPromise` mới, không toast lỗi oan).
   - Kết cục: Không trùng conversation, không kéo ngược URL, không hỏng single-flight cycle sau ➔ **An toàn**.

2. **Trục 2 — Khoảng trống Check → Use (TOCTOU giữa PATCH và Chat Stream)**:
   - Cơ chế: Defense-in-depth ownership check ở `assertGemAccessible()` (`src/lib/features/chat/conversations.ts:360-377`) và `getGemInstructionsForConversation()` (`src/lib/features/gems/gems.ts:198-218`).
   - `T1`: Conversation đã gắn `gem_id = G1`. | `T2`: Giữa lúc gắn GEM và lúc gửi tin nhắn, GEM `G1` bị xóa hoặc đổi chủ sở hữu/quyền `is_premade`. | `T3`: Khi `POST /api/chat-stream` chạy, `getGemInstructionsForConversation()` tái kiểm tra `gems` (`id, user_id, is_premade`) từ DB trước khi đọc `gem_versions`: nếu `G1` bị xóa trả `""`; nếu đổi sang private gem của user khác throw `ForbiddenError`, `chatStreamCore.ts` log `coreLogger.error` và gửi `gemMeta.error = "GEM_LOAD_FAILED"` (prod) để client báo toast.
   - Kết cục: Không rò rỉ system prompt trái phép và không nuốt lỗi âm thầm ➔ **An toàn**.

3. **Trục 3 — Thất bại giữa chừng, Unmount, Non-JSON 502 & Mobile Stacked Dialogs**:
   - Cơ chế: `try/finally` trong `createDraftCoordinator` (`src/lib/features/chat/draftConversation.ts:59-61`), safe JSON parsing + `closeTimerRef` (`clearTimeout`) + `isMountedRef` trong `GemManager`/`PersonaManager`, `onBeforeOpenModal` trong `ComposerOptionsSheet`, và cleanup `useEffect` tách riêng trong `useGemPersonaSync.ts`.
   - `T1`: (a) `PATCH /api/conversations` trả HTTP `502` HTML không phải JSON; (b) User bấm Dùng rồi đóng/mở lại `GemModal` trong < 300ms; (c) Trên Mobile `375×812`, user mở `ComposerOptionsSheet` → `GemQuickSwitch` → bấm "Quản lý Gems"; (d) User điều hướng rời `/` sang `/features/gems`. | `T2`: Các tác vụ nền kết thúc hoặc dialog mới mở lên. | `T3`: (a) Safe `try/catch` quanh `res.json()` tránh crash và hiện `toast.error(t("gemApplyFailed"))`/`t("personaApplyFailed")` + `logger.error`; (b) `clearTimeout(closeTimerRef.current)` khi unmount ngăn timer cũ đóng sầm modal mới mở (`NP-05`); (c) `onBeforeOpenModal` đóng sheet trước khi `openGemModal` mở dialog (`TC-GEM-08`); (d) Cleanup `useGemPersonaSync` xóa `ensureConversationId` về `null` trên cả 2 stores (`NP-06`).
   - Kết cục: Không crash JSON, không rò rỉ timer/closure, không chồng 2 Radix modal Dialog ➔ **An toàn**.

4. **Trục 4 — Môi trường Serverless (Stateless App Router Instances)**:
   - Cơ chế: `POST /api/conversations` (`saveConversation` với `pendingCreates` in-memory + DB insert) và `POST /api/chat-stream` đọc trực tiếp trạng thái từ PostgreSQL (`loadOrCreateConversation` + `getGemInstructionsForConversation`).
   - `T1`: Instance A xử lý `POST /api/conversations` + `PATCH /api/conversations` lưu `gem_id` xuống PostgreSQL và gọi `invalidateConversationsCache(userId)` (`src/lib/features/chat/conversations.ts:567`). | `T2`: Tin nhắn đầu tiên `POST /api/chat-stream` định tuyến sang Instance B hoàn toàn mới (cold start, không chia sẻ RAM với Instance A). | `T3`: Instance B gọi `getConversationSafe(conversationId)` đọc thẳng `conversations` từ Supabase PostgreSQL (không phụ thuộc cache in-memory) lấy được `gemId` mới nhất, sau đó `getGemInstructionsForConversation()` đọc thẳng `gems` và `gem_versions` từ PostgreSQL.
   - Kết cục: Hoạt động nhất quán trên mọi serverless instance, không phụ thuộc in-memory state ➔ **An toàn**.

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Kết quả `node scripts/verify-plan.mjs docs/plans/2026-12-07-fix-chat-gem-loading-and-quickswitch-plan.md`: exit code `0`, `[PASS] SECTIONS 7/7`, toàn bộ 76 `LINE_REF` hợp lệ, `[INFO] CRITIC_REQUIRED no`, `[INFO] CRITIC_FLOOR skipped (no audit run)`, `VERIFY_PLAN: PASS (0 failures, 0 warnings)`.
- Kiểm chứng lỗi cũ: `N/A` (Revision 1, chưa có lượt kiểm định trước).

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                                                                                                                                                                                                                         | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | -------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | DEFECT         | [MAJOR] | `src/app/features/chat/hooks/useConversationMutations.ts:99-107`, `src/app/features/chat/components/hooks/useChatAttachments.ts:27-44`, `src/lib/features/chat/draftConversation.ts:50-74`                                                                                                          | [SRC], [ADV] | `createConversation()` trong `useConversationMutations.ts:103-107` gọi `setActiveId(conv.id)` TRƯỚC `await mutate()`, rồi mới trả `conv` sau khi SWR revalidate xong. Thiết kế `useChatAttachments.ts` ở §6.3 chạy `draftCoordinator.reset()` ngay khi `selectedConversationId` đổi (trong lúc `await mutate()` đang bay) và không có `isUnmountedRef` / cycle guard (cũng chưa tận dụng callback `options.onBeforeActivate` tại `useConversationMutations.ts:100`): (a) nếu user chuyển sang hội thoại khác, quay về Landing, hoặc rời trang Chat (unmount) trong lúc `await mutate()` đang chờ, callback vẫn gọi `selectedConversationIdRef.current = conv.id` và `setSelectedConversationIdAndUrlRef.current(conv.id)` (`router.push` tại `useUrlSync.ts:65`) làm kéo ngược user về `conv.id`; (b) `draftConversation.ts:56` ghi `createdId = conv.id` SAU khi `reset()` đã chạy. Cần dùng `onBeforeActivate` + `isUnmountedRef` + cycle guard và bổ sung test cases tương ứng vào `useChatAttachments.test.ts` (`TC-GEM-05`).                                  |
| 2   | DEFECT         | [MAJOR] | `src/app/features/gems/components/GemManager.tsx:66-109`, `src/app/features/gems/components/GemManager.tsx:282-284`, `src/app/features/personas/components/PersonaManager.tsx:68-118`, `src/app/features/personas/components/PersonaManager.tsx:311-313`                                            | [SRC], [ADV] | 4 lỗi thiết kế/teardown bị sót hoặc mâu thuẫn với `TC-GEM-07`: (a) Dòng `GemManager.tsx:282-284` và `PersonaManager.tsx:311-313` vẫn ẩn banner `libraryOpenFromChat` theo `!conversationId` thay vì `!canApply` (chưa khai báo sửa ở §5, §6.4, §7); (b) `PersonaManager.tsx:111-115` không gọi `logger.error` và gọi `toast.error(message)` với chuỗi tiếng Anh thô (vi phạm `.agents/rules/04-bilingual.md` và trái `TC-GEM-07(b)`), đồng thời cả `GemManager.tsx:81` và `PersonaManager.tsx:83` gọi `await res.json()` không bọc bảo vệ khi HTTP 500/502 trả body không phải JSON; (c) Cả hai file dùng `setTimeout(() => close*Modal(), 300)` (`GemManager.tsx:100-102`, `PersonaManager.tsx:108-110`) không `clearTimeout` khi unmount và thiếu `isMountedRef` guard (khi `GemModal.tsx:42-58` đóng dialog, `GemManager` unmount ngay; timer rò rỉ sẽ đóng modal vừa mở lại hoặc gây flaky state ở Vitest); (d) Thiếu guard ngăn `applyGemToConversation(null)` / `applyPersonaToConversation(null)` tạo draft conversation rác nếu `conversationId === null`. |
| 3   | DEFECT         | [MAJOR] | `src/app/features/chat/components/ComposerOptionsSheet.tsx:186-245`, `src/components/ui/sheet.tsx:8-58`, `src/app/features/layout/components/LazyModals.tsx:41-45`                                                                                                                                  | [SRC], [ADV] | `ComposerOptionsSheet` dựng trên Radix `DialogPrimitive.Root` (`sheet.tsx:8`, `z-(--z-drawer) = 60`), còn `GemModal`/`PersonaModal` là Radix `Dialog` anh em tại `LazyModals.tsx:41-45` (`z-(--z-modal) = 70`). Trên Mobile `375×812`, khi user mở sheet → `GemQuickSwitch`/`PersonaQuickSwitch` → bấm "Quản lý Gems"/"Quản lý Personas", sheet không đóng trước như mẫu `handleAttach` (`ComposerOptionsSheet.tsx:186-190`), khiến 2 Radix modal Dialog anh em chồng lên nhau (xung đột FocusScope / `aria-hidden` / `DismissableLayer` và giữ user kẹt lại trong sheet sau khi đóng modal). Cần thêm optional callback `onBeforeOpenModal?: () => void` vào `GemQuickSwitch`/`PersonaQuickSwitch`, truyền `() => onOpenChange(false)` từ `ComposerOptionsSheet.tsx:233-244`, và kiểm chứng trong `ComposerOptionsSheet.test.tsx`.                                                                                                                                                                                                                                |
| 4   | DEFECT         | [MAJOR] | `src/app/features/chat/components/hooks/useGemPersonaSync.ts:15-52`                                                                                                                                                                                                                                 | [SRC]        | Kế hoạch dùng cleanup `useEffect` của `useGemPersonaSync` làm chốt chặn ngăn rò rỉ stale closure `ensureConversationId` sang trang khác (Trục 3 Adversarial Timeline), nhưng §5, §8 và §9.1 không có test co-located (`useGemPersonaSync.test.ts`) làm Negative Probe xác minh hành vi đăng ký khi mount, truyền `null` khi không có callback, và xóa về `null` trên cả `useGemStore` lẫn `usePersonaStore` khi unmount (vi phạm `evidence-bar.md` §4.5.3–4.5.4). Ngoài ra nên tách `useEffect` đồng bộ `ensureConversationId` khỏi `useEffect` của `setOnGemApplied`/`setOnPersonaApplied` để tránh reset thừa khi `refreshConversations` thay đổi.                                                                                                                                                                                                                                                                                                                                                                                                               |
| 5   | DEFECT         | [MINOR] | `src/lib/utils/translations/vi.ts:157-178`, `src/lib/utils/translations/en.ts:1417-1420`                                                                                                                                                                                                            | [SRC]        | Kế hoạch chưa ghi rõ chuỗi dịch dự kiến VI/EN cho khóa mới `gemStreamLoadFailed` để thẩm định trước chuẩn STE-lite `[What failed] + [Next step]` và Fixed Bilingual UI Glossary (`.agents/rules/04-bilingual.md:64-95`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 6   | DEFECT         | [MINOR] | `src/app/features/chat/components/hooks/useChatStreamReader.ts:1-20`                                                                                                                                                                                                                                | [SRC]        | `useChatStreamReader.ts` hiện chỉ import `toast` (`line 16`), chưa import `logger` từ `@/lib/utils/logger`; cần bổ sung rõ vào bước 2 (§7).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 7   | RISK_DISMISSED | N/A     | `src/types/database.types.ts:313-326`, `src/lib/features/gems/gems.ts:525`, `src/app/api/admin/gems/route.ts:276-280`                                                                                                                                                                               | [SRC]        | Rủi ro bỏ sót filter `deleted_at` trên bảng `gems` được bác bỏ: cả `deleteGem()` (`gems.ts:525`) và `DELETE /api/admin/gems` (`admin/gems/route.ts:276-280`) đều dùng hard `.delete()`, và `assertGemAccessible()` (`conversations.ts:365-377`) dùng đúng `.select("id, user_id, is_premade")`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 8   | RISK_DISMISSED | N/A     | `src/lib/features/gems/gems.ts:81-100`, `src/lib/features/gems/gems.ts:487`                                                                                                                                                                                                                         | [SRC]        | Rủi ro `tryGetLatestGemVersion` thành dead code hoặc làm hỏng `updateGem` được bác bỏ: `updateGem()` tại `gems.ts:487` vẫn gọi `tryGetLatestGemVersion(supabase, gemId)`, nên truy vấn fail-closed trực tiếp `gem_versions` trong `getGemInstructionsForConversation()` không gây cảnh báo unused và không ảnh hưởng luồng `updateGem`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 9   | RISK_DISMISSED | N/A     | `src/lib/features/chat/conversationListHelpers.ts:106-144`, `src/app/features/chat/hooks/useConversation.ts:96-98`                                                                                                                                                                                  | [SRC]        | Rủi ro SWR `mutate()` ghi đè optimistic `gem`/`persona` vừa gắn trên Landing được bác bỏ: `mergeConversations()` (`conversationListHelpers.ts:133-138`) spread `...ll` (local) sau `...ex` (remote), nên dữ liệu optimistic được giữ nguyên.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 10  | RISK_DISMISSED | N/A     | `src/app/api/chat-stream/streaming/gemini-stream.ts:125-131`, `src/app/api/chat-stream/streaming/openai-stream.ts:12`, `src/app/api/chat-stream/streaming/anthropic-stream.ts:8`, `src/app/api/chat-stream/streaming/deepseek-stream.ts:7`, `src/app/api/chat-stream/streaming/strata-stream.ts:28` | [SRC]        | Rủi ro 4 provider ngoài Gemini không phát `meta` event `type: "gem"` được bác bỏ: cả 5 stream engine đều import và dùng chung `sendInitialMetaEvents` từ `gemini-stream.ts:125-131`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng   | Chi tiết                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------- | ------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7 mục)         | PASS    | [CMD]        | `node scripts/verify-plan.mjs docs/plans/2026-12-07-fix-chat-gem-loading-and-quickswitch-plan.md` trả exit 0 (`SECTIONS 7/7`, 76 `LINE_REF` PASS, `CRITIC_REQUIRED no`).                                                                                                                                                                                                                                                                           |
| S1: Cold-start & Build                   | PASS    | [CMD], [SRC] | `npm run type-check` exit 0; 7 file test nền (59 tests) và `theme-config.test.ts` (63 tests) đều pass; `package.json:38-119` xác nhận đúng stack Next.js 16.4 / React 19.2.3 / Zustand 5.0.9 / Supabase 2.89.0 / Vitest 4.1.12 (không Prisma); `eslint.config.mjs:32-33,71-74,126-143` + `npx eslint --print-config` xác nhận các rule nghiêm ngặt ở mức error (`2`); không thêm biến `.env`.                                                      |
| S2: Runner Lifecycle & Teardown          | FAIL    | [SRC], [ADV] | Lỗi #1 (`useChatAttachments.ts` thiếu unmount/cycle guard khi `await mutate()` đang bay), Lỗi #2 (`GemManager.tsx:100-102` và `PersonaManager.tsx:108-110` rò rỉ `setTimeout(close*Modal, 300)` và thiếu `isMountedRef`), và Lỗi #4 (`useGemPersonaSync.ts` thiếu Negative Probe kiểm chứng cleanup trên cả 2 stores).                                                                                                                             |
| S3: Database & Temporal Logic            | PASS    | [SRC]        | Không cần SQL migration; truy vấn `gems` sửa sang `.select("id, user_id, is_premade")` khớp `src/types/database.types.ts:313-326`; `gem_versions` đọc fail-closed (`version,instructions`); `updateConversation()` ghi UTC ISO `updated_at` và xóa cache Redis (`conversations.ts:556-567`); cập nhật `docs/database-schema.md:74-96,255-286`.                                                                                                     |
| S4: Cross-Task State Flow                | FAIL    | [SRC], [ADV] | Lỗi #1 (race condition `setActiveId` → `useEffect(reset)` → `await mutate()` → `router.push` hijack), Lỗi #2 (banner `libraryOpenFromChat` kiểm `!conversationId` thay vì `!canApply` và thiếu guard `gemId/personaId === null`), và Lỗi #3 (chồng 2 Radix modal Dialog `ComposerOptionsSheet` + `GemModal`/`PersonaModal` trên Mobile `375×812`).                                                                                                 |
| S5: Security Boundary & 3-Tier Auth      | PASS    | [SRC]        | `src/app/api/chat-stream/route.ts:50-98` kiểm `auth()`, daily limit và rate limit; `src/app/api/conversations/route.ts:177-217` kiểm `requireUser()`, Zod schema và `assertGemAccessible`/`assertPersonaAccessible`; `src/lib/features/gems/gems.ts:198-218` giữ `getSupabaseAdmin` ở server và chặn IDOR fail-closed trước khi đọc `gem_versions`; `chatStreamCore.ts` sanitize `gemMeta.error` thành `"GEM_LOAD_FAILED"` ở production (`NP-03`). |
| S6: External Resilience & Serverless Cap | PASS    | [SRC]        | `src/app/api/chat-stream/route.ts:6` giữ `maxDuration = 800`; lỗi tải GEM non-blocking trong `chatStreamCore.ts:477-508` kèm `coreLogger.error` và SSE meta cho client; mọi đọc/ghi qua PostgreSQL không phụ thuộc RAM instance.                                                                                                                                                                                                                   |
| Domain: Vikini Specifics & Bilingual     | FAIL    | [SRC]        | `PersonaManager.tsx:111-115` toast chuỗi lỗi tiếng Anh thô không qua `t("personaApplyFailed")` và không gọi `logger.error` (trái `.agents/rules/04-bilingual.md`, `.agents/rules/00-core.md` và `TC-GEM-07(b)`); `GemManager.tsx:81` và `PersonaManager.tsx:83` gọi `res.json()` không bảo vệ; chưa ghi rõ bản dịch dự kiến cho `gemStreamLoadFailed`.                                                                                             |

#### 3. Adversarial Timelines & Commands Executed

##### Adversarial Timelines (4 Trục)

1. **Trục 1 — Đồng thời (Concurrent Landing Actions & `mutate()` Window)**:
   - Cơ chế: `useChatAttachments.ts` + `createDraftCoordinator` (`draftConversation.ts:42-74`) + `useConversationMutations.ts:99-107`.
   - `T1`: User ở Landing (`selectedConversationId = null`) bấm chọn Gem A ➔ `ensureConversationId()` chạy `createConversation()`. | `T2`: `POST /api/conversations` xong ➔ `useConversationMutations.ts:103` gọi `setActiveId("conv-1")` rồi dừng ở `await mutate()` (`line 106`). React commit `selectedConversationId = "conv-1"`, kích hoạt `useEffect` gọi `draftCoordinator.reset()` trong khi promise chưa hoàn tất. | `T3`: `await mutate()` hoàn tất ➔ `draftConversation.ts:56` ghi `createdId = "conv-1"` SAU khi `reset()` đã chạy; nếu ở giữa `T2`–`T3` user chuyển sang `"conv-2"` hoặc quay về `null`, callback §6.3 vẫn chạy `setSelectedConversationIdAndUrl("conv-1")` kéo ngược URL về `"conv-1"`.
   - Kết cục: Race condition & navigation hijack ➔ **Lỗi (`[MAJOR]`)**.
2. **Trục 2 — Khoảng trống Check → Use (TOCTOU giữa `PATCH` và `chat-stream`)**:
   - Cơ chế: `assertGemAccessible()` (`conversations.ts:360-377`) + `getGemInstructionsForConversation()` (`gems.ts:198-218`).
   - `T1`: `PATCH /api/conversations` xác thực quyền và gắn `gem_id = G1`. | `T2`: Trước khi user gửi tin nhắn, `G1` bị xóa hoặc đổi quyền sở hữu (`is_premade = false`, `user_id` khác). | `T3`: `POST /api/chat-stream` tái kiểm tra bảng `gems` (`id, user_id, is_premade`) từ DB: nếu bị xóa trả `""`, nếu không có quyền throw `ForbiddenError` trước khi truy vấn `gem_versions`, `chatStreamCore.ts` log `coreLogger.error` và gửi `gemMeta.error = "GEM_LOAD_FAILED"` (prod).
   - Kết cục: Không rò rỉ chỉ dẫn trái phép, client nhận thông báo lỗi ➔ **An toàn**.
3. **Trục 3 — Thất bại giữa chừng & Dọn dẹp (Unmount / Mobile Stacked Dialogs / Non-JSON 500)**:
   - Cơ chế: `GemManager.tsx:100-108`, `PersonaManager.tsx:108-117`, `ComposerOptionsSheet.tsx:233-244`, `useGemPersonaSync.ts:27-51`.
   - `T1`: (a) User bấm "Dùng" trong `GemModal`, `PATCH` thành công và lên lịch `setTimeout(closeGemModal, 300)`, sau đó user bấm `Esc` và mở lại modal trong < 300ms; (b) Hoặc trên Mobile `375×812`, user mở `ComposerOptionsSheet` ➔ `GemQuickSwitch` ➔ bấm "Quản lý Gems". | `T2`: (a) `GemManager` đã unmount nhưng timer không bị hủy; (b) `GemModal` mở trong khi `ComposerOptionsSheet` vẫn `open={true}`. | `T3`: (a) Timer cũ chạy và đóng sầm modal vừa mở; (b) 2 Radix modal Dialog anh em chồng lên nhau tranh FocusScope/`aria-hidden`.
   - Kết cục: Rò rỉ timer sau unmount & xung đột modal trên mobile ➔ **Lỗi (`[MAJOR]`)**.
4. **Trục 4 — Môi trường Serverless (Stateless App Router Instances)**:
   - Cơ chế: `PATCH /api/conversations` (`conversations.ts:558-567`) và `POST /api/chat-stream` (`conversationLoader.ts:21-26` + `gems.ts:198-222`).
   - `T1`: Instance A xử lý `POST` + `PATCH /api/conversations` ghi `gem_id` vào PostgreSQL và gọi `invalidateConversationsCache(userId)`. | `T2`: `POST /api/chat-stream` rơi vào Instance B cold-start (không chia sẻ RAM). | `T3`: Instance B gọi `getConversation()` đọc thẳng PostgreSQL lấy `gemId`, sau đó `getGemInstructionsForConversation()` truy vấn thẳng `gems` và `gem_versions`.
   - Kết cục: Nhất quán xuyên suốt serverless instances ➔ **An toàn**.

##### Commands Executed

1. `node scripts/verify-plan.mjs docs/plans/2026-12-07-fix-chat-gem-loading-and-quickswitch-plan.md` — exit `0` (`VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED no`).
2. `npm run type-check; git status` — exit `0` (TypeScript clean; chỉ có file plan mới chưa track và `tsconfig.tsbuildinfo`).
3. `npx vitest run src/lib/features/gems/gems.test.ts src/app/api/chat-stream/chatStreamCore.test.ts src/lib/features/chat/draftConversation.test.ts src/app/features/gems/components/GemQuickSwitch.test.tsx src/app/features/personas/components/PersonaQuickSwitch.test.tsx src/app/features/chat/components/ComposerLeadingControls.test.tsx src/app/features/chat/components/ComposerOptionsSheet.test.tsx --reporter=dot` — exit `0` (`7 passed (7)`, `59 passed (59)`).
4. `npx eslint --print-config src/app/features/gems/components/GemQuickSwitch.tsx; npx vitest run src/lib/config/theme-config.test.ts --reporter=dot` — exit `0` (ESLint rules mức `2` xác nhận; `theme-config.test.ts`: `1 passed (1)`, `63 passed (63)`).

#### 4. Kết Luận

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Kết quả `node scripts/verify-plan.mjs docs/plans/2026-12-07-fix-chat-gem-loading-and-quickswitch-plan.md` trên Revision 2: exit code `0`, `[PASS] SECTIONS 7/7`, toàn bộ 92 `LINE_REF` hợp lệ, `[INFO] CRITIC_REQUIRED no`, `[PASS] CRITIC_FLOOR`, `VERIFY_PLAN: PASS (0 failures, 0 warnings)`.
- Bảng kiểm chứng lỗi từ Audit Run 1:

| # (Run 1) | Mức     | Trạng thái | Đối chiếu `[SRC]` / Revision 2                                                                                                                                                                                                                                                                                                                                                                             |
| --------- | ------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1         | [MAJOR] | `ĐÃ SỬA`   | Đã bổ sung `generation` counter trong `src/lib/features/chat/draftConversation.ts:42-74` và phối hợp `onBeforeActivate` (`src/app/features/chat/hooks/useConversationMutations.ts:99-107`, `src/lib/features/chat/conversationListHelpers.ts:45-52`), `isUnmountedRef`, `navigationEpochRef`, `pendingDraftIdRef` trong `useChatAttachments.ts` kèm `AbortError` và tests `TC-GEM-05` / `NP-04`.           |
| 2         | [MAJOR] | `ĐÃ SỬA`   | Đã khai báo sửa điều kiện banner `libraryOpenFromChat` sang `{!canApply && ...}` tại `GemManager.tsx:282-284` & `PersonaManager.tsx:311-313`, thêm safe JSON parse + `logger.error` + toast song ngữ `t("gemApplyFailed")`/`t("personaApplyFailed")`, thêm `closeTimerRef` (`clearTimeout` khi unmount) + `isMountedRef`, và guard chặn tạo draft khi `gemId`/`personaId === null` (`TC-GEM-07`, `NP-05`). |
| 3         | [MAJOR] | `ĐÃ SỬA`   | Đã bổ sung `onBeforeOpenModal?: () => void` vào `GemQuickSwitch`/`PersonaQuickSwitch` và truyền `onBeforeOpenModal={() => onOpenChange(false)}` từ `ComposerOptionsSheet.tsx:232-245` (khớp mẫu `handleAttach` tại `ComposerOptionsSheet.tsx:186-190`), kiểm chứng trong `TC-GEM-06(d)` và `TC-GEM-08(a)`.                                                                                                 |
| 4         | [MAJOR] | `ĐÃ SỬA`   | Đã tách `useEffect` đồng bộ `ensureConversationId` khỏi `setOnGemApplied`/`setOnPersonaApplied` trong `useGemPersonaSync.ts`, bổ sung `[NEW] src/app/features/chat/components/hooks/useGemPersonaSync.test.ts` vào §5, §8 (`TC-GEM-08(b)`), §9.1, §9.2 và `NP-06`.                                                                                                                                         |
| 5         | [MINOR] | `ĐÃ SỬA`   | Đã chốt rõ bản dịch VI (`"Không thể tải hướng dẫn của Gem cho tin nhắn này. Hãy thử lại hoặc chọn lại Gem."`) và EN (`"Failed to load Gem instructions for this message. Try again or reselect the Gem."`) đạt chuẩn STE-lite `[What failed] + [Next step]` và bảng thuật ngữ cố định (`.agents/rules/04-bilingual.md:64-95`).                                                                             |
| 6         | [MINOR] | `ĐÃ SỬA`   | Đã bổ sung rõ `import { logger } from "@/lib/utils/logger";` tại `useChatStreamReader.ts:1-20` trong §5, §6.2 và §7.                                                                                                                                                                                                                                                                                       |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                                                                                                        | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | -------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MINOR] | `src/app/features/chat/components/hooks/useChatStreamExecution.ts:262`, `src/app/features/chat/components/hooks/useChatMessageActions.ts:60`                                       | [SRC]        | Khi kiểm tra `AbortError` ném từ `DOMException` trong `GemQuickSwitch`, `PersonaQuickSwitch`, `GemManager`, `PersonaManager`, nên dùng helper đọc `name` tương thích đa môi trường (`err instanceof Error ? err.name : (err as { name?: string } \| null)?.name`) theo đúng mẫu sẵn có tại `useChatStreamExecution.ts:262` và `useChatMessageActions.ts:60` để ổn định trên cả Node/jsdom/happy-dom. (Không chặn phê duyệt.)                                                  |
| 2   | RISK_DISMISSED | N/A     | `src/app/features/chat/components/hooks/useChatAttachments.ts:9-15`, `src/app/features/chat/hooks/useConversation.ts:43`, `src/lib/features/chat/conversationListHelpers.ts:45-52` | [SRC]        | Rủi ro lệch chữ ký khi truyền `onBeforeActivate` từ `useChatAttachments.ts` sang `createConversation` được bác bỏ: `useConversation().createConversation` (`useConversation.ts:43`) đã nhận `CreateConversationOptions` có sẵn `onBeforeActivate?: (conversationId: string) => void` (`conversationListHelpers.ts:50`, gọi tại `useConversationMutations.ts:99-101`), nên mở rộng `UseChatAttachmentsOptions.createConversation` tương thích ngược với `ChatApp.tsx:109-115`. |
| 3   | RISK_DISMISSED | N/A     | `src/lib/features/files/useFileUpload.ts:178-225`, `src/lib/features/files/useFileUpload.ts:323-333`                                                                               | [SRC], [ADV] | Rủi ro `AbortError` từ `useChatAttachments.ts` gây toast lỗi oan trong luồng upload tệp được bác bỏ: khi user chuyển hội thoại, quay Home hoặc unmount, `useFileUpload.ts:326-329` chạy `cancelActiveUploads()` tăng `uploadSessionIdRef` (hoặc `isUnmountedRef.current = true`), khiến nhánh `catch` tại `useFileUpload.ts:207-216` kiểm `if (!isStale())` bỏ qua `onError` và chỉ dọn queue.                                                                                |
| 4   | RISK_DISMISSED | N/A     | `src/lib/features/chat/draftConversation.ts:42-74`, `src/lib/features/chat/draftConversation.test.ts:28-85`                                                                        | [SRC]        | Rủi ro bổ sung bộ đếm `generation` trong `createDraftCoordinator` phá vỡ public API hoặc test cũ được bác bỏ: `generation` là biến cục bộ trong closure, giữ nguyên interface `DraftCoordinator` (`ensureConversationId`, `isCreating`, `reset`) và bảo toàn toàn bộ 3 test hiện có trong `draftConversation.test.ts`.                                                                                                                                                        |
| 5   | RISK_DISMISSED | N/A     | `src/lib/config/theme-config.test.ts:453-460`, `src/lib/config/theme-config.test.ts:510-524`                                                                                       | [SRC], [CMD] | Rủi ro Revision 2 đẩy hook vượt trần `350` dòng (`TC-13`) hoặc vi phạm scoped selector (`TC-14`) được bác bỏ: ước lượng kích thước `useChatAttachments.ts` (~115L), `useGemPersonaSync.ts` (~67L), `useChatStreamReader.ts` (~261L) đều dưới trần `350` dòng; tất cả store reads dùng selector đơn; `theme-config.test.ts` (63/63 passed) được giữ trong cổng kiểm chứng `WP-02`.                                                                                             |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng   | Chi tiết                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------- | ------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7 mục)         | PASS    | [CMD]        | `node scripts/verify-plan.mjs docs/plans/2026-12-07-fix-chat-gem-loading-and-quickswitch-plan.md` exit `0` (`SECTIONS 7/7`, 92 `LINE_REF` PASS, `CRITIC_REQUIRED no`, 0 failures, 0 warnings).                                                                                                                                                                                                                   |
| S1: Cold-start & Build                   | PASS    | [CMD], [SRC] | Workspace mã nguồn không đổi so với baseline (`git status` chỉ có file plan mới); `npm run type-check`, 7 file unit tests (59/59), `theme-config.test.ts` (63/63) và `eslint --print-config` đều đã xác minh sạch ở Audit Run 1; toàn bộ file mới/sửa Revision 2 (`draftConversation.ts`, `draftConversation.test.ts`, `useGemPersonaSync.test.ts`) đã khai báo đầy đủ trong §5 và §9.2.                         |
| S2: Runner Lifecycle & Teardown          | PASS    | [SRC], [ADV] | Đã khép kín toàn bộ vòng đời bất đồng bộ: `generation` guard trong `draftConversation.ts:42-74`, `isUnmountedRef` + `navigationEpochRef` + `onBeforeActivate` trong `useChatAttachments.ts`, `closeTimerRef` (`clearTimeout`) + `isMountedRef` trong `GemManager.tsx`/`PersonaManager.tsx`, và cleanup `useEffect` tách riêng trong `useGemPersonaSync.ts` kèm Negative Probes `NP-04`, `NP-05`, `NP-06`.        |
| S3: Database & Temporal Logic            | PASS    | [SRC]        | Không cần SQL migration; truy vấn `gems` dùng đúng `.select("id, user_id, is_premade")` khớp `src/types/database.types.ts:313-326`; đọc `gem_versions` fail-closed; `updateConversation()` ghi UTC ISO `updated_at` và xóa cache Redis (`conversations.ts:556-567`); đồng bộ `docs/database-schema.md`.                                                                                                          |
| S4: Cross-Task State Flow                | PASS    | [SRC], [ADV] | Đã khớp toàn chuỗi trạng thái giữa `useConversationMutations.ts:99-107`, `useChatAttachments.ts`, `useFileUpload.ts:205-217`, `useGemPersonaSync.ts`, `useGemStore`/`usePersonaStore`, `ComposerOptionsSheet.tsx:186-245` (`onBeforeOpenModal`), `GemQuickSwitch`/`PersonaQuickSwitch`, và `GemManager`/`PersonaManager` (`!canApply`, guard `null`).                                                            |
| S5: Security Boundary & 3-Tier Auth      | PASS    | [SRC]        | Giữ nguyên ranh giới `auth()`/`requireUser()` + rate limit + Zod ở `chat-stream/route.ts:50-98` và `conversations/route.ts:177-217`; giữ `getSupabaseAdmin` server-only và kiểm `!gemRow.is_premade && gemRow.user_id !== userId` trước khi truy vấn `gem_versions`; sanitize `gemMeta.error` thành `"GEM_LOAD_FAILED"` ở production (`NP-03`).                                                                  |
| S6: External Resilience & Serverless Cap | PASS    | [SRC]        | `chat-stream/route.ts:6` giữ `maxDuration = 800`; lỗi tải GEM non-blocking kèm `coreLogger.error` và SSE meta cho cả 5 stream engines; safe JSON parse bảo vệ trước HTTP 502 non-JSON ở client; toàn bộ trạng thái hội thoại và GEM đọc trực tiếp từ PostgreSQL giữa các serverless instance.                                                                                                                    |
| Domain: Vikini Specifics & Bilingual     | PASS    | [SRC]        | Khóa `gemStreamLoadFailed` chốt rõ bản dịch VI/EN đạt STE-lite & bảng thuật ngữ cố định (`.agents/rules/04-bilingual.md:64-95`), kiểm parity compile-time (`translations/index.ts:24-33`); `GemManager` & `PersonaManager` đồng bộ `toast.error(t("gemApplyFailed"))`/`t("personaApplyFailed")` + `logger.error`; Visual QA Desktop `1440×900` & Mobile `375×812` Dark/Light qua `scripts/visual-qa-runner.mjs`. |

#### 3. Adversarial Timelines & Commands Executed

##### Adversarial Timelines (4 Trục — Kiểm Định Lại Revision 2)

1. **Trục 1 — Đồng thời & Cửa sổ `setActiveId` → `await mutate()`**:
   - Cơ chế: `generation` counter (`draftConversation.ts`) + `onBeforeActivate` / `navigationEpochRef` / `pendingDraftIdRef` (`useChatAttachments.ts`).
   - `T1`: User ở Landing (`selectedConversationId = null`) bấm chọn Gem A (`startEpoch = 1`, `myGen = 1`). | `T2`: `POST /api/conversations` trả `"conv-1"`, `onBeforeActivate("conv-1")` đặt `pendingDraftIdRef = "conv-1"` và `selectedConversationIdRef = "conv-1"` trước `setActiveId("conv-1")`, rồi chờ `await mutate()`. Trong lúc đó (a) Persona B gọi `ensureConversationId()`, hoặc (b) user đổi sang `"conv-2"` / Home `null`. | `T3`: Ở (a), `useEffect` nhận diện `selectedConversationId === pendingDraftIdRef.current` nên không reset `draftCoordinator`, cả hai nhận `"conv-1"`. Ở (b), `useEffect` tăng `navigationEpochRef` sang `2` và gọi `draftCoordinator.reset()` (`generation = 2`); khi `await mutate()` xong, `useChatAttachments` thấy `navigationEpochRef !== startEpoch` nên không gọi `setSelectedConversationIdAndUrl("conv-1")` và ném `AbortError`; `myGen !== generation` ngăn ghi stale `createdId` hay xóa `inFlightPromise` mới.
   - Kết cục: Không trùng conversation, không kéo ngược URL, không lỗi single-flight cycle sau ➔ **An toàn**.
2. **Trục 2 — Khoảng trống Check → Use (TOCTOU giữa `PATCH` và `chat-stream`)**:
   - Cơ chế: `assertGemAccessible()` (`conversations.ts:360-377`) + `getGemInstructionsForConversation()` (`gems.ts:198-218`).
   - `T1`: `PATCH /api/conversations` xác thực và lưu `gem_id = G1`. | `T2`: `G1` bị xóa hoặc chuyển quyền sang private gem của user khác. | `T3`: `POST /api/chat-stream` tái đọc `gems(id, user_id, is_premade)`: nếu bị xóa trả `""`, nếu mất quyền ném `ForbiddenError` trước khi chạm `gem_versions`, `chatStreamCore.ts` log `coreLogger.error` và gửi `gemMeta.error = "GEM_LOAD_FAILED"` (prod) để client hiện toast `gemStreamLoadFailed`.
   - Kết cục: Không rò rỉ system prompt trái phép, lỗi được ghi nhận đầy đủ ➔ **An toàn**.
3. **Trục 3 — Thất bại giữa chừng, Unmount, Non-JSON 502 & Mobile Stacked Dialogs**:
   - Cơ chế: Safe JSON parse + `closeTimerRef` (`clearTimeout`) + `isMountedRef` (`GemManager.tsx`, `PersonaManager.tsx`), `onBeforeOpenModal` (`ComposerOptionsSheet.tsx:232-245`), cleanup tách riêng (`useGemPersonaSync.ts`).
   - `T1`: (a) `PATCH` trả HTTP 502 HTML; (b) User đóng/mở lại `GemModal` trong < 300ms sau khi apply; (c) Trên Mobile `375×812`, user mở `ComposerOptionsSheet` → `GemQuickSwitch` → "Quản lý Gems"; (d) User rời `/` sang `/features/gems`. | `T2`: Phản hồi lỗi đến, timer 300ms đáo hạn, hoặc modal mở. | `T3`: (a) Safe `try/catch` quanh `res.json()` hiện toast song ngữ `gemApplyFailed`/`personaApplyFailed` + `logger.error`; (b) Unmount hủy `closeTimerRef`, không đóng modal mới; (c) `onBeforeOpenModal` gọi `onOpenChange(false)` đóng sheet trước `openGemModal`; (d) `useGemPersonaSync` cleanup xóa `ensureConversationId` về `null` trên cả 2 stores (`NP-06`).
   - Kết cục: Không crash JSON, không rò rỉ timer/closure, không chồng 2 Radix modal Dialog ➔ **An toàn**.
4. **Trục 4 — Môi trường Serverless (Stateless App Router Instances)**:
   - Cơ chế: `PATCH /api/conversations` (`conversations.ts:558-567`) và `POST /api/chat-stream` (`conversationLoader.ts:21-26` + `gems.ts:198-222`).
   - `T1`: Instance A tạo hội thoại, ghi `gem_id` xuống PostgreSQL và gọi `invalidateConversationsCache(userId)`. | `T2`: Tin nhắn đầu tiên `POST /api/chat-stream` định tuyến tới Instance B cold-start. | `T3`: Instance B đọc `conversations.gem_id`, `gems`, và `gem_versions` trực tiếp từ PostgreSQL.
   - Kết cục: Nhất quán xuyên suốt serverless instances ➔ **An toàn**.

##### Commands Executed

1. `node scripts/verify-plan.mjs docs/plans/2026-12-07-fix-chat-gem-loading-and-quickswitch-plan.md` — exit `0` (`VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED no`).
2. `git status` — exit `0` (xác nhận không có thay đổi mã nguồn ngoài file plan kể từ baseline `type-check` / `vitest` / `eslint --print-config` đã chạy ở Audit Run 1).

#### 4. Kết Luận

[PLAN_APPROVED]
