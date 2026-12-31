# CHANGELOG Legacy Archive -- Vikini

> Lưu trữ lịch sử phát hành dự án Vikini cho các bản ghi từ ngày 2026-12-26 trở về trước.
> File này chỉ phục vụ mục đích tra cứu lịch sử, không chỉnh sửa trực tiếp.

---

## 2026-12-26: Wave 3 (P3) — Mobile Touch Targets, Novelcrafter Polish, Gallery CLS & GPU Motion

- **Mobile Touch Targets & Header Stacking (`ModelSelector.tsx`, `NovelcrafterMobileUtilityBar.tsx`, `ChapterFormatMenu.tsx`, `ManuscriptTypographyMenu.tsx`, `WritingGoalSprintPopover.tsx`, `StoryGuidedWizardCard.tsx`, `InputForm.tsx`, `ComposerVoiceActions.tsx`, `VoiceButton.tsx`, `DashboardView.tsx`, `library-card.tsx`, `page-header.tsx`, `projects/[id]/page.tsx`, `KnowledgePanel.tsx`, `FeaturesHubPage.tsx`, `GalleryDetailDialog.tsx`, `GemManager.tsx`, `PersonaManager.tsx`)**: Added `.touch-target-44` + `motion-reduce:active:scale-100` across mobile controls (incl. custom `ModelSelector` `SheetClose`, Novelcrafter utility bar with fade mask, `LibraryCard`, `FeaturesHubPage` tabs/`VI`/`EN`, and `GemManager`/`PersonaManager` header actions); stacked `PageHeader` actions on mobile in `GemManager` & `PersonaManager` (fixing `Q...` squeeze); hid duplicate mobile `X` in `GalleryDetailDialog`; kept `StoryGuidedWizardCard` 3-step breadcrumb unclipped on one row at `375px`.
- **ModelSelector Unclipped Label & Gallery 0px CLS (`ModelSelector.tsx`, `GalleryView.tsx`, `ModelSelector.test.tsx`, `GalleryView.test.tsx`)**: Widened inline `ModelSelector` label (`max-w-[10.5rem]`, compact mobile horizontal padding) so `GPT-OSS 120B` renders completely unclipped on `375px` (`93/93px`); fixed `galleryModelFilter` width (`w-44 sm:w-48 truncate`) cutting live hydration shift from `15px` to `-1px` (`1296 → 1295px`). Added `TC-P3-01` & `TC-P3-02` unit tests.
- **ChatBubble Polish & GPU Motion (`ChatBubble.tsx`, `HeaderBar.tsx`, `ChatControls.tsx`, `FileLightbox.tsx`, `DescribeImageView.tsx`)**: Upgraded `ChatBubble` edit Cancel/Save buttons with `active:scale-[0.97]`, `focus-visible:ring-2`, and `.touch-target-44`, switching mount motion to `transform: "translateY(...)"` + `TRANSITION.EXIT_FAST`; replaced remaining Framer Motion `y`/`scale` shorthands with explicit GPU `transform` strings. Closed live Visual QA gaps (`MobileNavDrawer` reduced-motion `vikini-enter` fade-only & `GalleryDetailDialog` Desktop/Mobile).

## 2026-12-26: Wave 2 (P2) — Layout Thrash Removal, GPU Motion, Reduced-Motion Disclosures & Gallery CLS

- **Layout Padding Removal (`ChatApp.tsx`, `LandingDisclaimer.tsx`, `NovelcrafterStudioApp.tsx`, `PromptStudioApp.tsx`)**: Removed `transition-[padding] duration-300` from main shell containers (verified live `shellTransitions: 0` across `/`, `/?id=...`, `/novelcrafter`, and `/novelcrafter/prompts`).
- **Reduced-Motion Disclosures & GPU Compositing (`SidebarSection.tsx`, `ChapterDraftBeatsCard.tsx`, `ScrollToBottomButton.tsx`, `StreamingActivityBar.tsx`, `MobileNavDrawer.tsx`, `BubbleAvatar.tsx`)**: Switched collapsible disclosures to opacity-only under `useReducedMotion()`; replaced Framer Motion shorthand `x`/`y`/`scale`/`rotate` props with full GPU `transform` strings; added `.touch-target-44` + `active:scale-[0.95]` on `ScrollToBottomButton` and `MobileNavDrawer` close button; replaced ungated `whileHover` on `BubbleAvatar` with CSS `pointer-fine:hover:scale-[1.08]`.
- **Duration, Easing & Gallery CLS (`utilities.css`, `StreamErrorBanner.tsx`, `GemManager.tsx`, `GemPreview.tsx`, `PersonaManager.tsx`, `PersonaPreview.tsx`, `ContextPanelContent.tsx`, `GalleryView.tsx`, `GalleryView.test.tsx`)**: Upgraded `.press-scale`, `.hover-lift`, and `.sidebar-accent-bar` to `cubic-bezier(0.23, 1, 0.32, 1)` (`scaleY(0.2)` + `opacity: 0`); tightened `duration-300` → `duration-200` across 6 UI files (with `motion-reduce:animate-none` on `ContextPanelContent` spinner); kept disabled `galleryModelFilter` mounted during initial load (`TC-P2-04`) to stabilize filter bar layout (`modelDisabled: true → false`).

## 2026-12-26: Wave 1 (P1) — Button Feedback, Overlay Exit, Truncation & Mobile Touch Targets

- **Button Feedback & Tactile Press (`button.tsx`, `DescribeImageView.tsx`, `auth/signin/page.tsx`, `FeatureHeroSection.tsx`, `MessageActions.tsx`, `AppRail.tsx`, `HeaderBar.tsx`, `select.tsx`)**: Added `filter` to `Button` transition; added `type="button"`, `transform`, `focus-visible:ring-2`, and `motion-reduce:animate-none` to `/describe` Analyze button (`activeScale: 0.98`); added `active:scale-[0.97]` + `motion-reduce:animate-none` to Google Sign-In button; aligned `cubic-bezier(0.23,1,0.32,1)` press curves on `FeatureHeroSection` carousel and `MessageActions`; added `motion-reduce:active:scale-100` across `AppRail`/`HeaderBar`/`SelectTrigger` + rotating chevron on `SelectTrigger`.
- **Overlay Exit & Single-Layer Animations (`sheet.tsx`, `SidebarItem.tsx`, `TemplateModal.tsx`)**: Added `data-[state=closed]:animate-out` (`slide-out-to-bottom` / `fade-out-0` reduced-motion) on bottom `SheetContent` (verified live `stillMountedAfter40ms: true`, `vikini-exit` `150ms`) and `SidebarItem` dropdown; removed inner `<motion.div>` duplicate scale animation in `TemplateModal`.
- **Truncation & Mobile Layout (`ComposerLeadingControls.tsx`, `ModelSelector.tsx`, `ImageSectionHeader.tsx`, `StudioComposer.tsx`, `AspectRatioPicker.tsx`, `NovelcrafterLeftNavigator.tsx`, `page-header.tsx`, `GalleryView.tsx`)**: Improved mobile `/` model chip (`G...` → `GPT-OSS 12...`), wrapped all 6 desktop `/images` mode pills cleanly, widened `auto` ratio column (`Tự động` unclipped), added horizontal scroll fade cues on mobile tab/pill bars, stacked `+ Thêm chương` below `Danh sách Chương (N)` to eliminate `Danh sá...`, and kept `PageHeader` mobile actions aligned beside title.
- **Mobile Touch Targets (`.touch-target-44`) (`dialog.tsx`, `sheet.tsx`, `ToastContainer.tsx`, `switch.tsx`, `MessageActions.tsx`, `ComposerSubmitButton.tsx`, `DashboardView.tsx`, `HeaderBar.tsx`, `StudioComposer.tsx`, `GalleryView.tsx`)**: Expanded hit areas to `>= 44×44px` on coarse pointers with `gap-2` spacing and `motion-reduce:transition-none` on `Switch`. Updated `button.test.tsx`, `sheet.test.tsx`, and `page-header.test.tsx`.

## 2026-12-26: P0 Live UX, Button Cursor, Toast Exit, Reduced-Motion & Landmark Fixes

- **Default Button Cursor (`src/app/styles/themes/_shared/base.css`)**: Added `@layer base` rule `button:not(:disabled), [role="button"]:not([aria-disabled="true"]) { cursor: pointer; }` so Tailwind v4 buttons show pointer feedback across all routes (`/` Desktop `23/33 → 0/20` missing cursor, Mobile `10/16 → 0/13`).
- **Toast Exit Easing & Drag Recalc Fix (`src/app/styles/themes/_shared/animations.css`, `src/components/ui/ToastContainer.tsx`)**: Switched `.toast-exit` from `ease-in` (`cubic-bezier(0.4, 0, 1, 1)`) to strong `ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`, `120ms`); replaced parent CSS variable `--toast-drag-x` drag updates with direct `el.style.transform = translate3d(...)` mutations to prevent child style recalc storms.
- **Reduced-Motion Spinners, Skeletons & TypingDots (`src/components/ui/skeleton.tsx`, `src/app/styles/themes/_shared/utilities.css`)**: Added `motion-reduce:animate-none` to `Skeleton`; disabled `.animate-spin` and `.animate-pulse` cleanly under `prefers-reduced-motion: reduce` (verified live `animationName: "none"` on `/gallery`) and kept `.typing-dots span` legible at `scale(0.85); opacity: 0.65` instead of freezing at `scale(0.4); opacity: 0.3`.
- **Landmark A11y & Viewport Overflow (`src/app/features/hub/components/FeaturesHubPage.tsx`, `src/app/page.tsx`)**: Replaced nested `<main>` inside `MainLayout` with `<div>` (clearing all 3 `axe-core` landmark violations on `/features` and `/features?tab=limits`); replaced `w-screen` with `w-full` in `HomePage` Suspense fallback.

## 2026-12-24: NovelCrafter Extended Blueprint/Codex Timeouts, Live Wizard Progress & CJK Leak Detector (Đợt 3)

- **Extended Timeouts & Quota Safety (`stream/route.ts`, `codex-extract/route.ts`, `streamRouting.server.ts`, `novelcrafterStreamRunner.server.ts`, `streamQuotaGuard.server.ts`, `codexExtract.server.ts`, `src/app/api/AGENTS.md`)**: Raised `POST /api/novelcrafter/stream` `maxDuration` from `300` to `600` (line 22) and added `resolveNovelcrafterStreamTimeouts()` (`540s` total / `240s` idle for `wizardTask: "blueprint"` and `bible:outline`; standard `270s` / `180s` otherwise); raised `INFLIGHT_TTL_SECONDS` from `360` to `660` (`+60s` above `maxDuration = 600`); raised `POST /api/novelcrafter/codex-extract` `maxDuration` from `60` to `180` (line 6) and `CODEX_EXTRACT_TIMEOUT_MS` from `50s` to `150s` using fake-timer-safe `AbortController` + `setTimeout`/`clearTimeout` + `raceWithAbortSignal` with strict `!signal?.aborted` `504 CODEX_EXTRACT_TIMEOUT` mapping; updated `src/app/api/AGENTS.md` `maxDuration` tiers (incl. `generate-image/route.ts:51` for `TC-G5`).
- **Blueprint Progress UX & Prompts (`storyWizardStream.ts`, `StoryGuidedWizardCard.tsx`, `storyWizardPrompts.ts`, `chapterDirectorPrompts.ts`)**: Added optional `onThinking` callback separated from `onToken`/return text; upgraded Step 2/3 loading panels via shared `renderStreamLoadingPanel` helper with `m:ss` clock (`tabular-nums`), live `connecting`/`thinking`/`writing` phase status, char counter, `NovelcrafterThinkingDisclosure`, explicit reset on re-run, and Stop button; added concise internal planning hint to Blueprint directive and CJK/Hanzi cleanup rule to `POLISH_LAYER_RULES.anti_slop`.
- **Deterministic CJK Leak Detector, Hygiene & Tests (`chapterHealth.ts`, `ChapterHealthPolishPanel.tsx`, `useWorkshopChatStream.ts`, `vi.ts`, `en.ts`, 13 `*.test.ts(x)`)**: Added script-guarded `detectCjkLeaks()` (`latin >= 50%` & `cjk < 20%`, max 5 snippets, `-6` pts capped at `25`, preserves `score: null` `< 40` words), `--danger` badge with tooltip in `ChapterHealthBar` (hiding `ncHealthDialoguePct` when `score === null`), `[open, hasCjkLeaks]` `anti_slop` guard & CJK snippet list in `ChapterPolishSheet`; changed `useWorkshopChatStream.ts` `"Tóm tắt:"` to `"Summary:"`; added 5 matched 1:1 VI/EN keys; rotated 6 oldest `2026-12-23` entries to `docs/archive/CHANGELOG-legacy.md`; updated 13 co-located test suites (incl. `Loại C` `maxDuration === 180` and TTL `660`).

## 2026-12-24: Chat Vision for Generated Images (Part A & Part B)

- **Part A (`generatedImageVision.server.ts`, `contextBuilder.ts`, `attachmentProcessor.ts`)**: Enabled all 9 vision models (incl. DeepSeek V4.1 Flash Uncensored + `lustify-v8` WebP) to inspect historical generated/edited images (`gen-*`/`edit-multi-*`, `meta.originalOptions.model`) even when `listFiles()` is empty/fails, with 3-segment `userId` ownership, magic-byte MIME, 3-image/`5 MB`/`12 MB` caps, and 0 calls for text-only models.
- **Part B (`chatTools.server.ts`, `openuncensored-stream.ts`, `venice-stream.ts`, `anthropic-stream.ts`, `thought-signatures.ts`, `gemini-stream.ts`)**: Added vision-gated `inlineImages` & protocol guidance, plus same-turn visual injection with round-scoped HTTP 400 fallback across all 4 engines + 10 test suites.

## 2026-12-24: Fix Delete Conversation Timeout (`57014`) & In-Flight Deleting UX

- **DB & Storage (`20261224213000_messages_storage_refs_indexes.sql`, `storageCleanup.ts`, `conversations.ts`, `api/conversations/route.ts`)**: Added partial indexes `idx_messages_storage_refs_conv_id` and `idx_messages_storage_refs_id` + `.not("meta", "is", null)` to fix `57014` timeouts; invalidated cache synchronously after DB delete and deferred best-effort storage cleanup via Next.js 16 `after()`.
- **UI & i18n (`confirmStore.ts`, `confirm-dialog.tsx`, `useConversationMutations.ts`, 6 delete sites, `vi.ts`, `en.ts`)**: Added `loadingLabel`, `settle()` re-entrancy guard, visible `role="status"` spinner, `deletingConversation` key, non-blocking `mutate()`, and `onConfirm` across all 6 delete flows + unit tests.

## 2026-12-24: Venice AI Provider — Mistral Uncensored 1.2 & Lustify v8 (Pro & Admin)

- **Venice Core & Chat (`veniceClient.ts`, `veniceHelpers.ts`, `venice-stream.ts`, `constants.ts`, `modelRegistry.ts`, `modelPicker.ts`, `modelPricing.ts`, `envValidation.ts`, `errors.ts`)**: Added Venice AI direct provider (`https://api.venice.ai/api/v1`, optional `VENICE_API_KEY`, redacted in `errors.ts`). Registered `venice-uncensored-1-2` (`Mistral Uncensored 1.2`, `uiGroup: "mistral"`, alias `mistralai/mistral-uncensored-1.2`, `128K` ctx, `8,192` max out, Vision, Tools, Web Search via `venice_parameters.enable_web_search` + SSE `web_search_citations` persistence, `$0.20/$0.90`, `TIMEOUT_CONFIG.VENICE = 300s`). Wired into `chatStreamCore.ts`, `chatDecisionRouter.server.ts`, and Novelcrafter (`streamProviders.server.ts`, `streamRouting.server.ts`, `NovelcrafterCardMetaBadges.tsx`).
- **Venice Image (`veniceImageService.server.ts`, `modelCapabilities.ts`, `studioAccessPolicy.ts`, `studioHelpers.ts`, `uncensoredPromptGuide.ts`, `generate-image/route.ts`, `chatTools.server.ts`)**: Restored `lustify-v8` (`provider: "venice"`, `POST /api/v1/image/generate`, `<= 1280px`, `variants: 1..4`, `format: "webp"`, `safe_mode: false`, `hide_watermark: true`, `1,500`-char limit, magic-byte validation) alongside OpenUncensored `qwen-image-3-uncensored` & `chroma`. Split `isOpenUncensoredImageModel`/`isVeniceImageModel`/`isUncensoredImageModel` and `hasOpenUncensoredImageKey`/`hasVeniceImageKey`; kept `requiresProRankOnly: true` and batch quota non-bypass (`maxDuration = 300` preserved at line 48).
- **UI, Translations, Migration & Tests (`ModelAvatar.tsx`, `StreamErrorBanner.tsx`, `StudioInspector.tsx`, `StudioComposer.tsx`, `vi.ts`, `en.ts`, `20261224120000_add_venice_uncensored_1_2.sql`)**: Added Lucide `Flame` avatar, localized `VENICE_*` banner errors, 20 matched VI/EN keys (`NP-01`/`NP-02`/`TC-MC-06`), synced `13 -> 14` public models, applied idempotent DML migration granting `venice-uncensored-1-2` strictly to `pro`/`admin`, and updated tests & living docs.

## 2026-12-24: NovelCrafter UI, Sync, Trash Restore, Tiptap & A11y Audit Fixes (Đợt 2)

- **Core Sync, Reconciler, Tiptap & Codex (`promptStudioStore.ts`, `indexedDbDraftStore.ts`, `draftReconciler.ts`, `tiptapMarkdown.ts`, `codexExtract.ts`)**: Fixed `prefer-const` ESLint warning; reset `cachedDb = null` on closed/invalidated IndexedDB and hardened `markIdbDraftSynced()` to re-read once on concurrent writes (advancing `baseVersion`, syncing `chapterVersions`, keeping `dirty: true`, removing legacy `localStorage` only after IDB write or aborting on double-race); preserved full local chapter prose `> 16 KB` as conflict `ChapterSnapshot` entries; escaped/unescaped `\:::` lines inside `sceneBeat` prompts while keeping explicit non-auto `id`; filtered dangling deselected `extract-new-*` relation targets and deduplicated colliding Codex IDs.
- **Trash Restore Sync, Mobile UX & Error Safety (`useNovelcrafterTrash.ts`, `useNovelcrafterStory.ts`, `useStoryHydrationEffect.ts`, `useChapterEditorController.ts`, `useStudioWorkspaceActions.ts`, `useCodexAutoExtract.ts`, `NovelcrafterStudioApp.tsx`, `NovelcrafterLeftNavigator.tsx`, `ChapterHealthPolishPanel.tsx`, `ManuscriptImportModal.tsx`, `NextBeatChoicesCard.tsx`)**: Aborted stale `loadTrash` requests and guarded restore against story switches; bumped external sync revision on Trash Restore so restored chapters appear immediately without reload; invoked `onBeforeFlushRef` before autosave on story switch; prevented mobile Feedback bottom sheet from auto-opening on load/chapter switch; fixed `isInSheet` layout sizing; fixed false `ncPolishOkNote` after `Accept All`, added `ncPolishApplySkippedToast` on skipped edits, returned Promise from `handleExportManuscript`, and added `catch` + `logger.error` + `toast.error` guards on import/auto-extract/next-beat flows.
- **A11y, Load-Lock, Bilingual Copy & Tests (`ChapterSnapshotsModal.tsx`, `WorkshopQuickCodexDialog.tsx`, `StyleStudioCard.tsx`, `StoryGuidedWizardCard.tsx`, `WorkshopContextDock.tsx`, `NovelcrafterRightPane.tsx`, `ChapterFindReplaceBar.tsx`, `NovelcrafterHistoryCardItem.tsx`, `StoryBibleWorkspace.tsx`, `UnifiedCodexWorkspace.tsx`, `storyWizardStream.ts`, `usePromptTestRun.ts`, `useBatchChapterSummarizer.ts`, `useBeatByBeatDrafter.ts`, `vi.ts`, `en.ts`, 10 unit test files, `tests/e2e/novelcrafter.spec.ts`)**: Added missing `DialogDescription` nodes (clearing Radix warnings); balanced `StyleStudioCard` summary bar in `custom`/`match` modes; added accessible `aria-label`/`aria-pressed` and tab roving focus; locked `StoryBibleWorkspace` and `UnifiedCodexWorkspace` mutations under `isLoadLocked`; added 19 matched 1:1 VI/EN keys and wired localized stream error fallbacks; expanded 10 unit test suites (incl. `TC-W2-13` Loại C) and tightened Playwright E2E Tests 3, 5, and 6.

## 2026-12-24: NovelCrafter Prompt Engine & Uncensored Stream Reliability Upgrade (Đợt 1)

- **Prompt Craft, Exemplars & Language Purity (`storyConstants.ts`, `outputContracts.ts`, `stylePresets.ts`, `beatDrafter.ts`, `promptDirectiveDefaults.ts`, `storyBibleDependencies.ts`, `contextBudget.ts`, `pruneStoryBibleForStream.ts`, `xmlPreviewTags.ts`, `featureDirectives.ts`, `promptBuilder.ts`, `storyWizardPrompts.ts`, `chapterDirectorPrompts.ts`)**: Added leaf SSOT `ProviderChatMessage`, `POV_LABELS`, and `TENSE_LABELS` in `storyConstants.ts` (`AF-02`/`AF-05` clean); added `OUTPUT_SCRIPT_PURITY_RULE` and expanded `ANTI_AI_SLOP_RULES` (EN/VI clichés, neutral script-purity guard banning stray Hanzi/CJK, gritty-fiction neutrality); preserved `buildOutputLanguageRule("off") === ""` with neutral script-mirroring cues; injected XML-safe bilingual `<style_exemplar>` for all 8 presets (and sentence-sliced `styleSample <= 600` chars in `match` mode, dropped whole before plot/character trimming in `contextBudget.ts`); added `buildRecencyVoiceLock()` before `languageRule` (`TC-P01`); added Anti-Verbatim-Echo & Anti-Rushing rules; fixed container vs. leaf single-pass XML unescaping in Story Wizard & Chapter Director parsers.
- **Task-Aware Sampling, SSE Timeout Guards & Multi-Turn Workshop Chat (`streamRouting.server.ts`, `streamProviders.server.ts`, `novelcrafterStrataProvider.server.ts`, `novelcrafterStreamRunner.server.ts`, `workshopChatPrompt.ts`, `workshopChat.server.ts`, 18 `*.test.ts`)**: Added `resolveNovelcrafterExecutionProfile()` (`thinkingMode: "minimal" | "light" | "default"`, `temperature` scoped strictly away from Gemini 3/4, Anthropic Direct, and OpenRouter Claude fallback, plus OpenUncensored `reasoning_effort` & min-temp floor for always-on reasoning models); added `createStreamTimeoutGuard()` (`270s` total / `180s` idle resetting on `thinking` + `token`), `raceWithAbortSignal()`, mid-stream timeout-swallow guard, `STREAM_TIMEOUT` priority + 7-code client-safe `AppError` allowlist + dual `redactApiSecrets(redactAlertContext(...))`; migrated Workshop Chat to normalized native multi-turn `messages[]` across all 6 providers; updated all 18 co-located tests (`TC-01`..`TC-10`, `NP-01`..`NP-06`, `AF-01..AF-07`).

## 2026-12-24: Add MiMo V2.6 Flash Uncensored (Thinking) for Pro & Admin

- **Registry, Pricing & OpenUncensored Helpers (`constants.ts`, `modelRegistry.ts`, `modelPicker.ts`, `modelPricing.ts`, `openUncensoredHelpers.ts`)**: Registered `MODEL_IDS.MIMO_V26_FLASH_UNCENSORED` (`mimo-v2.6-flash-uncensored-thinking`, `MiMo V2.6 Flash Uncensored (Thinking)`, `uiGroup: "mimo"`, `1M` context, `65,536` max output, `category: "reasoning"`, `isFree: false`, Text-only, built-in reasoning). Added `$0.462 / $1.50 / $0.15` starting-rate pricing (`PRICING_LAST_UPDATED = "2026-12-24"`, `isStartingRate: true`) and added MiMo to `isReasoningActiveForModel()` to enforce the `16,384` `max_tokens` floor without sending `reasoning_effort`.
- **UI, Translations, Migration & Tests (`ModelAvatar.tsx`, `vi.ts`, `en.ts`, `20261224000000_add_mimo_v26_flash_uncensored_thinking.sql`, 13 test suites, docs)**: Added decorative Lucide `Zap` avatar (`data-testid="mimo-logo"`), matched VI/EN copy (`No-USD` `TC-MC-06`, synced `12` → `13` public models), applied idempotent DML migration granting MiMo strictly to `pro`/`admin` ranks in `public.rank_configs.allowed_models`, updated 13 co-located test suites, and refreshed `docs/models.md`, `docs/features.md`, `docs/overview.md`, and `docs/database-schema.md`.

## 2026-12-24: Migrate Syntax Highlighting Tokens (`hljs.css`) to CSS `light-dark()`

- **CSS Theme Tokens (`src/app/styles/themes/_shared/hljs.css`)**: Consolidated the 8 `--hljs-*` variables and removed the duplicated 5-theme `.theme-*-light` override selector list by switching to native CSS `light-dark(<light>, <dark>)`, driven by each theme's existing `color-scheme` declaration. Kept `base.css`, the 5 family theme files, and WCAG regex tests untouched.
- **Governance (`src/components/AGENTS.md`)**: Codified the Modern Plain CSS guideline for newly written `src/app/styles/**` rules (Native CSS Nesting for state selectors, Media Queries Level 4 range syntax, and `light-dark(<light>, <dark>)` for pure `<color>` shared tokens, while keeping non-color tokens, the 5 family theme palettes, and regex-parsed WCAG blocks on explicit selectors).

## 2026-12-24: Novelcrafter AI Output Language Setting (`off` / `vi` / `en`)

- **Language Control & Zero-Injection (`storyConstants.ts`, `outputContracts.ts`, `promptStudioSettings.ts`, `promptStudioStore.ts`, `streamSchemas.ts`, `streamRequestBody.ts`, `storyWizardPrompts.ts`, `chapterDirectorPrompts.ts`, `featureDirectives.ts`, `workshopChatPrompt.ts`, `promptStudioPreview.ts`, `promptTestRunRequest.ts`, `storyWizardStream.ts`, `useWorkshopChatStream.ts`, `usePromptStudioController.ts`, `usePromptTestRun.ts`)**: Added Novelcrafter-only `aiOutputLanguage` (`"off"` | `"vi"` | `"en"`, default `"off"`) stored in `PromptStudioSettings` (local + encrypted cloud sync). `"off"` injects zero language directive across Novelcrafter streams, Story Wizard, Next-Beat Choices, 1-Click AI Polish, and Workshop Chat; `"vi"`/`"en"` force natural Vietnamese/English while preserving XML tags and structural tokens verbatim.
- **Settings UI, Translations & Tests (`NovelcrafterAiSettingsWorkspace.tsx`, `vi.ts`, `en.ts`, `*.test.ts`, `tests/e2e/novelcrafter.spec.ts`)**: Added 3-option segmented radiogroup in AI Settings `Defaults` tab with 5 matched 1:1 VI/EN keys, unit tests across 8 files, and E2E assertions in Tests 1 & 7 (`7/7` pass).

## 2026-12-23: Replace Retired `lustify-v8` with `qwen-image-3-uncensored`

- **Registry, Access & Legacy Coercion (`modelCapabilities.ts`, `constants.ts`, `studioAccessPolicy.ts`, `studioHelpers.ts`, `useImageGenController.ts`)**: Replaced `lustify-v8` with `qwen-image-3-uncensored` (`Qwen Image 3 Uncensored`, `create`-only, `0` refs, `1,500`-char prompt, `pro`/`admin` only, never unlocked by Gemini BYOK). Kept `"lustify-v8": "Lustify v8 (Legacy)"` in `LEGACY_DISPLAY_NAMES`, added `resolveRetiredImageModelReplacement()`, and added `Object.hasOwn` guards on `LEGACY_DISPLAY_NAMES`, `RETIRED_IMAGE_MODEL_REPLACEMENTS`, and `OPENUNCENSORED_ASPECT_MAP`.
- **Chat Tool, Prompt Guide & Bilingual Copy (`chatTools.server.ts`, `uncensoredPromptGuide.ts`, `vi.ts`, `en.ts`, `docs/models.md`)**: Updated automatic in-chat `generate_image` tool schema/protocol and Guard 4 (blocking `basic + BYOK` requests for retired `lustify-v8` with `REQUIRES_PRO_OR_ADMIN_RANK`); added 5 keyword groups (incl. `Chữ & Biển hiệu` / `Text & Signage`) and 4 curated samples `<= 1500` chars; localized `vi.ts` (`"chi tiết cao / không kiểm duyệt"`) and `en.ts` (`"high detail / uncensored"`); updated 30 co-located test suites and rotated the 9-entry `2026-12-22` block to `CHANGELOG-legacy.md`.

## 2026-12-23: Vietnamese Translation Audit Remediation & Bilingual Rules

- **Governance (`02-bilingual-writing.md`, `add-translation/SKILL.md`)**: Added 4 VI quality rules and Glossary terms (`Hạng tài khoản`, `Nâng độ phân giải`, `Độ mờ đục`, `Preset`, `Thẻ Codex`, `Nhãn`, `Embedding`).
- **Copy & Tests (`vi.ts`, `templates.ts`, `download.ts`, `codexMigration.ts`, `helpTopics.ts`, `*.test.*`)**: Fixed Groups 1–5 audit defects, added `NP-01..NP-04` checks, updated 3 Loại C selectors; `en.ts` and `legacyNotice.ts` unchanged.

## 2026-12-23: Fix Codex Auto-Extract Invalid JSON on Reasoning Models & Polish Vietnamese Copy

- **Codex Auto-Extract Resilience (`codexExtract.ts`, `codexExtract.server.ts`, `useCodexAutoExtract.ts`, `CodexAutoExtractModal.tsx`, `UnifiedCodexWorkspace.tsx`)**: Passed `thinkingMode: "minimal"` and strict RFC 8259 prompt caps (<= 15 entries/updates) + `finishReason` warn log; upgraded `extractJsonObjectFromModelText` with fenced scanning, string-aware balanced braces, newline/trailing-comma repair, and truncated-item salvage; switched `reconcileCodexExtractProposals` to per-item normalization (`null`s, aliases, casing); mapped `CODEX_EXTRACT_INVALID_JSON` / `>= 500` to localized copy + inline `role="alert"` banner; added unit tests & CoALA lesson.
- **Vietnamese Copy Polish (`vi.ts`, `en.ts`, `novelcrafter.spec.ts`, `NovelcrafterHelpButton.test.tsx`)**: Replaced literal calques (`Diff xanh/đỏ`, `Snapshot`, `Beat`, `Chuốt` → `Trau chuốt`, etc.) and updated stale delete/snapshot copy (`30-day Trash Bin`, `15` snapshots).
- **Story Wizard Idea Fix (`pruneStoryBibleForStream.ts`, `streamSchemas.ts`, `featureDirectives.ts`, `storyWizardPrompts.ts`, `StoryGuidedWizardCard.tsx`)**: Kept `braindump` (and `blueprint` style) for `wizardTask` `interview`/`blueprint`, removed `customInstruction` fallback, added `<story_idea>` fidelity rules, and asserted request body in unit + E2E tests.

## 2026-12-23: Novelcrafter Phase 8B — Gemini BYOK Vault, Cloud Prompt Studio Sync, 30-Day Trash Bin & 15-Snapshot Cap

- **Gemini BYOK Vault (`modelRegistry.ts`, `errors.ts`, `decisionsClient.ts`, `streamProviders.server.ts`, `novelcrafterStreamRunner.server.ts`, `workshopChat.server.ts`, `collectNovelcrafterText.server.ts`, `codexExtract.server.ts`, `quickCheck.server.ts`, 4 API routes, `NovelcrafterAiSettingsWorkspace.tsx`)**: Added fail-closed `isGeminiProviderModel()`, `/AIza.../` redaction, route-layer `resolveUserByokKey` injection across all 4 Novelcrafter AI routes (zero AF-06 cross-feature edges), Gemini-only quota bypass, fail-closed `BYOK_VAULT_CORRUPTED`, BYOK status hydration (`fetchStatus()`), and compact status card in `Defaults` tab.
- **Cloud Prompt Studio Sync (`20261223120000`, `promptStudioSettings.ts`, `promptStudioPersistence.server.ts`, `/api/novelcrafter/prompt-studio`, `promptStudioStore.ts`, `providers.tsx`, `usePromptStudioController.ts`, `PromptStudioApp.tsx`, `NovelcrafterStudioApp.tsx`)**: Added AES-256-GCM encrypted `public.user_prompt_studio_settings` table with deny-by-default RLS and mandatory CAS `expectedVersion >= 0`; persist v2 (`ownerHash`, `cloudVersion`), single-flight hydration (`await ensurePromptStudioHydrated()` first), `800ms` debounce, `409` auto-merge from `json.error.serverSettings`, and `isSuppressingLocalPersist` preserving legacy v1 presets on initial unauthenticated mount.
- **30-Day Encrypted Trash Bin & 15-Snapshot Cap (`20261223120000`, `storyConstants.ts`, `chapters/[chapterId]/route.ts`, `trashSchemas.ts`, `trashPersistence.server.ts`, `/api/novelcrafter/trash`, `/api/cron/cleanup`, `useStorySaveTriggers.ts`, `useNovelcrafterTrash.ts`, `NovelcrafterTrashModal.tsx`, `vi.ts`, `en.ts`)**: Raised `MAX_CHAPTER_SNAPSHOTS` from `5` to `15` (and `PATCH` / `trash` body caps to `2 MiB`); added encrypted `public.novelcrafter_trash_items` with atomic claim-restore + rollback re-insert, `version: 1` on colliding chapter IDs, legacy Codex preservation, archive-first deletion, `saveNow(): Promise<boolean>` restore guard, Footer + Menu triggers (keeping `NovelcrafterTopBar` at `5` controls), cron purge hook, and 44 matched 1:1 VI/EN keys.

## 2026-12-23: Automatic In-Chat Image Generation Tool (`generate_image`) for OpenUncensored, Gemini & Claude

- **Per-Request Tool Layer (`chatToolTypes.ts`, `chatTools.server.ts`, `openUncensoredHelpers.ts`, `contextBuilder.ts`)**: Added `generate_image` tool across OpenUncensored, Gemini Native, and Direct Claude with contextual model selection (`lustify-v8`, `chroma`, `gemini-nano-banana-3`, `gemini-nano-banana-2.1`). Enforced 7 server guards (ephemeral block, `MAX_CHAT_IMAGE_CALLS_PER_TURN = 2`, strict `evaluateImageStudioAccess` preventing Gemini BYOK from unlocking OpenUncensored, `1500`/`4000`-char caps, shared `image-gen:${userId}` rate limit, abort signal, and `redactApiSecrets` / `redactAlertContext`), kept `functionRegistry.ts` stateless, kept `ALLOWED_CROSS_FEATURE_EDGES.size === 25`, and preserved Turn 2 role alternation for image-only assistant messages.
- **Multi-Round Streaming & Rollback Safety (`openuncensored-stream.ts`, `anthropic-stream.ts`, `anthropic-tool-helpers.ts`, `gemini-stream.ts`, `post-processing.ts`, `chatStreamCore.ts`)**: Added OpenUncensored `delta.tool_calls` accumulation with per-round `reasoning_content` replay, `toolChoice: "none"`, `safeParseToolArgs`, and pre-token 400 fallback; Anthropic verbatim `assistantBlocks[]` order (`thinking` + `signature_delta`, `redacted_thinking`, `server_tool_use` 128KB cap, `*_tool_result`, `claudeMaxTokens`, `tool_choice: { type: "none" }`); Gemini per-round `roundResponseParts` and `cachedContent` / `functionCallingConfig: NONE`; unified `savePartialOnce()` and `start()`'s `finally`-only `cleanupUnpersistedImages`.
- **Unified Persistence, Branch-Safe Cleanup & Live UI (`storageCleanup.ts`, `conversations.ts`, `messages.ts`, `gallery/[id]/route.ts`, `streamActivity.ts`, `useChatStream*`, `useChatPartialPersistence.ts`, `useChatScroll.ts`, `ChatBubble.tsx`, `StreamingActivityBar.tsx`, `ChatMessagesArea.tsx`, `vi.ts`, `en.ts`, `docs/contracts.md`, `streaming-patterns/SKILL.md`)**: Persisted `meta.generatedImages[]` on assistant messages, extracted fail-closed `filterUnreferencedUserStoragePaths` across all 3 deletion paths (`deleteConversation`, `cleanupMessageStorageBestEffort`, `DELETE /api/gallery/[id]`), preserved conversation text when removing images from mixed chat messages in Gallery, added `imageGenStatus`/`generatedImage` SSE events, live `StreamingActivityBar` model label, inline `<ImageGenPreview>`, and stop-before-text reload hydration avoiding 8s Continue stalls and 400 empty POSTs.

## 2026-12-23: OpenUncensored Image Models (`lustify-v8`, `chroma`), Chat Image Mode Selector & DeepSeek `1214` Upgrade

- **QA Fixes & Next.js Security Upgrade (`uncensoredPromptGuide.ts`, `generate-image/route.ts`, `StudioComposer.tsx`, `UncensoredPromptGuideSheet.tsx`, `package.json`)**: Fixed `togglePromptKeyword()` delimiter mismatch so keywords separated by `\n`/`\r\n`/`;` remove cleanly (including duplicates); persisted clean `finalPrompt` instead of internal `styleInstruction` for OpenUncensored outputs; subtracted `negativePrompt` suffix length from `UncensoredPromptGuideSheet`'s budget, aligned counter to `effectivePrompt.trim().length`, and checked `cap.maxReferenceImages === 0` for the attach tooltip; added unmount timeout cleanup and `role="tabpanel"`/`aria-controls`/`aria-labelledby` linkage; archived both completed plans to `docs/plans/archive/`; upgraded `next` and `@next/bundle-analyzer` from `^16.5.1` to `^16.5.3` (`CVE-2026-154801` / `154800` / `154799`).
- **Uncensored Prompt Guide & Keyword Sheet (`uncensoredPromptGuide.ts`, `UncensoredPromptGuideSheet.tsx`, `StudioComposer.tsx`, `ImageGenStudio.tsx`, `ChatControls.tsx`, `vi.ts`, `en.ts`)**: Added model-tailored responsive Sheet (3 tabs: Keywords, Sample Prompts with Use/Copy + aspect ratio suggestion, Formula & Tips Guide) rendered strictly when `lustify-v8` or `chroma` is selected (`return null` for Gemini models), with 1,500-char guard and 59 matched VI/EN translation keys.

- **OpenUncensored Image Models (`modelCapabilities.ts`, `studioAccessPolicy.ts`, `openUncensoredImageService.server.ts`, `generate-image/route.ts`, `studioPersistence.server.ts`, `studioMediaValidation.ts`, `studioHelpers.ts`, `studioNetworkHelpers.ts`, `constants.ts`)**: Added `lustify-v8` (`Lustify v8` — `photorealistic / uncensored`) and `chroma` (`Chroma` — `general / uncensored`) via `POST https://api.openuncensored.com/v1/images/generations` (`response_format: "b64_json"`, magic-byte PNG/JPEG/WebP validation, 1,500-char prompt limit, `create`-only, 0 reference images); strictly gated to `pro`/`admin` ranks (`403 REQUIRES_PRO_OR_ADMIN_RANK`, never unlocked by Gemini BYOK) and fixed batch quota bypass in `/api/generate-image` (`!usesGeminiByokForGeneration`).
- **Image Studio & Chat Image Mode UI (`StudioInspector.tsx`, `StudioComposer.tsx`, `ImageGenStudio.tsx`, `useStudioSettings.ts`, `useImageStudioActions.ts`, `studioActionExecution.ts`, `useImageGenStudio.ts`, `ChatImageModelSelector.tsx`, `useAllowedModels.ts`, `useImageGenController.ts`, `ChatApp.tsx`, `chatControlsProps.ts`, `ChatControls.tsx`, `InputForm.tsx`, `vi.ts`, `en.ts`)**: Added both models with exact bilingual descriptions and capability gating in Image Studio; prevented orphaned temp uploads when switching models or choosing photo templates; added `ChatImageModelSelector` and 1,500-char counter/guard inside regular Chat Image Mode with `originalOptions.model` preservation on Regenerate/Edit and `isAuthed`-gated BYOK status fetch.
- **DeepSeek V4.1 Flash `1214` Upgrade (`constants.ts`, `modelRegistry.ts`, `modelPricing.ts`, `20261223000000_upgrade_deepseek_1214.sql`, `docs/models.md`)**: Upgraded `MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED` from `1017` to `1214` (`$0.33 / $1.32 / $0.015` per 1M), preserved legacy `1017` alias in `MODEL_ALIASES`, added idempotent migration updating `rank_configs.allowed_models` and `profiles.default_model`, and updated co-located tests across core, API, Image Studio, and Chat.

## 2026-12-23: Story Bible Rewrite Written-Chapters Grounding & Live AI Streaming Feedback

- **Written-Chapters Grounding (`writtenChaptersContext.ts`, `storyConstants.ts`, `streamSchemas.ts`, `streamRequestBody.ts`, `promptBuilder.ts`, `featureDirectives.ts`, `NovelcrafterStudioApp.tsx`)**: Added leaf-level `countWrittenChapters()`, `buildWrittenChaptersContext()`, and `formatWrittenChaptersXmlBlock()` (fair water-filling, 60/40 head+tail slicing before XML escaping, inline beat stripping); wired `chapters` from `NovelcrafterStudioApp` into `writtenChapters` for `bible:synopsis` and `bible:outline`, added `<preceding_prose>` grounding for `bible:scenes` rewrite, and relaxed the empty-section rewrite guard when written manuscript content exists.
- **Live Story Bible Streaming Feedback (`novelcrafterStreamStore.ts`, `novelcrafterStreamTypes.ts`, `novelcrafterStreamHelpers.ts`, `StoryBibleStreamingStatusCard.tsx`, `StoryBibleSectionCard.tsx`, `StoryBibleWorkspace.tsx`, `ChapterDraftBeatsCard.tsx`, `vi.ts`, `en.ts`)**: Exposed `bibleTarget` and `actionMode` in streaming metadata; pinned the Story Bible streaming banner outside the scroll container; added per-card `StoryBibleStreamingStatusCard` (spinner, `m:ss` elapsed clock, connecting/thinking/writing phases, thinking disclosure, inline Stop button), active spinners/labels on `Generate`/`Rewrite`/`Beats`/`Summarize`, auto-open for collapsed target sections, and rewrite hints/disabled `Run` guard with 7 matched VI/EN translation keys.

---

## 2026-12-23: Novelcrafter Workshop Chat 2.0 — AI Co-Writer Upgrade

- **Story-Aware Prompting & Helpers (`workshopHelpers.ts`, `workshopChatPrompt.ts`)**: Injected `<story_format>`, `<pov_tense>`, `<style_guidelines>` (`resolveEffectiveStylePrompt` incl. Style DNA & `ANTI_AI_SLOP_RULES`), optional `autoMatchCodex` (`resolveCodexContextForChapter`, keeping `visibleToAI` and `privateNotes` guards), `roleMode` (`free` | `plotter` | `editor` | `dialogue`), and `30,000`-char excerpt cap for short stories; added context-aware starter prompts, `@mention` parser/extractor, smart conversational preamble/outro cleaner (`extractCleanWorkshopExcerpt`), and `localStorage` per-story side threads (max `6`, main thread synced to Supabase).
- **Co-Writer UX & Components (`WorkshopMessageMarkdown.tsx`, `WorkshopContextDock.tsx`, `NovelcrafterWorkshopChatPane.tsx`, `NovelcrafterRightPane.tsx`, `NovelcrafterWriteStage.tsx`, `NovelcrafterStudioApp.tsx`, `useWorkshopChatStream.ts`, `useStoryPhase4Mutators.ts`, `vi.ts`, `en.ts`)**: Replaced empty dead space with 4 clickable starter cards; added compact 2-row header (thread selector + `+` + `Live Brainstorm` + role pills + token meter), rich Markdown rendering (`react-markdown` + `remark-gfm`), smart auto-scroll with floating scroll-to-bottom button, 2-group message action bar (`+ Beats` / `+ Bản thảo` / `+ Codex` | `Copy` / `Regenerate` / `Delete`), collapsible context dock hiding redundant One-Shot chips, `@mention` autocomplete popover, and 33 matched 1:1 VI/EN translation keys.
- **Verification & Visual QA (`workshopHelpers.test.ts`, `workshopChatPrompt.test.ts`, `NovelcrafterWorkshopChatPane.test.tsx`, `tests/e2e/helpers/mock-novelcrafter.ts`, `tests/e2e/novelcrafter.spec.ts`)**: Passed `8/8` Playwright Visual QA captures (Desktop `1440×900` & Mobile `375×812` × Dark/Light, `0` overflow, `0` serious/critical `axe-core` issues) after compact header and `rows={2}` placeholder polish.

## 2026-12-23: Novelcrafter Phase 8A — Multi-Tab Sync, Human-Readable Diff, Snapshot A vs B, Preset JSON, Manuscript Import/Export (PDF) & Functional E2E

- **Multi-Tab Sync & Readable Conflict Diff (`storyTabSync.ts`, `storyRecoveryHelpers.ts`, `useStoryLifecycleListeners.ts`, `useStoryPersistenceLifecycle.ts`, `useNovelcrafterStory.ts`, `NovelcrafterStudioApp.tsx`, `conflictDiff.ts`)**: Added `BroadcastChannel` sync (`vikini:novelcrafter:story-sync`) that broadcasts saved `(storyId, version, updatedAt, chapterVersions)`, auto-reloads clean tabs, and renders a non-destructive reload banner on dirty tabs; replaced raw `JSON.stringify` output in `formatBibleForDiff` with structured readable sections for `characterCards`, `worldElements`, `outlineItems`, `codexEntries` (`privateNotes` + resolved relation names), and `plotMatrix`.
- **Snapshot A vs B & Preset JSON (`ChapterSnapshotsModal.tsx`, `promptStudioSettings.ts`, `promptStudioStore.ts`, `usePromptStudioController.ts`, `PromptStudioPresetBar.tsx`, `NovelcrafterAiSettingsWorkspace.tsx`)**: Added Snapshot A vs Snapshot B comparison selector and word-count delta badge (fixed light-mode `color-contrast` via `text-(--text)` + border/decoration tokens); added 512 KB-capped Prompt Studio Preset JSON export/import with case-insensitive name deduplication.
- **Manuscript Importer & Export Studio with Print-Ready PDF (`manuscriptImporter.ts`, `pdfExporter.ts`, `manuscriptExporter.ts`, `docxExporter.ts`, `epubExporter.ts`, `ManuscriptImportModal.tsx`, `ManuscriptExportModal.tsx`, `exportManuscriptAction.ts`, `NovelcrafterTopBarMenu.tsx`, `NovelcrafterTopBar.tsx`, `useStudioWorkspaceActions.ts`, `NovelcrafterModalsHost.tsx`, `vi.ts`, `en.ts`)**: Added `.docx` (dynamic `jszip` `word/document.xml` parser), `.md`, and `.txt` manuscript importer with auto chapter-splitting (`Append` / `Replace` / `New Story`); added selective chapter filtering plus `authorName` and `dedication` metadata across `.md`/`.txt`/`.docx`/`.epub`/`.pdf`; added print-layout PDF export via hidden iframe; added 45 matched 1:1 VI/EN translation keys.
- **Functional E2E & Visual QA (`tests/e2e/helpers/mock-novelcrafter.ts`, `tests/e2e/novelcrafter.spec.ts`)**: Added 5 Playwright E2E journeys (Wizard One-Shot, Next-Beat Choices, Style Studio, 1-Click AI Polish + Snapshot A vs B, Manuscript Import/Export); passed Visual QA `10/10` Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light captures (`0` overflow, `0` serious/critical `axe-core` issues) after mobile label/footer and contrast polish.

## 2026-12-23: Novelcrafter Phase 7 — Beat-by-Beat Drafter, 3 Next-Beat Choices, Chapter Health & AI Polish, Batch Summarize & Quick Check History

- **Beat-by-Beat Chapter Drafter (`beatDrafter.ts`, `useBeatByBeatDrafter.ts`, `BeatProgressStrip.tsx`, `storyWizardStream.ts`)**: Added per-beat word target budgeting (`[350, 900]` words/beat) and sequential single-beat or full-chapter auto-draft orchestration with live prose streaming, pre-run Snapshot safety, Pause/Stop, interactive numbered beat pills, and optional post-chapter auto-summarize (`autoSummarize` default ON).
- **3 Next-Beat Choices (`chapterDirectorPrompts.ts`, `NextBeatChoicesCard.tsx`, `storyConstants.ts`, `streamSchemas.ts`, `featureDirectives.ts`, `promptBuilder.ts`)**: Extended `NOVELCRAFTER_WIZARD_TASKS` with `next_choices` and `polish` (keeping `ALL_PROMPT_ACTION_KEYS` at `38` and `writeLength` limits unchanged); added 3-direction selector (`tension` / `twist` / `emotion`) beneath the manuscript editor that appends the chosen beat and drafts it immediately.
- **Chapter Health & 1-Click AI Polish (`chapterHealth.ts`, `ChapterHealthPolishPanel.tsx`)**: Added deterministic local health scoring (`0..100`, VI/EN AI-slop cliché scan, dialogue ratio, repeated openers) + `ChapterHealthBar` + responsive `ChapterPolishSheet` (`side="responsive"`) with 3 selectable polish layers, verbatim-quote guard, inline red/green word-level diffs (reusing `computeWordDiff`), and single / Accept All (auto-creating a backup Snapshot first).
- **Batch Summarize, Quick Check History & Bilingual Copy (`useBatchChapterSummarizer.ts`, `quickCheckHistory.ts`, `useChapterQuickCheck.ts`, `CrossChapterFeedbackPanel.tsx`, `ChapterAiToolMenus.tsx`, `ChapterAiToolbar.tsx`, `ChapterQuickCheckDialog.tsx`, `NovelcrafterQuickCheckHost.tsx`, `vi.ts`, `en.ts`)**: Added 1-click batch summarize for missing-summary chapters inside Cross-Chapter Feedback; persisted latest 10 Quick Check runs per story in `localStorage` with `"Kết quả gần nhất"` badge; added 44 matched 1:1 VI/EN keys; fixed `BeatProgressStrip` mobile wrap caught during Playwright Visual QA (`8/8` Desktop & Mobile × Dark/Light captures, `0` overflow, `0` serious/critical `axe-core` issues).

## 2026-12-23: Novelcrafter Phase 6 — One-Shot/Short-Story Mode, Guided AI Story Wizard, Style Studio & Anti-AI-Slop

- **Story Format & Adaptive Short-Story Context (`storyConstants.ts`, `storySchemas.ts`, `storyBibleLimits.ts`, `contextBudget.ts`, `streamSchemas.ts`, `promptBuilder.ts`, `storyCrudActions.ts`)**: Added backward-compatible `storyFormat` (`one_shot` | `short_series` | `novella` | `novel`), `targetChapterWords` (`500..6000`), `stylePresetId`, `styleSample`, `styleDna`, and `antiAiSlop` fields on `StoryBibleSchema` (encrypted via existing `story_bible_encrypted` — zero DB migration); boosted `previousChapterTailChars` up to `28,000` chars (Zod cap `30,000`) for short stories on medium/large/xl models; emitted `<story_format>` guidance in planning/drafting prompts.
- **Style Studio & Anti-AI-Slop Engine (`stylePresets.ts`, `storyBibleDependencies.ts`, `pruneStoryBibleForStream.ts`, `featureDirectives.ts`, `StyleStudioCard.tsx`)**: Wired previously unused `styleMode` (`featured` | `match` | `custom`) into prompt assembly; added 8 curated literary presets with sample excerpts, Style DNA extraction from pasted prose (`wizardTask: "style_dna"` with `styleSample` stripped on normal streams), and default-on `ANTI_AI_SLOP_RULES` appended to prose generation unless `antiAiSlop: false`.
- **Guided AI Story Wizard & One-Shot UI (`storyWizardPrompts.ts`, `storyWizardStream.ts`, `StoryGuidedWizardCard.tsx`, `StoryBibleWorkspace.tsx`, `ChapterEmptyStateActions.tsx`, `ChapterEditorWorkspace.tsx`, `NovelcrafterViewTabs.tsx`, `NovelcrafterLeftNavigator.tsx`, `NovelcrafterWriteStage.tsx`, `NovelcrafterViewPanel.tsx`, `NovelcrafterStudioApp.tsx`, `vi.ts`, `en.ts`)**: Added 3-step AI Story Wizard (Idea + Format/Words/Tones → AI Interview → Blueprint Preview & 1-click Apply) on fresh empty stories; hid `Outline`/`Plot Matrix` tabs in 1-chapter One-Shot mode; converted Left Navigator into a Scene Beats Outline with word-target progress bar (fixed 2-row header truncation caught in Visual QA); added 108 matched 1:1 VI/EN keys.
- **Verification & Visual QA**: Added co-located tests (`stylePresets.test.ts`, `storyWizardPrompts.test.ts`, `storyWizardStream.test.ts`, `StyleStudioCard.test.tsx`, `StoryGuidedWizardCard.test.tsx`, plus extensions across `storySchemas`/`storyBibleLimits`/`pruneStoryBibleForStream`/`storyBibleDependencies`/`contextBudget`/`streamSchemas`/`featureDirectives`/`promptBuilder`); Playwright Visual QA across `12/12` Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light captures (`0` horizontal overflow, `0` serious/critical `axe-core` violations).

---

## 2026-12-22: CSS Units Standardization (`rem` Typography, `dvh` Overlays & Lint Governance)

- **Typography, `cn()` & ESLint**: Migrated 17 UI files (36 `text-[...px]` tokens) to Vikini 3.0 tokens/`rem` (incl. `ChapterManuscriptEditor` `em`-scaled prose), extended `src/lib/utils/cn.ts` (`extendTailwindMerge` for `text-13`) + `cn.test.ts`, added `vikini-design/no-px-font-size` + tightened `no-sub-12px-text` (`scripts/vikini-design-lint.mjs`, `eslint.config.mjs`, tests), and aligned `InputForm.test.tsx`/`SmartCode.test.tsx` (Loại C).
- **Viewport `dvh` & Governance**: Migrated 18 overlay/stage files (26 lines) from `vh` to `dvh` and removed `max-h-screen` from 3 admin dialogs (`GemsManager`, `PersonasManager`, `RankModelsModal`) to inherit `100dvh` (keeping `ChatApp.tsx` `pt-[12vh] md:pt-[18vh]` to prevent scroll CLS); documented rules in `src/components/AGENTS.md`.

---

## 2026-12-22: Button Standards & UX Upgrade

- **Primitive & Touch Target (`button.tsx`, `utilities.css`, `button.test.tsx`)**: Added `loading?: boolean` to `Button` (width-preserving `opacity-0 select-none gap-[inherit]` wrapper preserving `axe-core` `button-name`, centered `Loader2` `motion-reduce:animate-none`, `disabled`/`aria-busy`/`data-loading`, direct children when idle so flex `gap-*` stays intact, `{...props}` before invariants, and safe `asChild` single-child cloning clearing child `onClick` and forcing `tabIndex={-1}`); added `.touch-target-44` (`44×44px` `::after` under `@media (pointer: coarse)` in `@layer components`).
- **Modals, Forms & Bilingual Hints (`confirm-dialog.tsx`, `CreateProjectModal.tsx`, `AddUserDialog.tsx`, `ChatModalsSection.tsx`, `PersonaEditor.tsx`, `en.ts`, `vi.ts`, tests)**: Adopted `<Button loading>` with `role="status"` SR announcement in `ConfirmDialogHost`; added `submittingRef` re-entry guards and close/input locking in `CreateProjectModal`/`AddUserDialog`; added `noValidate` + `aria-invalid`/`aria-describedby` in `AddUserDialog`; fixed Rename modal CTA `t("save")` → `t("rename")` + Enter guard (Loại C); added 4 matched VI/EN disabled-reason hint keys (`projectNameHintRequired`, `renameChatHintRequired`, `personaSaveHintNameRequired`, `personaSaveHintNoChanges`).
- **Governance (`src/components/AGENTS.md`)**: Documented Button Standards (`<= 5,350B`, `0` GFM tables) covering single primary CTA, action verbs, `loading`, `.touch-target-44`, and `aria-describedby` disabled hints.

---

## 2026-12-22: Fix `PUT /api/novelcrafter/state` 400 `<=100000` Chars Validation Error

- **3-Layer Ephemeral Clamping (`stateLimits.ts`, `novelcrafterStreamHelpers.ts`, `storyTransportApi.ts`, `useNovelcrafterVoiceBridge.ts`)**: Added `clampHistoryCardToLimits()` and `clampEphemeralHistoryAndWorkshop()` (preserving user chapters, `storyBible`, and `plotMatrix` untouched, and preserving object identity when already within limits); applied at history card creation (`thinking <= 100_000`, `content <= 150_000` with `CARD_TRUNCATION_NOTICE`), defensively before `PUT` serialization in `putStoryStateOnServer()` (auto-healing already-stuck stories), and on live Workshop transcripts (`id <= 100`, `content <= MAX_WORKSHOP_MESSAGE_CHARS`).
- **Route Zod Path Diagnostics & Lesson (`src/app/api/novelcrafter/state/route.ts`, `docs/memory/episodes/novelcrafter.md`)**: Prefixed Zod `ValidationError` messages with `firstIssue.path.join(".")` for faster production triage; added unit/integration tests across all 5 files and recorded the `/post-fix` lesson.

---

## 2026-12-22: Novelcrafter Feedback Live Progress & Streaming Status UI

- **Progress Parser & Stream Metadata (`feedbackParser.ts`, `novelcrafterStreamStore.ts`, `novelcrafterStreamTypes.ts`, `novelcrafterStreamHelpers.ts`, `useNovelcrafterStream.ts`)**: Added `FeedbackStreamProgress` and pure `parseFeedbackStreamProgress()` (tracking completed items, `<feedback_ok>`, and XML-free in-flight category/comment preview); added optional `feedbackMode`, `targetChapterId`, and auto-stamped `startedAtMs` to streaming metadata without overwriting on SSE `meta` updates.
- **Live Feedback Streaming UI & Bilingual Copy (`ChapterFeedbackStreamingCard.tsx`, `ChapterFeedbackGutter.tsx`, `ChapterAiToolbar.tsx`, `ChapterEditorWorkspace.tsx`, `vi.ts`, `en.ts`)**: Added live streaming card in the Feedback gutter (7 phase messages, `m:ss` `tabular-nums` elapsed clock, model/gem badges, collapsible `NovelcrafterThinkingDisclosure`, connecting skeleton, dashed XML-free draft preview, Stop button), auto-switch to `"open"` tab + scroll-to-top on start, spinner + `aria-busy` on `[Feedback]` and `Đang nhận xét ({count})...` / `Analyzing ({count})...` on `[Feedback (N)]`, and slim closed-gutter banner (`Xem tiến trình` + `Dừng`); added 10 1:1 VI/EN keys.
- **Tests & Visual QA**: Added/updated co-located tests (`feedbackParser.test.ts`, `novelcrafterStreamStore.test.ts`, `novelcrafterStreamHelpers.test.ts`, `ChapterFeedbackStreamingCard.test.tsx`, `ChapterFeedbackGutter.test.tsx`, `ChapterAiToolbar.test.tsx`); verified via Playwright across Desktop `1440×900` & Mobile `375×812` × Dark/Light (fixed Light-mode contrast on active running gutter button `bg-(--accent)/12` → `bg-(--surface)`).

---

## 2026-12-22: Sheet System Upgrade (Responsive Side, Presets & Swipe-to-Dismiss)

- **Primitive & Callers**: Promoted `useIsDesktop` to `src/lib/hooks/` (`AF-01`, re-exported); added `sheetGesture.ts`; upgraded `SheetContent` (`side="responsive"`, `clamp(320px,36vw,520px)`, `size="auto"|"half"|"full"`, drag handle + momentum swipe-to-dismiss, `useReducedMotion()`, hidden close trigger + tests). Migrated 8 callers + 3 `isInSheet` panels, removed duplicate pill, cleared `X` overlaps, and added `Sheet vs. Dialog` rule in `src/components/AGENTS.md`.

---

## 2026-12-22: Novelcrafter Audit Fixes — Wave 3 (P2)

- **Codex A11y & Bilingual Labels (`CodexEntryList.tsx`, `CodexEntryDetailPanel.tsx`, `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, `CodexProgressionsSection.tsx`, `CodexAutoExtractModal.tsx`, `UnifiedCodexWorkspace.tsx`, `vi.ts`, `en.ts`)**: Replaced `div[role="list"]` with semantic `<ul role="list">` + `<li>` (`aria-required-children` = 0); bound `<label htmlFor>` via `useId()` across all Codex inputs and separated `<NovelcrafterHelpButton>` & `+` button `aria-label`s (`label` = 0); swapped `text-(--faint)` → `text-(--muted)` and removed `opacity-75` on category counts (`color-contrast` = 0); added `aria-pressed` on filter/scope buttons; added `novelcrafterCodexMentionsCount` & `novelcrafterChapterShort` and replaced hardcoded `Aliases`/`ch`/`Ch.`.
- **Silent Catch Logging, Modularization, Tests & Docs**: Added metadata-only `logger.warn`/`logger.debug` across 9 files (0 prose/ciphertext/secrets) and intent comments on 4 probe files; extracted `useStudioWorkspaceActions.ts` reducing `NovelcrafterStudioApp.tsx` (`813 -> 631` lines); synced `src/app/api/AGENTS.md` (`quick-check/route.ts` `60s`); added `storySchemas.test.ts` + `useStudioWorkspaceActions.test.ts` + A11y/logging tests; archived Wave 1–2 & Wave 3 plans (`16/16` Visual QA shots, `0` overflow, `0` serious/critical `axe-core`).

---

## 2026-12-22: Novelcrafter Audit Fixes — Wave 1 (P0) & Wave 2 (P1)

- **Wave 1 — Stuck Stop Banner, Editor Read-Only, Goals & QuickCheck**: Fixed stuck red Stop banner and permanent `readOnly` lock on manual stop via `markRunStopped`/`completeRun` in `streamRunRegistry.ts` (`useNovelcrafterStreamGuards.ts`, `useNovelcrafterStream.ts`, `novelcrafterStreamHelpers.ts`, `useDirectStreamBridge.ts`, incl. `hasNotifiedStartedRef` & `prevInline` cleanup before `feedback`). Guarded `scheduleDocEmit`, `flushPendingChanges`, and `useTiptapEditorSync` against committing preview text while `readOnly`; deduplicated Writing Goals deltas by `(storyId, chId)`; removed render-phase `getFreshChapterProse()` from `useChapterQuickCheck.ts` (Loại C).
- **Wave 1 — UI Overlap, Sticky & Narrow Panes**: Added `isInSheet` + `pr-12` in `CodexEntryDetailPanel`/`UnifiedCodexWorkspace` (single `X` button) and Sheet headers; moved docked `ChapterSelectionToolbar` after `<EditorContent>`; swapped `overflow-hidden` → `overflow-x-clip` in `NovelcrafterPlotMatrixView`; repositioned `NovelcrafterMobileAiDock` badge; measured actual height in `EditorSlashMenu`; added `flex-wrap`/`min-w-0`/`shrink-0`/`whitespace-nowrap`/`sm:pl-8` across 12 narrow-pane components.
- **Wave 2 — Persistence, Codex Extract, Dedup, Collector & Client Races**: Fixed corrupted normalized story recovery (`p_expected_version` + per-chapter `version` lift + 409 fallback in `storyPersistence.server.ts`); charged `codex-extract` quota only when `analyzedChars > 0`, added JSON mode + 50s timeout + `502 CODEX_EXTRACT_INVALID_JSON`; added `claimUniqueId` suffix-safe dedup across `codexLimits`/`storyBibleLimits`/`stateLimits`; aborted upstream stream on `maxCollectedChars` (`finishReason: "length"`, Loại C); preserved `unflushedScope` on `rate_limited`/`destructive_rejected`/`error` (keeping `TC-P2-09 (4)`); fixed Workshop/Codex/InlineDiff/Transport draft promotion, un-rate feedback, `Ctrl+S` load guard, `useTiptapEditorSync` IME reset, `titleDraft`/`beatDrafts` flush on switch, `indexedDbDraftStore` `writeSeqByKey` TOCTOU guards, and unmount cleanup (`ChapterManuscriptEditor`, `NovelcrafterWriteStage`, `useNovelcrafterCatalog`).

---

## 2026-12-22: Toast System Rules Upgrade (`toastStore` + `ToastContainer`)

- **`toastStore.ts`, `animations.css`, `ToastContainer.tsx` (+ tests)**: Added `computeToastDuration()` (`4s + 1s/10w`, `+1s` error, `7s` action floor, `10s` cap, verbatim override), `count` repeat badge (`×N`), `MAX_VISIBLE_TOASTS = 3` smart eviction, `120ms` `.toast-exit`, `Escape` dismiss (overlay-safe), pointer swipe-to-dismiss, `action` button (`onRemove` before `onClick`), split `alert`/`status` roles, and mount `document.hidden` sync.
- **Retry/Undo Wiring**: Added `Retry` (`t("tryAgain")`) on `SidebarItem`, `ProjectNode`, `FileManagerPanel`; added `Undo` (`t("undo")`, `studioPromptHistoryCleared`) on Image Studio `usePromptHistory`/`useImageGenStudio` (+ tests).
- **Governance**: Documented Vikini Toast Standards in `src/components/AGENTS.md` (auto reading-time duration, single host/queue dedupe, Retry/Undo + `isMountedRef`, WAI-ARIA split, pause, `Escape`, `.toast-exit`, pointer swipe).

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

---

## 2026-12-18: Vikini Governance V3 — Wave 1 (Security Hardening, `PreToolUse` Upgrade, Plans Active/Archive & Static Verifiers)

- **Hook & Execution Boundary Hardening (`.agents/hooks.json`, `.agents/scripts/{guard-paths.js, plan-scope.js, command-policy.js, mcp-policy.js, code-freeze-guard.js}`)**: Added symlink/NTFS-junction/dangling-symlink canonicalization (`resolveCanonicalPath`, `inspectTargetPath`) with `deny` on outside-repo escapes and `.git`/`.gemini` writes; expanded `isSecretPath()` (`*.pem`, `*.key`, `*.p12`, `*.pfx`, `.npmrc`, `service-account*.json`, `~/.ssh`, `~/.aws`, `~/.supabase`, `~/.kube`) + `commandTargetsSecret()` pre-scan (`force_ask`); enforced `force_ask` across all 7 sensitive surfaces (including `src/proxy.ts`, `src/middleware.ts`, `src/app/api/auth/**`, `src/lib/core/auth*`, `src/lib/features/auth/**`), Test Integrity weakening, and 2-step split-token/duplicate-target Plan Self-Forgery (`applyPlanEdits` + `evaluatePlanMutation`); locked CSS Fast-Track against `@import`/external `url()`; added `mcp-policy.js` guarding `call_mcp_tool` (blocking `chrome-devtools` `*FilePath`/`*DirPath`/`*Path`, `initScript`, `evaluate_script`, `set_logpoints`, `upload_file`, and non-localhost navigation with `force_ask`); expanded `.agents/hooks.json` matcher to 14 tools.
- **Plans Active/Archive & Static Verifiers (`scripts/sync-plans-index.mjs`, `docs/plans/{INDEX.md, README.md, active/, archive/}`, `scripts/{verify-plan.mjs, verify-docs.mjs, vikini-design-lint.mjs}`, `eslint.config.mjs`, `docs/lessons-learned.md`)**: Archived 122 historical plans into `docs/plans/archive/YYYY-MM/` with auto-generated `docs/plans/INDEX.md` and `active/` priority in `plan-scope.js`; fixed `declaredNew` `[MODIFY]`/`[DELETE]` existence check and enforced `CRITIC_VERDICT: AGREE` in `verify-plan.mjs`; enabled `docs/plans/INDEX.md` link verification in `verify-docs.mjs`; enabled `"vikini-design/no-dead-shadcn-classes": "error"` in `eslint.config.mjs`.

---

## 2026-12-18: QA Remediation — 3-Session Audit, Live Voice Hardening & Test Isolation

- **Live Session Concurrency, SDK Wire Events & Token Revocation (`liveSessionLockScripts.server.ts`, `liveSessionLock.server.ts`, `liveTokenService.server.ts`, `liveQuota.server.ts`, `liveTypes.ts`, `/api/live/token`)**: Added atomic Redis Lua scripts (`CLAIM_PENDING_LUA` `reconcile_orphan` `-2`, `ACQUIRE_LOCK_LUA`, `UPDATE_METADATA_LUA`, `RELEASE_IF_MATCHES_LUA`), lazy AES-256-GCM token sealing (`sealLiveAuthToken`/`unsealLiveAuthToken`) with key-matched takeover revocation, upfront `assertLiveFeatureAccess` gating, `ClientEvent`-typed `LiveConnectionLike.send` with `input.video.append` 1 FPS frames, and per-route `consumeRateLimit` overrides (`rateLimit.ts`, `/api/live/*`, `/api/features/limits`).
- **Live/Dictation Client Lifecycle, Controlled Tooltip & Admin Hardening (`liveSessionTransport.ts`, `useVikiniLiveSession.ts`, `useSmartDictation.ts`, `audioPcmCapture.ts`, `VikiniLiveOverlay.tsx`, `chatLiveTranscript.ts`, `ChatFeatureTooltip.tsx`, `RankConfigCard.tsx`, `/api/admin/rank-configs`)**: Extracted `liveSessionTransport.ts` & `chatLiveTranscript.ts` with `connectionGenRef` abort/EOF guards, 3-attempt reconnect cap, `onAutoDisconnect` deduped transcript persistence, `cancelPendingFlush()` + 1000ms `audioStreamEnd` flush wait, `AudioWorkletNode` `GainNode(0)` silent sink, controlled Radix `ChatFeatureTooltip`, duplicate `title` removal (`ComposerSubmitButton`, `LocalSamplingSettings`), and strict `not_whitelisted` enforcement.
- **Cross-Session Test Restoration & Docs Sync (`StudioComposer.test.tsx`, `projects/[id]/page.test.tsx`, `docs/database-schema.md`, `docs/CHANGELOG.md`, `docs/lessons-learned.md`)**: Restored both overwritten NB3/PARITY tests in `StudioComposer.test.tsx`, isolated `fetch` across tests (`TC-A3-04` `ECONNREFUSED` fix), fixed `DEFAULT 0` schema docs, and archived 2026-12-16 Phase 1–5 entries.

---

## 2026-12-17: Vikini Live Voice (Smart Dictation, Live 1 & Live Duplex 1), Chat Hover Tooltips & Dynamic Features Hub

- **Foundation, SDK `3.11.1`, Tier B DB & 5 Voice Premade GEMs (`package.json`, `next.config.ts`, `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql`, `supabase/migrations/20261217180500_seed_voice_premade_gems.sql`, `rankConfigs.ts`, `limits.ts`, `/admin`)**: Upgraded `@google/genai` to `3.11.1`, updated CSP (`wss://generativelanguage.googleapis.com`) & `Permissions-Policy` (`display-capture=(self)`), added Tier B quotas (`daily_dictation_minutes`, `daily_live_1_minutes`, `daily_live_duplex_minutes`, `features.live_voice`/`live_video`) + `daily_live_usage` table + `increment_daily_live_usage` RPC (applied and verified on remote Supabase), seeded 5 Voice Premade GEMs, split `rankConfigs.ts`, and added Tier B controls to Admin Dashboard (`RankConfigManager` / `RankConfigCard`).
- **Live Voice Backend & Ephemeral Token Security (`liveTypes.ts`, `liveQuota.server.ts`, `liveSessionLock.server.ts`, `livePromptBuilder.server.ts`, `liveTokenService.server.ts`, `/api/live/{token,usage,tools,transcript}`)**: Implemented Ephemeral Auth Token provisioning (`authTokens.create` for `dictation`; `interactions.create` + `interactions.authTokens.create` for `live_1`/`live_duplex`), Lock-First + single atomic Lua pending-session ledger (UTC daily limits + BYOK unlock + fail-closed Redis), Projects RAG tool call endpoint, AES-256-GCM idempotent transcript persistence, and `redactLiveSecrets()` protection.
- **Smart Dictation & Vikini Live Clients (`pcm16-processor.js`, `audioPcmCapture.ts`, `useSmartDictation.ts`, `SmartDictationButton.tsx`, `useVikiniLiveSession.ts`, `VikiniLiveOverlay.tsx`, Chat, Image Studio, Novelcrafter)**: Added Smart Dictation (`gemini-3.5-transcribe-live` + Web Speech fallback) across Chat (`VoiceButton`), Image Studio (`StudioComposer` — Dictation only), and Novelcrafter Tiptap (`beginDictationAnchor`/`applyDictationText` desktop & mobile); added `VikiniLiveOverlay` (WebRTC primary + WS 24kHz PCM fallback, 12 curated voices, thinking levels, 1 FPS camera/screen share, 60s warning / 75s silence auto-disconnect, `forceTakeover` conflict prompt) to Chat (`ComposerVoiceActions`, `ChatOverlays`, `ChatApp`) and Novelcrafter Workshop (`Live Brainstorm` via `useNovelcrafterVoiceBridge` with story-switch cancellation & `privateNotes` strip).
- **Chat Hover Tooltips & Dynamic Features Hub (`providers.tsx`, `ChatFeatureTooltip.tsx`, `chatTooltips.ts`, `/features`, `/api/features/limits`, `featuresCatalog.ts`, `limitsPresenter.ts`, `shellNav.ts`, `DashboardView.tsx`)**: Consolidated single root `TooltipProvider`, added direct hover/focus title+desc+example tooltips across Chat controls (zero `?` icons), and built `/features` (9 feature groups + dynamic Rank Limits / Model / Image Batch table) linked from `AppRail` directly below `Novelcrafter` (exact route match) and New Chat landing below the 5 prompt chips.

---

## 2026-12-17: Modern Web Modernization (Phương án 1 — Baseline 2026)

- **IME-Safe Enter Submit (13 handlers / 12 files)**: Added `isComposing || keyCode === 229` guards before `e.preventDefault()` across `StudioComposer.tsx` and 11 NovelCrafter inputs/modals (`ChapterFindReplaceBar`, `ChapterSelectionToolbar`, `ChapterSnapshotsModal`, `CodexChipEditor`, `CodexProgressionsSection`, `NovelcrafterLeftNavigator`, `NovelcrafterTopBar` ×2, `PlotMatrixCellPopover`, `PromptStudioPresetBar`, `StoryBibleSectionCard`, `ChapterAiToolMenus`), preventing premature submit/dismiss during Vietnamese Telex/CJK IME composition (`TC-MW-01`).
- **Accessibility, Modern CSS & `100dvh` (`base.css`, `utilities.css`, 6 viewport components)**: Added unlayered `@media (forced-colors: active)` `:focus-visible` + `:has(> [data-focus-ring="container"]:focus-visible)` fallback; standardized `scrollbar-color: var(--faint) transparent` / `scrollbar-width: thin` with `@supports not (scrollbar-color: auto)` WebKit fallbacks; added `accent-color: var(--accent)`, `::selection`, `overflow-wrap: break-word` (replacing deprecated `word-break: break-word`), and `text-wrap: pretty` / `balance`; migrated `ImageGenStudio`, `layout.tsx`, `page.tsx`, `AdminDashboard`, `AccessPendingScreen`, and `GlobalErrorView` from `100vh` to `100dvh` (`TC-MW-02`, `TC-MW-03`, Visual QA verified).
- **CSS `field-sizing: content` & Shared Guard (`cssSupports.ts`, `InputForm.tsx`, `ChatBubble.tsx`)**: Added `supportsFieldSizingContent()` helper and applied `[field-sizing:content]` with `CSS.supports` guard preserving JS `scrollHeight` fallback for older browsers (`TC-MW-04`).
- **ES2023 Immutable Arrays, `Intl.RelativeTimeFormat` & `AbortSignal.timeout()` (`9` ES2023 files, `dateFormat.ts`, `ProjectChatView.tsx`, `vi.ts`, `en.ts`, `decisionsClient.ts`)**: Upgraded 15 copying array/reverse-search sites to `.findLast()`, `.toReversed()`, and `.toSorted()`; modernized `formatRelativeDate` with `Intl.RelativeTimeFormat` + safe `formatDateShort` fallback and removed dead `projectDateToday`/`projectDateYesterday` keys; replaced manual `AbortController` + `setTimeout` in `decisionsClient.ts` with `AbortSignal.timeout(timeoutMs)` + `AbortSignal.any()` (`TC-MW-05`–`TC-MW-07`).
- **Safe Security Headers (`next.config.ts`, `docs/security.md`)**: Removed deprecated `X-XSS-Protection`, added `Cross-Origin-Opener-Policy: same-origin-allow-popups` and `Cross-Origin-Resource-Policy: same-origin`, and upgraded CSP `base-uri 'none'` (`TC-MW-08`).

---

## 2026-12-17: Wave 3 QA Minor Polish (4 Mục `[MINOR]` + `CHANGELOG.md` Archive Rotation)

- **Novelcrafter Quick Check Draft-Switch Race (`useChapterQuickCheck.ts`, `useChapterQuickCheck.test.ts`)**: Added `selectedConversationIdRef`, `activeChapterIdRef`, `promotedConversationIdRef`, `isStaleContext()`, `clearDeferredStaleState()`, and `requestIdRef`-scoped clearing of `pendingDraftPromotionRef` (`TC-M1-01..06`).
- **Chat Model Selection Per-Conversation Sequence (`useModelSelection.ts`, `useModelSelection.test.ts`)**: Replaced global `modelChangeSeqRef` counter with `Map<string, number>` + monotonic `modelChangeCounterRef` and `finally` cleanup (`TC-M2-01..02`).
- **Novelcrafter Toolbar Desktop Wrapping (`ChapterAiToolbar.tsx`, `ChapterAiToolbar.test.tsx`)**: Replaced `flex-nowrap overflow-hidden` and `overflow-x-auto` with `flex-wrap` + `min-w-0` / `max-w-full` (`TC-M3-01..02`) so `"Kiểm tra nhanh"` and `"Gợi ý tình tiết"` render unclipped at `1280px–1440px`.
- **Preview Semantic Captions (`GemPreview.tsx`, `GemPreview.test.tsx`, `PersonaPreview.tsx`, `PersonaPreview.test.tsx`)**: Replaced 7 bare read-only `<label>` tags with semantic `<p className="text-xs font-semibold text-(--muted) mb-1">` (`TC-M4-01..02`).
- **Changelog Archive Rotation (`docs/CHANGELOG.md`, `docs/archive/CHANGELOG-legacy.md`)**: Archived 4 entries (`<= 2026-12-14`) to `docs/archive/CHANGELOG-legacy.md` to preserve `< 35,000` bytes headroom (`TC-DOC-01`).

---

## 2026-12-17: App Audit Wave 3 — Đợt 2 (UI/UX, Optimistic Rollback, A11y, Dead i18n/CSS & Visual QA)

- **Image Studio & Gallery UI/UX (`GalleryView.tsx`, `StudioStage.tsx`, `ImageLightbox.tsx`, `SplitCompareSlider.tsx`, `useGalleryController.ts`)**: Kept search/filter controls visible with a one-click reset action when Favorites returns empty (`A3-08`); enabled toggling `SplitCompareSlider` on `perception` images per image ID (`A3-11`); separated `<motion.div>` entry/exit wrapper from zoom/pan `style.transform` (`A3-12`); guarded `ArrowLeft`/`ArrowRight` in sliders and `Escape` when `confirm()` is open (`A3-15`).
- **Chat UX & Optimistic Rollback (`useChatStreamExecution.ts`, `useChatMessageActions.ts`, `useChatModals.ts`, `useModelSelection.ts`, `useChatScroll.ts`, `ChatApp.tsx`)**: Rolled back failed pre-stream user messages, cleared `streamingAutoRouteRef`/typewriter buffers, and restored unsent prompts without overwriting active typing or `handleContinue` (`A1-10`); added conversation-scoped message-delete rollback and `modelChangeSeqRef` race-guarded model rollback (`A1-13`); removed `scroll-smooth` and added `handleWheel` + tightened upward auto-scroll thresholds (`A1-15`).
- **Novelcrafter Tooltips, Hooks & A11y (`NovelcrafterActionTooltip.tsx`, `PromptSourceTooltip.tsx`, `useChapterQuickCheck.ts`, `useCodexAutoExtract.ts`, `PromptStudioActionList.tsx`, `PromptStudioContextToggles.tsx`, `tests/e2e/a11y.spec.ts`)**: Restored Radix `delayDuration={150}` with `isTriggerChildDisabled()` closing (`A2-11`); scoped Quick Check reset by `(conversationId, chapterId)` while preserving draft promotion (`A2-14`); guarded `useCodexAutoExtract` `isScanning` state by `abortRef.current === ac` (`A2-15`); eliminated all 3 static `aria-prohibited-attr` nodes and promoted `aria-prohibited-attr` to a hard-fail rule in `a11y.spec.ts` (`A7-02`).
- **Bilingual, Modals, A11y & Dead Assets (`vi.ts`, `en.ts`, `confirm-dialog.tsx`, `IconPicker.tsx`, `Gem*`, `Persona*`, `SidebarSection.tsx`, `ProjectNode.tsx`, `HeaderBar.tsx`, `ChatControls.tsx`, `ImageCompareModal.tsx`, `CreateProjectModal.tsx`)**: Removed 318 verified dead keys and added 12 symmetric VI/EN keys (`A6-13`); deleted `tokens.css` & `shimmer.css` and replaced all 10 `scrollbar-thin` callers with `.custom-scrollbar` (`A6-14`); migrated `confirm-dialog.tsx` to Radix `AlertDialog` focusing Cancel on `danger` with `sr-only` description (`A6-04`); added `useIsDesktop()` framing (`A6-12`), `htmlFor`/`aria-pressed` bindings (`A6-08`/`A6-09`), `role="slider"` overlay compare (`A6-10`), `useEffect` storage hydration (`A6-06`), dirty-editor unmount resets (`A6-02`), and `30` verified test suites (`449` files / `3,303` tests, `15/15` Playwright A11y, `20` Visual QA screenshots inspected).

---

## 2026-12-17: App Audit Wave 1B + Wave 2 — Đợt 1 (Backend, Security, RLS, Image Studio, Files, RAG, Dead Code & Baseline)

- **Image Studio, Files & Projects/RAG (`studioActionExecution.ts`, `generate-image/route.ts`, `studioPersistence.server.ts`, `useImageStudioActions.ts`, `useImageGenStudio.ts`, `ImageGenStudio.tsx`, `StudioStage.tsx`, `describe-image/route.ts`, `projects/[id]/route.ts`, `knowledge/route.ts`, `projects.server.ts`, `knowledge.server.ts`, `fileValidation.ts`, `imageDimensionProbe.ts`, `documentParsers.ts`, `fileService.server.ts`)**:
  - Consolidated batch `create` generation into 1 reference upload + 1 atomic `POST /api/generate-image` (`batchSize: N`) using `runAndPersistStudioBatch` (`<= 290L`), preserving `422`/`413` on `0/N` failure and surfacing `toast.warning(t("studioBatchPartialFailure"))`; wired `sourceHandoff` into `StudioStage` and cleared it via `onGenerationComplete`.
  - Upgraded `projects/[id]` & `knowledge` routes to `requireApprovedUser()`, mapped `PGRST116` (404) / `23505` (400), stripped NUL/corrupt text in JSON uploads, rolled back orphan `knowledge_chunks` on status failure, fixed `fetchedProjectIdRef` loops, added GIF/extension image validation, filtered non-EXIF `APP1` XMP orientation overwrites, bounded XLSX cell/row parsing + XLSX/PDF timeouts, removed raw 500 error leaks, and enforced DB-first + bucket-aware cleanup order across `fileService.server.ts` & `geminiFiles.server.ts`.
- **Security, Auth, Core, Admin, RLS & CSP (`gems/route.ts`, `personas/route.ts`, `errors.ts`, `download.ts`, `gems.ts`, `ssrfGuard.server.ts`, `batchGenQuota.ts`, `modelRegistry.ts`, `useSpeechSynthesis.ts`, `admin/*`, `next.config.ts`, `supabase/migrations/20261217120000_rls_hardening_and_attachments_bucket.sql`)**:
  - Enforced `requireApprovedUser()` on `/api/gems` & `/api/personas`, fail-closed production 5xx `AppError` sanitization, sparse `updateGem()` PATCH preservation, `encodeURIComponent` + envelope unwrap in `download.ts`, `node:http`/`node:https` DNS-pinned SSRF transport (`resolveSafeUrl` + RFC 6066 SNI), `Object.hasOwn` batch quota guard, strict `isGroqModel()` & `modelSupportsWebSearch()`, listener-safe `useSpeechSynthesis`, admin audit logging (`CREATE_PERSONA`/`UPDATE_PERSONA`/`DELETE_PERSONA`) + `AdminPage` outside-`try` `redirect()`, strict production CSP (zero `'unsafe-eval'`, zero wildcard `ws: wss:`), and applied migration `20261217120000` locking 4 tables + `attachments` bucket (`100 MiB`, 42-MIME whitelist, `"text/plain"` uploads).
- **Chat P2, Novelcrafter Exporters & Dead Code/Deps Cleanup (`openai-stream.ts`, `openuncensored-stream.ts`, `conversations.ts`, `useChatPartialPersistence.ts`, `useChatStreamReader.ts`, `docxExporter.ts`, `epubExporter.ts`, `manuscriptExporter.ts`, `promptStudioPreview.ts`, `NovelcrafterStudioApp.tsx`, `package.json`)**:
  - Passed `thinkingLevel` into `getStreamTimeout` & guarded `chunk.choices?.[0]`, copied `persona_id` in `branchConversation()` and protected shared branched images via paginated `.or(...)` fail-safe scanning, supported reasoning-only `retrySave` + guarded `reader.releaseLock`, forwarded `chapterIdsOrder` + DOCX `actTitle` `pageBreakBefore` + list/strike/blockquote inline marks + preview beat-stripping, deleted 21 dead files + 10 unused packages (`npm audit --omit=dev --audit-level=high` = `0 Critical, 0 High`), enforced 1-way `core`/`ui`/`features` layer boundaries, added `9` new test suites + updated `39` test suites, and archived `<= 2026-12-10` / duplicate changelog entries (`docs/archive/CHANGELOG-legacy.md`).

---

## 2026-12-17: App Audit Wave 1A (Novelcrafter P0/P1, Chat & Streaming P1, Strict `TranslationKey`)

- **Novelcrafter Studio Persistence, Editor & AI Guards (`useChapterMutators`, `useStorySaveTriggers`, `useTiptapManuscriptEditor`, `useInlineAiDiff`, `useDirectStreamBridge`, `storySyncCoordinator`, `tiptapMarkdown`, `codexContextEngine`, `pruneStoryBibleForStream`, `workshopChatPrompt`)**:
  - Fixed multi-chapter save scope (`dirtyChapterId: undefined` when batch > 1), added `saveNow({ scope: { kind: "full" }, skipBeforeFlush })` & `onBeforeFlushRef` for backup import and visibility/pagehide/switch flushes, flushed debounced manuscript edits in `useLayoutEffect` before chapter unmount/destroy, auto-discarded Inline AI Diff on `storyId`/mount changes with `insertAtPos` retry retention, added refusal output guard on inline diff streams, hoisted whitespace outside Markdown inline marks + fixed nested `**` scanning, stripped hidden/pruned Codex relation IDs & hidden genres, and attached `aria-label` directly to `#nc-manuscript`.
- **Chat Core, Streaming & Database Uniqueness (`InputForm`, `useChatMessageActions`, `useChatModals`, `conversationListHelpers`, `useImageGenController`, `gemini-stream`, `anthropic-stream`, `chatDecisionRouter.server`, `messages.ts`)**:
  - Enforced prompt text alongside attachments in `InputForm` so files are not marked sent on empty submits; stripped non-UUID `temp-*` IDs before truncation and hid Branch/Delete on optimistic messages; synced URL clear + rename rollback without duplicate success toasts; fixed timestamp ordering in `mergeConversations`; isolated `useImageGenController` across conversation switches; blocked Gemini tool-less retry after streamed tokens/thoughts/tools and unified `consumeGeminiChunk` + error propagation across Gemini & Anthropic continuations; added Claude & OpenRouter thinking mappings in `chatDecisionRouter`; applied partial unique index `idx_messages_conv_client_msg_id_unique` (`20261217000000`) with PG `23505` recovery in `upsertMessage`.
- **Bilingual Keys & Compile-Time Type Safety (`vi.ts`, `en.ts`, `useLanguage.ts`, `SmartCode.tsx`, `DashboardView.tsx`, 40+ strict callers)**:
  - Added 10 missing translation keys (`renamePlaceholder`, `projectDescription`, `projectDescriptionPlaceholder`, `novelcrafterChapterScenesLabel`, `failedDeleteGem`, `failedSaveGem`, `userUpdated`, `user`, `expandCode`, `collapseCode`), fixed 3 key mismatches, and narrowed `useLanguage().t` to `(key: TranslationKey) => string` so `tsc --noEmit` rejects raw translation keys at compile time.

---

## 2026-12-17: ThinkingBlock Animation Polish (Decoupled Pill Trigger & Asymmetric GPU Disclosure)

- **Asymmetric Disclosure Presets (`src/lib/utils/motion.ts`, `src/lib/utils/motion.test.ts`)**:
  - Added additive presets (`DURATION.MICRO`, `EASE.OUT_STRONG`, `TRANSITION.DISCLOSURE_OPEN`, `DISCLOSURE_CLOSE`, `DISCLOSURE_CONTENT_IN`, `DISCLOSURE_CONTENT_OUT`, `REDUCED_FADE`) and `getDisclosureMotionProps(reduced)` using full GPU `transform` strings (`translateY(-6px)` / `translateY(0px)` / `translateY(-4px)`) and opacity-only reduced-motion fallbacks while preserving all legacy motion constants.
- **Decoupled Pill Trigger & Expandable Panel (`src/app/features/chat/components/BubbleHelpers.tsx`, `src/app/features/chat/components/BubbleHelpers.test.tsx`)**:
  - Refactored `ThinkingBlock` into `formatThinkingHeaderLabel`, `ThinkingTriggerButton`, and `ThinkingPanel` with a fixed `w-full min-w-0` outer wrapper so the pill trigger retains constant dimensions and `border-radius` throughout expand/collapse transitions (eliminating width jumps and capsule text squishing).
  - Moved chevron rotation to interruptible CSS transitions covering Tailwind CSS v4 individual transform properties (`transition-[rotate,transform,opacity]` on `<ChevronDown>` and `transition-[background-color,color,border-color,scale,transform]` on the pill trigger), gated hover styles with `pointer-fine:hover:*`, added WAI-ARIA `aria-controls` linking, placed `pt-2` spacing inside the height-animating wrapper, honored `useReducedMotion()` + `motion-reduce:*` (retaining gentle color/opacity transitions without movement), and verified via unit tests and Playwright Visual QA.

---

## 2026-12-16: Novelcrafter Dynamic `?` Context & Unified Action Hover Tooltips

- **Live Dynamic `?` AI Context (`helpTopics.ts`, `NovelcrafterHelpButton.tsx`, `vi.ts`, `en.ts`)**:
  - Neutralized hardcoded context assumptions in `ncHelpDraftChapterSummary` and mapped all 9 AI help topics (`draft_chapter`, `write_continue`, `feedback_ai`, `brainstorm`, `chapter_beats_card`, `selection_bubble`, `freeform_composer`, `bible_synopsis`, `bible_outline`) to live `promptContext` resolved against `usePromptStudioStore.settings` via `resolvePromptSourceSummary(...)` — rendering live status badges (`Mặc định`/`Đã tùy chỉnh`, `Prompt tùy chỉnh`) and active context chips dynamically without headings (`<h1>`–`<h6>`) or Model/GEM/Persona clutter.
- **Unified Hover Tooltips & Component Line-Count Compliance (`NovelcrafterActionTooltip.tsx`, `PromptSourceTooltip.tsx`, `ChapterToolbarUtilityGroup.tsx`, `ChapterFeedbackCard.tsx`, `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, `OutlineDetailFooterActions.tsx`)**:
  - Introduced `NovelcrafterTooltipProvider` (`delayDuration={150}`) and tree-stable `NovelcrafterActionTooltip`, added `fallbackTooltip` support to `PromptSourceTooltip` (showing one concise tooltip when Prompt Inspector is off and zero duplicate tooltips when Inspector is on), removed conflicting native `title` attributes, and wired tooltips across Story Bible, Manuscript Editor/Toolbar/Diff/Bubble/Feedback, Codex, Workshop, History, Outline, Plot Matrix, Top Bar, and Prompt Studio while keeping all UI components `<= 500` lines.

---

## 2026-12-16: Chat Reading Area & Composer Option 1 Redesign

- **Single-Row Composer Toolbar, Tools Popover & Active Context Strip (`ComposerToolsPopover.tsx`, `ComposerActiveStrip.tsx`, `ComposerLeadingControls.tsx`, `InputForm.tsx`, `ChatControls.tsx`, `ThinkingLevelSelector.tsx`, `ComposerChip.tsx`, `gemPersonaActions.ts`)**:
  - Consolidated desktop composer toggles (`Web Search`, `Always Search`, `Auto Router`, `LocalSamplingSettings`, `Gem`, `Persona`, conflict notice, and conversation files trigger) into a unified `Tools` (`Công cụ`) Radix `Popover` (`hidden @xl/chat:inline-flex`) with `onCloseAutoFocus` focus-handoff suppression into `FileManagerPanel`.
  - Added `ComposerActiveStrip` above the textarea (`h-7` soft-tinted pills with `×` quick-dismiss buttons, `gemPersonaActions.ts` `PATCH /api/conversations` null detach, double-click lock, and `isMountedRef` guard) and enforced a `flex-nowrap` single-row bottom bar with compact `ThinkingLevelSelector` labels and softened `ComposerChip` / `focus-within` borders across all 10 theme variants.
- **CSS Cascade Fix, Reading Column Alignment & Message Chrome (`utilities.css`, `BubbleMarkdown.tsx`, `SmartCode.tsx`, `BubbleHelpers.tsx`, `ChatBubbleFooter.tsx`, `ChatBubble.tsx`, `MessageActions.tsx`, `ChatApp.tsx`, `ChatMessagesArea.tsx`, `ChatHeader.tsx`, `useChatLayoutState.ts`)**:
  - Wrapped global `:focus-visible` rules in `@layer base` so Tailwind v4 `focus-visible:outline-none` eliminates double focus rings and `#main-content` focus outlines; consolidated Markdown typography into `BubbleMarkdown.tsx` (`pl-5` single list indent, `[&>*:first-child]:mt-0 [&>*:last-child]:mb-0`) and softened inline code in `SmartCode.tsx` (`text-(--text)` + `border-(--line)/70`).
  - Aligned reading column width (`max-w-3xl xl:max-w-[50rem]`) and horizontal padding across chat messages, loading view, landing view, project view, and composer dock; compacted collapsed `ThinkingBlock` into a `w-fit rounded-full` pill; merged `TokenBadge` into `MessageActions` via `ChatBubbleFooter.tsx`; added SSR-safe narrow-desktop (`768px–1179px`) sidebar auto-collapse in `useChatLayoutState.ts`.

---

## 2026-12-16: Supabase Auto-Migration Rule & Novelcrafter Hook CI Hardening

- **Remote DB & Auto-Apply Rule (`.agents/rules/02-quality.md`, `.agents/skills/database-migration/SKILL.md`)**:
  - Applied Novelcrafter migrations `20261216120000` and `20261216180000` on linked remote Supabase (`5` RLS tables, Phase 4 columns, `8`-type Codex check, `SECURITY DEFINER` RPCs) and codified the auto-apply workflow + safety guards (`DbPushMissingLocalError` fallback, banned flags, destructive DDL confirmation).
- **Hook Modularization & Zero-Warning ESLint (`storyTransportApi.ts`, `chapterEditorActions.ts`, `storyCrudActions.ts`, `storySaveOutcomeHandler.ts`, `tiptapEditorHelpers.ts`, `tiptapHandleMethods.ts`, `useTiptapEditorSync.ts`)**:
  - Split all 5 oversized Novelcrafter hooks strictly under `<= 350` lines post-Prettier (`TC-13`), added co-located `tiptapEditorHelpers.test.ts`, and eliminated all `16` ESLint `curly` warnings.

---

## 2026-12-16: Novelcrafter Studio Phase 5 — Contextual Help (`?`) Across All Features

- **44-Topic Contextual Help Catalog & Bilingual STE-lite Content (`helpTopics.ts`, `vi.ts`, `en.ts`)**:
  - Added 44 topic IDs grouped across all 6 Novelcrafter areas (`writing`, `sidepanes`, `outline`, `matrix`, `bible_codex`, `settings_publish`) with 135 bilingual translation keys (`ncHelp*` + shared ARIA/label keys) passing fixed glossary and STE-lite anti-fluff validation.
- **Accessible Popover & Inline Disclosure UI (`NovelcrafterHelpButton.tsx`, 39 feature components, WAI-ARIA Slash Menu)**:
  - Implemented `NovelcrafterHelpButton` (Radix `Popover` with `modal={false}`, `preserveFocus`, `collisionPadding={12}`, viewport-safe width) and `NovelcrafterInlineHelpRow` (capture-phase `Esc` layered arbitration inside parent `DropdownMenu`/`Popover` containers).
  - Placed `?` triggers as non-nested siblings outside collapse `<button>`s and `<DialogTitle>`/`<h1>` headings across all 44 features on Desktop and Mobile, split `EditorSlashMenu` `role="listbox"` onto an inner wrapper around `role="option"` buttons, and verified zero unwired topics (`44/44`).

---

## 2026-12-16: Novelcrafter Studio Phase 4 — Worldbuilding, Co-Writing & Publishing

- **Unified Codex 6 Categories, Chronological Progressions (`<= K`), 1-Hop Graph & Auto-Extract (`codexSchemas.ts`, `codexMigration.ts`, `codexContextEngine.ts`, `codexEncryption.server.ts`, `codexExtract.ts`, `api/novelcrafter/codex-extract/route.ts`, `UnifiedCodexWorkspace.tsx`)**:
  - Replaced legacy dual free-text/cards split with a single 6-category Unified Codex (`character`, `location`, `faction`, `item`, `lore`, `subplot`), idempotent 1-time migration preserving all legacy prose, fail-closed `privateNotesVisibleToAI`, chapter-chronological progression filtering (`<= K`), loop-safe 1-hop relation expansion (max 8 entries / 4,000 chars), AI Auto-Extract review modal, and 6-color Tiptap manuscript highlights.
- **Workshop Chat Multi-Turn Co-Writing & Sync/Retry Hardening (`workshopChatPrompt.ts`, `api/novelcrafter/workshop-chat/route.ts`, `useWorkshopChatStream.ts`, `NovelcrafterRightPane.tsx`, `NovelcrafterWorkshopChatPane.tsx`, `storySyncCoordinator.ts`, `storyPayloadRetry.ts`)**:
  - Added tabbed right pane (`AI History` | `Workshop Chat`) with Context Chips (`Current Chapter`, `Previous Summaries`, `Full Outline`, max 5 Codex cards), live token estimator, story-switch abort anti-leak guard, 3 quick reply actions (`Save to Codex`, `Push to Beats`, `Insert into Draft` via static Inline Diff `allowRetry: false`), and `allowDestructive` preservation across queued PUT retries and 429/413 recovery.
- **Drag-and-Drop Outline, Auto-Grow Scene Beats & Plot Matrix (`outlineReorder.ts`, `plotMatrix.ts`, `AutoGrowTextarea.tsx`, `SortableDndItem.tsx`, `NovelcrafterOutlineBoard.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `NovelcrafterPlotMatrixView.tsx`, `NovelcrafterViewTabs.tsx`)**:
  - Added `@dnd-kit` sorting for acts, cross-act chapters, and scene beats; single-line auto-growing beat textareas flattening pasted newlines and pruning empty beats only on blur; and a 4th `Plot Matrix` tab tracking character mentions, `>= 3` consecutive chapter absence warnings, `> 65%` POV skew alerts, subplots, and per-cell annotations.
- **DOCX/EPUB3/JSON Publishing & Unified AI Settings / Prompt Studio Test-Run (`docxExporter.ts`, `epubExporter.ts`, `storyBackupJson.ts`, `promptTestRunRequest.ts`, `usePromptTestRun.ts`, `PromptStudioTestRunPanel.tsx`, `NovelcrafterTopBarMenu.tsx`, `NovelcrafterAiSettingsWorkspace.tsx`)**:
  - Added client `.docx` (`docx`) and validated EPUB3 `.epub` (`jszip`) exports stripping `:::nc-beat` blocks and XML-escaping content, 5 MiB `.json` full backup/restore with `reconcileImportedBackupModels` (rejecting studio sentinel IDs regardless of allowlist size), `confirmStore` dirty guard across Prompt Studio tab/action/close navigation, and non-mutating `"Test-run on current chapter"` SSE preview.

---

## 2026-12-16: Novelcrafter Studio Phase 3 — Writer's Flow & Tiptap v3 Rich Manuscript Editor

- **Tiptap v3 Engine, Lossless Markdown & Unified Decorations (`tiptapMarkdown.ts`, `tiptapPosMap.ts`, `tiptapSceneBeatNode.ts`, `tiptapDecorationsPlugin.ts`, `tiptapSlashPlugin.ts`, `useTiptapManuscriptEditor.ts`, `ChapterManuscriptEditor.tsx`, `SceneBeatNodeView.tsx`, `EditorSlashMenu.tsx`)**:
  - Migrated Manuscript Editor from custom `contentEditable` to `@tiptap/react@^3.30.0` + `@tiptap/starter-kit@^3.30.0` + `@tiptap/extension-placeholder@^3.30.0` (`immediatelyRender: false`, `shouldRerenderOnTransaction: false`) with per-chapter Undo/Redo isolation, `externalSyncRevision` safe sync, IME `isComposingRef` guard, Typewriter Scroll (`~45%` centered), Active Paragraph Focus, and `:::nc-beat` Atom Scene Beat blocks triggered via `/` Slash Menu (`/beat`, `/h1`, `/h2`, `/quote`, `/break`).
  - Removed 17 superseded `contentEditable` / nested-scroll / inline-bible files (`InlineStoryBibleSection.tsx`, `SheetSubToolbar.tsx`, `useManuscriptBoxHeight.ts`, `useManuscriptEditor.ts`, `manuscriptDomOffsets.ts`, `manuscriptReconcile.ts`, `scrollParent.ts`, `manuscriptDecorations.ts`, `manuscriptHistory.ts`, `manuscriptMarkup.ts`, and co-located tests).
- **Inline AI Diff, 0-TOCTOU Stream Flush & Describe 6 Senses (`inlineDiffState.ts`, `useInlineAiDiff.ts`, `InlineAiDiffBar.tsx`, `useDirectStreamBridge.ts`, `useNovelcrafterStream.ts`, `novelcrafterStreamHelpers.ts`, `ChapterSelectionToolbar.tsx`, `useChapterEditorController.ts`)**:
  - Streamed Write, Beat, and Rewrite previews directly into ProseMirror via `addToHistory: false` with 1-step `Ctrl+Z` Accept (`Tab`), clean Discard (`Esc`), and Retry / Shorter / Longer modifiers; flushed fresh prose synchronously via `getFreshChapterProse` / `chapterProseOverride` before API submission; upgraded selection bubble Describe into a 6-sense dropdown (`sight`, `sound`, `smell`, `taste`, `touch`, `metaphor` + All).
- **Single-Scroll Write Layout, Focus Mode, Find & Replace, Goals/Sprint, Mobile Parity & Prompt Inspector Toggle (`ChapterEditorWorkspace.tsx`, `NovelcrafterWriteStage.tsx`, `ChapterFindReplaceBar.tsx`, `findReplaceEngine.ts`, `WritingGoalSprintPopover.tsx`, `useWritingGoalsAndSprint.ts`, `writingGoals.ts`, `NovelcrafterMobileUtilityBar.tsx`, `NovelcrafterMobileAiSheet.tsx`, `FocusModeStatusBar.tsx`, `PromptSourceTooltip.tsx`, `NovelcrafterStudioApp.tsx`, `PromptStudioApp.tsx`)**:
  - Unified Write viewport into a single vertical scroll container with per-chapter `scrollTop` memory, 2-tier toolbar (`ChapterAiToolbar` / `NovelcrafterMobileUtilityBar`), Real Focus Mode (`Ctrl+Shift+F`), Unicode in-chapter & cross-chapter Find & Replace (`Ctrl+F` / `Ctrl+Shift+H` with `confirm()` guard), Daily/Chapter/Story Goals + Sprint timer (`15`/`25`/`45`m + WPM), 6-tier Escape arbitration (`resolveStudioEscapeAction`), full Mobile AI parity (`NovelcrafterMobileAiSheet`), and opt-in `showPromptInspector: false` default backed by a single root `<TooltipPrimitive.Provider>` and single window sync listener.

---

## 2026-12-16: Novelcrafter Studio Phase 2 — Normalized Persistence, IndexedDB Sync & Conflict UI

- **Domain Modularization (`storyConstants.ts`, `storySchemas.ts`, `streamSchemas.ts`, `types.ts`, `xmlPreviewTags.ts`, `streamRouting.server.ts`, `streamProviders.server.ts`, `payloadBudget.ts`, `draftReconciler.ts`, `draftStorage.ts`)**:
  - Split all 4 oversized `src/lib/features/novelcrafter/` modules along 1-way DAG boundaries so every non-test library file stays strictly `<= 400` lines with zero ESM TDZ cycles, and added optional per-chapter `version` to `NovelcrafterChapterSchema`.
- **Normalized 5-Table Persistence, Fail-Closed AES-256-GCM & Partial Chapter Save (`supabase/migrations/20261216120000_novelcrafter_normalized_tables.sql`, `storyEncryption.server.ts`, `legacyStoryStorage.server.ts`, `storyPersistence.server.ts`, `chapterPersistence.server.ts`, `api/novelcrafter/chapters/[chapterId]/route.ts`, `api/novelcrafter/state/route.ts`)**:
  - Added 5 RLS-protected Supabase tables (`novelcrafter_stories`, `novelcrafter_chapters`, `novelcrafter_codex_entries`, `novelcrafter_snapshots`, `novelcrafter_history_cards`) and 2 `SECURITY DEFINER` atomic RPCs (`nc_save_story_atomic`, `nc_patch_chapter_atomic`) with zero-downtime read-only legacy `messages` fallback and atomic lazy migration.
  - Added `PATCH /api/novelcrafter/chapters/[chapterId]` partial saves and structured `409 STALE_CHAPTER_STATE` / `STALE_STORY_STATE` payloads (`serverChapter` / `serverState`).
- **IndexedDB Offline Draft Store, Scope-Merging Sync & 2-Way Conflict Modal (`indexedDbDraftStore.ts`, `storySyncProtocol.ts`, `storySyncCoordinator.ts`, `conflictDiff.ts`, `storyConflictActions.ts`, `ConflictResolutionModal.tsx`, `NovelcrafterModalsHost.tsx`, `PromptStudioApp.tsx`, `vi.ts`, `en.ts`)**:
  - Replaced quota-bound `localStorage` draft persistence with native IndexedDB (`LRU 20`, memory fallback for Safari Private Mode/quota, `migrateLegacyLocalStorageDraft`), merged dirty scopes across 3s debounce + in-flight queues (`PATCH` vs `PUT` routing + `404` fallback), and wired accessible 2-way Inline/Side-by-Side conflict resolution on both `/novelcrafter` and `/novelcrafter/prompts`.
- **Model-Aware Dynamic Context Window & Parser Hardening (`contextBudget.ts`, `promptBuilder.ts`, `feedbackParser.ts`, `characterParser.ts`, `openingsParser.ts`, `chapterOutline.ts`)**:
  - Scaled prompt budgets across 4 tiers (`32K` / `200K` / `600K` / `1M` via `resolveMaxStoryContextBudget` and `computeDynamicContextBudget`) and hardened all 4 LLM output parsers against code fences, CDATA, curly quotes, checkbox bullets, and truncated streaming JSON/XML.

---

## 2026-12-16: Novelcrafter Studio Phase 1 — Security, Data Integrity, Editor & UX Stabilization

- **API Auth, Limits & Concurrency Hardening (`api/novelcrafter/{state,stream}/route.ts`, `storyPersistence.server.ts`, `limits.ts`, `streamQuotaGuard.server.ts`, `quickCheck.server.ts`)**:
  - Enforce `requireApprovedUser()`, explicit `runtime = "nodejs"` + `dynamic = "force-dynamic"`, and canonical `apiResponse.ts` envelopes (`409` JSON via `HTTP_STATUS.CONFLICT` for `DESTRUCTIVE_SAVE_REJECTED` and `STALE_STORY_STATE` when `sanitized.version < existingVersion`), avoiding redundant double `getUserLimits()` lookups and rejecting blank/disallowed `featureModels` entries on `POST /api/novelcrafter/state`.
  - Wrap all user-supplied Story Bible, chapter title, and prose segments with `escapeXmlPromptText()` in `quickCheck.server.ts`, and include `appearance`, `relationships`, and `secret` in destructive-save character-count protection.
- **Domain, Matching & Exporter Integrity (`codexMatcher.ts`, `manuscriptExporter.ts`, `storyBibleSerializer.ts`, `manuscriptHistory.ts`, `stateLimits.ts`, `storyBibleLimits.ts`)**:
  - Normalize NFC Vietnamese diacritics in `codexMatcher.ts` with grapheme-safe UTF-16 offset mapping (`CLUSTER_REGEX`); split `StoryBibleSerializeMode` (`"ai"` vs `"author_export"`) so exports render `actTitle` and preserve `snake_case` under `_` markdown stripping; export `CHARACTER_TRAITS_MAX_CHARS = 4000`; add `5000ms` coalesce span + `7.5M` char memory cap in `manuscriptHistory.ts`; migrate card truncation marker to `[[TRUNCATED:150000]]` with `hasCardTruncationNotice()`.
- **Editor Engine, Hooks & SSR Fixes (`useDirectStreamBridge.ts`, `useManuscriptEditor.ts`, `useChapterEditorController.ts`, `useNovelcrafterStream.ts`, `useStudioLayout.ts`, `vi.ts`, `en.ts`)**:
  - Bridge pre-stream prose snapshots for single `Ctrl+Z` undo, add IME `isComposingRef` guard, W3C `paste` + `beforeinput` dedupe, SSR-safe default width in `useStudioLayout`, localized `toast.error` feedback, auto-open History pane for rewrite/describe/expand/brainstorm actions, and remove `useAutoResizeTextarea.ts` plus dead mutators.
- **UI, Accessibility & Semantic Token Polish (`StudioLoadingSkeleton.tsx`, `ChapterFeedbackGutter.tsx`, `ChapterSnapshotsModal.tsx`, `NovelcrafterAiComposer.tsx`, `ManuscriptTypographyMenu.tsx`, `StoryBibleWorkspace.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `NovelcrafterAiSettingsWorkspace.tsx`, `ChapterQuickCheckDialog.tsx`, `PromptStudioApp.tsx`)**:
  - Add accessible `StudioLoadingSkeleton`, replace custom dropdown with Radix `DropdownMenu` in `ChapterFeedbackGutter`, enforce `confirm({ variant: "danger" })` before deleting characters/world/outline items/snapshots, clear AI composer on submit + support `Ctrl/Cmd+Enter` + show selection chip, add WAI-ARIA `role="radio"` / `aria-checked` and `tablist` Arrow/Home/End navigation, move dynamic manuscript height to `--nc-manuscript-height`, separate `isStreaming` vs `isLoadLocked`, and standardize semantic tokens/focus rings across dark/light themes.

---

## 2026-12-14: Update Hosting Documentation for Oracle Cloud + Coolify Migration

- **Migrate Hosting & Operations Documentation (`docs/architecture.md`, `docs/security.md`, `docs/features.md`, `docs/models.md`)**:
  - Update hosting platform from Vercel to Oracle Cloud Infrastructure (OCI) managed via Coolify (`www.vikini.net`, `output: "standalone"` on port `3000` with `HOSTNAME=0.0.0.0`, Cloudflare `DNS only` mode, and `0 */6 * * *` Coolify Scheduled Tasks calling `GET /api/cron/cleanup`).
  - Document Coolify environment variable management (`Literal` interpolation for secrets containing `$`, `DATA_ENCRYPTION_KEY` backup requirements, `DEEPSEEK_API_KEY`, `ATTACHMENTS_BUCKET`, `WEB_SEARCH_ENABLED`, and optional rate-limit overrides).
  - Update security rules (`docs/security.md`), admin external-config table (`docs/features.md`), and timeout runtime note (`docs/models.md`) to match OCI/Coolify operations.

---

## 2026-12-14: Upgrade Next.js to `16.5.1` (Security Upgrade)

- **Upgrade Next.js Packages (`package.json`, `package-lock.json`, `next-env.d.ts`)**:
  - Upgrade `next` (`^16.4.0` -> `^16.5.1`), `@next/bundle-analyzer` (`^16.3.3` -> `^16.5.1`), and `eslint-config-next` (`^16.4.0` -> `^16.5.1`), keeping `react@19.2.3`, `react-dom@19.2.3`, and `next-auth@5.0.0-beta.32` intact.
  - Remediate all 10 `next@16.4.0` production advisories (`GHSA-2464-fhr4-w9xw`, `GHSA-673q-mjm6-r5xr`, `GHSA-p3m5-59mp-jv5r`, `GHSA-mfr8-8qww-v76h`, `GHSA-vc7v-qv4w-wrv8`, `GHSA-7qx7-33qx-rqx2`, `GHSA-f3mh-rxg3-f5g2`, `GHSA-pc58-hwjq-p385`, `GHSA-rhh4-g77r-r9qj`, `GHSA-vvgp-ww4w-46vf`), verified via fail-closed `npm audit --omit=dev --json` (`0` hits on `next`/`@next/*`), `npm run type-check`, `npm run lint`, `npm run test:run` (`379` files / `3,039` tests), and `npm run build`.
  - Document the `16.5.1` security baseline and `16.5.x` readiness in `docs/security.md` and `docs/plans/README.md`.

---

## 2026-12-14: Achieve Nano Banana 3 Full Feature Parity in Image Studio

- **Unlock 14 Aspect Ratios & Custom Pixel Dimensions (`modelCapabilities.ts`, `studioAccessPolicy.ts`, `studioPromptTemplates.ts`, `CustomDimensionsControl.tsx`, `StudioInspector.tsx`)**:
  - Enable all 14 extended ratios (including `1:4`, `4:1`, `1:8`, `8:1`) on `gemini-nano-banana-3` and `gemini-nano-banana-2.1` alongside `gemini-3.1-flash-image`.
  - Add `CustomDimensions` (`256–8192`, ratio `<= 8:1`, disabled in `upscale`/`layers`/`perception`), omitting `aspect_ratio` and steering composition via prompt directives.
- **CSP-Safe Interactive SVG Layer Editor (`svgSanitizer.ts`, `svgEditorHelpers.ts`, `SvgStageViewer.tsx`, `SvgLayerEditorSidebar.tsx`)**:
  - Replace Node-only `Buffer` calls in `svgSanitizer.ts` with isomorphic UTF-8 base64 encoding; add interactive `<g>` visibility toggle, multi-`<tspan>` safe `<text>` editing, Reset, live `<img src="data:image/svg+xml;base64,...">` preview (zero `dangerouslySetInnerHTML`), and delayed `Blob` `.svg` download while keeping `GalleryDetailDialog` backward-compatible.
- **Hard Mask + Additional Refs, Object Cutouts & Visual Markup (`markupComposite.ts`, `useMaskCanvas.ts`, `MaskCanvasOverlay.tsx`, `InspectorModeControls.tsx`, `interactionsResponseParser.ts`)**:
  - Allow up to 12 extra multimodal refs alongside `base_image` + `mask` in `edit_mask`; add `multi_object_cutout` & `visual_markup_cutout` presets (`Cutout 1..N`, `hasAlpha: true`) with two-canvas `strokeCanvas` + `baseCanvas` compositing so eraser strokes preserve the base image.
- **Multimodal PDF/Video Inputs & Bucket Parity (`mediaMagicBytes.ts`, `studioMediaValidation.ts`, `referenceImageStorage.ts`, `nb3MediaPreparation.server.ts`, `nb3InteractionsService.server.ts`, `supabase/migrations/20261214000000_ensure_attachments_bucket_nb3_media.sql`)**:
  - Validate PDF (`<= 3`, NB3 only) and Video (`<= 2`, MP4/WebM/MOV across all 3 models) via magic bytes & strict ISO BMFF `ftyp` major brands, poll Gemini Files `ACTIVE` with `AbortSignal.any` + `285_000ms` timeout budget, clean up temp paths & Gemini files in `finally`, and align `attachments` bucket limits.
- **Edit Thread Bar, Multi-Image Batch Upscale & Hooks Decomposition (`editThreadHelpers.ts`, `StudioEditThreadBar.tsx`, `StudioReferenceStrip.tsx`, `StudioStageToolbar.tsx`, `studioActionExecution.ts`, `useImageGenStudio.ts`, `useImageStudioActions.ts`, `useStudioSettings.ts`, `vi.ts`, `en.ts`)**:
  - Add cycle-safe lineage breadcrumbs (`Original -> Edit #1 -> ...`), `parentMessageId` conversation IDOR checks, `continueEditTurn` toggle, `excludeActiveSource`, `StudioExecutionResult` batch upscale queue/toast, and symmetrical bilingual UI translations.

---

## 2026-12-13: Optimize `.agents/` Governance & Hooks for Google Antigravity 2.0

- **Harden `code-freeze-guard.js` & `command-policy.js` (`.agents/scripts/{code-freeze-guard.js,code-freeze-guard.test.ts,command-policy.js,command-policy.test.ts}`)**:
  - Support Antigravity 2.0 `edit_file` `args.Edits` (`{ Target, Replacement }`) via all-or-nothing `extractMultiEditParts()` and `hasEmptyEdit` to block mixed deletion Fast-Track bypasses while preserving `assessTestIntegrity()` detection.
  - Switch `runHook()` and `installCrashHandlers()` from `exitCode: 2` to `exitCode: 0` with synchronous `fs.writeSync(1, ...)` fail-closed JSON via `safeFormatFallback()` (`TC-G1` Spec Change Loại C + `TC-AG2-01..07`).
  - Add read-only `git grep` and `git ls-files` allowlists (`SAFE_GIT_PATHSPEC`, strict flag allowlists, unquoted `,`/`\`/`[`/`]` blocks, and `tokenizeSegment()` quote-splitting guards, verified by `TC-E1`/`TC-E2`).
- **Standardize Subagents, Rules, Skills & Docs (`.agents/agents/{planner,reviewer,qa}/agent.md`, `.agents/agents/reviewer/*.md`, `.agents/rules/{00-core,01-coding,02-quality,03-ui,05-plan-review}.md`, `.agents/README.md`, `.agents/skills/review-animations/SKILL.md`, `docs/{architecture,lessons-learned,plans/README}.md`)**:
  - Migrate subagent `tools:` to Antigravity 2.0 primitives (`read_file`, `write_file`, `edit_file`, `run_command`, `search_web`) with `commandExecutionPolicy: sandbox`; trim `planner/agent.md` below `8,000` chars / `9,500` bytes; remove `disable-model-invocation: true` from `review-animations/SKILL.md`.
  - Document Async Subagents (`send_message` reuse, fresh Critic `invoke_subagent`, reactive wakeup, `manage_subagents(kill)`), Gemini 4 model routing (`Carbon`/`Argon`/`Neon`/`Hydrogen` + dynamic model labels), `/run-workflow`, `/swarm`, Browser Subagent, and `src/` relative paths.

---

## 2026-12-10 (Hotfix 3): Optimize Image Studio Sample & Style Assets (`.webp`, `StudioPreviewImage`, Cache Headers)

- **Convert & Resize 36 Studio Preview Assets (`public/templates/*.webp`, `public/styles/*.webp`, `public/assets/providers/gemini.png`)**:
  - Replace 18 `public/templates/*.png` (`14.81 MB`) with `512×384` WebP (`~658 KB`; first 6 default cards `~231 KB`) and 18 `public/styles/*.png` (`16.43 MB`) with `192×192` WebP (`~168 KB`), deleting all 36 legacy `.png` files.
  - Compress `public/assets/providers/gemini.png` in-memory to `128×128` lossless RGBA PNG (`1.04 MB` ➔ `12.9 KB`) while preserving alpha transparency.
- **Add `StudioPreviewImage` & Upgrade Loading Strategy (`src/app/features/image-gen/components/{StudioPreviewImage,StudioPreviewImage.test,StudioStage,StudioStage.test,StyleSelector,StyleSelector.test,TemplateModal,TemplateModal.test}.tsx`, `src/lib/features/image-gen/templates{.ts,.test.ts}`)**:
  - Render token-driven `<Skeleton>` on `bg-(--surface)` during decoding, detect cached `img.complete && naturalWidth > 0`, apply `loading="eager"` + `fetchPriority="high"` on starter templates & modal preview and `loading="lazy"` + `fetchPriority="low"` on style tiles, and handle error fallback cleanly.
- **Configure Long-Lived Static Cache Headers (`next.config.ts`)**:
  - Add `Cache-Control: public, max-age=604800, stale-while-revalidate=2592000` for `/templates/:path*` and `/styles/:path*` while preserving all 8 `/:path*` security headers.

---

## 2026-12-10 (Hotfix 2): Fix Gallery `57014` Statement Timeout, Studio Handoff Race & Gallery SVG Badge

- **Fix `GET /api/gallery` HTTP 500 (`57014` statement timeout) & slow `GET /api/conversations` (`supabase/migrations/20261210120000_gallery_and_messages_indexes.sql`, `src/app/api/gallery/route.{ts,test.ts}`, `docs/{database-schema,security}.md`)**:
  - Add composite indexes (`idx_conversations_user_updated`, `idx_messages_conversation_created_at`) and partial gallery indexes (`idx_messages_gallery_created_at`, `idx_messages_gallery_conv_created`) plus `.not("meta", "is", null)` query alignment.
- **Fix `Open in Studio` Handoff Race Condition (`src/app/features/image-gen/components/hooks/{useStudioSettings,useStudioSettings.test,imageStudioTypes,useImageStudioActions,useImageStudioActions.test,useImageGenStudio}.ts`)**:
  - Gate rank coercion and default-model selection behind `accessResolved = quotaLoaded || hasByokKey`, resolving `setQuotaLoaded(true)` in `fetchBatchQuota`'s `finally` block so Pro/Admin handoffs preserve `?mode=...` while Basic/offline states fail closed.
- **Show `SVG` Badge on Layered SVG Cards (`src/app/features/gallery/components/GalleryView.{tsx,test.tsx}`)**:
  - Render compact `SVG` badge alongside `2K`/`1K` when `img.svgAsset?.storagePath` exists with a raster preview without duplicating on SVG-only cards.

---

## 2026-12-10 (Hotfix): Fix NB3 Interactions `safety_settings.threshold` & Post-Prettier CI Gates

- **Fix Gemini Interactions API `safety_settings` HTTP 400 (`src/lib/features/image-gen/interactionsPayloadBuilder.{ts,test.ts}`)**: Replace `"block_none"` (Enterprise-only) with `"off"` across both normal and `upscale` interaction payloads, enforced at compile time and verified by `TC-NB3-13a/b` and `NP-SAFETY-01`.
- **Fix Post-Prettier CI Failures & 13 ESLint `curly` Warnings (`TC-13`, `TC-G5`, `01-coding.md`)**:
  - Split `src/lib/features/image-gen/studioNetworkHelpers.ts` (+ co-located `studioNetworkHelpers.test.ts`) out of `studioHelpers.ts` while preserving 1-way facade re-exports and test mocks.
  - Extract `useStudioSettings.ts`, `useStudioProjects.ts`, `useStudioItemActions.ts`, and `studioActionExecution.ts` from `useImageGenStudio.ts` and `useImageStudioActions.ts` so every Studio hook stays comfortably under `300` lines after Prettier (`<= 350L` cap).
  - Stabilize `export const maxDuration = 300;` at `src/app/api/edit-image/route.ts:36` (`TC-G5`) and add explicit `{}` braces for all 13 `curly` warnings across Image Studio API routes, hooks, and helpers.

---

## 2026-12-10: Rebuild Image Studio Around Nano Banana 3 (Interactions API) & Upgrade Gallery

- **Migrate Image Generation to Gemini Interactions API (`v1beta`, `300s` timeout) & Clean Legacy Providers (`package.json`, `src/lib/core/{genaiClient,modelRegistry}.ts`, `src/lib/features/image-gen/{modelCapabilities,imageDimensionProbe,svgSanitizer,interactionsPayloadBuilder,interactionsResponseParser,nb3InteractionsService.server,studioPersistence.server,referenceImageStorage,core/ImageGenFactory,providers/GeminiNativeImageProvider}.ts`)**:
  - Remove `OpenAIImageProvider`, `ReplicateImageProvider`, `replicate` SDK dependency, and `gemini-3-pro-image*` / `gpt-image-2` / `dall-e-3` / `flux-schnell` options cleanly.
  - Keep `gemini-nano-banana-3` as default (when Pro/Admin or Gemini BYOK is present) plus 2 backups (`gemini-nano-banana-2.1` default for Basic without BYOK, `gemini-3.1-flash-image` for `0.5K`/`1:4`/`4:1`/`1:8`/`8:1`), enforcing capability and Rank+BYOK access gating via `modelCapabilities.ts`.
  - Add pure PNG/JPEG/EXIF-aware dimension probing, fixpoint SVG XSS sanitization, Interactions payload builder (`thinking_level`, `image_config.task`, `previous_interaction_id`, `image_metadata` `base_image`/`mask`), sequential >15 MB Gemini Files API spill with guaranteed cleanup, and multi-asset storage cleanup (`storageCleanup.ts`, `messages.ts`, `conversations.ts`).
- **Rebuild API Routes, Canvas-First Image Studio (`/images`), & Upgraded Gallery (`/gallery`) (`src/app/api/{generate-image,edit-image,edit-image-multi,image-studio/svg/[messageId],gallery,gallery/[id]}/route.ts`, `src/app/features/image-gen/components/**`, `src/app/features/gallery/**`, `src/lib/features/gallery/{galleryMapper,galleryFilters}.ts`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Implement all 6 studio modes (`create`, `edit_mask` with lossless binary PNG mask canvas `useMaskCanvas`, `upscale` up to 14 inputs / 8K, `svg_layering`, `layers` 3–6 RGBA decomposition + cutout stack, `perception` segmentation/depth/normals + `SplitCompareSlider`), 14 reference images, Google Search grounding citations, Gemini-only `SettingsModal` BYOK unlock, and `.bg-checkerboard` alpha preview across Studio, Lightbox, Chat preview, and Gallery.
  - Upgrade `/gallery` with `GET /api/gallery/[id]` asset re-signing, `GalleryDetailDialog`, Studio mode & Legacy model filters, SVG-only item cards/protection, and "Open in Studio" handoff.

---

## 2026-12-09: Align Gemini 4 With Official Docs & Add Model Pricing & Comparison Modal

- **Unify `createGenAIClient()` (`apiVersion: "v1beta"`), uppercase `ThinkingLevel` enum, Gemini 4 `high` default thinking, `autoTitleEngine` headroom, and `cachedContentTokenCount` tracking (`src/lib/core/{genaiClient,geminiSdkHelpers,autoTitleEngine,modelRegistry}.ts`, `src/app/api/chat-stream/streaming/{types,gemini-stream,post-processing,utils}.ts`, `src/lib/features/chat/streamProtocolTypes.ts`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts`, `src/lib/features/projects/embedding.server.ts`, `src/lib/features/image-gen/providers/GeminiNativeImageProvider.ts`, `src/app/api/{edit-image,edit-image-multi,generate-image}/route.ts`, `src/app/features/chat/components/hooks/useThinkingLevel.ts`)**:
  - Export `GEMINI_API_VERSION = "v1beta"` and `createGenAIClient()` in `genaiClient.ts`, migrating all 5 direct `new GoogleGenAI` callers so only 1 module instantiates `GoogleGenAI` across the repo.
  - Export `toGeminiSdkThinkingLevel()` in `geminiSdkHelpers.ts`, remove duplicate `GEMINI_SDK_THINKING_LEVEL_MAP` from `novelcrafterStreamRunner.server.ts`, and send canonical uppercase `ThinkingLevel` enums from `gemini-stream.ts`.
  - Switch Gemini 4 (`gemini-4-hydrogen`, `gemini-4-neon`) default thinking level from `"medium"` to `"high"` across chat streaming, `useThinkingLevel`, and Novelcrafter (keeping explicit `"off"`/`"minimal"` clamped to `"low"`).
  - Update `autoTitleEngine.ts` to use `DEFAULT_GEMINI_UTILITY_MODEL` (`gemini-3.5-flash-lite`, `MINIMAL`) as primary, `gemini-4-hydrogen` (`LOW`, `maxOutputTokens >= 256` headroom) as fallback, and `extractGeminiResponseText()` to strip thought parts.
  - Extract, emit via SSE, type in `streamProtocolTypes.ts`, and persist `cachedContentTokenCount` in `messages.meta`, normalize `isGemini3Model()` for `gemini-3.5-flash-lite`, and refine `modelDescNeon4` positioning (preserving No-USD invariant).
- **Add 13-Model Pricing & Feature Comparison Modal (`src/lib/core/{modelRegistry,modelPricing}.ts`, `src/app/features/chat/components/{ModelComparisonCards,ModelComparisonDialog,ModelPickerList,ModelSelector,ComposerOptionsSheet,ComposerLeadingControls}.tsx`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Add `modelSupportsVision()` SSOT in `modelRegistry.ts` and `modelPricing.ts` covering all 13 `SELECTABLE_MODELS` with verified 2026 USD/1M token rates (including Claude 5.5 Haiku `<=100K`/`>100K` tiers, Qwen4 `$0.024` cache read, starting-rate indicators for multi-host OpenUncensored models, and Groq Free Tier limits), derived runtime capabilities, diacritic-insensitive search, 6 filters, and 4 sort modes.
  - Expose **"So sánh & Bảng giá" / "Compare & Pricing"** button in `ModelPickerList` footer on Desktop & Mobile; lift `ModelComparisonDialog` outside `ComposerOptionsSheet` in `ComposerLeadingControls` to avoid nested Radix `modal={true}` dialogs on Mobile, with direct model selection, access control / offline guards, and `disabled` state reset across streaming transitions.
  - Sync `docs/{models,contracts,CHANGELOG}.md`, `docs/plans/README.md`, and verify via unit tests + Playwright Visual QA (Desktop `1440×900` & Mobile `375×812` × Dark/Light).

---

## 2026-12-09: Upgrade `@google/genai ^3.8.0` & Integrate Gemini Decisions API (`gemini-decision-1`) Across Chat, Projects RAG & Novelcrafter Studio

- **Upgrade `@google/genai` (`^2.10.0` → `^3.8.0`) and add fail-open core Decisions client (`package.json`, `src/lib/core/genaiClient.ts`, `src/lib/core/decisionsClient.ts`, `src/lib/core/geminiSdkHelpers.ts`, `src/lib/utils/{constants,envValidation}.ts`, `src/lib/features/projects/embedding.server.ts`, `src/lib/features/image-gen/providers/GeminiNativeImageProvider.ts`, `src/app/api/{generate-image,edit-image,edit-image-multi}/route.ts`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts`)**:
  - Pin explicit `apiVersion: "v1beta"` across `getGenAIClient()` and all 5 direct `new GoogleGenAI` call sites to preserve full compatibility with explicit context caching, preview models, and `/v1beta/decisions` on SDK v3.x, and adopt native `ThinkingLevel.XHIGH`.
  - Add `decisionsClient.ts` wrapping `ai.decisions.create({ model: "gemini-decision-1", api_version: "v1beta" })` with clamped `DECISIONS_TIMEOUT_MS` (`1800ms` default, `[500, 5000]`), `maxRetries: 0`, `AbortController` + `clearTimeout` cleanup, `DECISIONS_API_ENABLED` kill-switch, strict upstream type guards (`noul`/`choice`/`score`), and fail-open behavior.
- **Integrate Chat Auto Model/Thinking Router & Smart Web Search Trigger (`src/lib/features/chat/{chatDecisionRouter.server.ts,streamProtocolTypes.ts,streamProtocol.ts}`, `src/app/api/chat-stream/{chatStreamCore.ts,validators.ts,streaming/{types,gemini-stream,openai-stream}.ts}`, `src/app/api/messages/route.ts`, `src/app/features/chat/components/{AssistantBubbleHeader.tsx,ChatBubble.tsx,ChatControls.tsx,ComposerLeadingControls.tsx,ComposerOptionsSheet.tsx,ChatMessagesArea.tsx,ChatConversationView.tsx,ChatApp.tsx}`, `src/app/features/chat/components/hooks/{useAutoRouterPreference.ts,chatStreamConversationHelper.ts,useWebSearchPreference.ts,useChatStream*.ts}`)**:
  - Combine `task_tier` (`choice`), `complexity` (`score`), and `needs_web_search` (`noul`) into 1 single-pass Decisions API call, filtering candidates by `userLimits.allowed_models` ∩ `hasProviderCredentials()` ∩ `TurnMediaRequirements` (history files + Google Workspace links) ∩ Web Search constraints (`alwaysSearch` Gemini-only; `needs_web_search` server-search-capable models only) and re-checking `assertModelAllowedForUser`.
  - Add `modelExecutesServerWebSearch()` fast-path avoiding redundant Decisions calls on non-search providers, immediate `req.signal.aborted -> 499` guard before DB writes, `smartSuppressed: true` SSE meta handling, canonical `meta.model` + `meta.autoRoute` persistence across both SSE completion and `POST /api/messages` partial sync, Desktop/Mobile Auto Router toggles, and `AssistantBubbleHeader` badge.
- **Add Projects RAG Reranker / Relevance Gate (`src/lib/features/projects/{ragReranker.server.ts,ragContext.server.ts}`)**:
  - Widen vector retrieval to `Math.min(maxChunks * 3, 15)` when Decisions API is enabled, score all candidate chunks in 1 single-pass `score` request, drop high-confidence noise (`score < 1.2 && confidence >= 0.6`), and fail open to cosine order on error/timeout.
- **Add Novelcrafter Quick Quality & Consistency Check + Built-in Bilingual Guide (`src/lib/features/novelcrafter/{quickCheckTypes.ts,quickCheck.server.ts}`, `src/app/api/novelcrafter/quick-check/route.ts`, `src/app/features/novelcrafter/{hooks/useChapterQuickCheck.ts,utils/exportManuscriptAction.ts,components/{QuickCheckGuideSection.tsx,ChapterQuickCheckDialog.tsx,NovelcrafterQuickCheckHost.tsx,ChapterAiToolbar.tsx,NovelcrafterTopBarMenu.tsx,NovelcrafterTopBar.tsx,NovelcrafterWriteStage.tsx,NovelcrafterStudioApp.tsx}}`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Add `POST /api/novelcrafter/quick-check` (`maxDuration = 30`, `requireApprovedUser()`, per-user rate limit, 2 MiB payload guard, Zod v4, IDOR ownership check) reusing `selectStoryBibleDependencies("feedback", ...)` to evaluate 6 chapter quality/consistency criteria in ~200ms while respecting section & card `*VisibleToAI` flags.
  - Add `ChapterQuickCheckDialog` (Results & 5-section built-in Guide tabs using canonical VI term `Hồ sơ Truyện` / EN `Story Bible`) mounted outside `NovelcrafterViewPanel` via `NovelcrafterQuickCheckHost` with draft-story auto-creation (`ensureActiveStory`), detailed developmental feedback CTA, Desktop toolbar trigger, and Mobile/Desktop `⋯` menu entries.

---

## 2026-12-08: Integrate OpenUncensored Models, Switch Default Model to GPT-OSS 120B & Add User-Selectable Default Model

- **Add OpenUncensored provider client, 13-model catalog, and Gemini utility separation (`src/lib/core/openUncensoredClient.ts`, `src/lib/core/modelRegistry.ts`, `src/lib/core/modelPicker.ts`, `src/lib/utils/constants.ts`, `src/lib/utils/envValidation.ts`, `src/lib/utils/errors.ts`, `src/lib/core/autoTitleEngine.ts`, `src/lib/features/files/fileProcessors.ts`, `src/app/api/{describe-image,generate-image,prompt-suggest}/route.ts`)**:
  - Add OpenAI-compatible singleton client `openUncensoredClient.ts` (`https://api.openuncensored.com/v1`, `OPENUNCENSORED_API_KEY`) and redact `OPENUNCENSORED_API_KEY` and `ou-...` tokens in `sanitizeError()`.
  - Register 4 OpenUncensored models (`deepseek-v4.1-flash-1017-uncensored-thinking`, `kimi-k3.1-pro-uncensored`, `qwen4-35b-a3b-uncensored`, `glm-5.3-uncensored`) with `1M` context and `65,536` max output tokens alongside `z-ai/glm-5.2` (OpenRouter CoreWeave FP4) and new `kimi`/`qwen` UI groups; retire `deepseek/deepseek-v3.2:floor`, `deepseek/deepseek-v4.1-flash`, and `deepseek/deepseek-v4-pro` into `MODEL_ALIASES`.
  - Switch `DEFAULT_MODEL` to `openai/gpt-oss-120b` (Groq Free Tier) while isolating `DEFAULT_GEMINI_UTILITY_MODEL = "gemini-3.5-flash-lite"` for all internal `@google/genai` utility callers.
- **Implement OpenUncensored Chat & Novelcrafter streaming and retire OpenRouter DeepSeek modules (`src/app/api/chat-stream/streaming/openuncensored-stream.ts`, `src/lib/features/chat/openUncensoredHelpers.ts`, `src/lib/features/chat/thinkTags.ts`, `src/app/api/chat-stream/chatStreamCore.ts`, `src/app/api/chat-stream/streaming/openai-stream.ts`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts`)**:
  - Add `createThinkTagStreamSplitter()`, `buildOpenUncensoredRequestParams()`, `extractOpenUncensoredReasoning()`, and `classifyOpenUncensoredError()` (`OPENUNCENSORED_INSUFFICIENT_CREDITS`, `OPENUNCENSORED_RATE_LIMIT`, `OPENUNCENSORED_UNAVAILABLE`), preserving `16,384` CoT `max_tokens` floor, `empty_response` (502), `emptyAnswerNotice`, and `processPostStream`.
  - Remove obsolete `deepseek-stream.ts`, `deepseek-request-builder.ts` (and their tests), plus the `openrouter:web_search` branch from `openai-stream.ts`.
- **Add per-user default model persistence, fail-closed API, and WAI-ARIA Grid Model Picker UI (`supabase/migrations/20261208000000_openuncensored_and_default_model.sql`, `src/types/database.types.ts`, `src/lib/core/defaultModel.ts`, `src/lib/core/limits.ts`, `src/app/api/user/allowed-models/route.ts`, `src/app/api/user/default-model/route.ts`, `src/app/features/chat/components/{ChatApp.tsx,ModelPickerList.tsx,ModelAvatar.tsx,StreamErrorBanner.tsx}`, `src/app/features/chat/components/hooks/{useAllowedModels.ts,useModelSelection.ts,useThinkingLevel.ts,useChatStreamExecution.ts}`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Add idempotent migration creating nullable `profiles.default_model` and updating `rank_configs.allowed_models` for `basic`/`pro`/`admin`.
  - Add `PATCH /api/user/default-model` (`requireApprovedUser`, `consumeRateLimit`, Zod v4, `isSelectableChatModelId`, `assertModelAllowedForUser`, `.eq("email", userId)`) and expose `default_model` in `GET /api/user/allowed-models` and server conversation creation fallbacks.
  - Upgrade `ModelPickerList` to a WAI-ARIA 1.2 Grid Popup Combobox with Star default toggle, `"Mặc định"` / `"Default"` pill, single hoisted `useAllowedModels` instance, synchronous `getCurrentLandingModel()` New Chat sync, `xhigh` thinking option for OpenUncensored reasoning models, Lucide `Moon`/`Sparkles` brand avatars, and 1:1 VI/EN translations.
  - Add 8 co-located test files and update 26 existing test suites (`339/339` files, `2,816/2,816` tests passing), verify via Playwright Visual QA (Desktop 1440px & Mobile 375px × Dark/Light, `0` `axe-core` violations), and sync `docs/{models,database-schema,contracts,security,architecture}.md` and `docs/plans/README.md`.

---

## 2026-12-07: Fix First-Message Infinite `"Đang tải..."` Loading Spinner & Conversation Creation Lifecycle Races

- **Eliminate `loadingMessages` leak and spurious empty-conversation fetches (`useChatStreamController.ts`, `useChatMessageActions.ts`, `useChatStreamExecution.ts`, `chatStreamHookTypes.ts`)**:
  - Add a unified `abortMessageLoad()` primitive clearing both `loadAbortRef` and `loadingMessages` across `resetChatUI()`, `handleNewChat()`, `handleSelectConversation(null)`, `applyCreatedConversation()`, and `coreSend()`, backed by a defense-in-depth `loadAbortRef.current === null` branch in `fetchConversationMessages()`'s `finally` (while keeping `loadingMessages === true` during concurrent `conv-A → conv-B` switches).
  - Recover cleanly under React 19 Strict Mode (`next dev`) by resetting `prevConversationIdRef.current = null` when unmount cleanup aborts an in-flight load, and add an ordered external `selectedConversationId` prop-transition guard (`prevSelectedPropRef` before auto-load) handling Browser Back/Forward (`non-null → null` and `conv-A → conv-B`) with stream cancellation and epoch invalidation.
- **Unify `onBeforeActivate` stale/unmount/cross-stream guards across all 5 conversation creators (`conversationListHelpers.ts`, `useConversationMutations.ts`, `useChatAttachments.ts`, `useProjectNavigation.ts`, `useImageGenController.ts`, `ChatApp.tsx`)**:
  - Extend `CreateConversationOptions.onBeforeActivate` to return `boolean | void` and skip `setActiveId(conv.id)` / `setMessages([])` in `useConversationMutations.ts` when a stale/unmounted caller returns `false` (while keeping sidebar `upsertConversation` + `mutate()` in sync).
  - Expose `markConversationCreated()` (cancelling active streams and aborting message loads before switching refs while preserving typed `input`) and wire `onBeforeActivate` + monotonic epoch/unmount guards across `handleNewChat`, `ensureConversationExists`, `useChatAttachments`, `useProjectNavigation`, `useImageGenController`, and `ChatApp`.
  - Add co-located regression suites (`TC-LOAD-01..11`, `NP-01..05`) in `useConversation.test.ts`, `useChatStreamController.test.ts`, `useChatAttachments.test.ts`, `useImageGenController.test.ts`, and new `useProjectNavigation.test.ts`, verified with Playwright Visual QA (Desktop & Mobile × Dark & Light) and `docs/lessons-learned.md`.

---

## 2026-12-07: Model-Tier System Prompt Budget (50K Cloud / 12K Local), XML-Safe Truncation & Bidirectional Web Search / Always Search Sync

- **Model-tier System Prompt Budget & XML-safe truncation (`src/lib/features/chat/systemPromptBudget.ts`, `systemPromptBudget.test.ts`, `src/lib/utils/constants.ts`, `src/app/api/chat-stream/chatStreamCore.ts`, `src/lib/features/novelcrafter/promptBuilder.ts`)**:
  - Add pure domain engine `systemPromptBudget.ts` raising regular chat system prompt budget to `50,000` characters for all cloud models while keeping a dedicated `12,000`-character safety cap (`STRATA_DEFAULTS.MAX_SYSTEM_PROMPT_CHARS`) for `strata-local`.
  - Replace raw `.slice()` truncation and the undersized `80`-char magic offset with XML-safe and UTF-16 surrogate-safe truncation across GEM + Persona, GEM-only, and Persona-only prompts, logging the exact budget tier and truncated target in `[PROMPT BUDGET]`.
- **Bidirectional Web Search ↔ Always Search sync, conditional UI visibility & Gemini Always Search enforcement (`src/app/features/chat/components/hooks/useWebSearchPreference.ts`, `useWebSearchPreference.test.ts`, `ComposerLeadingControls.tsx`, `ComposerOptionsSheet.tsx`, `src/app/api/chat-stream/contextBuilder.ts`, `chatStreamCore.ts`)**:
  - Refactor `useWebSearchPreference.ts` to React 19 StrictMode-pure refs + value setters: disabling Web Search automatically turns off `alwaysSearch` across state, `localStorage`, and cookies; enabling `alwaysSearch` turns on Web Search; mount reconciles contradictory persisted storage (`web=0, always=1` → `always=0`).
  - Hide the "Always Search" control in both Desktop (`ComposerLeadingControls.tsx`) and Mobile (`ComposerOptionsSheet.tsx`) when Web Search is OFF, and update `countActiveComposerOptions()` so orphaned `alwaysSearch` is never counted when Web Search is OFF.
  - Harden `getWebSearchConfig()` (`contextBuilder.ts`) to return `{ enableWebSearch, alwaysSearch, WEB_SEARCH_AVAILABLE }` fail-closed when `webSearchEnabled=0`, `!webSearchAllowed`, or `!WEB_SEARCH_AVAILABLE`, and append `ALWAYS_SEARCH_PROTOCOL` exclusively inside `createGeminiStream()` (`chatStreamCore.ts`) before composite caching and Gemini streaming so Always Search genuinely forces Google Search on Gemini without affecting non-Gemini providers or `gemMeta.systemInstructionChars`.
  - Add co-located test suites (`systemPromptBudget.test.ts`, `useWebSearchPreference.test.ts`) and expand `contextBuilder.test.ts`, `chatStreamCore.test.ts`, `ComposerLeadingControls.test.tsx`, and `ComposerOptionsSheet.test.tsx`; sync `docs/contracts.md`, `docs/lessons-learned.md`, and `docs/plans/README.md`.

---

## 2026-12-07: Fix Chat GEM Loading Regression, Silent SSE Error Swallowing & Landing QuickSwitch Draft Flow

- **Fix backend GEM instructions query regression (`src/lib/features/gems/gems.ts`, `gems.test.ts`)**:
  - Update `getGemInstructionsForConversation()` to select only existing columns (`id, user_id, is_premade`) from `gems` (removing nonexistent `instruction, instructions` columns that caused PostgREST `42703` failures after commit `adcb4b6a`), preserve fail-closed tenant/premade ownership validation before querying `gem_versions`, and throw `DatabaseError` fail-closed when `gem_versions` returns a DB error.
  - Add strict column-allowlist schema probes (`TC-GEM-01`, `TC-GEM-02`, `NP-01`, `NP-02`) in `src/lib/features/gems/gems.test.ts`.
- **Eliminate silent GEM load failures on server & client (`chatStreamCore.ts`, `streamProtocol.ts`, `useChatStreamReader.ts`, `vi.ts`, `en.ts`)**:
  - Log full GEM load failures via `coreLogger.error` with `unknown` narrowing in `buildSystemPrompt()`, and sanitize `gemMeta.error` to `"GEM_LOAD_FAILED"` in `production` (never empty on error, never leaking PostgreSQL schema details).
  - Handle SSE `meta` event `type: "gem"` in `useChatStreamReader.ts` to log via `logger.error` and display a non-blocking bilingual toast (`gemStreamLoadFailed` in `vi.ts`/`en.ts`).
- **Fix Landing QuickSwitch, Mobile Options Sheet & Modal draft-conversation flow (`draftConversation.ts`, `useChatAttachments.ts`, `useGemStore.ts`, `usePersonaStore.ts`, `useGemPersonaSync.ts`, `ChatApp.tsx`, `ChatControls.tsx`, `ComposerLeadingControls.tsx`, `ComposerOptionsSheet.tsx`, `GemQuickSwitch.tsx`, `PersonaQuickSwitch.tsx`, `GemManager.tsx`, `PersonaManager.tsx`)**:
  - Add a `generation` counter to `createDraftCoordinator()` and stabilize `useChatAttachments.ts` with `onBeforeActivate`, `isUnmountedRef`, `navigationEpochRef`, and `pendingDraftIdRef` so single-flight survives `createConversation` ref updates and `setActiveId` → `await mutate()`, while aborting without URL hijack on navigation/unmount.
  - Forward `ensureConversationId` and Mobile `onBeforeOpenModal` through composer controls into `GemQuickSwitch`/`PersonaQuickSwitch`, prevent double-click duplicate `PATCH` and null-clear orphan drafts, close `ComposerOptionsSheet` before opening `GemModal`/`PersonaModal` on Mobile, and enable on-demand draft creation from Landing `GemManager`/`PersonaManager` modals with safe JSON error parsing, bilingual toasts, and managed close timers.
  - Update co-located test suites (`+4` new test files: `useChatAttachments.test.ts`, `useGemPersonaSync.test.ts`, `GemManager.test.tsx`, `PersonaManager.test.tsx`) and sync `docs/database-schema.md`, `docs/contracts.md`, `docs/lessons-learned.md`, and `docs/plans/README.md`.

---

## 2026-11-30: Security Upgrade for Upstash SDK (`@upstash/redis` 1.36.1 → 1.41.1)

- **Upgrade `@upstash/redis` to `1.41.1` (`package.json`, `package-lock.json`)**:
  - Pin `@upstash/redis` (the only Upstash dependency in this repository) to `^1.41.1` (`1.41.1` locked), addressing Upstash Security Advisories `GHSA-47w4-pcfr-c689` (commit `d1ba5fd`: `subscribe`/`psubscribe` path segment encoding and `.`/`..` rejection) and `GHSA-4mjg-j935-75w4` (commit `eaf7774`: `__proto__` own-property safety in hash/KV result parsing), along with `autoPipeline` slot-leak fix (`d36776b`) and default plain-JSON `responseEncoding: false` (`2254796`).
  - Confirm all 7 existing Redis callers remain compatible without runtime source changes.
- **Add real-SDK regression probes and update security docs (`src/lib/core/redis.server.test.ts`, `docs/security.md`, `docs/plans/README.md`)**:
  - Add `TC-UP-01..03` via `vi.importActual("@upstash/redis")` with in-memory `fetch` stubs covering dot-segment rejection, channel encoding and `AbortSignal` SSE teardown, `hgetall` `__proto__`/`constructor` prototype safety, and `autoPipeline` (`/pipeline`) `eval`/`setex`/`get` UTF-8 JSON plus direct `scan` under `responseEncoding: false`.
  - Document the `@upstash/redis >= 1.41.1` security baseline in `docs/security.md` and register the plan in `docs/plans/README.md`.

---

## 2026-11-27: Raise Governance Rule Character Budgets (28K Always-On, 16K/24KB Per-Rule) & Add `verify-docs` Co-Located Tests

- **Raise Governance rule budgets to align with Antigravity 2026 caps (`.agents/rules/02-quality.md`, `.agents/README.md`, `.agents/agents/reviewer/agent.md`)**:
  - Update per-rule limits to `<= 16,000` chars and `<= 24,000` UTF-8 bytes (matching Antigravity's `24 KB` line-truncation ceiling) and unify `always_on` total budget to `<= 28,000` chars (~54%–70% of the `20,000`-token `defaultRulesBudget`), keeping `.agents/agents/*/agent.md <= 10,000` chars and `reviewer/agent.md < 7,500` chars unchanged.
  - Synchronize Fail Criterion #6 in `.agents/agents/reviewer/agent.md` to eliminate stale `12,000`-char checks.
- **Upgrade `scripts/verify-docs.mjs` and add co-located tests (`scripts/verify-docs.test.ts`, `.agents/scripts/code-freeze-guard.test.ts`)**:
  - Export `RULE_MAX_CHARS`, `RULE_MAX_BYTES`, `ALWAYS_ON_MAX_CHARS`, `AGENT_MAX_CHARS`, `isAlwaysOnRule()` (YAML frontmatter-scoped), and `checkGovernanceLimits()` in `scripts/verify-docs.mjs` with full strict `// @ts-check` JSDoc annotations and an `isMainModule()` guard for side-effect-free ESM imports.
  - Create `scripts/verify-docs.test.ts` (`VD-01`..`VD-06`, covering boundary values, multi-byte Vietnamese UTF-8 byte ceiling, `always_on` frontmatter isolation, CLI exit `0`/`1`, and import isolation) and update `.agents/scripts/code-freeze-guard.test.ts` (`TC-08`, M5, `TC-H`, `TC-STE-01`, `TC-STE-04` `NP-1`/`NP-4`/`NP-5`) as a Type C Approved Spec Change.

---

## 2026-11-27: Adopt ASD-STE100 ("STE-lite") Bilingual Writing Rules Across Governance Tiers

- **Add core STE-lite writing guidelines in `.agents/rules/00-core.md` (`always_on`)**:
  - Append a 3-line `STE-lite (VI & EN)` directive (`+408` LF / `+411` CRLF chars) under `## Communication Protocol` covering lexical consistency, active voice with named actor, one idea/action per sentence, zero fluff/metaphors, and Untouchables preservation while keeping tone `Professional, friendly` and total `always_on <= 17,000` under both LF and Windows CRLF.
- **Expand bilingual UI microcopy & Fixed Bilingual UI Glossary in `.agents/rules/04-bilingual.md` and `.agents/skills/add-translation/SKILL.md`**:
  - Add `## STE-Lite Microcopy Guidelines (VI & EN)` for buttons, empty states, and toast/error messages plus a 22-term `## Fixed Bilingual UI Glossary` grounded in `src/lib/utils/translations/vi.ts` and `en.ts`.
  - Add a validation checklist item in `.agents/skills/add-translation/SKILL.md` so Fast-Track edits check the glossary.
- **Create `.agents/rules/06-writing-style.md` (`trigger: glob`) and update governance indexes & tests**:
  - Add `trigger: glob` rule (`globs: "docs/*.md, docs/**/*.md, **/docs/*.md, **/docs/**/*.md"`) covering Procedural vs. Descriptive separation, lexical consistency, zero AI-slop, Untouchables, document-type rules, and Anti-Nitpick guidance for `@reviewer`/`@qa`.
  - Register `06-writing-style.md` in `.agents/rules/02-quality.md` (`+64` LF / `+65` CRLF chars), `.agents/README.md`, `docs/plans/README.md`, and add co-located unit tests `TC-STE-01..TC-STE-04` (including 3 Negative Probes) in `.agents/scripts/code-freeze-guard.test.ts`.

---

## 2026-11-22: Fix Cross-OS Path/URL Handling in Visual QA Runner on Linux CI & Resolve ESLint `curly` Warning

- **Khắc phục triệt để 2 lỗi CI trên `ubuntu-latest` trong `scripts/visual-qa-runner.mjs`**:
  - Chuẩn hóa phân cách đường dẫn `toPosix(s)` trước `path.isAbsolute`/`path.resolve` trong `validateScriptPath` (sửa `VQ-04`) và dùng `path.posix.extname(toPosix(p))` trong `checkSecretAndExt` để chặn đồng nhất dotfile backslash (`tests\.js`) trên Linux.
  - Chuyển `killProcessTree` nhánh `win32` sang `path.win32.join` tránh đường dẫn trộn dấu phân cách trên Linux CI.
  - Cập nhật `isMainModule` (`@param {string | undefined} metaUrl`) dùng tường minh `path.win32` / `path.posix` + xác thực chặt gốc tuyệt đối (chặn driveless `\home\...` trên Linux CI & tiền tố ổ đĩa Windows dưới `linux`) + `pathToFileURL(normalized, { windows: isWin })` bọc `try/catch` fail-closed (sửa `VQ-15`).
- **Xử lý cảnh báo ESLint `curly` duy nhất trong repo (`src/lib/features/chat/googleDocsResolver.server.ts:420-422`)**:
  - Bọc khối `{ ... }` cho nhánh `if (isHtmlPayload(xlsxRes.contentType, xlsxRes.bytes))` (đưa `npx eslint . --max-warnings 0` về 0 errors, 0 warnings).
- **Kiểm thử & Living Docs**: Mở rộng `VQ-04`, `VQ-05`, `VQ-09`, bổ sung `VQ-16` (cross-OS hai chiều `win32` ↔ `linux` + Negative Probes) trong `scripts/visual-qa-runner.test.ts`, bổ sung `TC-GD-09-Sheet (NP-4)` trong `googleDocsResolver.server.test.ts`, và ghi nhận bài học `/post-fix` vào `docs/lessons-learned.md`.

---

## 2026-11-22: Gemini-Native Agent Governance (Remove Claude Code CLI) & Playwright Visual QA Anti-Hang Runner

- **Gỡ bỏ hoàn toàn Claude Code CLI & chuẩn hóa kiến trúc quản trị Gemini-Native**:
  - Xóa đích danh 10 tệp cấu hình/script/stub của Claude Code CLI (`.agents/scripts/run-claude.ps1`, `claude-planner-prompt.md`, `claude-reviewer-prompt.md`, `CLAUDE.md`, `.claude/settings.json`, `.claude/settings.local.json`, và 4 stub `.claude/skills/vikini-*/SKILL.md`), bảo toàn nguyên vẹn 4 Git worktree trong `.claude/worktrees/` và AI provider Anthropic Claude cấp ứng dụng (`src/lib/core/claudeClient.ts`, `@anthropic-ai/sdk`).
  - Thu hẹp loại trừ sang `".claude/worktrees/**"` trong `vitest.config.ts`, `eslint.config.mjs`, `.gitignore` và bỏ qua `.claude/worktrees` trong `scripts/verify-docs.mjs`.
  - Cập nhật đồng bộ `.agents/scripts/command-policy.js` (chặn 100% lệnh `powershell`/`claude` và `visual-qa-runner.mjs` khỏi read-only allowlist), `code-freeze-guard.js`, `scripts/verify-plan.mjs`, 5 tệp rules (`00-core.md`, `01-coding.md`, `02-quality.md`, `03-ui.md`, `05-plan-review.md`), 3 tệp subagents (`planner`, `reviewer`, `qa`), `.agents/README.md`, `docs/architecture.md`, `docs/plans/README.md` sang luồng `@planner` + `@reviewer` + **Independent Critic Pass** (subagent `@reviewer` mới tinh không chia sẻ lịch sử cho plan nhạy cảm `CRITIC_REQUIRED yes`), đồng thời cập nhật 4 bộ test governance (`GC-01`..`GC-08`, `TC-08`, `TC-H`, `VP-13`).
- **Cơ chế chống treo Playwright Visual QA vĩnh viễn trên Windows & Linux CI (`scripts/visual-qa-runner.mjs`)**:
  - Xây dựng runner tái sử dụng `scripts/visual-qa-runner.mjs` cùng 15 bài test co-located `scripts/visual-qa-runner.test.ts` (`VQ-01`..`VQ-15`): chuẩn hóa ổ đĩa Windows (`canonicalizeWindowsPath`), xác thực `--script` trước & sau `realpathSync` (chặn traversal, `.env*`, symlink/junction escape), cách ly đủ 20 biến E2E + bơm `NODE_PATH` / `VISUAL_QA_WORKSPACE_PKG` / `VISUAL_QA_PLAYWRIGHT_ENTRY`, kiểm tra cổng `exclusive: true`, spawn `next dev` với `stdio: "ignore"` + `unref()` + `detached` theo OS, dọn sạch cây tiến trình cháu (`System32\taskkill.exe /F /T /PID` / `process.kill(-pid, "SIGKILL")`), watchdog cứng thoát mã `124` (an toàn cho Vitest worker), và khôi phục `next-env.d.ts` chính xác từng byte.
  - Ghi quy tắc bắt buộc vào `.agents/rules/03-ui.md` và lưu bài học `/post-fix` vào `docs/lessons-learned.md`.

---

## 2026-11-22: Fix User Chat Bubble LTR Left-Overflow on Long Unbroken URLs

- **Chặn triệt để lỗi tràn trái (unscrollable LTR left-overflow) trên bóng tin nhắn người dùng (`ChatBubble.tsx`, `BubbleMarkdown.tsx`)**:
  - Bổ sung `min-w-0` cho toàn bộ chuỗi flex container và `min-w-0 max-w-full` cho hộp bóng `.rounded-2xl` của tin nhắn người dùng, đồng thời tách `px-1` riêng cho nhánh `isBot` (loại bỏ xung đột cascade `px-1` vs `px-4`) và giữ nguyên hành vi shrink-to-fit (không gắn `w-full` cho `!isBot`).
  - Thay `break-words` (`overflow-wrap: break-word`) bằng Tailwind CSS v4 `wrap-anywhere` (`overflow-wrap: anywhere`) trong `BubbleMarkdown.tsx` cho nhánh người dùng (`isBot === false`), giúp URL dài (Amazon, Google Docs) tự xuống dòng gọn trong `max-w-[85%]` mà vẫn giữ nguyên xuống dòng theo ranh giới từ cho văn bản thường và co gọn cho tin nhắn ngắn.
  - Cố định chiều rộng chế độ chỉnh sửa tin nhắn trên Desktop (`max-w-full ... md:w-[min(60vw,32rem)]`) tránh co hẹp còn `215px` trong container shrink-to-fit.
- **Chống tràn ngang liên đới cho `ThinkingBlock` & `FileInMessage` (`BubbleHelpers.tsx`, `FileInMessage.tsx`)**:
  - Bổ sung `w-full min-w-0` và `wrap-anywhere overflow-x-hidden` cho vùng nội dung mở rộng của `ThinkingBlock` khi `<thought>` chứa URL dài.
  - Bổ sung `min-w-0 max-w-full` và `max-w-[min(220px,100%)] min-w-0` cho chip tệp đính kèm trong `FileInMessage`.
- **Kiểm thử & Visual QA**: Bổ sung 2 bộ test co-located mới (`BubbleMarkdown.test.tsx`, `FileInMessage.test.tsx`) và mở rộng `ChatBubble.test.tsx`, `BubbleHelpers.test.tsx` (`TC-UB-01..09`), kèm kiểm chứng Playwright Visual QA đa góc nhìn (Desktop `1440×900` & Mobile `375×812` × Dark/Light, `getBoundingClientRect()`, `overflowWrap === "anywhere"`, `axe-core`) và ghi bài học vào `docs/lessons-learned.md`.

---

## 2026-11-22: Public Google Docs / Sheets / Slides Auto-Resolution (All Models) & Claude 5.5 Native PDF Support

- **Tự động đọc link Google Docs / Sheets / Slides chia sẻ công khai cho toàn bộ 12 models (`googleDocsUrl.ts`, `googleDocsResolver.server.ts`, `chatStreamCore.ts`)**:
  - Thêm bộ tách & chuẩn hóa URL thuần `googleDocsUrl.ts` (hỗ trợ `/u/{n}/`, `?tab=`, `?gid=`/`#gid=`, khử trùng lặp, trần `3` link/tin nhắn, validate `gid`/`tab` bằng regex + `URLSearchParams`, chặn hostname giả mạo & URL nhúng query).
  - Tạo service bảo mật server-only `googleDocsResolver.server.ts` tái sử dụng `validateSafeUrl()` (`ssrfGuard.server.ts`) kết hợp allowlist host Google ở từng hop redirect (`redirect: "manual"`, `credentials: "omit"`, chặn `username`/`password`/cổng khác `443`), streaming byte cap (`20 MB` Gemini/Claude Direct, `15 MB` OpenRouter Claude, `25 MB/lượt`, `15 MB` XLSX, `2 MB` text), timeout `12s`/`20s` + dọn listener `AbortSignal`, phát hiện link Private (`accounts.google.com` / `401`/`403` / HTML sign-in), tự động fallback **PDF→TXT** khi vượt trần (xử lý an toàn ảnh siêu phân giải `7168×9600`) và **XLSX→CSV** (tái sử dụng `parseXlsxWithExcelJs()` + `validateZipArchiveSafety()`), thoát delimiter chống prompt injection, và dọn tệp tạm Gemini Files API (`15–20 MB`) idempotent qua `onStreamFinally`.
  - Tính ngân sách văn bản Google Docs cho **Strata Local** theo `Math.floor(resolveStrataThinkingPlan(...).promptBudgetTokens / 1.25)` chỉ trừ token lượt hiện tại (không trừ lịch sử `128K` và tuyệt đối không bơm `inlineData`).
- **Nâng cấp Native PDF cho Claude 5.5 & Guard 5 Stream Engines (`modelRegistry.ts`, `attachmentProcessor.ts`, `anthropic-message-mapper.ts`, `streaming/*`)**:
  - Bổ sung SSOT `getModelPdfCapability()` kiểm tra raw model ID trước `normalizeModelForApi()`.
  - Tách `anthropic-message-mapper.ts` ánh xạ `application/pdf` sang `BetaRequestDocumentBlock` (`type: "document"`) cho Direct Anthropic; nâng cấp `attachmentProcessor.ts` hỗ trợ tệp PDF tải lên cho Claude Direct (`<= 20 MB`) & OpenRouter Claude (`<= 15 MB`) với pre-check `f.size_bytes` trước `downloadFileBytes()`.
  - Cập nhật `openai-stream.ts` (OpenRouter Claude `type: "file"` + `plugins` có điều kiện, giữ `content: string` cho Groq/Grok/GLM/DeepSeek V3.2), `deepseek-stream.ts` (lọc `image/*` thuần), `gemini-stream.ts` (`sanitizeGeminiContents()` lược `filename`, guard mock `undefined`, `onStreamFinally`), `strata-stream.ts`, và `post-processing.ts` (`mergeUrlContextEntries()` chống ghi đè SSE `urlContext` + lưu trong `savePartialOnce()` ở cả 5 engine).
- **UI Chip Trạng Thái Song Ngữ (`ChatBubble.tsx`, `SourceLinks.tsx`, `vi.ts`, `en.ts`)**:
  - Hiển thị chip Google Docs/Sheets/Slides theo Vikini 3.0 tokens (`focus-visible:ring-2 focus-visible:ring-(--ring)`, không `uppercase`) kèm 7 khóa song ngữ VI/EN đối xứng và hiển thị rõ trạng thái `Chỉ văn bản` / `Riêng tư` / `Không thể đọc`.
- **Kiểm thử**: Bổ sung 3 bộ test mới (`googleDocsUrl.test.ts`, `googleDocsResolver.server.test.ts`, `anthropic-message-mapper.test.ts`) và mở rộng 9 bộ test co-located hiện hữu (`TC-GD-01..12`, `TC-CL-01..04`, `TC-MR-01`), đạt toàn bộ `npm run verify` và Playwright Visual QA 4 góc nhìn (Desktop/Mobile × Dark/Light).

---

## 2026-11-22: Cleanup Legacy Base64 Reference Image Flow & Migrate Variation to 40MB Direct Upload

- **Di cư nút Tạo biến thể (`requestImageVariation`) sang Direct Upload 40 MB (`src/lib/features/image-gen/studioHelpers.ts`)**:
  - Chuyển `requestImageVariation` từ Base64 sang tải blob, kiểm tra dung lượng `0 < size <= 40 MB`, chuẩn hóa MIME (`normalizeVariationMime`), upload trực tiếp qua `uploadReferenceImages` và truyền `options.referenceImagePaths` (chấm dứt nguy cơ lỗi Vercel `413` với ảnh 4K).
  - Bổ sung ánh xạ lỗi `40MB` sang khóa song ngữ `studioRefFileTooLarge` trong `classifyStudioError`.
- **Dọn sạch hoàn toàn mã nguồn chế độ Base64 cũ**:
  - Xóa `convertReferenceImagesToBase64`, `fileToBase64`, và tham số `referenceImagesBase64` / nhánh `options.referenceImages` trong `studioHelpers.ts`.
  - Xóa `referenceImage` và `referenceImages` khỏi `ImageGenOptions` (`types.ts`), `imageGenOptionsSchema` / auto-route / `savedOptions` (`src/app/api/generate-image/route.ts` — Zod tự động strip unknown keys từ client cũ), và xóa nhánh parse base64 data URL trong `GeminiNativeImageProvider.ts`.
- **Kiểm thử**: Cập nhật đồng bộ 3 bộ test co-located (`studioHelpers.test.ts`, `generate-image/route.test.ts`, `GeminiNativeImageProvider.test.ts`) kèm Wiring & Negative Probes (`TC-CLEAN-01..03`, `WP-CLEAN-01..02`, `NP-CLEAN-01..03`).

---

## 2026-11-22: Reference Images 40MB Direct Upload (Image Studio)

- **Nâng giới hạn ảnh tham chiếu lên 40 MB / ảnh (tối đa 4 ảnh) qua Direct Upload**:
  - Thêm endpoint batch `POST /api/generate-image/reference-upload-url` (`src/app/api/generate-image/reference-upload-url/route.ts`) cấp Signed Upload URLs cho 1–4 ảnh trong 1 request (tiêu tốn 1 lượt rate limit), kèm Auth, Gatekeeper fail-closed (`503`/`403`), kiểm tra sở hữu hội thoại (`assertConversationOwner`), và đường dẫn thuần ASCII `${userId}/${conversationId}/ref-<uuid>.<ext>`.
  - Tạo module bảo mật `src/lib/features/image-gen/referenceImageStorage.ts` xác thực chống IDOR/Path Traversal, kiểm tra `blob.size <= 40 MB` **trước** `arrayBuffer()` (OOM guard), xác thực magic bytes thực tế (PNG/JPEG/WebP/GIF), và dọn file tạm fail-safe trong `finally` (kể cả khi bị từ chối sớm ở gatekeeper/batchSize/quota).
  - Nâng cấp `GeminiNativeImageProvider.ts` hỗ trợ `resolvedReferenceImages`: dùng `inlineData` khi tổng `<= 15 MB`, tự động chuyển sang **Gemini Files API** (`ai.files.upload` + `fileData`) trên cùng client (tương thích BYOK) khi `> 15 MB` và xóa ngay qua `ai.files.delete` trong `finally`.
  - Cập nhật client Image Studio (`uploadPresentation.ts`, `ControlPanelReferenceImages.tsx`, `studioHelpers.ts`, `useImageStudioActions.ts`): đồng bộ whitelist 4 MIME (`image/png,image/jpeg,image/webp,image/gif`), nâng ngưỡng Image Studio lên 40 MB (giữ nguyên 10 MB mặc định cho `TemplateModal`), upload trực tiếp lên Supabase Storage bằng `PUT` (bỏ qua trần 4.5 MB của Vercel), cách ly bộ `ref-<uuid>` cho từng nhánh khi batch `numberOfImages > 1`, và thêm khóa song ngữ VI/EN (`studioRefFileTooLarge`, `studioRefUploadFailed`).
- **Kiểm thử**: Bổ sung 3 bộ test mới (`referenceImageStorage.test.ts`, `reference-upload-url/route.test.ts`, `GeminiNativeImageProvider.test.ts`) và mở rộng 5 bộ test co-located hiện hữu (`TC-REF-01..11`, `WP-1..3`, `NP-1..5`).

---

## 2026-11-22: Fix Image Studio `57014` Statement Timeout When Generating With Reference Images

- **Ngăn phình JSONB khi lưu tin nhắn ảnh (`src/app/api/generate-image/route.ts`)**:
  - Loại bỏ trường base64 dung lượng lớn (`referenceImage`, `referenceImages`) khỏi `savedOptions` trước khi lưu vào `messages.meta` (`originalOptions` và `metadata.originalOptions`), chỉ giữ các tùy chọn nhẹ và đính kèm `referenceImageCount` (khi `> 0`), đồng thời vẫn truyền nguyên vẹn ảnh tham chiếu cho `provider.generate(...)`.
  - Khắc phục triệt để lỗi production HTTP `500` do PostgreSQL `code: '57014'` (`canceling statement due to statement timeout`) khi upscale/tạo ảnh có ảnh tham chiếu trong Image Studio.
- **Kiểm thử & Bài học**: Bổ sung 4 test case co-located (`TC-GI-META-01..04`) kèm Wiring/Negative Probes trong `src/app/api/generate-image/route.test.ts` và ghi nhận bài học trong `docs/lessons-learned.md`.

---

## 2026-11-21: Queue-to-Send While Uploading (Auto-Send After Upload Completes)

- **Bít khoảng mù New Chat & đồng bộ hóa luồng tải tệp (`useFileUpload.ts`, `useGlobalFileDropPaste.ts`, `uploadPresentation.ts`)**:
  - Tách `useGlobalFileDropPaste.ts` (drag/drop & paste ở cấp `window`) và bổ sung helper thuần `mergeDispatchFileIds` / `isPendingSendReadyToFlush` / `safeAbortXhr` / `createAbortableSleep`.
  - Nạp `enqueueFiles` + `hydrateQueuedImagePreviews` **đồng bộ trước khi `await ensureConversationId()`**, theo dõi `isPreparingUpload` (`preparingCountRef` guard `!isStale()`) để `isUploadBusy = isPreparingUpload || isUploading` là `true` ngay từ mili-giây `0` trên New Chat (chấm dứt gửi prompt trơn thiếu ảnh và tạo hội thoại trùng).
  - Xử lý fail-closed toàn bộ nhánh cạnh: kiểm tra `if (isStale())` đầu tiên sau `ensureConversationId`, gọi `onSessionReset` trên `switchedAway` (`null -> conv-existing`) và `onError` trên `!targetConvId` / HTTP 200 thiếu payload `file` / XHR error **trước** khi xóa queue hay hạ `isUploadBusy`.
- **Trải nghiệm Queue-to-Send chuẩn Gemini / Claude / ChatGPT (`usePendingUploadSend.ts`, `useComposerFileActions.ts`, `PendingUploadSendBanner.tsx`, `ComposerSubmitButton.tsx`, `InputForm.tsx`)**:
  - Khi người dùng gõ lệnh và nhấn `Enter` hoặc click **Gửi** trong lúc ảnh/tệp đang tải lên, composer giữ nguyên prompt, hiển thị `<PendingUploadSendBanner />` (spinner + thông điệp song ngữ + nút **Hủy gửi**, hỗ trợ `Escape` có guard `FileLightbox`/IME), chuyển nút hành động sang `type="button"` click-to-cancel (trong khi nhấn `Enter` lặp là idempotent no-op), và tự động gửi kèm đầy đủ `fileIds` (gộp đồng bộ `files` + `recentCompletedIds`, chờ khớp `expectedConversationId` trên New Chat và không xóa ngược `sentFileIds`) ngay khi toàn bộ tệp tải xong.
  - Tự động hủy chờ gửi sạch khi bất kỳ tệp nào lỗi (1 `toast.info` chống spam), người dùng hủy/xóa tệp, sửa văn bản / chèn giọng nói / chọn gợi ý, chuyển hội thoại, bật Image Mode, `isStreaming`, `disabled`, hoặc unmount.
- **Song ngữ & Kiểm thử**: Bổ sung 6 khóa song ngữ VI/EN (`vi.ts`, `en.ts`), 4 bộ test co-located mới (`useGlobalFileDropPaste.test.ts`, `useComposerFileActions.test.ts`, `usePendingUploadSend.test.ts`, `PendingUploadSendBanner.test.tsx`, `ComposerSubmitButton.test.tsx`) + cập nhật `uploadPresentation.test.ts`, `useFileUpload.test.ts`, `InputForm.test.tsx` (`TC-QS-01`..`TC-QS-09`) và Playwright Visual QA 4 góc nhìn (Desktop/Mobile × Dark/Light).

---

## 2026-11-21: Chat Streaming Progress, Tool Activity & Upload UX/Animation Overhaul

- **Chat Streaming Progress & Anthropic Tool Activity (Workstream 1)**:
  - Tách `anthropic-tool-helpers.ts` theo dõi độc lập `server_tool_use` và `tool_use` (chấm dứt rò rỉ `currentToolInput`), sửa schema khối kết quả `code_execution_tool_result` / `bash_code_execution_tool_result` / `*_error` theo `@anthropic-ai/sdk`, phát sự kiện `event: meta` tiến độ có tiết lưu (`codeExecutionStatus` `writing` + `chars` ➔ `running` ➔ `done`, `webSearchStatus`, `webFetchStatus`), và thêm ngưỡng timeout riêng cho Claude (`CLAUDE: 300s`, `CLAUDE_DEEP_THINKING: 600s`) trong `types.ts` / `utils.ts`.
  - Bổ sung máy trạng thái `streamActivity.ts` + nối qua `useChatStreamReader` / `useChatStreamController` / `useChatStreamExecution`, sửa `useThinkingStats.ts` và cờ `isThinkingActive` hỗ trợ **interleaved thinking** không rò timer `setInterval(1000)`.
  - Loại bỏ dấu nháy dọc rơi dòng trống `<TypingCursor />` khỏi `BubbleMarkdown.tsx`, thay bằng chỉ báo cuối dòng inline thuần CSS (`.chat-markdown-streaming`), thêm `React.memo(StreamingActivityBar)` (1 vùng `role="status"` duy nhất, shimmer GPU `translate3d`, đếm giờ `tabular-nums`, tự chuyển `"Vẫn đang xử lý..."` sau 8s im lặng), chỉ báo dòng live trên `SmartCode`, và nâng cấp `composer-stream-line` sang shimmer GPU mượt mà.
- **File & Image Upload UI + Animation Overhaul (Workstream 2 — 5 Surfaces)**:
  - **Surface A (Chat Composer)**: Xóa triệt để hiện tượng nhân đôi thẻ + bóng ma 800ms + nhảy thứ tự SWR bằng `renderKeyByFileId` + `localPreviewByFileId` + `completeUpload` đồng bộ 0ms (`store.ts`, `uploadPresentation.ts`) + `sortComposerFiles` tăng dần; thêm xếp hàng upfront (`queued`), trạng thái `"processing"` shimmer khi XHR đạt 100%, hủy riêng từng tệp (`cancelledTempIdsRef` + `Map<tempId, XHR>`), dọn `URL.revokeObjectURL`, sửa `isReady` + chặn `Enter` khi đang tải, sửa dropzone 0px (`min-h-[88px]`) + spinner xóa kẹt, `React.forwardRef` cho `AnimatePresence mode="popLayout"`, nối `onNavigate` cho `FileLightbox`, và thumbnail ảnh trong `FileInMessage`.
  - **Surface B (Files Popover)**: Chuyển `FileManagerPanel` sang Radix `<PopoverContent>` portaled (`ComposerLeadingControls`), đặt `<FileLightbox />` anh em ngoài `<Popover>` để không bị unmount khi Popover đóng, thay toàn bộ ngày tiếng Anh cứng & legacy `var(--...)` bằng khóa song ngữ & Vikini v4 tokens, thêm thumbnail + hàng đợi trực tiếp.
  - **Surface C (Project Knowledge Base)**: Bổ sung `knowledgeUploadHelpers.ts` (XHR tiến độ `uploading %` ➔ `processing` lập chỉ mục + `AbortSignal` khi unmount), kéo-thả `dragDepthRef` + chọn nhiều tệp (`multiple`), hàng lạc quan tách ngoài skeleton/empty state, `AnimatePresence`, thanh dung lượng GPU `scaleX`, và song ngữ hóa lỗi.
  - **Surfaces D & E (Image Studio References, Describe Image, Template Modal)**: Chuyển `ControlPanelReferenceImages` sang `URL.createObjectURL` + `WeakMap` stable key + revoke cleanup + drag-drop + nút xóa hiển thị trên cảm ứng; sửa `DescribeImageView` (`e.target.value = ""`, `dragDepthRef`, `reader.onerror`/`img.onerror` chống treo `analyzing`, cleanup `copyTimeoutRef`) và `TemplateModal` (kiểm tra loại/dung lượng kèm `toast.error` + kéo-thả).
- **Song ngữ & Kiểm thử**: Bổ sung 25 khóa song ngữ VI/EN (`vi.ts`, `en.ts`), cập nhật `docs/contracts.md`, và thêm/cập nhật 21 bộ unit tests co-located + Playwright Visual QA.

---

## 2026-11-21: Fix Image Generation 504 Timeout & Non-JSON Error Parsing

- **Nâng trần thời gian chạy serverless cho 3 route ảnh (`generate-image/route.ts`, `edit-image/route.ts`, `edit-image-multi/route.ts`)**: tăng in-place `export const maxDuration` từ `60` lên `300` giây (tương thích Vercel Fluid Compute, giữ nguyên dòng 36 cho `edit-image/route.ts`) để tránh ngắt sớm `504 Gateway Timeout` khi model `gemini-3-pro-image` xử lý ảnh phức tạp hoặc kèm ảnh tham chiếu.
- **Parse JSON an toàn & phân loại lỗi timeout song ngữ (`studioHelpers.ts`, `useImageGenController.ts`, `EditPanel.tsx`, `vi.ts`, `en.ts`)**: bổ sung `parseImageApiResponse()` đọc `response.text()` và `JSON.parse()` fail-closed để không còn crash `Unexpected token 'A', "An error o"... is not valid JSON` khi gặp phản hồi plain-text/HTML (502/503/504); bổ sung nhánh timeout/gateway trong `classifyStudioError()` kèm 2 khóa song ngữ `studioErrorTimeout` & `studioErrorTimeoutSuggestion`.
- **Kiểm thử co-located**: bổ sung `TC-IMG-01`..`TC-IMG-09` trong `studioHelpers.test.ts`, `useImageGenController.test.ts` (mới), và 3 file `route.test.ts`.

---

## 2026-11-21: Model Catalog Upgrade & Model Picker Redesign

- **Nâng cấp đồng bộ danh mục 12 Model (`src/lib/core/modelRegistry.ts`, `src/lib/utils/constants.ts`, `src/lib/core/geminiSdkHelpers.ts`)**:
  - **Gemini (đầu danh sách)**: giữ `gemini-3.5-flash-lite` (`DEFAULT_MODEL`), thay `gemini-3.8-flash` & `gemini-3-flash-preview` bằng **`gemini-4-hydrogen`** (`1M` ctx, `64K` out, thinking `low/medium/high/xhigh`), thay `gemini-4-argon` bằng **`gemini-4-neon`** (`1M` ctx, `64K` out, thinking `low/medium/high/xhigh`) kèm directional clamping cho `xhigh`.
  - **Claude 5.5**: nâng `claude-haiku-4.5` → **`claude-haiku-5-5`** và `claude-sonnet-4.5` → **`claude-sonnet-5-5`** (`1M` ctx, `128K` out, OpenRouter `anthropic/claude-*-5.5`); cập nhật `anthropic-stream.ts` dùng **Adaptive Thinking** (`thinking: { type: "adaptive" }`, không gửi `budget_tokens`) và bật thinking UI cho cả `claude-haiku-5-5`.
  - **DeepSeek / Grok / GLM / Groq / Local**: giữ 3 model DeepSeek (`v4.1-flash`, `v4-pro`, `v3.2:floor`) và bỏ `deepseek-v4-flash` (xóa dead code `src/lib/core/deepseekClient.ts`); nâng `x-ai/grok-4.3` → **`x-ai/grok-4.7`** (`500K` ctx); giữ `z-ai/glm-5.2` và `strata-local`; đổi Groq sang **`openai/gpt-oss-120b`** (Groq Free Tier, `131K` ctx) kèm helper `isGroqModel()` sửa routing trong `chatStreamCore.ts` và `novelcrafterStreamRunner.server.ts` tránh route nhầm sang OpenRouter.
  - Mở rộng `ThinkingLevel` thêm `"xhigh"` xuyên suốt `validators.ts`, `streaming/*`, `strataThinking.ts`, `useThinkingLevel.ts`, `thinkingOptions.ts`, `novelcrafterStreamRunner.server.ts`, và `docs/contracts.md`.
- **Thiết kế lại Model Picker & Mô tả song ngữ (`src/lib/core/modelPicker.ts`, `ModelPickerList.tsx`, `vi.ts`, `en.ts`)**:
  - Tách `uiGroup` khỏi `providerId`, gom nhóm theo hãng (`Gemini` → `Claude` → `DeepSeek` → `Grok` → `GLM` → `Groq` → `Local Models`), không còn tách rời DeepSeek sang `OpenRouter (Pay)`.
  - Chỉ hiển thị nhãn `Miễn phí` / `Trả phí` (`isFree`) và thông số ngữ cảnh (`formatContextWindow` + `ngữ cảnh`/`context`), bỏ hoàn toàn giá USD; sửa bộ lọc `Miễn phí` lọc theo `isFree === true`.
  - Viết lại toàn bộ 12 `modelDesc*` song ngữ VI/EN theo khuôn mẫu `[Dùng để làm gì] · [Ưu điểm / hiệu quả]` (`line-clamp-2`) và dọn 9 khóa mô tả cũ thừa.
- **Kiểm thử & Tài liệu**: cập nhật 24 bộ unit test liên quan (**24/24 file test, 336/336 tests đạt**), ESLint 0 lỗi trên toàn bộ file sửa, cập nhật `docs/models.md` và `docs/contracts.md`.

---

## 2026-11-21: Code Audit Wave 2B — Frontend 60fps Re-Renders, Hooks Concurrency, Zustand Selectors, Voice/FileUpload & UI Reliability

- **Khóa song ngữ (+16 khóa đối xứng `vi.ts` & `en.ts`)**: bổ sung `streamNetworkError`, `fileUploadBlockedExt`, `fileUploadBlockedMime`, `fileUploadTooLarge`, `fileUploadInitFailed`, `fileUploadNetworkError`, `fileUploadTimeout`, `clearFilesPartialFailed`, `voiceMicDenied`, `voiceNoSpeech`, `voiceAudioCaptureError`, `voiceNetworkError`, `voiceStartFailed`, `studioDeleteFailed`, `studioFavoriteFailed`, `adminBulkPartialFailed` đạt 100% parity qua `_AssertTranslationsParity`.
- **Nhóm 2B.1 — Chat Stream Concurrency, SSE CRLF & `ChatApp` Wiring (`streamProtocol.ts`, `chatStreamHookTypes.ts` mới, `useChatStreamController.ts`, `useChatStreamReader.ts`, `useChatPartialPersistence.ts`, `useChatStreamExecution.ts`, `useChatMessageActions.ts`, `ChatApp.tsx`, `useConversationSelectors.ts`)**: bổ sung `splitSSEFrames` (`/\r?\n\r?\n/`), nối nhiều dòng `data:` và flush `decoder.decode()` + trailing frame cuối stream; thêm `activeConvIdRef`/`loadAbortRef` (abort khi chuyển hội thoại hoặc unmount, bỏ qua `AbortError` giả) và đồng bộ `prevConversationIdRef` diệt double-fetch; bọc `ensureConversationExists(controller)` trong `try/finally` trước khi xóa `input`/append user bubble kèm kiểm tra `abortControllerRef.current === controller` trong `finally`, báo `NETWORK_ERROR` + `toast.error` trước token đầu, tuần tự hóa `finalizeAssistantMessage("aborted").then(() => reloadMessagesAfterStream)`, và nối `renameConversationFinal` + `contextMessagesCount` lên `ChatConversationView`.
- **Nhóm 2B.2 — Chat 60fps `React.memo`, Composer, File Upload & Voice (`BubbleMarkdown.tsx`, `useTTS.ts`, `useImageGenController.ts`, `ChatBubble.tsx`, `ChatMessagesArea.tsx`, `fileUploadHelpers.ts` mới, `useFileUpload.ts`, `useSpeechRecognition.ts`, `voice/index.ts`, `VoiceButton.tsx`, `InputForm.tsx`)**: hoist mảng plugin Markdown lên module scope, bọc `React.memo(ChatMessagesArea)` và cố định 5 callback (`useTTS`/`useImageGenController` refs + 4 wrapper `() => void` trong `ChatBubble` kèm guard `Boolean(safeMessage.id)` cho nút Read Aloud); tách `fileUploadHelpers.ts` loại bỏ lỗi `"[object Object]"` và chuyển `useFileUpload.ts` sang `useFileStore.getState()` + selector `isUploading`, ổn định listener `window`, bảo toàn upload New Chat (`shouldClearQueue`), hủy XHR/retry sleep/multi-file loop khi đổi hội thoại thực hoặc unmount; ổn định callback `useSpeechRecognition.ts` bằng refs + `startSessionIdRef` + guard `recognitionRef.current !== recognition` chống đè `R1 -> R2` + hỗ trợ Strict Mode và bản dịch song ngữ ở cả toast lẫn tooltip `VoiceButton`; lazy-load `FileLightbox` qua `next/dynamic`, kiểm tra `!res.ok` + partial failure khi xóa file và đồng bộ `inputRef.current = next` trong `InputForm`.
- **Nhóm 2B.3 — Unscoped Zustand Selectors (`PERF-03`, `TC-14`/`TC-14b`) & NovelCrafter Client Reliability (20 tệp store consumer gồm `NovelcrafterInheritanceTable.tsx`, 5 test mock Zustand đã hoist, `theme-config.test.ts`, `useNovelcrafterStream.ts`, `novelcrafterStreamHelpers.ts`, `NovelcrafterStudioApp.tsx`, `NovelcrafterWriteStage.tsx`, `NovelcrafterHistoryPane.tsx`, `storySyncCoordinator.ts`, `useStoryPersistenceLifecycle.ts`)**: di cư 100% lệnh gọi `use*Store()` sang atomic selectors kèm AST scanner `TC-14`/`TC-14b` khóa 0 vi phạm trên toàn `src/`; tách leaf component `React.memo(NovelcrafterStreamingCard)` đọc trực tiếp `useNovelcrafterStreamStore` gỡ 3 `useState` 60fps ở tầng cha; xóa `queuedByStory.delete(storyId)` trong `finally` của `storySyncCoordinator.enqueueSave` chống replay bản nháp cũ sau lỗi mạng; bổ sung `isUnmountedRef` (tương thích Strict Mode) dọn sạch cả 3 timer và chặn nhánh 429 `rate_limited` hậu unmount trong `useStoryPersistenceLifecycle`.
- **Nhóm 2B.4 — ImageGen Studio, Admin `UserManager` & Conversation Mutations (`imageStudioTypes.ts` mới, `useImageStudioActions.ts`, `UserManager.tsx`, `useConversationMutations.ts`)**: khóa `generatingRef` + `isUnmountedRef` trong 1 khối `try/catch/finally` chống double-click, deadlock khi `createConversation` lỗi và rò rỉ `setInterval`, kiểm tra `!res.ok` + `logger.error` + `toast.error` cho xóa/yêu thích; bổ sung `encodeURIComponent(user.id)`, `detailAbortRef`/`detailReqIdRef`, `isBulkUpdatingRef` + `disabled={updating === "bulk"}` + `void bulkUpdate(...)`, tách `patchAdminUser`, sửa khóa `confirmAction`, và đồng bộ + thông báo kết quả bán phần trong `UserManager`; thêm `encodeURIComponent(id)` + `toast.error(t("loadMessagesFailed"))` ở `loadConversation` và giữ nguyên hội thoại xóa lỗi trong `deleteAllConversations`.
- **Kiểm thử & Playwright Visual QA**: bổ sung 7 file test mới + cập nhật 15 file test co-located (tổng **301/301 file test, 2.514/2.514 tests đạt**), `tsc --noEmit` 0 lỗi, `eslint .` 0 lỗi/0 cảnh báo, `TC-12`/`TC-13`/`TC-14`/`TC-14b` đạt 100% sau Prettier, và soi trực tiếp **16/16 ảnh Playwright Visual QA** (`/`, `/images`, `/novelcrafter`, `/admin` × Desktop `1440×900` & Mobile `375×812` × Dark/Light: **0 lỗi console/pageerror**, **0 tràn ngang**, **0 lộ khóa dịch**).

---

## 2026-11-21: CI Hotfix — Prettier-Proof Hook Line Budget (`TC-13`) for `useChatStreamExecution` & `useImageStudioActions`

- **Khắc phục lỗi CI `Verify / Type Check + Lint + Test` trên commit `adcb4b6` (`streamProtocol.ts`, `streamProtocol.test.ts`, `useChatStreamExecution.ts`, `studioHelpers.ts`, `studioHelpers.test.ts`, `useImageStudioActions.ts`)**: tách `resetStreamExecutionRefs` + `requestChatStream` + `StreamExecutionRefs` sang `src/lib/features/chat/streamProtocol.ts` (gộp `clearStreamBuffers` trong `useChatStreamExecution.ts` xuống **`294` dòng** sau `prettier --check`) và tách `convertReferenceImagesToBase64` + `resolveBatchFailureReason` + `requestImageVariation` + `fetchStudioBatchQuota` sang `src/lib/features/image-gen/studioHelpers.ts` (đưa `useImageStudioActions.ts` xuống **`316` dòng** sau `prettier --check`, dư `34–56` dòng dưới trần `MAX_HOOK_LINES = 350` của `TC-13`); bổ sung 8 cụm unit test co-located (`TC-HF-01`..`TC-HF-08`) và ghi nhận bài học vào `docs/lessons-learned.md`.

---

## 2026-11-21: Code Audit Wave 2A — Backend Performance, DB/Storage Hygiene, Admin Scale & NovelCrafter Server Reliability

- **Singletons & Shared Helpers (`cache.ts`, `authRevocation.ts`, `batchGenQuota.ts`, `limits.ts`, `openRouterClient.ts`, `deepseekClient.ts`, `projects.server.ts`)**: hợp nhất toàn bộ kết nối Upstash Redis qua singleton `getSharedRedis()` kèm `invalidateAllGemsCache()` (`SCAN` giới hạn 50 vòng + batch `DEL`); chuyển `OpenRouter` và `DeepSeek` SDK sang singleton theo `apiKey` (kèm 2 file unit test mới); thêm `verifyProjectOwnership(projectId, userId)` 1 query và khử N+1 trong `getUserProjects()` bằng 2 truy vấn bulk `.in("project_id", projectIds)` phân trang an toàn vượt trần 1,000 dòng PostgREST.
- **Nhóm 2A.1 — Admin Scale & Cache Coherence (`admin/stats`, `admin/users`, `admin/gems`, `admin/rank-configs`)**: chuyển `/api/admin/stats` sang 9 query `{ count: "exact", head: true }` song song, mốc ngày UTC (`setUTCHours(0,0,0,0)`) và fail-closed `DatabaseError`; bổ sung phân trang `limit`/`offset` (tương thích ngược mặc định `limit=1000`, kiểm tra số nguyên dương chặt `/^\d+$/`, select 5 cột tường minh, kiểm tra `{ error }` khi `PATCH`) cho `/api/admin/users`; bắt lỗi JSON 400, kiểm tra `{ error }` + rollback `gems` khi tạo `gem_versions` thất bại và gọi `invalidateAllGemsCache()` (kể cả trong `finally` của `PUT`) ở `/api/admin/gems`; tách 2 pha Validate-All-Upfront (plain-object, chống trùng `rank`, chuẩn `allowed_models`/`features`) + `finally` `invalidateRankConfigsCache()` ở `/api/admin/rank-configs`.
- **Nhóm 2A.2 — Storage, Document Safety & Validation (`fileService.server.ts`, `gallery/[id]`, `knowledge.server.ts`, `projects/[id]/knowledge`, `projects/[id]/knowledge/search`, `files/route.ts`, `documentParsers.ts`, `ssrfGuard.server.ts`, `prompt-suggest`, `edit-image-multi`, `edit-image`)**: song song hóa upload bằng `Promise.allSettled` luôn thu hồi `gemini.name` khi Storage/DB lỗi, gom xóa theo bucket, thêm `break` chống spin-loop trong `cleanupExpiredFiles`, khởi tạo lười `getGenAIClient()`; đảo thứ tự xóa DB trước Storage best-effort ở `/api/gallery/[id]`; ràng buộc `.eq("project_id", projectId)` khi xóa tài liệu & chia lô 50 chunks/batch có rollback bán phần ở `knowledge.server.ts`; đọc `body.conversationId` trong `DELETE /api/files`; bổ sung bộ lọc Zip-Bomb EOCD + Central Directory (`validateZipArchiveSafety`), cắt sớm `maxChars` và bỏ `eslint-disable no-explicit-any` trong `documentParsers.ts`; export `ALLOWED_IMAGE_MIME_TYPES` raster-only chặn `image/svg+xml` xuyên suốt `ssrfGuard.server.ts`, `edit-image` (giữ nguyên dòng pin 36 `export const maxDuration = 60;`), và `edit-image-multi` (sửa sliding window lượt chẵn, tải ảnh song song `Promise.all`, giới hạn 14MB/10MB); sửa `DEFAULT_MODEL` + JSON 400 + `retryAfterSeconds` ở `/api/prompt-suggest`.
- **Nhóm 2A.3 — Chat Stream Performance, `usageMetadata` & Conversations/Messages (`chatStreamCore.ts`, `gems.ts`, `personas.ts`, `ragContext.server.ts`, `anthropic-stream.ts`, `openai-stream.ts`, `deepseek-stream.ts`, `post-processing.ts`, `conversations.ts`, `api/conversations/route.ts`, `messages.ts`)**: gọi `getUserLimits(userId)` 1 lần trước `loadOrCreateConversation` (chống tạo `conversations` mồ côi khi 403/503) và tái sử dụng cho `assertModelAllowedForUser`/`getWebSearchConfig`, chạy song song GEM/Persona/RAG với preloaded IDs; thu thập đầy đủ token `message_start` + `message_delta` cho Anthropic và chuyển tiếp `usageMetadata` xuống `processPostStream` trên cả Anthropic/OpenAI/DeepSeek (gồm nhánh reasoning-only Case 1); gom `PATCH /api/conversations` thành `updateConversation()` 1 `UPDATE` + 1 cache invalidation, và áp giới hạn `limit = 500` chronological cho `getMessages()` & `branchConversation()` (batch insert 100 dòng).
- **Nhóm 2A.4 — NovelCrafter Server Reliability & Algorithms (`streamQuotaGuard.server.ts`, `storyPersistence.server.ts`, `novelcrafterStreamRunner.server.ts`, `codexMatcher.ts`, `draftStorage.ts`)**: chuyển `streamQuotaGuard.server.ts` sang `getSharedRedis()`, xóa nhánh `NODE_ENV === "test"`, giải phóng in-flight slot ngay trong `.finally()` sau `incrementDailyMessageCount` chống đếm kép; biến `getStoryState` thành 100% read-only chọn theo `(meta.version DESC, meta.updatedAt DESC, created_at DESC)`, chỉ dọn duplicate sau khi CAS `.update()` thành công và giữ kiểm tra ciphertext/JSON hỏng `TC-03A` trong khi bỏ qua `sanitizeStoryState` dư thừa; bổ sung `cancel()` + `streamAc` + `safeEnqueue()` & song song hóa GEM/Persona trong `novelcrafterStreamRunner.server.ts`; hoist `normalize("NFC")` và thay $O(K^2)$ overlap bằng `Uint8Array(textLower.length)` trong `codexMatcher.ts`; nâng cấp Tier 1 & Tier 2 của `enforceStatePayloadBudget` sang binary search $O(\log N)$ giữ nguyên thứ tự tie-break. Cập nhật 39 file test co-located (2 mới, 37 cập nhật) và tài liệu `docs/security.md`, `docs/lessons-learned.md`.

---

## 2026-11-21: UX/UI Audit Phase 6 — Full Modularity, Motion Craft Standardization & Final UX/UI Hygiene

- **Wave 6A — Bilingual Foundation (+12 khóa đối xứng) & Chuẩn hóa Motion Craft (`vi.ts`, `en.ts`, `motion.ts`, `motion.test.ts`, `BubbleHelpers.tsx`, `BubbleAvatar.tsx`, `ChatBubble.tsx`, `FilePreviewCard.tsx`, `ScrollToBottomButton.tsx`, `SidebarItem.tsx`, `SidebarSection.tsx`, `ImageGenStudio.tsx`, `Canvas.tsx`, `EditPanel.tsx`, `ControlPanelPromptSection.tsx`, `TemplateModal.tsx`, `ImageLightbox.tsx`)**: bổ sung 12 khóa song ngữ đối xứng (`scrollToBottom`, `scrollToBottomUnread`, `voiceNotSupported`, `useChromeOrEdge`, `clickToStop`, `clickToSpeak`, `stopSpeaking`, `clickToStopSpeaking`, `listeningAnnouncement`, `adminRankConfigLoadFailed`, `failedSaveConfigs`, `adminStatsLoadFailed`); mở rộng `src/lib/utils/motion.ts` (`DURATION.SNAPPY`/`AMBIENT_*`, `EASE.LINEAR`/`SPRING_SOFT`, `TRANSITION.{EXIT_FAST,EXIT_NORMAL,COLLAPSE,SPRING_SOFT}` chuẩn `satisfies Record<string, Transition>`, `staggerDelay`, `reducedMotionTransition`) kèm `useReducedMotion()` bảo vệ toàn bộ vòng lặp vô hạn trên Chat & Image Studio.
- **Wave 6B — Tree-Shaking `DynamicIcon`, Gỡ 100% `t?: Record<string, string>`, 4 UI States & Tách `UserTableRow` (`DynamicIcon.tsx`, `DynamicIcon.test.tsx`, `FileLightbox.tsx`, `FileManagerPanel.tsx`, `FilePreviewArea.tsx`, `FilePreviewArea.test.tsx`, `VoiceButton.tsx`, `VoiceButton.test.tsx`, `InputForm.tsx`, `ComposerLeadingControls.tsx`, `RankConfigManager.tsx`, `StatisticsOverview.tsx`, `GemsManager.tsx`, `PersonasManager.tsx`, `GemList.tsx`, `PersonaList.tsx`, `UserManager.tsx`, `UserTableRow.tsx`)**: thay thế `import * as Icons from "lucide-react"` bằng bản đồ static ~88 icon chọn lọc (`hasCuratedIcon` + phủ đủ 30 icon `IconPicker` & 16 tên/alias `ProjectIcon`); xóa sạch 4 prop `t?: Record<string, string>` và 2 `tRecord` Proxy; nâng cấp `<Skeleton />`, khối lỗi `role="alert"` + Retry, `<EmptyState />` và tương phản hover/CTA WCAG AA trên `/admin`, `GemList`, `PersonaList`; tách `UserTableRow.tsx` đưa `UserManager.tsx` xuống dưới 500 dòng.
- **Wave 6C — Tách mô-đun toàn bộ 9 Hook quá cỡ (`> 350` dòng → `<= 350` dòng)**: tái cấu trúc không đổi public signature & bảo toàn 100% hành vi cho `useConversation` (`conversationListHelpers.ts` + `.test.ts`, `useConversationMutations.ts`), `useChatStreamController` (`streamProtocol.ts` + `.test.ts`, `useChatPartialPersistence.ts`, `useChatStreamReader.ts`, `useChatStreamExecution.ts`, `useChatMessageActions.ts` + unmount abort cleanup test #10), `useGalleryController` (`galleryFilters.ts` + `.test.ts`, `useGalleryPagination.ts`), `useImageGenStudio` (`studioHelpers.ts` + `.test.ts`, `usePromptHistory.ts`, `useImageStudioActions.ts` + unmount `genTimerRef` cleanup), `useNovelcrafterStateMutators` (`useChapterMutators.ts`), `useStoryPersistenceLifecycle` (`storyRecoveryHelpers.ts` + `.test.ts`, `useStoryRecoveryActions.ts`, `useStorySaveTriggers.ts`, `useStoryLifecycleListeners.ts`, DAG 1 chiều), `useNovelcrafterStory` (`useStoryHydrationEffect.ts`), `useNovelcrafterStream` (`novelcrafterStreamTypes.ts`, `novelcrafterStreamHelpers.ts` + `.test.ts`, `useNovelcrafterStreamGuards.ts`), và `useManuscriptEditor` (`manuscriptReconcile.ts` + `.test.ts`).
- **Wave 6D — Static Scan Guard `TC-13` / `TC-13b` (`theme-config.test.ts`), Visual QA & A11y Polish (`RankConfigManager.tsx`, `StatisticsOverview.tsx`)**: khóa vĩnh viễn qua Vitest AST & file-size guard (0 `import * as ... from "lucide-react"`, 0 `t?: Record<string, string>`, 0 hook non-test `> 350` dòng trong `src/app/`, `UserManager.tsx <= 500` dòng, 0 dead hover `bg-(--soft) ... hover:bg-(--soft)`, thin redirect `chat/page.tsx`, kèm Negative Probes NP-1..NP-3); gắn `htmlFor`/`id` cho 6 ô nhập giới hạn trong `RankConfigManager` và nâng tương phản phụ đề + rãnh thanh phân bố hạng trong `StatisticsOverview`, đạt **18/18 ca Playwright Visual QA** trên 7 tuyến UI (**0 vi phạm `axe-core`**, **0 tràn ngang**, **0 lỗi console**).

---

## 2026-11-21: Code Audit Wave 1 — P0 Security Hardening & Core Runtime Reliability

- **Foundation, Redis Lua Rate Limiter & Error Sanitization (`redis.server.ts` mới, `rateLimit.ts`, `constants.ts`, `errors.ts`, `apiResponse.ts`, `xssProtection.ts`)**: trích xuất singleton Upstash Redis dùng chung; chuyển `consumeRateLimit` sang Lua script nguyên tử 1 RTT (không `ZADD` khi quá hạn, failover memory có trần cứng `MAX_MEM_STORE_ENTRIES = 10000`); sửa lỗi double-sanitization & giữ header `Retry-After` trong `errorFromAppError`, chống `metadata` ghi đè `code`/`message`; bổ sung 10 regex khóa provider/service vào `sanitizeError`; khóa `isValidImageUrl` chỉ nhận raster base64 & thêm `openSafeExternalUrl()`.
- **Chốt chặn IDOR, Mã hóa AES-256-GCM Fail-Closed & Tenant-Scoped Context Cache (`conversations.ts`, `gems.ts`, `personas.ts`, `encryption.ts`, `envValidation.ts`, `messages.ts`, `contextCache.ts`)**: thêm `assertGemAccessible`/`assertPersonaAccessible`/`assertProjectOwned` và kiểm tra sở hữu/premade ở tầng đọc (`gems.ts`, `personas.ts`), bỏ query fail-open `q2` & thay `.or()` bằng 2 truy vấn `.eq()` song song; ép `{ authTagLength: 16 }` + kiểm tra hex chặt cho GCM, siết regex 64-hex cho `DATA_ENCRYPTION_KEY`, chuyển `saveMessage`/`upsertMessage`/`encryptMetaReasoning` sang fail-closed (`500 ENCRYPTION_ERROR`) và kiểm tra sở hữu trong `deleteLastAssistantMessage` + kiểm tra lỗi trên mọi `.delete()`; nâng cấp `contextCache.ts` sang SHA-256 tách theo `userId` và trần bộ nhớ chung `500` entries (`setBoundedCache`) cho cả Composite và KB cache.
- **DB-Backed Admin RBAC, Auth Fail-Closed & Gatekeeper (`requireApprovedUser.ts`, `authRevocation.ts`, `auth.ts`, `useAuthGate.ts`, 6 route `/api/admin/*`, `/api/local-llm/health`, `projects.server.ts`)**: bổ sung `requireAdminUser()` xác minh trực tiếp DB trên cả 6 route `/api/admin/*`, chặn admin tự khóa chính mình trong `PATCH /api/admin/users`; thêm `refreshTokenFromDBDetailed()` phân biệt `not_found`/`error`, xử lý race `23505` khi đăng nhập lần đầu, xóa `id`/`email`/`name`/`image` khi `token.blocked` (kèm guard `!isBlocked` ở `useAuthGate.ts`); chuyển `/api/local-llm/health` sang `requireApprovedUser()` và fail-closed `getUserTier()`.
- **Image Routes, `/api/messages`, Stored File Safety, Rate-Limit Key & Cron (`generate-image`, `edit-image`, `edit-image-multi`, `messages/route.ts`, `GalleryView.tsx`, `Canvas.tsx`, `ImageLightbox.tsx`, `fileValidation.ts`, `fileService.server.ts`, `gems/route.ts`, `personas/route.ts`, `cron/cleanup/route.ts`)**: kiểm định allowlist `options.model`, kiểm tra `assertModelAllowedForUser` & khóa BYOK cho enhancer, dọn ảnh mồ côi khi `saveMessage` lỗi, đồng bộ camelCase `thoughtSignature` + `promptFeedback.blockReason` ở `edit-image-multi`; bỏ `.passthrough()` ở `/api/messages`, thay toàn bộ `window.open` bằng `openSafeExternalUrl` + hoãn `URL.revokeObjectURL`; chuyển `fileValidation` sang `ValidationError` + `Object.hasOwn` + `file.slice(0, 16)`, trung hòa SVG/HTML sang `text/plain; charset=utf-8` & `{ download: filename }` khi ký URL; xác thực trước rate-limit theo `userId` trên `/api/gems` & `/api/personas`; dùng SHA-256 `crypto.timingSafeEqual` và giấu chi tiết lỗi 500 trên `/api/cron/cleanup` (giữ nguyên số dòng pin `maxDuration`).
- **Chat Streaming, Zod v4, Chunking $O(N)$ & Zustand v5 (`streaming/utils.ts`, `chatStreamCore.ts`, `chatStreamHelpers.ts`, `contextBuilder.ts`, `attachmentProcessor.ts`, 5 stream providers, `conversations/route.ts`, `chunking.ts`, `projectStore.ts`)**: khắc phục rò rỉ timer/promise & gọi `iterator.return()` trong `withIdleTimeout`; tích hợp `withIdleTimeout`, `executableCode`/`codeExecutionResult`, đơn nhất hóa event lỗi và `savePartialOnce()` cho `gemini-stream.ts`; loại bỏ ghi trùng `processPostStream` khi `streamFailed` trên 4 provider còn lại, tách mã 429 trên DeepSeek, đồng bộ meta khởi tạo trên Anthropic; khởi tạo lười `getGenAIClient()`, ưu tiên Direct Anthropic trước OpenRouter, cưỡng chế `features.web_search` phía server, bỏ double-count token & ưu tiên `priorityFileIds` trước lịch sử; di cư Zod v4 `.issues[0]` + trả 400 cho JSON hỏng; viết lại `chunking.ts` $O(N)$ không rơi tail chunk và chia đoạn quá khổ; bổ sung `useShallow`, targeted selector, `parseApiResponse` và đồng bộ `limits.currentProjects` trong `projectStore.ts`. Tạo mới 12 file test + cập nhật 34 file test co-located và cập nhật `docs/security.md`, `docs/lessons-learned.md`.

---

## 2026-11-21: UX/UI Audit Phase 5 — P2 Polish, Motion Craft, Z-Index Standardization, Bilingual Error Boundaries & Chat Translation Hygiene

- **Triệt tiêu 100% Dead Hover còn lại & hoàn thiện `UpgradeModal` (`AccessPendingScreen.tsx`, `UpgradeModal.tsx`, `UpgradeModal.test.tsx`, `GemQuickSwitch.tsx`, `PersonaQuickSwitch.tsx`, `IconPicker.tsx`, `RankConfigManager.tsx`, 9 tệp NovelCrafter: `ChapterAiBrainstormMenu.tsx`, `ChapterAiToolMenus.tsx`, `ChapterSelectionToolbar.tsx`, `ChapterSnapshotsModal.tsx`, `CodexEntityPreview.tsx`, `InlineStoryBibleSection.tsx`, `ManuscriptTypographyMenu.tsx`, `NovelcrafterHistoryCardItem.tsx`, `StoryBibleSectionCard.tsx`)**: thay toàn bộ 23 vị trí `bg-(--raised) ... hover:bg-(--raised)` bằng `hover:bg-(--raised-hover)` (bảo toàn hiệu ứng tăng độ đục có chủ đích `bg-(--raised)/70 hover:bg-(--raised)`), bật `hideCloseButton` cho `UpgradeModal` để chỉ còn 1 nút đóng song ngữ, dùng `text-(--on-accent) hover:brightness-110 transition-[filter]` trên CTA.
- **Xóa sạch 100% `transition-all` trên NovelCrafter (`PromptStudioActionEditor.tsx`, `PromptStudioPresetBar.tsx`, `ChapterAiToolbar.tsx`, `ChapterAiToolMenus.tsx`, `ChapterEmptyStateActions.tsx`, `NovelcrafterHistoryCardItem.tsx`, `StoryBibleCharactersSection.tsx`, `StoryBibleWorkspace.tsx`)**: thay thế bằng thuộc tính CSS tường minh (`transition-[filter]`, `transition-[filter,opacity]`, `transition-[background-color,border-color,color]`, `transition-colors`) theo kỷ luật `emil-design-eng`.
- **Chuẩn hóa Z-Index Semantic Tokens & Modal A11y (`ChatApp.tsx`, `RootSkipLink.tsx`, `RootSkipLink.test.tsx`, `FileManagerPanel.tsx`, `ControlPanel.tsx`, `ControlPanelPromptSection.tsx`, `ImageCompareModal.tsx`, `ImageCompareModal.test.tsx`, `GalleryView.tsx`, `PersonaEditor.tsx`, `GemModal.tsx`, `PersonaModal.tsx`)**: chuyển toàn bộ `z-50` sang `z-(--z-banner)` / `z-(--z-popover)` / `z-(--z-modal)` và hạ drag handle nội bộ `GemModal`/`PersonaModal` về `z-10 pointer-events-none aria-hidden="true"`; bổ sung `aria-describedby={undefined}`, nhãn song ngữ cho `FileManagerPanel` (cập nhật deps `[mutate, t, translate]`) và `ImageCompareModal` (`compareTitle`, `compareImageA`, `compareImageB`, `aria-label` cho 5 nút icon-only, `aria-pressed` cho nút chuyển chế độ, thanh công cụ gọn `375px` + tay kéo slider tương phản cao cả Dark/Light); khắc phục tương phản Light Mode ở nút hủy so sánh `GalleryView` (`bg-(--danger)/10`) và bộ đếm ký tự `PersonaEditor` (bỏ `opacity-60`).
- **Xử lý lỗi Clipboard & Song ngữ hóa Error Boundaries (`ChatBubble.tsx`, `ChatBubble.test.tsx`, `error-boundary.tsx`, `error-boundary.test.tsx`, `resolveInitialLanguage.ts` mới, `resolveInitialLanguage.test.ts` mới, `LanguageUpdater.tsx`, `GlobalErrorView.tsx` mới, `global-error.tsx`, `global-error.test.tsx` mới, `en.ts`, `vi.ts`)**: bắt lỗi copy clipboard tại `ChatBubble` bằng `logger.error` + `toast.error(t("describeCopyFailed"))`; bọc `ErrorBoundary` gọi `useLanguage()` (giữ tương thích prop `t`, bỏ `FALLBACK` cứng, thêm `role="alert"`, sửa dead hover); tách `resolveInitialLanguage` thuần (0 phụ thuộc React/Zustand) và `GlobalErrorView` để `global-error.tsx` chỉ giữ `export default`, hiển thị song ngữ an toàn ngay cả khi `RootLayout`/`localStorage` lỗi.
- **Gỡ bỏ hoàn toàn Prop-Drilling `t: Record<string, string>` trong Chat (`ChatApp.tsx`, `ChatConversationView.tsx`, `ChatOverlays.tsx`, `ChatModalsSection.tsx`, `ChatModalsSection.test.tsx` mới, xóa `useChatTranslations.ts`) & Static Scan Guard (`theme-config.test.ts` — `TC-12`/`TC-12b`)**: di cư trực tiếp sang `useLanguage()`, xóa hẳn `useChatTranslations.ts`, và khóa vĩnh viễn bằng Vitest AST scanner kiểm chứng 0 dead hover, 0 `transition-all`, 0 `z-50` ở 8 tệp đích, 0 `useChatTranslations` kèm Negative Probes NP-1..NP-5.

---

## 2026-11-21: UX/UI Audit Phase 3 & Phase 4 — Deep Accessibility (`axe-core` = 0), Mobile Ergonomics, IA Consolidation, Admin Redesign & 4 UI States

- **Di cư sạch 100% legacy CSS tokens & khóa lớp `@layer components` (`page.tsx`, `TitleItem.tsx`, `ImageGenPreview.tsx`, `SettingsModal.tsx`, `chat/page.tsx`, xóa `ProjectSwitcher.tsx` + `projects/index.ts`, `tokens.css`, `theme-config.test.ts`, `BubbleAvatar.tsx`, `EditPanel.tsx`, `dialog.tsx`, `sheet.tsx`, `bento-grid.tsx`, `VoiceWaveform.tsx`)**: di cư nốt 6 tệp dùng lớp legacy (`text-primary`, `bg-surface`, `border-token`…) sang Vikini 3.0 tokens, gỡ 4 lớp trùng `@theme` khỏi `tokens.css` và bọc `@layer components` kèm Vitest static scan guard (NP-1); thay `--accent-rgb` bằng `color-mix`, nâng `EditPanel`/`sheet.tsx` lên `z-(--z-popover)`/`z-(--z-drawer)`, chuẩn hóa `dialog.tsx`/`sheet.tsx`/`VoiceWaveform.tsx` qua `useLanguage()`.
- **Wave 3 — Triệt tiêu 100% lỗi `axe-core` & nâng cấp Mobile Ergonomics (`AuthShell.tsx`, `MobileNavDrawer.tsx`, `BubbleMarkdown.tsx`, `ChapterEditorWorkspace.tsx`, `PromptStudioXmlPreview.tsx`, `PersonaList.tsx`, `PersonaManager.tsx`, `GemManager.tsx`, `KnowledgePanel.tsx`, `Canvas.tsx`, `ProjectSettingsModal.tsx`, `chat/FileLightbox.tsx`, `chat/ImageLightbox.tsx`, `image-gen/ImageLightbox.tsx`, `DescribeImageView.tsx`, `projects/[id]/page.tsx`, `ProjectChatView.tsx`, `FilePreviewCard.tsx`, `FileManagerPanel.tsx`, `ChapterFeedbackGutter.tsx`, `TagInput.tsx`, `CreateProjectModal.tsx`, `SidebarItem.tsx`, `ProjectNode.tsx`, `SidebarSection.tsx`, `MessageActions.tsx`, `HeaderBar.tsx`, `ComposerLeadingControls.tsx`, `ControlPanelPromptSection.tsx`, `SheetSubToolbar.tsx`, `NovelcrafterTopBar.tsx`, `NovelcrafterTopBarMenu.tsx`)**: xóa `<main>` lồng nhau ở `AuthShell`, sửa `MobileNavDrawer` dùng `<motion.div>` chứa `<nav>`, thêm `tabIndex={0}` + `role="region"` cho bảng Markdown/khung bản thảo/XML preview, hạ cấp Markdown `#` → `<h2>`, chuyển 4 modal/lightbox sang Radix `Dialog` (focus trap + ESC + backdrop click + `aria-label` song ngữ), chuẩn hóa Sibling-Button Pattern (0 `nested-interactive`), đưa nút thao tác hover-only hiển thị rõ trên mobile/keyboard với touch target `>= 36–44px`, và tách thanh điều khiển thẻ ảnh `Canvas` thành footer tĩnh đạt WCAG AA trên cả Light/Dark Mobile `375px` (không che ảnh).
- **Wave 4 — NovelCrafter Mobile, IA Consolidation (`⌘K` WAI-ARIA 1.2), `/admin` Responsive & 4 UI States (`useBeatsAutoOpen.ts`, `useNovelcrafterStory.ts`, `NovelcrafterStudioApp.tsx`, `PromptStudioApp.tsx`, `ImageGenStudio.tsx`, `auth/signin/page.tsx`, `auth/error/page.tsx`, `shellNav.ts`, `navigationCommands.ts` mới, `GlobalCommandPalette.tsx`, `ChatOverlays.tsx`, `CommandPalette.tsx`, `useAppFrameState.ts`, `AppFrame.tsx`, `useImageGenStudio.ts`, `Sidebar.tsx`, `AdminDashboard.tsx`, `UserDetailModal.tsx` mới, `UserManager.tsx`, `AuditLogViewer.tsx`, `GemsManager.tsx`, `PersonasManager.tsx`, `useGalleryController.ts`, `GalleryView.tsx`, `useChatStreamController.ts`, `GemList.tsx`, `gems/page.tsx`, `personas/page.tsx`, `EditImagePromptModal.tsx`, `error.tsx`, `NotFoundContent.tsx` mới, `not-found.tsx`, `go-back-button.tsx`, `vi.ts`, `en.ts`)**: tự thu gọn thẻ Beats trên Mobile `< 768px` (giữ nguyên auto-open Desktop) + banner Retry khi `isLoadLocked` + auth guard cho `PromptStudioApp` + chuyển `signIn()` vào `useEffect` + nút Google Sign-in có loading/`aria-busy` & bỏ qua `NEXT_REDIRECT`; gom 7 lệnh điều hướng `⌘K` vào `buildNavigationCommands` kèm WAI-ARIA 1.2 `combobox`/`listbox`/`group`/`option` và đồng bộ Sidebar `studioProjects` + `?projectId=` xuyên suốt `/images`/`/gallery`/`/describe`; thiết kế lại `/admin` responsive `375px` (Theme Switcher, tablist cuộn ngang, tách `UserDetailModal`, `<Skeleton />`, Inline Error + Retry, bỏ `opacity-70` làm mờ tương phản hàng self); bổ sung trạng thái lỗi rõ ràng (`GalleryView`, `useChatStreamController`, `TagInput`, `ProjectSettingsModal`) và hoàn tất song ngữ hóa toàn ứng dụng (`vi.ts`/`en.ts`, +71 khóa đối xứng).
- **Kiểm thử & Playwright Visual QA**: 266/266 file test (2.194/2.194 tests) xanh, `tsc --noEmit` 0 lỗi, `eslint .` 0 lỗi, Negative Probes NP-1..NP-5 xanh sạch, và Playwright Visual QA + `axe-core` trên đủ **12 tuyến (24 ca Desktop/Mobile × Dark/Light)** đạt **0 vi phạm `axe-core`**, **0 tràn ngang**, **0 lỗi console**.

---

## 2026-11-21: UX/UI Audit Phase 1 & Phase 2 — P0 Bug Fixes, WCAG AA 10 Themes, Motion Craft & Syntax Highlighting

- **Triệt tiêu lỗi P0 Hover-Layout Feedback Loop 60fps trên Landing & song ngữ hóa 24 mẫu prompt (`InputForm.tsx`, `DashboardView.tsx`, `DashboardView.test.tsx`, `InputForm.test.tsx`, `ChatApp.tsx`, `ChatControls.tsx`, `vi.ts`, `en.ts`)**: chuẩn hóa preview 1 dòng (`toSingleLinePreview`), chặn auto-resize `<Textarea>` khi trống hoặc `isPreview === true` với đệm `py-2` khớp `h-10` (độ lệch `0px` khi rê chuột qua đường phân cách giữa các gợi ý), đổi neo dọc Landing từ `justify-center` sang `pt-[12vh] md:pt-[18vh]`, gom `onMouseLeave` lên container danh sách, bổ sung 24 khóa mẫu prompt song ngữ `vi`/`en` và `aria-label` cho nút đóng dropdown.
- **Toast toàn cục duy nhất & tạm dừng thông minh (`MainLayout.tsx`, `ToastContainer.tsx`, `ToastContainer.test.tsx`, `toastStore.ts`, `toastStore.test.ts`, `ChatApp.tsx`, `NovelcrafterStudioApp.tsx`, `PromptStudioApp.tsx`)**: mount `<ToastContainer />` 1 lần duy nhất tại `MainLayout` (gỡ 3 bản trùng ở cấp trang), dùng nền đục `bg-(--surface)` chống tràn mobile `375px`, chuyển sang hiệu ứng `.toast-enter` pure-CSS, và hỗ trợ tạm dừng bộ đếm thời gian khi hover/focus hoặc khi tab ẩn (`visibilitychange`).
- **Sửa Dead Clicks App Shell, `/describe` History & Command Palette (`AppFrame.tsx`, `useAppFrameState.ts`, `Sidebar.tsx`, `ContextPanelContent.tsx`, `MobileNavDrawer.tsx`, `GlobalCommandPalette.tsx`, `CommandPalette.tsx`, `DescribeImageView.tsx`)**: nối đủ 6 handler Project/Chat từ `useAppFrameState` xuống `Sidebar` kèm hộp thoại đổi tên Radix `Dialog`, lọc chat thuộc dự án ra khỏi `mainChats`, tự đóng `MobileNavDrawer` khi chọn Ảnh/Admin, bật lại `⌘K` trên `/projects/[id]` với chế độ `instant` + focus đồng bộ (`onOpenAutoFocus`), và khôi phục thao tác bấm lịch sử `/describe` hiển thị đủ ảnh thumbnail + prompt song ngữ kèm bảo vệ `localStorage`.
- **Chuẩn tương phản WCAG 2.1 AA cho cả 10 Theme, xóa Dead Hover & `Switch` tàng hình (`base.css`, `utilities.css`, `hoanghon.css`, `muc.css`, `reu.css`, `sen.css`, `than.css`, `theme-config.ts`, `theme-config.test.ts`, `switch.tsx`, `dropdown-menu.tsx`, `button.tsx`)**: định nghĩa `--raised-hover`, `--shadow-elevated`, bổ sung bảng màu trạng thái riêng cho Dark (`--danger: #f87171` / `--danger-foreground: #1a0404`) và 5 Light themes (`--danger: #b91c1c`, `--success: #147237`, `--warning: #92400e`, `hoanghon-light --accent: #b33a08`, tinh chỉnh `--faint` trên 7 theme) khóa bằng unit test WCAG AA; đổi thumb `Switch` sang `data-[state=checked]:bg-(--on-accent)` (hết tàng hình trên `than-dark`/`than-light`), nền `DropdownMenu` sang `bg-(--surface)`, và thêm phản hồi nhấn `active:scale-[0.97]` cho `Button`.
- **Wave 2 — Motion Craft (`emil-design-eng`), Code Block Syntax Highlighting, Brand Logo & Visual QA Fixes (`animations.css` mới, `hljs.css` mới, `globals.css`, `dialog.tsx`, `alert-dialog.tsx`, `popover.tsx`, `tooltip.tsx`, `sheet.tsx`, `vikini-logo.tsx` mới, `DynamicIcon.tsx`, `ProjectIcon.tsx`, `PersonaList.tsx`, `ModelSelector.tsx`, `SmartCode.tsx`, `BubbleHelpers.tsx`, `ControlPanel.tsx`, `ImageGenStudio.tsx`, `GalleryView.tsx`, `projects/[id]/page.tsx`, `KnowledgePanel.tsx`)**: khôi phục hiệu ứng đóng/mở Radix bằng pure-CSS Tailwind v4 `@utility` (gỡ lỗi double-translate `slide-*-1/2` trên Dialog/AlertDialog, thêm `transform-origin`, `TooltipProvider` delay chuẩn, bọc hover transform trong `@media (hover: hover) and (pointer: fine)`); kích hoạt tô màu cú pháp `.hljs-*` đạt WCAG AA Dark/Light, xóa khoảng trống thừa trên code block và chuẩn hóa inline code `>= 12px`; thống nhất `<VikiniLogo />` trên Sign-in/Header/Drawer, sửa icon `pen-tool`/`sparkles`/`<User />` và tên model thân thiện; khắc phục toàn bộ lỗi bố cục Desktop & Mobile `375px` trên Composer, `/images`, `/gallery` và `/projects/[id]` (`Kho kiến thức` không xén ngang, hiển thị đủ số chunk và hạn mức `limits.maxStorageBytesPerProject`, dùng `<Skeleton />` khi tải).

---

## 2026-11-13: Gemini 3.1 Deprecation & `gemini-embedding-2` GA Migration

- **Gỡ bỏ hoàn toàn `gemini-3.1-flash-lite-preview` (đã shutdown 25/05/2026) và `gemini-3.1-pro-preview` (`modelRegistry.ts`, `en.ts`, `vi.ts`, `useChatTranslations.ts`, `streaming/utils.ts`)**: loại bỏ khỏi `SELECTABLE_MODELS`, `API_ALLOWED` và các key dịch thuật tương ứng; cập nhật `MODEL_ALIASES` để ánh xạ trực tiếp cả 2 ID cũ và 4 alias trung gian (`gemini-3.1-pro`, `gemini-3-pro`, `gemini-3-pro-preview` → `gemini-3.8-flash`; `gemini-3.1-flash-lite` → `gemini-3.5-flash-lite`) giúp hội thoại/story cũ trong DB không bị lỗi 404 hay rơi về default.
- **Sửa model gọi API gợi ý prompt (`src/app/api/prompt-suggest/route.ts`)**: chuyển từ `gemini-3.1-flash-lite-preview` (đã tắt) sang `gemini-3.5-flash-lite` và bổ sung bộ test `src/app/api/prompt-suggest/route.test.ts` (4 test cases).
- **Đồng bộ `GEMINI_EMBEDDING_API_MODEL` sang bản GA `gemini-embedding-2` (`src/lib/features/projects/embedding.server.ts`)**: bản `gemini-embedding-2-preview` đã được Google deprecate từ 06/11/2026 và tự động route sang `gemini-embedding-2` phía API nên việc đổi constant giúp mã nguồn khớp chuẩn GA mà không đổi hành vi runtime (nếu chất lượng RAG giảm trên tài liệu cũ, hướng xử lý là re-embed thay vì rollback constant).
- **Kiểm thử & Tài liệu (`modelRegistry.test.ts`, `embedding.server.test.ts`, `generate-image/route.test.ts`, `novelcrafterStreamRunner.server.test.ts`, `gemini-stream.test.ts`, `useThinkingLevel.test.ts`, `thinkingOptions.test.ts`, `docs/models.md`, `docs/database-schema.md`)**: bổ sung invariant `TC-G31-01..07` (bao gồm kiểm tra toàn bộ `MODEL_ALIASES` trỏ tới ID sống) và cập nhật tài liệu kiến trúc/model.

---

## 2026-11-12: Novelcrafter -- Prompt Studio IDE Overhaul (Semantic XML Tag Highlighting, 2-Column Split, Collapsible Sidebar & Shared Back Navigation)

- **Thanh điều hướng dùng chung & Bố cục 2 dải gọn nhẹ không tràn `375px` (`NovelcrafterAiSettingsWorkspace.tsx`, `NovelcrafterInheritanceTable.tsx`, `PromptStudioApp.tsx`, `PromptStudioPresetBar.tsx`)**: đưa nút **Quay lại Studio** (`onClose` / `backHref="/novelcrafter"`) và `PromptStudioPresetBar` lên thanh trên cùng dùng chung của `NovelcrafterAiSettingsWorkspace` để luôn hiển thị xuyên suốt trên cả hai tab (`Mặc định & thừa kế` và `Prompt Studio`), gỡ nút quay lại bị lặp trong `NovelcrafterInheritanceTable`, và truyền `initialTab="studio"` khi truy cập trực tiếp `/novelcrafter/prompts`.
- **Sidebar Hành động AI rộng rãi, nhóm Accordion thu/mở & Từ điển nhãn ngắn gọn (`PromptStudioActionList.tsx`, `promptStudioLabels.ts`, `vi.ts`, `en.ts`)**: mở rộng chiều ngang cột hành động trên desktop lên `md:w-64 lg:w-72` (`256px`–`288px`), gom 37 hành động vào 6 nhóm accordion thu/mở chuẩn ARIA kèm huy hiệu đếm tùy chỉnh, bảo vệ roving `tabIndex` không bị kẹt khi đóng nhóm đang chọn, và bổ sung bộ nhãn ngắn gọn tự nhiên để không còn cắt chữ `...` khi chuyển sang tiếng Việt.
- **Giao diện IDE 2 cột, Tô màu thẻ XML kiểu VS Code & Đồng bộ hai chiều (`xmlPreviewHighlighter.ts` mới, `base.css`, `PromptStudioActionEditor.tsx`, `PromptStudioContextToggles.tsx`, `PromptStudioXmlPreview.tsx`)**: chia đôi màn hình `lg+` thành khung chỉnh sửa bên trái (lưới 2 cột chip ngữ cảnh gắn huy hiệu `<tag>` chuẩn HTML5 `<label>` + sibling `<button>` `Crosshair`) và khung **Live XML Inspector** cao toàn phần bên phải; hiện thực bộ phân tích `parseXmlPreviewNodes` (**2-Pass Innermost LIFO Stack Pairing** lossless 100%) + `normalizeBlockDisplayChildren`, định nghĩa 4 nhóm màu ngữ nghĩa theo theme (`--xml-bible`, `--xml-style`, `--xml-chapter`, `--xml-directive` đạt tương phản WCAG 2.1 AA `>= 4.5` trên toàn bộ `360` phép đo pha alpha ở 10 theme Dark/Light), vẽ đường gióng thụt lề dọc `border-l` và đồng bộ sáng vùng/cuộn hai chiều giữa chip ngữ cảnh và khối `<tag>` tương ứng.

---

## 2026-11-12: Novelcrafter -- Write View UX Cleanup (Own-Scroll Manuscript Box, Fewer AI Entry Points, Visual Hierarchy, AI Settings Tabs, Mobile Header)

- **Khung bản thảo cuộn riêng (`ChapterEditorWorkspace.tsx`, `useManuscriptBoxHeight.ts`, `manuscriptViewport.ts`, `scrollParent.ts`, `ChapterManuscriptEditor.tsx`)**: trên desktop (≥ 768px) khung văn bản có thanh cuộn riêng, cao tới đáy vùng nhìn (trừ bàn phím ảo, tối thiểu 320px), tự tính lại khi đổi cỡ cửa sổ hoặc khi thẻ Beats/banner phía trên đổi cao; thanh cuộn ngoài dùng để xuống khối Story Bible. Nhảy tới trích dẫn Feedback cuộn đúng khung trong. Mobile giữ một thanh cuộn.
- **Ít lối vào AI hơn (`ChapterAiToolbar.tsx`, `ChapterAiToolMenus.tsx`, `ChapterDraftBeatsCard.tsx`, `ChapterEmptyStateActions.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `NovelcrafterAiComposer.tsx`)**: một nút "Viết bản nháp chương" duy nhất trên màn Write (bỏ nút trong thẻ Beats và thẻ Rough draft); toolbar chỉ còn hành động trên cả chương (Write, Feedback, Brainstorm), Rewrite/Describe & Expand chỉ ở bong bóng bôi đen; menu AI mở trong popover neo vào chính nút (bấm lại/Esc/click ngoài để đóng, trả focus); Composer chỉ còn ô lệnh tự do (chưa bôi đen → viết tiếp có hướng dẫn, có bôi đen → viết lại đoạn chọn).
- **Thứ bậc thị giác (`SheetSubToolbar.tsx`, `ChapterSelectionToolbar.tsx`, `useSelectionBubblePosition.ts`, `selectionBubblePlacement.ts`)**: chỉ một nút nền cam trên màn Write, trạng thái đang chọn dùng viền thay vì tô nền; nút "Phân cảnh" chuyển xuống thanh định dạng; số từ chỉ hiện ở TopBar; nhãn "Nhận xét (N)"; bong bóng bôi đen nổi qua portal `position: fixed`, nằm trên đoạn chọn, tự ẩn khi đoạn chọn cuộn ra khỏi khung (chế độ dính đáy trên pointer thô giữ nguyên); dấu Markdown mờ hơn khi không gõ.
- **Thanh trái & menu "⋯" (`NovelcrafterLeftNavigator.tsx`, `NovelcrafterTopBarMenu.tsx`)**: Story Bible ở thanh trái thành link (bỏ công tắc); Ngôn ngữ/Theme bỏ khỏi menu "⋯" trên desktop (đã có ở menu cài đặt góc trái dưới), vẫn có trên mobile.
- **AI Settings (`NovelcrafterAiSettingsWorkspace.tsx`, `usePromptStudioController.ts`, `promptStudioPreview.ts`, `PromptStudioXmlPreview.tsx`, `PromptStudioApp.tsx`)**: hai tab toàn chiều ngang "Mặc định & thừa kế" / "Prompt Studio"; Prompt preview dùng dữ liệu truyện đang mở (trộn theo mục, cờ ẩn AI lấy từ truyện thật), mục trống mới dùng mẫu và được ghi chú rõ; dữ liệu bất thường thì rơi về preview mẫu.
- **Mobile (`NovelcrafterTopBar.tsx`, `NovelcrafterStudioApp.tsx`)**: bỏ header "Vikini Chat" trên Studio; TopBar mobile có nút mở danh sách truyện và menu "⋯" chứa AI settings, cột trái, Ngôn ngữ, Theme; padding safe-area đặt trên wrapper chung để cả TopBar và AI Settings tránh tai thỏ. TopBar mobile 2 hàng: tên truyện ở hàng 1, tab Write/Outline/Story bible và model ở hàng 2 (nút cột phải ẩn trên mobile vì đã có nút thẻ AI ở dock dưới).
- **Popover menu AI**: tooltip nguồn prompt tắt khi menu của nút đang mở và focus giữ ở nút khi popover mở, để Esc đóng popover ngay lần đầu.

---

## 2026-11-12: Novelcrafter -- AI Prompt Output Contracts (Output Language, Prose-Only, Parser-Compatible Formats) & Vietnamese Refusal Guard

- **Hợp đồng đầu ra cho mọi prompt AI (`outputContracts.ts` mới, `featureDirectives.ts`)**: mọi `<feature_instruction>` giờ kết thúc bằng quy tắc ngôn ngữ (viết bằng ngôn ngữ của văn bản tác giả, giữ nguyên tên riêng và **không dịch** token cấu trúc: thẻ XML, `=== OPENING n ===`, tên category, tiền tố `## `/`- `). Write/First Draft/Rough Draft yêu cầu "chỉ văn bản truyện" (không tiêu đề, lời dẫn, heading/list; cho phép nhấn mạnh inline và `***`); Expand/Describe chỉ trả đoạn thay thế; Characters dùng `## Tên (Vai trò)` và cấm heading phụ (khớp `parseCharacterCardsFromMarkdown`); Scenes mỗi beat một dòng `- ` (khớp `parseSceneBeats`); Synopsis/Worldbuilding/Outline chỉ nội dung mục — áp dụng cả chế độ tạo mới lẫn viết lại. Feedback: chỉ xuất khối `<feedback_item>`, có đoạn chọn thì chỉ nhận xét trong đoạn đó (1–N mục), Developmental dùng tên tiêu chí làm `<category>`, Copy editing tới 10 mục. Brainstorm: danh sách đánh số, không lặp ý đã có trong Story Bible. Các hợp đồng được nối **sau** directive nên override của Prompt Studio không xóa được.
- **Directive mặc định & persona (`promptDirectiveDefaults.ts`, `promptBuilder.ts`)**: Beta Read bỏ tên thương hiệu "Sudowrite"; Describe viết lại đoạn chọn giàu chi tiết giác quan, giữ sự kiện/lời thoại/ý nghĩa; khối `<style_preferences>` ghi rõ quy tắc định dạng và ngôn ngữ trong `<feature_instruction>` luôn được ưu tiên.
- **Nhận diện lời từ chối tiếng Việt (`streamTargetGuard.ts`)**: `isLikelyModelRefusalOutput` chuẩn hóa NFC và nhận thêm lời từ chối tiếng Việt (bắt buộc đuôi "tôi/mình không thể|không được phép + động từ dịch vụ + tân ngữ như yêu cầu/nội dung/câu chuyện + này/đó"), để lời từ chối không bị ghi vào chương/Beats/Story Bible; câu văn truyện ngôi thứ nhất không bị bắt nhầm. Test mới: `outputContracts.test.ts` + TC-P01→TC-P17 trong 4 file test hiện có; 13 Negative Probe đều làm đỏ đúng ca.

---

## 2026-11-11: Novelcrafter -- Scenes (Chapter Beats) Card No Longer Auto-Opens On Chapters With Prose & Display Fixes

- **Thẻ Scenes (Chapter Beats) chỉ tự mở khi chương trống và dữ liệu đã tải xong (`useBeatsAutoOpen.ts`, `useChapterEditorController.ts`, `useNovelcrafterStory.ts`, `useNovelcrafterCatalog.ts`, `useConversation.ts`, `NovelcrafterStudioApp.tsx`, `ChapterEditorWorkspace.tsx`)**: trước đây mỗi lần tải `/novelcrafter` thẻ tự mở dù chương đã có chữ (bản thảo bị đẩy xuống y≈706px trên màn 900px; nay y=266px). Trạng thái tự động được dẫn xuất trong render từ `isStateSettled` (danh sách truyện đã merge xong qua cờ mới `isLoadingConversations` của `useConversation`, không chờ auto-chọn truyện, state truyện đang chọn đã hydrate). Gõ vào bản thảo/ô Beats hoặc AI bắt đầu stream sẽ khóa trạng thái hiện tại; lựa chọn trên bản nháp chưa lưu chỉ chuyển sang đúng truyện được promote. Hết cảnh báo `react-hooks/exhaustive-deps` của controller. Test mới: `useBeatsAutoOpen.test.ts` (14 ca), `useConversation.test.ts` (TC-15 → TC-17); 9 Negative Probe đều làm đỏ đúng ca.
- **Sửa lỗi hiển thị (`vi.ts`, `en.ts`, `StoryBibleTocSidebar.tsx`, `NovelcrafterAiComposer.tsx`)**: bổ sung 5 key dịch bị thiếu (`novelcrafterWriteMenuBtn`, `novelcrafterScenesLabel`, `novelcrafterUntitledStory`, `novelcrafterPromptStudioCustomizedBadge`, `novelcrafterPromptStudioDefaultBadge`) khiến nút Write trên dock mobile và nhãn Scenes ở Outline hiện key thô; tiêu đề cột mục lục Story Bible không còn bị bóp còn 9px; tab chế độ của Composer không còn bị cắt chữ.

---

## 2026-11-11: Vikini 3.0 Phase 6E -- Audit Bug Fixes, Hook Exhaustiveness & Final Brief Polish

- **Chặn vòng lặp gọi API vô hạn khi danh sách Persona/Gem rỗng hoặc lỗi (`PersonaQuickSwitch.tsx`, `GemQuickSwitch.tsx`)**: bổ sung `requestedRef`, `tRef` và cờ dọn dẹp `cancelled` khi đóng popover/unmount, đảm bảo mỗi lượt mở chỉ phát đúng 1 request `/api/personas` hoặc `/api/gems` và không bắn lặp `toast.error` khi đổi ngôn ngữ hoặc khi danh sách rỗng.
- **Phòng thủ 2 lớp chống sập trang Dự Án `M7` & đồng bộ hiển thị biểu tượng/`aria-label` (`src/app/projects/[id]/page.tsx`, `ProjectSettingsModal.tsx`, `KnowledgePanel.tsx`, `ProjectChatView.tsx`)**: chuẩn hóa `Array.isArray(...) ? ... : []` ở cả nơi nhận API `/api/projects/[id]/knowledge` lẫn bên trong `KnowledgePanel` (`safeDocuments` + bảo vệ `size_bytes`), thay thế class shadcn chết `bg-primary text-primary-foreground` trên nút **Chat mới** bằng `bg-(--accent) text-(--on-accent)`, dùng `<ProjectIcon />` ở tiêu đề `/projects/[id]` thay vì in chuỗi ID biểu tượng thô (`"rocket"`, `"folder"`), và bổ sung `type="button"` + `aria-label` cho các nút biểu tượng trong danh sách hội thoại dự án.
- **Đồng bộ `<html lang>` trước khi vẽ & `<RootSkipLink />` song ngữ `M6` (`src/app/layout.tsx`, `LanguageUpdater.tsx`, `RootSkipLink.tsx`, `ChatApp.tsx`)**: chèn inline bootstrap script đồng bộ `document.documentElement.lang` (`"vi"` / `"en"`) từ `"vikini-language"` hoặc `navigator.language` ngay trong `<head>` dùng chung quy tắc `resolveInitialLanguage`, thay skip-link tiếng Anh cứng bằng `<RootSkipLink />` song ngữ (tự ẩn trên `/`, `/novelcrafter`, `/novelcrafter/prompts` đã có skip-link riêng), và thay `bg-surface text-primary` bằng `bg-(--bg) text-(--text)`.
- **Dọn toàn bộ 38 chỗ `uppercase` ngoài thanh bên & bật chốt chặn `vikini-design/no-uppercase` (`scripts/vikini-design-lint.mjs`, `eslint.config.mjs`, `en.ts`, `vi.ts`, 22 file `.tsx`)**: gỡ `uppercase` trên 22 component giao diện (chỉ giữ duy nhất tại tiêu đề nhóm thanh bên `SidebarSection.tsx`), bổ sung khóa dịch song ngữ `localSamplingChip` cho `LocalSamplingSettings.tsx`, dọn nốt token chết ở `PromptBuilder.tsx` & `ChatLoadingScreen.tsx`, và khóa `"vikini-design/no-uppercase": "error"` trên `src/**/*.tsx`.
- **Xử lý dứt điểm 17 cảnh báo `react-hooks/exhaustive-deps` & nâng lên `"error"` (`eslint.config.mjs`, `vitest.config.ts`, 11 file hook/component)**: loại trừ `.claude/**` khỏi ESLint/Vitest ở workspace gốc; dùng `syncedPersonaKeyRef` (`PersonaEditor.tsx`) và `syncedChapterIdRef` (`useChapterEditorController.ts`) để bảo toàn bản nháp đang gõ khi parent re-render; nhấc `parseSSEEvent` ra phạm vi module kết hợp `resetTypewriterBuffer` & `thinkingStatsSnapshotRef` trong `useChatStreamController.ts`; nâng `"react-hooks/exhaustive-deps"` lên `"error"` với `0` warning toàn repo.
- **Đồng bộ nút Dừng `--accent` & quầng sáng chân trời `--glow` phía sau khung nhập (`InputForm.tsx`, `utilities.css`, `ChatControls.tsx`, `ProjectChatView.tsx`)**: đổi nút **Dừng** khi đang stream từ `--danger` sang `bg-(--accent) text-(--on-accent) ring-2 ring-(--accent)/30`, đồng thời bổ sung lớp nền `.composer-horizon-glow` (`var(--glow)`, tự động trong suốt ở các theme ngoài Hoàng Hôn) phía sau khung nhập Chat và nút tạo hội thoại trong Dự Án.

---

## 2026-11-11: Mandatory Playwright Screenshot Visual QA Rule & Novelcrafter Visual Polish

- **Quy tắc bắt buộc kiểm thử giao diện trực quan bằng ảnh chụp (`.agents/rules/03-ui.md`, `.agents/rules/02-quality.md`, `.agents/scripts/code-freeze-guard.test.ts`)**: bắt buộc mọi thay đổi giao diện (`*.tsx`, `*.css`) phải bật `next dev`, dùng Playwright giả lập phiên/dữ liệu qua `page.route`, chụp ảnh `.png` ở cả Desktop (`1440×900`) & Mobile (`375×812`) trên hai chế độ Tối/Sáng, sau đó gọi `read_file` đọc trực tiếp từng ảnh `.png` để tự rà soát bố cục, khoảng cách, tràn chữ và độ tương phản trước khi nghiệm thu; đồng thời cô đọng `02-quality.md` để tổng ký tự `always_on <= 17.000` trên cả CRLF.
- **Vá 5 lỗi hiển thị phát hiện ngay từ lượt chụp & soi ảnh thực tế đầu tiên (`NovelcrafterOutlineDetailPanel.tsx`, `NovelcrafterMobileAiDock.tsx`, `PromptStudioApp.tsx`, `StoryBibleTocSidebar.tsx`, `NovelcrafterAiComposer.tsx`)**: sửa 3 khóa dịch gọi nhầm tên (`novelcrafterScenesLabel` → `novelcrafterChapterBeatsLabel`, `novelcrafterWriteMenuBtn` → `novelcrafterSlotWrite`, `novelcrafterUntitledStory` → `novelcrafterDefaultStoryTitle`); xếp dọc tiêu đề/phụ đề trong cột mục lục `232px` của Hồ sơ Truyện để không ép chữ thành cột dọc 1 ký tự; tách dòng `<select>` hành động phía trên dải 3 chip chế độ trong khung soạn lệnh AI cột phải để hiển thị rõ nhãn.

---

## 2026-11-11: Vikini 3.0 Phase 6D -- Raw Color & Legacy Token Codemod, 12–32 Typography Scale & ESLint Design/Hooks Guards

- **Codemod dọn màu thô & Gỡ dứt điểm 14 biến CSS alias cũ (`base.css`, `tokens.css`, `utilities.css`, `shimmer.css`, `fileDisplayUtils.ts`, 122 component `.tsx`)**: chuyển đổi toàn bộ `656` class bảng màu Tailwind/hex cứng (`bg-blue-*`, `text-white`, `bg-black/*`, `bg-[#0a0a0a]`, v.v.) và `1.369` chỗ dùng biến Vikini 2.x cũ (`--surface-muted`, `--surface-elevated`, `--control-bg`, `--border`, `--text-primary`, `--accent-foreground`, v.v.) sang hệ 14 token ngữ nghĩa Vikini 3.0; bổ sung `--on-overlay: #ffffff` cho lớp phủ ảnh/lightbox (`--overlay`), giữ hiệu ứng lấp lánh `color-mix` ở `shimmer.css`, và khắc phục lỗi chữ đen trên nền đen (`than-light`) tại `GemPreview`, `PersonaPreview`, `ProjectSettingsModal`.
- **Thang chữ 7 bậc `12–32px` & Xóa chữ dưới `12px` (`base.css`)**: khai báo `--type-12` (`0.75rem`), `--type-13` (`0.8125rem`), `--type-14` (`0.875rem`), `--type-16` (`1rem`), `--type-20` (`1.25rem`), `--type-24` (`1.5rem`), `--type-32` (`2rem`) gắn vào khối `@theme` (`text-xs`, `text-13`, `text-sm`, `text-base`, `text-xl`, `text-2xl`, `text-3xl`); nâng toàn bộ `37` chỗ chữ `8–11px` lên tối thiểu `text-xs` (`12px`).
- **Chốt chặn ESLint thiết kế & `eslint-plugin-react-hooks` (`scripts/vikini-design-lint.mjs`, `eslint.config.mjs`, `BubbleMarkdown.tsx`)**: bật `vikini-design/no-raw-tailwind-colors`, `vikini-design/no-legacy-tokens`, `vikini-design/no-sub-12px-text` ở mức `"error"` cho `src/**/*.{ts,tsx}` (trừ file test) và bật `react-hooks/rules-of-hooks: "error"` + `react-hooks/exhaustive-deps: "warn"` trên toàn repo; sửa lỗi gọi `React.useMemo` sau `return` sớm tại `BubbleMarkdown.tsx`.

---

## 2026-11-11: Vikini 3.0 Phase 5E -- Novelcrafter AI Action Composer, Outline Chapter Detail, Mobile AI Dock & Act Grouping

- **Khung soạn lệnh AI neo đáy cột phải & Lọc thẻ theo chương (`NovelcrafterAiComposer.tsx`, `NovelcrafterHistoryPane.tsx`, `NovelcrafterWriteStage.tsx`)**: bổ sung lọc thẻ `Chương này / Tất cả` và `form` soạn lệnh AI cố định ở chân cột phải (chọn nhóm hành động `Viết tiếp / Sửa văn bản / Miêu tả & Mở rộng / Nhận xét / Gợi ý tình tiết`, `radiogroup` chế độ thực thi, ô nhập hướng đi, chip độ dài `Câu / Đoạn / Cảnh` có `aria-pressed`, dòng tóm tắt nguồn prompt kế thừa từ `resolveFeatureInheritanceRows`, nút chọn nhanh model mở Cài đặt AI, và nút chính tự chuyển sang **Dừng** khi đang stream).
- **Nhóm chương theo Hồi & Panel chi tiết chương ở tab Dàn ý (`types.ts`, `stateLimits.ts`, `chapterOutline.ts`, `useNovelcrafterStateMutators.ts`, `NovelcrafterOutlineBoard.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `NovelcrafterViewPanel.tsx`, `NovelcrafterLeftNavigator.tsx`)**: thêm trường tùy chọn `actTitle` (`<= 120` ký tự, tự kế thừa hồi của chương liền trước khi thêm chương mới); khi có ít nhất một chương gắn hồi, bảng Dàn ý hiển thị các cột theo hồi (`section` có `aria-label`) và mục lục chương bên trái hiển thị nhãn nhóm hồi; bấm thẻ chương ở Dàn ý mở `<aside>` chi tiết chương bên phải trên desktop (`Sheet` trên màn hình nhỏ) để sửa tên/hồi/tóm tắt, thêm/sửa/xóa từng phân cảnh (`scenes`), xem danh sách ngữ cảnh AI sẽ đọc, chạy `Sửa bằng AI` / `Viết bản thảo chương`, hoặc bấm `Mở trong bàn viết` (nhấp đúp thẻ nhảy thẳng về bàn viết).
- **Thanh bước phân cảnh & Thanh công cụ AI cố định đáy trên mobile (`NovelcrafterMobileAiDock.tsx`, `NovelcrafterStudioApp.tsx`)**: hiển thị thanh điều hướng phân cảnh `i/N` ở đầu khung soạn trên mobile khi chương có phân cảnh và thanh `nav` cố định dưới đáy (`Viết tiếp` / `Dừng`, `Viết lại đoạn chọn`, `Gợi ý tình tiết`, `Thẻ AI` kèm huy hiệu đếm mở ngăn kéo chứa cả lịch sử lẫn khung soạn lệnh AI).

---

## 2026-11-11: Vikini 3.0 Phase 5D -- Unified Story AI Settings (Inheritance Table + Prompt Studio)

- **Bảng kế thừa GEM / Persona / Model theo 6 tính năng (`NovelcrafterInheritanceTable.tsx`, `aiInheritanceTable.ts`, `types.ts`, `stateLimits.ts`, `streamRequestBody.ts`, `useNovelcrafterStream.ts`, `useNovelcrafterStateMutators.ts`)**: hợp nhất 2 thẻ chọn nhanh **GEM tổng** và **Persona tổng** ở đầu trang với bảng 6 tính năng × 4 cột (`Tính năng | Persona | Model | AI sẽ nhận`); hỗ trợ ghi đè Model riêng từng tính năng (tự lùi về model mặc định của truyện nếu model không hợp lệ hoặc không được cấp quyền), tô nổi dòng ghi đè bằng `bg-(--soft)` và viền/chữ `--accent`.
- **Prompt Studio neo phải theo token Vikini 3.0 (`NovelcrafterAiSettingsWorkspace.tsx`, `components/prompt-studio/*`)**: menu gọn `Bộ mẫu` trên header (chọn/lưu/xóa preset tùy chỉnh, khôi phục tất cả), danh sách `role="listbox"` **Hành động AI** điều hướng bằng phím `↑/↓/Home/End`, danh sách kiểm **Ngữ cảnh gửi kèm** dạng checkbox, và khung **Xem trước prompt** kèm ước lượng `≈ X token`.
- **Đồng nhất cả hai lối vào (`NovelcrafterStudioApp.tsx`, `PromptStudioApp.tsx`)**: bấm **"Cài đặt AI"** trên thanh trên của `/novelcrafter` mở ngay trang Cài đặt AI toàn khung trong shell (đóng bằng nút quay lại hoặc `Escape` không mất chữ đang gõ); truy cập trực tiếp `/novelcrafter/prompts` hiển thị cùng giao diện kèm `Sidebar`. Gỡ bỏ hộp thoại cũ `GemPersonaRoutingModal.tsx`.

---

## 2026-11-11: Vikini 3.0 Phase 5C -- Two-Column Story Bible, Character Detail Panel & Granular AI Visibility

- **Bố cục Hồ sơ nhiều cột (`StoryBibleWorkspace.tsx`, `StoryBibleTocSidebar.tsx`, `NovelcrafterViewPanel.tsx`)**: ở tab Hồ sơ toàn trang (`embedded={false}`), hiển thị cột mục lục `232px` bên trái trên `md+` (dải chip ngang trên mobile) kèm số lượng thẻ và biểu tượng `EyeOff` cho mục đang ẩn khỏi AI; vùng biên tập giữa rộng tối đa `760px`.
- **"Ẩn khỏi AI" từng mục & từng trường (`types.ts`, `storyBibleLimits.ts`, `storyBibleDependencies.ts`, `pruneStoryBibleForStream.ts`, `storyBibleSerializer.ts`)**: mở rộng cờ `*VisibleToAI` cho đủ 7 mục (Braindump, Thể loại, Văn phong, Tóm tắt cốt truyện, Nhân vật, Bối cảnh, Dàn ý); chặn rò rỉ `braindump` làm fallback khi Tóm tắt cốt truyện hoặc Braindump bị ẩn; thêm 4 trường chi tiết nhân vật (**Ngoại hình**, **Tính cách & Động lực**, **Quan hệ**, **Bí mật**) với công tắc `role="switch"` riêng từng trường (`secret` mặc định ẩn khỏi AI trừ khi bật tường minh).
- **Lưới nhân vật 2 cột & Panel chi tiết (`StoryBibleCharactersSection.tsx`, `StoryBibleCharacterPanel.tsx`, `characterMentions.ts`)**: lưới thẻ nhân vật 2 cột theo canvas `NovelBible` (`aria-pressed`, chữ cái đầu serif `44×44`, vai trò/tính cách, tổng hợp số chương xuất hiện); bấm thẻ mở `<aside>` chi tiết bên phải trên `lg+` (hoặc `Sheet` trên màn hình nhỏ / chế độ nhúng) để sửa tên, tên gọi khác, ghim luôn gửi AI, 4 trường chi tiết và bấm chip chương (`N×` trong bản thảo hoặc dàn ý) để nhảy thẳng về chương đó ở tab Viết.

---

## 2026-11-11: Vikini 3.0 Phase 5B -- Novelcrafter Views: Write / Outline / Story Bible

- **Tab chế độ xem (`NovelcrafterViewTabs.tsx`, `NovelcrafterTopBar.tsx`, `NovelcrafterStudioApp.tsx`)**: `role="tablist"` "Chế độ xem" cạnh tên truyện gồm **Viết / Dàn ý / Hồ sơ** (roving `tabIndex`, phím ←/→/Home/End); ở Dàn ý/Hồ sơ ẩn panel trái/phải và thanh công cụ AI để nội dung chiếm toàn chiều rộng, bấm nút panel đưa về tab Viết.
- **Bảng dàn ý chương (`NovelcrafterOutlineBoard.tsx`, `chapterOutline.ts`)**: tổng chương & từ + nút "+ Chương"; lưới thẻ chương (`auto-fill minmax(260px,1fr)`) hiển thị số thứ tự, tiêu đề, trạng thái suy ra từ nội dung ("Ý tưởng" / "Có dàn ý" / "Bản nháp"), tóm tắt, số cảnh · số từ; thẻ đang mở có `aria-current="true"` và viền `--accent`; bấm thẻ mở chương và về tab Viết.
- **Hồ sơ toàn trang (`NovelcrafterViewPanel.tsx`, `StoryBibleWorkspace.tsx`)**: dùng lại `StoryBibleWorkspace` (`embedded={false}`) không lồng vùng cuộn; đổi tiêu đề `h1` → `h2`, các mục `h3` để giữ đúng một `h1` trên trang; "Đẩy sang Phân cảnh Chương" nối vào `scenes` chương đang mở rồi về tab Viết.

---

## 2026-11-11: Vikini 3.0 Phase 6C -- Keyboard-Operable Library Cards

- **`GalleryView.tsx`**: thẻ ảnh là `<button>` (tên = prompt), Enter/Space mở chi tiết hoặc chọn ảnh khi So sánh (`aria-pressed`); có viền focus; lớp phủ prompt hiện cả khi focus bằng bàn phím.
- Chưa làm (cần codemod trước): lint chặn màu thô / chữ nhỏ (còn 298 class màu thô, 37 chỗ chữ < 12px), gỡ alias token cũ (1.421 chỗ dùng), type scale, `eslint-plugin-react-hooks`.

---

## 2026-11-11: Vikini 3.0 Phase 6B -- Sign-in & Auth Error on Theme (H7, C4)

- **H7**: huy hiệu "MÃ HÓA ĐẦU-CUỐI" (sai với kiến trúc) → **"Mã hóa dữ liệu khi lưu trữ"**; xóa key `encryptedE2E`.
- **`AuthShell.tsx`** (mới) dùng chung cho `/auth/signin` và `/auth/error`: nền và quầng sáng theo theme người dùng (bỏ đen cứng, vàng gold, gradient đỏ, `styled-jsx`), nút ngôn ngữ có `aria-pressed`.
- **C4**: bỏ chữ 10px in hoa giãn chữ mờ 20–30%; mọi chữ ≥ 12px theo token; "Đăng nhập với Google", "Chỉ dành cho tài khoản được cấp phép" chữ thường.
- Trang lỗi: thông báo trong `role="alert"`, icon Lucide, "whitelist" → "danh sách được cấp phép".
- Chưa đổi (để PM quyết): khẩu hiệu "Ít kiểm duyệt hơn. AI được mã hóa."

---

## 2026-11-11: Vikini 3.0 Phase 6A -- Gems & Personas Card Grid (H3)

- **`components/ui/library-card.tsx`** (mới, dùng chung): tên tối đa 2 dòng (không cắt "Writ…"), mô tả 3 dòng, **một nút chính** + menu "⋯" (Xem trước, Sửa; Xóa tách riêng ở cuối, màu `--danger`).
- **`GemList.tsx`, `PersonaList.tsx`**: lưới `auto-fill minmax(280px,1fr)`; nút "Dùng Gem" / "Dùng Persona" ("Đang dùng" + `aria-pressed`); nhãn "Có sẵn" thay "Premade"; bỏ màu tím, chữ 10px, tiêu đề in hoa.
- **Trang không gắn đoạn chat**: nút chính là "Xem trước" kèm dòng "Mở từ một đoạn chat để dùng cho đoạn chat đó." — trước đây bấm "Chọn" báo "Error: No conversation ID".
- **`GemManager.tsx`, `PersonaManager.tsx`**: bỏ vùng cuộn lồng nhau (`max-h-[60vh]`); "Global Mode" và hộp "GEM vs Persona" tiếng Anh thay bằng mô tả trang đã dịch; "Reset Default" → "Gỡ Gem/Persona" (chỉ hiện khi đang dùng trong một đoạn chat); lỗi tải dùng token + "Thử lại".

---

## 2026-11-11: Vikini 3.0 Phase 5A -- Novelcrafter Top Bar (H1)

- **`NovelcrafterTopBar.tsx`**: thanh trên từ 11 còn 6 control — panel mục lục, tiêu đề (serif nghiêng), trạng thái lưu, Model, **"Cài đặt AI"** (thay 2 huy hiệu GEM/Persona + nút accent; tóm tắt GEM/Persona tổng trong `title` và mô tả cho trình đọc màn hình), menu **"⋯ Thêm"**, panel thẻ AI. Không còn cuộn ngang trên mobile.
- **`NovelcrafterTopBarMenu.tsx`** (mới): Quản lý Prompt, Xuất bản thảo (2 tùy chọn + Markdown / văn bản thuần), Ngôn ngữ, Giao diện — Ngôn ngữ/Giao diện giờ dùng được cả trên mobile.
- Hộp thoại ghép tầng đổi tên "Cài đặt AI của truyện".
- Chưa làm (canvas, cần plan riêng 5B–5E): tab Viết/Dàn ý/Hồ sơ + bảng dàn ý theo hồi, trang Hồ sơ truyện, trang Cài đặt AI dạng bảng kế thừa, khung soạn lệnh AI + dock mobile.

---

## 2026-11-11: Vikini 3.0 Phase 4B -- Studio Form per Canvas

- **Tỷ lệ (`AspectRatioPicker.tsx`)**: thẻ có hình minh họa tỷ lệ, `role="radiogroup"` + phím mũi tên; tỷ lệ mở rộng vẫn nằm sau nút "Mở rộng".
- **`ControlPanel.tsx`**: "Để AI làm giàu prompt" thành hàng switch gọn dưới ô prompt (bấm được trực tiếp, có nhãn); nhãn "Mô tả ảnh bạn muốn", "Tỷ lệ"; nút "Tạo N ảnh"; dòng "Hoặc nhấn Ctrl Enter" nằm dưới nút.
- **`StyleSelector.tsx`**: `aria-pressed`, viền chọn `--accent`, chữ 12px, bỏ trường màu không dùng. **`Canvas.tsx`**: tiêu đề "Kết quả" là `h2`, thêm liên kết "Xem thư viện".
- Giữ nguyên (khác canvas, có chủ đích): chế độ Guided, Quick add, Exclude, độ phân giải, lưới phong cách có ảnh mẫu, mặc định 1 ảnh.

---

## 2026-11-11: Vikini 3.0 Phase 4 -- Images Section Header & Tabs, Studio Tokens, M3, M5

- **Header khu Ảnh (`ImageSectionHeader.tsx`)**: `h1` "Ảnh" + tab liên kết Tạo ảnh / Thư viện / Mô tả ảnh (`aria-current`) dùng chung cho `/images`, `/gallery`, `/describe`; mobile gọn 48px, `h1` chỉ cho trình đọc màn hình. Panel ngữ cảnh đổi nhãn khớp tab.
- **Studio theo token (`ControlPanel.tsx`, `Canvas.tsx`, `DescribeImageView.tsx`)**: bỏ gradient tím/xanh/hồng, nút Tạo/Phân tích dùng `--accent`; nhãn nhóm chữ thường; chữ tối thiểu 12px; overlay trên ảnh giữ nền đen mờ chữ trắng. `ControlPanel` tách thành `ControlPanelPromptSection.tsx` + `ControlPanelReferenceImages.tsx` (772 → 415 dòng).
- **M5**: nút Tạo bị khóa có dòng "Nhập prompt để bắt đầu" (`aria-describedby`); gợi ý Ctrl+Enter ẩn trên thiết bị cảm ứng (`pointer-coarse:hidden`, cả `EditPanel`); tên model trong ô chọn căn trái.
- **M3 (`GalleryView.tsx`)**: thư viện chưa có ảnh chỉ hiện EmptyState + "Tạo ảnh đầu tiên" (ẩn tìm kiếm, bộ lọc, So sánh); bộ lọc cao bằng nhau `h-10`; "Yêu thích" là nút bật/tắt `aria-pressed` màu `--accent`; nhãn chi tiết ảnh chữ thường.

---

## 2026-11-11: Vikini 3.0 Phase 3D -- Accessible Names (C3) & axe E2E Gate

- **C3**: thêm tên truy cập cho nút ⚙ / switch AI Enhance / ô chọn model của Studio, 2 bộ lọc Gallery, nút "Cài đặt GEM & Persona", "Mở rộng/Thu gọn tất cả", "Đẩy sang Phân cảnh Chương" (Novelcrafter, chỉ còn icon trên mobile); logo provider trong avatar AI thành trang trí (`aria-hidden`).
- **Test chặn tái diễn (`tests/e2e/a11y.spec.ts`)**: axe-core 4.11.1 (devDependency mới) quét 7 route × desktop/mobile + sheet composer; fail với nhóm lỗi tên truy cập.
- **Dọn từ 3C**: `GemQuickSwitch` dịch đủ chuỗi, lỗi tải/áp dụng Gem có `logger.error` + toast (bỏ catch câm) và chỉ tải một lần mỗi lần mở popover; nhãn mức suy luận "off" khi tạo lại dùng "Tắt"; nhãn chế độ tạo ảnh chữ thường.

---

## 2026-11-10: Vikini 3.0 Phase 3C -- Composer Toggles, Chips, Mobile Options Sheet, Streaming Hairline

- **H2 (`ChatControls.tsx`, `InputForm.tsx`, `ComposerLeadingControls.tsx`, `ComposerChip.tsx`)**: bỏ thanh viên thuốc phía trên ô nhập; toggle "Tìm web" / "Luôn tìm kiếm" thành nút `aria-pressed` có icon và nhãn chữ thường (bỏ "WEB OFF", "ALWAYS SEARCH OFF"), nằm ở hàng dưới ô nhập ngay sau "+". Quy tắc khóa giữ như cũ (vẫn bật/tắt được khi đang stream).
- **Chip (`ThinkingLevelSelector.tsx`, `GemQuickSwitch.tsx`, `PersonaQuickSwitch.tsx`, `thinkingOptions.ts`)**: "Suy luận: Vừa", "Gem: …", "Persona: …"; menu mức suy luận bỏ chữ in hoa, mức tắt ghi "Tắt" (key `thinkingOff`); danh sách mức lấy từ `getAvailableThinkingLevels`.
- **Cột chat hẹp / mobile (`ComposerOptionsSheet.tsx`)**: nút "Tùy chọn" kèm số tùy chọn đang bật, mở bottom sheet: Tìm web, Luôn tìm kiếm (switch + mô tả), Mức suy luận (radiogroup, ←/→), Gem, Persona, Model, Tham số cục bộ, Đính kèm ảnh hoặc tệp. Điểm chuyển theo bề rộng cột chat (`@3xl/chat`), không theo viewport, để ô nhập không chật khi panel ngữ cảnh mở.
- **Vệt stream**: vạch `--accent` 2px trên mép ô nhập khi đang trả lời; tắt nhấp nháy khi `prefers-reduced-motion`.
- **i18n**: thêm `webSearchToggle`, `webSearchDesc`, `alwaysSearchDesc`, `composerOptions`, `composerOptionsActive`, `attachFileOrImage`, `gemChip`, `personaChip`, `thinkingOff`, `conflictWarning` (trước đây cảnh báo Gem + Persona chỉ có chuỗi dự phòng tiếng Anh).

---

## 2026-11-10: Vikini 3.0 Phase 3B -- Unbubbled Messages, Compact Actions, Chat Header

- **Messages (`ChatBubble.tsx`, `BubbleAvatar.tsx`, `ChatMessagesArea.tsx`)**: tin AI không nền, dòng đầu = avatar 24px + tên model đã dịch ("(cũ)" cho id cũ); tin người dùng là bong bóng `--raised`, bỏ avatar "ME"; nhịp dọc 28px (`py-3.5`) thay cho ~120–150px.
- **H6 (`MessageActions.tsx`)**: thanh thao tác chỉ icon (32px, `aria-label` + title), bỏ chữ UPPERCASE; Xóa chuyển vào menu "⋯"; desktop hiện khi hover/focus, luôn hiện với tin AI cuối.
- **Header chat desktop (`ChatHeader.tsx`)**: tiêu đề đoạn chat, dòng "Dự án · tên", menu Đổi tên / Xóa.
- **Disclaimer**: một dòng chữ thường màu `--faint` (bỏ in hoa, giãn chữ).

---

## 2026-11-09: Vikini 3.0 Phase 3A -- Model Picker, Global Command Palette, Legacy Model Names

- **C1 (`ModelSelector.tsx`, `ModelPickerList.tsx`, `lib/core/modelPicker.ts`, `lib/store/recentModelsStore.ts`, `layout/hooks/useIsDesktop.ts`)**: bộ chọn model một danh sách có ô tìm (không phân biệt hoa thường & dấu), bộ lọc `aria-pressed` (Tất cả/Nhanh/Suy luận/Miễn phí/Máy cục bộ), nhóm "Gần đây" (3 model), nhóm theo nhà cung cấp, điều hướng ↑↓ Enter Esc, model bị khóa ghi "Cần nâng hạng"; popover né mép trên desktop, bottom sheet trên mobile; bỏ 2 tab Providers/Service.
- **Command Palette toàn cục (`GlobalCommandPalette.tsx`, `lib/store/commandPaletteStore.ts`)**: ⌘K và nút ⌘K trên thanh icon ở mọi trang đã đăng nhập ngoài Chat (lệnh đi tới khu vực, đổi sáng/tối, ngôn ngữ, đoạn chat gần đây); bỏ qua ⌘K trong ô nhập/editor (Quick Edit Novelcrafter).
- **M1 (`CommandPalette.tsx`)**: bỏ nhãn "Esc" trùng nút ✕, bỏ viền focus lồng, mục ngôn ngữ ghi đích ("Đổi ngôn ngữ → English"); hỗ trợ `extraCommands`.
- **M2 (`ChatBubble.tsx`, `BubbleAvatar.tsx`)**: tooltip model của tin nhắn cũ hiển thị tên model mới + "(cũ)" hoặc id + "(đã ngừng)" thay cho id thô.

---

## 2026-11-09: Vikini 3.0 Phase 2B -- Icon Rail, Context Panel, Sidebar Split

- **App shell (`AppRail.tsx`, `RailMenus.tsx`, `ContextPanelContent.tsx`, `MobileNavDrawer.tsx`, `Sidebar.tsx`)**: thanh icon 64px trên desktop (Đoạn chat mới luôn đứng đầu, Chat, Gems & Persona, Ảnh, Novelcrafter, ⌘K ở Chat, Cài đặt = ngôn ngữ + theme, Tài khoản = Admin/Đăng xuất) + panel ngữ cảnh 272px theo khu vực với nút riêng ("Dự án mới", "Truyện mới"); `Sidebar.tsx` 645 → 222 dòng; bỏ chế độ sidebar icon thu gọn.
- **Layout state (`lib/store/layoutStore.ts`, `lib/utils/safeStorage.ts`, `layout/utils/shellNav.ts`)**: trạng thái ẩn panel theo khu vực, nhớ qua trang (`persist` + `skipHydration`, rehydrate sau mount); Novelcrafter mặc định focus mode; chuỗi padding lặp ở 5 nơi gộp vào `getShellPaddingClass()`.
- **Header desktop** ẩn trên các trang có thanh icon (logo/ngôn ngữ/theme đã lên rail); `useChatShortcuts.openCommandPalette` cho nút ⌘K; trang Gems có link sang Persona.

---

## 2026-11-09: Vikini 3.0 Phase 2A -- Shared Page Frame, Mobile Navigation, Fonts

- **C2 / C6 (`HeaderBar.tsx`, `ChatApp.tsx`, `ImageGenStudio.tsx`, `NovelcrafterStudioApp.tsx`)**: gỡ nút menu nổi kéo-thả (`FloatingMenuTrigger.tsx` đã xóa); header có nút ☰ 44px cố định bên trái trên mobile và nền `--bg` 85% + blur + viền `--line`.
- **C5 (`AppFrame.tsx`, `useAppFrameState.ts`)**: khung trang dùng chung (sidebar + header + vùng cuộn) cho Gallery, Describe, Gems, Personas, Project — hết trang ngõ cụt.
- **M4**: không còn `<main>` lồng nhau; sidebar dùng `<nav aria-label>`; mỗi trang có một `h1` (ẩn ở Chat, Image Studio, Novelcrafter).
- **M8 (`components/ui/page-header.tsx`, `components/ui/empty-state.tsx`)**: tiêu đề trang và trạng thái trống dùng chung; Gallery trống có nút "Tạo ảnh đầu tiên"; tiêu đề Describe bỏ gradient màu thô.
- **Font**: Be Vietnam Pro / Newsreader / JetBrains Mono (subset `vietnamese`) thay Geist; tùy chọn font "serif" của bản thảo Novelcrafter giờ là Newsreader.

---

## 2026-11-08: Vikini 3.0 Phase 1 -- Semantic Tokens & 5 Themes (Dark/Light)

- **Tokens & Themes (`src/app/styles/themes/{hoanghon,muc,reu,sen,than}.css`, `_shared/{base,tokens,utilities}.css`, `src/app/globals.css`)**:
  - Thay 16 theme cũ (`focus/`, `glassmorphism/`, `ra2/`) bằng 5 theme × sáng/tối với 11 token ngữ nghĩa (`--bg`, `--surface`, `--raised`, `--line`, `--text`, `--muted`, `--faint`, `--accent`, `--on-accent`, `--soft`, `--glow`); Hoàng Hôn tối là mặc định.
  - Giữ tên biến cũ dưới dạng alias trong `base.css`; nền trang chuyển sang `--bg` (`--surface` giờ là panel).
- **Theme model & migration (`src/lib/config/theme-config.ts`, `src/app/features/layout/{providers.tsx,hooks/useThemeKeyMigration.ts}`, `src/app/features/chat/hooks/useTheme.ts`)**:
  - Mô hình family × mode; `resolveThemeKey` map 16 id cũ (`Object.hasOwn`); `getThemeClassMap()` (object prototype null) cho phép id cũ được tô đúng ngay lần vẽ đầu, sau đó hook migration ghi đè localStorage.
- **UI (`ThemeMenuItems.tsx`, `HeaderBar.tsx`, `NovelcrafterTopBar.tsx`, `PromptStudioApp.tsx`, `CommandPalette.tsx`, `ChatApp.tsx`)**: menu chọn theme + chế độ dùng chung; Command Palette chuyển sáng/tối; gỡ `ChatThemeBackground` và ảnh RA2.
- **C4 contrast**: `text-white` trên `--accent` → `text-(--on-accent)` tại `error.tsx`, `not-found.tsx`, `InputForm.tsx`, `FileLightbox.tsx` (2 chỗ), `CreateProjectModal.tsx`.
- **i18n**: thêm `themeHoangHon/Muc/Reu/Sen/Than`, `themeMode/Dark/Light`; xóa 16 key theme cũ và 3 key nhóm.

---

## 2026-11-03: Migration -- Gemini 2.5 Deprecation (`gemini-3.5-flash-lite` & `gemini-3.8-flash`)

- **Model Registry & Prototype-Safe Alias Resolution (`src/lib/core/{modelRegistry,modelRegistry.test}.ts`, `src/lib/utils/translations/{vi,en}.ts`, `src/app/features/chat/components/hooks/useChatTranslations.ts`)**:
  - Thay thế `gemini-2.5-flash` bằng `gemini-3.5-flash-lite` (`DEFAULT_MODEL` mới, `1,048,576` context window, `65,536` maxOutputTokens, nhóm `low-latency`, hỗ trợ `minimal`/`low`/`medium`/`high`) và thay thế `gemini-2.5-pro` bằng `gemini-3.8-flash` (`1,048,576` context window, `65,536` maxOutputTokens, nhóm `reasoning`, hỗ trợ `low`/`medium`/`high` — không hỗ trợ `minimal`).
  - Ánh xạ ngược `"gemini-2.5-flash" → "gemini-3.5-flash-lite"` và `"gemini-2.5-pro" → "gemini-3.8-flash"` trong `MODEL_ALIASES`, đồng thời siết `normalizeModelForApi` dùng `Object.hasOwn(MODEL_ALIASES, raw)` để chặn các khóa kế thừa từ `Object.prototype` (`"constructor"`, `"__proto__"`, `"toString"`).
  - Bổ sung khóa dịch song ngữ (`modelDescFlashLite35`, `modelDescFlash38`, `"gemini-3.5-flash-lite"`, `"gemini-3.8-flash"`) và dọn dẹp 2 khóa mô tả cũ (`modelDescFlash25`, `modelDescPro25`).
- **Gemini 3.x Strict Validation Hardening & Legacy `thinkingBudget` Removal (`src/app/api/chat-stream/streaming/{gemini-stream,thought-signatures,types}.ts`, `src/app/features/chat/components/hooks/useThinkingLevel.ts`, `src/lib/features/novelcrafter/{novelcrafterStreamRunner.server,modelGuards.server,modelDisplay}.ts`)**:
  - Gỡ bỏ hoàn toàn nhánh `thinkingBudget: -1` của Gemini 2.5 và các hàm không còn sử dụng (`isGemini25Model`, `isGemini3FlashModel`); chuẩn hóa `apiModel = normalizeModelForApi(model)` cho cả lượt gọi chính và lượt gọi tiếp nối sau Function Call.
  - Bổ sung `buildFunctionResponse` và `ensureFunctionCallSignature` trong `thought-signatures.ts` cùng `contConfig.thinkingConfig` để bảo toàn `thoughtSignature`, `id`, `name` và mức suy luận qua các bước gọi công cụ nhiều lượt.
  - Cập nhật `isValidGenerationModel` và `resolveModelDisplayInfo` của Novelcrafter (kèm `Object.hasOwn(DIRECT_API_MODEL_DISPLAY_MAP, raw)`) để tương thích ngược với các truyện cũ lưu model `gemini-2.5-flash` / `gemini-2.5-pro`.
- **One-Shot Gemini Helpers & Vision/Image Routes (`src/lib/core/{geminiSdkHelpers,autoTitleEngine}.ts`, `src/app/api/{describe-image,generate-image}/route.ts`)**:
  - Tạo module `src/lib/core/geminiSdkHelpers.ts` (`buildMinimalThinkingConfig`, `extractGeminiResponseText`) để kẹp mức suy luận tối thiểu hợp lệ cho từng model (`MINIMAL` trên 3.5 Flash-Lite, `LOW` trên 3.8 Flash) và lọc bỏ mọi part `thought: true` ở nhánh fallback `candidates`.
  - Chuyển `FALLBACK_MODEL` của `autoTitleEngine.ts`, model của `/api/describe-image` và Prompt Enhancer của `/api/generate-image` sang `DEFAULT_MODEL` (`gemini-3.5-flash-lite`), siết guard Enhancer chỉ nhận Gemini text model trong `SELECTABLE_MODELS`, và cố định `export const maxDuration = 30;` tại dòng 18 của `src/app/api/describe-image/route.ts` dưới định dạng chuẩn Prettier (`TC-G4 & TC-G5`).
- **Database Migration (`database-migrations/20261103000000_migrate_gemini_25_to_35_38.sql`)**:
  - Thêm bản migration SQL idempotent cập nhật `rank_configs.allowed_models` (`gemini-3.5-flash-lite` cho `basic`/`pro`/`admin`, `gemini-3.8-flash` cho `admin` và các rank đang có `gemini-2.5-pro`, sau đó gỡ bỏ 2 ID `gemini-2.5-*`).

---

## 2026-11-02: Documentation -- Comprehensive Living Docs Synchronization & Changelog Archival

- **Living Documentation Sync (`docs/{features,models,contracts,architecture,database-schema,security,overview,README}.md`)**:
  - **`docs/features.md`**: Bổ sung **Novelcrafter Studio**, **Prompt Studio**, **Personas System**, **Conversation Branching**, **Image Edit & Vision**, **Message Favorites/Tags**, và **User Templates** vào bảng tổng hợp `## 1` và chi tiết `## 2`; chuẩn hóa tiền tố `src/` cho toàn bộ đường dẫn file, cập nhật đường dẫn `src/app/api/chat-stream/streaming/*`, `src/lib/features/voice/useSpeechSynthesis.ts`, `useTypewriterBuffer.ts`, bảng **Deep Thinking Timeout** (`ARGON` 15m, `STRATA_LOCAL` 5m), `## 3. Roadmap`, và sơ đồ phụ thuộc `## 4`.
  - **`docs/models.md`**: Bổ sung 6 model đang hoạt động trong `SELECTABLE_MODELS` (`gemini-3.1-flash-lite-preview`, `claude-haiku-4.5`, `claude-sonnet-4.5`, `x-ai/grok-4.3`, `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`); đồng bộ thông số `deepseek/deepseek-v4-pro` (OpenRouter / Baidu Qianfan FP8, `1M` context / `65K` output), `gemini-3-pro-image`, bảng **Gemini 3 / 4 Thinking** (`medium` cho cả Pro & Argon), và đầy đủ 19 `MODEL_ALIASES`.
  - **`docs/contracts.md`**: Đồng bộ toàn bộ 38 API endpoints thực tế (sửa `/api/files/cleanup` → `GET/POST /api/cron/cleanup`, bổ sung `/api/novelcrafter/*`, `/api/personas`, `/api/conversations/[id]/branch`, `/api/messages/*`, `/api/edit-image*`, `/api/describe-image`, `/api/user-templates`, `/api/admin/{audit-log,personas,stats}`); cập nhật wire format SSE (`event: token` `{"t"}`, `event: thinking` `{"thinking"}`, `event: done` `{"ok"}`, và 15 nhánh `event: meta`), `Conversation`, `MessageMeta`, `ChatStreamRequest`, `Project.embeddingModel` (`"gemini-embedding-2"`), và `KnowledgeSearchResult`.
  - **`docs/architecture.md`, `docs/database-schema.md`, `docs/security.md`, `docs/overview.md`, `docs/README.md`**: Cập nhật kiến trúc Compact Chat Composer (`InputModelControls.tsx` trong `InputForm.tsx`), số dòng thực tế của `ChatApp.tsx` / `ChatBubble.tsx`, biến môi trường `CRON_SECRET` & `STRATA_*`, luồng Cross-Model Critic (`Awaiting Critic` → `-Role critic`) trong sơ đồ MAS; bổ sung bảng `personas`, `admin_audit_logs` và các cột `conversations.{project_id,persona_id,last_message_preview}` vào `database-schema.md`; xóa bảng `allowed_mime_types` đã drop khỏi `security.md` và sửa đường dẫn `src/lib/core/supabase.server.ts`.
- **CHANGELOG Archival (`docs/CHANGELOG.md`, `docs/archive/CHANGELOG-legacy.md`)**:
  - Lưu trữ 5 bản ghi ngày `2026-10-24` sang `docs/archive/CHANGELOG-legacy.md` để đưa dung lượng `docs/CHANGELOG.md` về dưới ngưỡng `< 35,000 bytes` của `scripts/verify-docs.mjs`.

---

## 2026-10-30: Cleanup -- Remove 4 Deprecated OpenRouter Free Models

- **OpenRouter Free Model Registry & Translation Cleanup (`src/lib/core/{modelRegistry,modelRegistry.test}.ts`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Gỡ bỏ 4 model không còn miễn phí trên OpenRouter (`meta-llama/llama-4-maverick:free`, `meta-llama/llama-3.3-70b-instruct:free`, `google/gemma-3-27b-it:free`, `mistral/mistral-small-3.1-24b-instruct:free`) khỏi `SELECTABLE_MODELS` và `API_ALLOWED` trong `src/lib/core/modelRegistry.ts`, đảm bảo các cuộc trò chuyện hoặc request cũ sử dụng những ID này tự động fallback an toàn về `DEFAULT_MODEL` (`gemini-2.5-flash`).
  - Giữ nguyên tab `OpenRouter (Free)` (`providerId: "openrouter-free"`) trong bộ chọn model để tự động hiển thị trạng thái trống `"Sẽ có sau"` / `"Available later"` giống tab `GPT` cho các model miễn phí bổ sung trong tương lai.
  - Xóa đồng thời 4 khóa dịch mô tả không còn sử dụng (`modelDescLlama4Maverick`, `modelDescLlama33Instruct`, `modelDescGemma3`, `modelDescMistralSmall`) trong `vi.ts` và `en.ts`, đồng thời bổ sung bộ unit test `TC-ORF-01..08` trong `src/lib/core/modelRegistry.test.ts`.

---

## 2026-10-27: Governance & Tooling -- Optimize `@reviewer` for Gemini 4 Argon (High), Add Deterministic `scripts/verify-plan.mjs`, & Enforce Cross-Model Critic Pass

- **Goal-Oriented Reviewer & Implicit-Caching Prompt Architecture (`.agents/agents/{reviewer,planner,qa}/agent.md`, `.agents/scripts/claude-reviewer-prompt.md`, `.agents/agents/reviewer/{allowlist,evidence-bar,mental-simulation}.md`)**:
  - Chuyển `model: pro` sang `model: inherit` trong frontmatter của `@reviewer`, `@planner`, và `@qa` để subagent kế thừa trực tiếp `Gemini 4 Argon (High)` từ phiên chat chính.
  - Thay thế quy trình 7 bước tuần tự thủ công trong `.agents/agents/reviewer/agent.md` bằng cấu trúc hướng mục tiêu (**Objective**, **Fail Criteria**, **Verification Tools**), sắp xếp phần luật tĩnh lên đầu và biến động (`{{PLAN_FILE}}`, `{{REVIEW_MODE}}`) xuống cuối file để tối ưu hóa implicit caching.
  - Chuẩn hóa kỷ luật bằng chứng (`N/A` cho ô không áp dụng, `UNVERIFIED` cho `PASS` thiếu dẫn chứng, cấm trích chính file plan làm bằng chứng, nâng mức lỗi khi phân vân), bắt buộc bảng `#### Critic Findings` có tối thiểu 3 mục kèm `file:line`, loại bỏ câu mệnh lệnh IN HOA / "TUYỆT ĐỐI" kèm câu giải thích lý do kỹ thuật, và định dạng chuẩn Prettier cho bảng mẫu trong `.agents/agents/reviewer/agent.md` để giữ kích thước `< 7,500` ký tự sau khi `lint-staged` chạy.
- **Deterministic Plan Verifier & Cross-Model Critic Workflow (`scripts/verify-plan.mjs`, `scripts/verify-plan.test.ts`, `.agents/scripts/{command-policy.js,command-policy.test.ts,plan-scope.test.ts,run-claude.ps1}`, `.agents/rules/05-plan-review.md`)**:
  - Xây dựng `scripts/verify-plan.mjs` (kèm 19 unit/CLI tests trong `scripts/verify-plan.test.ts`) kiểm tra 7 heading bắt buộc của `## Technical Plan`, xác thực mọi trích dẫn `file:line` trên codebase thật (chặn path traversal và `.env*`), phát hiện cờ `CRITIC_REQUIRED` (Security/Governance/Database), và kiểm tra sàn `#### Critic Findings` (>= 3 dòng có `file:line` hợp lệ).
  - Bổ sung chế độ `-Role critic` vào `.agents/scripts/run-claude.ps1` và mở allowlist cho `node scripts/verify-plan.mjs <plan-path>` trong `.agents/scripts/command-policy.js`: khi kế hoạch nhạy cảm được `@reviewer` duyệt sơ bộ với trạng thái trung gian `- **Status**: Awaiting Critic` (giữ khóa repo fail-safe), Claude CLI chạy thêm lượt phản biện chéo xuất `AGREE` (mở khóa `[PLAN_APPROVED]`) hoặc `DISAGREE_EVIDENCE` (trả về `Changes Requested`).

---

## 2026-10-26: Feature & UI/UX -- Dynamic Prompt Studio Source Tooltips Across All Novelcrafter AI Action Buttons

- **Dynamic Prompt Context Source Resolver (`src/lib/features/novelcrafter/promptSourceSummary.ts`, `src/lib/features/novelcrafter/promptSourceSummary.test.ts`)**:
  - Xây dựng pure function `resolvePromptSourceSummary(actionKey, settings, options)` phân tách 11 nút ngữ cảnh của 37 hành động AI thành nhóm **Hồ sơ Truyện (`<story_bible>`)**, **Ngữ cảnh Chương (`<chapter_context>`)**, và **Đầu vào trực tiếp cố định** (`<braindump>`, `<selected_text>`, `<current_section>`, `<key_details>`), đồng thời tự động bù các required nodes (`preceding_prose`, `scenes`) và đánh dấu cờ `isCustomized` / `hasCustomDirective` theo cấu hình Prompt Studio.
- **Radix Portal Source Tooltip & Full Studio Button Coverage (`src/app/features/novelcrafter/components/{PromptSourceTooltip,PromptSourceTooltip.test,ChapterAiBrainstormMenu,StoryBibleSectionCard,ChapterAiToolbar,ChapterAiToolMenus,ChapterDraftBeatsCard,ChapterEmptyStateActions,ChapterSelectionToolbar}.tsx`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Triển khai component `PromptSourceTooltip` sử dụng `@radix-ui/react-tooltip` `<TooltipPrimitive.Portal>` để chống cắt viền bởi các khung cuộn `overflow-hidden` / `overflow-x-auto`, tự động đồng bộ đa tab qua `ensurePromptStudioHydrated()` trên sự kiện `focus` và `storage`.
  - Tách `ChapterAiBrainstormMenu.tsx` khỏi `ChapterAiToolMenus.tsx` để bảo toàn giới hạn <= 500 dòng và gắn `PromptSourceTooltip` lên toàn bộ nút AI sinh văn bản trên 6 bề mặt của Novelcrafter Studio.
  - Bổ sung 10 khóa dịch song ngữ Việt/Anh (`novelcrafterTooltip*`), hiển thị nhận xét trong `ChapterFeedbackGutter.tsx` dưới dạng danh sách gạch đầu dòng kèm nút đóng `✕`, tự động ẩn thanh định vị đoạn trích (`ChapterEditorWorkspace.tsx`) khi đóng cửa sổ Feedback hoặc khi thẻ nhận xét đã `resolved` kèm fallback nhảy tới `item.suggestion` trong `ChapterManuscriptEditor.tsx`, sửa lỗi khoảng cách dòng trống kép, bổ sung bộ chọn Ngôn ngữ / Giao diện màu trên `NovelcrafterTopBar.tsx` & `PromptStudioApp.tsx`, và loại bỏ circular import giữa `promptStudioLabels.ts` và `ChapterAiToolbar.tsx` gây lỗi TDZ khi `next build` prerender `/novelcrafter`.

---

## 2026-10-25: Refactor & UI/UX -- Remove Deep Research Feature & Compact Chat Composer (Move Model & Thinking Selectors Into Chat Bar)

- **Complete Deep Research Feature Removal (`src/app/api/deep-research/**`, `src/lib/features/research/**`, `src/app/features/research/**`, `src/app/features/chat/components/{ChatDeepResearch,hooks/useDeepResearchMode,hooks/useResearchAwareSend,ChatApp,ChatConversationView,ChatOverlays,DashboardView,ChatMessagesArea}.ts(x)`, `src/lib/core/{genaiClient,limits,modelRegistry}.ts`, `src/app/admin/components/RankConfigManager.tsx`, `src/app/api/admin/rank-configs/route.ts`, `src/lib/utils/translations/{vi,en}.ts`)\*\*:
  - Xóa hoàn toàn 17 file mã nguồn và test của tính năng Nghiên Cứu Sâu (4 API routes `/api/deep-research/**`, `researchService.server.ts`, `types.ts`, 7 UI components trong `src/app/features/research/components/**`, `ChatDeepResearch.tsx`, `useDeepResearchMode.ts`, `useResearchAwareSend.ts`).
  - Dọn dẹp các hàm lõi không còn dùng (`createResearchInteraction`, `getResearchInteraction` trong `genaiClient.ts`; `getResearchDailyCount`, `tryClaimResearchSlot` và các trường `daily_research_limit` / `features.deep_research` trong `limits.ts`; `modelSupportsDeepResearch` trong `modelRegistry.ts`).
  - Gỡ bỏ ô `Daily Research Limit` cùng nút/modal `Configure Features` trong `RankConfigManager.tsx`, bỏ nhánh ghi `daily_research_limit` trong `PATCH /api/admin/rank-configs`, và xóa 46 khóa dịch `deepResearch*` / `configureFeatures` / `dailyResearchLimit` đồng thời ở `vi.ts` và `en.ts`.
- **Compact Chat Toolbar & Inline Composer Controls (`src/app/features/chat/components/{InputModelControls,InputForm,ChatControls,ModelSelector,ThinkingLevelSelector}.tsx`)**:
  - Thu gọn thanh công cụ phía trên khung chat (`ChatControls.tsx`) bằng cách đưa bộ chọn **Model** (`ModelSelector` với `variant="inline"`) và **Mức độ suy luận** (`ThinkingLevelSelector` kèm icon `Brain`) xuống nằm bên trong thanh nhập chat (`InputForm.tsx` qua prop `trailingControls`) ở cụm bên phải trước nút Mic và Send (tương tự giao diện Gemini / ChatGPT).
  - Chuyển `InputForm.tsx` sang bố cục 2 hàng thống nhất trên mọi kích thước màn hình (hàng 1: ô nhập văn bản rộng toàn khung `basis-full`; hàng 2: nút `[+]` bên trái và cụm `[Model ▾] [🧠 Level ▾] [Mic] [Send]` bên phải, tự động ẩn Model/Thinking khi bật chế độ Tạo ảnh).
  - Bổ sung 2 file unit test mới (`genaiClient.test.ts`, `InputModelControls.test.tsx`) và cập nhật 5 file test co-located (`limits.test.ts`, `modelRegistry.test.ts`, `InputForm.test.tsx`, `rank-configs/route.test.ts`, `allowed-models/route.test.ts`).

---

## 2026-10-25: Feature -- Novelcrafter Prompt Studio (`/novelcrafter/prompts`) & Custom Write Word Length (`50–4000` Words)

- **Custom Write Word Count Input & Preset Upgrade (`src/lib/features/novelcrafter/{types,writeLength}.ts`, `src/app/features/novelcrafter/components/{ChapterAiToolbar,ChapterAiToolMenus}.tsx`)**:
  - Nâng các mốc chọn nhanh độ dài từ cho tính năng **Viết tiếp** (`NOVELCRAFTER_WRITE_LENGTH_OPTIONS`) từ `[150, 300, 500, 750]` lên `[300, 600, 1000, 2000]` từ và bổ sung ô nhập số từ tùy ý (`50–4000` từ) ngay trong popover **Viết tiếp**, tự động làm tròn và kẹp biên an toàn qua `clampWriteLengthWords(raw, fallback)`.
- **Story Bible Draft Dependencies Upgrade (`src/lib/features/novelcrafter/{storyBibleDependencies,promptBuilder,pruneStoryBibleForStream}.ts`)**:
  - Tách module `storyBibleDependencies.ts` khỏi `promptBuilder.ts` và bổ sung `<synopsis>` (kèm fallback `<synopsis fallback="braindump">` khi synopsis trống) cùng `<outline>` vào tập ngữ cảnh mặc định của `bible:draft` (**Viết bản thảo chương** trong Story Bible), đồng bộ với `write:first_draft_rough`.
- **Novelcrafter Prompt Studio Engine & Guardrails (`src/lib/features/novelcrafter/{contextNodes,promptActions,promptDirectiveDefaults,promptStudioPresets,promptStudioSettings,promptStudioStore,promptStudioPreview,streamRequestBody,featureDirectives}.ts`)**:
  - Xây dựng danh mục 37 khóa hành động (`NovelcrafterPromptActionKey`) trên 6 nhóm tính năng (`bible`, `write`, `rewrite`, `feedback`, `expand`, `brainstorm`) và 11 nút ngữ cảnh (`NOVELCRAFTER_CONTEXT_NODES`: `synopsis`, `outline`, `characters`, `worldbuilding`, `style`, `genre`, `pov_tense`, `story_so_far`, `scenes`, `previous_chapter_continuity`, `preceding_prose`).
  - Cho phép tùy chỉnh chỉ dẫn gốc (`promptDirectiveOverride`, tối đa `4,000` ký tự) hỗ trợ 4 biến động (`{{tone}}`, `{{criteria}}`, `{{senses}}`, `{{category}}`), lọc chống thoát thẻ XML qua `sanitizeDirectiveOverride` (escape toàn bộ thẻ đóng và `<feature_instruction>`, chỉ khôi phục các thẻ mở tham chiếu trong allowlist), đồng thời khóa cứng các phần đuôi định dạng parser-critical (`FEEDBACK_FORMAT_CONTRACT`, `=== OPENING 1/2/3 ===`, `"Return ONLY the rewritten passage..."`, và chế độ `bible` `actionMode: "rewrite"`).
  - Cung cấp 3 bộ mẫu tích hợp (`default`, `lean_context`, `deep_continuity`) và tối đa 20 bộ mẫu tùy chỉnh lưu trong Zustand `localStorage` (`vikini:novelcrafter:prompt-studio` với `skipHydration: true`, `safeLocalStorage` chống đệ quy `QuotaExceededError`, và `ensurePromptStudioHydrated()` đồng bộ đa tab trước mỗi lần stream).
- **Standalone Prompt Studio Route & Bilingual UI (`src/app/novelcrafter/prompts/page.tsx`, `src/app/features/novelcrafter/{hooks/usePromptStudioController,components/prompt-studio/*,components/NovelcrafterTopBar,components/GemPersonaRoutingModal}.ts(x)`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Tạo trang `/novelcrafter/prompts` với bố cục 2 cột (danh sách 37 nút AI theo 6 nhóm bên trái; trình sửa chỉ dẫn, chèn biến động 1-click, công tắc bật/tắt 11 nút ngữ cảnh, và khung **Live XML Prompt Preview** bên phải) cùng lối vào từ `NovelcrafterTopBar` và `GemPersonaRoutingModal`.
  - Bổ sung 78 khóa dịch song ngữ Việt/Anh và 10 file unit test co-located mới + cập nhật 6 file test hiện hữu (`40/40` test files, `235/235` tests pass).

---

## 2026-10-25: CI & Tooling -- Fix Clean-Checkout `ENOENT` on `.claude/settings.local.json`, Upgrade GitHub Actions to Node.js 24 Runtime & Fast-Track UI Polish

- **CI Test Harness Fix for Gitignored `.claude/settings.local.json` (`.agents/scripts/code-freeze-guard.test.ts`)**:
  - Khắc phục lỗi `ENOENT: no such file or directory, open '.../.claude/settings.local.json'` trên GitHub Actions tại `TC-H & TC-I`: thay lệnh `fs.readFileSync` trực tiếp trên file cấu hình cục bộ (đang bị ignore trong `.gitignore`) bằng helper `readOptionalText(filePath)` kiểm tra `fs.existsSync(filePath)` trước khi đọc, bổ sung assertion xác nhận nhánh file không tồn tại trả về `""`, và giữ nguyên vòng lặp kiểm tra 5 chuỗi cấm (`git add`, `git commit`, `git push`, `git checkout`, `deep-research`).
- **GitHub Actions Node.js 24 Runtime Upgrade (`.github/workflows/ci.yml`)**:
  - Nâng cấp `actions/checkout@v4` → `actions/checkout@v5` và `actions/setup-node@v4` → `actions/setup-node@v5` (chuyển action runtime nội bộ từ `node20` sang `node24`, xử lý triệt để cảnh báo ngừng hỗ trợ Node.js 20 trên GitHub Actions).
  - Thay `node-version: 24` cố định bằng `node-version-file: .nvmrc` để đồng bộ nguồn sự thật phiên bản Node.js (`24`) giữa môi trường local và CI.
- **Fast-Track UI Polish (`src/app/features/chat/components/{DashboardView,ChatControls,ModelSelector}.tsx`, `src/app/features/novelcrafter/components/{NovelcrafterTopBar,ChapterDraftBeatsCard,SheetSubToolbar,ManuscriptTypographyMenu}.tsx`)**:
  - Sửa lỗi không hiển thị bảng chọn model (`ModelSelector.tsx`) khi đặt trong thanh công cụ có `overflow-x-auto`: chuyển `ModelSelector.tsx` sang sử dụng Radix `<Popover>` + `<PopoverContent>` (render qua Portal tại `document.body` với `z-(--z-popover)`) và thêm `sm:overflow-visible` / `md:overflow-visible` tại `NovelcrafterTopBar.tsx` và `ChatControls.tsx`.
  - Sửa lỗi tràn các nút điều khiển ra ngoài viên thuốc khung nhập Chat trên màn hình welcome (`DashboardView.tsx`, `ChatControls.tsx`), căn giữa thẻ Phân cảnh Chương khớp độ rộng trang giấy bản thảo (`MANUSCRIPT_SHEET_CLASS` trong `ChapterDraftBeatsCard.tsx`), và đưa bộ chọn cỡ chữ / giãn dòng / kiểu chữ (`ManuscriptTypographyMenu`) lên thanh `SheetSubToolbar.tsx` hiển thị cố định cho cả chương trống lẫn màn hình desktop.

---

## 2026-10-25: Refactor & UI/UX -- Novelcrafter Rich Manuscript Editor, 4-Tier Responsive Layout & Chat/Bilingual UI Audit (`P1` / `P2` / `P3`)

- **P1 — Zero-Dependency Rich Manuscript Editor (`src/lib/features/novelcrafter/{manuscriptMarkup,manuscriptDecorations,manuscriptHistory,manuscriptTypography,selectionBubblePlacement,quoteScrollPositioning,codexMatcher}.ts`, `src/app/features/novelcrafter/{utils/manuscriptDomOffsets,utils/manuscriptSheetClasses,hooks/useManuscriptEditor,hooks/useManuscriptTypography,hooks/useChapterEditorController,components/ChapterManuscriptEditor,components/ManuscriptTypographyMenu,components/CodexEntityPreview,components/ChapterSelectionToolbar,components/SheetSubToolbar,components/ChapterEditorWorkspace}.ts(x)`)**:
  - Thay thế hoàn toàn `<textarea>` thuần trong `ChapterEditorWorkspace.tsx` bằng trình soạn thảo bản thảo `contentEditable="plaintext-only"` không phụ thuộc thư viện ngoài (`ChapterManuscriptEditor.tsx` + `useManuscriptEditor.ts` + `manuscriptDomOffsets.ts`), bảo toàn bất biến `1:1` chỉ số ký tự giữa chuỗi Markdown gốc và các nút văn bản DOM (kể cả tiếng Việt Telex/VNI, CJK IME composition, và emoji surrogate pairs).
  - Hỗ trợ định dạng trực tiếp trong dòng chữ (`H1`, `H2`, **in đậm**, _in nghiêng_, ~~gạch ngang~~, ngắt cảnh `***`, danh sách), bộ chọn kiểu chữ & trang giấy (`ManuscriptTypographyMenu.tsx`: `serif`/`sans`/`mono`, cỡ chữ `sm`–`xl`, giãn dòng, thụt lề dòng đầu đoạn văn lưu trong `localStorage`), và ngăn xếp Undo/Redo độc lập có gộp phím gõ (`manuscriptHistory.ts`).
  - Triển khai bộ cắt đoạn trang trí nguyên tử không lồng nhau (`manuscriptDecorations.ts`): gạch chân màu hổ phách `<mark data-feedback-id>` cho câu trích dẫn nhận xét mở (click nhảy tới thẻ nhận xét bên lề), tô sáng thực thể `<span data-codex-id>` cho nhân vật/thế giới trong Story Bible (`findCodexMentionRanges` + popover `CodexEntityPreview.tsx`), và giữ vùng chọn `.nc-selection` khi người dùng chuyển tiêu điểm sang menu AI hoặc ô nhập lệnh.
  - Nâng cấp thanh công cụ nổi theo vùng chọn (`ChapterSelectionToolbar.tsx` + `selectionBubblePlacement.ts`) với menu Rewrite 6 chế độ, Describe, Expand, Feedback, và ô nhập Quick Edit `Ctrl+K` ngay tại chỗ; định vị cuộn thẳng tới phần tử DOM `[data-feedback-id]` qua `getBoundingClientRect()` (xóa bỏ hoàn toàn cơ chế đo gương tạm `measureCaretOffsetTop` và `useAutoResizeTextarea.ts`).
- **P2 — Novelcrafter 4-Tier Responsive Layout (`src/lib/features/novelcrafter/studioLayout.ts`, `src/app/features/novelcrafter/{hooks/useDockedPanes,components/NovelcrafterStudioApp,components/ChapterAiToolbar,components/ChapterEmptyStateActions,components/NovelcrafterTopBar,components/NovelcrafterLeftNavigator,components/NovelcrafterHistoryPane,components/ChapterFeedbackGutter}.ts(x)`, `src/app/features/layout/components/HeaderBar.tsx`, `src/app/features/sidebar/components/Sidebar.tsx`)**:
  - Tự động thu gọn Sidebar chính khi vào `/novelcrafter` và ẩn `HeaderBar` toàn cục trên desktop (`hideOnDesktop`); đưa `ChapterAiToolbar` lên toàn chiều rộng phía trên các cột (`flex-nowrap` kèm `DropdownMenu` gom nút tràn trên màn hình nhỏ).
  - Bổ sung `maxDockedSidePanes` (`0` ở `<1180px`, `1` ở `1180–1535px`, `2` ở `1536–1919px`, `3` ở `>=1920px`) và `useDockedPanes` tự động đóng bảng cũ theo thứ tự LRU để trang giấy bản thảo luôn đạt độ rộng tối ưu và căn giữa (`mx-auto`); tự động đóng ngăn `Scenes` khi chương đã có nội dung và thu gọn `ChapterEmptyStateActions` thành 1 hàng chip; khắc phục lỗi cắt chữ tiêu đề truyện trên mobile và lỗi nút đóng `✕` của `Sheet` đè lên nút header (`isInSheet` -> `pr-10`).
- **P3 — Chat Layout, UI Token & Bilingual/A11y Audit (`src/app/features/chat/components/{ChatApp,ChatMessagesArea,ChatConversationView,ChatBubble,ChatDeepResearch,ChatControls,InputForm,TokenBadge}.tsx`, `src/app/features/layout/components/FloatingMenuTrigger.tsx`, `src/app/features/personas/components/PersonaQuickSwitch.tsx`, `src/app/features/novelcrafter/components/{StoryBibleWorkspace,StoryBibleSectionCard,InlineStoryBibleSection}.tsx`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Mở rộng khung hiển thị tin nhắn và thanh điều khiển Chat (`max-w-3xl xl:max-w-4xl 2xl:max-w-5xl`, gỡ bỏ `lg:max-w-[90%]`); gom mảng `controls` và `ControlDivider` có điều kiện trong `ChatControls.tsx` (1 hàng trên desktop, cuộn ngang trên mobile); đưa `<textarea>` trong `InputForm.tsx` lên hàng riêng rộng 100% trên mobile (`order-first basis-full md:order-none md:basis-auto md:flex-1`).
  - Khắc phục lỗi nối chuỗi class `"undefined"` và chuyển `FloatingMenuTrigger` sang mép phải giữa màn hình (`top-[45dvh] right-[calc(0.5rem+var(--sar,0px))]`); sửa các class CSS token trong `TokenBadge.tsx` và `PersonaQuickSwitch.tsx` (kèm xử lý lỗi `toast.error` + `logger.error`); thêm skip link `#main-content`, liên kết `htmlFor`/`useId` trong `StoryBibleWorkspace`, phân cấp thẻ tiêu đề `h2`/`h3`, thay thế chuỗi `"Sudowrite"` hiển thị cho người dùng bằng `"Novelcrafter"`, bổ sung đầy đủ các khóa dịch song ngữ Việt/Anh và 11 file unit test co-located (`1625/1625` tests pass).

---

## 2026-10-24: Security & Governance -- Agent Harness Security Hardening (`P0` / `P1` / `P2`)

- **Token-Level Command Whitelist & Secret Path Guard (`.agents/scripts/{command-policy,guard-paths,code-freeze-guard}.js`, `.agents/hooks.json`, `.agents/scripts/run-claude.ps1`)**:
  - **P0-1 (Token Whitelist)**: Thay thế cơ chế blacklist ký tự (`SHELL_ESCAPE_HATCHES`) và regex `\S+` bằng trình phân tích token `command-policy.js` (`tokenizeSegment`, `isSafeUnquotedToken`, `evaluateCommand`), chặn hoàn toàn PowerShell grouping/subexpressions/scriptblocks/splatting (`(...)`, `$(...)`, `@(...)`, `{...}`), Bash process substitution (`<(...)`, `>(...)`), Unicode smart quotes (U+2018–U+201F), và tham số tiêm lệnh trong `run-claude.ps1 -Task`.
  - **P0-3 (Protected Harness & Infra Guard)**: Bổ sung `PROTECTED_INFRA_FILES` (`scripts/code-freeze-guard.js`, `.claude/settings.json`, `.claude/settings.local.json`, `.husky/install.mjs`, `next.config.ts`, `package-lock.json`, `.npmrc`, `AGENTS.md`, `CLAUDE.md`) và `PROTECTED_INFRA_PREFIXES` (`.claude/`, `.husky/`) cùng chuẩn hóa không phân biệt hoa thường (`normalizeForCompare`) trên NTFS.
  - **P1-5 (`.env*` Secret Protection)**: Chặn truy cập `.env*` qua đối số `git status|diff|log|show|blame` (bao gồm `<rev>:<path>`, `--no-index`, và ký tự glob `*?[]`), bổ sung kiểm tra `Grep` (`path` + `glob`) trong `decide()`, và thêm `view_file|read_file` vào matcher của `.agents/hooks.json`.
- **Plan Scope Guard, Always-On Rule Budget & Claude Code Surface (`.agents/scripts/plan-scope.js`, `.agents/rules/{00-core,02-quality,05-plan-review}.md`, `CLAUDE.md`, `.claude/settings.json`, `.claude/settings.local.json`, `.claude/skills/vikini-*/SKILL.md`, `.gitignore`)**:
  - **P1-7 (Plan Scope Guard)**: Trích xuất `extractDeclaredFiles`, `getActiveApprovedPlans`, `getApprovedPlanScope` trong `plan-scope.js` để khi plan đạt `Approved`, hệ thống chỉ tự động mở khóa đúng các file được khai báo `[NEW]`/`[MODIFY]`/`[DELETE]` trong `## Technical Plan` và trả `ask` cho mọi file ngoài phạm vi.
  - **P0-4 (TC-08 Character Budget Fix)**: Chuyển các bảng markdown bị Prettier pad khoảng trắng trong `.agents/rules/02-quality.md` sang danh sách bullet, đưa tổng ký tự 3 tệp `always_on` xuống `< 15,000` ký tự (dưới ngưỡng `< 18,000` của `TC-08`) đồng thời bảo toàn đầy đủ 15 mục bắt buộc trong Normative Preservation Matrix (M5).
  - **P1-6 (Claude Code Governance Surface)**: Thêm `CLAUDE.md` nạp `@AGENTS.md`, `@.agents/rules/00-core.md`, `@.agents/rules/05-plan-review.md`; thêm `.claude/settings.json` gắn `PreToolUse` hook với `"onFailure": "block"` và deny list cho `.env*` / git mutating; dọn dẹp `.claude/settings.local.json`; thêm 4 stub skill `.claude/skills/vikini-{debug,audit,investigate,simplify}/SKILL.md`.
  - **P2 (Fail-Closed Exit Code 2, Fast-Track `.tsx` Hardening, `$PSScriptRoot` & Docs Sync)**: Bổ sung `runHook` + `installCrashHandlers` thoát mã `2` khi có lỗi nội bộ; mở rộng `FAST_TRACK_FORBIDDEN_CONTENT_TSX` chặn các API mạng/storage/eval trên `.tsx`; cố định `$repoRoot` từ `$PSScriptRoot` kèm `Push-Location`/`Pop-Location` trong `run-claude.ps1`; cập nhật đường dẫn trong `streaming-patterns/SKILL.md` và `mental-simulation.md`; thêm 3 file test co-located mới (`guard-paths.test.ts`, `plan-scope.test.ts`, `command-policy.test.ts` — `151/151` tests pass).

---

## 2026-10-24: Bugfix -- Khắc Phục 8 Lỗi Novelcrafter Studio & Bảo Toàn `thoughtSignatures` Trong Chat (`B1`–`B8`)

- **Novelcrafter Prompt Builder, XML Escaping & System Context (`src/lib/features/novelcrafter/{promptBuilder,featureDirectives,storyBibleSerializer,pruneStoryBibleForStream,feedbackParser}.ts`)**:
  - **B1 (Rough Draft Synopsis/Outline Dependencies)**: Bổ sung tham số `writeMode` vào `selectStoryBibleDependencies` và `pruneStoryBibleForStream` (`needsBraindumpForStream`), gửi đầy đủ `<synopsis>` (kèm fallback `<synopsis fallback="braindump">` khi synopsis trống) và `<outline>` cho chế độ `writeMode: "first_draft_rough"`.
  - **B2 (Empty Chapter Write Continuity)**: Mở rộng điều kiện `<previous_chapter_continuity>` trong `buildNovelcrafterUserPrompt` cho cả trường hợp viết chương mới còn trống (`feature === "write" && !chapterProse?.trim()`), cắt cửa sổ `MAX_PREVIOUS_CHAPTER_TAIL_CHARS` (`2,000` ký tự) trước khi escape XML.
  - **B3 (Boundary XML Escaping & Feedback Entity Decoding)**: Giữ nguyên văn dữ liệu thô tại `serializeStoryBibleWithStructuredCards` để không làm hỏng file xuất bản thảo (`manuscriptExporter.ts`), áp dụng `escapeXmlPromptText` một lần duy nhất tại toàn bộ ranh giới ghép thẻ XML trong `promptBuilder.ts` (`xmlNode`) và `featureDirectives.ts` kèm chỉ dẫn có điều kiện `XML_ESCAPE_NOTICE`, và giải mã thực thể XML bằng `unescapeXmlPromptText` trong `parseFeedbackItems`.
  - **B4 (Remove `<studio_context>`)**: Xóa bỏ khối `NOVELCRAFTER_STUDIO_CONTEXT_BLOCK` (`<studio_context>...</studio_context>`) khỏi `buildNovelcrafterSystemInstruction`.
- **Strata Local Provider Routing, Feedback Reply Limit & SSE Cutoff Handling (`src/lib/features/novelcrafter/{novelcrafterStrataProvider.server,novelcrafterStreamRunner.server,types,streamTargetGuard}.ts`, `src/app/api/novelcrafter/stream/route.ts`, `src/app/features/novelcrafter/{utils/novelcrafterSseParser.ts,hooks/useNovelcrafterStream.ts,components/NovelcrafterStudioApp.tsx,components/ChapterEditorWorkspace.tsx,components/ChapterFeedbackGutter.tsx}`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - **B5 (Strata Local Model Support)**: Tạo `novelcrafterStrataProvider.server.ts` (`streamStrataProvider` với quản lý hàng đợi FIFO `release()` trong `finally`, `fitStrataPrompt` 32K, `NOVELCRAFTER_STRATA_THINKING_LEVEL = "low"`, `NOVELCRAFTER_STRATA_SAMPLING = { mode: "creative" }`, và ánh xạ lỗi kết nối sang `StrataOfflineError`), trích xuất `consumeOpenAICompatibleChunks` và nối nhánh `providerId === "local"` trong `novelcrafterStreamRunner.server.ts`, đồng thời kiểm tra `getStrataAdmission()` trước khi giữ chỗ quota tại `POST /api/novelcrafter/stream`.
  - **B6 (Feedback Reply 400 Defense)**: Nâng trần `MAX_CUSTOM_INSTRUCTION_CHARS` lên `15,000` trong `NovelcrafterStreamRequestSchema`, bổ sung helper `buildFeedbackReplyInstruction` cắt an toàn `comment` + `replyText`, và gắn `maxLength={FIELD_MAX_LENGTHS.feedbackReply}` (`2,000`) cho ô nhập phản hồi trong `ChapterFeedbackGutter.tsx`.
  - **B7 (SSE Stream Cutoff without `done` Event)**: Trích xuất `readNovelcrafterSseStream` (flush cả frame cuối chưa có `\n\n`) và `resolveStreamCloseOutcome` (`finishReason: "length"`, `closedWithoutDone: true`), giữ lại phần văn bản đã stream và hiển thị cảnh báo song ngữ `novelcrafterStreamCutoffWarning` khi luồng SSE đóng đột ngột không có sự kiện `done`.
  - _Ghi chú nợ kỹ thuật (Tech Debt)_: Các file hiện hữu `promptBuilder.ts`, `novelcrafterStreamRunner.server.ts`, và `useNovelcrafterStream.ts` đã vượt ngưỡng khuyến nghị 350–400 dòng từ trước; trong phạm vi sửa lỗi này đã trích xuất logic mới sang `novelcrafterStrataProvider.server.ts` và `novelcrafterSseParser.ts` để giảm dòng ròng và ghi nhận tách module nhỏ hơn ở đợt refactor tiếp theo.
- **Chat Multi-Turn `thoughtSignatures` Preservation (`src/app/api/chat-stream/{chatStreamHelpers,contextBuilder}.ts`)**:
  - **B8**: Bổ sung kiểu `ContextMessage` và hàm `extractThoughtSignatures(meta)` lọc an toàn dữ liệu JSONB để truyền `thoughtSignatures` / `thoughtSignature` của các lượt `assistant` trước đó vào `mapMessages`, đảm bảo Gemini 3 và Gemini 4 Argon nhận đầy đủ chữ ký suy luận qua nhiều lượt hội thoại.

---

## 2026-10-24: Governance -- Hardening Mode 4 /blast-radius (`vikini-investigate`)

- **Blast-Radius & Claude CLI (`.agents/skills/vikini-investigate/SKILL.md`, `.agents/scripts/run-claude.ps1`, `docs/lessons-learned.md`)**:
  - Bổ sung 5 bước (A–E: dynamic import, DI/interface, transitive 3 tầng, disambiguation/alias, mocked tests) cùng 2 cột `Tầng (1/2/3)` và `Cách tham chiếu` vào Mode 4 `/blast-radius`; thêm `Escape-NativeArg` trong `run-claude.ps1` cho PowerShell 5.1.

---

## 2026-10-24: Feature -- Tích Hợp Local LLM (Strata Engine - 32K Context, Story Sampling & FIFO Queue)

- **Strata Core & Queue Infrastructure (`src/lib/utils/constants.ts`, `src/lib/core/{strataConfig,strataClient,strataQueue,modelRegistry}.ts`, `env.local.example`)**:
  - Đăng ký mô hình cục bộ `Orcarouter-qwen3.8-flash-next-uncensored-iq3` (`id: "strata-local"`, `providerId: "local"`, `category: "local"`, `tokenLimit: 32768`, `maxOutputTokens: 16384`) trong nhóm riêng **Local Models** (`PROVIDER_LABELS.local`), tắt tìm kiếm web (`modelSupportsWebSearch = false`).
  - Xây dựng `strataConfig.ts` (chốt chặn bảo mật SSRF chỉ cho phép loopback `127.0.0.1` / `localhost` / `::1`), `strataClient.ts` (OpenAI SDK singleton với `maxRetries: 0`, `checkStrataHealth` có bộ nhớ đệm 5s + in-flight dedupe, và `countStrataPromptTokens` truyền `output_config.effort` khớp Jinja template Qwen3.8), và `strataQueue.ts` (hàng đợi FIFO tuần tự `concurrency = 1`, `maxPending = 2`, kèm cổng kiểm tra `getStrataAdmission()` trước khi ghi DB).
- **Thinking Budget, Sampling Presets & 32K Anchor-Window Context Fitter (`src/lib/features/local-llm/{strataThinking,strataContextFit,errors}.ts`, `src/app/api/chat-stream/{validators,contextBuilder}.ts`)**:
  - Thiết lập bảng ngân sách suy luận `STRATA_THINKING_TABLE` (`off`: tắt thinking, `low`: 4K, `medium`: 8K, `high`: 12K) tuân thủ quy tắc dự trữ câu trả lời `#984` của Strata (`serve/server.py:5022-5029`).
  - Bổ sung 3 chế độ thông số sinh văn bản (`STRATA_SAMPLING_PRESETS`: `default` chuẩn Qwen, `creative` tối ưu viết truyện chống lặp từ/liệt kê, và `custom` có `sanitizeStrataSampling` ép miền hợp lệ cho `temperature`, `top_p`, `top_k`, `min_p`, `presence_penalty`) cùng schema kiểm tra `strataSamplingSchema`.
  - Triển khai `strataContextFit.ts` cắt tỉa lịch sử hội thoại theo điểm neo cố định (`fnv1aHash(id) % 4 === 0`) kết hợp `skipSlidingTrim: true` trong `contextBuilder.ts` để giữ nguyên tiền tố KV cache (`Prompt Reuse > 90%`) và loại bỏ hoàn toàn `<think>` khỏi lịch sử các lượt trước.
- **SSE Streaming Engine & Health Endpoint (`src/app/api/chat-stream/streaming/{strata-stream,strata-stream-reader,post-processing,types,utils,index}.ts`, `src/app/api/chat-stream/chatStreamCore.ts`, `src/app/api/local-llm/health/route.ts`)**:
  - Xây dựng `createStrataStream` và `consumeStrataChunks` tách biệt luồng `reasoning_content` (`event: thinking`) và `content` (`event: token`), điều tiết sự kiện `localPromptProgress` tối đa 1 lần/giây, tự động gắn `TIMEOUT_CONFIG.STRATA_LOCAL = 300,000ms` (5 phút) ưu tiên trước `STREAM_TIMEOUT_MS`, hủy kết nối upstream tức thì qua `AbortSignal`, và lưu `extraMeta.thinkingStats` vào cơ sở dữ liệu.
  - Bổ sung route `GET /api/local-llm/health` bảo vệ bởi `await auth()` + `UnauthorizedError`.
- **Chat UI Controls, Live Thinking Telemetry & Bilingual Support (`src/app/features/chat/components/{ModelSelector,ThinkingLevelSelector,LocalSamplingSettings,LocalLlmStatusDot,ChatControls,BubbleHelpers,ChatBubble,ChatConversationView,ChatMessagesArea,StreamErrorBanner}.tsx`, `src/app/features/chat/components/hooks/{useThinkingLevel,useThinkingStats,useStrataSampling,useChatStreamController}.ts`, `src/app/features/chat/hooks/{useLocalLlmHealth,useConversation}.ts`, `src/lib/features/chat/thinkingStats.ts`, `src/lib/utils/translations/{vi,en}.ts`)**:
  - Thêm mục **Local Models** kèm đèn báo trạng thái `LocalLlmStatusDot` trong `ModelSelector.tsx` (tự động ẩn khi `STRATA_ENABLED=false` và khóa chọn khi server offline).
  - Thêm nút & popover **Thông số sinh văn bản (`LocalSamplingSettings.tsx`)** cạnh nút mức độ suy nghĩ trên thanh công cụ chat khi chọn model local; hiển thị tiến độ nạp prompt / vị trí hàng đợi trong `TypingDots` và số token + thời gian suy nghĩ trực tiếp trong `ThinkingBlock`; bổ sung 29 khóa dịch song ngữ Việt/Anh và 15 file unit test (`94/94` tests pass).

---

## 2026-10-24: Refactor -- Đồng Bộ Định Danh Lưu Trữ Tin Nhắn Trong Chat Stream (`insertUserMessage` & `upsertAssistantMessage`)

- **Chat Stream Message Persistence Naming (`src/app/api/chat-stream/chatStreamCore.ts`, `src/app/api/chat-stream/streaming/{types,post-processing,gemini-stream,openai-stream,deepseek-stream,anthropic-stream}.ts`)**:
  - Đổi tên import `saveMessage` thành alias `insertUserMessage` tại `chatStreamCore.ts` để phản ánh rõ hành vi `INSERT` một chiều cho tin nhắn của User (không gắn `clientMessageId` của Assistant).
  - Đổi tên hàm `saveMessageCompat` và thuộc tính `ChatStreamParams.saveMessage` thành `upsertAssistantMessage` xuyên suốt `chatStreamCore.ts`, `types.ts`, `post-processing.ts` và 4 provider stream engines (`gemini-stream.ts`, `openai-stream.ts`, `deepseek-stream.ts`, `anthropic-stream.ts`).
- **Co-Located Stream Unit Tests (`src/app/api/chat-stream/streaming/{gemini-stream,openai-stream,deepseek-stream,anthropic-stream,post-processing}.test.ts`)**:
  - Đồng bộ thuộc tính mock sang `upsertAssistantMessage` theo Test Contract (Loại C — Approved Spec Change), bảo toàn 100% số lượng `expect()` và độ chặt của matcher.

---

## 2026-10-19: Governance -- Remake Hệ Thống Governance 2.0 (Rules, Subagents, Hooks & Skills)

- **Workflows-to-Skills Migration (`.agents/skills/vikini-debug/SKILL.md`, `.agents/skills/vikini-audit/SKILL.md`, `.gitignore`, `scripts/verify-docs.mjs`)**:
  - Di trú toàn bộ 3 file trong `.agents/workflows/` (`debug.md`, `post-fix.md`, `audit.md` — ngừng hỗ trợ từ Antigravity v2.19+) sang 2 skill tự động kích hoạt `.agents/skills/vikini-debug/SKILL.md` (hợp nhất `/debug` 5 pha + 3-Strike Circuit Breaker và `/post-fix` 5 bước) và `.agents/skills/vikini-audit/SKILL.md` (`/audit`).
  - Xóa thư mục `.agents/workflows/`, cập nhật `.gitignore`, và nâng cấp `scripts/verify-docs.mjs` chặn hồi quy `.agents/workflows/`.
- **Subagents Schema Standardization & Deduplication (`.agents/agents/{planner,reviewer,qa}/agent.md`, `.agents/agents/reviewer/{allowlist,evidence-bar}.md`)**:
  - Chuẩn hóa YAML frontmatter của `@planner`, `@reviewer`, `@qa` sang `model: pro` và xóa trường `role:` thừa; xóa `claude-4.6-opus` khỏi `@qa` và cập nhật cơ chế runtime model (`claude-opus-5-5` / `gemini-4-argon`).
  - Loại bỏ việc tự đọc lại chính `agent.md` ở Bước 0 của `@planner` và `@reviewer`, xóa `write_to_file` khỏi `@reviewer` (chỉ dùng `replace_file_content`/`edit_file`), tinh gọn `reviewer/agent.md` xuống `< 7,500 chars`, và đồng bộ `allowlist.md` / `evidence-bar.md` với `READ_ONLY_COMMANDS`.
- **Progressive Disclosure Rules & Context Budget Optimization (`.agents/rules/00-core.md`..`05-plan-review.md`)**:
  - Chuyển `01-coding.md` và `03-ui.md` sang `trigger: glob` (`*.ext, **/*.ext`), tích hợp `Core Coding & Testing Invariants` và phân tách `BANNED Mutating Git Commands` vs `ALLOWED Read-Only Git Inspection` trong `00-core.md`.
  - Tinh giản `02-quality.md` và `05-plan-review.md` theo Ma trận bảo toàn quy chuẩn 15 mục, giảm tổng dung lượng `always_on` xuống `< 18,000 chars` (~4,000 tokens/turn).
- **4-Layer Security Hardening for `run-claude.ps1` & `code-freeze-guard.js` (`.agents/hooks.json`, `.agents/scripts/run-claude.ps1`, `.agents/scripts/code-freeze-guard.js`, `.agents/scripts/code-freeze-guard.test.ts`)**:
  - Xóa bỏ `--dangerously-skip-permissions` trong `run-claude.ps1`; triển khai 4 lớp bảo vệ với `--permission-mode dontAsk`, `--settings` gắn `code-freeze-guard.js` làm `PreToolUse` hook (`"onFailure": "block"`), `--allowedTools` (`Edit(docs/plans/*.md)` và danh sách lệnh Bash read-only có dấu cách trước `*`), `--disallowedTools` (chặn `Write` cho reviewer, chặn `Read(.env*)`, `Edit(src/**)`, gọi đệ quy CLI, `git difftool`, cờ config/output và git mutating), kèm kiểm tra `IsPathRooted` cho `-ArtifactFile` (`exit 43`).
  - Nâng cấp `code-freeze-guard.js`: xóa bỏ hoàn toàn nhánh legacy `.agents/.plan-approved` để `docs/plans/*.md` làm Single Source of Truth duy nhất; bổ sung `evaluateLatestDateGroupPlans` (sắp xếp theo tiền tố `YYYY-MM-DD`, lọc bỏ ngày tương lai `> UTC today + 1 day`, khóa fail-safe khi có kế hoạch cùng ngày chưa duyệt, đóng băng khi `Status: Completed`), `isSelfForgedPlanWrite` (Single-Step Pre-Approved Plan Guard), `.md`-only guard trên toàn bộ `docs/**`, Read Guard cho `.env*`, và `formatHookOutput` chuẩn hóa giao thức `PreToolUse` (trả `null` / exit `0` không stdout khi `allow`, trả `"deny"` dưới `dontAsk` khi chặn).
- **Documentation Sync & Changelog Archival (`.agents/README.md`, `.agents/skills/**`, `docs/CHANGELOG.md`, `docs/archive/CHANGELOG-legacy.md`)\*\*:
  - Sửa toàn bộ đường dẫn thiếu `src/` trong `.agents/skills/` và `04-bilingual.md`, đồng bộ mô tả xác thực API route (`await auth()` + `UnauthorizedError` và `requireUser()`), và lưu trữ 32 mục changelog cũ (`<= 2026-10-15`) sang `docs/archive/CHANGELOG-legacy.md` (đạt `PASS 5/5` trên `scripts/verify-docs.mjs`).

---

## 2026-10-19: Maintenance -- Vitest 4.1.12 & add-model SKILL.md

- **Vitest 4.1.12 Upgrade (`package.json`, `package-lock.json`)**:
  - Nâng cấp đồng thời 3 gói devDependencies trực tiếp (`vitest`, `@vitest/coverage-v8`, `@vitest/ui`) từ `^4.1.11` lên `^4.1.12` và tái sinh `package-lock.json` để toàn bộ 10 node (`vitest` và 9 gói `@vitest/*`) resolve về `4.1.12`.
  - Ghi nhận trung thực: lỗ hổng `CVE-2026-84373` (`GHSA-82fw-gwwq-j7x9`, path traversal trong `@vitest/mocker`) đã được vá từ bản `4.1.11` (`npm audit` có 0 cảnh báo cho `vitest`/`@vitest/*` cả trước và sau nâng cấp); bản `4.1.12` bổ sung hardening cho manual/redirect mocks (`vitest` PR #11580) và nâng sàn semver trong `package.json`.
- **Standardize `add-model` Skill (`.agents/skills/add-model/SKILL.md`, `.agents/skills/README.md`, `.gitignore`)**:
  - Di chuyển `.agents/skills/add-model.md` sang cấu trúc thư mục `.agents/skills/add-model/SKILL.md` với YAML frontmatter chuẩn (`name: add-model`, `description: "MANDATORY when..."`) và giữ nguyên văn nội dung hướng dẫn, đồng bộ 8/8 skill nội bộ Vikini sang cấu trúc thư mục có trigger tự động.
  - Cập nhật whitelist trong `.gitignore` từ `!.agents/skills/add-model.md` sang `!.agents/skills/add-model/`, cập nhật 2 liên kết định tuyến tại `.agents/skills/README.md`, và xóa file cũ `.agents/skills/add-model.md`.

---

## 2026-10-19: Governance -- Swap Planner & Reviewer Execution Channels (Dual-Planner Claude CLI Primary + Dual-Reviewer @reviewer Primary)

- **Dual-Planner Architecture (`.agents/scripts/claude-planner-prompt.md`, `.agents/scripts/run-claude.ps1`, `.agents/agents/planner/agent.md`)**:
  - Thiết lập **Claude Code CLI** làm **Primary Technical Planner** (`.agents/scripts/run-claude.ps1 -Role planner`) nạp prompt template mới `.agents/scripts/claude-planner-prompt.md` chứa đầy đủ 10 mục bắt buộc, 8 nguyên lý `pstack`, Tech Stack bất biến của Vikini, quy tắc Online Grounding 2026, và quy trình _In-Place Plan Updating_ cho Revision Loop.
  - Cấu hình **Subagent `@planner`** (`gemini-4-argon` max thinking) làm **Fallback Technical Planner** tự động kích hoạt khi Claude Code CLI hết quota Claude Pro (`exit code 42` / `[CLAUDE_PRO_QUOTA_EXCEEDED]`) hoặc lỗi kết nối (`exit code 40/41`).
  - Nâng cấp `.agents/scripts/run-claude.ps1` hỗ trợ đa chế độ `-Role planner|reviewer` (alias `-Mode`, hỗ trợ `plan|review`), `-Task` (alias `-Prompt`), `-PlanFile`, `-ArtifactFile`; bổ sung hàm `Normalize-PlanPath` xử lý an toàn đường dẫn file kế hoạch mới chưa tồn tại trên đĩa và chặn đường dẫn ngoài `docs/plans/*.md`; phân tách `--allowedTools` theo nguyên tắc Least Privilege (`Write,Edit` cho `planner`, chỉ `Edit` cho `reviewer`); tự động đồng bộ sang `-ArtifactFile`.
- **Dual-Reviewer Architecture Đảo Chiều (`.agents/agents/reviewer/agent.md`, `.agents/scripts/claude-reviewer-prompt.md`, `.agents/rules/05-plan-review.md`)**:
  - Thiết lập **Subagent `@reviewer`** (`gemini-4-argon` max thinking) làm **Primary Lead Architecture Reviewer**; bổ sung công cụ `write_to_file` và `replace_file_content` vào YAML frontmatter kèm ràng buộc **Audit-Only Write Scope** (chỉ được phép append `### Audit Run [X+1]` vào `## Audit History`, cập nhật dòng `- **Status**: Approved` / `Changes Requested` ở phần Header, và ghi thẻ `[PLAN_APPROVED]` ở dòng cuối cùng của file kế hoạch tại `docs/plans/*.md` cùng `implementation_plan.md`).
  - Cập nhật **Claude Code CLI** (`.agents/scripts/run-claude.ps1 -Role reviewer` + `.agents/scripts/claude-reviewer-prompt.md`) làm **Fallback Reviewer** đồng bộ đủ 7 hạng mục Plan Completeness Gate, mục _Các Tấn Công Đã Thử_ và quy tắc cập nhật `- **Status**:` ở Header.
- **Code Freeze Guard & Governance Docs Sync (`.agents/scripts/code-freeze-guard.js`, `.agents/scripts/code-freeze-guard.test.ts`, `.agents/rules/00-core.md`, `.agents/rules/01-coding.md`, `.agents/rules/02-quality.md`, `.agents/README.md`, `docs/architecture.md`, `docs/plans/README.md`)**:
  - Mở rộng regex `READ_ONLY_COMMANDS` trong `.agents/scripts/code-freeze-guard.js` hỗ trợ cờ `-NoProfile` và đường dẫn bọc ngoặc kép cho `run-claude.ps1`; bổ sung 8 unit tests mới (`SW-G1..SW-G8`, nâng tổng số lên 92/92 tests pass) trong `.agents/scripts/code-freeze-guard.test.ts`.
  - Đồng bộ hóa toàn bộ tài liệu Governance và Living Docs, tuân thủ nghiêm ngặt trần ký tự Governance (`.agents/rules/*.md <= 12,000` ký tự, `.agents/agents/*/agent.md <= 10,000` ký tự).

---

## 2026-10-19: Governance -- Vikini Skills Standardization (SKILL.md), pstack/fstack/AAS Curation & Fast-Track Mode

- **Foreign Skills Cleanup (`.agents/skills/`, `.claude/skills/`, `skills-lock.json`, `.gitignore`)**:
  - Gỡ bỏ 3 bộ skill bên thứ ba gây xung đột và tốn context (`redesign-existing-projects`, `design-taste-frontend`, `ux-ui-agent-skills`), xóa 2 NTFS junction tương ứng trong `.claude/skills/` và 2 entry trong `skills-lock.json`.
  - Cập nhật `.gitignore` sang `.agents/skills/*` kèm danh sách whitelist `!` để git theo dõi chính thức các skill do Vikini sở hữu.
- **Vikini Internal Skills Standardization (`.agents/skills/<name>/SKILL.md`, `.agents/skills/README.md`)**:
  - Chuẩn hóa 5 skill kỹ thuật cốt lõi (`api-patterns`, `streaming-patterns`, `database-migration`, `add-feature`, `add-translation`) sang định dạng thư mục `.agents/skills/<name>/SKILL.md` với YAML frontmatter `name` và `description` dạng trigger bắt buộc (`MANDATORY when...`).
  - Cập nhật toàn bộ đường dẫn tham chiếu trong `.agents/rules/`, `.agents/workflows/audit.md`, `.agents/agents/reviewer/mental-simulation.md`, `.agents/skills/add-model.md`, và bảng định tuyến tại `.agents/skills/README.md`.
- **New Curated Workflow Skills (`.agents/skills/vikini-investigate/SKILL.md`, `.agents/skills/vikini-simplify/SKILL.md`)**:
  - Bổ sung skill read-only `vikini-investigate` với 4 chế độ điều tra kiến trúc (`/how`, `/why`, `/recall`, `/blast-radius`) và skill rút gọn mã nguồn giữ nguyên hành vi `vikini-simplify` (`<= 150` dòng/file).
- **4-Tier Skill Enforcement & Engineering Discipline (`.agents/rules/00-core.md`, `.agents/rules/02-quality.md`, `.agents/rules/03-ui.md`, `.agents/agents/planner/agent.md`, `.agents/agents/reviewer/agent.md`, `.agents/scripts/claude-reviewer-prompt.md`)**:
  - Thiết lập cơ chế **Skill Precedence Hierarchy (`Vikini-First, Superpowers-Complementary`)** trong `02-quality.md`, quy tắc **Token Efficiency (`tokenleak` discipline)** trong `00-core.md`, và **4 UI States (`Loading`, `Empty`, `Error`, `Success`)** trong `03-ui.md`.
  - Bổ sung các mục bắt buộc `Out of Scope`, `Skills Loaded & Applied`, `Caller-First Design Sketch`, và `8 Nguyên Lý Kỹ Thuật Cốt Lõi (pstack)` vào `@planner`, đồng thời tích hợp cổng kiểm tra tương ứng vào `@reviewer` và `claude-reviewer-prompt.md`.
- **Fast-Track Mode for Micro-UI Edits (`.agents/rules/05-plan-review.md`, `.agents/scripts/code-freeze-guard.js`, `.agents/scripts/code-freeze-guard.test.ts`)**:
  - Hỗ trợ **Fast-Track Mode (§1.1)**: cho phép `replace_file_content` `<= 40` dòng trên bề mặt UI/translation/styling (`src/lib/utils/translations/{vi,en}.ts`, `src/app/styles/**/*.css`, `src/app/**/*.tsx` trừ `api/`, `src/components/**/*.tsx`) khi chưa có `[PLAN_APPROVED]`, đặt sau toàn bộ các chốt chặn Scoped Protection và chặn nội dung nhạy cảm (`"use server"`, `process.env`, `*.server`).
  - Bổ sung bộ unit test đầy đủ (`countLines`, `isFastTrackEligible`, `decide — Fast-Track Mode`, các case `FT-C1..C4`, `FT-H1..H7`, `FT-N1..N18`, `FT-R1..R3`) trong `.agents/scripts/code-freeze-guard.test.ts`.

---

## 2026-10-18: Feature & UX Upgrade -- Novelcrafter Studio Phase 3: Codex Alias Auto-Matching, Rolling Chapter Summary (<story_so_far>), Chapter Snapshots with Word-Level Diff, Inline Selection Action Bar & Manuscript Export (.md / .txt)

- **Codex Alias & Context Auto-Matching (`src/lib/features/novelcrafter/codexMatcher.ts`, `src/lib/features/novelcrafter/storyBibleSerializer.ts`, `src/lib/features/novelcrafter/pruneStoryBibleForStream.ts`, `src/app/features/novelcrafter/components/StoryBibleStructuredCards.tsx`)**:
  - Hỗ trợ `aliases` (tối đa 10 biệt danh/thẻ) và cờ `alwaysInclude` trên `StoryBibleCharacterCard` và `StoryBibleWorldElement`.
  - Xây dựng bộ khớp ngữ cảnh thông minh `codexMatcher.ts` hỗ trợ ranh giới từ Unicode tiếng Việt (`(?<![\p{L}\p{N}_])...(?![\p{L}\p{N}_])` với cờ `iu`) và CJK fallback, tự động chỉ đưa các thẻ Codex xuất hiện trong chương hiện tại (hoặc được ghim `alwaysInclude: true`) vào prompt AI để tiết kiệm token context.
  - Bổ sung hàm `escapeXmlPromptText` bảo vệ toàn bộ trường văn bản người dùng trước khi nhúng vào các khối XML trong `promptBuilder.ts`.
- **Rolling Chapter Summary & Multi-Chapter Memory (`src/lib/features/novelcrafter/types.ts`, `src/lib/features/novelcrafter/featureDirectives.ts`, `src/lib/features/novelcrafter/promptBuilder.ts`, `src/lib/features/novelcrafter/streamTargetGuard.ts`, `src/app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx`)**:
  - Bổ sung trường `chapter.summary` (`MAX_CHAPTER_SUMMARY_CHARS = 4,000`) và đích stream trực tiếp `bibleTarget: "chapter_summary"` với nút **"Tóm tắt chương bằng AI"** ngay trong `ChapterDraftBeatsCard.tsx`.
  - Tự động tổng hợp tóm tắt của các chương trước (`buildPreviousChapterSummariesText`, giới hạn `MAX_STORY_SO_FAR_CHARS = 6,000`) và bơm vào khối `<story_so_far>` bên trong `<chapter_context>` cho các tác vụ `write`, `rewrite`, `expand`, `feedback`, `brainstorm` và `bible (scenes/draft)`.
- **Chapter Snapshots & Word-Level Diff Viewer (`src/lib/features/novelcrafter/draftStorage.ts`, `src/lib/features/novelcrafter/feedbackParser.ts`, `src/app/features/novelcrafter/hooks/useNovelcrafterStateMutators.ts`, `src/app/features/novelcrafter/components/ChapterSnapshotsModal.tsx`, `src/app/features/novelcrafter/components/SheetSubToolbar.tsx`)**:
  - Hỗ trợ lưu tối đa 5 phiên bản Snapshot (`MAX_CHAPTER_SNAPSHOTS = 5`) cho mỗi chương với cơ chế chống trùng lặp nội dung, tự động sao lưu trước khi khôi phục, và **Tier 2 Payload Budget Trimming** trong `enforceStatePayloadBudget` (tự động cắt giảm các snapshot cũ nhất nếu tổng dung lượng vượt ngân sách 1.8MB mà không chạm vào văn xuôi chính).
  - Nâng cấp `computeWordDiff` với bước cắt tiền tố và hậu tố chung $O(N)$ trước khi chạy LCS DP, giúp so sánh tức thì các chương dài trong `ChapterSnapshotsModal.tsx`.
- **Inline Selection Action Bar (`src/app/features/novelcrafter/components/ChapterSelectionToolbar.tsx`, `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx`)**:
  - Hiển thị thanh công cụ nổi 1-click ngay khi bôi đen văn bản trong chương (`Rephrase`, `Show, Don't Tell`, `Shorter`, `Expand`, `Describe`, `Line Edit Feedback`, `Quick Edit Ctrl+K`).
- **Manuscript Export (`src/lib/features/novelcrafter/manuscriptExporter.ts`, `src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`)**:
  - Hỗ trợ xuất toàn bộ bản thảo truyện ra file Markdown (`.md`) hoặc Plain Text (`.txt`) với tùy chọn đính kèm Hồ sơ Truyện (`includeStoryBible`) và Tóm tắt Chương (`includeChapterSummaries`).
- **Co-Located Unit Tests (TC-301..TC-308)**:
  - Tạo mới `codexMatcher.test.ts` và `manuscriptExporter.test.ts`, đồng thời mở rộng 7 bộ unit test hiện có (`storyBibleSerializer.test.ts`, `featureDirectives.test.ts`, `promptBuilder.test.ts`, `stateLimits.test.ts`, `draftStorage.test.ts`, `feedbackParser.test.ts`, `streamTargetGuard.test.ts`).

---

## 2026-10-17: Bug Fix & Hardening -- Novelcrafter Studio: Phase 1 & Phase 2 Comprehensive Audit Fixes, Stream Lifecycle Guard, Corrupted State Backup & Co-Located Test Suite

- **Stream Lifecycle, Pending Story Promotion & Refusal Card Guard (`src/lib/features/novelcrafter/streamRunRegistry.ts`, `src/app/features/novelcrafter/hooks/useNovelcrafterStream.ts`, `src/app/features/novelcrafter/hooks/useDirectStreamBridge.ts`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`, `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx`, `src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx`)**:
  - Sửa triệt để lỗi tự hủy stream (`abort()`) và kẹt `isStreaming = true` khi người dùng bấm công cụ AI lần đầu trên truyện mới (`selectedConversationId: null -> newStoryId`): khởi tạo `AbortController` và bật `isStreaming` trước khi `await ensureStoryConversation()`, bọc `try/catch/finally` với cờ `isPromotingStoryRef`, tách hàm thuần `shouldAbortStreamOnConversationChange` và tách riêng unmount cleanup effect.
  - Đồng bộ `selectedConversationId: story.validStoryId` cho `useDirectStreamBridge` trong `NovelcrafterStudioApp.tsx`.
  - Chặn tạo thẻ History rác khi mô hình phát văn bản từ chối (`isLikelyModelRefusalOutput` / `handledRefusal`) và hoãn hiển thị `toast.error` tới sau `onStreamTerminated` để tránh trùng lặp thông báo.
- **Feedback Stream Merge & Reply Preservation (`src/lib/features/novelcrafter/feedbackParser.ts`, `src/app/features/novelcrafter/hooks/useDirectStreamBridge.ts`, `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx`)**:
  - Bổ sung hàm thuần `mergeStreamedFeedbackItems` và cố định `feedbackBaseItemsRef` khi bắt đầu stream `feedback`, bảo toàn nguyên vẹn các thẻ `resolved` và thẻ `open` đã có `userReply`/`rating` qua từng frame `requestAnimationFrame`, đồng thời truyền `replyToFeedbackId` khi phản hồi nhận xét.
- **Serverless Quota Guard, Token-Only Quota Commit & Corrupted State Backup (`src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts`, `src/lib/features/novelcrafter/streamQuotaGuard.server.ts`, `src/lib/features/novelcrafter/storyPersistence.server.ts`, `src/lib/features/novelcrafter/draftStorage.ts`, `src/app/features/novelcrafter/hooks/useNovelcrafterCatalog.ts`, `src/app/features/novelcrafter/hooks/useNovelcrafterStory.ts`, `src/app/features/novelcrafter/hooks/useStoryPersistenceLifecycle.ts`, `src/app/features/novelcrafter/components/DestructiveSaveConfirmModal.tsx`)**:
  - Chỉ gọi `onFirstModelOutput()` khi phát ra `token` chunk thực sự (không trừ hạn ngạch nếu mô hình chỉ phát `thinking` rồi lỗi), và làm sạch thông báo lỗi SSE qua `sanitizeError(err, true)`.
  - Gia hạn TTL có điều kiện `redis.expire(key, INFLIGHT_TTL_SECONDS, "NX")` khi `inFlight > 1` và giải phóng bộ đếm nguyên tử bằng Lua script `DECR_AND_CLEANUP_LUA` qua `redis.eval`.
  - Khi giải mã `story_state` thất bại, ném `AppError("Story state is unreadable", 500, "STORY_STATE_CORRUPTED")` thay vì trả về state rỗng mặc định; cô lập state ở phía client (`resolveStoryLoadFailureState`), khóa autosave (`shouldBlockAutosaveForStory`) và khóa editor (`isLoadLocked`), phân biệt lỗi mạng/DB tạm thời với lỗi hỏng giải mã (`resolveLoadLockRecoveryAction`), bảo vệ owner sau `await` (`shouldApplyLoadLockRetryResult`), và lưu bản sao lưu dòng hỏng vào dòng `messages` riêng (`meta.novelcrafterType = "story_state_corrupted_backup"`) trước khi ghi đè.
- **Prompt Context Window, Structured Cards Rewrite, Parsers & UI/Bilingual Polish (`src/lib/features/novelcrafter/promptBuilder.ts`, `src/lib/features/novelcrafter/featureDirectives.ts`, `src/lib/features/novelcrafter/characterParser.ts`, `src/lib/features/novelcrafter/openingsParser.ts`, `src/lib/utils/translations/vi.ts`, `src/lib/utils/translations/en.ts`)**:
  - Giữ 25% đầu chương (`4,500` ký tự) + 75% cuối chương (`13,500` ký tự) trong `<preceding_prose>` khi chương vượt quá `18,000` ký tự.
  - Tích hợp `serializeStoryBibleWithStructuredCards` vào `buildBibleDirective` và nối `chapterExtraInstructions` vào đủ 5 sub-mode của `write`, `rewrite`, và 2 sub-mode của `expand`.
  - Sửa regex `characterParser.ts` bảo toàn tên có dấu gạch nối (`Spider-Man`, `Jean-Luc Picard`, `T-800`) và sửa `openingsParser.ts` hỗ trợ tiêu đề bọc dấu `**`.
  - Chuẩn hóa toàn bộ 9 vị trí `text-[10px]`/`text-[11px]`/`py-0.2` sang `text-xs`/`py-0.5` và cập nhật chuỗi dịch thuật từ 5 tính năng sang 6 tính năng.
- **Co-located Unit Tests**:
  - Tạo mới 6 file unit test (`characterParser.test.ts`, `openingsParser.test.ts`, `pruneStoryBibleForStream.test.ts`, `streamRunRegistry.test.ts`, `modelGuards.server.test.ts`, `novelcrafterStreamStore.test.ts`) và mở rộng 9 file unit test hiện có theo Test Contract TC-01..TC-10 (21/21 files, 97/97 tests trong phân hệ Novelcrafter pass 100%).

---

## 2026-10-16: Feature, UX & Architecture Upgrade -- Novelcrafter Studio: Expandable History Cards with Model Badges, Sudowrite UX Parity, Foldable/Mobile Responsive Layout & Data Integrity Hardening

- **Expandable History Cards & Model Provenance Badge (`src/app/features/novelcrafter/components/NovelcrafterHistoryCardItem.tsx`, `src/app/features/novelcrafter/components/NovelcrafterCardMetaBadges.tsx`, `src/app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx`, `src/lib/features/novelcrafter/modelDisplay.ts`, `src/lib/features/novelcrafter/openingsParser.ts`)**:
  - Bổ sung nút **`[Đọc toàn bộ / Thu gọn]`** (`aria-expanded`, `aria-controls`) kèm hiệu ứng mờ dần đáy (`bg-linear-to-t`) cho các thẻ AI History dài hơn `180px`. Khi bấm mở rộng, thẻ giãn toàn bộ chiều cao tự nhiên trong luồng flex (`space-y-3`), đẩy mượt các thẻ phía dưới xuống mà không dùng thanh cuộn lồng bên trong thẻ; khi thu gọn, thẻ trở về đúng trạng thái ban đầu. Hỗ trợ thêm nút **`[Mở rộng tất cả / Thu gọn tất cả]`** trên thanh tiêu đề cột History.
  - Bổ sung **Model Badge** (`NovelcrafterCardMetaBadges.tsx` + `resolveModelDisplayInfo`) hiển thị rõ tên mô hình AI đã sử dụng (Gemini 4 Argon, Claude Sonnet 4.6, DeepSeek, Grok,...) kèm màu sắc theo nhà cung cấp, tooltip hiển thị đường dẫn định tuyến thực tế (`routedModel` qua OpenRouter), và huy hiệu cảnh báo khi luồng dừng sớm (`finishReason: length | safety | error | aborted`).
  - Tự động loại bỏ nhãn cảnh báo cắt bớt (`stripCardTruncationNotice`) trước khi chèn (`Append`), thay thế (`Replace`), hoặc sao chép (`Copy`) văn bản vào chương truyện, đồng thời hỗ trợ tách riêng 3 phương án mở đầu (`parseThreeOpenings`) thành các nút chèn nhanh độc lập.
- **Sudowrite UX Parity: Sheet Sub-Toolbar, Empty-Chapter Quick Starters & Structured Story Bible Cards (`src/app/features/novelcrafter/components/SheetSubToolbar.tsx`, `src/app/features/novelcrafter/components/ChapterEmptyStateActions.tsx`, `src/app/features/novelcrafter/components/StoryBibleStructuredCards.tsx`, `src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx`, `src/lib/features/novelcrafter/storyBibleSerializer.ts`, `src/lib/features/novelcrafter/characterParser.ts`)**:
  - Bổ sung thanh định dạng đầu trang giấy **`SheetSubToolbar`** (In đậm, In nghiêng, Gạch ngang, Tiêu đề H1/H2, Danh sách, Phân cảnh `***`, đổi cỡ chữ `A- / A / A+`, đếm từ, và nút **Chế độ tập trung / Focus Mode** ẩn toàn bộ thanh bên).
  - Bổ sung **3 thẻ khởi đầu nhanh kiểu Sudowrite (`ChapterEmptyStateActions`)** ngay trên trang giấy khi chương đang trống: _Tự động viết đoạn mở đầu_, _Gợi ý 3 cách mở đầu khác nhau_, và _Tạo bản nháp từ Phân cảnh (Scenes)_.
  - Nâng cấp **Story Bible** hỗ trợ song song **Thẻ cấu trúc (Structured Cards)** và **Khung ghi chú tự do (Free-form Notes)** cho _Characters_ (kèm trích xuất tự động từ Markdown `parseCharacterCardsFromMarkdown` và công tắc `Hiển thị cho AI` từng nhân vật), _Worldbuilding & Lore_, và _Outline_ (kèm nút **Đẩy sang Scenes chương đang mở** và chọn nhanh **POV / Tense** ngay trên đầu mục Outline).
- **Mobile, Tablet & Foldable Responsive Architecture — Galaxy Z Fold 8 / iPhone Fold (`src/lib/features/novelcrafter/studioLayout.ts`, `src/app/features/novelcrafter/hooks/useStudioLayout.ts`, `src/components/ui/sheet.tsx`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`, `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx`, `src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx`)**:
  - Thiết kế bộ tính toán bố cục thích ứng 3 tầng (`Compact <640px`, `Medium / Foldable Inner 640–1179px`, `Expanded >=1180px`): tự động chuyển cột Chapters/Bible trái và History phải sang ngăn kéo trượt (`Sheet` drawer) và chuyển cột nhận xét Feedback sang `bottom-sheet` trên màn hình hẹp hoặc màn hình gập, bảo đảm vùng soạn thảo văn xuôi luôn rộng rãi và rõ ràng.
  - Hỗ trợ thu gọn thanh công cụ AI (`[Thêm công cụ / Thu gọn]`) trên màn hình nhỏ, giới hạn chiều cao menu `max-h-[55dvh] overflow-y-auto`, mục tiêu chạm tối thiểu `36px–44px`, lắng nghe `visualViewport` bù trừ bàn phím ảo (`--nc-kb-offset`), và bảo vệ phím `Escape` (`shouldCancelStreamOnEscape`) không hủy nhầm luồng AI khi người dùng chỉ đóng menu/popover/drawer.
- **Data Integrity, Concurrency & Serverless Stream Quota Hardening (`src/lib/features/novelcrafter/stateLimits.ts`, `src/lib/features/novelcrafter/storyPersistence.server.ts`, `src/lib/features/novelcrafter/streamQuotaGuard.server.ts`, `src/lib/features/novelcrafter/modelGuards.server.ts`, `src/app/features/novelcrafter/components/DestructiveSaveConfirmModal.tsx`)**:
  - Thay thế cơ chế fallback xóa trắng truyện khi vượt giới hạn ký tự bằng `coerceStoryStateToLimits` (`stateLimits.ts`) cắt gọt an toàn từng trường độc lập.
  - Bổ sung chốt chặn **Chống ghi đè mất dữ liệu (`DESTRUCTIVE_SAVE_REJECTED` HTTP 409)** kèm hộp thoại xác nhận `DestructiveSaveConfirmModal.tsx` và kiểm tra CAS `.eq("meta->>version", ...)` tại `storyPersistence.server.ts`.
  - Xây dựng cơ chế giữ chỗ hạn ngạch đồng thời trên Upstash Redis (`reserveNovelcrafterStreamQuota`) kết hợp trừ lượt dùng hàng ngày trễ (`onFirstModelOutput`) để không làm mất lượt của người dùng nếu nhà cung cấp AI báo lỗi trước khi sinh chữ.
- **Co-located Unit & Component Tests & Bilingual Polish (`src/lib/utils/translations/vi.ts`, `src/lib/utils/translations/en.ts`)**:
  - Đồng bộ toàn bộ khóa dịch thuật của các component mới (`NovelcrafterHistoryCardItem`, `NovelcrafterCardMetaBadges`, `StoryBibleStructuredCards`, `SheetSubToolbar`, `ChapterEmptyStateActions`, `DestructiveSaveConfirmModal`, `ChapterEditorWorkspace`, `useNovelcrafterStateMutators`, `useStoryBibleMutators`), khắc phục triệt để lỗi hiển thị tên biến thô (codenames) trên nút bấm.
  - Làm sạch toàn bộ chuỗi tiếng Việt trong `vi.ts`, loại bỏ phần mở ngoặc tiếng Anh dư thừa để giao diện tiếng Việt tự nhiên và nhất quán.
  - Bổ sung kiểm thử cho `stateLimits.test.ts`, `modelDisplay.test.ts`, `studioLayout.test.ts`, `storyBibleSerializer.test.ts`, `streamQuotaGuard.server.test.ts`, và `NovelcrafterHistoryCardItem.test.tsx`.

---

## 2026-10-15: Bug Fix -- Novelcrafter Studio: Gemini 3+ Thinking & Safety Hardening, Rank Model Guard, Manuscript Refusal Protection & DOM Mirror Feedback Scroll Positioning

- **Gemini 3+ Stream Hardening, Pro Rank Sync & Model Guard (`src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts`, `src/lib/core/modelAccess.ts`, `src/app/features/chat/components/hooks/useAllowedModels.ts`, `src/app/features/novelcrafter/hooks/useNovelcrafterModelGuard.ts`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`, `src/lib/utils/translations/vi.ts`, `src/lib/utils/translations/en.ts`)**:
  - Đồng bộ cấu hình `rank_configs` trên Supabase bổ sung `"gemini-4-argon"` cho gói `pro` và xóa trực tiếp khóa cache Redis `rank_configs:all` (`exists === 0`).
  - Cấu hình `thinkingConfig: { thinkingLevel: ThinkingLevel.LOW, includeThoughts: true }` cho dòng model Gemini 3 (`gemini-3-flash-preview`, `gemini-3.1-pro-preview`, `gemini-3.1-flash-lite-preview`), đồng bộ 4 danh mục `safetySettings` (`HarmBlockThreshold.BLOCK_NONE`) và phát hiện stream rỗng/bị chặn (`emittedTokenCount === 0`) để gửi sự kiện SSE `event: error` minh bạch về client.
  - Xây dựng hook `useNovelcrafterModelGuard.ts` và hàm `reconcileAllowedStoryModel` (kèm cờ `isResolved` trong `useAllowedModels.ts` và khóa kiểm tra model hợp lệ trong vòng lặp reverse-match của `isModelAllowedById`) giúp chặn chọn model vượt cấp bậc tài khoản và tự động chuyển bản nháp cũ về model hợp lệ mà không bị ảnh hưởng khi lỗi mạng.
- **Creative Fiction `<studio_context>` Framing & Manuscript Refusal Protection (`src/lib/features/novelcrafter/promptBuilder.ts`, `src/lib/features/novelcrafter/streamTargetGuard.ts`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`)**:
  - Luôn gắn khối `<studio_context>` định danh không gian sáng tác tiểu thuyết hư cấu chuyên nghiệp trong `buildNovelcrafterSystemInstruction` ngay cả khi tác giả sử dụng `masterGemInstructions` tùy chỉnh.
  - Bổ sung `isLikelyModelRefusalOutput` trong `streamTargetGuard.ts`: khi mô hình phát văn bản từ chối ngắn ở luồng ghi trực tiếp vào bản thảo (`chapter_prose`, `chapter_scenes`, `bible_field`), hệ thống khôi phục nguyên vẹn `target.baseContent`, hủy lưu DB (`shouldPersistState: false`, `shouldSavePartialHistory: false`) và hiển thị `toast.error` thay vì nối câu từ chối vào chương truyện của tác giả.
- **DOM Mirror Feedback Quote Scroll Positioning (`src/lib/features/novelcrafter/quoteScrollPositioning.ts`, `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx`)**:
  - Thay thế công thức nội suy tỷ lệ ký tự sai lệch bằng module `quoteScrollPositioning.ts` (`measureCaretOffsetTop` sao chép 24 thuộc tính computed CSS sang phần tử DOM mirror ẩn với khối dọn dẹp `try ... finally`, kết hợp `computeQuoteScrollTop` đưa câu trích dẫn về vị trí 1/3 trên khung nhìn — Sudowrite Golden Third).
  - Trong `ChapterEditorWorkspace.tsx`, gọi `focus({ preventScroll: true })`, `setSelectionRange(start, end)` và thực thi phép đo + `scrollTo({ behavior: "smooth" })` bên trong `requestAnimationFrame` có quản lý vòng đời `scrollRafRef` để triệt tiêu hành vi tự động cuộn lệch của trình duyệt.
- **Co-located Unit Tests**:
  - Bổ sung và mở rộng kiểm thử tại `quoteScrollPositioning.test.ts`, `modelAccess.test.ts`, `promptBuilder.test.ts`, `streamTargetGuard.test.ts`, `feedbackParser.test.ts`, và `novelcrafterStreamRunner.server.test.ts` (129/129 test files, 1,349/1,349 tests passed).

---

## 2026-10-15: Feature & Bug Fix -- Novelcrafter Studio: Full-Width Document Canvas, Inline Unified Story Bible & Gemini 4 / Claude Model Stream Fix

- **Full-Width Responsive Document Canvas (`src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx`, `src/app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx`, `src/app/features/novelcrafter/hooks/useAutoResizeTextarea.ts`)**:
  - Gỡ bỏ giới hạn cố định `max-w-[820px]` trên khung văn bản chính và thẻ phân cảnh (Scenes / Beats), thay bằng hệ thống container co giãn thông minh `w-full max-w-5xl xl:max-w-6xl 2xl:max-w-7xl` kết hợp lề `px-6 md:px-12 lg:px-16` giúp loại bỏ hoàn toàn khoảng trống đen lãng phí ở nửa phải màn hình rộng.
  - Tách component chuyên biệt `ChapterDraftBeatsCard.tsx` cho thẻ phân cảnh chương và xây dựng hook `useAutoResizeTextarea.ts` hỗ trợ chuẩn CSS hiện đại `[field-sizing:content]` kết hợp JS fallback bảo toàn vị trí cuộn `scrollTop`.
- **Hợp nhất Story Bible vào Luồng Cuộn Liền Mạch (Inline Unified Scroll Canvas) (`src/app/features/novelcrafter/components/InlineStoryBibleSection.tsx`, `src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx`, `src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`, `src/app/features/novelcrafter/hooks/useNovelcrafterStateMutators.ts`)**:
  - Thay thế cơ chế chuyển đổi cửa sổ độc quyền (`{isStoryBibleOpen ? <StoryBibleWorkspace /> : <ChapterEditorWorkspace />}`) bằng mô hình **Trang tài liệu thống nhất kiểu Sudowrite**: Khung truyện chính nằm trên, phân khu Hồ sơ Vũ trụ Truyện (Story Bible) dạng Accordion nằm ngay phía dưới, ngăn cách bởi đường viền mảnh và công tắc thu gọn/mở rộng linh hoạt.
  - Tích hợp điều hướng nhảy mục từ cột trái (`NovelcrafterLeftNavigator.tsx`) với cơ chế nonce (`jumpRequest: { section, nonce }`), tự động mở Story Bible nếu đang đóng và cuộn mượt (`scrollIntoView({ behavior: "smooth" })`) đến đúng mục mà không gây hiện tượng tự động nhảy trang khi khởi động (cold-start).
  - Tách thẻ `StoryBibleSectionCard.tsx` giảm kích thước `StoryBibleWorkspace.tsx` về dưới 370 dòng, tuân thủ nghiêm ngặt giới hạn file size.
- **Khắc phục lỗi chạy Gemini 4 Argon & Claude OpenRouter Fallback (`src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts`, `src/lib/core/modelAccess.ts`, `src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts`, `src/lib/core/modelAccess.test.ts`)**:
  - Cấu hình bắt buộc `thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM, includeThoughts: true }` theo enum chữ hoa chuẩn của SDK `@google/genai` cho Gemini 4 Argon (`gemini-4-argon`), sửa lỗi không sinh dữ liệu hoặc ném lỗi tham số không hợp lệ.
  - Bổ sung cơ chế tự động định tuyến fallback sang OpenRouter cho các model Claude (`CLAUDE_API_MODELS.OPENROUTER`) khi môi trường server không trực tiếp khai báo `ANTHROPIC_API_KEY`.
  - Tách module client-safe `isModelAllowedById` trong `modelAccess.ts` hỗ trợ chuẩn hóa alias và tích hợp component `ModelSelector.tsx` chuẩn hóa của Vikini lên thanh TopBar Novelcrafter.
  - Bổ sung bộ kiểm thử co-located với 5/5 test case chạy xanh cho `novelcrafterStreamRunner.server.test.ts` và 6/6 test case cho `modelAccess.test.ts`.

---

## 2026-10-15: Feature & UX Upgrade -- Novelcrafter Studio: Silent Auto-Save, Sudowrite Document Sheet Typography, Accordion Story Bible, In-Document Feedback Margin Gutter & Complete Sudowrite Tool Suite

- **Silent Background Auto-Save, Single-Flight `PUT` Coordinator & Optimistic Concurrency (`src/lib/features/novelcrafter/storySyncCoordinator.ts`, `src/lib/features/novelcrafter/draftStorage.ts`, `src/lib/features/novelcrafter/storyPersistence.server.ts`, `src/app/api/novelcrafter/state/route.ts`, `src/app/features/novelcrafter/hooks/useStoryPersistenceLifecycle.ts`, `src/app/features/novelcrafter/hooks/useNovelcrafterStory.ts`)**:
  - Loại bỏ hoàn toàn huy hiệu nhấp nháy `✨ Chưa lưu / 🔄 Đang lưu...` trên `NovelcrafterTopBar.tsx`, thay bằng chỉ báo tĩnh kiểu Sudowrite (`✓ Đã lưu · Từ: 1,240` / `✓ Saved · Words: 1,240`) kèm phím tắt `Ctrl+S` / `Cmd+S` và nút thử lại khi mất kết nối.
  - Khắc phục triệt để lỗi gọi nhầm `GET/PUT /api/novelcrafter/state` với ID của cuộc trò chuyện Chat thường khi chuyển từ `/` sang `/novelcrafter` thông qua `resolveValidNovelcrafterStoryId` và khóa chống tạo trùng `autoCreatePromise` (kèm callback `onBeforeActivate` trong `useConversation.ts`).
  - Lưu nháp tức thì 0ms vào `localStorage` (giới hạn 15 bản nháp LRU + tự động thu gọn History Cards khi chạm ngưỡng quota) kết hợp đồng bộ ngầm 3,000ms idle debounce qua hàng đợi `PUT` tuần tự (`enqueuePut` single-flight) có `storySwitchEpoch` fence và không gọi `setStoryState` sau khi `PUT` thành công để tránh giật con trỏ `<textarea>`.
  - Bổ sung kiểm tra `expectedVersion` tại `saveStoryStateForUser` (`storyPersistence.server.ts`) và trả về HTTP `409 Conflict` kèm `latestState` để client tự động khôi phục và lưu bản nháp lệch phiên bản vào thẻ `[Conflict Backup]`.
- **Unified Document Sheet Typography, Direct Live Streaming & Accordion Story Bible (`src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx`, `src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx`, `src/lib/features/novelcrafter/streamTargetGuard.ts`)**:
  - Thiết kế lại `ChapterEditorWorkspace.tsx` theo bố cục **Tờ giấy sáng tác liền mạch (Unified Document Sheet)** của Sudowrite: tiêu đề chương sửa trực tiếp trên đầu trang giấy (`22px–24px`, `font-semibold`, `leading-[1.3]` + chặn chuỗi rỗng khi blur), thẻ `Chapter Beats / Scenes` đóng/mở linh hoạt (`14px`, `leading-[1.65]`) kèm ô `Extra Instructions` và nút nổi bật **✨ Tạo truyện từ Phân cảnh (`First Draft`)**, cùng vùng soạn thảo văn xuôi chính không viền hộp phụ (`16px–17px`, `leading-[1.8]`, `max-w-[820px]`).
  - Hỗ trợ **Direct Live Streaming** (`streamTargetGuard.ts` + `requestAnimationFrame` throttling) truyền trực tiếp chữ đang sinh vào khung truyện chính cho `Write` và `First Draft`, kèm thanh cảnh báo đang viết trực tiếp và hoàn trả nguyên trạng (`rollback`) khi bấm Dừng hoặc gặp lỗi mạng.
  - Nâng cấp `StoryBibleWorkspace.tsx` thành các thẻ **Collapsible Accordion Sections** sạch sẽ, dễ đọc với bộ đếm từ, công tắc `Hiển thị cho AI`, và thanh điều hướng nhảy nhanh từ cột trái (`NovelcrafterLeftNavigator.tsx`).
- **Standout AI Toolbar with Tooltips, In-Document Feedback Margin Gutter & Expanded Sudowrite Presets (`src/app/features/novelcrafter/components/ChapterAiToolbar.tsx`, `src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx`, `src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx`, `src/lib/features/novelcrafter/feedbackParser.ts`, `src/lib/features/novelcrafter/featureDirectives.ts`)**:
  - Làm nổi bật các nút công cụ AI trên `ChapterAiToolbar.tsx` với thuyết minh tính năng trực quan (`Tooltip`) và phím tắt `Ctrl+K / Cmd+K` mở nhanh thanh **Quick Edit** ngay trên đoạn văn đang bôi đen.
  - Triển khai đầy đủ tính năng **💬 Feedback (Biên tập & Nhận xét)** kiểu Sudowrite: hỗ trợ 6 chế độ (_Developmental Edit_ với 5 tiêu chí _Consistency, Believability, Pacing, Clarity, Originality_, _Line Editing_, _Dialogue_, _Copy Editing_, _Beta Read_, _Custom Focus_), cột lề phải **In-Document Feedback Margin Gutter** (`ChapterFeedbackGutter.tsx`) hiển thị nhận xét theo trích dẫn câu gốc (`quote`), so sánh khác biệt từng từ (**Word-Level Inline Diff** xanh/đỏ gạch ngang), bấm **Áp dụng (`Accept`)** thay thế trực tiếp vào chương truyện, nhảy đến câu gốc trong văn bản, đánh giá 👍/👎, và **Trả lời AI (`Reply`)**.
  - Mở rộng bộ công cụ Sudowrite: **Write** (_Auto_, _Guided_, _Tone Shift_ với 8 sắc thái & tùy chọn độ dài `150 / 300 / 600 / 1,000` từ), **Rewrite** (7 chế độ gồm _Rephrase, Shorter, More Descriptive, Show Don't Tell, More Inner Conflict, More Intense, Custom_), **Expand & Describe** (chọn độc lập 6 giác quan _Thị giác, Thính giác, Khứu giác, Vị giác, Xúc giác, Ẩn dụ_), và **Brainstorm** (8 danh mục chuyên sâu).

---

## 2026-10-14: Feature -- Novelcrafter (Story & Script Studio) with Sudowrite 8-Node Story Bible & Layered GEM + Persona Routing

- **Navigation, Studio Isolation & Core Constants (`src/lib/utils/constants.ts`, `src/lib/core/modelRegistry.ts`, `src/lib/core/limits.ts`, `src/app/features/sidebar/components/Sidebar.tsx`, `src/app/features/chat/components/hooks/useConversationSelectors.ts`, `src/app/features/chat/components/ChatApp.tsx`, `src/app/api/chat-stream/conversationLoader.ts`)**:
  - Bổ sung `MODEL_IDS.NOVELCRAFTER = "vikini-novelcrafter"` vào `constants.ts`, cho phép bảo toàn model ID trong `normalizeModelForApi` (`modelRegistry.ts`) và cho phép user đã duyệt sử dụng các model nội bộ Studio (`IMAGE_STUDIO`, `NOVELCRAFTER`) trong `limits.ts`.
  - Thêm nút **Novelcrafter** (`BookOpen` icon) nằm ngay phía trên **Image Studio** trong `Sidebar.tsx`, ẩn mục `Projects` khi ở `/novelcrafter`, và tách biệt hoàn toàn các truyện Novelcrafter khỏi danh sách Chat thường (`useConversationSelectors.ts`, `ChatApp.tsx`, `conversationLoader.ts`).
- **Sudowrite 8-Node Story Bible & Layered GEM + Persona Prompt Engine (`src/lib/features/novelcrafter/types.ts`, `src/lib/features/novelcrafter/promptBuilder.ts`)**:
  - Định nghĩa Zod v4 schemas cho `StoryBible` (Braindump, Genre, Style, Synopsis, Characters kèm `charactersVisibleToAI`, Worldbuilding kèm `worldbuildingVisibleToAI`, Outline), `NovelcrafterChapter` (`beats`, `content`, `summary`), `NovelcrafterRoutingConfig` (`masterGemId`, `masterPersonaId`, 5 slot tính năng `bible`, `write`, `rewrite`, `expand`, `brainstorm`), và `NovelcrafterHistoryCard`.
  - Xây dựng `buildNovelcrafterSystemInstruction` theo kiến trúc **Ghép Tầng (Layered Mode)**: Tầng 1 `<task_instructions>` (GEM Tổng — ưu tiên số 1 tuyệt đối) + Tầng 2 `<style_preferences>` (Persona của tính năng hoặc kế thừa từ Persona Tổng qua `buildPersonaSystemPrompt`), không áp giới hạn cắt gọt 12,000 ký tự của Chat thường.
  - Xây dựng `selectStoryBibleDependencies` và `buildNovelcrafterUserPrompt` tuân thủ đồ thị phụ thuộc 8 nút của Sudowrite Story Bible (tự động fallback từ `Synopsis` sang `Braindump` khi Synopsis trống, tôn trọng cờ hiển thị AI `charactersVisibleToAI` / `worldbuildingVisibleToAI`, và đóng gói `<story_bible>`, `<chapter_context>`, `<selected_text>`, `<feature_instruction>` vào User Prompt).
- **Zero-Migration Encrypted Persistence & Multi-Provider SSE Stream Runner (`src/lib/features/novelcrafter/storyPersistence.server.ts`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts`, `src/app/api/novelcrafter/state/route.ts`, `src/app/api/novelcrafter/stream/route.ts`)**:
  - Lưu trữ trạng thái truyện (`NovelcrafterStoryState`) dưới dạng JSON mã hóa AES-256-GCM trực tiếp (`encryptText` / `decryptText`) trong bảng `messages` (`role: "system"`, `meta.novelcrafterType = "story_state"`) kèm kiểm tra quyền sở hữu conversation (`user_id` & `model === "vikini-novelcrafter"`).
  - Hỗ trợ đầy đủ SSE streaming đa nhà cung cấp (Gemini, Claude, Groq, OpenRouter) cho 5 nhóm công cụ AI của Novelcrafter kèm kiểm tra xác thực 3 tầng (`requireUser`, `consumeRateLimit`, `checkDailyMessageLimit`, `assertModelAllowedForUser`) và xử lý `request.signal` abort.
- **3-Pane Sudowrite x Vikini Studio Workspace & Co-located Tests (`src/app/novelcrafter/page.tsx`, `src/app/features/novelcrafter/**`, `src/lib/utils/translations/vi.ts`, `src/lib/utils/translations/en.ts`)\*\*:
  - Triển khai giao diện 3 cột (`NovelcrafterLeftNavigator`, `StoryBibleWorkspace` / `ChapterEditorWorkspace`, `NovelcrafterHistoryPane`), thanh công cụ `NovelcrafterTopBar` và hộp thoại `GemPersonaRoutingModal` hỗ trợ song ngữ Việt - Anh.
  - Bổ sung đầy đủ co-located unit & integration tests tại `promptBuilder.test.ts`, `storyPersistence.server.test.ts`, `novelcrafterStreamRunner.server.test.ts`, `state/route.test.ts`, `stream/route.test.ts`, `modelRegistry.test.ts`, và `limits.test.ts`.

---

## 2026-10-14: Bug Fix -- Fix Delete Confirmation Modal Scrollbar Overflow & Gallery `PGRST201` Infinite Loading Loop

- **Delete Confirmation Modal & Dialog Scrollport Fix (`src/components/ui/dialog.tsx`, `src/components/ui/alert-dialog.tsx`, `src/components/ui/confirm-dialog.tsx`, `src/app/features/chat/components/ChatModalsSection.tsx`, `src/app/styles/themes/_shared/base.css`, `src/app/features/image-gen/components/hooks/useImageGenStudio.ts`)**:
  - Thêm `overflow-x-hidden` vào `DialogContent` và `AlertDialogContent` để ngăn trình duyệt tự động ép `overflow-x: auto` khi bật `overflow-y: auto`.
  - Loại bỏ phần tử con `<div className="pointer-events-none absolute -inset-px ...">` gây tràn 1px ở cạnh phải/dưới trong `ConfirmDialogHost` và `ChatModalsSection`, thay bằng hiệu ứng viền và đổ bóng trực tiếp trên `DialogContent` (`border-(--danger)/30 ring-(--danger)/20 shadow-[0_0_40px_-10px_color-mix(in_srgb,var(--danger)_25%,transparent)]`).
  - Bổ sung `height: 6px;` cho `::-webkit-scrollbar` và `::-webkit-scrollbar-corner { background: transparent; }` trong `base.css`.
  - Sửa `handleDeleteProject` trong `useImageGenStudio.ts` dùng khóa dịch `studioDeleteProjectTitle` (`"Delete this project?"` / `"Xóa dự án này?"`) thay vì `deleteConfirm`.
- **PostgREST `PGRST201` Disambiguation & Gallery Mapper (`src/lib/features/gallery/galleryMapper.ts`, `src/app/api/gallery/route.ts`, `src/app/api/gallery/[id]/route.ts`, `src/lib/features/chat/messages.ts`, `src/app/api/admin/stats/route.ts`)**:
  - Chỉ định tường minh khóa ngoại `conversations!messages_conversation_id_fkey!inner` tại toàn bộ 5 truy vấn join giữa `messages` và `conversations`, khắc phục lỗi `PGRST201` (HTTP 500) phát sinh sau khi bảng `conversations` có thêm khóa ngoại thứ hai `conversations_forked_from_message_id_fkey`.
  - Tách module `src/lib/features/gallery/galleryMapper.ts` (`isCiphertextHex`, `resolveMessageContent`, `paginateAndMapGalleryRows`) hỗ trợ `meta.editPrompt`, giải mã an toàn ciphertext hex mà không làm lộ chuỗi hex hay làm mất plaintext dưới `happy-dom`, kèm unit test co-located `galleryMapper.test.ts` và cập nhật `src/app/api/gallery/route.test.ts`.
- **Gallery Infinite Scroll Loop & Concurrency Guard (`src/app/features/gallery/components/hooks/useGalleryController.ts`, `src/app/features/gallery/components/GalleryView.tsx`, `src/lib/utils/translations/en.ts`, `src/lib/utils/translations/vi.ts`)**:
  - Khởi tạo `hasMore = false`, đặt `setHasMore(false)` kèm `toast.error(t("galleryLoadFailed"))` khi API lỗi, tách `isFetchingMoreRef` và `requestIdRef` để chống gọi trùng khi cuộn trang và chống race condition khi bật/tắt bộ lọc Favorites.
  - Chỉ render phần tử sentinel `loadMoreRef` khi `!g.loading && g.hasMore && g.filteredImages.length > 0`, chấm dứt hiện tượng vòng xoay loading lặp vô tận và nhấp nháy `"Scroll to load more..."`.

---

## 2026-10-14: Feature -- Integrate Gemini 4 Argon (`gemini-4-argon`) Model & Server-Side Model Rank Gating

- **Model Registry & Constants (`src/lib/utils/constants.ts`, `src/lib/core/modelRegistry.ts`)**:
  - Bổ sung `MODEL_IDS.GEMINI_4_ARGON = "gemini-4-argon"` vào `SELECTABLE_MODELS`, `API_ALLOWED` và alias `"gemini-4-argon-preview"` trong `MODEL_ALIASES`.
  - Cấu hình `tokenLimit: 1048576` (1M unified context window), `maxOutputTokens: 65536` (64K standard streaming cap), `supportedThinkingLevels: ["low", "medium", "high"]`, `providerId: "gemini"`, và helper `isGemini4Model()`.
- **Server-Side Model Rank Gating (`src/lib/core/limits.ts`, `src/lib/features/chat/conversations.ts`, `src/app/api/chat-stream/`)**:
  - Bổ sung `isModelAllowedForUser()` và `assertModelAllowedForUser()` trong `src/lib/core/limits.ts` (kèm `allowed_models: [DEFAULT_MODEL]` trong `BASIC_FALLBACK_CONFIG` và fail-closed `DEFAULT_MODEL` trong `useAllowedModels.ts`).
  - Cưỡng chế kiểm tra quyền hạn model theo rank tại `setConversationModel`, `doSaveConversation` và `handleChatStreamCore`; bảo toàn `AppError` qua `conversationLoader.ts` và chỉ tăng `incrementDailyMessageCount` khi `response.ok` là `true`.
- **Always-On Thinking, Implicit Caching Guard, Tool Context Circulation & 15m Timeout**:
  - `useThinkingLevel.ts` & `ThinkingLevelSelector.tsx`: Ẩn tùy chọn `"off"` đối với dòng model Gemini 4 và tự động kẹp `"off"`/`"minimal"` về `"low"`.
  - `gemini-stream.ts`: Đảm bảo `gemini-4-argon` luôn gửi `thinkingConfig: { thinkingLevel, includeThoughts: true }` (mặc định `"medium"` khi `undefined`, kẹp `"off"`/`"minimal"` về `"low"`). Xử lý lỗi HTTP 401/403/404 (`MODEL_TIER_RESTRICTED`) và `StreamTimeoutError` mà không retry nhánh `[TOOLS FALLBACK]`.
  - `contextCache.ts`: Bỏ qua Explicit Context Caching (`caches.create`) cho `gemini-4*` để tận dụng cơ chế Implicit Caching tự động của Gemini 4 Argon.
  - `contextBuilder.ts`: Bật Tool Context Circulation (`googleSearch` + `codeExecution` + `functionDeclarations` + `includeServerSideToolInvocations: true`) cho `gemini-4*`.
  - `streaming/types.ts`, `streaming/utils.ts`, `chat-stream/route.ts`: Thêm `TIMEOUT_CONFIG.ARGON = 900000` (15 phút) và `export const maxDuration = 800`.
- **Bilingual i18n, Database Migration & Co-located Tests**:
  - Cập nhật `en.ts`, `vi.ts`, `useChatTranslations.ts` (`"gemini-4-argon"`, `"modelDescArgon4"`).
  - Thêm migration `database-migrations/20261014000000_add_gemini_4_argon.sql` cấp quyền `gemini-4-argon` cho hạng `admin` và `pro`.
  - Bổ sung đầy đủ unit tests tại `modelRegistry.test.ts`, `limits.test.ts`, `conversations.test.ts`, `contextCache.test.ts`, `contextBuilder.test.ts`, `gemini-stream.test.ts`, và `useThinkingLevel.test.ts`.

---

## 2026-10-14: Siết chuẩn thẩm định của Fallback Reviewer (`@reviewer`)

- **`.agents/agents/reviewer/agent.md`**: Các lượt approve của `@reviewer` thời còn chạy `gemini-3.8-flash` từng bị lật lại 2/4 lần (`ui-audit` Run 3 → Claude Run 4 tìm ra 3 MAJOR; `phase-2` Run 3 bị PO thu hồi → Run 4 tìm ra 5 MAJOR). Các quy tắc dưới đây áp dụng cho fallback hiện tại (`gemini-4-argon`).
  - **Thẩm định độc lập**: không kế thừa kết luận Run trước; mỗi lỗi cũ kiểm lại trên code thật (`ĐÃ SỬA` / `SỬA MỘT PHẦN` / `CHƯA SỬA`); bắt buộc săn lỗi mới, báo cáo tách mục Kiểm Chứng Lỗi Cũ và Phát Hiện Mới.
  - **Luật bằng chứng**: `[SRC]` phải trỏ vào code thật, trích plan thành `UNVERIFIED`; probe `node -e` chỉ chép snippet của plan không được dùng làm evidence.
  - **Quy tắc approve**: approve không có phát hiện mới phải kèm mục Các Tấn Công Đã Thử (≥3, có bằng chứng); cấm từ ngữ tuyệt đối ("100%", "triệt để", "hoàn hảo"...).

---

## 2026-10-14: Governance -- Upgrade .agents/ Subagents & Task-to-Model Routing to Gemini 4 Argon (`gemini-4-argon`)

- **Subagent Model Upgrades (`.agents/agents/`)**:
  - Nâng cấp `@planner` (`.agents/agents/planner/agent.md`) lên `gemini-4-argon` nhằm tăng cường năng lực khảo sát kiến trúc đa tệp, thiết kế Test Contract và giảm số vòng lặp Revision Loop.
  - Nâng cấp Fallback Reviewer `@reviewer` (`.agents/agents/reviewer/agent.md`) từ `gemini-3.8-flash` lên `gemini-4-argon` (cập nhật YAML frontmatter `model`, `description`, mô tả kênh dự phòng Dual-Reviewer Architecture và nhãn minh bạch `[REVIEWER_MODEL: gemini-4-argon]`).
  - Nâng cấp Runtime Fallback Model của `@qa` (`.agents/agents/qa/agent.md`) khi chạm giới hạn quota (HTTP 429) từ `gemini-3.8-flash` lên `gemini-4-argon` (`[FALLBACK_MODEL: gemini-4-argon]`).
- **Governance Rules & Orchestrator–Worker Routing Guide (`.agents/rules/`, `.agents/README.md`)**:
  - Đồng bộ quy tắc `.agents/rules/05-plan-review.md` (YAML frontmatter `description` và mục 3.2 Kênh Thẩm Định Dự Phòng) sang `gemini-4-argon`.
  - Cập nhật `.agents/rules/01-coding.md` (§ File Size & Modularity Guidelines) bổ sung `Gemini 4 Argon`.
  - Cập nhật `.agents/README.md` (§1 MAS Workflow & §4 Agent Task-to-Model Routing Guide) áp dụng kiến trúc **Orchestrator–Worker Split**: phân bổ `gemini-4-argon` cho Planning, Reviewing fallback, Complex Feature/Debug, Unit/Integration Tests; giữ `gemini-3.8-flash` làm Fast Worker cho các tác vụ nhẹ, sửa lỗi chính tả, format và cập nhật tài liệu thông thường.

---

## 2026-10-12: Tooling & CI/Vercel Hardening -- Clean npm Install Warnings & Secure Husky Lifecycle

- **npm Install-Scripts Security Hardening (`package.json`)**:
  - Khai báo tường minh khối `"allowScripts"` trong `package.json` cho 5 thư viện tin cậy: `@google/genai`, `esbuild`, `fsevents`, `protobufjs`, `unrs-resolver`.
  - Khắc phục triệt để cảnh báo `npm warn install-scripts 5 packages have install scripts not yet covered by allowScripts` xuất hiện trên môi trường Vercel / CI chạy npm ≥ 11.16+ / npm 12+.
  - Đảm bảo các gói native compilation (`esbuild`, `unrs-resolver`, `fsevents`) tiếp tục biên dịch an toàn mà không làm gián đoạn pipeline build.

- **CI/Vercel-Aware Husky Lifecycle Script (`.husky/install.mjs`, `package.json`)**:
  - Thay thế script `"prepare": "husky"` bằng script hạ tầng `.husky/install.mjs` tuân thủ khuyến nghị từ tài liệu Husky v9.
  - Tự động bỏ qua việc cài đặt Git hooks khi phát hiện biến môi trường CI (`process.env.CI`) hoặc Vercel (`process.env.VERCEL`), kết thúc an toàn với mã `0`.
  - Bảo toàn chẩn đoán local dev: in trực tiếp thông điệp trạng thái của hàm `husky()` (`process.stdout.write`) ra terminal khi phát hiện cờ bỏ qua (`HUSKY=0`) thay vì nuốt lỗi âm thầm, bảo vệ cơ chế hook `pre-commit` (lint-staged) trên máy developer.
  - Tuân thủ quy chuẩn ESLint với comment `/* global process */`, 0 lỗi `no-undef`, 0 warnings.

- **Repository-Level npm Configuration (`.npmrc`)**:
  - Tạo file `.npmrc` cấp repository với `fund=false` và `audit=false`.
  - Dọn sạch các thông điệp `packages are looking for funding` và tắt audit ngầm làm chậm quá trình `npm install` trên Vercel build container.

- **Strict Non-Regression Boundary (ExcelJS Sub-dependencies)**:
  - Khóa cứng nguyên tắc cấm can thiệp ép đè `overrides` cho `glob`, `rimraf`, `inflight`, `fstream`, `lodash.isequal` (thuộc sub-dependencies của `exceljs@4.4.0`).
  - Ghi nhận các cảnh báo `npm warn deprecated` liên quan là residual warnings được chấp nhận có chủ đích (accepted trade-off) nhằm bảo vệ 100% tính toàn vẹn của API runtime trong parser tài liệu `src/lib/features/files/documentParsers.ts`.

- **Verification Gate**:
  - Chạy `npm run verify`: 112/112 test files passed, 1,201/1,201 unit tests passed, 0 TypeScript errors, 0 ESLint errors/warnings.
  - Kiểm thử `src/lib/features/files/documentParsers.test.ts` (13 tests) pass trơn tru.

---

## 2026-10-12: Audit Cycle 2 -- E2E Testing Automation (Playwright) & Security/Dependency Hardening

- **Pillar 1: End-to-End Testing Infrastructure (Playwright & Fail-Closed Sandbox)**:
  - **Playwright Configuration & WebServer Isolation (`playwright.config.ts`)**:
    - Thiết lập cổng độc lập `3100` (`http://127.0.0.1:3100`), tách biệt hoàn toàn khỏi dev server cổng `3000` của developer.
    - Cấu hình auto-spawn webServer (`npm run dev -- -p 3100`) với mock environment variables an toàn cho CI/CD.
    - Mặc định chạy offline với `grepInvert: /@online/`, bảo đảm không rò rỉ network ra bên ngoài.
  - **Fail-Closed Network Guard (`tests/e2e/helpers/network-guard.ts`)**:
    - Chốt chặn bắt mọi request `**/api/**` không được mock tường minh và trả HTTP 501 (`Not Implemented in E2E sandbox`), tự động fail test qua `assertNoUnhandledRequests()`.
  - **Comprehensive Mock Harnesses & Session Emulation**:
    - `mock-session.ts`: Giả lập NextAuth authenticated session kèm cookie `next-auth.session-token` và `authjs.session-token`, phân quyền user pro.
    - `mock-ai-stream.ts`: Giả lập SSE protocol (`meta`, `thinking`, `token`, `done`) qua `ReadableStream` injection trong `window.fetch`.
    - `mock-chat.ts`, `mock-projects.ts`, `mock-image-gen.ts`: Mock toàn bộ CRUD conversations, projects, files, SVG generation canvas, batch quotas và autocomplete suggestions.
  - **Production-Grade E2E Test Suites (7/7 Tests Passed 100%)**:
    - `smoke.test.ts`: Kiểm thử ứng dụng load không crash và kiểm tra trang 404.
    - `auth-flow.spec.ts`: TC-E2E-01 (giao diện đăng nhập Warm Noir, song ngữ VI/EN toggle cập nhật văn bản), TC-E2E-02 Offline (click nút Google kích hoạt luồng Server Action an toàn).
    - `user-journey.spec.ts`: TC-E2E-03 (luồng chat hoàn chỉnh: gửi prompt, stream token AI, thinking block, URL sync), TC-E2E-04 (Image Studio SVG generation & canvas render), TC-E2E-05 (tạo workspace project mới qua modal và hiển thị trên Sidebar).

- **Pillar 2: Security & Dependency Hardening (0 High/Critical Vulnerabilities)**:
  - **CVE & Package Audit (`package.json`)**:
    - Nâng cấp `next@^16.4.0`, `next-auth@^5.0.0-beta.32`, `vitest@^4.1.11`, `eslint-config-next@^16.4.0`, `postcss@^8.5.23`.
    - Cấu hình `overrides` an toàn cho `uuid`, `protobufjs`, `sharp`, `ws`, `source-map-js`, `postcss`.
    - Gỡ bỏ thư viện `pg` thừa. Giữ `recharts` theo yêu cầu dự án.
    - Kết quả `npm audit --omit=dev --audit-level=high`: **0 Critical, 0 High vulnerabilities**.
  - **Next.js 16 Security & Dev Configurations (`next.config.ts`)**:
    - Bổ sung `allowedDevOrigins: ["127.0.0.1", "localhost"]` giải quyết chặn cross-origin HMR của Next.js 16.
    - Cập nhật CSP `connect-src` thêm `ws:` và `wss:` cho dev mode hot-reload.
    - Tích hợp `@next/bundle-analyzer` kích hoạt độc lập qua script `npm run analyze`.
  - **Bundle Splitting & Lazy Loading (`ChatApp.tsx`)**:
    - Chuyển `ProjectChatView`, `ChatDeepResearch`, `ResearchReportPanel`, `ResearchThinkingPanel`, `EditPlanModal`, `CommandPalette`, `KeyboardShortcutsModal` sang `lazy()` kết hợp `Suspense`.

- **Pillar 3: Database & Supabase RLS Hardening**:
  - Migration bảo mật `supabase/migrations/20261012000000_rls_security_audit_cycle_2.sql` và rollback tương ứng:
    - Khóa 4 hàm RPC `SECURITY DEFINER` (`match_knowledge_chunks`, `cleanup_deleted_conversations_cron`, `get_user_conversations_with_stats`, `search_user_conversations`).
    - Thiết lập tường minh `SET search_path = public, extensions` bảo toàn tương thích `pgvector`.
    - Rà soát toàn diện RLS policies trên tất cả các tables (`conversations`, `messages`, `projects`, `gems`, `attachments`...).
    - Bổ sung script `scripts/introspect-rls.sql` và negative probe script `scripts/verify-rls-negative-probe.ts`.
  - Cập nhật tài liệu bảo mật `docs/security.md`.

- **Pillar 4: Production Fixes & Test Verification**:
  - Khắc phục lỗi i18n thiếu key `{t("createProjectBtn")}` trong `CreateProjectModal.tsx`.
  - Export interface `ProjectLimits` từ `src/lib/store/projectStore.ts`.
  - Verification Gate Tier 2 (`npm run verify`): 112/112 test files passed, 1,201/1,201 unit tests passed, 0 TypeScript errors, 0 ESLint warnings.
  - Verification E2E (`npx playwright test`): 7/7 e2e tests passed 100%.

---

## 2026-10-12: Fix -- CI Test Failure on Ubuntu Runner (theme-config.test.ts)

- **Root cause**: `theme-config.test.ts` duyệt toàn bộ file CSS đệ quy bao gồm cả thư mục `_shared/base.css`. Trên hệ thống file Linux (Ubuntu Runner), các thư mục bắt đầu bằng ký tự `_` được duyệt trước các chữ cái alphabet. Biểu thức chính quy `\.theme-${theme.id}\s*\{` đã vô tình khớp với `:root.theme-sunset { color-scheme: dark; }` và `:root.theme-orchid { color-scheme: light; }` trong `base.css` (vốn không chứa `--surface-elevated`), khiến test dừng sớm và báo lỗi sai.
- **Fix**: Loại bỏ thư mục `_shared` khỏi danh sách tìm kiếm file theme và neo đầu dòng `(?:^|\n)\.theme-${theme.id}\s*\{` để ngăn việc khớp nhầm các bộ chọn `:root.theme-*`.

---

## 2026-10-12: Feature -- Z.ai GLM 5.2 Model Integration (OpenRouter)

- **Core Model Integration & Registration**:
  - Đăng ký hằng số `GLM_52: "z-ai/glm-5.2"` vào `MODEL_IDS` (`src/lib/utils/constants.ts`).
  - Cấu hình model trong `SELECTABLE_MODELS` với context window 1,048,576 tokens (~1M), provider `openrouter`, pricing $0.06/M input và $7.00/M output (`src/lib/core/modelRegistry.ts`).
  - Đăng ký vào `API_ALLOWED`, `MODEL_ALIASES` (`glm-5.2`, `z-ai/glm-5.2-20260616`), và xây dựng hàm nhận diện SSOT `isGLMModel()`, đồng thời cập nhật `isOpenRouterReasoningModel()`.
- **Reasoning Control & Scoped Token Ceilings**:
  - **Scoped Output Token Limit**: Thiết lập trần `GLM_MAX_OUTPUT_TOKENS = 65536` riêng biệt cho GLM trong `src/app/api/chat-stream/streaming/openai-stream.ts`, bảo vệ các mô hình OpenAI-compatible khác (Haiku 64k, Grok 8k) không bị lỗi 400 do trần token không phù hợp.
  - **Bidirectional Reasoning Dispatch**: Gửi tường minh `{ reasoning: { enabled: false } }` khi `thinkingLevel` là `undefined` hoặc `"off"` (do GLM mặc định bật suy luận trên OpenRouter), nâng mức suy luận thành `"high"` khi bật (`["xhigh", "high"]`), đồng thời giữ nguyên hành vi không can thiệp reasoning cho Grok 4.3.
- **Error Handling & Resilient UX**:
  - Bắt lỗi HTTP 402 (`INSUFFICIENT_CREDITS`) từ OpenRouter và hiển thị banner nạp credit trực quan trên `StreamErrorBanner.tsx`.
  - Bắt lỗi HTTP 400 Context Overflow (`CONTEXT_LENGTH_EXCEEDED` kèm cờ `isTokenLimit: true`) để thông báo người dùng tối ưu hóa ngữ cảnh hội thoại.
- **UI Components & Branding**:
  - Thiết kế logo inline SVG `GlmLogo` gradient sapphire-to-cyan (`#1E40AF` → `#06B6D4`) với `React.useId()` chống xung đột SVG gradient ID trong `ModelAvatar.tsx`.
  - Cập nhật `useThinkingLevel.ts` và `ThinkingLevelSelector.tsx` hỗ trợ 2 mức suy luận `off` và `high` dành riêng cho GLM.
- **Database Migrations & Bilingual i18n**:
  - Migration idempotent `database-migrations/20261012000000_add_glm_5_2.sql` cấp quyền truy cập mô hình cho hạng người dùng `admin` và `pro`.
  - Bổ sung translation keys `modelDescGlm52` và `insufficientCredits` trong cả `en.ts` và `vi.ts` đạt 100% key parity.
  - Cập nhật tài liệu kỹ thuật `docs/models.md` phản ánh đầy đủ thông số GLM 5.2.
- **Comprehensive Co-located Test Suite & Verification**:
  - Bổ sung unit tests cho `modelRegistry.test.ts`, `openai-stream.test.ts` (14 test cases kiểm thử token limits, reasoning modes, error mappings), `useThinkingLevel.test.ts`, và `ModelAvatar.test.tsx`.
  - Verification Gate Tier 2 (`npm run verify`): 112/112 test files passed, 1199/1199 unit tests passed, 0 TypeScript errors, 0 ESLint warnings.

---

## 2026-10-11: Audit Remediation Phase 4 -- Bilingual i18n, WCAG 2.2 Accessibility, Performance Optimization & Co-located Tests

- **Pillar 1: Bilingual i18n Core Parity & Localization (I18N-01, I18N-02, Rule 04)**:
  - **100% Bidirectional Key Parity**: Bổ sung hơn 50 translation keys thiếu và mới trong `src/lib/utils/translations/vi.ts` và `en.ts` (`language`, `themes`, `loadingConfigs`, `adminManagement`, `icon`, `clearIcon`, `dismissNotification`, `notifications`, `chat`, `imageStudio`, `gallery`, `noProjects`, `createProjectHint`, `startChatHint`, `gemsDesc`, `navigation`, `closeSidebar`, `renameFallbackToast`, `deleteFallbackToast`, `downloadComplete`, `downloadFailed`, `conversationOptions`, `optionsFor`, `exportTxt`, `downloading`, `themeFocus`, `themeGlassmorphism`, `themeRa2`, các tone keys, `failedFetchUsers`, `failedLoadUsers`, `failedUpdateUser`, `failedUpdateUsers`, `userDetailAria`, `kbDeleteConfirmDesc`...).
  - **Compile-Time Parity Enforcement**: Tái cấu trúc type assertions trong `src/lib/utils/translations/index.ts` bằng generic tuple conditional types để compiler TypeScript tự động báo lỗi nếu có bất kỳ sự lệch key nào giữa `vi.ts` và `en.ts`.
  - **Zero Prop Drilling in Sidebar**: Xóa bỏ hoàn toàn prop `t` khỏi `Sidebar.tsx` và các component con (`SidebarItem`, `SidebarSection`, `ProjectNode`). Chuyển sang gọi trực tiếp hook `useLanguage()`, loại bỏ truyền prop `t` từ `ChatApp.tsx`, `GalleryView.tsx`, `DescribeImageView.tsx`.
  - **Comprehensive UI Localization**: Bản địa hóa toàn bộ các chuỗi văn bản hardcoded trong `Sidebar.tsx`, `SidebarItem.tsx`, `ProjectNode.tsx`, `ToastContainer.tsx`, `CreateProjectModal.tsx`, `HeaderBar.tsx`, `KnowledgePanel.tsx`, `PersonaEditor.tsx`, `UserManager.tsx`.
- **Pillar 2: WCAG 2.2 Accessibility Standards (A11Y-02, A11Y-03, WCAG 4.1.2)**:
  - **IconPicker Semantic Restructure (A11Y-02)**: Loại bỏ anti-pattern `<div role="combobox">` bọc `<button>`. Tái cấu trúc thành native semantic `<button type="button">` với `aria-haspopup="dialog"`, `aria-expanded`, và bản địa hóa `aria-label`.
  - **Independent Clear Icon Sibling Button**: Tách nút Clear icon trong `IconPicker.tsx` thành button sibling độc lập nằm tại `absolute right-8 top-1/2 -translate-y-1/2`, bổ sung `pr-14` trên trigger button để chống đè chữ, xử lý cả `stopPropagation` và `preventDefault`.
  - **Universal Accessible Focus Indicators (A11Y-03)**: Bổ sung lớp `focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none` đồng bộ trên toàn bộ các nút tương tác trong `Sidebar`, `SidebarItem`, `ProjectNode`, `ToastContainer`, `CreateProjectModal`, `HeaderBar`, `KnowledgePanel`, `PersonaEditor`, `UserManager`.
  - **Tailwind v3 Ring Opacity Cleanup**: Loại bỏ hoàn toàn lớp cũ `focus:ring-opacity-50` trong `HeaderBar.tsx`, thay thế bằng chuẩn CSS tokens `focus-visible:ring-2 focus-visible:ring-(--ring)`.
  - **Screen Reader Context for Toasts**: Bổ sung translation keys chuyên dụng `dismissNotification` ("Đóng thông báo") và `notifications` ("Thông báo") cho `ToastContainer.tsx` và `ToastItem`, đảm bảo ngữ cảnh trợ năng rõ ràng cho screen readers.
- **Pillar 3: Performance Optimization & Lucide Icons (PERF-01, PERF-02)**:
  - **Sidebar Callback Memoization (PERF-01)**: Hoist `handleNavigation` lên thân component `Sidebar.tsx` (tránh conditional hook trong helper) và bọc toàn bộ các hàm callback (`handleSelect`, `handleNew`, `handleOpenGems`, `handleOpenPersonas`, `renameFallback`, `deleteFallback`, `handleRename`, `handleDelete`) bằng `React.useCallback`, bảo vệ `React.memo` cho `SidebarItem` không bị re-render liên tục theo từng AI token stream về.
  - **Lucide Icons Standardization (PERF-02)**: Thay thế 4 hàm inline custom SVGs thủ công (`EllipsisVerticalIcon`, `PencilIcon`, `TrashIcon`, `DownloadIcon`) trong `SidebarItem.tsx` bằng icons chính thức từ `lucide-react` (`MoreVertical`, `Pencil`, `Trash2`, `Download`, `Loader2`).
- **Pillar 4: Comprehensive Co-located Test Suite**:
  - `src/lib/utils/translations/index.test.ts`: Kiểm tra 100% key parity giữa `viDict` và `enDict`, kiểm tra không có key rỗng, và kiểm tra toàn bộ 59/59 referenced UI keys qua mảng `readonly TranslationKey[]`.
  - `src/lib/features/image-gen/templates.test.ts`: Kiểm tra 18 templates, cấu trúc song ngữ `name`/`description`, và xác thực 6 ID mặc định đầu tiên `["anime", "cinematic", "clay", "neon", "headshot", "watercolor"]`.
  - `src/lib/features/image-gen/stylePrompts.test.ts`: Kiểm tra 18 styles (gồm `art-nouveau`), kiểm tra `getStyleInstruction` (happy path và edge cases), kiểm tra chéo 100% `template.style` tồn tại trong `STYLE_PROMPTS`.
  - `src/lib/features/image-gen/core/ImageGenFactory.test.ts`: Kiểm tra khởi tạo singleton providers, alias `"gemini-native"`, và ném lỗi khi provider không hợp lệ.
  - `src/components/ui/IconPicker.test.tsx`: Kiểm tra semantic trigger button, padding `pr-14`, nút Clear sibling độc lập, keyboard navigation, và disabled state.
  - `src/app/features/sidebar/components/SidebarItem.test.tsx`: Kiểm tra rendering, active state, onSelect, onRename, onDelete, conversation export download, focus rings, và 100% Lucide icon classes.
  - `src/app/features/sidebar/components/Sidebar.test.tsx`: Kiểm tra Reference Stability (TC-PERF-01) qua spy component (cả thuận và nghịch), kiểm tra hiển thị song ngữ tiếng Việt không prop drilling (TC-I18N-02).
  - `src/app/features/layout/HeaderBar.test.tsx`: Kiểm tra mock `@/app/features/chat/hooks/useLanguage`, ánh xạ `THEME_GROUP_LABELS` hiển thị nhãn dịch ở cả desktop và mobile (MAJOR-10), counter-test nhóm lạ fallback nguyên văn (MAJOR-10), và accessible theme selector.
- **Verification Gate**:
  - `npm run verify` (`npm run type-check && npm run lint && npm run test:run`) passed 100%.
  - 112 test files passed, 1178 tests passed (0 failures).
  - 0 TypeScript errors.
  - 0 ESLint warnings / errors.

---

## 2026-10-11: Fix -- Plain-text code blocks bị cắt chữ trong chat

- **Root cause**: `react-markdown` v10 không còn truyền prop `inline`, và phần tử con của `<pre>` có `type` là component `code` tùy biến (không phải chuỗi `"code"`). Fenced block không khai báo ngôn ngữ vì vậy rơi xuống nhánh `<pre>` thô, render như inline code (không xuống dòng) và bị `overflow-hidden` của container cắt mất.
- **Fix**: `BubbleMarkdown.tsx` tách `CodeRenderer` thành hàm có tên để `PreBlock` nhận diện được; `SmartCode.tsx` bật `whitespace-pre-wrap break-words` cho block `text` để prompt/template hiển thị trọn câu.

## 2026-10-11: Audit Remediation Phase 3 -- Theming, Mobile/Foldable & Gallery UX

- **Pillar 1: Theming System & WCAG AA Contrast Compliance (THEME-01, THEME-02)**:
  - **Orchid Theme Light Mode Alignment**: Cập nhật theme `orchid` thành tone `"light"` trong `src/lib/config/theme-config.ts` và thiết lập `color-scheme: light;` trong `src/app/styles/themes/_shared/base.css` và `src/app/styles/themes/glassmorphism/orchid.css` để đồng bộ trình duyệt, form controls và thanh cuộn.
  - **Surface Elevation CSS Tokens**: Bổ sung đầy đủ token `--surface-elevated` cho 10 theme bị thiếu (focus themes: `blueprint`, `amber`, `charcoal`, `gold`, `indigo`, `red`, `rose`; RA2 themes: `allied`, `soviet`, `yuri`), triệt tiêu hiện tượng card nền trong suốt hoặc chìm vào nền chính.
  - **Accent Contrast Compliance**: Chuẩn hóa màu chữ trên nút bấm hành động trong `ErrorBoundary.tsx` và `GalleryView.tsx` sang `text-(--accent-foreground)` thay vì raw color `text-white`, kết hợp `focus-visible:ring-2` accessible focus rings.
  - **Automated Mathematical WCAG AA Contrast Suite**: Bổ sung unit test `src/lib/config/theme-config.test.ts` tính toán độ chói tương đối (relative luminance) xác thực 100% (16/16) themes đều đạt tỷ lệ tương phản WCAG AA ≥ 4.5:1 giữa `--accent` và `--accent-foreground`.
- **Pillar 2: Mobile & Foldable Device Optimization (MOB-01, MOB-02, MOB-03, MOB-04)**:
  - **Virtual Keyboard Resizing**: Khai báo `interactiveWidget: "resizes-content"` trong export `viewport` của `src/app/layout.tsx` theo chuẩn W3C VirtualKeyboard API, ngăn bàn phím ảo che khuất thanh chat controls trên mobile/tablet.
  - **Landscape Safe-Area Insets**: Tích hợp các biến CSS safe-area-inset ngang (`--sal`, `--sar`) vào `HeaderBar.tsx` và nhánh non-landing của `ChatControls.tsx` khi xoay ngang máy, kết hợp `md:px-6` để triệt tiêu việc cộng dồn padding hai lần trên desktop.
  - **Foldable Responsive Popovers**: Thiết lập trần chiều rộng `max-w-[min(var(--radix-popover-content-available-width,100vw),calc(100vw-2rem))]` trong `src/components/ui/popover.tsx`, bảo vệ popover không bị tràn viền màn hình ngoài của các thiết bị gập hẹp (như Galaxy Z Fold ~280px).
  - **Drawer Touch Swipe & Snap-to-Origin**: Xây dựng tiện ích cử chỉ `drawerGesture.ts` (9 test cases biên) và tích hợp Framer Motion drag gestures (`drag="x"`, `dragDirectionLock`, `dragConstraints`, `dragElastic`, `dragSnapToOrigin`, `onDragEnd`) cho `Sidebar.tsx`, cho phép vuốt đóng drawer mượt mà và tự động hồi vị về x = 0 nếu không vượt ngưỡng đóng (-80px hoặc vận tốc -300px/s).
- **Pillar 3: Gallery & Image Studio A11y & Interactions (UI-02, UI-03, API-02, A11Y-01)**:
  - **Accessible Floating Close & Bilingual Label (UI-02 / M8)**: Khắc phục lỗi nút đóng modal chi tiết ảnh rỗng icon trong `GalleryView.tsx`. Bổ sung nút floating close bọc trong `div` (`lg:hidden`) và sidebar close button với nhãn song ngữ `closeImageDetails` ("Đóng chi tiết hình ảnh" / "Close image details") trong `vi.ts` và `en.ts`.
  - **Touch Swipe Comparison Slider (UI-03)**: Bổ sung sự kiện vuốt chạm `onTouchStart`, `onTouchMove` và class `touch-none` cho thanh trượt so sánh ảnh trong `ImageCompareModal.tsx`, cho phép thao tác vuốt trơn tru trên màn hình cảm ứng di động.
  - **Image Studio Inclusion in Gallery (API-02 / TC-GAL-04)**: Xác thực API Gallery `/api/gallery` hiển thị ảnh từ Image Studio, loại trừ `USER_TEMPLATES_STORE`, hỗ trợ bộ lọc `favorites=true` và bổ sung test suite kiểm tra query builder trong `src/app/api/gallery/route.test.ts`.
  - **Canvas Keyboard Navigation (A11Y-01)**: Bổ sung `group-focus-within:opacity-100` và `group-focus-within:translate-y-0` cho lớp điều khiển ảnh trong `Canvas.tsx`, giúp người dùng khiếm thị hoặc điều hướng bằng bàn phím (Tab) hiển thị đầy đủ các nút chức năng.
- **Verification Gate**:
  - `npm run verify` (`npm run type-check; npm run lint; npm run test:run`) passed 100%.
  - 106 test files passed, 1138 tests passed (0 failures).
  - 0 TypeScript errors.
  - 0 ESLint warnings / errors.

---

## 2026-10-11: Fix IPv6 Literal Bracket Handling in SSRF Guard for Linux CI

- **SSRF Guard IPv6 Bracket Normalization**:
  - Khắc phục lỗi `ssrfGuard.server.test.ts` trên môi trường Linux CI (GitHub Actions) do `new URL("http://[::1]/status").hostname` trả về chuỗi có chứa ngoặc vuông `[::1]`, khiến `net.isIP("[::1]")` trả về `0` (false) và rơi xuống hàm `dns.promises.lookup("[::1]")` gây lỗi `EAI_NONAME` / `ENOTFOUND` trên Linux glibc `getaddrinfo`.
  - Cập nhật `isIpRestricted` và `validateSafeUrl` trong `src/lib/core/ssrfGuard.server.ts` tự động bóc tách ngoặc vuông cho IPv6 literals trước khi kiểm tra `net.isIP()`, nhận diện chính xác các địa chỉ restricted loopback (`::1`, `fe80::`, `::ffff:`) ngay tại tầng kiểm tra IP trực tiếp mà không cần phân giải DNS.
  - Bổ sung test assertions cho bracketed IPv6 trong `src/lib/core/ssrfGuard.server.test.ts`.
- **Verification Gate**:
  - `npm run verify` passed: 100/100 test files pass, 1088/1088 tests pass.

---

## 2026-10-08: Audit Remediation Phase 2 -- Streaming, RAG & Media Attachments

- **Pillar 1: Streaming Reliability & Provider Normalization (STR-01, STR-02, STR-03)**:
  - **OpenAI Vision Format & Think Tag Sanitization (STR-01)**: Chuẩn hóa tin nhắn có ảnh trong `openai-stream.ts` theo chuẩn OpenAI Vision Spec: chỉ ánh xạ ảnh cho tin nhắn `user`, hạ cấp tin nhắn ảnh của `assistant` trong lịch sử thành văn bản thuần. Lọc bỏ thẻ suy luận `<think>...</think>` khỏi lịch sử tin nhắn để tránh ô nhiễm context.
  - **Gemini Context Cache Preservation (STR-02)**: Bảo toàn tham số `cachedContent` khi thực hiện tool continuation call trong `gemini-stream.ts`.
  - **IME Telex Composition & Streaming Keyboard Guard (STR-03)**: Chặn submit ngoài ý muốn khi gõ Telex tiếng Việt (`isComposing` hoặc `keyCode === 229`) và ngăn ngắt stream khi nhấn phím Enter trên Desktop trong lúc model đang phản hồi.
- **Pillar 2: Reasoning Stream Separation & End-to-End Encryption (M-1, M-6, M-8, M-9, M-10, M-13, M-15)**:
  - **SSE Named Event Wire Protocol**: Tách biệt luồng suy luận thành event SSE chuẩn `event: thinking\ndata: {"type":"thinking","content":"..."}\n\n` trên cả 4 providers (`gemini-stream.ts`, `deepseek-stream.ts`, `anthropic-stream.ts`, `openai-stream.ts`).
  - **Empty Answer Resilience**: Bổ sung cờ `emptyAnswerReason: "length" | "no_content"` trong `post-processing.ts` cho các trường hợp model cạn token hoặc chỉ sinh suy luận mà không có câu trả lời; hiển thị banner hướng dẫn người dùng giảm thinking level.
  - **Data-at-Rest Encryption (AES-GCM)**: Tự động mã hóa `meta.reasoning` trước khi lưu vào CSDL qua `encryptMetaReasoning` và giải mã an toàn khi đọc qua `decryptMetaReasoning` (`messages.ts`, `/api/messages/route.ts`).
  - **UI/UX Reasoning & RAG Citations**: Tích hợp hiển thị khối suy luận thời gian thực và trích dẫn tài liệu Knowledge Base (`ragSources`) ngay trong streaming bubble (`ChatApp.tsx`, `ChatMessagesArea.tsx`, `ChatBubble.tsx`).
- **Pillar 3: RAG Knowledge Base Multipart Upload & Similarity Alignment (RAG-01, RAG-02)**:
  - **Multipart Document Upload (RAG-01)**: Hỗ trợ upload tài liệu trực tiếp qua FormData multipart cho Knowledge Base (`/api/projects/[id]/knowledge`), thiết lập trần payload an toàn 4.5MB (HTTP 413) trước khi đọc body, trích xuất text với giới hạn 400.000 ký tự và cảnh báo `documentTruncatedNotice` cho người dùng.
  - **Vector Similarity Threshold (RAG-02)**: Điều chỉnh ngưỡng tương đồng mặc định từ `0.7` về `0.5` trong `knowledge.server.ts` để cải thiện độ phủ truy hồi ngữ cảnh của RAG.
- **Pillar 4: Project Deletion IDOR Protection (SEC-05)**:
  - Kiểm tra quyền sở hữu project chặt chẽ trước khi xóa (`projects.server.ts`), giới hạn phạm vi xóa và hủy liên kết `conversations` chỉ áp dụng cho tài khoản người dùng hiện tại (`user_id = userId`).
- **Pillar 5: Batch Image Generation Quota & Gatekeeper (SEC-06 / B-1)**:
  - **Atomic Quota Claim-Then-Rollback**: Thiết kế lại `batchGenQuota.ts` với hàm nguyên tử `tryClaimBatchGenSlot` (kiểm tra hạn ngạch, tăng Redis counter và rollback khi provider ném lỗi). Hỗ trợ in-memory dev fallback khi môi trường dev không cấu hình Upstash Redis.
  - **Gatekeeper Hardening**: Bổ sung chốt chặn trạng thái tài khoản fail-closed trong `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`, và `/api/describe-image` (503 `SERVICE_UNAVAILABLE` nếu không tra cứu được hồ sơ, 403 `USER_BLOCKED` nếu tài khoản bị khóa, 403 `ACCESS_PENDING` nếu rank `not_whitelisted`).
- **Pillar 6: Storage-Aware Image Editing & Lean Payloads (API-04 / B-2, M-4)**:
  - **Storage Path Validation**: Tạo `storageValidation.ts` ngăn chặn triệt để directory traversal (`%2e%2e`, `%`, `\`, ký tự điều khiển) và xác thực quyền sở hữu storagePath thông qua bản ghi tin nhắn trong CSDL.
  - **Lean Multi-Turn Payloads**: Loại bỏ hoàn toàn việc truyền chuỗi base64 nặng từ client lên server trong `/api/edit-image-multi` và `EditPanel.tsx`; server tự động tải ảnh nguồn qua Supabase Storage bằng `storagePath` và áp dụng sliding window tối đa 3 lượt ảnh.
- **Verification Gate**:
  - 100 test files passed, 1088 tests passed (0 failures).
  - `npm run type-check`: 0 errors.
  - `npm run lint`: 0 errors, 0 warnings.
  - `npm run verify`: PASS.

---

## 2026-10-08: Gemini Thinking Level Migration & Sampling Parameters Sanitization

- **Google Gemini API Migration (Deprecation Cleanup)**:
  - **Thinking Level Migration**:
    - Chuyển đổi toàn diện sang `thinkingLevel` (`minimal`, `low`, `medium`, `high`) cho họ mô hình Gemini 3+ (`gemini-3-flash-preview`, `gemini-3.1-pro-preview`, `gemini-3.1-flash-lite-preview`).
    - Bảo toàn 100% backward compatibility cho mô hình mặc định `gemini-2.5-flash` qua nhánh `thinkingBudget: -1` (dynamic thinking).
    - Thiết lập bất biến Mutual Exclusion: Tuyệt đối không gửi đồng thời `thinkingLevel` và `thinkingBudget` trong cùng một request config, triệt tiêu nguy cơ lỗi HTTP 400 INVALID_ARGUMENT.
    - Bổ sung hàm thuần `getSupportedGeminiThinkingLevels` và `clampGeminiThinkingLevel` trong `src/lib/core/modelRegistry.ts` làm Single Source of Truth; server tự động kẹp bậc suy luận không được model hỗ trợ (ví dụ `minimal` -> `low` trên `gemini-3.1-pro-preview`).
  - **Sampling Parameters Sanitization**:
    - Loại bỏ hoàn toàn `temperature`, `top_p`, `top_k` khỏi các request gửi tới Gemini API (`gemini-stream.ts`, `autoTitleEngine.ts`, `fileProcessors.ts`).
    - Xóa `temperature?: number` khỏi `ChatStreamParams.config` trong `types.ts` để kích hoạt TypeScript excess property check (Negative Probe).
    - Bảo toàn 100% cấu hình sampling của Anthropic Claude (`temperature: 1` khi thinking, `0.7` khi tắt), OpenAI/Groq (`temperature: 0.7`), và DeepSeek (`temperature: 0.7`).
    - Trong `autoTitleEngine.ts`: sử dụng enum `ThinkingLevel.MINIMAL` từ `@google/genai` cho Gemini 3 để chống tràn token suy luận (Reasoning Token Truncation) và bảo đảm type-check sạch.
  - **Cross-Model UI Harmonization & Pure Derived State**:
    - Trích xuất hàm thuần `getAvailableThinkingLevels` và `getEffectiveThinkingLevel` trong `useThinkingLevel.ts`: loại bỏ hoàn toàn `useEffect` auto-persist phá hủy state của người dùng khi reload trang hoặc ghé qua model không-thinking.
    - Cập nhật `ThinkingLevelSelector.tsx` dựng options theo năng lực model thật (hiển thị `medium` cho Gemini 3.1 Pro), đồng bộ checkmark và nhãn theo `effectiveLevel`.
    - Chuẩn hóa dropdown của Claude sang hiển thị `off/high` nhất quán với `anthropic-stream.ts`.
  - **Co-located Unit Tests & Verification**:
    - Viết mới: `src/lib/core/modelRegistry.test.ts` (10 tests), `src/lib/core/autoTitleEngine.test.ts` (6 tests), `src/lib/features/files/fileProcessors.test.ts` (2 tests).
    - Mở rộng: `src/app/api/chat-stream/streaming/gemini-stream.test.ts` (thêm 5 tests, tổng 6 tests), `src/app/features/chat/components/hooks/useThinkingLevel.test.ts` (thêm 11 tests, tổng 18 tests).
    - `npm run verify` sạch hoàn toàn (type-check + lint + test).

---

## 2026-10-01: Audit Remediation Phase 1 -- Security, Admin Dashboard & Core Fixes

- **Pillar 1: Security Hardening & Zero-Trust Tenant Isolation**:
  - **SEC-01 (IDOR & Storage Traversal)**: Bổ sung xác thực quyền sở hữu `userId` qua 4 điểm sink (`deleteMessage`, `deleteMessageByClientMessageId`, `deleteMessagesIncludingAndAfter`, `/api/gallery/[id]`) và `conversationLoader.ts`. Tạo module `src/lib/features/chat/storageCleanup.ts` kiểm tra nghiêm ngặt tiền tố `${userId}/` và loại trừ directory traversal `..` trước khi gọi `storage.remove()`. Co-located test: `storageCleanup.test.ts` (4 tests).
  - **SEC-02 (RAG Cross-Tenant Context Leak)**: Thêm `.eq("user_id", userId)` vào `getConversationProjectId` trong `ragContext.server.ts`. Bổ sung kiểm tra quyền sở hữu project trước khi gọi `generateEmbedding` và RPC `match_project_knowledge` trong `knowledge.server.ts`. Co-located test: `ragContext.server.test.ts` (11 tests), `knowledge.server.test.ts` (17 tests).
  - **SEC-03 (SSRF Defense)**: Tạo `src/lib/core/ssrfGuard.server.ts` với `fetchSafeImage`. Sử dụng `dns.promises.lookup` và `net.BlockList` ngăn chặn IP loopback, private RFC 1918, link-local, cloud metadata (`169.254.169.254`), CGNAT, ULA và IPv4-mapped IPv6. Manual redirect tối đa 3 hops, tổng deadline 10s, giới hạn streaming 10MB và hủy socket với `body.cancel()`. Bảo vệ `/api/describe-image` và `/api/edit-image`. Co-located test: `ssrfGuard.server.test.ts` (19 tests).
  - **SEC-04 (Safe Math Parsing & Injection Defense)**: Thay thế hoàn toàn `new Function` trong chat function registry `calculate` bằng `src/lib/features/chat/mathParser.ts` (Recursive Descent Parser). Hỗ trợ toán tử `+,-,*,/,%,^,**`, toán tử âm `-(2^2) = -4`, giới hạn lũy thừa `[-50, 50]` và danh sách allowlist hàm `Math`. Co-located test: `mathParser.test.ts` (20 tests), `functionRegistry.test.ts` (6 tests).
- **Pillar 2: Admin Dashboard Integrity & PostgREST Counting**:
  - **ADM-01 & ADM-02 (User Identity & Stats Counting)**: Hỗ trợ cả canonical email và UUID trong `/api/admin/users`. Tra cứu hồ sơ theo ID rồi fallback sang canonical email, cập nhật theo `targetProfile.id` và bump token version theo canonical email. Sửa `/api/admin/stats` chuẩn hóa email lowercase và đếm tin nhắn qua PostgREST join `messages` với `conversations!inner(user_id)`. Co-located test: `admin/users/route.test.ts` (15 tests), `admin/stats/route.test.ts` (5 tests).
  - **ADM-03 (Rank Configs Boundary Validation)**: Ràng buộc số nguyên `int4` `[0, 2147483647]` trên `daily_message_limit`, `max_file_size_mb`, `daily_research_limit` trong `/api/admin/rank-configs`. Đưa `daily_research_limit` vào payload update CSDL. Cập nhật `RankConfigManager.tsx` với fallback an toàn chống `NaN` và vượt ngưỡng int4. Co-located test: `admin/rank-configs/route.test.ts` (16 tests).
- **Pillar 3: Gallery Database Pagination & UI Polish**:
  - **API-01 & API-02 (Gallery Database-Level Pagination)**: Chuyển đổi truy vấn `/api/gallery` sang join PostgREST `messages` với `conversations!inner(user_id, model)` kèm lọc ảnh JSONB, sắp xếp `created_at.desc, id.desc` và phân trang `.range(offset, offset + limit)` trực tiếp tại CSDL, ngăn ngừa tải toàn bộ messages vào RAM. Bao gồm hình ảnh sinh từ Image Studio. Co-located test: `api/gallery/route.test.ts` (22 tests).
  - **UI-01 (CommandPalette Theming)**: Thêm key song ngữ `switchTheme` vào `vi.ts`/`en.ts`. Kết nối lệnh switch theme với hook `useTheme:toggleTheme()`, ngăn chặn reset biến màu CSS. Co-located test: `CommandPalette.test.tsx` (5 tests).
  - **UI-02 (GalleryView Modal Close Button)**: Bổ sung icon `<X />`, `aria-label`, tooltip và focus ring cho nút đóng modal chi tiết ảnh. Co-located test: `GalleryView.test.tsx` (2 tests).
- **Quality Gate & Verification**:
  - 89 test files passed, 975 tests passed (tăng từ 892 lên 975 tests, 0 failed).
  - `npm run type-check`: 0 errors.
  - `npm run lint`: 0 errors, 0 warnings.
  - Cập nhật living documentation `docs/database-schema.md` (mô tả `profiles.id` là canonical email).

---

## 2026-10-01: Foldable Responsive Design, DeepSeek Thinking Recovery & Avatar Enhancement

- **Pillar 1: Foldable & Special Aspect Ratio Responsive Overhaul**:
  - `viewportFit: "cover"` trong `src/app/layout.tsx`. Khai báo CSS custom properties cho Safe Area Insets (`--sat`, `--sar`, `--sab`, `--sal`) và `@media (max-height: 500px)` trong `src/app/styles/themes/_shared/base.css`.
  - Thay thế toàn bộ giả định `h-screen w-screen` bằng `h-dvh w-full overflow-hidden` trên `ChatApp.tsx`. Container query `@container/chat` và padding an toàn trên `scrollRef`, floating controls, `ScrollToBottomButton`, và `ChatControls`.
  - Đồng bộ safe area insets trục ngang (`calc(5rem + var(--sal, 0px))` và `calc(18rem + var(--sal, 0px))` kèm `pr-[var(--sar,0px)]`) cho cả 2 trạng thái aside desktop và mobile drawer trong `Sidebar.tsx`, cùng 3 view vệ tinh dùng chung (`GalleryView.tsx`, `ImageGenStudio.tsx`, `DescribeImageView.tsx`).
  - Cập nhật `dialog.tsx` và `alert-dialog.tsx` với `max-h-[calc(100dvh-2rem)] overflow-y-auto w-[calc(100vw-2rem)] sm:w-full`.
- **Pillar 2: DeepSeek Stream Optimization & 1-Click Thinking Recovery**:
  - Nâng trần `maxOutputTokens` cho `deepseek-v4-pro` từ 16.384 lên `65536` trong `src/lib/core/modelRegistry.ts`.
  - Tạo mới module typed request builder `src/app/api/chat-stream/streaming/deepseek-request-builder.ts`: chuẩn hóa `reasoning.effort` sang `"high"` / `"xhigh"`, định tuyến OpenRouter fallback providers (`Relace`, `Together`, `Novita`, `DeepSeek`), và dọn sạch 100% `any`. Co-located test: `deepseek-request-builder.test.ts` (9 tests).
  - Khắc phục phản hồi rỗng hoàn toàn 0 delta: server phát event SSE `error` `{ code: "empty_response", status: 502 }`, hiển thị banner song ngữ qua `StreamErrorBanner.tsx`.
  - Cơ chế Thinking Recovery Card 1-Click: Khi stream cạn token chỉ có suy nghĩ mà không có câu trả lời, server phát meta event `emptyAnswerNotice` và lưu DB. Client render `EmptyReasoningNotice.tsx` với nút "Tạo lại" và "Tạo lại với suy nghĩ thấp hơn" (tính toán qua `getLowerThinkingLevel`). Backward-compatible với tin nhắn DB cũ qua `parseLegacyNotice`.
  - Co-located tests: `useThinkingLevel.test.ts` (7 tests), `EmptyReasoningNotice.test.tsx` (5 tests), `legacyNotice.test.ts` (4 tests).
- **Pillar 3: High-Fidelity Model Brand Icons & Thinking/Streaming Avatar Animations**:
  - Nâng cấp `ModelAvatar.tsx`: Bộ SVG nhận diện chính hãng với multi-stop brand gradients (Gemini 4-color, Claude Terracotta, DeepSeek Ocean Cyan, OpenAI Emerald, Groq Flame, Generic Brain Violet). Bảo vệ chống xung đột gradient DOM ID thông qua `React.useId()`. Co-located test: `ModelAvatar.test.tsx` (8 tests).
  - Nâng cấp `BubbleAvatar.tsx`: Áp dụng vật lý chuyển động Emil Kowalski, cấu trúc 4-state Precedence (`loading` > `thinking` > `streaming` > `idle`) với thuộc tính DOM `data-state`. Trạng thái suy nghĩ Breathing Pulse (chu kỳ 2.0s, scale [1, 1.05, 1], opacity [0.85, 1, 0.85], aura glow). Gating chống áp dụng hiệu ứng cho tin nhắn lịch sử. Co-located test: `BubbleAvatar.test.tsx` (17 tests).
- **Quality Gate & Verification**:
  - 82 test files passed, 892 tests passed (tăng từ 850 lên 892 tests, 0 failed).
  - `npm run type-check`: 0 errors.
  - `npm run lint`: 0 errors, 0 warnings.
  - Grep probe xác nhận 0 occurrences của `h-screen` trong `ChatApp.tsx`.

---

## 2026-10-01: Update DeepSeek V4.1 Flash Provider Metrics (Relace)

- **Provider Verification & Metrics Sync**: Xác thực cấu hình OpenRouter provider ưu tiên của DeepSeek V4.1 Flash (`deepseek/deepseek-v4.1-flash`) là Relace (`order: ["Relace"]`). Cập nhật thông số chi phí ($0.02/M input, $0.60/M output, $0.02/M cache read) và hiệu năng (latency 1.12s, throughput 51 tps, uptime 99.98%) trong tài liệu kỹ thuật `docs/models.md`. Toàn bộ 5/5 unit tests của `deepseek-stream.test.ts` và 850/850 tests toàn dự án đều pass.

---

## 2026-10-01: File Upload & Chat Attachments System Overhaul

- **Binary Storage Key Fix [C4]**: Chuẩn hóa đường dẫn Supabase Storage chỉ chứa pure ASCII: `${userId}/${conversationId}/${uuid}.${safeExt}`. Giữ nguyên 100% tên file tiếng Việt gốc có dấu trong bảng PostgreSQL `files.filename`.
- **Clean Document Text Extraction [C1 & M7]**:
  - Tích hợp bộ parser tài liệu sạch `src/lib/features/files/documentParsers.ts`: DOCX (`mammoth`), XLSX (`exceljs`), PDF (`pdf-parse` v2 với page cap 200 trang và parser cleanup trong `finally`), text UTF-8, loại bỏ ký tự rác nhị phân NUL (`\u0000`). Chặn hoàn toàn binary garbage / OLE2 (`.doc`, `.xls`, `.ppt`).
  - Tạo migration SQL `database-migrations/20261001000000_clean_corrupted_extracted_text.sql` dọn sạch cache rác nhị phân cũ.
- **Multi-turn Context Injection & Gemini ACTIVE Polling [C2, C3, C5]**:
  - Tái cấu trúc `attachmentProcessor.ts` và `contextBuilder.ts`: chấm dứt việc nhồi toàn bộ 30 file cũ vào `contents[0]`. File của từng message được định tuyến chính xác vào đúng turn tương ứng thông qua `contentsMeta` từ `messages.meta.fileIds`.
  - Phân luồng native multimodal cho Gemini models với Gemini Files API, polling trạng thái `ACTIVE` cho file lớn/video qua `waitForGeminiFileActive` với timeout 15s và AbortSignal. Fallback an toàn sang inline base64 cho hình ảnh và text cho tài liệu.
  - Tính toán token budget chính xác dựa trên `estimateTokens` (chuẩn hóa Unicode tiếng Việt). Chống IDOR triệt để qua kiểm tra `listFiles` theo tenant `userId` + `conversationId`.
- **Draft Conversation Coordinator cho New Chat [U1, MAJOR-7]**:
  - Tạo `src/lib/features/chat/draftConversation.ts` với predicate `shouldClearQueue` và `createDraftCoordinator`.
  - Cho phép người dùng chọn file / drag-drop / paste ngay khi ở trạng thái New Chat (`conversationId === null`). Hàng đợi upload không bị xóa oan khi conversationId chuyển từ `null -> newId`.
- **Database Relationship Synchronization [M1]**:
  - Bổ sung `linkFilesToMessage(userId, conversationId, fileIds, messageId)` trong `fileService.server.ts` với tenant filters an toàn, liên kết `files.message_id` với `messages.id` sau khi lưu user message.
- **Mobile Touch UX & Bilingual i18n [U2, U3, U4]**:
  - Sửa nút xóa file trên `FilePreviewCard.tsx`: bổ sung `pointer-coarse:opacity-100` và kích thước tối thiểu 24×24px tuân thủ WCAG 2.2 cho màn hình cảm ứng.
  - Bổ sung 6 translation keys thiếu vào `src/lib/utils/translations/vi.ts` và `en.ts` (`dropFilesHere`, `confirmClearAll`, `clearAllFiles`, `filesCleared`, `deleteFileFailed`, `noFilesUploaded`). Truyền `t` đối xứng cho `FileLightbox` và `FileManagerPanel`.
- **Co-located Test Suite & Verification**:
  - Bổ sung 5 file test co-located mới: `tokenEstimate.test.ts` (7 tests), `documentParsers.test.ts` (13 tests), `fileValidation.test.ts` (12 tests), `fileService.server.test.ts` (4 tests), `draftConversation.test.ts` (7 tests), `attachmentProcessor.test.ts` (4 tests).
  - Verification: 77 test files passed, 850 tests passed, 0 lint warnings, 0 type errors.

---

## 2026-09-30: Comprehensive UI/UX Audit & Modernization Implementation (Phases 0–3)

- **Phase 0 (Critical P0 Bug Fixes & UX Blockers)**:
  - **LazyModals & Modal Confirm Fix (TC-01)**: Tách `LazyModals.tsx` với latch pattern chống tải thừa modal bundle, chuyển `GemModal` và `PersonaModal` sang `confirm()` từ `confirmStore` với `variant: "danger"` và re-entrancy lock `isConfirmingRef`. Co-located unit tests: `GemModal.test.tsx` (3 tests), `PersonaModal.test.tsx` (3 tests).
  - **Semantic Z-Scale & Glassmorphism Theme Fixes**: Bổ sung thang z-index ngữ nghĩa (`--z-drawer: 60`, `--z-modal: 70`, `--z-popover: 75`, `--z-toast: 80`, `--z-banner: 90`), sửa lỗi các themes glassmorphism (`nebula`, `aqua`, `holo`, `orchid`, `sunset`) tách biệt solid fallback `--surface` và `--surface-gradient`. Đồng bộ z-index trên toàn bộ primitives (`dialog`, `popover`, `select`, `tooltip`, `dropdown-menu`, `alert-dialog`, `IconPicker`, `ToastContainer`, `StreamErrorBanner`, `Sidebar`).
  - **Dead Token Eradication (TC-04)**: Quét sạch 0 occurrences các CSS tokens chết trên toàn bộ `src/`: `--text-muted` -> `--text-secondary`, `--surface-base` -> `--surface`, `--surface-hover` -> `--control-bg-hover`, `--border-hover` -> `--control-border`, `--text-tertiary` -> `--text-secondary`, `--primary-hover` & `--primary-foreground` -> `bg-(--accent) text-(--accent-foreground) hover:brightness-110`.
  - **Language Hydration & Side-Effect Explosion Fix (TC-07)**: Sửa `LanguageUpdater.tsx` theo chuẩn read-first, write-after latch pattern `const [hasHydrated, setHasHydrated] = useState(false)` chống ghi đè cài đặt tiếng Việt thành tiếng Anh khi reload. Loại bỏ side-effect ghi đè `localStorage` trong `useLanguage.ts` (loại bỏ 71 re-writes trên mount). Co-located test: `LanguageUpdater.test.tsx` (2 tests).
  - **Navigation & Error Feedback (TC-06, TC-08, TC-09)**: Sửa điều hướng deep research gọi `setSelectedConversationIdAndUrl(id)`. Thêm `toast.error()` và `logger.error()` với symmetric translation keys vào `KnowledgePanel.tsx`, `ProjectNode.tsx`. Khóa `isSubmittingRef` chống double-submit trong `InputForm.tsx`.
- **Phase 1 (Safe P1 - Performance & Modular Extraction)**:
  - **Typewriter Module (TC-02)**: Tạo `src/lib/features/chat/typewriter.ts` với hàm thuần `computeCharsToTake`, hằng số `BASE_CHARS_PER_TICK = 2`, `MIN_INTERVAL_MS = 30`. Co-located test: `typewriter.test.ts` (5 tests). Tạo hook `useTypewriterBuffer.ts` tích hợp vào `useChatStreamController.ts`.
  - **Virtualization Module & useChatScroll (TC-03a,b,c,d)**: Tạo `src/lib/features/chat/virtualization.ts` (prefix-sum `createSizeCache`, `computeVisibleRange`, `calculateVirtualPadding`, conditional `computeScrollCompensation`). Feature flag: `ENABLE_VIRTUALIZED_CHAT = false` an toàn trong `constants.ts`. Co-located test: `virtualization.test.ts` (5 tests). Cập nhật `useChatScroll.ts` với `isAtBottom`, `unreadCount`, `scrollToBottom`.
  - **ChatMessagesArea Component Extraction**: Tách khối render danh sách tin nhắn từ `ChatApp.tsx` thành `src/app/features/chat/components/ChatMessagesArea.tsx` (280 dòng), hỗ trợ cả chế độ ảo hóa lẫn fallback map, bao bọc toàn bộ logic hiển thị tin nhắn, nhánh hội thoại, ngữ cảnh ẩn, và streaming bubble. Co-located test: `ChatMessagesArea.test.tsx` (4 tests).
  - **Markdown & HeaderBar Optimization**: Hoãn thực thi `rehypeHighlight` trong `BubbleMarkdown.tsx` khi `isStreaming` đang chạy để tránh lag main-thread. Thay thế `next/dynamic` bằng direct Lucide icon imports trong `HeaderBar.tsx` tránh layout shift FOIC.
- **Phase 2 (P2 - Accessibility & UI Polish)**:
  - Nâng cấp typography <12px thành `text-xs` (12px) trên `ChatApp.tsx`, `HeaderBar.tsx`.
  - Bổ sung `aria-expanded` và `aria-label` cho `SidebarSection.tsx` và `SidebarItem.tsx`.
  - Tạo `ScrollToBottomButton.tsx` với icon ChevronDown, badge số lượng tin nhắn chưa đọc, animation Framer Motion. Co-located test: `ScrollToBottomButton.test.tsx` (4 tests).
- **Phase 3 (P3 - Feature Enhancements)**:
  - **Command Palette (`Cmd+K` / `Ctrl+K`)**: Tạo `src/app/features/chat/components/CommandPalette.tsx` hỗ trợ tìm kiếm nhanh tác vụ (New chat, Switch theme, Change language, Keyboard shortcuts) và nhảy nhanh đến các cuộc trò chuyện gần đây qua bàn phím. Co-located test: `CommandPalette.test.tsx` (4 tests).
  - **Keyboard Shortcuts Modal (`?`)**: Tạo `src/app/features/chat/components/KeyboardShortcutsModal.tsx` hiển thị bảng phím tắt tiện ích chuẩn Vikini. Co-located test: `KeyboardShortcutsModal.test.tsx` (2 tests).
  - Bổ sung đầy đủ cặp từ khóa đa ngôn ngữ đối xứng (`commandPalette`, `keyboardShortcuts`, v.v.) trong `vi.ts` và `en.ts`.
- **Quality Gates Verification**:
  - `npm run type-check`: 0 errors.
  - `npm run lint`: 0 errors, 0 warnings.
  - `npm run test:run`: 71 test files passed, 803 tests passed, 0 failures.
  - `npm run build`: Production build thành công 100% (22 static/dynamic routes).

---

## 2026-09-29: Docs, Rules & Agents Restructuring (Revision 6)

- Tái cấu trúc toàn diện thư mục docs và hạ tầng tác tử theo chuẩn Diátaxis và Agent-Ready 2026.
- Tạo mới navigation hubs: docs/README.md, .agents/README.md, .agents/skills/README.md.
- Cắt giảm dung lượng CHANGELOG.md từ 138 KB xuống ~33.5 KB; lưu trữ 74 mục cũ sang docs/archive/CHANGELOG-legacy.md.
- Hợp nhất context.md vào overview.md; chuyển model routing guide sang .agents/README.md.
- Chuẩn hóa toàn bộ tham chiếu nội bộ sang tiền tố .agents/ và sửa lỗi chính tả trong tiền tố quy tắc tác tử.
- Dọn dẹp thư mục rác reviewer backup và chuẩn hóa tài liệu superpowers cũ sang docs/specs/ và docs/archive/plans/.

## 2026-09-29: Supabase CLI TypeGen Automation & Immutable Gemini Embedding 2 Migration

- **Supabase CLI & Type Generation Automation**:
  - Nâng cấp `supabase` CLI trong `devDependencies` lên `v2.118.0`.
  - Thiết lập lệnh `npm run db:types` tự động sinh file `src/types/database.types.ts` trực tiếp từ schema remote Supabase.
  - Cấu hình `.gitignore`, `.prettierignore`, và `eslint.config.mjs` bảo vệ file types tự sinh.
- **Thống Nhất Mô Hình Embedding Duy Nhất `gemini-embedding-2` (3072d)**:
  - Loại bỏ hoàn toàn `text-embedding-004` (đã deprecate/ngừng hỗ trợ), thống nhất duy nhất `gemini-embedding-2` (API endpoint: `gemini-embedding-2-preview`) với số chiều cố định 3072.
  - Tạo migration DDL `supabase/migrations/20260928180000_unify_gemini_embedding_2.sql` bọc trong transaction `BEGIN; ... COMMIT;`:
    - Đánh dấu `status = 'error'` cho các documents có chunks bị lệch số chiều.
    - Xóa sạch các chunks ≠ 3072 chiều.
    - Khóa cứng số chiều cột qua `ALTER TABLE knowledge_chunks ALTER COLUMN embedding TYPE VECTOR(3072);`.
    - Đặt `NOT NULL`, `DEFAULT 'gemini-embedding-2'`, và `CHECK` constraint trên cả 2 bảng `projects` và `knowledge_documents`.
    - Cập nhật RPC `match_project_knowledge` giữ nguyên 100% chữ ký và cột trả về `filename TEXT`, bổ sung guard `vector_dims(kc.embedding) = 3072`.
- **Sửa Lỗi Native Batching Của Google GenAI SDK (`@google/genai` 2.10.0)**:
  - Khắc phục lỗi SDK tự động gộp mảng `string[]` thành 1 user Content duy nhất dẫn đến việc Gemini chỉ trả về 1 vector cho cả batch.
  - Chuyển sang định dạng Content parts chuẩn xác: `contents: subBatch.map((text) => ({ role: "user", parts: [{ text }] }))`.
  - Phân định rõ ràng chiến lược retry: Search query retry tối đa 1 lần, Batch upload retry tối đa 3 lần với exponential backoff.
- **Bảo Vệ Tính Bất Biến & Type Safety (Strict 400 Rejection)**:
  - Nghiêm cấm client truyền `embedding_model` qua API routes (`POST /api/projects`, `PATCH /api/projects/[id]`, `POST /api/projects/[id]/knowledge`), lập tức trả về HTTP 400 `ValidationError`.
  - Triển khai singleton typed client `getTypedSupabaseAdmin()` bảo toàn 100% fallback biến môi trường `pickFirstEnv`.
  - Xây dựng mapper function `toProject(row)` bảo vệ toàn bộ dữ liệu trả về khỏi kiểu `string | null` của Supabase CLI.
  - Giữ nguyên singleton client untyped `getSupabaseAdmin()` tại `knowledge.server.ts` để tương thích hoàn hảo với `ChunkMetadata`.
- **Pre-Insert Validation & 2 Tầng Hook Dọn Dẹp (Auto-Cleanup)**:
  - Giới hạn tải: File tối đa 5MB, tài liệu tối đa 500 chunks (~350–400 KB text) được validate TRƯỚC KHI insert DB nhằm tránh rò rỉ quota tài liệu.
  - Bổ sung hàm `cleanupStuckProcessingDocuments()` tự động đánh dấu lỗi các tài liệu kẹt trạng thái `processing` quá 15 phút.
  - Tích hợp 2 tầng dọn dẹp: Opportunistic cleanup trong handler GET `/api/projects/[id]/knowledge` (sau khi verify project) và Cron cleanup định kỳ trong `/api/cron/cleanup` qua `Promise.allSettled`.
- **Làm Sạch UI & Bộ Từ Điển Song Ngữ**:
  - Dọn sạch UI bộ chọn model tại `CreateProjectModal.tsx` và `projectStore.ts`.
  - Xóa bỏ 4 translation keys thừa không còn sử dụng trong `vi.ts` và `en.ts`.
- **Bộ Kiểm Thử Co-Located Đạt Chuẩn 100%**:
  - Bổ sung 3 file test co-located mới:
    - [`src/lib/features/projects/embedding.server.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/embedding.server.test.ts) (15 tests)
    - [`src/lib/features/projects/projects.server.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/projects.server.test.ts) (13 tests)
    - [`src/lib/features/projects/knowledge.server.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/knowledge.server.test.ts) (16 tests)
  - Cập nhật 4 test suites API routes hiện hữu: `projects/route.test.ts`, `projects/[id]/route.test.ts`, `knowledge/route.test.ts`, `cleanup/route.test.ts`.
  - Vượt qua Verification Gate Tier 2 (`npm run verify`): 59/59 test files pass, 760/760 tests pass, 0 type errors, 0 lint errors.
- **Files Modified & Added**:
  - [NEW] [`supabase/migrations/20260928180000_unify_gemini_embedding_2.sql`](file:///c:/Users/wyemh/vikini/supabase/migrations/20260928180000_unify_gemini_embedding_2.sql)
  - [NEW] [`scripts/smoke-embedding.ts`](file:///c:/Users/wyemh/vikini/scripts/smoke-embedding.ts)
  - [NEW] [`src/types/database.types.ts`](file:///c:/Users/wyemh/vikini/src/types/database.types.ts)
  - [NEW] [`src/lib/features/projects/embedding.server.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/embedding.server.test.ts)
  - [NEW] [`src/lib/features/projects/projects.server.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/projects.server.test.ts)
  - [NEW] [`src/lib/features/projects/knowledge.server.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/knowledge.server.test.ts)
  - [MODIFY] [`package.json`](file:///c:/Users/wyemh/vikini/package.json)
  - [MODIFY] [`.gitignore`](file:///c:/Users/wyemh/vikini/.gitignore)
  - [MODIFY] [`.prettierignore`](file:///c:/Users/wyemh/vikini/.prettierignore)
  - [MODIFY] [`eslint.config.mjs`](file:///c:/Users/wyemh/vikini/eslint.config.mjs)
  - [MODIFY] [`src/types/projects.ts`](file:///c:/Users/wyemh/vikini/src/types/projects.ts)
  - [MODIFY] [`src/lib/core/supabase.server.ts`](file:///c:/Users/wyemh/vikini/src/lib/core/supabase.server.ts)
  - [MODIFY] [`src/lib/features/projects/embedding.server.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/embedding.server.ts)
  - [MODIFY] [`src/lib/features/projects/projects.server.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/projects.server.ts)
  - [MODIFY] [`src/lib/features/projects/knowledge.server.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/projects/knowledge.server.ts)
  - [MODIFY] [`src/app/api/cron/cleanup/route.ts`](file:///c:/Users/wyemh/vikini/src/app/api/cron/cleanup/route.ts)
  - [MODIFY] [`src/app/api/projects/[id]/knowledge/route.ts`](file:///c:/Users/wyemh/vikini/src/app/api/projects/[id]/knowledge/route.ts)
  - [MODIFY] [`src/app/api/projects/route.ts`](file:///c:/Users/wyemh/vikini/src/app/api/projects/route.ts)
  - [MODIFY] [`src/app/api/projects/[id]/route.ts`](file:///c:/Users/wyemh/vikini/src/app/api/projects/[id]/route.ts)
  - [MODIFY] [`src/components/features/projects/CreateProjectModal.tsx`](file:///c:/Users/wyemh/vikini/src/components/features/projects/CreateProjectModal.tsx)
  - [MODIFY] [`src/lib/store/projectStore.ts`](file:///c:/Users/wyemh/vikini/src/lib/store/projectStore.ts)
  - [MODIFY] [`src/lib/utils/translations/en.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/en.ts)
  - [MODIFY] [`src/lib/utils/translations/vi.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/vi.ts)
  - [MODIFY] [`docs/database-schema.md`](file:///c:/Users/wyemh/vikini/docs/database-schema.md)
  - [MODIFY] [`docs/contracts.md`](file:///c:/Users/wyemh/vikini/docs/contracts.md)
  - [MODIFY] [`docs/features.md`](file:///c:/Users/wyemh/vikini/docs/features.md)
  - [MODIFY] [`docs/lessons-learned.md`](file:///c:/Users/wyemh/vikini/docs/lessons-learned.md)

## 2026-09-28: Fix Streaming Abort and Interruption Text Loss with Partial Persistence

- **Streaming Abort & Disconnection Text Loss Fix**:
  - Resolved issue where clicking Stop (red square button) or experiencing connection drops/timeouts caused streamed response text to vanish from the chat interface.
  - Implemented client-side partial message finalization with state preservation (`isPartial: true`, `aborted: true`) and seamless background sync via `POST /api/messages`.
  - Added "Complete beats Partial" rule in `upsertMessage` to guarantee completed answers are never accidentally downgraded by delayed partial syncs.
  - Added an in-memory tombstone cache with 60-second TTL to prevent late-arriving stream chunks or aborted responses from resurrecting deleted or regenerated messages.
  - Added server-side stream abort detection across all 4 providers (Gemini, Anthropic, OpenAI, DeepSeek) with safety nets before `processPostStream` and in exception handlers.
  - Balanced `<think>` tags via `ensureBalancedThinkTags` so unclosed reasoning blocks do not corrupt Markdown rendering when interrupted.
  - Added "Tiếp tục" (Continue) action button and prompt extension for interrupted assistant messages, along with UI status badges ("Đã dừng", "Bị gián đoạn", "Đang lưu...", "Lưu thất bại — Thử lưu lại").
- **Files Modified & Added**:
  - [NEW] [`src/lib/features/chat/thinkTags.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/chat/thinkTags.ts) & [`thinkTags.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/chat/thinkTags.test.ts)
  - [NEW] [`src/lib/features/chat/messageMerge.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/chat/messageMerge.ts) & [`messageMerge.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/chat/messageMerge.test.ts)
  - [NEW] [`src/app/api/messages/route.ts`](file:///c:/Users/wyemh/vikini/src/app/api/messages/route.ts) & [`route.test.ts`](file:///c:/Users/wyemh/vikini/src/app/api/messages/route.test.ts)
  - [NEW] [`src/app/api/chat-stream/streaming/gemini-stream.test.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/gemini-stream.test.ts)
  - [NEW] [`src/app/features/chat/components/hooks/useChatStreamController.test.ts`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/hooks/useChatStreamController.test.ts)
  - [MODIFY] [`src/lib/features/chat/messages.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/chat/messages.ts) & [`messages.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/chat/messages.test.ts)
  - [MODIFY] [`src/app/api/chat-stream/streaming/gemini-stream.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/gemini-stream.ts)
  - [MODIFY] [`src/app/api/chat-stream/streaming/anthropic-stream.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/anthropic-stream.ts)
  - [MODIFY] [`src/app/api/chat-stream/streaming/openai-stream.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/openai-stream.ts)
  - [MODIFY] [`src/app/api/chat-stream/streaming/deepseek-stream.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/deepseek-stream.ts)
  - [MODIFY] [`src/app/features/chat/components/hooks/useChatStreamController.ts`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/hooks/useChatStreamController.ts)
  - [MODIFY] [`src/app/features/chat/components/ChatBubble.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/ChatBubble.tsx)
  - [MODIFY] [`src/app/features/chat/components/MessageActions.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/MessageActions.tsx)
  - [MODIFY] [`src/app/features/chat/components/ChatApp.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/ChatApp.tsx)
  - [MODIFY] [`src/lib/utils/translations/vi.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/vi.ts) & [`en.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/en.ts)

## 2026-09-27: Upgrade Multi-Agent Governance & Code Freeze Guard from Project AURORA (Revision 5)

- **Machine-Enforced Code Freeze Guard**:
  - Triển khai hook tự động `PreToolUse` tại `.agents/hooks.json` và `.agents/scripts/code-freeze-guard.js` (cô lập native ESM qua `.agents/scripts/package.json` và strict typing `// @ts-check`).
  - Áp dụng chính sách **Scoped Protection (Phương án 2)**: Sau khi plan được duyệt (`[PLAN_APPROVED]`), tự động cho phép ghi vào UI components/hooks và feature code; luôn khóa và yêu cầu xác nhận (`ask`) đối với các file nhạy cảm: `*.server.ts`, database migrations, cấu hình hạ tầng test `TEST_INFRA_FILES`, và file test chịu Test Integrity Guard.
  - Tích hợp Test Integrity Guard: Phát hiện và cảnh báo hành vi làm yếu test (giảm `expect()`, thêm `.skip`/`.only`/`xit`/`fit`/`.fails`, nới lỏng matcher, thêm `try/catch`).
  - Chống bypass artifact 4 lớp: Bắt buộc đường dẫn tuyệt đối `path.isAbsolute()`, kiểm tra thoát repo `toRepoRelative() === null`, chuẩn hóa `ARTIFACT_ROOT`, kiểm tra đuôi an toàn (`.md`, `.json`, `scratch/*`), cấm file thực thi.
  - Bổ sung bộ unit test toàn diện `.agents/scripts/code-freeze-guard.test.ts` (64 tests) bao phủ 100% kịch bản.
- **Nâng Cấp Thẩm Quyền & Bộ 3 Vệ Tinh Cho `@reviewer`**:
  - Thêm quyền `run_command` kiểm chứng read-only trong frontmatter `reviewer/agent.md`.
  - Tạo `.agents/agents/reviewer/allowlist.md`: Quy định 4 nhóm lệnh được phép (Verification suite, Wiring probes, Semantic probes in-memory, Git read-only).
  - Tạo `.agents/agents/reviewer/evidence-bar.md`: Quy chuẩn 4 loại bằng chứng bắt buộc (`[CMD]`, `[SRC]`, `[ADV]`, `[URL]`), quy trình Negative Probe cho Zod/RLS/Redis, Adversarial Timeline 4 trục.
  - Tạo `.agents/agents/reviewer/mental-simulation.md`: 6 kịch bản đối kháng S1–S6 (Cold-start, SSE streaming teardown, Supabase PostgreSQL temporal logic, cross-task state, 3-tier auth, external resilience & serverless execution cap 800s/60s/30s) và Domain Open Inquiry bản địa hóa 100% cho Vikini.
  - Cập nhật quy trình 7 bước tuần tự và cơ chế công bố `[FALLBACK_MODEL]`.
- **Nâng Cấp Subagent `@qa` và `@planner`**:
  - `@qa` (`qa/agent.md`): Thống nhất taxonomy lỗi `[BLOCKER]`, `[MAJOR]`, `[MINOR]`; thiết lập quy trình 7 bước; bổ sung Bước 3 Verification Gate (fail-fast: dừng ngay và xuất `[QA_FAILED]` nếu verify thất bại, không soi code); Bước 4 bảo tồn 100% tiêu chuẩn riêng của Vikini (co-located tests, bilingual `04-bilingual.md`, `toast.error()`, file size 150–400 dòng, SSE stream abort cleanup, Zustand/SWR race conditions); Bước 6 Test Integrity Audit chống specification gaming; bổ sung allowlist lệnh và Post-[QA_FAILED] Flow.
  - `@planner` (`planner/agent.md`): Thêm `replace_file_content` vào tools, quy định mục Test Contract bắt buộc, nhận diện Circuit Breaker dừng sau 3 vòng lặp, và cơ chế `[NEEDS_PRODUCT_DECISION]` với default assumption.
- **Cập Nhật Bộ Rules Quản Trị Cốt Lõi**:
  - `rules/01-coding.md`: Bổ sung Bảng Trạng Thái Cưỡng Chế (Enforcement Status: máy chặn vs máy hỏi vs kỷ luật) phản ánh trung thực cấu hình linter/compiler Vikini.
  - `rules/02-quality.md`: Bổ sung lưu ý PowerShell 5.1 (dùng `;` thay vì `&&` khi chạy chuỗi lệnh thủ công); quy chuẩn Governance-only changes; Giao thức phân loại lỗi test Loại A/B/C và cấm nới test; phân định ranh giới giữa `workflows/audit.md` và tác tử on-demand `@qa`.
  - `rules/05-plan-review.md`: Tích hợp hook Code Freeze Scoped Protection; chính xác hóa Circuit Breaker (Orchestrator dừng chuỗi sau 3 vòng lặp revision thất bại, tổng hợp lỗi tồn đọng trình User); bắt buộc công bố model fallback.
- **Cập Nhật Tài Liệu Hệ Thống**:
  - `docs/architecture.md`: Cập nhật Section 7 (Multi-Agent Governance Architecture) bổ sung đầy đủ các cơ chế mới.
- **Files Modified & Added**:
  - [NEW] [`.agents/scripts/package.json`](file:///c:/Users/wyemh/vikini/.agents/scripts/package.json)
  - [NEW] [`.agents/scripts/code-freeze-guard.js`](file:///c:/Users/wyemh/vikini/.agents/scripts/code-freeze-guard.js)
  - [NEW] [`.agents/scripts/code-freeze-guard.test.ts`](file:///c:/Users/wyemh/vikini/.agents/scripts/code-freeze-guard.test.ts)
  - [NEW] [`.agents/agents/reviewer/allowlist.md`](file:///c:/Users/wyemh/vikini/.agents/agents/reviewer/allowlist.md)
  - [NEW] [`.agents/agents/reviewer/evidence-bar.md`](file:///c:/Users/wyemh/vikini/.agents/agents/reviewer/evidence-bar.md)
  - [NEW] [`.agents/agents/reviewer/mental-simulation.md`](file:///c:/Users/wyemh/vikini/.agents/agents/reviewer/mental-simulation.md)
  - [NEW] [`.agents/hooks.json`](file:///c:/Users/wyemh/vikini/.agents/hooks.json)
  - [MODIFY] [`.agents/agents/reviewer/agent.md`](file:///c:/Users/wyemh/vikini/.agents/agents/reviewer/agent.md)
  - [MODIFY] [`.agents/agents/qa/agent.md`](file:///c:/Users/wyemh/vikini/.agents/agents/qa/agent.md)
  - [MODIFY] [`.agents/agents/planner/agent.md`](file:///c:/Users/wyemh/vikini/.agents/agents/planner/agent.md)
  - [MODIFY] [`.agents/rules/01-coding.md`](file:///c:/Users/wyemh/vikini/.agents/rules/01-coding.md)
  - [MODIFY] [`.agents/rules/02-quality.md`](file:///c:/Users/wyemh/vikini/.agents/rules/02-quality.md)
  - [MODIFY] [`.agents/rules/05-plan-review.md`](file:///c:/Users/wyemh/vikini/.agents/rules/05-plan-review.md)
  - [MODIFY] [`docs/architecture.md`](file:///c:/Users/wyemh/vikini/docs/architecture.md)
  - [MODIFY] [`docs/CHANGELOG.md`](file:///c:/Users/wyemh/vikini/docs/CHANGELOG.md)

## 2026-09-27: Fix Mobile & Short Viewport Sidebar Scroll Failure

- **Bug Fix**: Resolved issue where sidebar chat list and footer could not be scrolled down or accessed on mobile devices and short desktop windows.
- **Root Cause & Technical Highlights**:
  - **Single Scroll Flow Architecture (Option A)**:
    - Desktop: Kept navigation links (`+ New Chat`, `Chat`, `Explore Gems`, `Manage Personas`, `Image Studio`, `Gallery`) fixed at the top, while unifying Projects and Your chats into a single flexible scroll container (`flex-1 min-h-0 overflow-y-auto pr-1 pb-2 custom-scrollbar`).
    - Mobile: Unified all navigation items, Projects, and Your chats into a single continuous scroll area so users can swipe smoothly through the entire drawer without fragmentation or 0px container collapse.
  - **Mobile Drawer Polish**:
    - Reduced excessive drawer padding from `p-6 pb-24` (120px) to `p-5 pb-16` (80px), preserving safe spacing for iOS Safari bottom toolbar while reclaiming vertical space for chat history.
    - Added missing `X` icon inside the mobile drawer close button (`Dialog.Close`).
    - Raised mobile drawer to `z-[60]` and overlay to `z-[55]`, and hid `FloatingMenuTrigger` when `mobileOpen` is active to eliminate UI overlap.
  - **Cross-Browser Theme-Aware Custom Scrollbar**:
    - Added `.custom-scrollbar` utility in `src/app/styles/themes/_shared/utilities.css` using 5px Webkit scrollbars and `@supports not selector(::-webkit-scrollbar)` for Firefox, ensuring Chrome 121+ does not disregard custom width/color rules.
    - Supports the 8 components already referencing `.custom-scrollbar`.
  - **Collapsed Desktop Sidebar Cleanup**:
    - Removed redundant `flex-1` placeholder that split sidebar height 50/50 in collapsed mode; cleanly anchored border-t to the footer.
- **Testing & Verification**:
  - Added new unit test file [`Sidebar.test.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/sidebar/components/Sidebar.test.tsx) testing desktop scroll container, collapsed mode, and mobile drawer.
  - Full Tier 2 quality gate (`npm run verify`: type-check + lint + 618 vitest tests) passed with 0 errors.
- **Files Modified & Added**:
  - [MODIFY] [`src/app/features/sidebar/components/Sidebar.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/sidebar/components/Sidebar.tsx)
  - [MODIFY] [`src/app/features/chat/components/ChatApp.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/ChatApp.tsx)
  - [MODIFY] [`src/app/styles/themes/_shared/utilities.css`](file:///c:/Users/wyemh/vikini/src/app/styles/themes/_shared/utilities.css)
  - [NEW] [`src/app/features/sidebar/components/Sidebar.test.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/sidebar/components/Sidebar.test.tsx)
  - [NEW] [`docs/plans/2026-09-27-mobile-sidebar-scroll-fix-implementation-plan.md`](file:///c:/Users/wyemh/vikini/docs/plans/2026-09-27-mobile-sidebar-scroll-fix-implementation-plan.md)
  - [MODIFY] [`docs/lessons-learned.md`](file:///c:/Users/wyemh/vikini/docs/lessons-learned.md)

## 2026-09-17: Adopt Multi-Agent Subagent Architecture (Planner, Reviewer, QA) from Project AURORA

- **Architecture & System Governance**: Tích hợp toàn diện hệ thống phối hợp đa tác tử (Multi-Agent System) chuẩn Antigravity 2.0 từ Project AURORA, thiết lập quy trình kiểm soát chất lượng khép kín với các cơ chế cưỡng chế bất biến:
  - **Subagent `@planner`** (`.agents/agents/planner/agent.md`): Sử dụng mô hình `gemini-3.8-flash`, trang bị 7 công cụ chuẩn bao gồm tra cứu trực tuyến (`search_web`, `read_url_content`) để cập nhật API năm 2026, thiết kế kế hoạch bám sát nguyên tắc Minimal Diffs, ghi kế hoạch vào `docs/plans/` và xử lý Revision Loop in-place.
  - **Subagent `@reviewer`** (`.agents/agents/reviewer/agent.md`): Sử dụng mô hình `claude-4.6-opus` (tự động Fallback sang `gemini-3.8-flash` khi chạm HTTP 429), trang bị 6 công cụ Read-Only & Online Grounding, áp dụng Severity Rubric 3 cấp độ (`[BLOCKER]`, `[MAJOR]`, `[MINOR]`), nắm giữ thẩm quyền Gatekeeper duy nhất cấp token `[PLAN_APPROVED]`.
  - **Subagent `@qa`** (`.agents/agents/qa/agent.md`): Sử dụng mô hình `claude-4.6-opus` (Fallback `gemini-3.8-flash`), hoạt động ở chế độ On-Demand (chỉ kích hoạt khi người dùng gõ `@qa`), thẩm định 4 giai đoạn độc lập: Plan Compliance, Deep Bug Hunting, Actionable Improvements và xuất báo cáo `[QA_PASSED]` / `[QA_FAILED]`.
  - **Quy tắc điều phối `05-plan-review.md`**: Ban hành quy tắc Plan-Review-Revise Loop với 3 cơ chế cưỡng chế cốt lõi:
    1. _Strict Code Freeze_: Cấm chạm source code trước khi có thẻ `[PLAN_APPROVED]`.
    2. _Zero-Self-Execution_: Orchestrator cấm tự lập kế hoạch trên luồng chính, bắt buộc 100% ủy quyền cho `@planner`.
    3. _Uninterrupted Execution Chain_: Chuỗi task ➔ planner ➔ reviewer chạy tự động liên tục, cấm ngắt quãng hỏi người dùng trước khi có thẻ phê duyệt.
    4. _Pre-Flight Gate_: Kiểm tra bắt buộc 3 cổng (Plan Persistence, Reviewer Dispatch, Approval Token) trước khi xin phép mở khóa code.
  - **Thư mục lưu trữ `docs/plans/`**: Khởi tạo cấu trúc lưu vết kế hoạch thực thi dài hạn.
  - **Tài liệu hóa**: Cập nhật `00-core.md`, `02-quality.md`, và bổ sung Section 7 vào `docs/architecture.md`.
- **Files Modified & Added**:
  - [NEW] [`.agents/agents/planner/agent.md`](file:///c:/Users/wyemh/vikini/.agents/agents/planner/agent.md)
  - [NEW] [`.agents/agents/reviewer/agent.md`](file:///c:/Users/wyemh/vikini/.agents/agents/reviewer/agent.md)
  - [NEW] [`.agents/agents/qa/agent.md`](file:///c:/Users/wyemh/vikini/.agents/agents/qa/agent.md)
  - [NEW] [`.agents/rules/05-plan-review.md`](file:///c:/Users/wyemh/vikini/.agents/rules/05-plan-review.md)
  - [NEW] [`docs/plans/README.md`](file:///c:/Users/wyemh/vikini/docs/plans/README.md)
  - [NEW] [`docs/plans/2026-09-17-multi-agent-system-implementation-plan.md`](file:///c:/Users/wyemh/vikini/docs/plans/2026-09-17-multi-agent-system-implementation-plan.md)
  - [MODIFY] [`.agents/rules/00-core.md`](file:///c:/Users/wyemh/vikini/.agents/rules/00-core.md)
  - [MODIFY] [`.agents/rules/02-quality.md`](file:///c:/Users/wyemh/vikini/.agents/rules/02-quality.md)
  - [MODIFY] [`docs/architecture.md`](file:///c:/Users/wyemh/vikini/docs/architecture.md)

## 2026-09-16: Implement "Branch In New Chat" (Conversation Branching) Feature

- **Feature**: Added **Branch In New Chat** capability to Vikini, allowing users to fork any conversation from a specific message node into an independent new conversation session.
- **Architecture & Technical Highlights**:
  - **Hybrid Snapshot Fork Model**: Clones conversation history up to the target message node ($M_1 \dots M_k$) directly at the database level, preserving AES encrypted content without plaintext exposure in memory.
  - **Turn Isolation & AI Context Retention**: Only the branched turn (user prompt + assistant answer) is displayed on the user's interface, keeping the view clean. All older prior messages are tagged with `isContextOnly: true` and fed seamlessly to the LLM backend, preserving 100% conversational intelligence and prefix KV cache reuse.
  - **Contextual Branch Title**: Auto-generates the branch conversation title from the branched user prompt for immediate topic recognition.
  - **Genealogy Tracking**: Added `parent_conversation_id` and `forked_from_message_id` columns with indexes on the `conversations` table.
  - **API Route**: Created `POST /api/conversations/[id]/branch` with RFC 4122 UUID validation, authentication checks, and cache invalidation.
  - **UI/UX**:
    - Added `GitFork` action button to `MessageActions.tsx` with loading state and bilingual tooltips.
    - Integrated with `ChatBubble.tsx` and `ChatApp.tsx`.
    - Implemented subtle **Origin Breadcrumb** at the top of branched conversations linking back to the parent conversation.
    - Added prior context notification badge indicating background context retained for AI.
  - **Bilingual**: Full English and Vietnamese translations added for action buttons, notifications, and breadcrumbs.
- **Files Modified & Added**:
  - [`20260916_add_conversation_branching.sql`](file:///c:/Users/wyemh/vikini/supabase/migrations/20260916_add_conversation_branching.sql): Added migration script for branching columns and index.
  - [`database-schema.md`](file:///c:/Users/wyemh/vikini/docs/database-schema.md): Updated ERD and Section 2.3 `conversations` documentation.
  - [`conversations.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/chat/conversations.ts): Added `branchConversation` domain logic and updated `Conversation` types & mappers.
  - [`conversations.test.ts`](file:///c:/Users/wyemh/vikini/src/lib/features/chat/conversations.test.ts): Added unit tests for branching mappers.
  - [`branch/route.ts`](file:///c:/Users/wyemh/vikini/src/app/api/conversations/[id]/branch/route.ts): Created branching API handler.
  - [`branch/route.test.ts`](file:///c:/Users/wyemh/vikini/src/app/api/conversations/[id]/branch/route.test.ts): Added integration tests for branch API.
  - [`validators.ts`](file:///c:/Users/wyemh/vikini/src/app/api/conversations/validators.ts): Added `branchConversationSchema`.
  - [`MessageActions.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/MessageActions.tsx): Added branch button and loading state.
  - [`MessageActions.test.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/MessageActions.test.tsx): Added unit tests for branch button.
  - [`ChatBubble.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/ChatBubble.tsx): Forwarded `onBranch` and `isBranching` props and updated React.memo comparison.
  - [`ChatApp.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/ChatApp.tsx): Added `handleBranchMessage`, origin breadcrumb, and navigation.
  - [`useConversation.ts`](file:///c:/Users/wyemh/vikini/src/app/features/chat/hooks/useConversation.ts): Added `parentConversationId` and `forkedFromMessageId` to `FrontendConversation`.
  - [`vi.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/vi.ts) & [`en.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/en.ts): Added bilingual translation keys.

## 2026-09-16: Switch DeepSeek V4.1 Flash Provider to Relace on OpenRouter

- **Improvement**: Switched DeepSeek V4.1 Flash (`deepseek/deepseek-v4.1-flash`) OpenRouter priority provider from Fireworks to **Relace** (`provider: { order: ["Relace"], allow_fallbacks: true }`).
- **Key Metrics with Relace**:
  - **Lower Cost**: Input reduced to $0.15/M (down from $0.22/M), Output reduced to $0.60/M (down from $0.66/M).
  - **Faster Latency**: TTFT reduced to 1.43s (down from 1.87s).
  - **Higher Availability**: 99.50% uptime with verified badge on OpenRouter.
- **Files Modified**:
  - [`deepseek-stream.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/deepseek-stream.ts): Updated `order: ["Relace"]`.
  - [`modelRegistry.ts`](file:///c:/Users/wyemh/vikini/src/lib/core/modelRegistry.ts): Updated provider comment.
  - [`deepseek-stream.test.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/deepseek-stream.test.ts): Updated unit test expectations to verify Relace routing.
  - [`models.md`](file:///c:/Users/wyemh/vikini/docs/models.md): Updated specifications table and benchmark details.

## 2026-09-10: Integrate DeepSeek V4.1 Flash via OpenRouter (Fireworks AI)

- **Feature**: Added **DeepSeek V4.1 Flash** (`deepseek/deepseek-v4.1-flash`) to the Vikini model registry with OpenRouter integration, prioritized on Fireworks AI infrastructure.
- **Key Capabilities**:
  - **Causal Encoder-Decoder (CED) MoE Architecture**: 552B total parameters with asymmetric activation (8B prefill, 16B decode) achieving ~70 tps throughput and 1.87s latency.
  - **Ultra-deep Context Window**: 1,048,576 tokens (1M tokens), on par with Gemini 3 Flash.
  - **Full Unconstrained Output Token Limit**: `384,000` completion tokens (no artificial cap), enabling end-to-end full codebase and long-form report generation.
  - **Multimodal Vision**: Enables native image understanding (`image_url` data URLs) for DeepSeek models in Vikini chat and file attachment pipelines.
  - **Thinking Mode**: Integrated OpenRouter reasoning parameter (`include_reasoning: true`, `reasoning.effort`) with real-time `<think>` tag streaming and `<ThinkingBlock>` UI render.
  - **Provider Routing**: Configured OpenRouter provider order `["Fireworks"]` with automatic fallbacks for maximum throughput and 96.8% cache discount ($0.007/M cached tokens).
- **Files Modified**:
  - [`constants.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/constants.ts): Added `MODEL_IDS.DEEPSEEK_V41_FLASH`.
  - [`modelRegistry.ts`](file:///c:/Users/wyemh/vikini/src/lib/core/modelRegistry.ts): Registered model metadata, 1M context, 384k output tokens, `isDeepSeekV41FlashModel` helper, and aliases.
  - [`useThinkingLevel.ts`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/hooks/useThinkingLevel.ts): Enabled Thinking Level selector for DeepSeek V4.1 Flash.
  - [`chatStreamCore.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/chatStreamCore.ts): Dispatched to OpenRouter client and `createDeepSeekStream`.
  - [`deepseek-stream.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/deepseek-stream.ts): Added Fireworks provider routing and full 384k token budget calculation.
  - [`vi.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/vi.ts) & [`en.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/en.ts): Added bilingual model descriptions highlighting CED 1M context, multimodal, superior efficiency, and lowest cost.
  - [`models.md`](file:///c:/Users/wyemh/vikini/docs/models.md): Documented full technical specifications and comparison matrix.
  - [`005_add_deepseek_v4_1_flash.sql`](file:///c:/Users/wyemh/vikini/database-migrations/005_add_deepseek_v4_1_flash.sql): Added database migration script for rank configurations.
  - [`deepseek-stream.test.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/deepseek-stream.test.ts): Added unit test verifying Fireworks routing, 384k tokens, thinking config, and multimodal image handling.

## 2026-09-05: Fix DeepSeek V4 Pro Reasoning Token Cutoff & Empty Response Fallback

- **Bug**: DeepSeek V4 Pro in Project chats occasionally output only the Thinking Process (`<think>...</think>`) and stopped abruptly without emitting any response content, leaving a blank message with action buttons.
- **Root Cause**:
  - `deepseek-stream.ts` hardcoded `max_tokens: 8192`. In reasoning models, thinking tokens count directly against the total output token limit.
  - In Project chats with extensive context (RAG chunks + GEM persona instructions + conversation history) and High Thinking Level, DeepSeek generated ~8,192 tokens of reasoning.
  - The stream was cut off by OpenRouter with `finish_reason: "length"` before any `content` tokens were emitted.
  - The backend closed the stream silently and the UI rendered an empty message.
- **Fix**:
  - In [`deepseek-stream.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/deepseek-stream.ts):
    - Raised output token ceiling to `16,384` for thinking mode via `effectiveMaxTokens`.
    - Configured OpenRouter `reasoning: { effort: reasoningEffort }`.
    - Calibrated `thinkMaxPrefix` to prevent runaway deliberation loops on heavy project prompts.
    - Added backend fallback: if a stream finishes with zero answer content outside `<think>`, append a clear explanatory message outside the thinking block.
  - In [`ChatBubble.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/ChatBubble.tsx):
    - Added UI fallback when a stored or finished message has `thought` but empty `displayContent`, rendering `t("thinkingNoResponseContent")`.
  - Added bilingual keys `thinkingNoResponseContent` to [`vi.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/vi.ts) and [`en.ts`](file:///c:/Users/wyemh/vikini/src/lib/utils/translations/en.ts).
  - Added unit test suite [`deepseek-stream.test.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/deepseek-stream.test.ts) covering token budgets, thinking blocks, and token limit / empty content fallbacks.

## 2026-09-05: Chat Core UX/UI Augmentation (Craft-Grade Polish & Modular Decomposition)

- **Architecture & Modularity**:
  - Decomposed monolithic `ChatBubble.tsx` (582 lines) into a focused shell controller (303 lines, pre-prettier 218 lines), strictly below the 400-line modularity threshold.
  - Extracted [`BubbleAvatar.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/BubbleAvatar.tsx) (73 lines) managing user and model avatars with animated halo pulse for AI loading states.
  - Extracted [`BubbleMarkdown.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/BubbleMarkdown.tsx) (187 lines) isolating the complete ReactMarkdown parsing and sanitization pipeline.
- **Design Tokens & Theme Harmony**:
  - Replaced 100% of dead Tailwind v4 classes across chat core (`border-token`, `bg-surface-elevated`, `bg-surface-muted`, `text-primary`, `text-secondary`, `bg-control`, `bg-surface/95`) with standardized Vikini tokens (`bg-(--surface-elevated)`, `border-(--border)`, `text-(--text-primary)`, `text-(--text-secondary)`, `bg-(--control-bg)`).
  - Ensured WCAG 2.2 contrast compliance across all 15 themes (Focus, Glassmorphism, RA2).
- **Typography & Accessibility**:
  - Eliminated all sub-12px text sizes (`text-[8px]`, `text-[9px]`, `text-[10px]`) in favor of standardized `text-xs font-semibold`.
  - Added visible focus rings (`focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none`) and active press feedback (`active:scale-[0.92]` or `0.95`) on all interactive buttons.
  - Added ARIA state attributes: `aria-expanded` on `ThinkingBlock`, `aria-pressed` on TTS speak button, and explicit `type="button"`.
- **Emil Kowalski Micro-Interactions**:
  - Upgraded [`SmartCode.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/SmartCode.tsx) to developer-grade: removed fake Mac window dots, added monospace language header, morphing copy check button, and gradient fade mask (`bg-gradient-to-t`) for code blocks over 20 lines with expand/collapse control.
  - Upgraded [`MessageActions.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/MessageActions.tsx) into a floating glass dock (`backdrop-blur-md bg-(--surface-elevated)/80 border border-(--border) rounded-full px-2.5 py-1`) with $\ge 28\text{px}$ tap targets.
  - Refactored [`BubbleHelpers.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/BubbleHelpers.tsx): made `TypingCursor` anti-orphan (`inline-block whitespace-nowrap align-middle`) and `ThinkingBlock` smooth spring accordion.
  - Upgraded [`InputForm.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/InputForm.tsx): replaced custom SVGs with `SendHorizontal` and `Square` from Lucide React, implemented smart Send/Stop button state machine, added desktop keyboard shortcut hints (`↵ Send`, `Shift+↵ New line`), and removed prop-drilling `t` to directly consume `useLanguage()`.
  - Polished [`ChatControls.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/chat/components/ChatControls.tsx): integrated Radix `Popover` for the agent selector and tokenized `bg-(--surface)/95`.
- **Testing**:
  - Added 6 co-located test suites in `src/app/features/chat/components/` with 64 tests covering all components: `SmartCode.test.tsx`, `BubbleHelpers.test.tsx`, `MessageActions.test.tsx`, `BubbleAvatar.test.tsx`, `ChatBubble.test.tsx`, and `InputForm.test.tsx`.

- **Bug**: Selecting an icon (e.g., Lucide icon like "Lightbulb") for a GEM caused the raw string `"Lightbulb"` to render as plain text in the GEM list right beside the GEM name (`"Lightbulb  Smug Verre"`), in the preview box, quick switcher, and admin view. In the editor, a read-only input showed `"Lightbulb"` as text, and creating a new GEM incorrectly displayed the title "Edit Gem".
- **Root Cause**: `{gem.icon}` was rendered directly as raw text in JSX without resolving Lucide icon component names vs emojis. The editor lacked an interactive preview trigger and miscomputed new vs edit titles.
- **Fix**:
  - Created [`DynamicIcon.tsx`](file:///c:/Users/wyemh/vikini/src/components/ui/DynamicIcon.tsx) to resolve Lucide icons (case-insensitive) and unicode emojis with customizable fallbacks.
  - Upgraded [`IconPicker.tsx`](file:///c:/Users/wyemh/vikini/src/components/ui/IconPicker.tsx) with interactive icon/emoji trigger preview, active state highlight, clear button, and emoji grid.
  - Updated [`GemEditor.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/gems/components/GemEditor.tsx) to fix creation title (`!gem?.id`) and integrate upgraded `IconPicker`.
  - Updated [`GemList.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/gems/components/GemList.tsx), [`GemPreview.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/gems/components/GemPreview.tsx), [`GemQuickSwitch.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/gems/components/GemQuickSwitch.tsx), [`PersonaList.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/personas/components/PersonaList.tsx), [`PersonaPreview.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/personas/components/PersonaPreview.tsx), [`PersonaQuickSwitch.tsx`](file:///c:/Users/wyemh/vikini/src/app/features/personas/components/PersonaQuickSwitch.tsx), [`GemsManager.tsx`](file:///c:/Users/wyemh/vikini/src/app/admin/components/GemsManager.tsx), and [`PersonasManager.tsx`](file:///c:/Users/wyemh/vikini/src/app/admin/components/PersonasManager.tsx) to use `DynamicIcon`.
  - Added unit test suite in [`DynamicIcon.test.tsx`](file:///c:/Users/wyemh/vikini/src/components/ui/DynamicIcon.test.tsx).

## 2026-08-28: Fix "Invalid color format" on Project Creation

- **Bug**: Creating a new project always failed with "color: Invalid color format" validation error.
- **Root Cause**: `CreateProjectModal.tsx` used CSS variables (`var(--color-indigo-500)`) for colors, but API validates hex format (`#xxxxxx`).
- **Fix**: Replaced CSS variable colors with hex values in `COLORS` array and default state in [`CreateProjectModal.tsx`](file:///c:/Users/wyemh/vikini/src/components/features/projects/CreateProjectModal.tsx).

## 2026-08-28: Switch DeepSeek V4 Pro Provider from Baidu to StreamLake

- **Change**: OpenRouter provider routing for DeepSeek V4 Pro switched from `Baidu` (Qianfan) to `StreamLake`.
- **Reason**: StreamLake offers 56% discount on input pricing (\$0.5795 vs \$1.32/M), lowest cache read cost (\$0.01932/M), and competitive latency (3.43s P50, 47 tps).
- **File**: [`deepseek-stream.ts`](file:///c:/Users/wyemh/vikini/src/app/api/chat-stream/streaming/deepseek-stream.ts) — removed `quantizations: ["fp8"]` constraint, changed `order: ["Baidu"]` → `order: ["StreamLake"]`.

---

## 2026-08-25: Frontend Audit — Production Readiness Fixes

### Based on [Front-End Checklist](https://github.com/thedaviddias/Front-End-Checklist) audit

#### Error Handling (App Router Conventions)

- Created `src/app/not-found.tsx` — Custom 404 page with bilingual support
- Created `src/app/error.tsx` — Client error boundary with retry/reload
- Created `src/app/global-error.tsx` — Last-resort root layout error boundary
- Created `src/app/_components/go-back-button.tsx` — Client component for router.back()
- Added translation keys: notFoundTitle, notFoundDescription, goHome, goBack, serverErrorTitle, serverErrorDescription

#### Image Optimization

- Added `formats: ['image/avif', 'image/webp']` to next.config.ts images config

#### CSS & Config Cleanup

- Migrated `tailwind.config.ts` (v3 style) → CSS `@theme` blocks in base.css (Tailwind v4)
- Deleted `tailwind.config.ts` (no longer needed with Tailwind v4 CSS-first architecture)
- Removed redundant `autoprefixer` from postcss.config.mjs (built into Tailwind v4)
- Cleaned CSP headers: removed unused fonts.googleapis.com and fonts.gstatic.com whitelists

#### Accessibility

- Added `aria-busy` attribute to streaming message container in ChatBubble.tsx
- Added `role="status"` with `aria-label` to TypingDots for screen reader announcements

#### Tooling

- Installed and configured `@next/bundle-analyzer` with `npm run analyze` script
- Installed `@playwright/test`, created `playwright.config.ts` and sample smoke tests
- Added scripts: `test:e2e`, `test:e2e:ui`, `analyze`
- Excluded `tests/e2e/` from Vitest runner to prevent test framework conflicts

### Files Changed

- `src/app/not-found.tsx` [NEW]
- `src/app/error.tsx` [NEW]
- `src/app/global-error.tsx` [NEW]
- `src/app/_components/go-back-button.tsx` [NEW]
- `playwright.config.ts` [NEW]
- `tests/e2e/smoke.test.ts` [NEW]
- `next.config.ts` [MODIFIED]
- `postcss.config.mjs` [MODIFIED]
- `vitest.config.ts` [MODIFIED]
- `package.json` [MODIFIED]
- `src/app/styles/themes/_shared/base.css` [MODIFIED]
- `src/app/features/chat/components/ChatBubble.tsx` [MODIFIED]
- `src/lib/utils/translations/en.ts` [MODIFIED]
- `src/lib/utils/translations/vi.ts` [MODIFIED]
- `tailwind.config.ts` [DELETED]

---

## 2026-08-13: UI — Chat message typography improvement

### Changes

- Increased chat bubble wrapper font-size from `text-sm` (14px) → `text-base` (16px) for better readability
- Increased AI markdown body font-size from `15px` → `16px` (text-base)
- Increased paragraph and list spacing from `mb-4` (16px) → `mb-5` (20px)
- Aligned typography closer to ChatGPT's sizing for comfortable reading

### Files Changed

- `app/features/chat/components/ChatBubble.tsx` — Wrapper font-size, paragraph/list spacing
- `app/styles/themes/_shared/utilities.css` — `.chat-markdown` font-size and paragraph spacing fallback

---

## 2026-08-12: Fix — Messages sent to wrong conversation after switching chats

### Bug Fix (Critical)

- **Race condition in `useUrlSync.ts`** — `selectedConversationId` in the URL→State `useEffect` dependency array caused a feedback loop: programmatic state changes triggered the effect, which read stale `searchParams` (async `router.push`) and reverted state to the old conversation. Fix: use `useRef` to read current state inside the effect without re-triggering it.

### Files Changed

- `app/features/chat/components/hooks/useUrlSync.ts` — Removed `selectedConversationId` from deps, added `selectedIdRef` for comparison

---

## 2026-08-12: Architecture — Normalize userId to Email (Identity Crisis Fix)

### Architecture (Critical)

- **Identity normalization** — Unified `userId` across the entire codebase to always be `email` (lowercased). Previously, `userId` could be Google `providerAccountId` (numeric string), email, or NextAuth `user.id` depending on the code path, creating fragmented identity for ownership, quota, rate limiting, and audit.
- **Auth flow** — `signIn` callback now creates profiles with `id = email`. JWT `token.userId` stores email. `session.user.id` = email.
- **Database migration** — `022_normalize_userid_to_email.sql` migrates `profiles.id` from providerAccountId to email, fixes `gems.user_id`/`gem_versions.created_by` for admin-created records, and updates `admin_audit_logs`.
- **Admin routes** — All admin audit logs and DB writes now use email consistently.
- **Simplified lookups** — `getUserProfile()` no longer needs double-lookup (by ID then by email). Single query by email.
- **New helper** — `getUserId()` in `lib/features/auth/getUserId.ts` provides canonical userId extraction.

### Files Changed

- `lib/features/auth/auth.ts` — Profile creation uses email, JWT stores email
- `lib/features/auth/authRevocation.ts` — `refreshTokenFromDB` returns email
- `lib/features/auth/getUserId.ts` — [NEW] Canonical userId helper
- `lib/core/limits.ts` — Simplified `getUserProfile()` to single email query
- `app/api/chat-stream/route.ts` — Removed mixed email/id fallback
- `app/api/batch-gen-quota/route.ts` — Uses email consistently
- `app/api/user/allowed-models/route.ts` — Uses email instead of session.user.id
- `app/api/admin/gems/route.ts` — Uses email for user_id, created_by, audit
- `app/api/admin/personas/route.ts` — Uses email for audit log
- `app/api/admin/users/route.ts` — Uses email for adminId, updated `isValidUserId` to accept email
- `types/next-auth.d.ts` — Added `profileId` to JWT interface (legacy reference)
- `database-migrations/022_normalize_userid_to_email.sql` — [NEW] DB migration

### ⚠️ Action Required

Run `database-migrations/022_normalize_userid_to_email.sql` on Supabase before deploying.

---

## 2026-08-12: Security — JWT Authorization Revocation Fix

### Security (Critical)

- **Authorization revocation** — Fixed vulnerability where rank/block changes had no effect on active JWT sessions (30-day `maxAge`). Admin could downgrade or block a user, but their existing JWT continued to grant full access.
- **Redis version check** — JWT callback now checks a Redis `auth:version:{userId}` stamp on every request (O(1), ~1ms). Only queries DB when rank actually changed.
- **Time-based fallback** — When Redis is unavailable, falls back to 2-minute interval DB refresh to ensure revocation still works.
- **Blocked user redirect** — Blocked users are immediately signed out and redirected to `/auth/error?error=blocked` with localized messaging (VI/EN).

### Files Changed

- `lib/features/auth/auth.ts` — JWT callback enhanced with version check + fallback
- `lib/features/auth/authRevocation.ts` — [NEW] Redis version management
- `app/api/admin/users/route.ts` — Calls `bumpAuthVersion()` after rank/block update
- `app/auth/error/page.tsx` — Added blocked-specific UI with lock icon
- `app/features/chat/components/ChatApp.tsx` — Client-side blocked detection + signOut redirect
- `types/next-auth.d.ts` — Added `rankVersion`, `rankRefreshedAt`, `blocked` to JWT type

---

## 2026-08-11: DeepSeek V4 Pro — Provider Migration to OpenRouter/Baidu Qianfan

### Infrastructure

- **Provider switch** — Migrated DeepSeek V4 Pro from Direct API (`api.deepseek.com`) to OpenRouter with Baidu Qianfan provider and FP8 quantization. ~75% cost reduction ($0.4225/$0.845 per 1M tokens vs $1.69/$3.38).
- **Model ID change** — `deepseek-v4-pro` → `deepseek/deepseek-v4-pro`. Backward-compat alias added for existing conversations.
- **Context window upgrade** — 128K → 1M tokens (OpenRouter supports full DeepSeek V4 Pro context).
- **Thinking mode preserved** — V4 Pro still uses `createDeepSeekStream()` for `reasoning_content` parsing via OpenRouter proxy.
- **V4 Flash unchanged** — Remains on Direct API with `DEEPSEEK_API_KEY`.

---

## 2026-07-15: Image Studio — Audit Fixes

### Type Safety (Critical)

- **Style union sync** — Aligned `ImageGenOptions.style` type with actual 18 styles from `stylePrompts.ts`. Removed orphaned values (`digital_art`, `sketch`, `cartoon`) that had no matching implementation.
- **Stale callback fix** — Added missing `onSuccess` to `useImageGenController.handleImageGen` dependency array.

### Error Handling (Warning)

- **Delete/Favorite toast feedback** — Added `toast.error()` to `handleDeleteConfirm` and `handleToggleFavorite` catch blocks in `ImageGenStudio.tsx`.
- **SettingsModal toast migration** — Replaced custom feedback state with standard `toast()` system, removed unused `CheckCircle`/`AlertCircle` imports.
- **Enhancer failure transparency** — API route now returns `enhancerFailed: true` when prompt enhancement fails silently, enabling future client-side notification.

### UX Improvements

- **Lightbox download fix** — Replaced direct `<a>.click()` download (fails with CORS signed URLs) with blob-based download matching Canvas pattern.
- **Template style alignment** — Set correct style IDs for `watercolor`, `oil-painting`, `pastel` templates (were `"none"`), enabling both system instruction AND prompt-based style guidance.
- **OpenAI model selection** — `OpenAIImageProvider` now respects `options.model` instead of hardcoding `gpt-image-2`.
- **Aspect ratio coverage** — Expanded `getAspectClass()` in Canvas to cover all 14 supported ratios (was only 5).

### SEO

- **Images page metadata** — Added `layout.tsx` with title/description metadata for the `/images` route.

---

## 2026-07-04: Design Redesign — Premium Polish Pass

### Typography

- **Font swap: Inter → Geist** — Replaced Inter (most common AI font) with Geist (sans + mono) via `next/font` for optimal loading. Updated `base.css`, `tailwind.config.ts`, and `layout.tsx`.
- **Headline tracking** — Tighter `-0.03em` letter-spacing on DashboardView greetings, `-0.02em` on chat-markdown headings.
- **Text-wrap: balance** — Applied to all headings to prevent orphaned words.
- **Tabular figures** — Added `font-variant-numeric: tabular-nums` to TokenBadge number displays.

### Color & Surfaces

- **Fixed pure #000000** — `--surface-dark-strong` changed from `#000000` to `#050505` (tinted near-black).
- **Theme-aware shimmer** — `shimmer.css` hardcoded colors (`#2a2a2a`) replaced with CSS variables (`var(--surface-muted)`).
- **Smooth scrolling** — Added `scroll-behavior: smooth` to html/body.

### Interactivity

- **Pressed feedback** — Added `active:scale-[0.97]` to SidebarButton, `active:scale-[0.95]` to DashboardView suggestion chips.
- **New utility classes** — `.press-scale`, `.hover-lift`, `.tabular-nums`, `.shadow-tinted` in `utilities.css`.

### Loading States

- **Branded skeleton** — Replaced generic "Loading..." text with V-logo pulse skeleton matching app layout shape.

### Login Page

- **Warm Noir redesign** — Replaced rainbow flowing gradient (indigo→gold→red→rose→amber→blue) with single amber/gold radial glow. V logo now uses gold→champagne gradient. Luxury editorial feel.

---

## 2026-07-03: Deep Research — Silent Hang Auto-Recovery + UX Fix

### Bug Fixes

- **Misleading progress card during initialization** — `getResearchInteraction` fallback was setting `currentStep = "analyzing"` when the Gemini agent hadn't started yet (only `user_input` echo step). This falsely showed "Searching the web ✓" (green check) when nothing had happened. Now `currentStep` stays `undefined` so all steps show as "pending" (gray).
- **Added initialization indicator** — `ResearchProgressCard` now shows a spinning "Initializing agent..." label when `currentStep` is undefined, giving clear feedback that the system is waiting for the Gemini agent to start.
- **Stale hang auto-recovery (improved)** — SSE stream route monitors for the known Gemini "silent hang" where the agent stays at `in_progress` with only `user_input` steps. Threshold reduced from 3 minutes → **90 seconds** for faster recovery. Max retries increased from 2 → **3**. Retry SSE events now include attempt count and expected wait time.
- **Enabled `thinking_summaries: "auto"`** — Added to `agent_config` in `createResearchInteraction`. Per Google docs, this makes the agent more reliably emit `thought` steps during polling, reducing the silent hang pattern.
- **Regression: `|| "analyzing"` fallback in ChatApp.tsx** — Despite the backend correctly sending `currentStep: undefined` during agent initialization, `ChatApp.tsx` overrode it with `currentStep={currentTask.currentStep || "analyzing"}`. This masked the "Initializing agent..." indicator and immediately showed "Analyzing results" as active. Removed the fallback for both `planning` and `executing` phases.
- **Duplicate SSE streams after approve** — Planning SSE stream didn't close when task reached `ready_to_execute`, causing 2 parallel streams during execution. Both triggered stale detection independently, exhausting retries 2x faster → premature failure. Fixed by adding `ready_to_execute` to the terminal status check. Also fixed client localStorage cleanup to not wipe active task on plan-ready.
- **Prompt lost on failure/cancellation** — When Deep Research failed (API error, stale hang) or was cancelled, `finalizeResearch` was never called. The user's prompt disappeared completely from chat history. Now `finalizeResearch(task, errorMsg, isFailed=true)` is called in all failure paths: `checkResearchStatus` failure, `cancelResearchTask`, and SSE stale detection give-up. Creates conversation + saves user prompt + saves error/cancel message. Skips KB indexing for failed tasks.
- **Dead UI gaps between research phases** — 1-2 second blank periods between clicking Send → Planning card appearing, and clicking Start Research → Executing card appearing. Added `pendingQuery` (optimistic query) and `isApproving` states. The UI now renders an instant placeholder card immediately on submit and transitions optimistically to the executing view on approve click, eliminating perceived latency.

### i18n

- Added `deepResearchInitializing` translation key (EN: "Initializing agent...", VI: "Đang khởi tạo agent...")
- Added `deepResearchExecutionInit` translation key (EN: "Starting research agent... this may take 1–2 minutes", VI: "Đang khởi động agent nghiên cứu... có thể mất 1–2 phút")

---

## 2026-07-03: Deep Research — DB Fix + UI/Backend Desync Resolution

### Critical Fixes

- **Missing `increment_daily_research_count` RPC** — The DB migration that created `daily_research_counts` table never included the corresponding PostgreSQL function. Applied migration to Supabase production. Without this, the fallback upsert always reset `count: 1` instead of incrementing, making rate limits completely ineffective.
- **Rate limit counter bypass** — Fixed fallback upsert in `limits.ts` (`incrementResearchCount` + `tryClaimResearchSlot`) to read current count and increment instead of resetting to 1.

### Bug Fixes

- **SSE stream killed by Vercel** — Added `maxDuration = 800` to stream route (Vercel Pro limit). Previously missing, causing Vercel to kill the function at default timeout while the client's EventSource silently auto-reconnected.
- **Server unaware of client disconnect** — Added `req.signal` abort listener in SSE stream route so the server stops polling when the client disconnects (closes tab, navigates away).
- **`cancel()` not stopping poll loop** — Fixed ReadableStream `cancel()` callback to set `running = false`, ensuring the poll loop exits when the stream is cancelled.
- **EventSource error event collision** — Renamed server SSE error event from `error` to `stream_error` to avoid collision with native EventSource connection errors. Previously, both custom server errors and connection drops triggered the same handler, causing unpredictable cleanup.
- **SSE infinite silent reconnection** — Added reconnect counter (max 3 retries) and 30s CONNECTING-state timeout guard. Previously, EventSource could silently reconnect indefinitely when the server kept dying, leaving the UI "stuck" with loading indicators.
- **Thinking panel skeleton on failed tasks** — `isCompleted` prop now also checks `failed` status, stopping the skeleton loader animation when a task fails (not just completes).

---

## 2026-07-03: Deep Research — Comprehensive Audit Fixes

### Breaking Changes

- **Removed Agent `deep-research-fast-04-2026`** — This agent ID was never documented in Google's official API. Only `deep-research-preview-04-2026` (Deep) and `deep-research-max-preview-04-2026` (Max) remain in `VALID_AGENTS`.

### Architecture

- **SSE Streaming Migration** — Added new SSE endpoint `GET /api/deep-research/[taskId]/stream` that polls Gemini server-side (2–5s) and forwards events to the client in real-time. The `useDeepResearchMode` hook now uses EventSource as primary update mechanism, with polling as automatic fallback for page reload resume or SSE failure. Reduces network overhead and provides near-instant UI updates.

### Bug Fixes

- **`onStop` Not Cancelling Server-Side** — Fixed critical bug where "Stop Research" button called `dismissTask()` (client-only cleanup) instead of `cancelResearch()`. Tasks now properly cancel on the server via `DELETE /api/deep-research/[taskId]`.
- **`window.prompt()` Replaced** — Replaced native `window.prompt()` with a custom `EditPlanModal` component using Framer Motion animations, textarea input, and bilingual i18n text.
- **Skeleton Loader Always Visible** — `ResearchThinkingPanel` now accepts `isCompleted` prop and hides the skeleton animation when the research task is complete.

### Features

- **Functional Report Panel Buttons** — Replaced 3 dummy buttons with working implementations:
  - **Contents**: ToC dropdown that parses markdown headings (h1–h3) and smooth-scrolls to them
  - **Share & Export**: Menu with Export Markdown (file download), Export PDF (print), and Copy to Clipboard
  - **Create Conversation**: Navigates to the conversation created by `finalizeResearch()`
- **Research Agent Selector in ChatControls** — Added compact badge + popover to switch between Deep and Max research modes directly from the chat controls bar.

### i18n Fixes

- Fixed 5 hardcoded text strings across `ResearchPlanCard`, `ResearchReportPanel`, and `ResearchThinkingPanel`.
- Added 10 new translation keys for both Vietnamese and English.
- Removed obsolete `deepResearchAgentFast` / `deepResearchAgentFastDesc` translation keys.

---

## 2026-07-01: Deep Research — Fix UI Not Rendering from Landing Page

### Bug Fixes

- **showLanding Blocking Research UI** — Fixed critical bug where starting Deep Research from the Landing page caused the frontend to stay on the "Good Morning" DashboardView while the backend polled successfully. Root cause: `showLanding` remained `true` because there was no selected conversation or messages, and the Research UI cards were only rendered in the `!showLanding` branch. Added `!hasActiveResearch` guard to `showLanding` so the Landing page is suppressed when a research task is active.
- **Edit Plan Button No-op** — Fixed bug where the "Edit Plan" button in the Research Plan card did nothing. Wired it up to a `window.prompt` to ask the user for feedback, which is then passed to the `approvePlan` backend API to seamlessly resume execution with modifications.
- **Deep Research UI Stuck at "Searching" during Planning** — Fixed bug where the progress card remained stuck at "Searching the web" forever during the `planning` phase. Removed the hardcoded `currentStep="searching"` state in `ChatApp.tsx` and replaced it with dynamic polling data `currentTask.currentStep || "analyzing"`.
- **Deep Research UI Frozen during Execution** — Fixed bug where the execution phase looked frozen at "Searching the web" and "Đang khởi tạo Agent" for 4+ minutes. Enhanced `genaiClient.ts` to catch unknown step types (like `tool_call`) to properly show `_Đang xử lý: [step_name]..._`. Improved fallback text to explicitly inform users that Deep Research can take 3-10 minutes, and changed the default fallback step to `"analyzing"` to prevent misleading web search spinners when the agent is initializing.
- **Deep Research UI Stuck at "Analyzing"** — Fixed bug where the research progress card remained stuck at "Analyzing results" indefinitely. Added step-deduction logic in `getResearchInteraction` to parse the latest step type (`google_search_call`, `thought`, `model_output`) and return `currentStep`, which is now assigned to the polling task state in `checkResearchStatus`.
- **AI Raw Text Plan Formatting** — Fixed bug where the Deep Research plan was displayed as a single massive paragraph with inline list markers like `(1) text (2) text`. Implemented `formatPlanText` utility in `ResearchPlanCard` to normalize inline text to proper markdown numbered lists (`\n1. `) and added `remarkGfm` support to `ReactMarkdown`, allowing the text to be correctly styled by the UI list styling rules.
- **Thinking Fallback Text** — Added fallback `thinkingText` in `genaiClient.ts` for when the Gemini agent is starting up and hasn't emitted any `thought` or `google_search_call` steps yet, preventing the Thinking Panel from appearing empty during the agent's initialization phase.

---

## 2026-06-28: Deep Research — Response Parsing & Error Feedback Fix

### Bug Fixes

- **API Response Parsing** — Fixed critical bug where `useDeepResearchMode` hook cast `res.json()` directly as `ResearchTask` instead of unwrapping the standardized `{ success, data: { task } }` envelope. This caused `task.id` to be `undefined`, triggering infinite `GET /api/deep-research/undefined` polling with 400 errors.
- **Poll Error Resilience** — Added consecutive error counter (max 5). Polling now stops and shows toast error after persistent failures instead of silently looping forever.
- **Error Feedback** — Added `toast.error()` for all Deep Research failure paths: poll timeout, poll persistent errors, research task failed status. Previously the UI would freeze with no feedback.
- **TaskId Guard** — Added validation in `pollTask()` to reject invalid/undefined task IDs immediately instead of making API calls.

### UI Flow Fix

- **Inverted Status Rendering** — Fixed critical UX bug where `planning` status showed `ResearchPlanCard` (with raw user query) and `ready_to_execute` showed `ResearchProgressCard`. Now correctly: `planning` → progress spinner ("Đang lên kế hoạch..."), `ready_to_execute` → plan card with AI-generated plan for review/approve, `executing` → progress card.
- **AI Plan Display** — Refactored `ResearchPlanCard` to accept `planText` (markdown string from Gemini) instead of hardcoded `ResearchPlan` object. Plan content is rendered via `ReactMarkdown`.
- **Phase-Aware Progress Header** — `ResearchProgressCard` now accepts `phase` prop to show "Đang lên kế hoạch..." during planning vs "Đang nghiên cứu..." during execution.

### New Feature

- **Thinking Panel (Deep Research)** — Implemented a real-time thinking UI similar to Gemini. Added `ResearchThinkingPanel` to show the AI's step-by-step reasoning and current websites being searched. The panel slides in from the right and auto-scrolls as new thoughts stream in.
- **Interactions API Extraction** — Modified `getResearchInteraction` in `genaiClient.ts` to parse the `steps` array returned by the Gemini Interactions API. Extracts `thought` steps for reasoning text and `google_search_call` steps for source websites.
- **Stop Research Button** — Added "Dừng nghiên cứu" / "Stop research" button to both `ResearchPlanCard` and `ResearchProgressCard`. Calls `dismissTask()` to stop polling, clear state, and clean up localStorage.

---

## 2026-06-26: Gemini Deep Research Integration

### New Feature: Deep Research Mode

- **SDK Upgrade** — Upgraded `@google/genai` to `v2.4.0` to support the Interactions API.
- **Backend & DB** — Created `research_tasks` and `daily_research_counts` tables via migration. Extended `rank_configs` to support `daily_research_limit` and `deep_research` feature flags.
- **Service Layer** — Implemented `researchService.server.ts` to manage async interaction states, polling, and integration with conversations and projects knowledge bases.
- **Admin Settings** — Added feature toggle UI and daily limit input in `RankConfigManager.tsx`.
- **Chat UI** — Added Deep Research toggle in `ChatControls.tsx` (only available for Gemini models). Created interactive UI cards: `ResearchPlanCard`, `ResearchProgressCard`, `ResearchReportCard`, and `ResearchReportPanel` to display the research lifecycle inside the chat stream.
- **Polling Hooks** — Built `useDeepResearchMode.ts` to handle the asynchronous polling of Deep Research task states.
- **Translations** — Added 28 bilingual UI keys to `vi.ts` and `en.ts`.

### Bug Fixes

- **Chat Input** — Fixed a bug where intercepting the Enter/Send button click for Deep Research dropped the text input because `text` parameter was passed as `undefined` but no fallback to `input` state was implemented.
- **Limit Checks** — Fixed `[ForbiddenError]` on backend by making `getUserProfile` robust enough to lookup users by either `id` (Google UUID) or `email`, as `userId` represents different formats across the system.

### Quality Audit Fixes (2026-06-27)

- **C1: incrementResearchCount** — Fixed critical bug where upsert reset count to 1 instead of incrementing (bypassed daily limits). Now uses RPC as primary mechanism.
- **C2: Quota ordering** — Moved `incrementResearchCount` to AFTER successful Gemini API call to prevent losing quota on API failures.
- **C3: VALID_AGENTS sync** — Added missing `deep-research-fast-04-2026` to API route validation.
- **C4: SQL injection** — Replaced `.or()` string interpolation in `getUserProfile` with two separate parameterized queries.
- **C5: Tests** — Created `researchService.server.test.ts` with 25 tests covering all exported functions.
- **M1: toast.error()** — Added user-facing error toasts in `useDeepResearchMode` hook for `startResearch` and `approvePlan` failures.
- **M3: Semantic CSS** — Replaced raw Tailwind colors (`emerald-400/500`, `amber-500`) with semantic tokens (`--accent`, `--warning`).
- **M4: Approve guard** — Restricted plan approval to only `ready_to_execute` status.
- **M5: Task persistence** — Added localStorage persistence for active research task ID to survive navigation.
- **M6: Accessibility** — Added Escape key handler and panel ref to `ResearchReportPanel`.
- **M7: Finalize safety** — Replaced fire-and-forget `.catch()` on `finalizeResearch` with proper `try/catch`.
- **L1-L12** — Centralized UUID_REGEX, extracted magic numbers, added encryption logging, locale-aware date formatting, better list keys, admin UI count fix, polling timeout (30min), SDK cast comment.

## 2026-06-26: Admin Personas Management

### New Feature: Pre-designed Personas (Admin)

- **DB Migration** — Added `is_premade` column to `personas` table + RLS policy for public read + index.
- **`/api/admin/personas`** — New admin API route with GET/POST/PUT/DELETE for premade personas. Audit logging enabled.
- **`PersonasManager.tsx`** — New admin UI component mirroring GemsManager pattern. Grid display with modal editor.
- **`AdminDashboard.tsx`** — Added "Personas" tab to admin navigation.
- **User-facing** — `getPersonasForUser()` now returns both user's own + premade personas. `PersonaList` split into "Premade Personas" (read-only) and "My Personas" sections.
- **Types** — Added `isPremade` to `Persona`, `PersonaForClient`, `PersonaForUI`, `PersonaRow`.
- **Translations** — 14 new EN/VI keys for admin personas management.

---

## 2026-06-25: Add Grok 4.3 and OpenRouter Reasoning Support

### New Feature: Grok 4.3 Support

- **`modelRegistry.ts`** — Added `x-ai/grok-4.3` to selectable models under the Grok tab. Added `isOpenRouterReasoningModel` helper.
- **`chatStreamCore.ts`** — Passed `thinkingLevel` to `createOpenAICompatibleStream` for handling Grok reasoning parameter.
- **`openai-stream.ts`** — Added dynamic injection of `<think>` tags into `reasoning_details` for previous assistant messages. Added streaming `reasoning_details` parsing from delta chunks into UI `<think>` tags for OpenRouter reasoning models.

### Bug Fix: OpenRouter Reasoning Stream Object Extraction

- **`openai-stream.ts`** — Fixed a bug where `delta.reasoning_details` (which can be an array of objects) was concatenated as a string, resulting in `[object Object]` rendering in the Thinking UI. Added robust recursive string extraction for array/object reasoning delta payloads.

## 2026-06-25: Personas — IconPicker Fix & Chat Badge

### Bug Fix: IconPicker

- **`PersonaEditor.tsx`** — Added `IconPicker` component (from `@/components/ui/IconPicker`) to the Icon field, matching GemEditor pattern.

### New: Persona Badge in Chat Header

- **`ChatControls.tsx`** — Added purple persona badge (icon + name) next to gem badge in chat controls bar.
- **`ChatApp.tsx`** — Integrated persona store callback (`patchConversationPersona`) for optimistic UI updates.
- **`useConversation.ts`** — Added `patchConversationPersona` and `persona` field to `FrontendConversation`.
- **`conversations.ts`** — All Supabase queries now join `personas(name,icon,color)` alongside gems. Added `persona` to `Conversation` interface and row mapper.

---

## 2026-06-25: Manage Personas Feature (ChatGPT Personality + Gemini Custom Instructions)

### New Feature: AI Persona Management

Adds a full CRUD system for creating and managing custom AI personas, combining ChatGPT's "Base Style & Tone" preset system with Gemini's free-form "Custom Instructions" into a unified interface.

### Database

- **`supabase/migrations/20260625_add_personas.sql`** — New `personas` table with RLS policies. Added `persona_id` FK to `conversations`.

### Backend (API + Logic)

- **`src/lib/features/personas/personas.ts`** — CRUD business logic: `getPersonasForUser`, `createPersona`, `updatePersona`, `deletePersona`, `getPersonaInstructionsForConversation`.
- **`src/lib/features/personas/prompt-builder.ts`** — `buildPersonaSystemPrompt()` compiles tone + emoji/headers prefs + user context + custom instructions into a system prompt.
- **`src/app/api/personas/route.ts`** — GET/POST/PATCH/DELETE API routes with Zod validation.
- **`src/app/api/conversations/route.ts`** — Added `personaId` support in PATCH handler.
- **`src/lib/features/chat/conversations.ts`** — Added `setConversationPersona()`.
- **`src/app/api/chat-stream/chatStreamCore.ts`** — Persona prompt injected before GEM prompt in system instructions.

### Frontend (UI)

- **`src/app/features/personas/`** — PersonaManager, PersonaEditor (with tone cards, characteristic toggles, textareas), PersonaList, PersonaPreview, PersonaModal.
- **`src/app/features/personas/stores/usePersonaStore.ts`** — Zustand store for persona modal state.
- **`src/app/features/sidebar/components/Sidebar.tsx`** — Added "Manage Personas" button below "Explore Gems".
- **`src/app/features/layout/components/MainLayout.tsx`** — Added PersonaModal.

### Translations

- **`en.ts` / `vi.ts`** — Added 28 translation keys for persona management UI.

### Types

- **`src/types/persona.ts`** — `Persona`, `PersonaTone` (8 tones: default, professional, friendly, candid, quirky, efficient, cynical, lawyer), `PersonaForClient`.

---

## 2026-06-22: Image Studio — UI Polish

- **`ControlPanel.tsx`** — Free/Guided converted from toggle to 2-tab row. Exclude, Quick Add, Prompt History buttons restyled with colored backgrounds, borders, and icons. Added actual pixel resolution display below resolution selector. Quick Add gets sparkle icon. All 3 menu buttons get hover tooltips.
- **`Canvas.tsx`** — Reuse and Edit buttons now show descriptive tooltips on hover.
- **`TagInput.tsx`** — Add Tag button restyled with emerald color and tag icon; hover tooltip explains purpose.
- **`en.ts` / `vi.ts`** — Added 10 translation keys for tooltips and labels.

---

## 2026-06-22: Image Studio — Priority Improvements Batch

### P0-4: Cleanup Legacy EditImageModal

- **[DELETED] `EditImageModal.tsx`** — 261 lines dead code removed.

### P1-5: Style Preview Thumbnails

- **`StyleSelector.tsx`** — Rewritten with real AI-generated preview images (18 styles). `/public/styles/`.

### P2-1: Interleaved Text+Image Output

- **`GeminiNativeImageProvider.ts`** — `responseModalities: ["TEXT", "IMAGE"]`. Parses text as `aiComment`.
- **`Canvas.tsx`** — Shows 💬 AI comment below image.

### P2-2: Time Estimate

- **`ImageGenStudio.tsx`** — Shows elapsed seconds during generation.

### P2-7: Prompt Autocomplete

- **[NEW] `api/prompt-suggest/route.ts`** — `gemini-3.1-flash-lite-preview`, 4 completions, rate limited.
- **`ControlPanel.tsx`** — Debounced dropdown, keyboard nav.

### Other

- Remove Cancel (QW-F), prompt limit 2000→10000, ESLint no-undef fix, Describe Image bugs, Suspense boundary.

---

## 2026-06-18: Feature — Image Studio Quick Wins (7 enhancements)

### QW1: Negative Prompt Field

- **`ControlPanel.tsx`** — Collapsible "🚫 Exclude" section below suggestion tags. Appends `\nDo NOT include: {text}` to prompt. Red dot indicator when active.

### QW2: Enhanced Prompt Transparency

- **`generate-image/route.ts`** — Saves `originalPrompt` and `enhancedPrompt` in message meta JSONB when enhancer is enabled.
- **`Canvas.tsx`** — "Magic" badge → i18n "Enhanced" badge with tooltip showing enhanced prompt on hover.

### QW3: Image Variations

- **`Canvas.tsx`** — New emerald "Variation" button on image card hover overlay.
- **`ImageGenStudio.tsx`** — `handleVariation()`: fetches image → base64 → sends with variation prompt + reference to Gemini.

### QW4: Favorites / Bookmarks

- **[NEW] `/api/messages/[id]/favorite/route.ts`** — PATCH endpoint toggles `is_favorite` in messages.meta JSONB. No DB migration.
- **`Canvas.tsx`** — Heart icon toggle on image overlay. Filled pink when favorited.

### QW5: Prompt History (localStorage, max 30)

- **`ImageGenStudio.tsx`** — Saves successful prompts to localStorage, deduplicates, max 30.
- **`ControlPanel.tsx`** — Collapsible "🕐 Recent Prompts" section with click-to-fill.

### QW6: Parallel Batch Generation

- **`ImageGenStudio.tsx`** — Sequential `for` loop → `Promise.allSettled()`. 2-4x faster for batch > 1.

### QW7: Text Rendering Tip

- **`ControlPanel.tsx`** — Auto-detects quoted text + Flash model → amber tip to switch to Pro.

### Translation Keys

- **`en.ts` / `vi.ts`** — 22 new bilingual keys.

### Verification

- `type-check` ✅ | `lint` ✅ | `tests` ✅ (34 files, 409 tests, 0 failures)

---

## 2026-06-18: Fix — EditImageModal `[object Object]` + Request Body Mismatch

- **Symptom**: Clicking "Apply Edit" showed `[object Object]` in error field and edit never executed.
- **Root causes**: (1) Request body sent `prompt` but API schema expected `editPrompt`; `model`/`aspectRatio` sent top-level but expected in `options` object → Zod validation always failed. (2) Error parsing used `String(data.error)` but `data.error` is `{ message, code }` object → `[object Object]`.
- **Fix**: Corrected request body field names to match Zod schema. Fixed error extraction to check for nested `.message` property.
- **Files**: `EditImageModal.tsx`

---

## 2026-06-18: Feature — Image Studio Upgrade (5 Criteria Audit)

### 1. Suggestion Tags (ControlPanel)

- **`ControlPanel.tsx`** — Added 12 suggestion tags organized by category (Style: 🎬🌅📷🌑, Color: 🌈🎨⬛💜, Composition: 🔍🏞️🦅✨). Click-to-append into prompt textarea. Uses pill-button pattern consistent with EditImageModal.

### 2. Dynamic Loading State (Canvas)

- **`Canvas.tsx`** — Skeleton placeholder now matches the selected aspect ratio (was always `aspect-square`). Loading text cycles through 5 creative messages every 2.5s with fade animation (`Đang pha màu...` → `Đang vẽ chi tiết...` → etc.).

### 3. Enhanced Prompt Quality (API Route)

- **`route.ts`** — Upgraded AI enhancement system prompt from generic "100 words" to professional prompt engineering template with specific quality keywords (8K, volumetric lighting, depth of field, rule of thirds). Limit raised to 150 words.

### 4. User-Friendly Error Handling (ImageGenStudio)

- **`ImageGenStudio.tsx`** — Added `classifyError()` function that maps raw API error strings to i18n-friendly messages + helpful retry suggestions. Error modal now shows 💡 suggestion tip (amber highlight) for safety, rate-limit, and content-policy errors.

### 5. Quick Download (Canvas)

- **`Canvas.tsx`** — Always-visible download button (bottom-right corner) on image cards, no hover required. Download logic replaced from direct link to proper `fetch` → `Blob` → `URL.createObjectURL` to handle CORS with signed URLs.

### Translation Keys

- **`en.ts` / `vi.ts`** — Added 25 new bilingual keys: 12 suggestion tags, 5 loading messages, 6 error messages + suggestions, 1 label.

### Verification

- `type-check` ✅ | `lint` ✅ | `tests` ✅ (34 files, 409 tests, 0 failures)

---

## 2026-06-17: Feature — Model Descriptions in Image Studio + DALL-E 3 → GPT Image 2

### Model Descriptions (Bilingual)

- **`ControlPanel.tsx`** — Model selector now shows bilingual descriptions under each model name
- **`en.ts` / `vi.ts`** — Added 4 new translation keys: `studioModelFlashDesc`, `studioModelProDesc`, `studioModelFluxDesc`, `studioModelGptImageDesc`

### DALL-E 3 → GPT Image 2 Migration

DALL-E 3 API was deprecated and removed by OpenAI on 12/05/2026. Migrated to `gpt-image-2`.

- **`OpenAIImageProvider.ts`** — Complete rewrite: model `dall-e-3` → `gpt-image-2`, handles `b64_json` response format, updated size mappings
- **`ControlPanel.tsx`** — Model value `dall-e-3` → `gpt-image-2`, label `DALL-E 3` → `GPT Image 2`
- **`ImageGenStudio.tsx`** — Updated BYOK validation checks from `dall-e` → `gpt-image`
- **`generate-image/route.ts`** — Updated routing conditions and fallback label
- **`ImageGenPreview.tsx`** — Added `gpt-image` display name, kept legacy `dall-e` for old messages

---

## 2026-06-17: Migration — Imagen 4 + Nano Banana Preview → GA Models

### URGENT: Nano Banana Preview → GA (deadline 25/06/2026)

- **`GeminiNativeImageProvider.ts`** — Default model `gemini-3.1-flash-image-preview` → `gemini-3.1-flash-image` (GA)
- **`ImageGenStudio.tsx`** — Default state updated to GA model ID
- **`ControlPanel.tsx`** — Model selector values: `-preview` → GA for both Flash and Pro
- **`EditImageModal.tsx`** — Edit model list updated to GA IDs, labels standardized
- **`edit-image/route.ts`** — API default model updated to GA
- **`modelRegistry.ts`** — `API_ALLOWED` updated, preview IDs added as backward-compat aliases
- **`chat-stream/utils.ts`** — Gemini 3 model identifiers updated

### Imagen 4 Dead Code Removal (deadline 17/08/2026)

- **[DELETED] `GeminiImageProvider.ts`** — Removed dead provider using deprecated `imagen-4.0-generate-001` (alpha `generateImages` API)
- **`ImageGenFactory.ts`** — Removed import, redirected legacy `"gemini"` provider → `GeminiNativeImageProvider`
- **`generate-image/route.ts`** — Cleaned up model labels (`"Imagen 4"` → `"Gemini Image Flash"`)

### Cleanup

- **`ControlPanel.tsx`** — Removed dead `!model.includes("imagen")` condition
- **`gallery/route.test.ts`** — Updated test fixtures from `imagen-4` → `gemini-3.1-flash-image`
- **Docs** — Updated `contracts.md`, `architecture.md`, `features.md`, `overview.md` with current model names

---

## 2026-06-14: Improvement — Harness Engineering Audit v2 Actions

### CI/CD Pipeline (Tier 3 Verification)

- **[NEW] `.github/workflows/ci.yml`** — GitHub Actions workflow runs `npm run verify` (type-check + lint + test) on every push/PR to `main`/`develop`. Closes the Tier 3 verification gap.

### ESLint Enforcement Upgrades

- **`no-console`: `warn` → `error`** — Forces use of `logger.*` instead of `console.log`.
- **`no-floating-promises`: enabled** — Added `parserOptions.project` for type-aware linting. Fixed 46 fire-and-forget promises across 22 files with `void` operator.
- **`as any` violations fixed** — Replaced 2 `as any` casts in `anthropic-stream.ts` with narrowed type assertion.

### API Route Tests (+94 new tests)

- **[NEW]** `conversations/route.test.ts` (22 tests), `gems/route.test.ts` (31 tests), `gallery/route.test.ts` (22 tests), `files/route.test.ts` (14 tests), `user/allowed-models/route.test.ts` (5 tests)
- **Test total**: 102 → 196 tests (14 test files, all passing)

---

## 2026-06-13: Improvement — Harness Engineering D-G

- **D: Tiered verification** — Replaced single `npm run verify` in Post-Change Checklist with 3 tiers: Tier 1 (`type-check` after each edit), Tier 2 (`verify` after task), Tier 3 (CI before merge).
- **E: Workflow checkpoints** — Added structured CHECKPOINT gates with YES/NO branches and max 2 retries in `debug.md` after Phase 2 (root cause) and Phase 4 (hypothesis).
- **F: Model routing docs** — Created `docs/model-routing.md` with task-to-model tier mapping (7 task types) and cost awareness guidelines.
- **G: Token observability** — Added Section 6 to `architecture.md` documenting future token tracking metrics (per-task cost, verify overhead, efficiency ratio).

---

## 2026-06-13: Improvement — Workflow Efficiency Optimization (A+B+C)

- **A: `npm run verify` script** — Added to `package.json`. Combines type-check + lint + test:run into one command. Fixes PowerShell `&&` incompatibility. Updated all rules, workflows, and skills to use `npm run verify`.
- **B: `audit.md` exit criteria** — Added verifiable checklist (zero `any`, toast.error on actions, no hardcoded strings, no console.log, component size). Agent now knows when audit PASSES.
- **C: Reorder `01-coding.md`** — BANNED/critical rules (`any` ban, silent catch ban, test requirements) moved to TOP of file. Based on "Lost in the Middle" research (agents miss instructions in the middle of long files).

---

## 2026-06-13: Fix — Top 3 Harness Engineering Gaps

- **Fix #1: Test enforcement** — Added "Testing Requirements" section to `01-coding.md` with `<important>` tag. Co-located tests (`*.test.ts`) now mandatory for `lib/features/` and `lib/core/`.
- **Fix #2: `no-explicit-any` → error** — Changed from `"warn"` to `"error"` in `eslint.config.mjs`. CI now fails on `any` types. Verified: 0 errors.
- **Fix #3: `add-translation.md` rewrite** — Rewrote skill to match current system (`lib/utils/translations/`, `useLanguage()` + `t("key")`). Also fixed stale paths in `04-bilingual.md` and `add-feature.md`.

---

## 2026-06-13: Improvement — Enforce Workflow Usage in Agent Rules (Harness Engineering)

- **What changed**: Updated `02-quality.md` to embed workflow steps directly into rules instead of relying on weak references.
- **Why**: Agents rarely self-invoked workflows (`/debug`, `/post-fix`, `/audit`) because they were framed as optional slash commands, not mandatory procedures.
- **Changes**:
  1. Pre-Work Protocol table now has a "Workflow to follow" column mapping domains to mandatory workflows
  2. Added `<important>` blocks requiring agents to read and follow workflows step-by-step
  3. "After Fixing a Bug" section renamed from "ADDITIONAL" to "MANDATORY Post-Fix Protocol" with inline steps
  4. New "Debugging Protocol" section with inline steps from `/debug` workflow
  5. Circuit breaker rule (3 failed fixes → STOP) now visible directly in rules

---

## 2026-06-13: Fix — Sidebar Layout Jump/Bounce When Switching Chats (RECURRING)

- **What changed**: Elements from Projects section downward no longer "jump" when switching between chats or clicking sidebar items.
- **Actual root cause**: `SidebarButton` was defined **inside** the `Sidebar` function component. Every re-render created a new function reference → React treated it as a different component type → **unmounted and remounted ALL buttons** (New Chat, Chat, Image Studio, Gallery) every render → DOM teardown/rebuild in 1 frame → layout shift cascade on dividers and everything below.
- **Fix**: Extracted `SidebarButton` to **module level** with `React.memo`, ensuring stable component identity across re-renders.
- **Secondary fixes** (applied first, necessary but not sufficient alone):
  1. `SidebarItem`: removed `initial={{ opacity: 0, x: -10 }}` enter animation → `initial={false}`
  2. `SidebarSection`: replaced `useEffect` localStorage read with synchronous `useState` lazy initializer
  3. `ProjectNode`: replaced `useEffect` localStorage read with lazy initializer + guarded auto-expand with functional updater
  4. `AnimatePresence mode="sync"` → `initial={false}` in chat list wrapper
- **Files**: `Sidebar.tsx`, `SidebarItem.tsx`, `SidebarSection.tsx`, `ProjectNode.tsx`

## 2026-06-12: Fix — UX/UI Audit Minor Batch (27 issues)

### Animation

- **SidebarSection**: Replaced `max-h-[2000px]` CSS hack with Framer Motion `height: "auto"` for smooth collapse
- **SidebarItem**: Added enter animation (`opacity: 0, x: -10` → `1, 0`)

### Visual & A11y

- **Empty states**: Enhanced sidebar empty states with icons + descriptive text
- **Charcoal theme**: Accent color `#9ca3af` → `#8ba3be` (more visible blue-gray)
- **TokenBadge**: Reduced prominence with `opacity-50 hover:opacity-100`
- **ModelSelector**: Dropdown `w-[350px]` → `w-[min(350px,calc(100vw-2rem))]` (mobile safe)
- **SidebarItem**: `div[role="button"]` → native `<button>` for a11y
- **SidebarSection**: Added `<h2 className="sr-only">` + `aria-expanded`
- **Chat scroll**: Added `role="log"` + `aria-live="polite"`
- **HeaderBar**: Hid desktop Language/Theme controls on mobile (duplicate)
- **HeaderBar**: Custom `Bars3Icon` SVG → Lucide `Menu`

### UX Fixes

- **FileManager + Gallery**: Added `toast.error()` for delete failures (was silent)
- **ProjectChat export**: Fixed empty export — now uses `downloadConversationById()` with full messages
- **GEMs tooltip**: Added descriptive tooltip for collapsed sidebar

### i18n

- **ErrorBoundary**: 4 hardcoded English strings → translation keys
- **ConfirmDialog**: Inline ternaries → `t()` calls
- **Canvas.tsx**: 4 inline bilingual checks → translation keys
- **GemList**: `"---"` → `t("noDescription")`

### Code Quality

- Deleted redundant `functions.ts` (duplicate of `functionRegistry.ts`)
- Removed `.bat`, `.ps1` from `SUPPORTED_FILE_TYPES` (conflicts with BLOCKED list)

**Files**: 19 files changed (17 modified, 1 deleted, 1 CSS)

---

## 2026-06-12: Fix — UX/UI Audit Final Major Batch (13/13 remaining issues)

### CSS Foundation

- **tailwind.config.ts**: Redirected 14+ dead shadcn HSL variables to live custom properties (`--card` → `--surface-elevated`, `--destructive` → `--danger`, etc.). Removed `hsl()` wrappers. Deleted dead `chart.*` and `sidebar.*` mappings.
- **motion.ts** [NEW]: Centralized animation constants (`DURATION`, `EASE`, `TRANSITION` presets) for consistent motion across all components.

### Theme Token Migration (27 files, 80+ replacements)

- **AdminDashboard.tsx**: Full migration from hardcoded dark theme (`from-gray-900 via-black`, `text-white`, `bg-white/3`) → design system tokens.
- **27 component files**: Batch replaced `text-red-*` → `--danger`, `text-green-*` → `--success`, `text-amber-*` → `--warning`, `text-blue-*` → `--accent` across chat, gallery, image-gen, projects, sidebar, auth, admin.
- **ProjectSettingsModal**: Overlay `bg-black/60` → `bg-(--overlay)`.

### Accessibility (3 modals migrated to Radix Dialog)

- **ImageCompareModal**: `<div fixed>` → Radix Dialog with focus trap, ESC, `aria-label`, `sr-only` title.
- **GemsManager**: Custom modal → Radix Dialog + theme tokens.
- **UserManager**: Custom modal → Radix Dialog + theme tokens.

### UX Improvements

- **Mobile sidebar**: Added slide-in/slide-out animation (Framer Motion + AnimatePresence).
- **GEM indicator**: Upgraded from `text-[10px]` plain text → prominent accent badge with icon + name.
- **Breadcrumbs**: Added navigation breadcrumb to Project detail page (`Home / Projects / Name`).
- **Client-side file validation**: Added pre-upload checks for file size (50MB), blocked extensions, blocked MIME types with toast feedback.

### Code Quality

- **Cron route**: Moved `/api/files/cleanup` → `/api/cron/cleanup` (Next.js convention).
- **Typed errors**: Migrated 50 `throw new Error()` → `NotFoundError`, `ForbiddenError`, `ValidationError`, `DatabaseError` across conversations.ts, fileService.server.ts, gems.ts.

**Files**: 40 files changed (38 modified, 1 new, 1 moved)

---

## 2026-06-12: Fix — UX/UI Audit Major Batch (15+ issues)

### Theme Token Migration

- **ToastContainer**: Migrated from hardcoded dark (`bg-green-950/90` etc.) to semantic tokens (`--success`, `--danger`, `--warning`, `--accent`). Added `role="alert"` + `aria-live="polite"`.
- **Chat Markdown**: Replaced `text-white`, `bg-white/5`, `border-white/10`, `text-neutral-100/300` with `--text-primary`, `--control-bg`, `--border`, `--text-secondary`.
- **ThinkingBlock**: `border-white/10 bg-white/3` → `border-(--border) bg-(--control-bg)`.
- **StreamErrorBanner**: `bg-red-900/90 border-red-500/50 text-red-200` → `bg-(--danger)/10 border-(--danger)/30 text-(--text-primary)`.
- **Switch**: Thumb `bg-white` → `bg-(--text-primary)`.
- **Button island**: `bg-white/10 text-white border-white/20` → `bg-(--control-bg) text-(--text-primary) border-(--control-border)`.
- **IconPicker**: `bg-white/5 hover:bg-white/10 border-white/10` → `bg-(--control-bg) hover:bg-(--control-bg-hover)`.
- **Soviet theme**: Added distinct `--danger: #b91c1c` to differentiate from `--accent: #ef4444`.

### Bilingual (21 new keys, ~30 hardcoded strings replaced)

- **useConversation.ts**: 5 hardcoded Vietnamese toasts → `t()` calls.
- **InputForm.tsx**: 8 hardcoded English strings (IMAGE MODE, Add..., Stop, etc.) → `t?.key` pattern.
- **TokenBadge.tsx**: 4 hardcoded labels (Input/Output/Thinking/tokens) → `t()` calls.
- **ChatBubble.tsx**: "Thinking Process", "ME" → `t()` calls.

### UX Safety

- **KnowledgePanel**: Delete document now requires confirmation via `confirm()` store.
- **UserManager**: Rank change now requires confirmation dialog before executing.

### Accessibility

- **FloatingMenuTrigger**: Added `aria-label="Open menu"`.
- **ToastContainer**: Added `role="region" aria-label="Notifications" aria-live="polite"`, `role="alert"` per toast, `aria-label` on dismiss button.

**Files**: ToastContainer, utilities.css, ChatBubble, StreamErrorBanner, switch, button, IconPicker, soviet.css, FloatingMenuTrigger, useConversation, InputForm, TokenBadge, KnowledgePanel, UserManager, config.ts

---

## 2026-06-12: Fix — UX/UI Audit Critical Batch (10 issues)

### Phase 1: CSS/Theming

- **Tooltip broken**: `bg-popover text-popover-foreground` → `bg-(--surface-elevated) text-(--text-primary)` — `--popover` was never defined in any theme CSS.
- **Avatar fallback broken**: `bg-muted` → `bg-(--surface-muted)` — `--muted` never defined.
- **`--surface-elevated` per glassmorphism theme**: Added to nebula, aqua, holo, orchid, sunset — dialogs/popovers now match theme tone instead of showing base dark surface.
- **`prefers-reduced-motion`**: Added `<MotionConfig reducedMotion="user">` in providers.tsx + CSS `@media (prefers-reduced-motion: reduce)` fallback for non-Framer animations.

### Phase 2: Accessibility

- **Sidebar ARIA**: Added `aria-label="Main navigation" role="navigation"` on both desktop and mobile `<aside>`.
- **Mobile drawer → Radix Dialog**: Replaced custom overlay with `Dialog.Root/Portal/Overlay/Content` for automatic focus trap, ESC close, scroll lock. Added `Dialog.Title` (sr-only) and `aria-label` on close button.
- **Global `focus-visible`**: Added `:focus-visible { outline: 2px solid var(--accent) }` + `:focus:not(:focus-visible) { outline: none }` in utilities.css.
- **ThinkingLevelSelector → Radix DropdownMenu**: Replaced custom useState+backdrop dropdown with `DropdownMenu/Trigger/Content/MenuItem` for keyboard nav and ARIA.

### Phase 3: Types & Bilingual

- **Type deduplication (facade pattern)**: `types/chat.ts` and `types/image-gen.ts` now re-export from authoritative `lib/features/` sources. Eliminated `Conversation` drift (missing `projectId`), `ImageGenOptions` drift (missing `referenceImage`).
- **Projects bilingual**: Added 41 translation keys. Replaced 44 hardcoded English strings across `projects/[id]/page.tsx`, `CreateProjectModal.tsx`, `ProjectSwitcher.tsx` with `t()` calls. Fixed mixed Vietnamese toast.

**Files**: tooltip.tsx, avatar.tsx, 5× glassmorphism CSS, utilities.css, providers.tsx, Sidebar.tsx, ThinkingLevelSelector.tsx, types/chat.ts, types/image-gen.ts, config.ts, projects/[id]/page.tsx, CreateProjectModal.tsx, ProjectSwitcher.tsx

---

## 2026-06-12: Refactor — UX/UI Audit Phase 4 (Waves 1-2)

### Wave 1: Font Sizes & Token Cleanup

- **`text-[11px]` → `text-xs`**: Swept all 66 violations. Option B: kept `text-[10px]` on
  VN/EN toggles, group labels, dropdown headers, small badges.
- **`#d97706` × 4**: HeaderBar theme swatch fallback → `var(--accent)`.
- **`bg-neutral-800`**: `base.css` scrollbar thumb + `GemPreview` → `var(--control-border)`.
- **`text-[9px]`**: HeaderBar mobile group label → `text-[10px]` (below floor).
- **Files**: HeaderBar, ModelSelector, SmartCode, ThinkingLevelSelector, FileInMessage,
  FileManagerPanel, FilePreviewArea, Canvas, signin/page, GemPreview, base.css

### Wave 2: Modal Migration

- **`DeleteConfirmModal` → DELETED**: Replaced with imperative `confirm()` from `confirmStore`.
  - `ChatApp.tsx`: Removed lazy import + `<Suspense>` render block.
  - `useChatModals.ts`: `openDeleteModal` now calls `confirm({ variant: "danger" })` directly;
    removed 4 state variables (`showDeleteModal`, `conversationToDelete`, etc.).
  - `ProjectSettingsModal.tsx`: 2 × `<DeleteConfirmModal>` → 2 × `confirm()` calls; also
    fixed dead tokens (`bg-primary`, `text-primary-foreground`, `red-500`) → Vikini tokens.
  - **Deleted**: `src/app/components/DeleteConfirmModal.tsx` (124 lines).
- **`CreateProjectModal` → Radix Dialog**: Replaced `div fixed inset-0` with `<Dialog>` +
  `<DialogContent>`. Dead tokens (`bg-muted/50`, `text-muted-foreground`, `bg-primary`,
  `text-destructive`, `border-border`) → Vikini tokens. Now has focus trap + ESC.
- **Gallery Detail Modal → Dialog**: Wrapped with `<Dialog>` + `<DialogContent>`, added
  `<DialogTitle>` for accessibility. Focus trap + ESC free from Radix.

### Wave 3: Admin & Gallery Polish

- **UserManager**: 4 × native `<select>` → Radix `<Select>` primitive. Removed all
  `bg-[#1a1a1a]`, `colorScheme: "dark"` inline styles.
- **GalleryView compare mode**: `purple-500` → `--accent` token (border, ring, indicator).
- **ImageCompareModal**: `purple-500` → `--accent` token (overlay toggle, model badge).

### Wave 4: Auth Pages

- **@ts-ignore × 3 REMOVED**: signin/page.tsx, error/page.tsx, confirm-dialog.tsx.
- **`window.location.href`** → `useRouter().push()` in error/page.tsx.
- **AccessPendingScreen** → bilingual with `useLanguage()` + 7 new translation keys.
- **`#020617`**: Kept per decision (login pages always dark).

### Verification

- `type-check` ✅, `lint` ✅, `test` ✅ (2 pre-existing env failures).
- **Total files changed**: 22+ files modified, 1 file deleted across all 4 waves.

### Bug Fix (mid-wave)

- **CreateProjectModal color picker**: Fixed self-closing `<button />` + TW v4 arbitrary
  value syntax (`ring-offset-[var(--surface)]`).

---

## 2026-06-12: Fix — GemManager Scroll + Image Studio Delete Confirm + Token Cleanup

### Bug Fixes

- **GemManager scroll lost**: Gem list container used `lg:overflow-y-visible` which
  killed vertical scroll on desktop. Changed to keep `overflow-y-auto` with
  `max-h-[60vh]` at all breakpoints. Added `min-h-0` on flex parent for proper
  flex-scroll containment.
- **Image Studio delete without confirm**: Sidebar `onDeleteConversation` called
  `deleteConversation()` directly without user confirmation. Added `confirm({ variant: "danger" })`
  from `confirmStore`.

### Token & Standards Cleanup

- **GemList**: `red-900/50`, `red-300`, `red-950/40` → `--danger` tokens; `text-neutral-*`
  → `text-(--text-secondary)`; all `text-[10px]`/`text-[11px]` → `text-xs`.
- **GemManager**: `text-[10px]` on Reset Default button → `text-xs`.
- **ImageGenStudio**: Dead `bg-destructive text-destructive-foreground` → `bg-(--danger)
text-(--danger-foreground)`.

### Verification

- `type-check` ✅, `lint` ✅.

- **Files changed**: `GemManager.tsx`, `GemList.tsx`, `ImageGenStudio.tsx`

---

## 2026-06-12: Refactor — UI/UX Phase 3 (Migrate surfaces to canonical primitives)

> Builds on Phase 1. Unifies confirmation dialogs and loading states across features.

### Migrated confirmations → imperative `confirm()`

- `features/gems/components/GemManager.tsx` — removed `pendingDeleteGem` state + hand-rolled
  `fixed inset-0` modal; `onDelete` now calls `confirm({ variant: "danger" })`. Bilingual
  labels preserved via `t()`.
- `admin/components/GemsManager.tsx` — removed `pendingDeleteId` state + custom modal; same pattern.
- `features/gallery/components/GalleryView.tsx` — replaced the 2-step inline delete
  (`showDeleteConfirm`) with a single button + `confirm()`; removed the now-dead state and its
  resets in `handlePrev/NextImage`. Hardcoded `red-500` swapped for `--danger` token.

### Loading states → `Skeleton`

- `GalleryView` — initial grid load now shows a 10-cell `Skeleton` grid matching the image
  layout instead of a lone centered spinner.

### Verification

- `type-check` ✅, `lint` ✅, `build` ✅.
- Tests: 100 passed; 2 pre-existing env failures in `limits.test.ts`, unrelated.

- **Files changed**: `features/gems/components/GemManager.tsx`, `admin/components/GemsManager.tsx`, `features/gallery/components/GalleryView.tsx`

### Docs / standards

- Corrected `rules/03-ui.md`: documented the live token vocabulary; banned the dead shadcn
  token classes (`bg-primary`, `bg-destructive`, `bg-popover`, …) that compile to empty styles
  under Tailwind v4; added accessibility + min-font + no-hand-rolled-modal standards.
- `docs/architecture.md`: added a Design System (Tokens & Primitives) section + `confirmStore`.
- `docs/lessons-learned.md`: recorded the dead-token and hand-rolled-modal lessons.

---

## 2026-06-12: Refactor — UI/UX Phase 1 (Primitives + Design Tokens)

> Direction A (refine current look) with C accents (glow on destructive surfaces).
> Foundational pass from the UX/UI audit (`docs/ux-ui-audit.md`).

### Root cause fixed: dead shadcn token layer

- **Symptom**: `components/ui/` primitives (Button, Dialog, Input, Card, Select, Switch,
  Popover, Dropdown) referenced shadcn tokens (`--background`, `--destructive`, `--ring`,
  `--radius`, `--muted-foreground`, …) that are **defined nowhere**, and `tailwind.config.ts`
  is **not loaded** under Tailwind v4 (no `@config`). The utilities resolved to empty styles,
  so dialogs rendered transparent and dropdowns had no background. Features worked around this
  by hardcoding `--surface`/`white/X` glass on top — the source of the design drift.
- **Fix**: rewrote all primitives onto the live Vikini token vocabulary
  (`--surface`, `--surface-elevated`, `--text-primary`, `--border`, `--control-bg`,
  `--control-border`, `--accent`). Added semantic state tokens.

### Added — design tokens (`styles/themes/_shared/base.css`)

- `--danger` / `--danger-hover` / `--danger-foreground`, `--success`, `--warning`
- `--accent-foreground` (near-black, readable on all 15 theme accents)
- `--ring`, `--radius`, `--overlay`

### Added — primitives

- `components/ui/skeleton.tsx` — canonical loading placeholder.
- `lib/store/confirmStore.ts` + `components/ui/confirm-dialog.tsx` — imperative
  `confirm()` API (replaces `window.confirm()`), async in-dialog loading, `danger` glow
  variant. Host mounted globally in `MainLayout`. Focus-trap / ESC / `role="dialog"`
  come from Radix.

### Migrated

- `projects/[id]/page.tsx` — 2 native `confirm()` → `confirm()` store.
- `chat/components/ChatApp.tsx` — 2 hand-rolled modal `div`s (rename, delete message)
  → `Dialog` primitive (now with focus-trap + ESC).

### Verification

- `type-check` ✅, `lint` ✅, `build` ✅ (no errors/warnings).
- Tests: 100 passed; 2 pre-existing env failures in `limits.test.ts`
  ("Missing Supabase service role key"), unrelated to this change.

- **Files changed**: `styles/themes/_shared/base.css`, `components/ui/{button,dialog,alert-dialog,input,textarea,card,select,switch,popover,dropdown-menu,skeleton,confirm-dialog}.tsx`, `lib/store/confirmStore.ts`, `app/features/layout/components/MainLayout.tsx`, `app/projects/[id]/page.tsx`, `app/features/chat/components/ChatApp.tsx`

---

## 2026-06-11: Fix — AI Not Reading Uploaded Images + Table Format Breaking

### Bug 1: AI không chủ động đọc file ảnh upload

- **Symptom**: AI không mô tả/acknowledge ảnh upload, đặc biệt ảnh thứ 2 trở đi. Chỉ đọc khi user yêu cầu rõ ràng.
- **Root causes**:
  1. Ảnh thiếu label `[NEWLY ATTACHED]` — chỉ text files mới có
  2. Gemini Files API gửi `fileData` trần không kèm text label
  3. Header instruction chỉ nói "don't execute" (phòng thủ), không yêu cầu AI mô tả ảnh
- **Fixes**:
  1. Thêm `[NEWLY ATTACHED]` label cho ảnh (giống text files)
  2. Thêm text label trước Gemini Files API `fileData` parts
  3. Thêm instruction: "For IMAGE attachments: Always briefly acknowledge and describe what you see in EACH image"
  4. Thêm summary note khi >1 ảnh: `[NOTE: N images attached. Please acknowledge ALL images]`

### Bug 2: Format bảng bị vỡ trong chat

- **Symptom**: Cột header bị nén chữ dọc (mỗi ký tự 1 dòng), `<br>` hiển thị như text thay vì xuống dòng.
- **Root causes**:
  1. `display: block` trên `.chat-markdown table` phá vỡ table layout algorithm → cột ngắn bị nén tới 0px
  2. ReactMarkdown không bật `rehype-raw` → HTML tags (`<br>`) bị escape thành text
- **Fixes**:
  1. Thay `display: block` bằng `table-layout: auto` (wrapper div đã handle scroll)
  2. Thêm `white-space: nowrap` cho `thead th` + `min-width: 80px` cho `td`
  3. Thêm `rehype-raw` vào ReactMarkdown rehypePlugins (đã có trong package.json)

- **Files changed**: `chatStreamCore.ts`, `utilities.css`, `ChatBubble.tsx`

---

## 2026-06-11: Fix — IMAGE_SAFETY Error Not Surfaced to User

- **Symptom**: When Gemini blocks image generation due to safety filters (e.g., brand names like "Heineken"), user sees generic "Image generation failed" error instead of an actionable message.
- **Root cause**: `GeminiNativeImageProvider` didn't check `finishReason` on candidates. When `finishReason` was `IMAGE_SAFETY`, `content.parts` was empty, triggering generic "No image parts in Gemini response" error. Route handler then masked it with generic 500.
- **Fixes**:
  1. `GeminiNativeImageProvider.ts`: Check `finishReason` before parts — detect `IMAGE_SAFETY`, `SAFETY`, `RECITATION` and throw user-friendly messages with guidance.
  2. `route.ts`: Surface safety-related errors with 422 status instead of generic 500.
  3. `ImageGenStudio.tsx`: Display API error message in error modal instead of generic translation.
  4. `useImageGenController.ts`: Fix `data.error` extraction (was passing whole object → `[object Object]`).
  5. `constants.ts`: Added `UNPROCESSABLE_ENTITY: 422` to `HTTP_STATUS`.
- **Files changed**: `GeminiNativeImageProvider.ts`, `route.ts`, `ImageGenStudio.tsx`, `useImageGenController.ts`, `constants.ts`

---

## 2026-06-09: Fix Regenerate and Edit Buttons Failing Silently & Delete Modal Improvements

- **Symptom**:
  - The "Regenerate" and "Edit" buttons in the chat interface sometimes failed silently for newly generated messages.
  - The Delete Conversation modal had two overlapping "X" close buttons and lacked visual feedback when clicking "Delete".
- **Root causes**:
  1. `handleRegenerate` and `handleEdit` attempted to find the message index using object reference equality (`m === specificMessage`) on an array returned by `normalizeMessages`, which created new object references.
  2. Fallback matching logic relied on `specificMessage.id`, which could be missing if the background reload from the server hadn't finished.
  3. Original user message attachments (`fileIds`) were lost on regenerate/edit because they weren't passed down to `coreSend`.
  4. The custom `DeleteConfirmModal` card wrapper was inside `DialogContent` which rendered its own default close button underneath the custom one.
  5. The `onConfirm` action in `DeleteConfirmModal` lacked a loading state to show processing status.
- **Fixes**:
  1. Added fallback matching logic to compare `role` and `content` when the ID is missing for regenerate/edit.
  2. Extracted `fileIds` from the `meta` of the user message and passed them to `coreSend` to preserve attachments.
  3. Added `[&>button]:hidden` to `DialogContent` to hide the default unstyled close button.
  4. Added `isDeleting` state in `DeleteConfirmModal` with a `Loader2` spinner and disabled buttons during deletion.
- **Files changed**: `useChatStreamController.ts`, `DeleteConfirmModal.tsx`

---

## 2026-05-29: Fix — Sidebar Chat List Flicker on Every Interaction

- **Symptom**: Chat list flickered (flash/remount) on every click, button press, or window minimize/restore.
- **Root causes**:
  1. `SidebarContent` was an inline component inside `Sidebar` — React treated it as a new component type each render → full unmount/remount of all children including `AnimatePresence` + `SidebarItem` animations.
  2. `SidebarItem` `initial={{ opacity: 0, x: -10 }}` replayed on every remount.
  3. SWR `revalidateOnReconnect` was default `true` — refetched on window restore.
- **Fixes**:
  1. Converted `SidebarContent` from inline component to render function (`renderSidebarContent`) — React now reconciles stably by key.
  2. Added `hasMountedRef` to skip initial animation on re-renders (entrance animation still plays on first mount).
  3. Added `revalidateOnReconnect: false` to SWR config.
- **Files changed**: `Sidebar.tsx`, `SidebarItem.tsx`, `useConversation.ts`

---

## 2026-05-29: Image Studio — Major Augmentation (4 Phases)

### 🟢 Phase 1: Image Editing (Inpainting / Style Transfer / Extend)

- **New `/api/edit-image` endpoint** — Accepts source image + edit prompt → Gemini Native Image Gen → returns edited image saved as new message.
- **New `EditImageModal` component** — Dialog with source preview, edit prompt textarea, model selector (Flash/Pro), aspect ratio, 6 suggestion chips with stagger animation.
- **Canvas "Edit" button** — Blue pill button with Pencil icon appears on image hover overlay.

### 🟢 Phase 2: Image-to-Image (Reference Upload)

- **ControlPanel reference image section** — Drag-and-drop / click-to-upload with thumbnail preview + remove button.
- **Auto-routing** — When reference image present, generate-image API auto-routes to `gemini-native` provider.
- **GeminiNativeImageProvider update** — Supports `referenceImage` in options, sends as `inlineData` part alongside text prompt.

### 🟢 Phase 3: Lightbox trong Studio

- **New `ImageLightbox` component** — Fullscreen overlay (z-50) with zoom (scroll wheel, +/- buttons, 1x-5x), pan (mouse drag when zoomed), keyboard navigation (←→, Esc, +/-), mobile swipe via Framer Motion drag, bottom info bar with prompt/badges, action buttons (Remix/Edit/Download/Delete), double-click zoom toggle.
- **Canvas click handler** — Click image opens lightbox at that index.

### 🟢 Phase 4: Batch Generation

- **Rank-based quota system** — basic: 2 images/10 uses, pro: 2-3 images/10+10 uses, admin: 2-4 images/999 uses. Daily tracking via Upstash Redis.
- **New `batchGenQuota.ts` module** — Config, Redis helpers, `incrementBatchGenUsage()`.
- **New `/api/batch-gen-quota` endpoint** — Returns user's quota status per batch size.
- **ControlPanel batch selector** — 4-button grid with hover/longpress tooltip showing remaining daily uses, disabled state when exhausted.
- **Sequential batch generation** — ImageGenStudio generates N images sequentially with "Generating 2/4..." progress label, refreshes after each.
- **Quota refresh** — Auto-refetch after batch generation completes.

### 🔧 Code Quality

- 32 new bilingual translation keys (vi+en) for editing, reference, lightbox, batch gen.
- TypeScript strict: 0 errors. ESLint: 0 errors.
- New files: 5 (EditImageModal, ImageLightbox, edit-image route, batch-gen-quota route, batchGenQuota module).
- Modified: 6 (config.ts, Canvas.tsx, ControlPanel.tsx, ImageGenStudio.tsx, generate-image route, GeminiNativeImageProvider).

---

## 2026-05-29: Image Studio — Mobile Layout Fix + UX Overhaul

### 🔴 Critical Fix

- **Mobile layout completely broken** — ControlPanel used `w-full` on mobile, pushing Canvas (Results) off-screen. Added mobile tab system (Studio/Results) with animated indicator, auto-switch to Results after generation.

### 🟡 UX Improvements

- **Empty state redesigned** — Glassmorphism card with animated floating icon, gradient glow, prompt suggestions (rotating curated + recent prompts).
- **Framer Motion animations** — Image cards stagger in, shimmer skeleton loading, smooth empty state fade-in.
- **HeaderBar props fixed** — Was `t={}` + `language="en"` hardcoded, now receives proper translation dict and language handler.
- **Responsive padding** — Canvas `px-4 md:px-6 lg:px-8`, ControlPanel `px-4 md:px-6`.

### 🔧 Code Quality

- Removed `bg-black` hardcode → `bg-(--surface-elevated)`, removed broken `col-span-full` + decoration div.
- 7 new bilingual keys: `studioTabStudio/Results`, `studioEmptyTitle/Desc`, `studioTryPrompt`, `studioRecentPrompts`, `studioSuggestedPrompts`.

### Files changed

- **Modified**: ImageGenStudio.tsx, Canvas.tsx, ControlPanel.tsx, config.ts

---

## 2026-05-29: Audit Fix Batch — 16 issues resolved

### 🔴 Critical Bug Fixes

- **FileInMessage onClick not wired** — ChatBubble.tsx now passes `onClick={setLightboxFile}` + renders FileLightbox for in-message file preview
- **Duplicate `validateFile`** — Removed 63-line local copy from fileService.server.ts, imports from fileValidation.ts
- **PDF text extraction for non-Gemini** — Added `pdf-parse` for server-side PDF text extraction; non-Gemini providers (Claude, DeepSeek) can now read PDF content

### 🟡 UX Improvements

- **FileLightbox error state** — Signed URL fetch failure now shows error UI + retry button (was infinite spinner)
- **Filename truncation preserves extension** — `report-final-v2.pdf` → `report-fi…v2.pdf` (was `report-final-v...`)
- **File navigation in lightbox** — Prev/Next arrows + keyboard (←/→) + file counter "2 / 5"
- **Upload retry** — 1 automatic retry on network error/timeout with 1s delay

### ♿ Accessibility

- **FilePreviewCard** — Added keyboard handler (Enter/Space), aria-label on card
- **FileLightbox** — Focus trap, focusable container, Tab wrapping
- **FilePreviewCard aria-label** — Screen reader announces "Preview filename.pdf"

### 🔧 Code Quality

- **Shared utils** — Created `lib/utils/fileDisplayUtils.ts` with `formatFileSize`, `KIND_ICONS`, `KIND_COLORS`, `truncateFilename` (eliminated 4× duplication)
- **`pickFirstEnv` consolidated** — Removed 3 local copies, all import from `lib/utils/config.ts`
- **`toInt`/`toBytes` dedup** — Removed identical `toBytes()`, unified to `toInt()`
- **`token_count` populated** — File upload now estimates and stores token count
- **Bilingual strings** — FileLightbox translated, all hardcoded English replaced with `t?.key` pattern
- **FileInMessage colors** — Replaced hardcoded `bg-white/10` with theme-aware `bg-[var(--surface)]/15`
- **FileManagerPanel** — `console.error` → `logger.error`

### Files changed

- **New**: `lib/utils/fileDisplayUtils.ts`
- **Modified**: ChatBubble.tsx, FileLightbox.tsx, FilePreviewCard.tsx, FileInMessage.tsx, FileManagerPanel.tsx, useFileUpload.ts, fileService.server.ts, fileProcessors.ts, chatStreamCore.ts, config.ts
- **Deps**: Added `pdf-parse` + `@types/pdf-parse`

---

## 2026-05-29: Fix — Files persisting in input + File Manager dropdown redesign

- **Bug: Files stayed in input after send**
  - Root cause: `markAsSent()` was inside `useDebounceCallback` (500ms delay), so files remained visible during debounce window
  - Fix: Snapshot fileIds and call `markAsSent()` synchronously in `handleSubmit` before debounce fires
- **Bug: `[object Object]` rendering in file cards**
  - Root cause: Zustand store used `Set<string>` for `sentFileIds`. React can't serialize Sets properly → renders `[object Object]`
  - Fix: Changed `Set<string>` → `string[]` with `[...new Set([...old, ...new])]` for dedup
- **UX: File Manager redesigned as dropdown**
  - Replaced full-screen slide-out panel with compact dropdown anchored above "📁 Files" button
  - Click-outside and Escape to close, toggle behavior, mobile-friendly width
- **Files affected**: store.ts, InputForm.tsx, FileManagerPanel.tsx, ChatControls.tsx

## 2026-05-29: File UX Overhaul — Message-attached Files + File Manager

- **Files sent with messages** (Claude-style): Files now appear inside user message bubbles instead of persisting on the input bar. After sending, file preview clears and file chips appear inline in the bubble.
- **AI file priority**: Newly attached files are labeled `[NEWLY ATTACHED]` and sorted first in context. AI is instructed to prioritize reading them.
- **File Manager Panel**: New slide-out panel (📁 Files button in toolbar) lists all conversation files with kind icons, size, relative dates, and delete functionality.
- **Delete animations**: File cards now show a spinner when deleting, with smooth exit animations via Framer Motion.
- **Backend**: `fileIds` added to chat stream request schema, saved in user message meta, passed through to `processAttachments()` for priority ordering.
- **Files affected**: validators.ts, chatStreamCore.ts, useChatStreamController.ts, ChatControls.tsx, InputForm.tsx, ChatBubble.tsx, FileInMessage.tsx, FilePreviewCard.tsx, FileManagerPanel.tsx (new), ChatApp.tsx

## 2026-05-29: Fix — Files not showing in UI after upload

- **Root cause**: SWR fetcher expected plain array but API returned `{ data: { files: [...] } }`. `Array.isArray()` returned false → empty file list.
- **Fix**: Properly unwrap nested API response in `useFiles.ts` fetcher.
- **Also fixed**: Upload race condition — optimistic SWR update now passes file data from XHR response to prevent gap between queue removal and SWR refetch.

---

## 2026-05-28: Unified File System Refactor — Single Table + Inline-first UX

- **What changed**: Complete rewrite of the file upload system. Consolidated dual-table architecture (attachments + files) into a single unified `files` table with 30-day TTL. Replaced 903-line `AttachmentsPanel` with clean inline-first design.
- **Why**: Legacy system had 6 API routes, 2 DB tables, 3 separate upload paths, and an AttachmentsPanel that duplicated logic with InputForm. Users found the UX confusing compared to ChatGPT/Gemini.
- **Backend changes**:
  - New DB migration: `021_unify_files_system.sql` — drops legacy `attachments` table, adds `expires_at` column with 30-day TTL
  - Shared validation: `fileValidation.ts` — magic bytes, MIME normalization, blocked extensions
  - File processors: `fileProcessors.ts` — ZIP listing, text extraction, AI analysis
  - Unified service: `fileService.server.ts` — TTL, batch download, cleanup, Gemini URI refresh
  - New API routes: `/api/files/[id]/analyze`, `/api/files/cleanup` (cron)
  - `conversations.ts`: simplified `deleteConversation()` to use unified `deleteFilesByConversation`
  - `chatStreamCore.ts`: removed all legacy attachment code, uses static imports from `fileService.server`
- **Client state**:
  - `store.ts` (Zustand): per-file upload queue with progress tracking
  - `useFiles.ts` (SWR): single source of truth for file data
  - `useFileUpload.ts`: unified hook — drag/drop (1 window handler), paste (1 global handler), file picker, XHR progress
- **UI components**:
  - `FilePreviewCard.tsx`: thumbnail/icon card with upload progress animation
  - `FilePreviewArea.tsx`: horizontal scrolling inline preview above textarea
  - `FileLightbox.tsx`: full-screen file preview (images, video, audio, text, documents)
  - `FileInMessage.tsx`: collapsible file indicator in chat bubbles
  - `InputForm.tsx`: rewritten 513→280 lines, integrates all new hooks/components
  - `ChatControls.tsx`: removed FILES button, AttachmentsPanel import
  - `ChatApp.tsx`: removed useFileDragDrop, attachmentsRef, file state
- **Deleted files**: `AttachmentsPanel.tsx` (903 lines), `FileChips.tsx`, `FileTypesHelp.tsx`, `useFileDragDrop.ts`, `lib/features/attachments/` (entire directory), `app/api/attachments/` (6 routes), `app/api/cron/attachments-cleanup/`, `types/attachments.ts`, `lib/features/attachments/store.ts`
- **Verification**: `npm run type-check` ✅, `npm run lint` ✅ (0 errors, 0 warnings)

---

## 2026-05-08: Fix Sidebar Chat List Flickering During Streaming & Typing

- **What changed**: Chat list in sidebar no longer flickers continuously during streaming or when typing in the input field.
- **Why**: Despite `Sidebar` being wrapped with `React.memo` and all callback props being stabilized with `useCallback` (previous fix on 2026-05-07), the `personalConversations` array returned by `useConversation()` was computed inline without `useMemo`. Every re-render of `ChatApp` (triggered by typing/streaming state changes) created a new array reference → `filteredConversations` changed → `React.memo` on `Sidebar` was bypassed → entire sidebar re-rendered every 15ms during streaming (typewriter tick) and every keystroke.
- **Root cause**: `conversations.filter((c) => !c.projectId)` on line 489 of `useConversation.ts` was NOT wrapped in `useMemo`, creating a new array reference on every hook invocation.
- **Fix**: Wrapped `personalConversations` with `useMemo([conversations])` to stabilize the reference.
- **Files changed**: `useConversation.ts`

---

## 2026-05-07: Implement Composite Cache + KB Cache (Strategy B + D)

- **What changed**: Complete rewrite of context caching to properly support GEM personas + tools.
- **Strategy B (Composite Cache)**: System instruction, tools, and toolConfig are now cached _together_ in a single `ai.caches.create()` call. Cache key includes tools fingerprint, so different tool combinations (web search on/off) create separate cache entries. This eliminates the 400 error caused by sending `cachedContent` + `tools` in the same request.
- **Strategy D (KB Cache)**: Project knowledge base documents are now cached separately for monitoring and future cost optimization. Logging tracks cache hit rates per project (`[KB CACHE] HIT/CREATED`).
- **`executeStream` update**: When `cachedContent` is active, `system_instruction`, `tools`, AND `toolConfig` are ALL omitted from the request (they're inside the cache).
- **Token savings**: ~87% cost reduction on cached input tokens for GEM personas ≥4096 chars.
- **Files changed**: `contextCache.ts` (full rewrite), `chatStreamCore.ts`, `streaming.ts`

## 2026-05-07: Fix Project Info Panel Not Updating After Document Upload/Delete

- **What changed**: Project Info stats (Documents count, Storage) now refresh immediately after uploading or deleting knowledge documents.
- **Why**: After uploading files to a project's Knowledge Base, the Info panel still showed `Documents: 0` and `Storage: 0.00 / 5 MB` because `fetchProjects()` was never called to refresh the project stats in the Zustand store.
- **Root cause**: `handleUpload()` and `handleDeleteDocument()` only called `fetchDocuments()` (refreshing the file list), but did NOT call `fetchProjects()` to update `project.document_count` and `project.storage_bytes` in the store.
- **Fix**: Both `ProjectSettingsModal.tsx` and `projects/[id]/page.tsx` now call `Promise.all([fetchDocuments(), fetchProjects()])` after document mutations.
- **Files changed**: `ProjectSettingsModal.tsx`, `app/projects/[id]/page.tsx`

## 2026-05-07: Fix Sidebar Flickering on Every Keystroke

- **What changed**: Sidebar no longer re-renders when typing in the chat input.
- **Why**: Each keystroke changed `input` state in `ChatApp`, which re-rendered the entire component tree including `Sidebar`. Since `Sidebar` was not memoized and received inline arrow functions as props, it fully re-rendered on every character typed.
- **Root cause**: (1) `Sidebar` was not wrapped with `React.memo()`. (2) 10+ callbacks were passed as inline arrow functions → new references every render → memo would be useless anyway.
- **Fix**:
  1. Wrapped `Sidebar` with `React.memo()` for shallow prop comparison
  2. Extracted all 10 inline callbacks into `useCallback` hooks with stable dependencies
  3. Destructured `openRenameModal`/`openDeleteModal` from `modals` object to avoid unstable object reference in deps
- **Files changed**: `Sidebar.tsx`, `ChatApp.tsx`

---

## 2026-05-06: Post-Refactor Audit — Security, Cleanup & UX Polish

- **What changed**: Audit pass over the Dual Storage refactor, found and fixed 4 issues:
  1. **RLS Policy Fix**: Removed broken `auth.uid()::text` RLS policies from `files` table. The project uses **email** as `user_id` (not Supabase Auth UUID), and all other tables rely on server-side enforcement via `supabaseAdmin` (service_role). Added documentation comment explaining the pattern.
  2. **Conversation Delete Cleanup**: `deleteConversation()` now also calls `deleteFilesByConversation()` before removing the conversation row. Previously only legacy `attachments` were cleaned up, leaving orphaned `files` records.
  3. **Delete Animations**: Added smooth exit animations (Framer Motion) to:
     - `AttachmentsPanel`: Files slide left + fade on delete, spinner replaces trash icon during operation, optimistic removal with rollback on error.
     - `Sidebar`: Conversations fade + slide left when deleted, `AnimatePresence` wraps the list for proper exit transitions.
     - Both use `deletingIds`/`deletingId` state for visual feedback during async operations.
  4. **FileChips ↔ AttachmentsPanel Sync**: Replaced local-only `uploadedFiles` state in `InputForm` with API-synced fetch. Both components now listen to the shared `vikini:attachments-changed` event and fetch from `/api/files`, ensuring files appear in both places regardless of upload source.
- **Files changed**: `020_create_files_table.sql`, `conversations.ts`, `AttachmentsPanel.tsx`, `Sidebar.tsx`, `SidebarItem.tsx`, `InputForm.tsx`

---

## 2026-05-05: File System Refactor — Dual Storage (Gemini Files API + Supabase)

- **What changed**: Complete refactor of the attachment/file upload system:
  1. **Dual Storage Architecture**: Files are now uploaded to both Gemini Files API (48h, free, native multimodal processing) and Supabase Storage (permanent fallback). Gemini models use `fileUri` references (zero re-download), non-Gemini models (DeepSeek, Claude) use base64/text extraction from Supabase.
  2. **New DB Table**: `files` table replaces `attachments` with Gemini-specific columns (`gemini_file_name`, `gemini_file_uri`, `gemini_expires_at`), text extraction cache (`extracted_text`), and file classification (`kind`).
  3. **Simplified Upload Flow**: Replaced 3-step signed URL upload (sign → PUT → complete) with single FormData POST to `/api/files/upload`. Updated both `AttachmentsPanel.tsx` and `InputForm.tsx`.
  4. **Provider-Aware Chat Integration**: `chatStreamCore.ts` `processAttachments()` now detects model provider and routes files accordingly: Gemini → Files API URI (`fileData`), others → download + `inlineData`/text. Streaming converters already handle `inlineData` → `image_url` (DeepSeek) and → `base64` (Claude).
  5. **Auto-Refresh**: `refreshGeminiUri()` automatically re-uploads to Gemini when 48h expiry is reached, downloading from Supabase transparently.
  6. **Video/Audio Support**: New file types now supported for Gemini models (mp4, mov, webm, mp3, wav, ogg). Non-Gemini models see descriptive notes. File input accept list updated.
  7. **Lazy Text Caching**: When text content is downloaded for non-Gemini providers, it's automatically cached in `extracted_text` column for future requests (non-blocking).
  8. **Inline File Chips (UI)**: New `FileChips.tsx` component renders uploaded files as color-coded chips inside the input box (ChatGPT-style). Icons per file type, ⚡ Gemini-ready badge, animated entry/exit, hover-to-remove.
  9. **Backward Compatible**: Legacy `/api/attachments` routes still work. UI reads from both tables and deduplicates.
- **Files changed**: `types/files.ts` (NEW), `fileService.server.ts` (NEW), `FileChips.tsx` (NEW), `/api/files/*` routes (NEW), `chatStreamCore.ts`, `AttachmentsPanel.tsx`, `InputForm.tsx`, `020_create_files_table.sql` (migration)

---

## 2026-05-05: Phase 2 — Agentic Capabilities (Function Registry + Embedding 2)

- **What changed**: 3 improvements from Phase 2 of the Architecture Gap plan:
  1. **Function Calling Registry** (`functionRegistry.ts` NEW): Replaced static `BUILT_IN_FUNCTIONS` array with extensible Map-based registry. `registerFunction()` auto-registers declarations + async handlers. Added 2 new built-in functions: `get_weather` (redirects to web search), `calculate` (server-side math). Old `functions.ts` preserved for backward compat but no longer imported.
  2. **Tool Combination Engine**: Already completed (Gemini 3 Tool Context Circulation). Verified all paths properly forward `allResponseParts` and `functionCall.id`.
  3. **Gemini Embedding 2**: Added `gemini-embedding-2` (multimodal, text+image+video+audio embedding) to `EmbeddingModel` type. All tiers now have access. Implemented task-prefix formatting (`formatQueryForRAG`, `formatDocumentForRAG`) per official docs — queries use `task: question answering | query: X`, documents use `title: X | text: Y`. Added `outputDimensionality` config support. Updated `searchKnowledge()` and `uploadDocument()` to auto-format when model is embedding-2.
- **Files changed**: `functionRegistry.ts` (NEW), `streaming.ts`, `chatStreamCore.ts`, `embedding.server.ts`, `knowledge.server.ts`, `projects.ts` (types)

## 2026-05-05: Phase 1 — Architecture Gap Closure (Model Registry + Context Caching)

- **What changed**: 3 improvements from the Gemini API Architecture Gap Analysis (Part 5):
  1. **Model Registry**: Added `gemini-3.1-flash-lite-preview` (cheapest/fastest in 3.1 series) to selectable models, API_ALLOWED, aliases, `isGemini3Model()`, and bilingual translations (VI/EN).
  2. **Explicit Context Caching**: New `contextCache.ts` module that caches GEM system instructions via `ai.caches.create()` for 50-90% token cost savings. Integrated into Gemini native stream path in `chatStreamCore.ts` → `streaming.ts`. Uses in-memory dedup map with TTL tracking. Falls back gracefully if caching fails (non-fatal). Only activates for prompts ≥ 4096 chars.
  3. **ChatStreamParams**: Extended with `cachedContent` field, threaded through `runStreamWithFallback` → `executeStream` → `generateContentStream` config. When cache is active, `systemInstruction` is omitted (already in cache).
- **Files changed**: `modelRegistry.ts`, `streaming.ts`, `chatStreamCore.ts`, `contextCache.ts` (NEW), `config.ts`, `useChatTranslations.ts`

## 2026-05-05: Gemini 3 Tool Context Circulation — Combined Web Search + Function Calling

- **What changed**: Gemini 3+ models can now use `googleSearch` + `codeExecution` + `functionDeclarations` simultaneously in a single request.
- **Why**: Gemini 3 supports [Tool Context Circulation](https://ai.google.dev/gemini-api/docs/tool-combination) — mixing built-in tools with custom functions. Gemini 2.5 does NOT support this and keeps `googleSearch` isolated.
- **Details**:
  - `chatStreamCore.ts`: `setupToolsAndSafety()` now returns `toolConfig` with `includeServerSideToolInvocations: true` for Gemini 3 + web search ON
  - `streaming.ts`: `executeStream()` passes `toolConfig` to `generateContentStream` config
  - `streaming.ts`: Collects ALL response parts (`toolCall`, `toolResponse`, `functionCall`) for context circulation in function call continuations
  - `streaming.ts`: Fixed `functionCall.id` — now properly passed in `functionResponse` for correct call-response mapping
  - `streaming.ts`: `runStreamWithFallback()` forwards `toolConfig` through the pipeline

## 2026-05-05: DeepSeek Web Search — V4 Disabled, V3.2 Enabled via OpenRouter

- **What changed**: WEB search disabled for DeepSeek V4 (direct API). Enabled for V3.2 via OpenRouter `openrouter:web_search` server tool.
- **Why**: V4 has no web search capability. V3.2 via OpenRouter supports the new server tools API for real-time grounding (~$0.02/query via Exa).
- **Details**:
  - `modelRegistry.ts`: `modelSupportsWebSearch()` now returns `true` for V3.2, `false` only for V4 direct
  - `modelRegistry.ts`: New `isDeepSeekV32Model()` helper
  - `constants.ts`: Added `MODEL_IDS.DEEPSEEK_V32`
  - `streaming.ts`: Injects `{ type: "openrouter:web_search", parameters: { max_results: 5, search_context_size: "low" } }` into V3.2 request when WEB ON
  - `ChatControls.tsx`: Shows amber pricing note `~$0.02/search query` when V3.2 + WEB ON
  - `config.ts`: Bilingual `webSearchPricingNote` key

## 2026-05-05: Fix Gemini Web Search Not Working (Critical)

- **What changed**: Removed `googleMaps` tool from default tools array; updated `@google/genai` SDK 1.38→1.52.
- **Why**: `googleMaps` tool only supports Gemini 3 family. When sent to Gemini 2.5 or 3.1 Pro models, the entire API call **failed**, triggering the fallback which silently retried **without ANY tools** — including `googleSearch`. This made web search appear broken for ALL Gemini models.
- **Root cause**: `setupToolsAndSafety()` always injected `{ googleMaps: {} }` when web search was enabled, regardless of model family.
- **Details**:
  - Removed `googleMaps` from `chatStreamCore.ts` `setupToolsAndSafety()`
  - Hardened `envFlag()` to strip surrounding quotes from env values
  - Added `[WEB SEARCH]` debug logging for easier diagnosis
  - Updated `@google/genai` SDK from 1.38.0 → 1.52.0

---

## 2026-05-03: Admin Dashboard Major Overhaul

- **What changed**: Comprehensive upgrade to Admin Management panel with 8 new features.
- **Why**: Admin panel needed better UX for user management and system monitoring.
- **Details**:
  - **Search & Filter**: Email search with rank/status dropdown filters in User Manager
  - **Self-protection**: Admin cannot modify their own rank or block themselves (disabled controls + badge)
  - **Bulk Actions**: Select multiple users + bulk set rank/block/unblock
  - **User Detail Modal**: Click email → modal with user stats (conversations, messages, joined date)
  - **Statistics Tab**: Cards showing total/active/blocked users, conversations, messages + rank distribution bar
  - **Audit Log Tab**: Admin action history viewer with color-coded events + migration hint
  - **Vercel/Supabase Quick Links**: External links to Vercel and Supabase dashboards in header
  - New API routes: `/api/admin/stats`, `/api/admin/audit-log`
  - Audit logger helper: `lib/features/admin/auditLog.ts` (writes to DB + console)
  - DB migration: `supabase/migrations/20260503_add_audit_logs.sql`
  - 35+ new bilingual translation keys
  - Docs updated: architecture.md, security.md, features.md

---

## 2026-05-03: Admin Dashboard UX + Docs Infrastructure Update

- **What changed**: Added "Back to Home" navigation button to Admin Dashboard header; updated architecture, security, and features docs with Vercel deployment and environment variable management details.
- **Why**: Admin panel had no way to navigate back to vikini.net; docs lacked documentation about where env vars and limits are managed.
- **Details**:
  - `AdminDashboard.tsx`: Added `Link` to `/` with `ArrowLeft` icon, bilingual translation
  - `config.ts`: Added `adminBackToHome` key (VN: "Trang chủ", EN: "Home")
  - `architecture.md`: New section 5 "Deployment & Infrastructure" (Vercel, env vars table, limits config)
  - `security.md`: New "Environment Variables & Secrets (Vercel)" section with security rules
  - `features.md`: Expanded Admin Dashboard section with operational boundaries table

---

## 2026-05-03: DeepSeek V4 Flash & Pro Integration

- **What changed**: Added DeepSeek V4 Flash and V4 Pro models via direct DeepSeek API.
- **Why**: Native thinking mode support (reasoning_content) requires direct API access; OpenRouter can't guarantee pass-through.
- **Details**:
  - New client: `src/lib/core/deepseekClient.ts` (OpenAI SDK with DeepSeek base URL)
  - Model registry: 2 new models (`deepseek-v4-flash`, `deepseek-v4-pro`) + legacy aliases
  - Streaming: `createDeepSeekStream` with `<think>` tag injection for thinking mode
  - Thinking mode: Maps Vikini thinkingLevel → DeepSeek reasoning_effort (high/max)
  - Error handling: 429 rate limit, 402 insufficient balance, timeout
  - Bilingual translations for both models (Vietnamese + English)
  - Environment: `DEEPSEEK_API_KEY` added to `.env.local` and `env.local.example`

---

## 2026-05-03: Docs and Agent Rules Audit + Fixes

- **What changed**: Comprehensive audit and fix of all `.agent/` and `docs/` files.
- **Why**: Multiple inconsistencies found — wrong auth docs, stale model IDs, missing Project tables/contracts.
- **Details**:
  - Fixed `security.md`: Removed incorrect `proxy.ts` reference, corrected to NextAuth v5 direct import
  - Fixed `contracts.md`: Updated model ID example, added 7 missing API endpoints, added Project/KnowledgeDocument contracts
  - Fixed `architecture.md`: Added multi-provider support, Voice features, `lib/store/`, `components/features/`
  - Fixed `database-schema.md`: Added `projects`, `knowledge_documents`, `knowledge_chunks` tables + ERD
  - Fixed `00-core.md`: Updated AI Provider list, DRY minimal diffs
  - Fixed `01-coding.md`: Standardized path convention with `src/` note
  - Fixed `02-quality.md`: Added missing domains to pre-work table, DRY bilingual section
  - Fixed `add-model.md`: Added verification note
  - Fixed `debug.md`: Converted from custom XML to pure Markdown
  - Populated `lessons-learned.md` with retroactive entries
  - Backfilled CHANGELOG with major milestones

## 2026-05-03: Rules and Docs Restructure

- **What changed**: Complete restructure of `.agent/rules/`, `.agent/skills/`, `.agent/workflows/`, and `docs/`.
- **Why**: Previous system had overlapping content, rules too long for context budget, missing enforcement protocols.
- **Details**:
  - Rules rewritten: 5 focused files (00-core, 01-coding, 02-quality, 03-ui, 04-bilingual)
  - Skills created: api-patterns, add-model, add-translation
  - Workflows updated: post-fix (with test enforcement), debug (renamed), audit (new)
  - Docs: context.md rewritten, api-reference.md merged into contracts.md, lessons-learned.md created, CHANGELOG.md created
  - Deleted: testing.md (generic tutorial), add-new-models.md (moved to skill)

## 2026-02: Projects & Knowledge Base

- **What changed**: Full Project system with per-project Knowledge Base (RAG).
- **Details**:
  - 3 new DB tables: `projects`, `knowledge_documents`, `knowledge_chunks` (pgvector)
  - Auto-chunking + embedding via `text-embedding-004` / `gemini-embedding-001`
  - RAG similarity search via `match_project_knowledge()` PostgreSQL function
  - Project CRUD, KB document upload/delete, ChatGPT-style project view

## 2026-01: Image Studio & Gallery

- **What changed**: Multi-provider AI image generation + gallery management.
- **Details**:
  - Image Studio: Gemini Imagen 3, DALL-E 3, Flux Pro (BYOK)
  - Style presets, aspect ratio controls, prompt enhancement
  - Gallery: infinite scroll, search, filter, lightbox, image compare
  - Routes: `/image-studio`, `/gallery`

## 2025-12: Enhanced Streaming UX

- **What changed**: Professional streaming experience matching ChatGPT/Gemini quality.
- **Details**:
  - Typewriter buffer (333 chars/s drain rate)
  - Smart auto-scroll with user scroll detection
  - ThinkingBlock animation for Gemini 3 thinking mode
  - Typing cursor, message entry animations
  - Deep thinking extended timeouts

## 2025-11: Core Chat & GEMs System

- **What changed**: Foundation chat system with AI personas.
- **Details**:
  - SSE streaming with Gemini AI
  - Conversation CRUD + auto-title + URL sync
  - GEMs system with versioning
  - File attachments (upload, parse, 36h TTL)
  - Message encryption (AES-256-GCM)
  - Rate limiting via Upstash Redis
  - Admin dashboard, Google OAuth, bilingual UI
