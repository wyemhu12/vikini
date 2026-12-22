# CHANGELOG -- Vikini

> Agent MUST update this file after every task that involves code changes.
> Format: newest entries first.

> [!NOTE]
> Các bản ghi lịch sử phát hành từ ngày 2026-12-17 trở về trước được lưu trữ nguyên vẹn tại [CHANGELOG Legacy Archive](./archive/CHANGELOG-legacy.md).

---

## 2026-12-22: Novelcrafter Quick Check (Multi-Model & Multi-Chapter) + Cross-Chapter Feedback Mode

- **Quick Check Multi-Model & Multi-Chapter (`quickCheckTypes.ts`, `quickCheckScope.ts`, `streamProviders.server.ts`, `novelcrafterStrataProvider.server.ts`, `collectNovelcrafterText.server.ts`, `quickCheck.server.ts`, `quick-check/route.ts`)**: Added model selection defaulting to `"inherit"` (story master model) with `gemini-decision-1` pinned as Recommended + interactive tooltip, free daily quota across all models (`requireApprovedUser`, rate limit 20 req/60s, `assertModelAllowedForUser`, IDOR ownership, Strata `503`/`429` admission), `maxDuration = 60`, `MIN_REASONING_OUTPUT_TOKENS = 4096`, `responseMimeType` scoped strictly to Gemini, and sequential multi-chapter execution (`current`/`range`/`all`, caps 20 Decisions / 10 LLM) with Stop preservation fix (`useChapterQuickCheck.ts` guards `stoppedRef.current` before `clearDeferredStaleState()`), short-chapter skip (`< 50` chars), HTTP 429 graceful stop, and race-free editor flush guards (`useNovelcrafterStream.ts` `useLayoutEffect`, `useTiptapManuscriptEditor.ts`, `useTiptapEditorSync.ts`).
- **Cross-Chapter Feedback Mode (`crossChapterFeedback.ts`, `storyConstants.ts`, `streamSchemas.ts`, `contextBudget.ts`, `promptBuilder.ts`, `streamRequestBody.ts`, `promptActions.ts`, `CrossChapterFeedbackPanel.tsx`, `useDirectStreamBridge.ts`, `NovelcrafterHistoryPane.tsx`, `NovelcrafterHistoryCardItem.tsx`)**: Added `feedback:cross_chapter` (37 -> 38 Prompt Studio actions) analyzing 2..50 summarized chapters in a single `/api/novelcrafter/stream` call (1 daily quota) with water-filling budget truncation before XML escaping and integer-only `<chapter index="N">` attributes. Routed output strictly to story-wide History Pane cards (`chapterId: undefined`, `subSlot: "feedback"`), bypassing `activeChapter.feedbackItems`. Updated VI/EN translations 1:1 and Visual QA (`Desktop 1440×900` & `Mobile 375×812` × Dark/Light): fixed mobile `<select>` overlap in `QuickCheckModelScopeBar.tsx`, added `aria-label` on `ChapterAiToolbar.tsx` `PopoverContent`, removed `opacity-80` contrast loss on inactive Feedback mode cards in `ChapterAiToolMenus.tsx`, and added `tabIndex={0}` on scrollable `role="tabpanel"` in `ChapterQuickCheckDialog.tsx` (`0` overflow, `0` serious/critical `axe-core` issues across all 8 captures).
- **Collapsible Streaming Thinking & History Header Fix (`NovelcrafterThinkingDisclosure.tsx`, `NovelcrafterWorkshopChatPane.tsx`, `NovelcrafterHistoryPane.tsx`)**: Replaced non-interactive streaming thinking boxes with a reusable `NovelcrafterThinkingDisclosure` toggle (`aria-expanded`, auto-scroll when open & streaming, state preserved across chunks) and added `flex-wrap` on `NovelcrafterHistoryPane` header so `?` never overlaps the `"Tất cả"` filter pill on narrow panes.
- **Zero-Issue Editorial Feedback (`outputContracts.ts`, `feedbackParser.ts`, `ChapterFeedbackCard.tsx`, `vi.ts`, `en.ts`)**: Changed feedback floor from `3`/`1` to `0` (`0 to 6`, `0 to 10` for `copy_editing`) with anti-nitpick & abstain rules plus `<feedback_ok>` / empty-JSON parsing into `NO_ISSUES` green confirmation cards (`--success` tokens).

---

## 2026-12-21: Deslop Wave 3 — Modularize `conversations.ts` & Promote 5 Shared Helpers to `src/lib/core/` (`AF-06: 35 -> 25`)

