# CHANGELOG -- Vikini

> Agent MUST update this file after every task that involves code changes.
> Format: newest entries first.

> [!NOTE]
> Các bản ghi lịch sử phát hành từ ngày 2026-11-30 trở về trước (<= 2026-11-30) được lưu trữ nguyên vẹn tại [CHANGELOG Legacy Archive](./archive/CHANGELOG-legacy.md).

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