- **`conversations.ts` 1-Way DAG Modularization (`1,180L -> 4 cohesive modules <= 450L`, 0 `AF-05` cycles)**: Extracted `conversationQueries.ts` (types, row mappers, read/pagination, ownership & access guards), `conversationMutations.ts` (`pendingCreates` dedup, create, atomic patch, renames, compare-commit touch), and `conversationBranching.ts` (`branchConversation` + turn-window/title helpers) with 3 new co-located test suites (`conversationQueries.test.ts`, `conversationMutations.test.ts`, `conversationBranching.test.ts`). Kept `deleteConversation` and all 24 public exports intact in `conversations.ts` facade (`conversations.test.ts` 26/26 untouched).
- **Promoted 5 Pure Shared Helpers to `src/lib/core/` (`AF-06: 35 -> 25`, `-10` edges / `-28.6%`)**: Moved `byokHelpers`, `thinkTags`, `openUncensoredHelpers`, `storageCleanup`, and `systemPromptBudget` (with their 5 test suites, 40 tests) from `src/lib/features/{byok,chat}/` to `src/lib/core/`, lifted `ThinkingLevel` to `src/lib/core/modelRegistry.ts` (`AF-03` clean, `AF-02` zero `*.server`), migrated all 30 callers & `studioPersistence.server.test.ts` mock, deleted 10 legacy files, and updated `docs/contracts.md` and `docs/security.md`.

---

## 2026-12-21: Deslop Wave 2 — Zero Bidirectional Tangles (`AF-06`), Zero Type-Only Cycles (`AF-05`) & Constants SSOT

- **Zero Bidirectional Cross-Feature Pairs (`AF-06: 38 -> 35 edges, 2 -> 0 bidirectional`)**: Injected optional `shouldClearQueue` (via `callbacksRef` with pure `defaultShouldClearQueue`) into `useFileUpload.ts` and wired `draftConversation.shouldClearQueue` from `InputForm.tsx` (cuts `files -> chat` while preserving `DRAFT_PENDING`). Moved `LiveSessionUiState`, `INITIAL_LIVE_UI_STATE`, and `acquireLiveTokenResult` from `audioPcmCapture.ts` to `liveSessionTransport.ts` and updated `useVikiniLiveSession.ts` (cuts `voice -> live`). Switched `studioNetworkHelpers.ts` to `@/lib/utils/constants` (cuts `image-gen -> files`).
- **Zero Type-Only Cycles (`AF-05` `includeTypeOnly: true`: `2 -> 0`)**: Moved `StreamActivityPhase` / `StreamActivity` to `streamProtocolTypes.ts` (re-exported by `streamActivity.ts`, updated `streamProtocol.ts`) and moved `PromptActionOverride` / `PromptOverrideMap` to `promptActions.ts` (updated `promptStudioPresets.ts`, re-exported by `promptStudioSettings.ts`).
- **Constants SSOT (`src/lib/utils/constants.ts`, `AF-02`/`AF-03` safe)**: Centralized `APPROVED_RANKS` (re-exported by `rankConfigs.ts`; consumed by `requireApprovedUser.ts`, `batchGenQuota.ts`, `imageBatchLimits.ts`) and `STUDIO_REF_IMAGE_*` (re-exported/aliased by `uploadPresentation.ts`, `mediaMagicBytes.ts`, `referenceImageStorage.ts`). Locked `TC-AF-05` (`includeTypeOnly: true` = `[]`) and `TC-AF-06` (`size === 35`, `bidirectionalPairs === []`).

---

## 2026-12-21: Security Session Revocation (`sessionId`), `__Host-` Cookie Prefix & Production Error-Rate Alerting

- **Single-Session Logout & `__Host-` Cookie (`src/types/next-auth.d.ts`, `authRevocation.ts`, `auth.ts`, tests)**: Added immutable per-login `JWT.sessionId` (surviving `@auth/core` `setJti()` rotation), `SESSION_REVOCATION_MIN_TTL`, `SESSION_REVOCATION_KEY_PREFIX`, `computeSessionRevocationTtl()`, `revokeSessionJti()`, and `isSessionRevoked()` (handles Upstash auto-deserialized `1` and `"1"`). Added `events.signOut` calling `revokeSessionJti()` without calling `bumpAuthVersion()` (other devices remain signed in), checked `isSessionRevoked` concurrently with `getAuthVersion` inside `callbacks.jwt` returning `null` to fail closed and clear cookies (`unauthenticated` / `401`), and preserved `__blocked__`/`__removed__` sentinels. Upgraded production `cookies.sessionToken.name` to `__Host-next-auth.session-token` (RFC 6265bis: `httpOnly`, `sameSite: "lax"`, `path: "/"`, `secure`, no `domain`). **Deploy note**: one-time production re-login required as cookie name is Auth.js's HKDF salt.
- **Pinned HTTPS JSON POST & Error-Rate Alerting (`ssrfGuard.server.ts`, `errorAlerting.server.ts`, `src/instrumentation.ts`, `logger.ts`, `errors.ts`, `envValidation.ts`, tests)**: Exported `postPinnedHttpsJson()` in `ssrfGuard.server.ts` (pre-validates `https:`/no-userinfo before DNS, pins `{ address, family }` + TLS `servername` + `rejectUnauthorized: true`, rejects 3xx redirects, clears timeout in `finally`, drains response socket). Created `errorAlerting.server.ts` (atomic 1-RTT Lua sliding window with `${nowMs}:${uuid}` members + `ZREMRANGEBYRANK` cap `10000` + cooldown lock, bounded in-memory fallback, unified `MAX_IN_FLIGHT_TRACKS = 32`, zero `logger` import, Discord/`ptb`/`canary` + Slack + Telegram `sendMessage` with stripped `chat_id` + Generic JSON). Added `src/instrumentation.ts` (`register` & `onRequestError` gated by `NEXT_RUNTIME === "nodejs"` for Edge DCE, omitting raw headers/query). Hardened `logger.ts` (dynamic `isProductionEnv()`, unified `emitError()` preserving string-only `withContext` messages, sync `isDispatchingErrorTracker` re-entrancy guard, single-fire `captureException()`), `errors.ts` (`redactAlertContext()` preserving `/api/...` routes + `ERROR_ALERT_WEBHOOK_URL=` and Discord/Slack/Telegram redaction), and `envValidation.ts` (non-fatal `.safeParse()` for 4 optional `ERROR_ALERT_*` vars outside `normalizedEnv`/`.passthrough()`).

---

## 2026-12-21: Deslop Wave 1 — Zero Runtime Value Cycles (`AF-05`), Zero Real-Timer Tests (`AF-07`) & `ReadonlySet` Guards

- **Zero Runtime Value Cycles (`AF-05: 2 -> 0`, 13 files)**: Removed the 5 policy re-exports from `modelCapabilities.ts` and updated all 11 callers (`edit-image-multi`, `edit-image`, `generate-image`, `CustomDimensionsControl`, `StudioInspector`, `studioActionExecution`, `useStudioSettings`, `generateImageValidation.server`, `interactionsPayloadBuilder`, `studioHelpers`, `modelCapabilities.test.ts`) to import directly from `studioAccessPolicy`. Updated `novelcrafterStrataProvider.server.ts` to import `consumeOpenAICompatibleChunks` from `./streamProviders.server` and `type EmitModelOutputFn` from `./streamRouting.server`. Pruned `ALLOWED_LIB_VALUE_CYCLES` to empty `new Set()`.
- **Zero Real-Timer Vitest Files (`AF-07: 4 -> 0`, 4 files)**: Replaced real `setTimeout` waits with scoped `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })` + `advanceTimersByTimeAsync` + `afterEach(() => vi.useRealTimers())` in `useChatStreamController.test.ts`, and deferred `Promise` gates in `strataQueue.test.ts`, `draftConversation.test.ts`, and `storySyncCoordinator.test.ts`. Pruned `TIME_IN_TEST_BASELINE` to empty `new Set()`.
- **`ReadonlySet<string>` Encapsulation (`field-leak`, 4 files)**: Typed `BLOCKED_EXTENSIONS`, `BLOCKED_MIME_TYPES`, `GEMINI_NATIVE_MIME` (`fileValidation.ts`), and `KNOWLEDGE_ALLOWED_EXTENSIONS` (`knowledgeUploadHelpers.ts`) as `ReadonlySet<string>`, with non-executing `@ts-expect-error` compile-time guards in their co-located tests. Rotated 3 oldest `2026-12-17` entries to `docs/archive/CHANGELOG-legacy.md`.

---

## 2026-12-21: Vietnamese Copy Audit — Wave 1 (`vi.ts` & `templates.ts`)

- **Vietnamese Localization Polish (`src/lib/utils/translations/vi.ts`, `src/lib/features/image-gen/templates.ts`)**: Rewrote 282 `vi.ts` entries and 3 `IMAGE_TEMPLATES` descriptions to eliminate word-by-word AI translations, enforce the Fixed Bilingual UI Glossary (`Mô hình` → `Model`, `Cuộc hội thoại` → `Cuộc trò chuyện`, `cơ sở kiến/tri thức` → `Kho kiến thức`, `Bộ sưu tập` → `Thư viện`, `Suy nghĩ` → `Suy luận`, `raw file` → `Tệp`, `GEM`/`GEMs` → `Gem`, `Personas` → `Persona`, `thừa kế` → `kế thừa`), fix mistranslations (`Opacity`, `Perception`, `Golden Hour`, `3-bit quant`, `script prose`, `Expand Pacing`, `can race`, `take over`, `Smart Dictation`), remove English Title Case, passive calques, robotic `Vui lòng` (61 → 0), and redundant `thành công` (12 → 2). Kept `legacyNotice.ts` intact for DB backwards compatibility.
- **Test Sync (Loại C)**: Updated exact Vietnamese literal assertions in 10 UI test files (`error-boundary.test.tsx`, `AssistantBubbleHeader.test.tsx`, `ChatModalsSection.test.tsx`, `VoiceButton.test.tsx`, `GlobalCommandPalette.test.tsx`, `navigationCommands.test.ts`, `NovelcrafterAiSettingsWorkspace.test.tsx`, `NovelcrafterInheritanceTable.test.tsx`, `AppRail.test.tsx`, `Sidebar.test.tsx`).

---

## 2026-12-21: Integrate `deslop-please` Architecture Fitness (`AF-05..AF-07`) & Audit Criteria

- **Architecture Fitness Ratchets (`tests/architecture/architectureRules.ts`, `tests/architecture/fitness.test.ts`)**: Added TypeScript AST rules `AF-05` (runtime value-import cycles in `src/lib/**`, baseline `2` SCCs), `AF-06` (cross-feature edges in `src/lib/features/**`, baseline `38` edges, plus `summarizeCrossFeatureTangles`), and `AF-07` (real `setTimeout`/`setInterval` in Vitest files excluding `tests/e2e/`, baseline `4` files). Enforced uniform stale-baseline pruning (`staleEntries === []`) and added precision/negative probes (`TC-AF-05..07`, `TC-AF-05..07-NP`).
- **Audit Skill & Layer Docs (`.agents/skills/vikini-audit/SKILL.md`, `src/lib/AGENTS.md`)**: Added `shallow-module`, `field-leak`, and first-principles refactor criteria (exempting Next.js `src/app/` conventions and `src/components/ui/`) and documented `AF-05..AF-07` alongside `AF-01..AF-04`.

---

## 2026-12-21: Lucide Micro-Animations (`MotionIcon` & Pure-CSS Hover Cues)

- **Reusable Motion Primitive (`src/components/ui/MotionIcon.tsx`, `MotionIcon.test.tsx`)**: Added `IconSwap` (`pop`, `check`, `slide` variants using GPU-composited full `transform` strings, `AnimatePresence mode="popLayout" initial={false}`, and `useReducedMotion()`) and `CopyIconMorph` (copy-to-check morph with semantic `--success` token), keeping `lucide-react` as the sole icon set with zero new dependencies.
- **Pure-CSS Hover Cues (`src/app/styles/themes/_shared/animations.css`)**: Added `.vikini-icon-gear`, `.vikini-icon-plus-hover`, `.vikini-icon-nudge-right`, and `.vikini-icon-spin-hover` gated behind `@media (prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)` with explicit reduced-motion reset.
- **7 High-Value Touchpoints (`MessageActions`, `SmartCode`, `DescribeImageView`, `ComposerSubmitButton`, `VoiceButton`, `AppRail`, `RailMenus`, `HeaderBar`)**: Wired state-swap morphs, hover nudges/rotations, press feedback (`active:scale-*`), and `motion-reduce:animate-none` guards; updated `DescribeImageView.test.tsx` and `Sidebar.test.tsx` Framer Motion mocks (Loại B).

---

## 2026-12-21: Fix CI Static Guards (`TC-12`, `TC-13`), ESLint `curly` Warnings & `lint-staged` Order

- **UserManager Modularization (`UserManager.tsx`, `UserBulkActionsBar.tsx`, `UserManagerControls.tsx`)**: Extracted `UserBulkActionsBar`, `UserManagerSkeleton`, and `UserFilterToolbar` (calling `useLanguage()` directly to avoid `t` prop-drilling) to bring `UserManager.tsx` well under `MAX_USER_MANAGER_LINES = 800`, resolving `TC-13` (`812 > 800`).
- **Explicit Transition (`StudioAndNovelVisuals.tsx`)**: Replaced `transition-all` on the mask region in `ImageInpaintVisual` with `transition-[left,top,width,height]`, resolving `TC-12`.
- **ESLint `curly` & `lint-staged` Order (`useSmartDictation.ts`, `UserManager.tsx`, `package.json`)**: Wrapped multi-line `if` bodies in braces to clear both `curly` warnings and updated `lint-staged["*.{ts,tsx,js,jsx}"]` to `["prettier --write", "eslint --fix", "prettier --write"]` so Prettier line wrapping runs before `eslint --fix`.

---

## 2026-12-20: `/features` Round 2 — Bespoke 16:9 Assets, Interactive Visuals & VI Copy Polish

- **Bespoke 16:9 Assets (`public/features/*.png`)**: Replaced low-res `style_cinematic.webp` thumbnails with 5 crisp `1344×756` PNG assets (`compare-8k-after.png`, pixel-aligned `compare-8k-before.png`, `inpaint-v1.png`, `inpaint-v2.png` sunset window, `inpaint-v3.png` brass desk lamp) in `OpeningHeroStage.tsx`, `ImageCompareVisual`, and `ImageInpaintVisual`.
- **Interactive Visual Completion (`StudioAndNovelVisuals.tsx`, `ChatAndLiveVisuals.tsx`, `WorkspaceAndSecurityVisuals.tsx`, `features-landing.css`)**: Removed `.features-sketch-filter`; added real image swapping & percentage mask bounds in `ImageInpaintVisual`; added switchable Checker/Dark/Light backdrops and interactive 3-layer SVG visibility toggles in `ImageRgbaVisual`; made `GoogleDocsVisual` sources clickable with distinct previews; added dynamic spoken comments in `LiveVisionVisual` and greeting previews in `LiveGemsVisual`; converted `SecurityTokenVisual` and `SecurityByokVisual` into 1-to-2 parallel branching diagrams and added sub-labels in `StepFlowDiagram`.
- **Natural Vietnamese Copy & Tests (`vi.ts`, `en.ts`, `featuresCatalog.test.ts`, `FeaturesHubPage.test.tsx`)**: Rewrote awkward VI strings (including `featuresPersonaSampleCreative`, `featuresPersonaSampleAnalyst`, and `inpaint` v1–v3), added 32 new 1:1 VI/EN keys including `featuresRgbaSvgSubtitle`, expanded banned-phrase checks in `featuresCatalog.test.ts`, and added interactive assertions in `FeaturesHubPage.test.tsx`.

---

## 2026-12-19: Admin Console Overhaul & User Removal (`__removed__` vs `__blocked__`)

- **Auth Removal Separation (`src/types/next-auth.d.ts`, `auth.ts`, `useAuthGate.ts`)**: Split `fresh.status === "not_found"` into `{ removed: true }` → `rank: "__removed__"` (stripping PII so `getUserId()` stays fail-closed 401); `useAuthGate` resets `useByokStore` and calls `signOut({ callbackUrl: "/auth/signin" })` instead of `/auth/error?error=blocked`. Re-signing in with Google auto-creates a `not_whitelisted` profile while preserving prior history.
- **Shared Validators & Server Rate Limiting (`adminValidators.ts`, `adminRateLimit.server.ts`)**: Added pure Zod v4 `.strict()` schemas + `sanitizePostgrestSearch()` (strips `,()\\*"`), and AF-02 isolated `enforceAdminMutationRateLimit()` across `users`, `rank-configs`, `gems`, and `personas`.
- **Admin APIs (`users`, `stats`, `audit-log`, `gems`, `personas`, `rank-configs`)**: Added `POST /api/admin/users` (pre-approve email, `409`/`23505`), `DELETE /api/admin/users` (single/bulk, `req.text()`, pre/post self-guard, dedup, TOCTOU `deletedRows.length === 0`, `bumpAuthVersion`), bulk `PATCH` (`BULK_UPDATE_USERS`), filtered/sorted/paginated `GET /api/admin/users` & `audit-log`, enriched `GET /api/admin/stats` (bounded pagination for `byokUsers`/`liveUsageToday`, 7-day UTC head-only `dailySeries`, user `defaultModel`/`byokProviders`/`todayMessages`/`todayLiveSeconds`/`recentAuditLogs` without exposing secrets), and `404 NotFoundError` on missing `DELETE` for `gems`/`personas`. Standardized `DatabaseError`.
- **Admin Console UI & Bilingual Copy (`src/app/admin/components/**`, `vi.ts`, `en.ts`)**: Rebuilt as a 2-column responsive console with 1 `role="tablist"`, `?tab=` sync without 1-frame stats fetch, pending count badge & banner, quick approve (`confirm()`), `AddUserDialog`, `UserDetailModal` (`Sheet`drawer),`TrendChartCard`(7-day UTC SVG chart), SVG rank distribution (4 semantic tokens, zero`style={{}}`, zero arbitrary px widths, zero English fallbacks), Sticky Save/Discard bar with unsaved leave `confirm()`, grouped/searchable `RankModelsModal`, and search/filter/load-more across `GemsManager`, `PersonasManager`, and `AuditLogViewer`. Fixed a live Tailwind v4 CSS parse error caused by literal CSS ellipsis arbitrary-var syntax in plan markdown.

---

## 2026-12-19: Advisory File Line Limits, Loại C Test Thresholds & Fast-Track `<= 60` Lines

- **Advisory Line Limits & Governance Sync (`00-core.md`, `README.md`, `src/lib/AGENTS.md`, `src/app/api/AGENTS.md`, `src/components/AGENTS.md`, `qa/agent.md`, `add-feature`, `vikini-audit`, `vikini-simplify`, `docs/architecture.md`)**: Raised limits to Advisory Only (`<= 800` UI/hooks/`src/lib/`, `<= 500` API routes, `<= 100` functions soft guideline); exempted translations, types, constants, static registries/help data (`modelRegistry.ts`, `helpTopics.ts`), and tests; shifted agent posture to non-blocking advisory warnings (only `[MINOR]` when exceeding cap AND mixing distinct responsibilities); fixed live `TC-G5` line drift at `src/app/api/AGENTS.md:18` (`generate-image/route.ts:43` → `:48`).
- **Fast-Track Mode `<= 60` Lines & ADR (`code-freeze-guard.js`, `01-workflow.md`, `0001-governance-v3-architecture.md`)**: Raised `FAST_TRACK_MAX_LINES` from `40` to `60` and updated `FAST_TRACK_REASON` while keeping all Scoped Protection gates (Gates 0–9), excluded paths, forbidden content regexes, and `hasEmptyEdit` checks intact.
- **Loại C Test Updates (`theme-config.test.ts`, `code-freeze-guard.test.ts`)**: Updated `MAX_HOOK_LINES` (`350 → 800`) and `MAX_USER_MANAGER_LINES` (`500 → 800`) in `TC-13` (preserving `chatRedirectSource <= 30`); updated Fast-Track boundary tests (`40 → 60`, multi-chunk `30+30=60` / `31+30=61`), M5 #5 (`"800"`, `"Advisory Only"`), and added `TC-GOV-02` anti-drift negative probe.
- **Changelog Archive Rotation (`docs/CHANGELOG.md`, `docs/archive/CHANGELOG-legacy.md`)**: Archived 4 `2026-12-17` entries (`App Audit Wave 3 — Đợt 2` through `ThinkingBlock Animation Polish`) to `docs/archive/CHANGELOG-legacy.md` to keep `docs/CHANGELOG.md` under `35,000` UTF-8 bytes.

---

## 2026-12-19: `/features` Overhaul, Obsidian Dot-Matrix, Natural VI Copy & Admin Limits Sync

- **DB & Core Sync (`20261219220000_rank_configs_image_batch_limits.sql`, `imageBatchLimits.ts`, `modelAccess.ts`, `rankConfigs.ts`, `batchGenQuota.ts`, `limits.ts`, `limitsFormatting.ts`, `limitsPresenter.ts`)**: Added `rank_configs.image_batch_limits` JSONB with CHECK + idempotent seeds (applied on remote Supabase); exported pure `PUBLIC_MODEL_COUNT` (`12`) and `canonicalizeAllowedModels()` eliminating ghost `GPT-OSS 120B` fallbacks; split pure `limitsFormatting.ts` to cut transitive client-to-server imports; added `bypassCache: true` and dynamic `limitConfigOverride`.
- **API & Admin UI (`admin/rank-configs`, `features/limits`, `batch-gen-quota`, `generate-image`, `studioNetworkHelpers.ts`, `RankConfigCard.tsx`, `RankConfigManager.tsx`)**: Normalized all ranks on `GET`, validated `image_batch_limits` + `not_whitelisted` round-trip on `PATCH`, added `force-dynamic`/`no-store` caching, fail-closed `APPROVED_RANKS.has(profile.rank)`, and Admin controls for `image_batch_limits`.
- **`/features` UI, Visuals & VI Copy (`features-landing.css`, `page.tsx`, `FeaturesHubPage.tsx`, `OpeningHeroStage.tsx`, `FeatureHeroSection.tsx`, `visuals/*.tsx`, `FeatureLimitsTab.tsx`, `vi.ts`, `en.ts`)**: Obsidian `#090b11` dot-matrix backdrop across both tabs; interactive factual visuals with `style_cinematic.webp`, exact 5 Voice Gems, 12 models, token TTL clarification, BYOK live+8K FAQ; removed float/scan-line animations; rewrote natural VI copy; gated `live_voice`/`live_video` + added auto-refetch/refresh in Limits tab.

---

## 2026-12-19: Side-by-Side Dual-Model Compare Chat

- **Server Ephemeral Compare & Hardened `POST /api/messages` (`compareOverrides.ts`, `validators.ts`, `conversationLoader.ts`, `chatStreamCore.ts`, `gemini-stream.ts`, `messages/validators.ts`, `messages/route.ts`, `messages.ts`, `fileService.server.ts`, `conversations.ts`, `autoTitleEngine.ts`)**: Added `modelOverride`, self-enforced `ephemeral: true` server locks (`400`/`404`/no-op DB writes/bypass Auto Router), `thoughtSignatures` SSE meta event, pure 0-LLM `titleFromUserMessage()`, 2-query `touchConversationAfterCompareCommit()`, role-collision `409 CONFLICT` guard in `upsertMessage()` (normal + `23505`), streaming `1 MiB` `getReader()` body cap (`413`), `requireApprovedUser()` + `consumeRateLimit()`, owned `meta.fileIds` verification, and strict Zod v4 discriminated union `user | assistant`. Left `src/app/api/chat-stream/route.ts` untouched (`maxDuration = 800` at line 6).
- **Frontend Compare Chat & `/features` Slide 2 (`compareChat.ts`, `streamProtocol*.ts`, `useCompareCandidateStream.ts`, `useCompareChatController.ts`, `compareControllerHelpers.ts`, `CompareCandidateCard.tsx`, `CompareTurnPanel.tsx`, composer/chat wiring, `FeatureHeroVisuals.tsx`, `vi.ts`, `en.ts`, `docs/contracts.md`)**: Built dual SSE parallel streaming with isolated errors, quota pre-check (`dailyMessageLimit - dailyMessagesUsed`, `-1` unlimited, fail-open), Landing New Chat flow, Model A/B auto-swap, Desktop 2-col grid & Mobile `375px` tab switcher, explicit winner commit keeping 1 clean reply in main history, and updated `/features` Hero 1 Slide 2 (zero Strata Local leak).

---

## 2026-12-19: BYOK Encrypted Server Vault (AES-256-GCM on Supabase)

- **Database & Server Vault (`supabase/migrations/20261218230000_user_byok_keys.sql`, `database.types.ts`, `byokHelpers.ts`, `byokVault.server.ts`, `GET/PUT/DELETE /api/user/byok`)**: Added deny-by-default RLS table `public.user_byok_keys` (`service_role` only, applied & verified live on linked Supabase), fail-closed AES-256-GCM encryption (`500 ENCRYPTION_ERROR`), bounded JSON + Zod v4 validation, `Cache-Control: no-store` on all responses, and unified `redactApiSecrets`/`formatRedactedError`/`redactAppError` preserving `RateLimitError`/`DatabaseError`/`ExternalServiceError` metadata.
- **Server-Side Consumption & Zero Client `x-api-key` (`/api/live/token`, `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`, `/api/features/limits`, `liveTokenService.server.ts`, `nb3InteractionsService.server.ts`)**: Replaced client-supplied Gemini `x-api-key` headers with `resolveUserByokKey(user.userId)`; added `currentUser.hasByok` on `/api/features/limits`; routed redaction in Live & Image endpoints through unified helpers.
- **Client Store, UI, Legacy Purge & Docs (`byokStore.ts`, `SettingsModal.tsx`, `FeatureLimitsTab.tsx`, `VikiniLiveOverlay.tsx`, `useStudioSettings.ts`, `providers.tsx`, 7 `signOut` sites, `vi.ts`, `en.ts`)**: Added `mutationVersion`-guarded `useByokStore`, `LegacyByokCleanup`, atomic `reset()` across all 7 `signOut` sites, upgraded `SettingsModal` (4 async states, monospace `keyHint`, `AlertDialog` delete confirm), updated FAQ/BYOK VI/EN copy, and synced `docs/{database-schema,security,contracts}.md`.

---

## 2026-12-18: Multi-Hero `/features` Onboarding Landing Page & First-Login Gate

- **Landing Shell & First-Login Gate (`page.tsx`, `FeaturesHubPage.tsx`, `features-landing.css`, `onboardingStorage.ts`, `ChatApp.tsx`)**: Replaced `<AppFrame>` on `/features` with a locked dark obsidian layout (`VI | EN` switcher only, no theme toggle), scroll-triggered floating dock (auto-hidden near footer), and browser-scoped `localStorage` redirect (`vikini_features_onboarding_seen_v1`) from `/` with fail-safe error handling.
- **7 Public Feature Heroes & Carousels (`featuresCatalog.ts`, `OpeningHeroStage.tsx`, `FeatureHeroSection.tsx`, `FeatureHeroVisuals*.tsx`, `FeaturesBottomSections.tsx`)**: Excluded Strata Local LLM; built Opening Hero, 7 unnumbered Feature Heroes with `←`/`→` carousels (interactive Before/After slider, accurate Model spec comparison & Docs/Sheets/Slides copy), 3 workflows, 5 FAQs (incl. BYOK), and VI/EN copy.
- **Upgraded Limits Tab (`FeatureLimitsTab.tsx`)**: Dynamic rank-count grid (`1`/`2`/`3`/`4+` cols, no hollow gap), SVG usage rings, `isStrataLocalModel` filter, and BYOK banner.
- **Tests**: Added `onboardingStorage.test.ts`; updated `featuresCatalog.test.ts` and `FeaturesHubPage.test.tsx`; verified via Playwright Desktop (`1440×900`) & Mobile (`375×812`) screenshot inspection.

---

## 2026-12-18: Smart Dictation Fix (`gemini-transcribe-live-1`, Anti-Aliased 16kHz PCM, Continuous SMART & Connecting Guard)

- **Model Upgrade & Language Biasing (`constants.ts`, `liveTypes.ts`, `liveTokenService.server.ts`)**: Upgraded `LIVE_MODEL_IDS.TRANSCRIBE_LIVE` from `gemini-3.5-transcribe-live` to GA `gemini-transcribe-live-1`; added optional `languageCodes` (`["vi-VN", "en-US"]` for Vietnamese UI to eliminate Mandarin/Cantonese tone hallucinations; omitted for English UI to use full 88-language auto-detection).
- **16kHz PCM Capture & Anti-Aliased Resampling (`audioPcmCapture.ts`, `pcm16-processor.js`)**: Requested `new AudioContext({ sampleRate: 16000 })` with fallback; replaced naive decimation with cross-quantum boxcar area-averaging downsampling (`ratio > 1`) and linear interpolation upsampling (`ratio < 1`, e.g., 8kHz Bluetooth HFP).
- **Continuous SMART Dictation & Race-Free Activation (`smartDictationHelpers.ts`, `useSmartDictation.ts`, `useComposerDictationBridge.ts`, `InputForm.tsx`, `ComposerVoiceActions.tsx`, `VoiceButton.tsx`, `SmartDictationButton.tsx`)**: Extracted pure helpers and kept `useSmartDictation.ts <= 350`L; stopped tearing down sessions on the first committed `inputTranscription` (raised silence stop to `12s` / RMS `0.006`, flush wait `1500ms`); added parallel token+mic startup with bounded PCM buffer, monotonic `sessionGenRef`, synchronous `isConnecting` spinner UI (`aria-busy`), and live interim transcript preview in Chat.
- **Tests**: Added `smartDictationHelpers.test.ts` and expanded `liveTokenService.server.test.ts`, `audioPcmCapture.test.ts`, `useSmartDictation.test.ts`, and `VoiceButton.test.tsx`.

---

## 2026-12-18: Vikini Live Silence-Countdown & WebRTC Activity Monitor Fix

- **Full Live Interactions `ServerEvent` Parsing (`liveEventParser.ts`, `liveEventPump.ts`, `liveTypes.ts`)**: Extracted event normalization and stream pumping into focused modules (`<= 240`L each) supporting `output.audio.{start,append,stop}`, `output.interrupted`, `output.transcript.{start,delta,stop}` (with replace-mode interim/final transcript merging and user barge-in flush), `media.{active,standby}`, and top-level `function_call` events.
- **Echo-Free WebRTC Audio Activity Monitoring & Silence Timer Pause (`audioStreamMonitor.ts`, `liveSessionTransport.ts`, `useVikiniLiveSession.ts`)**: Added `AnalyserNode` RMS monitors (unconnected to destination) on both local microphone and remote AI WebRTC streams; paused/reset the 60s warning / 75s disconnect silence clock while `rt.isSpeaking` is true and on speaking transitions so listening to long AI replies or speaking during countdown no longer triggers false auto-disconnects.
- **Tests (`liveEventParser.test.ts`, `liveEventPump.test.ts`, `audioStreamMonitor.test.ts`, `useVikiniLiveSession.test.ts`)**: Verified all new event types, muted/unmuted RMS thresholds, no-op AudioContext fallback, 120s continuous AI speech without warning, and immediate warning cancellation on local mic or user transcript activity.

---

## 2026-12-18: Vikini Governance V3 — Wave 4 (CoALA Memory `docs/memory/` & Progressive Disclosure Skills)

- **CoALA Memory Architecture (`docs/memory/{INDEX.md, episodes/*.md, adr/*.md, archive/lessons-learned-v1-v2.md}`, `docs/lessons-learned.md`)**: Preserved verbatim 179,926-byte history in `docs/memory/archive/lessons-learned-v1-v2.md`, shrunk `docs/lessons-learned.md` to a `<= 2,048`B pointer stub (zero broken archive/changelog links), added `docs/memory/INDEX.md` (`<= 8,192`B single-read hub), 6 domain Episodic files (`status: active | deprecated`), and 3 Semantic ADRs (`0001`–`0003`).
- **Progressive Disclosure Skills & Static Gates (`.agents/skills/{emil-design-eng,animation-vocabulary}/`, `.agents/skills/{vikini-debug,vikini-investigate,vikini-simplify,README}`, `.agents/rules/{01-workflow,02-bilingual-writing}.md`, `scripts/verify-docs.{mjs,test.ts}`)**: Split heavy skills into 1-level `references/*.md` (`emil-design-eng/SKILL.md <= 4,096`B, `animation-vocabulary/SKILL.md <= 3,072`B), removed all 6 legacy tool refs (`grep_search`/`replace_file_content`), added `checkMemoryAndSkillBudgets()` + `VD-10`/`VD-11`, and updated `docs/README.md`.

---

## 2026-12-18: Vikini Governance V3 — Wave 3 (Static Prefix Rules `<= 6K`, Hierarchical `AGENTS.md` & Contract-First Subagents)

- **Static Prefix Rules & Hierarchical `AGENTS.md` (`.agents/rules/{00-core,01-workflow,02-bilingual-writing}.md`, `AGENTS.md`, `src/{app/api,components,lib}/AGENTS.md`, `supabase/AGENTS.md`)**: Compressed `always_on` rules to `<= 6,000` chars (0 GFM tables) for `Gemini 4 Neon` prefix caching, merged bilingual + STE-lite rules into `02-bilingual-writing.md` (`model_decision`), added 4 directory-scoped `AGENTS.md` guides (grounded `border-(--line)` and live `maxDuration` `800/300/60/30/10`), and deleted 9 obsolete rule/satellite files.
- **Contract-First Subagents, Guards & Cross-Refs (`.agents/agents/{reviewer,qa,planner}/agent.md`, `.agents/scripts/code-freeze-guard.js`, `scripts/{verify-docs,verify-plan}.mjs`, skills & docs)**: Compacted `@reviewer <= 3,800` chars, fixed `@qa` `git diff` compatibility with `command-policy.js`, ordered Gate 4+5 before Gate 3 (`force_ask` on all `**/AGENTS.md` incl. `docs/AGENTS.md`), enforced `ALWAYS_ON_MAX_CHARS = 6000` / `REVIEWER_AGENT_MAX_CHARS = 3800` / GFM table ban / active legacy grep in `verify-docs.mjs`, added `**/AGENTS.md` + `chat-stream` Critic triggers and `Completed` `skipRangeForPaths` in `verify-plan.mjs`.

---

## 2026-12-18: Vikini Governance V3 — Wave 2 (Deterministic Feedback Loops, Architecture Fitness Tests & `verify-docs` Integration)

- **Antigravity 2.0 Lifecycle Hooks (`.agents/hooks.json`, `.agents/scripts/hooks/{verify-state.js, session-start.js, post-tool-use.js, stop-gate.js}` + co-located `*.test.ts`)**: Added `SessionStart` (`<= 5` lines injecting active/stale plans), `PostToolUse` (tracking `src/**` dirtiness off-repo under `DEFAULT_ARTIFACT_ROOTS`, running DLP secrets + AST `DEAD_SHADCN`/`NO_CONSOLE_LOG`/`NO_EXPLICIT_ANY` Fast Sensors with `eslint-disable no-console` support, and PowerShell 5.1 `;`-safe `isVerificationCommand` clearing), and `Stop` (`decision: "continue"` gated by 6 anti-loop/TTL/cross-turn conditions).
- **Architecture Fitness & Verify Gate (`tests/architecture/{architectureRules.ts, fitness.test.ts}`, `package.json`, `.github/workflows/ci.yml`)**: Added AST `ts.createSourceFile` architecture fitness tests enforcing **AF-01..AF-04** (`0` violations across `src/**`) with negative/precision probes, and integrated `node scripts/verify-docs.mjs` into `npm run verify` and GitHub Actions CI.
