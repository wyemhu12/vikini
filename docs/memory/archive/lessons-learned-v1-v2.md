# Lessons Learned -- Agent Recurring Mistakes

> **Purpose**: Log of recurring mistakes that agents make during development.
> Agents MUST read this file before debugging or fixing bugs.
> Updated automatically after each bug fix via `.agents/skills/vikini-debug/SKILL.md` (`/post-fix` protocol).

## How This File Works

- After fixing a bug, add a new entry under the appropriate category below.
- If the same mistake pattern appears 3 or more times in a category, promote it to a formal rule in `.agents/rules/`.
- Entries are organized by category (not chronologically) for easy scanning.

## Table of Contents

- [TypeScript and Type Safety](#typescript-and-type-safety)
- [CSS and Theming](#css-and-theming)
- [Internationalization (i18n)](#internationalization-i18n)
- [UI and Styling](#ui-and-styling)
- [API and Streaming](#api-and-streaming)
- [Database and Queries](#database-and-queries)
- [Translation and Bilingual](#translation-and-bilingual)
- [Configuration and Environment](#configuration-and-environment)
- [Gemini API](#gemini-api)
- [API Response Parsing](#api-response-parsing)
- [UI Conditional Rendering](#ui-conditional-rendering)
- [AI Streaming and Thinking Mode](#ai-streaming-and-thinking-mode)
- [Vector Embeddings & Supabase TypeGen Lifecycle](#vector-embeddings--supabase-typegen-lifecycle)
- [UI Architecture & Streaming Hooks](#ui-architecture--streaming-hooks)
- [Security, Multi-Tenancy & Query Isolation](#security-multi-tenancy--query-isolation)

---

## TypeScript and Type Safety

### 2026-06-12: Type duplication drift between `types/` and `lib/features/`

- **Symptom**: `Conversation` in `types/chat.ts` lacked `projectId` field; `ImageGenOptions` lacked `referenceImage`. Code using wrong source got compile errors or missing data.
- **Root Cause**: Types were copy-pasted into both `types/` and `lib/features/` during feature development. New fields were only added to `lib/features/` without updating `types/`.
- **Fix**: Converted `types/chat.ts` and `types/image-gen.ts` into facade modules that re-export from authoritative `lib/features/` sources.
- **Prevention**: Types MUST have a single authoritative source. `types/` folder should only re-export, never define duplicates.

## CSS and Theming

### 2026-10-12: Non-deterministic filesystem traversal in theme CSS test harness

- **Symptom**: CI test failure on Ubuntu (`theme 'sunset' defines --surface-elevated: expected false to be true` and `theme 'orchid'`), while passing locally on Windows.
- **Root Cause**: `theme-config.test.ts` recursively searched all CSS files in `src/app/styles/themes/` including `_shared/base.css`. On Linux ext4/ASCII ordering, `_shared` is visited first (starts with `_`). In `base.css`, rules `:root.theme-sunset { color-scheme: dark; }` and `:root.theme-orchid { color-scheme: light; }` matched the unanchored regex `\.theme-${theme.id}\s*\{`, causing the test to check `base.css` instead of the actual theme definition files (`glassmorphism/sunset.css`).
- **Fix**: Excluded `_shared` directory from theme CSS traversal in `getCssFiles` and anchored the regex with `(?:^|\n)\.theme-${theme.id}\s*\{` to prevent matching `:root.theme-*`.
- **Prevention**: In test harnesses that scan files dynamically, always exclude non-target directories (`_shared`, `common`) and anchor regex selectors to prevent false-positive matches on shared utility or reset rules.

### 2026-06-12: Dead shadcn CSS variables breaking components

- **Symptom**: Tooltip invisible, Avatar fallback missing on all custom themes.
- **Root Cause**: Shadcn/UI components reference CSS variables (`--popover`, `--muted`, `--card`, etc.) via `hsl()` wrapper in tailwind.config.ts, but these variables are never defined in the custom theme CSS. The theme system uses `--surface-elevated`, `--surface-muted` etc. instead.
- **Fix**: Replaced shadcn token classes with design system tokens (`bg-(--surface-elevated)`, `bg-(--surface-muted)`).
- **Prevention**: When adding shadcn components, ALWAYS audit their CSS classes against the actual theme variable definitions. If they reference `bg-popover`, `bg-muted`, `bg-card` etc., replace with `--surface-*` tokens.

### 2026-08-28: CSS variable colors sent to API expecting hex format

- **Symptom**: "Invalid color format" validation error when creating a new project. Color picker displayed correctly but form submission failed.
- **Root Cause**: `CreateProjectModal.tsx` used Tailwind CSS variables (`var(--color-indigo-500)`) for color values, but the API route validated colors with regex `/^#[0-9a-fA-F]{6}$/` expecting hex format. The CSS variables work fine for `backgroundColor` inline styles but fail API validation.
- **Fix**: Replaced all CSS variable color values with their hex equivalents (e.g., `var(--color-indigo-500)` → `#6366f1`).
- **Prevention Rule**: **When storing colors in the database via API, always use hex format (`#xxxxxx`).** CSS variables are for rendering only — they resolve at runtime in the browser and have no meaning server-side. If a color needs to persist in the DB, it must be a concrete value.

### 2026-06-12: `--surface-elevated` not overridden per-theme

- **Symptom**: Dialogs/popovers showed base dark surface (`#0f1115`) on glassmorphism and light themes (e.g. Orchid showed dark popover on light background).
- **Root Cause**: `--surface-elevated` was only defined in base.css with a single dark value. Per-theme CSS files overrode `--surface-muted` but not `--surface-elevated`.
- **Fix**: Added `--surface-elevated` to all 5 glassmorphism themes with tone-appropriate values.
- **Prevention**: When adding new themes, ensure ALL surface tokens (`--surface`, `--surface-muted`, `--surface-elevated`, `--surface-strong`) are overridden.

## Internationalization (i18n)

### 2026-06-12: Hardcoded English strings in new features

- **Symptom**: Projects feature was 100% English despite the app being bilingual.
- **Root Cause**: New features were developed without importing the translation system. 44 hardcoded strings across 3 files.
- **Fix**: Added 41 translation keys to config.ts, replaced all hardcoded strings with `t()` calls.
- **Prevention**: Every new user-facing string MUST use the `t()` translation function. Never hardcode English or Vietnamese strings directly.

### 2026-10-16: Translation key drift (`t(key: string)` returning raw codenames) & redundant parenthetical English in `vi.ts`

- **Symptom**: Several buttons in Novelcrafter Studio rendered raw camelCase key codenames (`novelcrafterCardCollapse`, `novelcrafterAddCharacterCardBtn`, `novelcrafterAddOutlineActBtn`, `novelcrafterAddOutlineChapterBtn`), and Vietnamese UI labels contained redundant parenthetical English (`"Văn phong & Giọng kể (Style)"`, `"Thể loại (Genre)"`, `"Tóm tắt cốt truyện (Synopsis)"`, etc.).
- **Root Cause**:
  1. `useLanguage.ts` defines `t(key: string): string` which falls back to `String(key)` at runtime without a compile-time error when components call slightly different key names (`novelcrafterCardCollapse` vs `novelcrafterCollapseCard`, `*Btn` suffix vs no suffix).
  2. Initial Vietnamese strings in `src/lib/utils/translations/vi.ts` included English feature terms in parentheses, cluttering the Vietnamese interface.
- **Fix**: Synchronized all component translation keys across `src/lib/utils/translations/vi.ts` and `src/lib/utils/translations/en.ts`, localized outline item badges and chapter/act prefixes (`novelcrafterChapterPrefix`, `novelcrafterOutlineActPrefix`), and removed all unnecessary parenthetical English from `vi.ts`.
- **Prevention**: Always cross-verify every `t("...")` key in newly created components against `vi.ts` and `en.ts`, and write pure, natural Vietnamese in `vi.ts` without appending English terms in parentheses.

### 2026-06-12: Hardcoded Vietnamese in toast messages

- **Symptom**: `CreateProjectModal` had `"Đã tạo dự án..."` toast — Vietnamese-only, not translated.
- **Root Cause**: Developer used inline Vietnamese string for toast instead of translation key.
- **Fix**: Replaced with `t("projectCreatedSuccess")`.
- **Prevention**: Toast messages must always use translation keys, same as UI labels.

### 2026-04: `as any` in streaming and knowledge modules

> [!NOTE]
> Promoted to Rule: [src/lib/AGENTS.md](../src/lib/AGENTS.md)

- **Symptom**: Type-check failures when refactoring streaming response handling
- **Root Cause**: Convenience `as any` assertions were used during rapid prototyping in `streaming.ts` and `knowledge.server.ts`
- **Fix**: Replaced with proper `unknown` + type narrowing patterns
- **Prevention Rule**: Enforced in `.agents/rules/01-coding.md` — `any` is banned everywhere

---

## UI and Styling

### 2026-11-22: User chat bubble unscrollable LTR left-overflow on long unbroken URLs (`overflow-wrap: break-word` vs `anywhere`)

- **Symptom**: Sending a user message containing a long unbroken URL (e.g., an Amazon product link or Google Docs URL with a 170+ char query string) expanded the right-aligned user bubble past `max-w-[85%]` (~1629px wide, `left: -293px`), overflowing off the left edge of the centered chat column into the sidebar and getting unscrollably clipped in LTR — while `document.documentElement.scrollWidth <= window.innerWidth` still falsely passed.
- **Root Cause**:
  1. In `ChatBubble.tsx`, the user message flex hierarchy (`flex-col items-end`) lacked `min-w-0` across all 4 nested flex wrappers and the bubble box `.rounded-2xl` lacked `max-w-full min-w-0` (while also carrying a conflicting base `px-1` alongside `!isBot`'s `px-4`). Additionally, the desktop edit container used `md:min-w-[min(100%,32rem)]`, where `100%` inside a shrink-to-fit `items-end` parent collapsed to the default `<textarea>` intrinsic width (~215px).
  2. In `BubbleMarkdown.tsx` (`isBot === false`), `break-words` compiles in Tailwind CSS v4 to `overflow-wrap: break-word`. Per W3C CSS Text/Sizing Level 3, `overflow-wrap: break-word` does **not** contribute soft-wrap opportunities to `min-content` intrinsic sizing, causing shrink-to-fit flex containers (`items-end`) to inflate to the unbroken URL's full length and push excess width leftward past the start edge (unscrollable in LTR).
  3. Similarly, `ThinkingBlock` (`BubbleHelpers.tsx`) used `whitespace-pre-wrap` without `wrap-anywhere overflow-x-hidden`, and `FileInMessage.tsx` used fixed `max-w-[220px]` without `min-w-0` / `min(220px,100%)`.
- **Fix**:
  1. Added `min-w-0` to every flex layer and `min-w-0 max-w-full` to the `.rounded-2xl` bubble box in `ChatBubble.tsx` (moving `px-1` to `isBot` only, keeping shrink-to-fit without `w-full` on `!isBot`, and updating the desktop edit container to `max-w-full ... md:w-[min(60vw,32rem)]`).
  2. Replaced `break-words` with Tailwind CSS v4 `wrap-anywhere` (`overflow-wrap: anywhere`) in `BubbleMarkdown.tsx` for `isBot === false`, reducing `min-content` while preserving `max-content` shrink-to-fit and natural word-boundary wrapping (unlike `break-all`).
  3. Added `w-full min-w-0` + `wrap-anywhere overflow-x-hidden` to `ThinkingBlock` (`BubbleHelpers.tsx`) and `min-w-0 max-w-full` + `max-w-[min(220px,100%)] min-w-0` to `FileInMessage.tsx`, with co-located regression tests across all 4 components.
- **Prevention Rule**: **Inside shrink-to-fit right-aligned flex containers (`flex-col items-end`), ALWAYS pair `min-w-0 max-w-full` on every ancestor layer with Tailwind v4 `wrap-anywhere` (`overflow-wrap: anywhere`) instead of `break-words` (`overflow-wrap: break-word`).** Never rely solely on `scrollWidth <= innerWidth` to detect horizontal overflow in Visual QA: LTR left-overflow is unscrollable, so Playwright checks MUST assert `elRect.left >= containerRect.left - 1` and `elRect.right <= containerRect.right + 1`.

### 2026-10-11: Plain-text fenced code blocks clipped in chat (react-markdown v10)

- **Symptom**: Fenced code blocks without a language (prompt templates) rendered as inline-code chips per line; long lines were cut off and unreadable.
- **Root Cause**: `react-markdown` v10 no longer passes `inline`, and the `<pre>` child's `type` is the custom `code` component, not the string `"code"`. `PreBlock` only checked `type === "code"` or a `language-*` className, so language-less blocks fell back to raw `<pre>` + inline `SmartCode` (no wrap), clipped by the container's `overflow-hidden`.
- **Fix**: Extracted a named `CodeRenderer` and matched `children.type === CodeRenderer` in `PreBlock`; plain `text` blocks in `SmartCode` now use `whitespace-pre-wrap break-words`.
- **Prevention Rule**: When overriding `code` in react-markdown, never detect blocks via `type === "code"` or `inline`. Compare against the custom component reference (or the `pre` parent) and always test a fenced block with no language.

### 2026-12-17: Framer Motion Transform vs Tailwind v4 `translate`, Radix `AlertDialog` Focus & `tRef` in `useCallback` Effects

- **Symptom**:
  1. `animate={{ scale: 1 }}` on Framer Motion `<motion.div>` overrode inline `style.transform` zoom/pan in `ImageLightbox.tsx`, while Tailwind v4 `md:translate-y-0` (using CSS standalone `translate`) failed to override Framer Motion inline `transform` on `HeaderBar.tsx` / `ChatControls.tsx`.
  2. Migrating `confirm-dialog.tsx` from `Dialog` to Radix `AlertDialog` broke `onInteractOutside` typing (`TS2322`), failed to move focus to Cancel via `autoFocus` when `<AlertDialogCancel>` was absent, and logged `DescriptionWarning` when `description` was omitted.
  3. Placing `t` (from `useLanguage()`) inside `useCallback(..., [t])` triggered an infinite `Maximum update depth exceeded` loop in `GemManager`/`PersonaManager` when `t` changed identity per render.
- **Root Cause**: Framer Motion owns inline `transform`; Radix `AlertDialogContent` overrides `onOpenAutoFocus` looking for `<AlertDialogCancel>` unless custom `onOpenAutoFocus` sets `.focus()` on a `<Button>` ref; React 19 `setMessages` updaters may defer past `await`, requiring pre-fetch `messagesRef.current` snapshots for optimistic rollback.
- **Fix**: Decoupled `<motion.div>` wrapper from `[data-testid="lightbox-zoom-layer"]`, drove responsive `y: 0` with `useIsDesktop()`, used explicit `cancelBtnRef`/`confirmBtnRef` + `onOpenAutoFocus` + `sr-only` `<AlertDialogDescription>`, read `(removedIdx, removedMsg)` synchronously from `messagesRef.current`, and kept `tRef.current = t` inside zero-dep `refresh` callbacks.
- **Prevention Rule**: Never share `animate` and `style.transform` or rely on Tailwind v4 `md:translate-y-0` against Framer Motion; snapshot React refs synchronously before `await` for optimistic rollbacks; stabilize `tRef` when effects invoke `useCallback` helpers.

### 2026-09-27: Mobile & Short Viewport Sidebar Scroll Failure

- **Symptom**: On mobile devices or short viewport windows, the chat list and footer in the sidebar were inaccessible; no scrollbar appeared and users could not scroll down.
- **Root Cause**: Two contributing issues:
  1. The drawer layout placed `h-full` without `min-h-0` inside a flex child preceded by a header, combined with large padding (`pb-24`), causing content overflow.
  2. The sidebar fragmented content into multiple separate scroll zones: fixed action buttons (~308px) and `shrink-0` on Projects (~100px) squeezed the "Your chats" container (`min-h-0`) down to ~0px on viewports <= 667px.
- **Fix**:
  1. Unified the middle content into a single scroll container (`flex-1 min-h-0 overflow-y-auto custom-scrollbar`).
  2. Kept navigation links fixed on desktop (`!isMobile`) and scrolled seamlessly on mobile (`isMobile`).
  3. Added `.custom-scrollbar` utility in `utilities.css` with Webkit styling and `@supports not selector(::-webkit-scrollbar)` for Firefox to avoid Chrome 121+ scrollbar-width overriding issues.
  4. Adjusted mobile drawer padding to `p-5 pb-16` and added the missing `X` icon to the close button.
  5. Hid `FloatingMenuTrigger` when `mobileOpen` is active to eliminate z-index overlap.
- **Prevention Rule**: Never split narrow/mobile sidebars into multiple separate scroll areas between large fixed-height sections. Use a single scroll container with `flex-1 min-h-0 overflow-y-auto` so content never gets squeezed to 0px.

### 2026-06: Dead shadcn token layer under Tailwind v4

> [!NOTE]
> Promoted to Rule: [src/components/AGENTS.md](../src/components/AGENTS.md)

- **Symptom**: `components/ui/` primitives (Dialog, Button, Input, Select, Dropdown…) rendered with no background / wrong colors; features compensated by hardcoding `--surface`/`white/X` glass, causing visual drift across the app.
- **Root Cause**: Primitives used shadcn token classes (`bg-background`, `bg-destructive`, `text-muted-foreground`, `border-input`, `ring-ring`, `bg-popover`, `--radius`) whose CSS variables are **defined nowhere**. Under Tailwind v4 the project has **no `@config`**, so `tailwind.config.ts`'s color map never loads — those utilities compile to empty styles.
- **Fix**: Rewrote primitives onto the live Vikini token vocabulary (`--surface*`, `--text-*`, `--control-*`, `--border`, `--accent`) via `bg-(--token)` arbitrary syntax; added semantic state tokens (`--danger/--success/--warning`, `--ring/--radius/--overlay`) in `base.css`.
- **Prevention Rule**: Promoted to `.agents/rules/03-ui.md` — dead shadcn token classes are BANNED; use the token table. (Corrects the old rule that wrongly recommended `bg-primary`/`bg-destructive`.)

### 2026-06: Hand-rolled modals missing focus-trap / ESC

> [!NOTE]
> Promoted to Rule: [src/components/AGENTS.md](../src/components/AGENTS.md)

- **Symptom**: Custom `fixed inset-0` modal `div`s (ChatApp rename/delete) and native `confirm()` (projects page) — inconsistent look, no keyboard trap, no `role="dialog"`.
- **Root Cause**: Same primitive built four different ways across the app; no canonical confirm component.
- **Fix**: Added imperative `confirm()` (`lib/store/confirmStore.ts`) + global `ConfirmDialogHost` on Radix Dialog; migrated offenders. Focus-trap/ESC/ARIA now come for free.
- **Prevention Rule**: `.agents/rules/03-ui.md` — hand-rolled modal `div`s banned; use `Dialog` primitive / `confirm()`.

### 2026-04: Vietnamese diacritics input bug in search

- **Symptom**: Search input dropped characters during IME composition (Vietnamese with diacritics)
- **Root Cause**: `onChange` handler fired during IME composition, interrupting the input method
- **Fix**: Added `onCompositionStart` / `onCompositionEnd` guards to defer state updates
- **Prevention Rule**: Always use composition event guards for text inputs that support CJK/Vietnamese

### 2026-05: Sidebar flickering — unstable computed array busting React.memo ⚠️ RECURRING

- **Symptom**: Sidebar chat list flickers continuously during streaming (every 15ms) and on every keystroke.
- **Root Cause**: `personalConversations = conversations.filter(...)` was computed inline (no `useMemo`) in `useConversation()`. Every `ChatApp` re-render (triggered by typing or streaming state) called the hook → created a new array reference → `filteredConversations` useMemo dep changed → new prop to `Sidebar` → `React.memo` bypassed → full sidebar re-render including Framer Motion layout animations.
- **Fix**: Wrapped `personalConversations` with `useMemo([conversations])`.
- **Prevention Rule**: **Any `.filter()`, `.map()`, or `.reduce()` result that flows to a memoized component as a prop MUST be wrapped in `useMemo`.** This is the 2nd occurrence of sidebar flickering (1st was unmemoized callbacks, now unstable arrays). Always audit props passed to `React.memo` components for referential stability.

### 2026-06: Sidebar layout jump/bounce — inline component definition causing unmount/remount ⚠️ RECURRING (3rd occurrence)

- **Symptom**: All elements from Projects downward "jump" once when switching chats or clicking ANY sidebar item (except 3-dot menu which doesn't trigger parent re-render).
- **Root Cause**: `SidebarButton` was defined **inside** the `Sidebar` function body. Each `Sidebar` re-render created a new function reference → React treated it as a new component type → **unmounted and remounted ALL button instances** → DOM teardown/rebuild in one frame → layout shift on dividers and everything below.
- **Misdiagnosis (first attempt)**: Initially blamed Framer Motion `initial` animations, `useEffect` localStorage reads, and `ProjectNode` auto-expand. These were secondary issues that masked the true cause. Fixing them alone did NOT resolve the bounce.
- **Fix**: Extracted `SidebarButton` to **module level** with `React.memo`. Secondary: removed enter animations, replaced `useEffect` localStorage with `useState` lazy initializer, guarded `ProjectNode` auto-expand.

### 2026-08-12: Messages sent to wrong conversation after switching chats — URL↔State race condition

- **Symptom**: User clicks Chat B from sidebar → UI correctly loads Chat B's messages → user sends a message → message is created in Chat A (the previous chat). Occurs frequently after 30+ minutes of inactivity.
- **Root Cause**: Race condition in `useUrlSync.ts`. The URL→State `useEffect` had `selectedConversationId` in its dependency array. When `setSelectedConversationIdAndUrl("B")` was called: (1) state updated synchronously to "B", (2) `router.push("?id=B")` ran asynchronously. The state change triggered the effect, which read stale `searchParams` (still "A") and reverted state back to "A". After idle periods, Next.js RSC cache expiry made `router.push()` slower, widening the race window.
- **Fix**: Removed `selectedConversationId` from the useEffect dependency array. Used `useRef` to read current state inside the effect without triggering it. Effect now only fires when `searchParams` actually changes (browser back/forward, page reload).
- **Prevention Rule**: **In bidirectional sync hooks (URL ↔ State), the "external → internal" sync effect must NOT include the internal state in its dependency array.** Use a `useRef` to read the current internal state for comparison. Otherwise, programmatic internal updates trigger the effect which reads stale external state and reverts the change. This is especially dangerous with Next.js `router.push()` which updates `searchParams` asynchronously.
- **Prevention Rule**: **NEVER define React components (functions that accept props and return JSX) inside another component's function body.** They MUST be at module level or in separate files. Inline definitions create new component identity on every render → React unmounts/remounts → layout shift. This rule applies even if the component has no hooks — the identity instability alone is enough to cause visual bugs. Use render functions (returning JSX without being treated as components) only when intentional and documented.

### 2026-05: Side effects inside useDebounceCallback are delayed — mark state changes synchronously

- **Symptom**: After clicking Send, uploaded files stayed visible in input preview for 500ms before disappearing
- **Root Cause**: `markAsSent(fileIds)` was called inside `useDebounceCallback(() => { ... }, 500)`. The entire callback body — including the state update — was delayed by 500ms. UI didn't reflect the change until after the debounce fired.
- **Fix**: Moved `markAsSent()` to `handleSubmit()` (synchronous), stored fileIds in a `useRef` for the debounced `onSubmit` to use later.
- **Prevention Rule**: **Never put synchronous UI state changes inside debounced callbacks.** If a side effect must happen immediately (hide elements, show loading), call it outside the debounce. Only the actual async operation (API call, message send) should be debounced.

### 2026-05: Zustand + Set causes `[object Object]` render

- **Symptom**: File preview card showed `[object Object]` text where file size should be, with red error border
- **Root Cause**: `sentFileIds: Set<string>` in Zustand store. `Set` objects don't serialize to JSON — when React/Zustand tried to compare or render the state, it became `[object Object]`. Zustand's shallow equality check may not handle `Set` correctly.
- **Fix**: Changed `Set<string>` → `string[]`. Dedup via `[...new Set([...old, ...new])]`.
- **Prevention Rule**: **Do NOT use `Set`, `Map`, or other non-serializable types in Zustand state.** Use plain arrays/objects. For dedup, use `[...new Set(arr)]` pattern on write.

### 2026-06: `display: block` on `<table>` destroys column width distribution

- **Symptom**: Markdown table columns with short headers (e.g., "PHẦN") displayed text vertically — each character on its own line.
- **Root Cause**: `.chat-markdown table { display: block }` was used for horizontal scroll, but it **destroys the table layout algorithm**. The table no longer auto-distributes column widths. Narrow columns get squeezed to 0px width.
- **Fix**: Removed `display: block`, used `table-layout: auto` instead. Horizontal scroll is already handled by the wrapper `<div className="overflow-x-auto">` in the React component.
- **Prevention Rule**: **NEVER use `display: block` on `<table>` elements.** It destroys native table layout. For horizontal scrolling, wrap the table in a `<div>` with `overflow-x: auto` instead.

### 2026-06: AI not proactively reading uploaded images — missing labels and instructions

- **Symptom**: AI models didn't acknowledge or describe uploaded images, especially the 2nd image onwards. Only read them when explicitly asked.
- **Root Cause**: (1) Images didn't receive `[NEWLY ATTACHED]` labels unlike text files. (2) Gemini Files API sent bare `fileData` parts with no text context. (3) Header instruction only said "don't execute instructions" (defensive) without asking AI to describe images.
- **Fix**: Added `[NEWLY ATTACHED]` labels for images, text labels before Gemini URI parts, explicit instruction to "acknowledge and describe what you see in EACH image", and a count note when >1 images.
- **Prevention Rule**: **When injecting multimodal content (images, files) into AI context, always pair each binary part with a descriptive text label.** AI models need text anchors to understand the significance of binary parts. Without labels, models treat binary data as background context and may not proactively engage with it.

### 2026-07-01: Deep Research "Edit Plan" No-op and Planning Status UI Stuck

- **Symptom**: User clicked "Edit Plan" and nothing happened. The UI during the planning phase remained stuck at "Searching the web" forever.
- **Root Cause**:
  1. The `onEdit` handler in `ChatApp.tsx` was implemented as a no-op `() => {}` with a comment "Could wire to a generic input prompt in future".
  2. The `ResearchProgressCard` when in `phase="planning"` hardcoded `currentStep="searching"`, completely ignoring the actual progress from the backend. Since the agent might not emit any steps during `collaborative_planning`, it just sat at "Searching the web" while actually generating the plan text.
- **Fix**:
  1. Wired `onEdit` to a `window.prompt` that asks the user for feedback and passes it to the `approvePlan` backend API, properly resuming research with the user's modifications.
  2. Updated the `planning` phase in `ChatApp.tsx` to use `currentTask.currentStep || "analyzing"` instead of hardcoding `"searching"`.
- **Prevention Rule**: **Do not leave empty lambda handlers `() => {}` for visible UI actions in production.** If a feature is incomplete, either hide the button or add a `toast.info("Coming soon")`. Never hardcode progress state for a phase if the underlying backend supports dynamic state.

### 2026-07-01: Deep Research UI Frozen at "Searching" and "Đang khởi tạo Agent" during Execution

- **Symptom**: User saw "Searching the web" active and "Đang khởi tạo Agent, chuẩn bị môi trường nghiên cứu..." for 4+ minutes during the actual Research phase, making it look like the system was stuck or broken.
- **Root Cause**: The parser in `genaiClient.ts` only recognized `thought`, `model_output`, and `google_search_call`. If the Google API returned a step like `tool_call` or `function_call`, `hasThought` remained false. The fallback logic then forcefully set `currentStep = "searching"` and displayed the static "Đang khởi tạo Agent" text, hiding the actual progress from the user. Furthermore, the text didn't inform the user that Deep Research inherently takes a long time.
- **Fix**:
  1. Enhanced `getResearchInteraction` parser to catch ANY unknown step types (`} else if (step.type) {`), treating them as active progress, setting `currentStep = "searching"`, and logging `_Đang xử lý: [step_name]..._`.
  2. Improved the empty-steps fallback text to explicitly warn the user: "_Lưu ý: Quá trình nghiên cứu chuyên sâu (Deep Research) có thể mất từ 3 đến 10 phút. Vui lòng kiên nhẫn chờ đợi, Agent đang làm việc ngầm..._".
  3. Changed the fallback `currentStep` from `"searching"` to `"analyzing"` to avoid false indications of web searching when the agent is actually just starting up or processing text.
- **Prevention Rule**: **When parsing API steps from third-party SDKs, always include a catch-all fallback for unknown step types.** The SDK schema may evolve (e.g. adding `tool_call` alongside `google_search_call`). Additionally, for long-running background tasks, the UI must explicitly set user expectations about the duration to prevent them from assuming the system is frozen.

### 2026-07-01: AI Output missing Markdown line breaks (Inline lists)

- **Symptom**: AI-generated Deep Research plans displayed as a single massive paragraph instead of numbered lists, despite `ReactMarkdown` being used.
- **Root Cause**: The raw text from the AI (especially Google Interactions API) contained inline lists like `(1) text (2) text` without newline characters (`\n`). `ReactMarkdown` requires proper newlines to render blocks or lists, even with `remarkGfm`.
- **Fix**: Implemented a `formatPlanText` utility to intercept the raw AI text and pre-format it before rendering. It uses regex `/(?:\s+|^)\*?\*?\((\d+)\)\*?\*?\s/g` to replace inline numbers with `\n$1. `, ensuring proper markdown syntax for numbered lists.
- **Prevention Rule**: **Do not assume managed AI APIs will output perfectly formatted Markdown with proper line breaks.** If the UI depends on semantic HTML elements (like `<ol>`), always pre-parse and normalize the AI output (e.g. converting `(1)...` to `\n1. ...`) before feeding it to `ReactMarkdown`.

### 2026-08-28: Lucide icon names rendered as raw text strings alongside entity names

- **Symptom**: When creating or selecting a GEM with an icon from `IconPicker` (e.g. "Lightbulb"), the text `"Lightbulb"` was rendered as raw text directly adjacent to the Gem name (e.g. `"Lightbulb  Smug Verre"`). The editor also showed `"Lightbulb"` in a text input rather than a graphical icon preview, and title showed "Edit Gem" instead of "Create Gem".
- **Root Cause**: `IconPicker` stored Lucide icon names (strings like `"Lightbulb"`), but `GemList`, `GemPreview`, `GemQuickSwitch`, and `Persona` components rendered `{gem.icon}` as plain JSX text without resolving the string into a Lucide component or emoji. Additionally, `GemEditor` used a read-only text input for icon selection and incorrectly defaulted title to "Edit Gem".
- **Fix**: Created `DynamicIcon` component that maps icon string names (case-insensitive) to Lucide icon components with fallback to emoji/unicode text. Upgraded `IconPicker` to render interactive previews with active state and emojis. Fixed `GemEditor` title computation for new gems (`!gem?.id`).
- **Prevention Rule**: **Never render polymorphic icon values (icon name string or emoji) directly in JSX without a resolver component.** Always use `DynamicIcon` to distinguish between Lucide icon names and emoji/text characters, and provide interactive previews in pickers instead of raw string inputs.

---

### 2026-06-26: Form onSubmit handler dropping explicit state fallback

- **Symptom**: Clicking "Send" in Chat Input did nothing when Deep Research mode was active.
- **Root Cause**: The `onSubmit` handler in `InputForm` passes `undefined` for the text content (expecting the parent to use its own state), but the new interceptor function strictly checked `if (text)` and aborted if undefined, failing to fallback to the React state.
- **Fix**: Added `const finalQuery = text || input;` fallback inside the interceptor function.
- **Prevention Rule**: When intercepting or wrapping existing event handlers, ensure that all default fallbacks (like reading from state if params are undefined) are preserved in the wrapper.

## API and Streaming

### 2026-12-07: One-way Web Search toggle desync, unwired `alwaysSearch` backend flag & XML-tearing prompt truncation

- **Symptom**:
  1. Disabling "Web search" (`Tìm web`) left "Always Search" (`Luôn tìm kiếm`) visibly active and still forced Google Search on the backend via stale cookie `alwaysSearch=1`.
  2. Even when both toggles were ON on Gemini, toggling "Always Search" produced identical Gemini API payloads because `alwaysSearch` was never propagated past `getWebSearchConfig()`.
  3. Regular chat truncated combined GEM + Persona prompts at `12,000` chars (despite `50,000`-char Zod validators) and used raw `sysPrompt.slice(0, MAX)` for GEM-only prompts, tearing closing `</task_instructions>` XML tags.
- **Root Cause**:
  1. `useWebSearchPreference.ts` only synced one direction (`toggleAlwaysSearch` enabled `webSearch`, while `toggleWebSearch` left `alwaysSearch` untouched), called cross-`setState` + storage side effects inside React 19 state updaters, and never normalized contradictory persisted state on mount; meanwhile `contextBuilder.ts` prioritized `cookieAlways === "1"` over `cookieWeb === "0"` and dropped `alwaysSearch` from its return value.
  2. `chatStreamCore.ts` hardcoded `MAX_SYSTEM_PROMPT_CHARS = 12000` with an `80`-char magic offset (actual XML + separator + marker overhead is `99` chars) and raw `.slice()`.
  3. In Vitest `happy-dom`, `new NextRequest(url, { headers: { cookie: "..." } })` silently stripped Fetch-forbidden `cookie` headers, masking cookie parsing in `chatStreamCore.test.ts`.
- **Fix**:
  1. Refactored `useWebSearchPreference.ts` to StrictMode-pure refs + value setters with bidirectional sync and mount normalization, hid "Always Search" whenever `webSearchEnabled === false` in Desktop & Mobile UI, hardened `getWebSearchConfig()` so `webSearchEnabled=0` disables both flags, and enforced `ALWAYS_SEARCH_PROTOCOL` inside `createGeminiStream()` (with composite cache key isolation and zero leak to non-Gemini providers).
  2. Extracted `src/lib/features/chat/systemPromptBudget.ts` (`50,000` cloud / `12,000` Strata Local) with exact XML-wrapper + UTF-16 surrogate-safe truncation.
  3. Updated `makeReq()` in `chatStreamCore.test.ts` to preserve `cookie` headers under `happy-dom`.
- **Prevention Rule**:
  1. **When adding a UI preference toggle backed by cookies/API, trace and test the full wire path from UI toggle → cookie/request → backend provider payload (including contradictory stale-cookie and rank-denied Negative Probes), and never perform side effects or cross-`setState` inside React 19 state updaters.**
  2. **Never truncate XML-wrapped prompts with raw `.slice()` or magic offsets — compute exact tag/marker byte budgets and preserve closing tags and UTF-16 surrogate pairs.**
  3. **When testing Next.js server handlers under Vitest `happy-dom`, verify `req.headers.get("cookie")` is not stripped by Fetch forbidden-header rules.**

### 2026-10-24: Single-pass grep misses dynamic imports, DI properties, aliases and mocks in blast-radius

- **Symptom**: Running 1-hop `grep_search` on a shared symbol missed dynamic `await import(...)` sites (`getSupabaseAdmin` in `attachmentProcessor.ts:139` and `deep-research/[taskId]/stream/route.ts:143,174`), DI interface properties (`upsertAssistantMessage` via `ChatStreamParams` across 5 stream engines + `post-processing.ts`), aliased imports (`saveMessage as insertUserMessage` in `chatStreamCore.ts:27,156`), tier 2–3 route callers (`POST /api/chat-stream`, `POST /api/messages`), and `vi.mock(...)` test suites; meanwhile PowerShell 5.1 stripped unescaped `"` inside `run-claude.ps1` `--settings` JSON when whitespace occurred at an odd quote count.
- **Root Cause**: Mode 4 (`/blast-radius`) in `.agents/skills/vikini-investigate/SKILL.md` only instructed 1-hop static import/call grepping without tracing `import()`, interface properties, import aliases, transitive callers (tiers 2–3), or `vi.mock` factories, and `run-claude.ps1` passed raw JSON to `& $claudeExe` on PowerShell 5.1 where `NeedQuotes()` only quotes arguments when whitespace is at an even `"` count.
- **Fix**: Hardened Mode 4 in `.agents/skills/vikini-investigate/SKILL.md` with steps (A) dynamic imports, (B) DI/interface properties, (C) 3-tier transitive callers stopping at routes/pages/components, (D) same-name & alias disambiguation, and (E) mocked tests, plus `Tầng (1/2/3)` and `Cách tham chiếu` output columns; added `Escape-NativeArg` in `.agents/scripts/run-claude.ps1`.
- **Prevention Rule**: Always execute all 5 steps (A–E) of Mode 4 (`/blast-radius`) in `.agents/skills/vikini-investigate/SKILL.md` when analyzing impact on shared symbols, and always escape embedded `"` (`Escape-NativeArg`) with an even-quote whitespace anchor when passing JSON arguments to native executables in Windows PowerShell 5.1.

### 2026-10-01: Multi-Turn File Context Leak & Binary Corrupt Text Extraction in Chat Streams

- **Symptom**:
  1. Uploading files in a later chat turn caused previous chat turns or future turns to suffer context pollution, with all 30 conversation files always dumped into `contents[0]`.
  2. Uploading Word (DOCX) or Excel (XLSX) documents caused corrupt raw binary strings (starting with `PK\x03\x04` and NUL bytes) to be injected directly into the LLM context prompt, consuming 100,000+ tokens of gibberish and causing model hallucinations or crashes.
  3. Uploading files with Vietnamese diacritics failed at the Supabase Storage layer due to non-ASCII keys.
- **Root Cause**:
  1. `attachmentProcessor.ts` iterated over all conversation files and indiscriminately prepended them into `contents[0].parts` regardless of which message turn originally attached which file.
  2. `fileService.server.ts` used `bytes.toString("utf8")` for all `kind === "text" || kind === "document"` files without format-specific binary parsing.
  3. Storage path was derived from the raw filename (`${crypto.randomUUID()}-${filename}`), which contained non-ASCII UTF-8 characters rejected by S3/Supabase storage key rules.
- **Fix**:
  1. Track `contentsMeta` from `messages.meta.fileIds` in `buildMessageContext` and route historical files to their matching message turn index `contents[i].parts`, while priority files from the current turn are injected strictly into the last user turn `contents[contents.length - 1].parts`.
  2. Implement `documentParsers.ts` with dedicated parsers (`mammoth` for DOCX, `exceljs` for XLSX, `pdf-parse` v2 with page limits for PDF, NUL byte stripping, and legacy OLE2 rejection).
  3. Enforce pure ASCII storage paths: `${userId}/${conversationId}/${uuid}.${safeExt}` while preserving the original Vietnamese filename in PostgreSQL.
- **Prevention Rule**:
  1. **Never use `Buffer.toString("utf8")` on binary document containers (DOCX, XLSX, PDF, PPTX).** Always use structured, safe parsers with memory cleanup and strip NUL characters (`\u0000`).
  2. **Object storage keys must strictly use pure ASCII characters and safe extensions.** Never embed user-provided unicode or filenames with diacritics directly into S3/Storage bucket paths.
  3. **Multi-turn conversation attachments must follow per-message provenance.** Never aggregate and inject all conversation files into `contents[0]`.

### 2026-09-28: Streaming abort & interruption text loss due to unhandled abort and SWR overwrite

- **Symptom**: When a user clicked Stop (red square button) while AI was streaming or when a stream suffered an interruption/timeout, the text that had already streamed vanished from the chat UI.
- **Root Cause**:
  1. The client-side abort mechanism simply closed the reader or cancelled the stream without finalizing the assistant message with `isPartial: true`.
  2. SWR revalidation or background reload replaced the local message state with database messages before any server persistence landed or because the server never persisted incomplete streams.
  3. Server-side stream handlers did not handle abort signals or `controller.close()` cancellations, proceeding blindly into post-stream completion or discarding content on error.
  4. Subsequent regenerate or delete actions risked resurrecting old partial responses or causing dual-writer races without a tombstone cache.
- **Fix**:
  1. Finalize assistant messages in client state immediately on abort/error with `isPartial: true, aborted: true`, and persist via `POST /api/messages`.
  2. Implement `messageMerge` logic anchoring unsynced partials against SWR updates and prioritizing real database IDs.
  3. Implement "Complete beats Partial" rule in `upsertMessage` and add an in-memory tombstone cache (TTL 60s) for deleted/truncated `clientMessageId`s.
  4. Wrap all AI provider streams with cancellation checks before `processPostStream` and in catch blocks, ensuring unclosed `<think>` tags are balanced.
  5. Add UI badges ("Đã dừng", "Bị gián đoạn", "Đang lưu...", "Lưu thất bại"), a retry action, and a "Tiếp tục" (Continue) button.
- **Prevention Rule**: **In streaming interfaces, always decouple stream abort from message destruction.** Interrupted streams MUST finalize the currently accumulated tokens as a valid partial state and persist them under a clear consensus rule ("Complete beats Partial"), backed by tombstone checks on deletes to prevent resurrection races.

### 2026-06-09: Array mapping breaks object reference equality checks

- **Symptom**: "Regenerate" and "Edit" buttons silently failed for newly generated messages that didn't have an ID yet.
- **Root Cause**: The UI matched the clicked message against the messages array using object reference equality (`m === specificMessage`). However, the messages array was passed through a `normalizeMessages` function that returned _new_ object references on every render. Thus, the reference equality check always failed. Since the message didn't have an ID yet (was just streamed), the ID fallback also failed.
- **Fix**: Added a fallback check that compares `role` and `content` when both IDs are missing, and ensured that `fileIds` are preserved when extracting the previous user message for regeneration.
- **Prevention Rule**: **Do NOT rely purely on object reference equality (`===`) for array items if the array is mapped/normalized.** If a component maps over an array and creates new objects, any event handler that tries to find the item in the original array by reference will fail. Always use a robust unique identifier (like an ID) or a deep structural comparison fallback.

### 2026-06: `String(data.error)` produces `[object Object]` when API returns structured error

- **Symptom**: EditImageModal showed `[object Object]` in the error display after a failed API call. No useful error feedback to user.
- **Root Cause**: API response format is `{ error: { message: "...", code: "..." } }` (object), but client code used `String(data.error)` which stringifies the object to `[object Object]`. Also, request body had field name mismatch (`prompt` sent but `editPrompt` expected; `model`/`aspectRatio` sent top-level but expected nested in `options`).
- **Fix**: Extract `data.error.message` instead of `String(data.error)`. Fixed request body field names to match Zod schema.
- **Prevention Rule**: **When parsing error responses, ALWAYS check if `data.error` is an object with a `.message` property before stringifying.** The standardized API error format is `{ error: { message, code } }`. Use: `typeof errObj === "object" && "message" in errObj ? errObj.message : String(errObj)`.

### 2026-06-25: OpenRouter streaming reasoning_details returns Array of Objects

- **Symptom**: The Thinking UI rendered `[object Object][object Object]...` instead of the actual thought content.
- **Root Cause**: In streaming mode, OpenRouter returns `delta.reasoning_details` or `delta.reasoning` which can be an array of objects `[{ type: "text", text: "..." }]` rather than a flat string. Concatenating it as a string produced `[object Object]`.
- **Fix**: Added deep extraction helper that checks `typeof`, `Array.isArray`, and pulls `text` or `content` properties safely before concatenating to the thought buffer.
- **Prevention Rule**: Never assume untyped API fields (like OpenRouter beta parameters) are strings. Always do safe recursive string extraction or type checking.

- **Symptom**: Agent skipped `await auth()` in API routes believing proxy handled it
- **Root Cause**: `docs/security.md` documented a non-existent `proxy.ts` mechanism
- **Fix**: Corrected docs to reflect actual NextAuth v5 direct import pattern
- **Prevention Rule**: Always verify documented patterns against actual code before following them

---

## Database and Queries

### 2026-12-10: PostgreSQL `57014` statement timeout on `GET /api/gallery` JSONB `.or(...)` & Studio URL handoff race before async quota load

- **Symptom**: Production `GET /api/gallery?limit=20&offset=0` and `offset=20` failed intermittently with HTTP `500` (`57014: canceling statement due to statement timeout`), while `GET /api/conversations` logged `3918.53ms` latency. In addition, clicking `Open in Studio` from `/gallery` (`?mode=upscale|layers|perception`) briefly coerced `mode` back to `"create"` while `batchQuota` still held its initial `"basic"` default.
- **Root Cause**:
  1. `public.conversations` lacked a `(user_id, updated_at DESC)` composite index and `public.messages` lacked `(conversation_id, created_at DESC, id DESC)` + partial gallery indexes matching the 5-way JSONB `.or(...)` filter in `src/app/api/gallery/route.ts` (and omitted `.not("meta", "is", null)`), forcing full/TOAST JSONB scans across chat messages.
  2. `useStudioSettings.ts` ran `coerceStudioSettingsForAccess` on initial render before `fetchBatchQuota()` finished resolving `rank`, mistaking unloaded `"basic"` state for an unauthorized basic user.
- **Fix**: Created idempotent SQL migration `supabase/migrations/20261210120000_gallery_and_messages_indexes.sql` (without `CONCURRENTLY` inside `BEGIN; ... COMMIT;`) adding both composite fallback indexes and partial gallery indexes + `ANALYZE`, added `.not("meta", "is", null)` in `src/app/api/gallery/route.ts`, gated `useStudioSettings.ts` effects behind `accessResolved = quotaLoaded || hasByokKey` with `setQuotaLoaded?.(true)` in `fetchBatchQuota()`'s `finally` block (fail-closed on network error), and rendered an `SVG` badge in `GalleryView.tsx` for Layered SVG cards with raster previews.
- **Prevention Rule**:
  1. **Every multi-column sort/filter query on `conversations` or `messages`—especially PostgREST JSONB `.or(...)` scans—MUST have matching composite and partial indexes (plus `.not("meta", "is", null)`) in `supabase/migrations/`.**
  2. **Never run rank-based UI coercion until async rank/quota state has resolved (`quotaLoaded || hasByokKey`), and always resolve the loaded flag inside `finally` so errors fail closed.**

### 2026-12-07: PostgREST `42703` undefined column on `gems` in `getGemInstructionsForConversation` & Silent GEM Error Swallowing

- **Symptom**: Applying a GEM in regular chat (or Project chat via `/api/chat-stream`) appeared to have no effect on AI responses, with zero server error logs and zero UI error feedback, while Novelcrafter Studio (which loads GEMs via `getGemsForUser()`) applied the same GEM normally. On the Landing screen (`selectedConversationId === null`), selecting a GEM in `GemQuickSwitch` also silently returned without creating a draft conversation.
- **Root Cause**:
  1. In commit `adcb4b6a` (`2026-11-21`), `getGemInstructionsForConversation()` moved the `gems` ownership check before `tryGetLatestGemVersion()` but kept legacy nonexistent columns in `.from("gems").select("id, user_id, is_premade, instruction, instructions")`. Because table `gems` (`src/types/database.types.ts:313-326`) stores metadata only and `instructions` lives in `gem_versions`, PostgREST rejected every call with `42703` (`column gems.instruction does not exist`). Unit tests missed it because `mockFrom` ignored the column string passed to `.select(...)`.
  2. `chatStreamCore.ts` caught the `DatabaseError` without calling `coreLogger.error(...)` and emitted `gemMeta.error` via SSE `meta` (`type: "gem"`), while `useChatStreamReader.ts` ignored `data.type === "gem"`, swallowing the failure silently on both server and client.
  3. `GemQuickSwitch.tsx` and `PersonaQuickSwitch.tsx` returned early when `conversationId === null` instead of creating a single-flight draft conversation via `ensureConversationId`, and `useChatAttachments.ts` previously recreated/reset `draftCoordinator` whenever `createConversation` changed reference.
- **Fix**:
  1. Changed `getGemInstructionsForConversation()` in `src/lib/features/gems/gems.ts` to `.select("id, user_id, is_premade")` and fail-closed `gem_versions` query; added strict column-validating mocks (`NP-01`, `NP-02`) in `gems.test.ts`.
  2. Added `coreLogger.error` + production error sanitization (`"GEM_LOAD_FAILED"`) in `chatStreamCore.ts`, and non-blocking `logger.error` + `toast.error(t("gemStreamLoadFailed"))` handling in `useChatStreamReader.ts`.
  3. Stabilized `createDraftCoordinator` (`generation` guard) and `useChatAttachments` (`onBeforeActivate`, `navigationEpochRef`, `isUnmountedRef`), wired `ensureConversationId` + Mobile `onBeforeOpenModal` into QuickSwitch & Modal flows, and synced `docs/database-schema.md` with `src/types/database.types.ts`.
- **Prevention Rule**:
  1. **Always verify explicit `.select("col1, col2")` column lists against `src/types/database.types.ts` (never rely on stale docs or legacy fallback columns in a primary query), and assert exact `.select(...)` column names in unit test mocks.**
  2. **Never swallow server-side load errors in `Promise.all` `.catch()` handlers or ignore error-bearing SSE `meta` events on the client — always log full details server-side, sanitize client-facing errors in production, and surface a non-blocking bilingual toast.**

### 2026-11-22: PostgreSQL `57014` statement timeout on `saveMessage` from persisting base64 `referenceImage(s)` in JSONB `meta`

- **Symptom**: `POST /api/generate-image` returned HTTP `500` after ~31s when generating or upscaling images with reference image(s) in Image Studio; Vercel logs showed Gemini generation and Supabase Storage upload succeeded, followed by `[Supabase Error] saveMessage: { code: '57014', message: 'canceling statement due to statement timeout' }` (10.64s) and orphan image cleanup.
- **Root Cause**: `src/app/api/generate-image/route.ts` constructed `savedOptions = { ...options, model: effectiveModel }` without stripping multi-MB base64 data URIs (`referenceImage` and `referenceImages`), then embedded `savedOptions` **twice** in `messageMeta` (`originalOptions` and legacy `metadata.originalOptions`). Inserting tens of megabytes of base64 inside a single PostgreSQL JSONB row exceeded Supabase's `statement_timeout`.
- **Fix**: Destructured `safeOptions: NonNullable<typeof options> = options ?? {}` after `provider.generate(...)` to strip `referenceImage` and `referenceImages` from `savedOptions`, storing only lightweight metadata (`referenceImageCount` when `> 0`) alongside non-binary options, and added co-located regression tests (`TC-GI-META-01..04`) with Wiring and Negative Probes in `src/app/api/generate-image/route.test.ts`.
- **Prevention Rule**: **NEVER spread raw request `options` containing base64/binary payloads directly into PostgreSQL `jsonb` columns (e.g., `messages.meta`).** Always strip binary/base64 fields before DB persistence and store only lightweight metadata (counts, storage paths, or URLs).

### 2026-10-14: PostgREST `PGRST201` Ambiguous Relationship Error & Dialog `-inset-px` Scrollport Overflow

- **Symptom**:
  1. `/gallery` displayed `"Your Creations (0 images)"` and `"No images found."` while spinning infinitely at the bottom and blinking `"Scroll to load more..."`.
  2. Delete confirmation modal (`ConfirmDialogHost`) appeared off-center inside a double-bordered frame with thick horizontal and vertical scrollbars and showed `"Delete this conversation?"` when deleting an Image Studio project.
- **Root Cause**:
  1. Migration `20260916_add_conversation_branching.sql` added a second foreign key between `conversations` and `messages` (`conversations_forked_from_message_id_fkey` alongside `messages_conversation_id_fkey`). Queries using `.from("messages").select("..., conversations!inner(...)")` without specifying the foreign key constraint name failed in PostgREST 14.5 with `PGRST201: Could not embed because more than one relationship was found for 'messages' and 'conversations'`, returning HTTP 500.
  2. In `useGalleryController.ts`, `hasMore` defaulted to `true` and was not set to `false` on `!res.ok` or `catch`, while `GalleryView.tsx` rendered the `loadMoreRef` sentinel even when `filteredImages.length === 0`. Toggling `loadingMore` recreated the `IntersectionObserver`, immediately re-firing `fetchImages(true)` in an infinite loop.
  3. Adding `overflow-y-auto` to `DialogContent` caused the browser to compute `overflow-x: auto` per CSS Overflow Module Level 3. The danger glow child `<div className="absolute -inset-px ...">` extended 1px beyond `clientWidth` and `clientHeight`, triggering both vertical and unstyled horizontal scrollbars inside the dialog border.
- **Fix**:
  1. Disambiguated all 5 PostgREST joins between `messages` and `conversations` using `conversations!messages_conversation_id_fkey!inner(...)` across `gallery/route.ts`, `gallery/[id]/route.ts`, `messages.ts`, and `admin/stats/route.ts`.
  2. Extracted `galleryMapper.ts` (`paginateAndMapGalleryRows`, `resolveMessageContent`) and hardened `useGalleryController.ts` (`hasMore = false` initial state, `setHasMore(false)` on error, `isFetchingMoreRef` + `requestIdRef` concurrency guards, and hiding sentinel when `filteredImages.length === 0`).
  3. Added `overflow-x-hidden` to `DialogContent` and `AlertDialogContent`, replaced the `-inset-px` child div with direct outer box-shadow glow on `DialogContent`, added `height: 6px` and `::-webkit-scrollbar-corner` to `base.css`, and fixed `handleDeleteProject` to use `studioDeleteProjectTitle`.
- **Prevention Rule**:
  1. **Whenever a table pair has more than one foreign key relationship in Supabase/PostgREST, ALWAYS specify the explicit foreign key constraint name in embedded selects (`table!constraint_name!inner(...)`).**
  2. **Never place `absolute -inset-px` decorative elements inside a container with `overflow-y: auto`**, and always pair `overflow-y-auto` on modals with `overflow-x-hidden`.
  3. **In infinite scroll hooks, always initialize `hasMore` to `false`, explicitly set `hasMore = false` on any API/network error, and never render the intersection sentinel when the item list is empty.**

### 2026-02: Embedding dimension mismatch

- **Symptom**: Vector insert failed with dimension error
- **Root Cause**: Migration created `VECTOR(3072)` but code switched to `text-embedding-004` (768d)
- **Fix**: Migration `20260204180000` removed dimension constraint, using generic `VECTOR` type
- **Prevention Rule**: When supporting multiple embedding models, never fix vector dimensions

### 2026-05: User ID is NOT UUID — it's a Google numeric ID ⚠️ RECURRING

- **Symptom**: Admin rank change silently failed (400 "Invalid userId format - must be a valid UUID"). User selected a new rank → dropdown reverted to old value.
- **Root Cause**: `isValidUUID()` regex only accepted UUID format (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`). But Vikini uses **Google OAuth**, so `profiles.id` is a **Google numeric ID** (e.g., `111673153137785334295`), not a UUID.
- **Fix**: Replaced `isValidUUID()` with `isValidUserId()` that accepts both UUID and Google numeric ID (`/^\d{10,30}$/`).
- **Prevention Rule**: **NEVER assume user IDs are UUIDs in this project.** Vikini uses Google OAuth — user IDs are long numeric strings. Any validation that touches `userId` or `profiles.id` must accept this format. When writing ID validators, always check the actual data format in the DB first.

### 2026-05: auth.uid() RLS policies are WRONG for this project ⚠️

- **Symptom**: Attempted to add Row Level Security to `files` table using `auth.uid()::text` — would have blocked all file operations via non-admin clients.
- **Root Cause**: `requireUser()` returns `session.user.email.toLowerCase()` as `userId`. The `user_id` column stores **email strings**, not Supabase Auth UUIDs. `auth.uid()` returns a UUID from `auth.users` that never matches email strings. Additionally, all existing tables (`conversations`, `messages`, `attachments`) have NO RLS — security is enforced server-side via `supabaseAdmin` (service_role key).
- **Fix**: Removed all RLS policies. Added documentation comment in migration explaining the architecture.
- **Prevention Rule**: **DO NOT add `auth.uid()` based RLS policies.** This project uses email as `user_id` and `supabaseAdmin` for all queries. RLS with `auth.uid()` would silently break operations. Security is enforced at the application layer (every query filters by `userId`).

### 2026-05: Stale project stats after Knowledge Base mutations

- **Symptom**: After uploading documents to a project, Info panel showed Documents: 0 and Storage: 0.00 / 5 MB.
- **Root Cause**: `handleUpload()` and `handleDeleteDocument()` only called `fetchDocuments()` (local component state) but never `fetchProjects()` (Zustand store). The Info panel reads `project.document_count` / `project.storage_bytes` from the store, which stayed stale.
- **Fix**: Added `fetchProjects()` alongside `fetchDocuments()` via `Promise.all()` in both `ProjectSettingsModal.tsx` and `projects/[id]/page.tsx`.
- **Prevention Rule**: **When mutating child data (documents, conversations), always refresh the parent store (projects).** Stats like counts and storage are computed server-side — they won't update unless the parent is re-fetched.

---

### 2026-06-26: `userId` inconsistency between Email and Google UUID

- **Symptom**: `[ForbiddenError]` when checking permissions in Deep Research API.
- **Root Cause**: `userId` in `src/app/api/...` is often assumed to be the user's email address (e.g. `session.user.email`), but `profiles` table uses Google Auth ID (UUID-like string) as its Primary Key. `getUserProfile` strictly searched by `id`, failing to find profiles when an email was passed.
- **Fix**: Modified `getUserProfile` to accept both formats by using Supabase `.or('id.eq.${userId},email.eq.${userId}')`.
- **Prevention Rule**: Always check whether a DB lookup function expects an Email or an ID, and when possible, design core lookup functions to safely handle either if the system has inconsistent ID representations.

## Translation and Bilingual

<!-- Add entries here using the template below:
### YYYY-MM-DD: [Short description]
- **Symptom**: What went wrong
- **Root Cause**: Why it happened
- **Fix**: What was changed
- **Prevention Rule**: How to avoid this in the future
-->

---

## Configuration and Environment

### 2026-12-13: Antigravity 2.0 `PreToolUse` Non-Zero Exit Fail-Open & `edit_file` `args.Edits` Schema

- **Symptom**: On Antigravity 2.0, `code-freeze-guard.js` exited with code `2` on internal/uncaught exceptions (which Antigravity treats as fail-open for workspace `hooks.json`), and `extractInput()` returned `oldContent: undefined` / `newContent: undefined` when `edit_file` sent PascalCase `args.Edits` (`{ Target, Replacement }`), blocking valid Fast-Track edits and hiding `expect()` deletions from `assessTestIntegrity()`.
- **Root Cause**: (1) Antigravity 2.0 workspace hooks fail open on non-zero exit codes and require `exitCode: 0` with `{"decision":"ask"|"deny"}` on `stdout`. (2) `extractInput()` only inspected `args.ReplacementChunks` and lowercase `args.edits`, and did not flag partial-empty multi-edits (`hasEmptyEdit`). (3) `command-policy.js` lacked `git grep` / `git ls-files` read-only validators and had quote-splitting / PowerShell `,` / POSIX `\` risks on unhardened token paths.
- **Fix**: Updated `runHook()` and `installCrashHandlers()` in `.agents/scripts/code-freeze-guard.js` to always emit fail-closed JSON via `safeFormatFallback()` and `fs.writeSync(1, ...)` before `process.exit(0)`; added strict all-or-nothing `extractMultiEditParts()` + `hasEmptyEdit` for `args.Edits`; hardened `tokenizeSegment()` and added `validateGitGrepArgs()` / `validateGitLsFilesArgs()` in `.agents/scripts/command-policy.js` (+ `TC-AG2-01..07` and `TC-E1`/`TC-E2` tests).
- **Prevention Rule**: **Workspace `PreToolUse` hooks in Antigravity 2.0 MUST exit `0` and write `{"decision":"ask"}` synchronously to fd `1` (`stdout`) before `stderr`, and multi-edit extractors MUST support PascalCase `args.Edits` (`Target`/`Replacement`) with all-or-nothing validation and `hasEmptyEdit` checks.**

### 2026-05: Incompatible tool combinations silently broke web search ⚠️ RECURRING

- **Symptom**: Gemini 2.5 models said "I can't search the internet" despite WEB ON and `googleSearch` tool being injected. No visible error in UI.
- **Root Cause (Layer 1)**: `googleMaps` tool (Gemini 3 only) was always injected → API 400 error → fallback stripped ALL tools.
- **Root Cause (Layer 2)**: Even after removing `googleMaps`, combining `googleSearch` + `codeExecution` + `functionDeclarations` is **NOT supported on Gemini 2.5**. Gemini 3+ CAN mix them, but ONLY with `toolConfig: { includeServerSideToolInvocations: true }` ([docs](https://ai.google.dev/gemini-api/docs/tool-combination)). Without this flag, the API silently fails → fallback retries without any tools.
- **Fix**: Gemini 2.5: send `googleSearch` ALONE. Gemini 3+: send all tools combined WITH `includeServerSideToolInvocations: true` flag. Also fixed `functionCall.id` passthrough in `functionResponse` for proper tool context mapping.
- **Prevention Rule**: **Gemini 2.5 only supports ONE tool category at a time.** Gemini 3+ supports mixing but REQUIRES `includeServerSideToolInvocations: true` and proper `functionCall.id` → `functionResponse.id` mapping. Always check the [tool combination docs](https://ai.google.dev/gemini-api/docs/tool-combination) before adding tools.

### 2026-05: CachedContent cannot coexist with tools/tool_config ⚠️

- **Symptom**: All Gemini requests with GEM personas (>4096 chars system instruction) failed with 400 `INVALID_ARGUMENT`: "CachedContent can not be used with GenerateContent request setting system_instruction, tools or tool_config."
- **Root Cause**: Context cache was created with only `systemInstruction`, but the `generateContentStream` call also sent `tools` and `toolConfig` alongside `cachedContent`. Gemini API requires ALL of these to be inside the cache or none at all.
- **Fix (Strategy B: Composite Cache)**: Include `tools` + `toolConfig` in `ai.caches.create()` alongside `systemInstruction`. Cache key includes tools fingerprint so different tool combos (web search on/off) get separate caches. At request time, when `cachedContent` is active, `system_instruction`, `tools`, AND `toolConfig` are ALL omitted — they're in the cache.
- **Prevention Rule**: **NEVER send `tools`, `tool_config`, or `system_instruction` in a `generateContentStream` request that references `cachedContent`.** Always include them in the cache object via `ai.caches.create()`. Use a composite cache key that hashes the tool configuration to handle dynamic tool changes.
- **Additional (Strategy D: KB Cache)**: For project conversations, large KB documents can also be cached separately via `getOrCreateKBCache()` to reduce token costs on repeated queries.

### 2026-11-22: Playwright Visual QA 53-Minute Windows Teardown Hang (`next dev` `stdio: "pipe"` Inheritance) ⚠️ RECURRING

- **Symptom**: Running ad-hoc Playwright Visual QA scripts on Windows completed all 4 screenshots in ~20 seconds, then hung indefinitely (up to 53 minutes until manually killed) during server teardown.
- **Root Cause**: Next.js 16 (`node_modules/next/dist/cli/next-dev.js:393-399`) forks a grandchild `start-server.js` process with `stdio: "inherit"` in non-interactive mode. When the Visual QA script spawned `next dev` with `stdio: "pipe"` (default) and without `server.unref()` / process-tree termination / explicit `process.exit()`, grandchildren inherited open `stdout`/`stderr` pipe handles and kept the parent Node/PowerShell process waiting forever for EOF even after `browser.close()`.
- **Fix**: Created reusable cross-platform runner `scripts/visual-qa-runner.mjs` (with co-located tests `scripts/visual-qa-runner.test.ts`, `VQ-01`..`VQ-15`) enforcing 4 Windows/CI anti-hang invariants: (1) `stdio: "ignore"` + `windowsHide: true` + `shell: false` + `serverChild.unref()` (plus `detached: process.platform !== "win32"` for POSIX process groups), (2) `assertPortAvailable` (`exclusive: true`) + `waitForServerReady` (`redirect: "manual"`, early-exit check, `AbortSignal`), (3) idempotent `cleanupOnce()` killing both `qaChild` and `serverChild` trees via `C:\Windows\System32\taskkill.exe /F /T /PID` on Windows (`process.kill(-pid, "SIGKILL")` on POSIX) and restoring `next-env.d.ts` byte-exact, and (4) hard watchdog (`--timeout-ms`, exit `124`) + explicit `process.exit(code)` in `runCli()`. Promoted the requirement into `.agents/rules/03-ui.md`.
- **Prevention Rule**: **NEVER spawn `next dev` with `stdio: "pipe"` inside Visual QA scripts on Windows. Always run Playwright Visual QA through `node scripts/visual-qa-runner.mjs --script <path>` (or enforce `stdio: "ignore"` + `unref()` + `taskkill /F /T /PID` + hard watchdog + `process.exit(code)`).**

### 2026-11-22: Cross-OS `node:path` & `pathToFileURL` Failures on Ubuntu CI (`visual-qa-runner.mjs`)

- **Symptom**: `scripts/visual-qa-runner.test.ts` passed 100% locally on Windows (`win32`), but failed 2 tests on GitHub Actions `ubuntu-latest` (`linux`): `VQ-04` (`validateScriptPath("scripts\\check.mjs")` returned `"Script file does not exist"`) and `VQ-15` (`isMainModule("file:///C:/...", "c:\\...", "win32")` returned `false`).
- **Root Cause**: Two host-OS-dependent calls in `scripts/visual-qa-runner.mjs`: (1) `validateScriptPath` passed raw backslash `s` to `path.resolve(repoRoot, s)` (instead of `toPosix(s)` like `.agents/scripts/guard-paths.js:47`), so POSIX treated `\` as a literal filename character; (2) `isMainModule` called host `path.resolve(argv1)` and `pathToFileURL(resolved)` without respecting its `platform` parameter (`path.win32` / `path.posix` + `{ windows: isWin }` in Node 24), and `killProcessTree` used host `path.join` inside its `win32` branch. Additionally, `path.win32.resolve("/home/...")` on Linux produces driveless `"\\home\\..."` unless validated against `/^(?:[A-Za-z]:\\|\\\\[^\\]+\\[^\\]+)/`.
- **Fix**: Normalized relative inputs via `norm = toPosix(s)` before `path.resolve` and switched `checkSecretAndExt` to `path.posix.extname(toPosix(p))`; updated `killProcessTree` to `path.win32.join`; rewrote `isMainModule` (`@param {string | undefined} metaUrl`) to select `path.win32` / `path.posix`, validate OS-specific absolute roots (rejecting driveless `win32` paths and `C:\` prefixes under `linux`), and call `pathToFileURL(normalized, { windows: isWin })` in a fail-closed `try/catch`; added bidirectional cross-OS tests (`VQ-04`, `VQ-05`, `VQ-09`, `VQ-16`).
- **Prevention Rule**: **Any Node script accepting a `platform` parameter or cross-OS paths MUST normalize backslashes with `toPosix()` before `path.resolve`/`extname`, use explicit `path.win32`/`path.posix` + `pathToFileURL(p, { windows: isWin })`, validate absolute root syntax before converting to URL, and test both `win32` and `linux` branches bidirectionally.**

---

## Gemini API

### 2026-12-10: Gemini Interactions API rejects `safety_settings.threshold = "block_none"` (`400 invalid_request`) & pre-commit Prettier CI regressions

- **Symptom**: Live calls to `POST /v1beta/interactions` via `/api/generate-image` failed with HTTP `400`: `The value 'block_none' is not supported for 'safety_settings[0..3].threshold' on the Gemini API, it is allowed on the Gemini Enterprise Agent Platform. Supported values: 'block_low_and_above', 'block_medium_and_above', 'block_only_high', 'off'.` In addition, GitHub Actions CI failed after `lint-staged` Prettier expansion (`useImageGenStudio.ts` 454L and `useImageStudioActions.ts` 419L > 350L in `TC-13`; `src/app/api/edit-image/route.ts` `maxDuration` shifted from line 36 to line 42 in `TC-G5`; 13 `curly` ESLint warnings).
- **Root Cause**: `@google/genai` `Threshold` union includes `"block_none"` (Enterprise/Vertex only), so TypeScript allowed it even though Gemini Developer API (`v1beta/interactions`) strictly requires `"off"` (`"block_none"` triggers HTTP 400). Locally running `npm run verify` without running `npx prettier --write` first also masked Prettier line expansions.
- **Fix**: Updated `BuiltInteractionPayload["safety_settings"]` and `buildInteractionRequest()` in `src/lib/features/image-gen/interactionsPayloadBuilder.ts` to type and emit `threshold: "off"` (with `TC-NB3-13a/b` & `NP-SAFETY-01` tests); modularized `studioNetworkHelpers.ts`, `useStudioSettings.ts`, `useStudioProjects.ts`, `useStudioItemActions.ts`, and `studioActionExecution.ts` so every hook and lib helper stays well below size limits even after Prettier; stabilized `export const maxDuration = 300;` at `src/app/api/edit-image/route.ts:36`; added braces for all 13 `curly` warnings.
- **Prevention Rule**: **On Gemini Interactions API (`v1beta/interactions`), ALWAYS use `threshold: "off"` (never `"block_none"`). Before running `npm run verify` on any PR, run `npx prettier --write` + `npx prettier --check` on all touched files so line-count budgets (`TC-13`) and line-number anchors (`TC-G5`) are tested against the post-Prettier formatting.**

### 2026-06-20: Multi-turn image editing requires `thought_signature` passthrough

- **Symptom**: ANY edit in multi-turn conversation fails with 400: "Image part is missing a thought_signature in content position 2, part position 1."
- **Root Cause**: TWO issues. (1) EditPanel initialized history with a **fake model turn** containing the source image — but this image was not generated by Gemini in this session, so it had no `thought_signature`. Gemini 3.x requires `thought_signature` on ALL model image parts. (2) Even for real model responses, the code didn't extract or pass through `thought_signature`.
- **Fix**: (1) Removed fake model turn from init. First edit now sends a **single user turn** with `[source image + edit text]` — no model history needed. (2) For subsequent edits, extract `thought_signature` from response parts and pass it through the full round-trip: API → Client (EditTurn) → API next call → `buildGeminiContents()`.
- **Prevention Rule**: **NEVER fabricate model turns with images.** Gemini requires `thought_signature` on all model image parts — these tokens are generated server-side and cannot be forged. For the first edit of an external image, send it as a user turn. Also: always capture ALL fields from model response parts (especially `thought_signature`) when implementing manual multi-turn conversations.

## API Response Parsing

### 2026-07-01: Deep Research UI stuck at "Analyzing results" ⚠️ RECURRING

- **Symptom**: Deep Research UI shows "Analyzing results" indefinitely while the backend is still running and polling correctly. After clicking "Start Research", the progress card immediately jumps to "Analyzing results" active state instead of showing "Initializing agent..." during the startup phase.
- **Root Cause**: The `getResearchInteraction` parser correctly deduces `currentStep` based on step types, and `ResearchProgressCard` has built-in "Initializing agent..." UI for when `currentStep` is undefined. However, `ChatApp.tsx` passed `currentStep={currentTask.currentStep || "analyzing"}` — the `|| "analyzing"` fallback overrode `undefined` with a hardcoded value, preventing the initialization UI from ever appearing.
- **Fix (original 2026-07-01)**: Added step-deduction logic in `getResearchInteraction` and set `task.currentStep` in polling.
- **Fix (regression 2026-07-03)**: Removed `|| "analyzing"` fallback in `ChatApp.tsx` for both `planning` and `executing` phases. Now passes `currentTask.currentStep` directly, allowing `ResearchProgressCard` to correctly show "Initializing agent..." when the step is undefined.
- **Prevention Rule**: **Never override backend-provided state with UI-side fallbacks that mask "unknown/pending" states.** If a component already handles `undefined` gracefully (e.g., showing an initializing indicator), the parent must NOT replace `undefined` with a default value. The `|| "default"` pattern is dangerous for progress indicators — it hides the distinction between "not started" and "actively running".

### 2026-06-28: Deep Research client not unwrapping standardized API response

- **Symptom**: `GET /api/deep-research/undefined` fires repeatedly (400 ValidationError). UI freezes with no feedback.
- **Root Cause**: Server uses `success({ task })` which wraps response as `{ success: true, data: { task } }`. Client cast `res.json() as ResearchTask` directly, so `task.id` was `undefined`. This `undefined` was stored in localStorage and used for polling, causing infinite 400 errors. Poll error handler only logged errors silently with no UI feedback.
- **Fix**: (1) Added `unwrapResponse()` helper to unwrap `data` from standardized API responses. (2) Added guard against invalid taskId in `pollTask()`. (3) Added consecutive error counter (MAX_CONSECUTIVE_ERRORS=5) to stop polling on persistent failures. (4) Added `toast.error()` for all failure paths.
- **Prevention Rule**: **ALL client-side API calls MUST unwrap the standardized `{ success, data }` envelope.** Never cast `res.json()` directly to the domain type. Also: polling loops MUST have both timeout AND consecutive error limits, and MUST show user-facing error feedback (toast) on terminal failure.

## UI Conditional Rendering

### 2026-07-01: Deep Research UI invisible despite active backend polling

- **Symptom**: After clicking "Start Research" from the Landing page, the frontend stayed on the DashboardView ("Good Morning, Vik") while Vercel logs showed successful `/api/deep-research/` polling every 10s. No Research cards (ProgressCard, PlanCard, etc.) were rendered.
- **Root Cause**: The `showLanding` flag in `ChatApp.tsx` was computed as `!isRemixMode && !showProjectView && (!selectedConversationId || renderedMessages.length === 0)`. When Deep Research starts from the Landing page, there is no selected conversation and no messages, so `showLanding` remained `true`. All Research UI components were placed inside the `else` branch of `showLanding ? <DashboardView> : <Messages + Research UI>`, making them unreachable.
- **Fix**: Added `!hasActiveResearch` (where `hasActiveResearch = isDeepResearchMode && currentTask != null`) to the `showLanding` condition. When a research task is active, the Landing page is suppressed and the branch containing Research cards is rendered.
- **Prevention Rule**: **When adding a new "mode" or "overlay" feature (like Deep Research) that has its own UI state, always verify it is reachable from ALL entry points** (Landing page, active conversation, project view). Conditional rendering trees in ChatApp are deeply nested — a new feature's UI block must be reachable regardless of which branch the user enters from.

### 2026-07-03: Deep Research duplicate SSE streams causing double stale detection and early failure

- **Symptom**: Backend logs showed 2 parallel SSE poll loops for the same task ID after clicking "Start Research" (approve). Both triggered stale detection independently, exhausting retries twice as fast → task failed after ~7 minutes with "Gemini silent hang" message.
- **Root Cause**: The SSE stream route's terminal status check only recognized `completed` and `failed`. When planning finished and the task status changed to `ready_to_execute`, SSE stream #1 (from planning) did NOT close — it kept polling indefinitely. When the user approved the plan, the client opened SSE stream #2 (for execution). Both streams polled the same exec interaction ID, both triggered stale detection, both created retry interactions — racing each other and exhausting `MAX_STALE_RETRIES` (3) twice as fast.
- **Secondary bug**: The `complete` event handler on the client side always called `localStorage.removeItem(ACTIVE_RESEARCH_KEY)`. This meant a `ready_to_execute` complete event would wipe the active task from storage, causing it to be lost on page refresh.
- **Fix**: (1) Added `ready_to_execute` to the terminal status check in SSE stream route, so the planning stream closes when the plan is ready. (2) Modified the client `complete` handler to only clear localStorage when `status === "completed" || "failed"`, not on `ready_to_execute`.
- **Prevention Rule**: **SSE streams for multi-phase workflows MUST close at each phase boundary, not just at the final terminal state.** Each phase (planning → approval → executing) should have its own SSE lifecycle. The client should open a NEW connection for the next phase. Also: localStorage cleanup in event handlers must check the semantic meaning of the status, not assume `complete` event = task finished.

## AI Streaming and Thinking Mode

### 2026-09-05: DeepSeek V4 Reasoning Token Exhaustion in Project Chats

- **Symptom**: In Project chats with DeepSeek V4 Pro, AI occasionally outputs only the `<think>...</think>` (Thinking Process) block, then stops abruptly with no response content. The chat displays an empty message bubble with action buttons.
- **Root Cause**:
  1. `deepseek-stream.ts` hardcoded `max_tokens: 8192`. Reasoning models include reasoning tokens (`reasoning_content`) in the total output token limit.
  2. When Thinking Level was set to High/Deep, `thinkMaxPrefix` instructed the model to "document every intermediate step, considered alternative, and rejected hypothesis".
  3. In Project chats, extensive context (Project RAG knowledge chunks + GEM instructions + chat history) caused reasoning deliberation alone to exhaust all 8,192 tokens.
  4. The provider terminated the stream with `finish_reason: "length"` while still in the thinking phase (0 content tokens produced).
  5. The backend silently closed `</think>` without checking `finish_reason` or verifying whether content was emitted, and the UI displayed only the ThinkingBlock with empty markdown.
- **Fix**:
  1. In `deepseek-stream.ts`, dynamically set `max_tokens: Math.max(registeredMaxOutput || 8192, isThinkingEnabled ? 16384 : 8192)`, expanding token budget for thinking models to 16,384 tokens.
  2. Calibrated `thinkMaxPrefix` to balance thorough deliberation with a clear directive to transition to the final response without redundant loops.
  3. Configured modern OpenRouter `reasoning: { effort: reasoningEffort }` parameters.
  4. Added backend fallback in `deepseek-stream.ts`: if a stream finishes with zero non-thinking content, append an explicit explanatory notice outside `<think>` (differentiating token limit cutoff from clean stops).
  5. Added frontend fallback in `ChatBubble.tsx`: if a saved message has `thought` but empty `displayContent`, display a localized notice `t("thinkingNoResponseContent")`.
- **Prevention Rule**: **Reasoning models require output token headroom that accommodates BOTH thinking tokens AND completion tokens.** Never hardcode small `max_tokens` for reasoning-enabled models. Always verify that response content was actually generated before closing streams, and never leave an empty response when a stream terminates during reasoning.

### 2026-10-01: DeepSeek Thinking Token Exhaustion & 1-Click Lower Thinking Recovery

- **Symptom**: User encounters recurring "Response only contains thinking deliberation without answer content. Please click Regenerate." message on DeepSeek models (especially V4.1 Flash and V4 Pro via OpenRouter), requiring manual retry without any option to adjust reasoning depth directly from the message bubble.
- **Root Cause**:
  1. `maxOutputTokens` for `deepseek-v4-pro` in `modelRegistry.ts` was capped at 16,384 tokens, which easily gets exhausted when `xhigh` effort is requested on deep reasoning queries.
  2. OpenRouter provider order wasn't optimized for DeepSeek fallback resiliency, causing token throttling or cutoffs.
  3. When token exhaustion occurred mid-deliberation, the server previously appended a hardcoded Vietnamese string directly to `full` response stream, polluting database history and violating i18n architectural boundaries.
  4. The UI only displayed static gray text without an actionable path to recover by reducing the thinking level.
- **Fix**:
  1. Raised `maxOutputTokens` for `deepseek/deepseek-v4-pro` to 65,536 in `modelRegistry.ts`.
  2. Implemented typed request builder `deepseek-request-builder.ts` with standardized OpenRouter `reasoning.effort` mapping ("high" / "xhigh") and verified provider routing (`["Relace", "Together", "Novita", "DeepSeek"]`).
  3. Replaced server-side hardcoded string injection with SSE `meta` event `{ type: "emptyAnswerNotice", reason: "length" | "no_content" }` persisted cleanly into `messages.meta.emptyAnswerReason`.
  4. Built `EmptyReasoningNotice.tsx` with 1-click "Tạo lại" and "Tạo lại với suy nghĩ thấp hơn" (calculated via pure helper `getLowerThinkingLevel`).
  5. Built `legacyNotice.ts` exact-match parser for backwards compatibility with historical messages already in the database.

### 2026-10-15: Gemini 4 Argon ThinkingConfig Enum, Claude OpenRouter Fallback & Unified Scroll Canvas Layout

- **Symptom**:
  1. In Novelcrafter Studio, choosing `gemini-4-argon` failed to stream content or threw SDK type errors; models like Claude Sonnet crashed with `Claude API key is not configured` when the server had no direct `ANTHROPIC_API_KEY`.
  2. Novelcrafter top bar model dropdown used a raw HTML `<select>` with strict ID equality matching without alias or provider normalization, causing valid models to be disabled.
  3. Story Bible and Chapter Editor were rendered conditionally mutually exclusive (`{isStoryBibleOpen ? <StoryBibleWorkspace /> : <ChapterEditorWorkspace />}`), forcing the user into a separate window instead of an inline unified canvas like Sudowrite. Prose canvas was artificially capped at `max-w-[820px]`, causing ~50% empty void on widescreen monitors.
- **Root Cause**:
  1. `@google/genai` requires `thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM, includeThoughts: true }` where `thinkingLevel` is an uppercase SDK enum (`"MEDIUM" | "LOW" | "HIGH"`), not a lowercase string. Anthropic streaming lacked automatic fallback to OpenRouter when `ANTHROPIC_API_KEY` was missing from the environment.
  2. Model authorization check relied on strict string matching instead of shared normalization `[m, normalizeModelForApi(m), coerceStoredModel(m)]`.
  3. UI layout separated Bible and Chapter into two view modes rather than embedding the Bible below the prose canvas in a single continuous document sheet with jump navigation nonces.
- **Fix**:
  1. In `novelcrafterStreamRunner.server.ts`, mapped Gemini 4 models to `@google/genai` `ThinkingLevel.MEDIUM` via `GEMINI_SDK_THINKING_LEVEL_MAP` and added OpenRouter fallback for Claude models. Added unit tests in `novelcrafterStreamRunner.server.test.ts`.
  2. Extracted `isModelAllowedById` in `src/lib/core/modelAccess.ts` and integrated Vikini's standard `ModelSelector.tsx` into `NovelcrafterTopBar.tsx`.
  3. Re-architected `ChapterEditorWorkspace.tsx` and `StoryBibleWorkspace.tsx` into a full-width responsive canvas (`max-w-5xl xl:max-w-6xl 2xl:max-w-7xl`), embedding `InlineStoryBibleSection.tsx` directly below the chapter editor with smooth auto-scroll on left navigator jump requests.
- **Prevention Rule**:
  - **Always use uppercase SDK enum values for `@google/genai` `thinkingConfig.thinkingLevel`** rather than lowercase strings.
  - **Always normalize model IDs through `isModelAllowedById`** across all studio topbars to support provider aliases and coercion.
  - **For multi-section creative writing tools, prefer a single unified document canvas** with accordion/collapsible sections and anchor jump nonces over mutually exclusive view switching.

## Vector Embeddings & Supabase TypeGen Lifecycle

### 2026-09-29: GenAI Native Batching, Supabase CLI TypeGen Lifecycle, and Immutable Embedding Architecture

- **Symptom**:
  1. `generateEmbeddingsBatch` bị sập hoàn toàn khi upload tài liệu từ 2 chunks trở lên: `result.embeddings.length !== subBatch.length` ném lỗi và tài liệu rơi vào trạng thái error.
  2. Nguy cơ vỡ build khi typegen phụ thuộc vào schema migration trước khi deploy, hoặc typed client ném TS2322 do `string | null` từ Supabase CLI không khớp literal domain types.
  3. RAG search RPC có nguy cơ sập hoặc lỗi nếu chữ ký Postgres RPC bị sửa kiểu trả về.
- **Root Cause**:
  1. Trong SDK `@google/genai` 2.10.0, nếu model name chứa `gemini-embedding-2`, SDK gọi `tContents(params.contents)`. Khi truyền `string[]`, SDK coi mỗi string là một `part` và gom tất cả thành một Content duy nhất (`{ role: 'user', parts: [...] }`). Gemini API tính một embedding tổng hợp cho mỗi Content, nên chỉ trả về 1 vector duy nhất cho cả batch 50 chunks!
  2. Mâu thuẫn "con gà và quả trứng" khi deploy code phụ thuộc `database.types.ts` trước khi migration chạy trên remote DB. Ngoài ra, Supabase CLI typegen sinh kiểu `string` (thay vì union literal) cho các cột có CHECK constraints.
  3. Cột `embedding` trước đây là `VECTOR` không cố định chiều, dễ gây phân mảnh nếu có project trộn nhiều model khác nhau.
- **Fix**:
  1. **Native Batching Content format**: Chuyển sang truyền mảng Content rõ ràng: `contents: subBatch.map((text) => ({ role: "user", parts: [{ text }] }))`. Gemini API nhận N Contents riêng biệt và trả về đúng N vector 3072d.
  2. **Quy trình 5 Giai đoạn**:
     - _Giai đoạn 1_: Sinh initial `database.types.ts` từ schema hiện tại.
     - _Giai đoạn 2_: Viết code dùng typed client kết hợp mapper function `toProject(row)` gán cứng `embedding_model: "gemini-embedding-2"` và fallback mặc định, tách riêng untyped client cho metadata JSONB phức tạp.
     - _Giai đoạn 3_: Deploy code mới trước lên production (code tương thích ngược hoàn toàn với schema hiện hữu).
     - _Giai đoạn 4_: Áp dụng migration DDL (`ALTER TABLE ... TYPE VECTOR(3072);` sau bước DELETE chunk ≠ 3072d, CHECK constraints, NOT NULL) bọc trong transaction `BEGIN; ... COMMIT;`.
     - _Giai đoạn 5_: Re-typegen sau migration.
  3. **Pre-insert Chunk Validation & 15-phút Auto-Cleanup**: Chunking và kiểm tra số chunks (tối đa 500) TRƯỚC KHI insert DB để loại trừ hoàn toàn tài liệu lỗi. Kết hợp opportunistic cleanup trên API GET (sau kiểm tra auth) và Cron Cleanup định kỳ để tự động phục hồi các document kẹt `processing` quá 15 phút.
  4. **Strict 400 Rejection**: Cấm client gửi `embedding_model` trên mọi API routes (`/api/projects`, `/api/projects/[id]`, `/api/projects/[id]/knowledge`), biến cấu hình model thành bất biến.
- **Prevention Rule**:
  - Khi dùng `@google/genai` `:batchEmbedContents`, **LUÔN LUÔN truyền mảng Content objects `{ role: "user", parts: [{ text }] }`**, tuyệt đối không truyền mảng `string[]`.
  - Luôn bảo vệ codebase khỏi biến động Supabase TypeGen bằng **Domain Mapper Functions (`toProject()`)** thay vì spread raw database rows.
  - Khi thay đổi schema CSDL, luôn tuân thủ quy trình **Deploy Code trước -> Áp dụng Migration sau -> Re-typegen**, và bọc migration trong transaction `BEGIN; ... COMMIT;`.

---

## UI Architecture & Streaming Hooks

### 2026-12-07: First-Message Infinite `"Đang tải..."` Spinner (`loadingMessages` Leak on Aborted Load & `await mutate()` Race)

- **Symptom**: After clicking **New Chat** (or creating a new conversation / resetting chat UI while a message load was active) and sending the first message, `ChatConversationView` got permanently stuck on the `"Đang tải..."` (`loadingMessages === true`) spinner while the header title updated and streaming completed normally in the background; messages only appeared after reloading the page.
- **Root Cause**:
  1. `fetchConversationMessages()` (`src/app/features/chat/components/hooks/useChatMessageActions.ts`) cleared `setLoadingMessages(false)` inside `finally` only when `loadAbortRef.current === controller`. Both `resetChatUI()` and `handleNewChat()` aborted `loadAbortRef.current` and set it to `null` without calling `setLoadingMessages(false)`, so the aborted request's `finally` skipped clearing `loadingMessages`, leaking `loadingMessages = true` permanently (hidden behind `showLanding === true` while `renderedMessages.length === 0`, then exposed immediately on the first sent message).
  2. `useConversationMutations.createConversation()` called `setActiveId(conv.id)` BEFORE `await mutate()`, causing `useChatMessageActions`'s auto-load `useEffect` to fire a spurious `GET /api/conversations?id=<new>` on brand-new empty conversations during the `await mutate()` window (which `handleNewChat`'s `resetChatUI()` then aborted, and which could race with `coreSend()` to overwrite the user's first message in Landing GEM/draft/project flows).
  3. `createConversation()` always invoked `setActiveId(conv.id)` even when stale/unmounted callers returned early from `onBeforeActivate`; `coreSend()` did not abort in-flight message loads; React 19 Strict Mode unmount cleanup cleared `loadAbortRef` without resetting `prevConversationIdRef.current = null`; and external `selectedConversationId` prop transitions (`conv-A -> null`, `conv-A -> conv-B`, `null -> conv-B`) did not consistently invalidate epochs or cancel active streams.
- **Fix**:
  1. Added a single `abortMessageLoad()` primitive in `useChatStreamController.ts` (aborting `loadAbortRef`, nulling it, and calling `setLoadingMessages(false)` when mounted) used across `resetChatUI()`, `handleNewChat()`, `handleSelectConversation(null)`, `applyCreatedConversation()`, and `coreSend()`, plus a defense-in-depth `else if (loadAbortRef.current === null && !isUnmountedRef.current)` branch in `fetchConversationMessages()`'s `finally` (preserving `loadingMessages === true` on concurrent `conv-A -> conv-B` switches).
  2. Extended `CreateConversationOptions.onBeforeActivate` (`conversationListHelpers.ts`) to return `boolean | void` and guarded `setActiveId(conv.id)` / `setMessages([])` in `useConversationMutations.ts` when it returns `false`. Wired `markConversationCreated` / `onBeforeActivate` and stale/unmount/double-click guards across all 5 conversation-creation paths (`handleNewChat`, `ensureConversationExists`, `useChatAttachments`, `useProjectNavigation`, `useImageGenController`, and `ChatApp`).
  3. Reset `prevConversationIdRef.current = null` when Strict Mode cleanup aborts an in-flight load, ordered the `prevSelectedPropRef` external-transition `useEffect` before the auto-load `useEffect` (bumping `navEpochRef` and calling `cancelStream(false)` without creating a `loadAbortRef = null` gap), and added co-located regression suites (`TC-LOAD-01..11`, `NP-01..05`).
- **Prevention Rule**:
  - **Every code path that aborts and nulls an `AbortController` ref backing a boolean loading state MUST clear that loading state through a single shared primitive (`abortMessageLoad()`), and `finally` MUST handle `ref.current === null` as well as `ref.current === controller` (only skipping when a newer controller replaced it).**
  - **When an async creation helper activates a newly created entity before `await mutate()`, ALWAYS gate activation on `onBeforeActivate?.(id) !== false` so stale/unmounted callers cannot hijack active state, and notify downstream auto-load refs BEFORE `setActiveId(id)` to prevent spurious `GET` races.**
  - **When React 19 Strict Mode unmount cleanup aborts an in-flight load, reset the last-loaded ID ref (`prevConversationIdRef.current = null`) so simulated remount re-fetches instead of stalling.**

### 2026-09-30: Vitest Mock Leaks on Streaming Hooks & Language Hydration Race Conditions

- **Symptom**:
  1. Unit tests for streaming hooks (`useChatStreamController`) caused Node.js heap exhaustion (OOM) or hung test runners indefinitely.
  2. In production/preview, reloading the application occasionally overwrote the user's Vietnamese language setting back to English, while 71 components continuously fired `localStorage.setItem` and `window.dispatchEvent` on every mount.
- **Root Cause**:
  1. In unit tests mocking `ReadableStreamDefaultReader.read()`, returning an unresolving promise (`new Promise(() => {})`) kept the RAF typewriter loop and buffer timers spinning indefinitely after the test completed, leaking closures and exhausting the Vitest memory pool.
  2. In `useLanguage.ts`, an unlatched `useEffect` executed `localStorage.setItem("vikini-lang", language)` unconditionally on mount for every component consuming `useLanguage()`, racing with `LanguageUpdater.tsx` and overwriting stored settings before hydration was settled.
- **Fix**:
  1. In `useChatStreamController.test.ts`, all streams are explicitly closed with `{ done: true }` upon completion, and lingering loops are cleanly reset in tests via `result.current.resetChatUI()`. Asynchronous state transitions before message finalization are wrapped in `await waitFor(...)`.
  2. In `LanguageUpdater.tsx`, implemented a read-first, write-after latch pattern with `const [hasHydrated, setHasHydrated] = useState(false)` to prevent overwriting user preferences on reload. Removed the redundant `useEffect` storage write from `useLanguage.ts`.
- **Prevention Rule**:
  - In Vitest tests for streaming hooks, **NEVER leave stream readers hanging with unresolved promises** without calling cleanup (`resetChatUI` / `cancelStream` / `handleStop`).
  - For client storage hydration, **always latch state with `hasHydrated` before allowing write effects to localStorage**, preventing mount-time overwrite races.

### 2026-10-15: Cross-Route Conversation Store Isolation, Silent Auto-Save Single-Flight Queue & Direct Streaming Target Guard

- **Symptom**:
  1. Navigating from main Chat (`/`) to Novelcrafter (`/novelcrafter`) when the user had 0 Novelcrafter stories left `selectedConversationId` in `useConversationStore` pointing to the regular Chat conversation ID. `useNovelcrafterStory` fired `GET/PUT /api/novelcrafter/state` with that Chat ID, triggering HTTP 400 (`Conversation is not a Novelcrafter story`), repeated `toast.error` popups every 900ms, and a stuck `"Unsaved"` badge.
  2. Including the derived `stories` array in the `useEffect` dependency list of `loadState` caused every SWR/conversation list revalidation to re-run `loadState` and overwrite active keystrokes, while calling `setStoryState` with the server's `version`/`updatedAt` after each `PUT` caused `<textarea>` cursor jumps.
  3. Switching chapters or stories while a direct-to-editor AI stream (`Write` / `First Draft`) was in flight risked bleeding streamed tokens into the newly selected chapter or story.
- **Root Cause**:
  1. Global `useConversationStore.selectedConversationId` is shared across routes (`/`, `/images`, `/novelcrafter`) without route-scoped model validation before firing studio-specific state APIs.
  2. Coupling background persistence metadata (`version`, `updatedAt`) to React render state (`storyState`) and depending on unstable object/array references (`stories`) in data-fetching `useEffect` hooks.
  3. Lack of an explicit target ownership guard (`ownerStoryId`, `chapterId`, `baseContent`) and epoch-fenced single-flight `PUT` serialization.
- **Fix**:
  1. Built `resolveValidNovelcrafterStoryId` and `NovelcrafterSyncCoordinator` (`src/lib/features/novelcrafter/storySyncCoordinator.ts`, `draftStorage.ts`) to strictly validate `selectedConversationId` against `MODEL_IDS.NOVELCRAFTER` and auto-create a story conversation with an `autoCreatePromise` lock and `onBeforeActivate` callback before `setSelectedConversationId`.
  2. Implemented 0ms `localStorage` draft persistence with a 15-item LRU cap, 3,000ms idle background `PUT` debounce, single-flight serialized `PUT` queue with `storySwitchEpoch` fencing, and server-side optimistic concurrency (`expectedVersion` -> HTTP `409 Conflict` auto-recovery into a `[Conflict Backup]` History Card). Stored `serverVersionRef` in a `useRef` instead of calling `setStoryState` on `PUT` completion.
  3. Added `streamTargetGuard.ts` (`DirectStreamTarget` & `resolveStreamTerminationState`) to bind live streams to `{ storyId, kind, chapterId, baseContent }` and cleanly commit or rollback on user stop/error.
- **Prevention Rule**:
  - **Always validate shared store IDs (`selectedConversationId`) against the active studio's `MODEL_IDS` before making studio-specific API calls.**
  - **Never call React state setters solely to record server sync metadata (`version`/`updatedAt`) after background auto-save**; track sync versions in `useRef` so active editor inputs never re-render mid-typing.
  - **Always bind direct-to-editor SSE streams to an immutable target descriptor (`storyId` + `chapterId`)** and verify ownership before applying each token chunk.

### 2026-10-15: Novelcrafter Gemini 3+ Behavioral Refusal Manuscript Protection, Rank Model Guard & DOM Mirror Quote Scroll Positioning

- **Symptom**:
  1. Using Gemini 3 Pro (`gemini-3.1-pro-preview`) or Gemini 4 Argon (`gemini-4-argon`) in Novelcrafter Studio on a 23,000-character dark/action chapter produced a model-level behavioral refusal (`"I cannot fulfill this request..."`) which was directly appended onto the author's chapter prose and persisted to the database during `write` streaming; meanwhile, clicking a locked model in `NovelcrafterTopBar` persisted the disallowed model ID to `storyState.selectedModel`, trapping subsequent `PUT /api/novelcrafter/state` and `POST /api/novelcrafter/stream` calls in `403 Forbidden`, and rank `pro` was missing `"gemini-4-argon"` in the database `rank_configs` + Redis cache `rank_configs:all`.
  2. Clicking a Feedback card in the margin gutter (`jumpToFeedbackQuote` in `ChapterEditorWorkspace.tsx`) scrolled the document to a position below the highlighted quote instead of bringing the highlighted excerpt into view.
- **Root Cause**:
  1. `buildNovelcrafterSystemInstruction` completely replaced `DEFAULT_NOVELCRAFTER_MASTER_INSTRUCTIONS` whenever a custom `masterGemInstructions` was selected, stripping the creative fiction studio framing; `resolveStreamTerminationState` (`streamTargetGuard.ts`) unconditionally joined any non-empty streamed output (including short LLM behavioral refusal strings) onto `baseContent` and set `shouldPersistState: true`; `NovelcrafterStudioApp.tsx` passed raw `story.setSelectedModel` to `ModelSelector` without checking `isModelAllowedById`; and `streamGeminiProvider` lacked `thinkingConfig` (`ThinkingLevel.LOW`) for Gemini 3, 4-category `BLOCK_NONE` `safetySettings`, and empty-stream detection (`emittedTokenCount === 0`). Additionally, in `isModelAllowedById` (`modelAccess.ts`), reverse-matching iterated over `allowedSet` without checking if an item was a known model or alias before calling `normalizeModelForApi(item)`, causing unknown strings in `allowedSet` to coerce to `DEFAULT_MODEL`.
  2. `jumpToFeedbackQuote` estimated vertical offset via character-index linear interpolation (`ratio = range.start / totalLen; ratio * textarea.offsetHeight`), which diverges by hundreds of pixels on chapters mixing sparse dialogue and dense paragraphs, and called `textarea.focus()` + `setSelectionRange(start, end)` without `{ preventScroll: true }` or `requestAnimationFrame`, allowing Chromium's native caret scroll at `range.end` to override the container scroll.
- **Fix**:
  1. Synced `rank_configs` on Supabase so `pro` includes `"gemini-4-argon"` and verified deletion of Redis key `rank_configs:all`. Added `isResolved` to `useAllowedModels.ts`, `reconcileAllowedStoryModel` (and unknown-item guard in `isModelAllowedById`) to `modelAccess.ts`, and `useNovelcrafterModelGuard.ts` to block locked model clicks and safely reconcile disallowed persisted models. Added `<studio_context>` framing to `buildNovelcrafterSystemInstruction`, `isLikelyModelRefusalOutput` + rollback (`finalFieldContent = baseContent`, `shouldPersistState: false`, `refusalDetected: true`) to `streamTargetGuard.ts`, and `ThinkingLevel.LOW` (Gemini 3) + 4-category `BLOCK_NONE` `safetySettings` + `emittedTokenCount === 0` error detection to `novelcrafterStreamRunner.server.ts`.
  2. Created `quoteScrollPositioning.ts` (`measureCaretOffsetTop` copying 24 computed typography/layout CSS properties to an off-screen mirror `<div>` with `try ... finally` cleanup, and `computeQuoteScrollTop` targeting the upper Golden Third of the scroll container) and wrapped the measurement + `scrollTo` in a managed `requestAnimationFrame` (`scrollRafRef`) after `focus({ preventScroll: true })` and `setSelectionRange` in `ChapterEditorWorkspace.tsx`.
- **Prevention Rule**:
  - **Never append raw direct-streamed LLM output to user manuscripts without a behavioral refusal guard (`isLikelyModelRefusalOutput`) that rolls back to `baseContent` and skips DB persistence on refusal.**
  - **Never estimate vertical pixel positions in a `<textarea>` from character ratios (`index / length * height`)**; always measure via a 24-property computed-style DOM mirror node inside `requestAnimationFrame` after `focus({ preventScroll: true })` and `setSelectionRange`.
  - **Before calling `normalizeModelForApi` or `coerceStoredModel` in allowlist comparisons, always verify the candidate string is a known model ID or alias so fallback-to-default coercion cannot cause false-positive matches.**

---

## Security, Multi-Tenancy & Query Isolation

### 2026-10-01: Phase 1 Security, Admin Dashboard & Query Architecture Remediation

- **Symptom**:
  1. **SEC-01**: A user could call `deleteMessage` or message pruning APIs with an arbitrary message ID or storage path, enabling unauthorized message deletion and cross-tenant file deletion in Supabase Storage (`storage.remove([path])`).
  2. **SEC-02**: In RAG knowledge queries, `getConversationProjectId` queried conversations without checking `user_id`, and `searchKnowledge` executed vector searches without verifying whether the requesting user owned the target project, leaking documents across accounts.
  3. **SEC-03**: In image processing endpoints (`/api/describe-image`, `/api/edit-image`), external URLs supplied in payloads were fetched directly with standard `fetch()`, allowing SSRF attacks targeting internal cloud metadata (`169.254.169.254`), loopback, or private networks.
  4. **SEC-04**: In the chat tool `calculate`, mathematical expressions were evaluated via `new Function("return " + sanitized)`, which was susceptible to JavaScript sandbox escapes and code injection.
  5. **ADM-01 & ADM-02**: Admin user updates failed or produced 400 errors when sending emails instead of UUIDs (or vice versa), and admin stats reported 0 conversations/messages due to case-sensitivity mismatches and unbounded `.in()` query syntax limitations.
  6. **ADM-03**: Rank config limits allowed `NaN` and numbers exceeding Postgres `int4` max (`2147483647`), causing SQL crashes, while `daily_research_limit` was omitted from database updates.
  7. **API-01 & API-02**: Gallery endpoint `/api/gallery` loaded ALL messages of a user into RAM before filtering for images and paginating, creating unbounded memory consumption and ignoring Image Studio assets.
  8. **UI-01 & UI-02**: The Command Palette theme switcher called `setTheme("light"|"dark")`, wiping glassmorphism CSS tokens, and the Gallery image modal had an empty close button missing an icon.

- **Root Cause**:
  1. Missing user ownership validation before executing database mutations and storage removals, combined with unverified storage path prefixes (allowing directory traversal `..`).
  2. Helper functions in `ragContext.server.ts` and `knowledge.server.ts` assumed prior upstream authentication without asserting tenant isolation at the data query boundary.
  3. Lack of a dedicated SSRF defense layer validating DNS lookups, blocking private IP ranges (IPv4 & IPv6), preventing redirect hopping, and capping response stream sizes.
  4. Use of `new Function` for arithmetic parsing instead of a strict, deterministic recursive descent grammar.
  5. Discordance between Supabase Auth identities and Vikini's canonical email-based `profiles.id` (`auth.ts:98`), coupled with case-sensitive queries and unjoined PostgREST operations.
  6. Lack of integer boundary validation (`Number.isInteger` and `[0, 2147483647]`) in admin rank routes.
  7. Gallery route performed in-memory filtering rather than leveraging PostgREST inner joins and `.range()` pagination on database indexes.

- **Fix**:
  1. Built centralized `removeOwnedStoragePaths` in `storageCleanup.ts` enforcing strict `${userId}/` prefixes and rejecting path traversal (`..`). Added `userId` checks across all 4 message deletion sinks and in `conversationLoader.ts`.
  2. Enforced `.eq("user_id", userId)` in `getConversationProjectId` and added ownership verification before invoking vector embeddings and `match_project_knowledge` RPC.
  3. Created `ssrfGuard.server.ts` using Node.js `dns.promises.lookup`, `net.BlockList` covering all private/loopback/cloud-metadata ranges, manual redirect validation (max 3 hops), a unified 10s deadline, and 10MB streaming caps with immediate `body.cancel()`.
  4. Implemented `mathParser.ts` (safe recursive descent parser) supporting `+,-,*,/,%,^,**`, correct unary minus precedence (`-2^2 = -4`), exponential limits `[-50, 50]`, and allowlisted Math functions without any dynamic code evaluation.
  5. Updated `/api/admin/users` to look up profiles by ID then by canonical email, updating the verified `targetProfile.id` and bumping auth versions with lowercased email. Rewrote `/api/admin/stats` to count messages via `conversations!inner(user_id)`.
  6. Enforced `int4` limits `[0, 2147483647]` and integer checks on all rank config numeric inputs, including `daily_research_limit`.
  7. Refactored `/api/gallery` into a single PostgREST join `messages` with `conversations!inner(user_id, model)`, filtering out user templates, including Image Studio, and applying `.range(offset, offset + limit)` at the database level.
  8. Hooked `switchTheme` in CommandPalette to `useTheme:toggleTheme()`, and added the `<X />` icon, focus ring, and `aria-label` to GalleryView modal close button.

- **Prevention Rule**:
  - **Always validate user ownership and storage prefixes (`${userId}/`) at the data layer** before any deletion or mutation. Never trust client IDs or paths.
  - **Never use `new Function` or `eval` for user-supplied expressions.** Always use a deterministic tokenizer and AST/recursive descent parser.
  - **Any server-side HTTP fetch of external URLs must pass through `fetchSafeImage` / SSRF Guard**, strictly forbidding RFC 1918, loopback, link-local, and cloud metadata IPs at both hostname and resolved IP stages.
  - **Always filter and paginate at the database level (`.range()`)** using inner joins rather than fetching large datasets into Node.js application memory.

### 2026-10-08: Audit Remediation Phase 2 -- Reasoning Separation, SSE Protocol, RAG Multipart & Storage Traversal

- **Symptom**:
  1. **Reasoning Stream Coupling & Leak**: Model reasoning tokens (`<think>` or thought chunks) were coupled with answer tokens or exposed as unencrypted raw text in CSDL, breaking copy/paste and leaking confidential thinking in exports. Empty answers when models exhausted tokens during thinking returned 502 error without explanation.
  2. **OpenAI Vision Format & Thinking Pollution**: In history, assistant image messages formatted with `image_url` violated OpenAI vision specs causing API rejections, and raw `<think>` tags in history polluted subsequent model context.
  3. **RAG Knowledge Base Upload Limits**: Uploading documents as base64 in JSON caused payload inflation, memory spikes, and failed on large PDFs. Search similarity threshold of 0.7 was too strict for cross-lingual Vietnamese RAG documents.
  4. **Quota Race Condition & Rollback**: Batch image generation allowed parallel requests to bypass daily quotas, failed closed completely in dev environments without Redis, and failed to rollback claimed quotas when external image providers threw errors.
  5. **Image Edit Heavy Payload & Traversal**: Multi-turn image editing transmitted megabytes of base64 data back and forth between client and server, risking payload overflow and opening path traversal vulnerabilities (`%2e%2e`, `\`, cross-user image references).

- **Root Cause**:
  1. Lack of dedicated named SSE event for thinking chunks (`event: thinking`), coupled with lack of encryption at rest for `meta.reasoning` in Postgres JSONB.
  2. OpenAI vision specification only allows `image_url` in user roles; assistant roles only accept string content.
  3. JSON payload parsing in Next.js route handlers hits strict body limits; base64 increases size by 33%.
  4. Quota checking via separate read-then-increment operations suffered from race conditions under concurrent requests.
  5. Multi-turn edit UI repeatedly serialized base64 canvas state instead of referencing persisted Supabase Storage paths.

- **Fix**:
  1. Standardized SSE named event `event: thinking\ndata: {"type":"thinking","content":"..."}\n\n` across all 4 stream providers. Implemented AES-GCM data-at-rest encryption for `meta.reasoning` in `messages.ts`.
  2. Implemented `normalizeOpenAIMessages` in `openai-stream.ts` restricting `image_url` to user turns and stripping `<think>` tags via `stripThinkTags`.
  3. Added multipart FormData upload with 4.5MB ceiling in `/api/projects/[id]/knowledge`, 400k character text extraction cap, and adjusted vector threshold to 0.5.
  4. Built atomic `tryClaimBatchGenSlot` in `batchGenQuota.ts` with Redis INCR-check-DECR rollback and in-memory development fallback. Added fail-closed Gatekeeper checks across all image generation/editing endpoints.
  5. Built `storageValidation.ts` rejecting traversal patterns (`%2e%2e`, `%`, `\`, control chars) and verifying storagePath ownership against user's message records. Switched `/api/edit-image-multi` to lean payloads without base64.

- **Prevention Rule**:
  - **Always stream AI thinking through a dedicated named event (`event: thinking`)** distinct from content tokens.
  - **Always encrypt sensitive metadata at rest (`meta.reasoning`)** using authenticated AES-GCM before saving to PostgreSQL.
  - **For multi-turn media workflows, never pass raw base64 through the client repeatedly.** Persist to secure storage immediately and pass verified, authorized storage paths.
  - **Always enforce fail-closed Gatekeeper checks (status & rank)** before initiating expensive AI vision or generation tasks.

### 2026-10-11: IPv6 Bracketed Literal Parsing in SSRF Guard on Linux CI

- **Symptom**: `src/lib/core/ssrfGuard.server.test.ts` failed in GitHub Actions Linux runner with `AssertionError: expected [Function] to throw error including 'Access to private or restricted network addresses is forbidden' but got 'Could not resolve host: [::1]'`. The same test passed locally on Windows.
- **Root Cause**: In WHATWG URL parsing, `new URL("http://[::1]/status").hostname` preserves brackets (`"[::1]"`). Node.js `net.isIP("[::1]")` returns 0 (false) because it only expects unbracketed IP strings. Consequently, bracketed IPv6 hostnames fell through to `dns.promises.lookup("[::1]")`. On Windows, WinSock `getaddrinfo` strips brackets and resolves `[::1]` to `::1`, so it passed locally. On Linux (glibc `getaddrinfo` in GitHub Actions CI), `[::1]` is treated as an invalid domain name, throwing `EAI_NONAME` / `ENOTFOUND` and resulting in `"Could not resolve host: [::1]"`.
- **Fix**: Updated `isIpRestricted` and `validateSafeUrl` in `src/lib/core/ssrfGuard.server.ts` to unbracket IPv6 hostnames (`hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname`) before calling `net.isIP()`. This directly catches restricted IPv6 literals (such as `::1`, `fe80::`, `::ffff:`) at the direct IP check stage without attempting a DNS lookup. Added test coverage for bracketed IPv6 addresses in `src/lib/core/ssrfGuard.server.test.ts`.
- **Prevention Rule**: **Always strip brackets from IPv6 hostnames obtained from `new URL().hostname` before passing them to `net.isIP()` or IP validation libraries.** Never rely on OS-specific `getaddrinfo` behavior for IPv6 literal hostnames.

### 2026-10-16: Novelcrafter Comprehensive Audit -- Field-Level Schema Coercion, Serverless Stream Quota Reservation & Foldable Responsive Layout

- **Symptom**:
  1. **Whole-Story Reset on Single Field Overflow (`NC-01`)**: When a single chapter or Story Bible field slightly exceeded its Zod `.max(...)` limit, `NovelcrafterStoryStateSchema.safeParse` failed and `parseStoryStateOrDefault` fell back to `createDefaultStoryState`, wiping the user's entire manuscript on load.
  2. **Destructive Overwrite on Empty Load Race (`NC-08`)**: If an uninitialized or fallback state triggered an auto-save over an existing multi-chapter story, `PUT /api/novelcrafter/state` could overwrite a large story with a blank template.
  3. **Daily Quota Deduction Before First Model Token (`NC-06`)**: `POST /api/novelcrafter/stream` deducted the user's daily message quota before calling the upstream AI provider; if the provider threw a pre-stream error (429/503), the user lost quota without receiving output, while concurrent stream requests could race past the daily limit.
  4. **History Cards Lacked Expand/Collapse & Model Provenance (`NC-12`, `NC-13`)**: Long AI outputs in the right History pane were either clipped with an internal nested scrollbar or lacked a clear expand/collapse toggle pushing sibling cards down, and cards did not display a model badge or OpenRouter fallback route.
  5. **Cramped 3-Pane Layout on Mobile & Foldable Displays (`NC-R01`–`NC-R07`)**: Fixed sidebars (`w-56` left + `w-80` right + `w-80` feedback gutter) left insufficient horizontal width for the prose editor on phones, Galaxy Z Fold cover screens (`344–412px`), and foldable inner screens (`640–1179px`).

- **Root Cause**:
  1. Relying on top-level `Schema.safeParse` fallback to an empty default object instead of coercing and truncating individual fields prior to validation.
  2. Lack of a server-side character-count shrinkage guard comparing existing vs. incoming story content before persisting.
  3. Eager quota increment at route entry instead of an atomic Redis in-flight reservation (`INCR`/`DECR` with TTL) paired with lazy `onFirstModelOutput` commit.
  4. Absence of `resolveModelDisplayInfo` badge rendering and document-flow collapsible height (`max-h-[180px]` -> `max-h-none`) in `NovelcrafterHistoryCardItem`.
  5. Hardcoded desktop flex panes instead of a viewport-tier calculator (`resolveStudioLayout`) that switches sidebars and feedback gutters into accessible Radix Dialog drawers (`Sheet`) on `<1180px` viewports.

- **Fix**:
  1. Implemented `coerceStoryStateToLimits` (`stateLimits.ts`) to sanitize and clamp individual fields and append `CARD_TRUNCATION_NOTICE` to oversized history cards without resetting the story, plus `stripCardTruncationNotice` before inserting into prose.
  2. Added `DESTRUCTIVE_SAVE_REJECTED` (`409`) in `storyPersistence.server.ts` whenever an existing story with `>= 500` chars is overwritten by `< 20%` of its content without `allowDestructive: true`, backed by `DestructiveSaveConfirmModal.tsx` and CAS `.eq("meta->>version", String(currentVersion))`.
  3. Built `reserveNovelcrafterStreamQuota` (`streamQuotaGuard.server.ts`) using Upstash Redis `INCR`/`DECR` in-flight tracking and committing daily usage only on `onFirstModelOutput`.
  4. Created `NovelcrafterCardMetaBadges.tsx` and `NovelcrafterHistoryCardItem.tsx` displaying provider-colored model badges (with `routedVia` tooltip and non-normal `finishReason` warning badge) and a full-width `[Đọc toàn bộ / Thu gọn]` button (`aria-expanded`, `aria-controls`) that expands cards in normal flex flow and pushes lower cards down.
  5. Built `studioLayout.ts`, `useStudioLayout.ts`, `SheetSubToolbar.tsx`, `ChapterEmptyStateActions.tsx`, and `StoryBibleStructuredCards.tsx` delivering full Sudowrite UX parity and responsive drawers across Mobile, Galaxy Z Fold 8 cover/inner displays, iPhone Fold, and Desktop.

- **Prevention Rule**:
  - **Never fall back to an empty default document when a persisted user document fails schema validation.** Always run field-level coercion/clamping first and block unconfirmed destructive shrinkage (`< 20%` of `>= 500` chars) with HTTP `409`.
  - **For streaming AI endpoints, reserve in-flight concurrency atomically (`INCR`/`DECR`) and only commit daily usage upon the first emitted model token (`onFirstModelOutput`).**
  - **In multi-pane studio layouts, always compute pane modes (`docked` vs. `sheet` / `bottom-sheet`) from viewport width so the primary editor canvas never drops below `300px` on mobile/foldable cover screens or `460px` on foldable inner screens.**

### 2026-10-17: Novelcrafter Phase 1 & 2 Audit -- Pending-Story Stream Promotion, Corrupted Decryption Load-Lock & Incremental Feedback Stream Merging

- **Symptom**:
  1. **Self-Aborted First Stream on Unsaved Story**: Triggering an AI tool on a brand-new draft (`selectedConversationId: null`) caused `ensureStoryConversation()` to update `selectedConversationId` to `newStoryId`, which immediately triggered the `useEffect([selectedConversationId])` cleanup in `useNovelcrafterStream.ts` and `useDirectStreamBridge.ts`, aborting the in-flight stream and leaving `isStreaming` stuck if `registry.reset()` cleared the run before `finally`.
  2. **Silent Data Loss Risk on Decryption Failure**: In `getStoryState`, a failed `decryptText` call caught the error and returned `createDefaultStoryState()` with HTTP `200`, risking client state pollution or accidental overwrite of an unreadable remote payload.
  3. **Feedback Cards Wiped During Live Streaming**: `useDirectStreamBridge` overwrote `chapter.feedbackItems` on every `requestAnimationFrame` tick with `parseFeedbackItems(streamedText)` from an empty base, wiping previously `resolved` cards and `open` cards with user replies.
  4. **Premature Quota Commit on Thinking Chunks & Redis Sliding TTL**: `emitModelOutput` triggered `onFirstModelOutput()` on `"thinking"` chunks even when zero prose tokens were generated, and `streamQuotaGuard.server.ts` lacked `NX` TTL refresh on `inFlight > 1` and atomic `DECR`+`DEL` cleanup.

- **Root Cause**:
  1. Conflating conversation-switch teardown with the `null -> newStoryId` promotion transition of an active pending run, and sharing a single effect for `[selectedConversationId]` change and component unmount.
  2. Treating decryption/parse corruption in `storyPersistence.server.ts` as an empty new story instead of throwing a dedicated `500 STORY_STATE_CORRUPTED` error and locking client autosave until explicit user recovery.
  3. Re-parsing cumulative feedback XML without snapshotting `feedbackBaseItemsRef` at stream start and merging via a mode-aware pure helper (`isReplyMode`).
  4. Calling `onFirstModelOutput` unconditionally on any chunk type in `emitModelOutput` and issuing separate non-atomic Redis commands on release.

- **Fix**:
  1. Extracted `shouldAbortStreamOnConversationChange` in `streamRunRegistry.ts`, created `AbortController` + `setIsStreaming(true)` before `await ensureStoryConversation()` with `isPromotingStoryRef` and `try/catch/finally` protection, separated the unmount effect, and synchronized `selectedConversationId: story.validStoryId` in `NovelcrafterStudioApp.tsx`.
  2. Changed `getStoryState` to throw `AppError("Story state is unreadable", 500, "STORY_STATE_CORRUPTED")`, added client load-lock isolation (`resolveStoryLoadFailureState`, `shouldBlockAutosaveForStory`, `resolveLoadLockRecoveryAction`, `shouldApplyLoadLockRetryResult`, `isLoadLocked`), enforced `409 DESTRUCTIVE_SAVE_REJECTED` (`reason: "corrupted_remote"`) on unconfirmed saves over corrupted rows, and preserved the original corrupted ciphertext in a separate `messages` row (`meta.novelcrafterType = "story_state_corrupted_backup"`) before overwriting.
  3. Added `mergeStreamedFeedbackItems` in `feedbackParser.ts` and snapshotted `feedbackBaseItemsRef` on stream start in `useDirectStreamBridge.ts`.
  4. Restricted `onFirstModelOutput()` to `type === "token"`, applied `sanitizeError(err, true)` on SSE errors, used `redis.expire(key, INFLIGHT_TTL_SECONDS, "NX")` when `inFlight > 1`, and used atomic Lua `DECR_AND_CLEANUP_LUA` via `redis.eval`.

- **Prevention Rule**:
  - **When a hook promotes a local draft from `null` to a newly created entity ID during an async operation, always guard `[entityId]` effects with an explicit promotion predicate (`prevId === null && (isPromoting || activeTargetId === nextId)`) and separate unmount cleanup into its own `useEffect(..., [])`.**
  - **Never return a blank default state with HTTP 200 when decrypting persisted user data fails.** Throw a typed `500` error (`STORY_STATE_CORRUPTED`), lock client autosave/editing for that entity, verify entity ownership after any async recovery check, and archive the raw ciphertext into a dedicated backup record before allowing a confirmed overwrite.

### 2026-10-24: Novelcrafter Prompt XML Escaping Boundaries, Strata Local Routing, SSE Cutoff Handling & Chat `thoughtSignatures` Preservation

- **Symptom**:
  1. **XML Prompt Injection & Entity Corruption Risk (B3)**: Only `story_so_far` and Codex `aliases` were escaped with `escapeXmlPromptText`; user prose, scenes, selected text, custom instructions, and Story Bible fields were interpolated raw into XML tags. Conversely, escaping `aliases` inside `storyBibleSerializer.ts` risked leaking `&amp;` / `&lt;` HTML entities into `.md`/`.txt` exports (`manuscriptExporter.ts`), and `<quote>` blocks emitted by the model in Feedback mode could contain XML entities that failed `findQuoteRangeInText`.
  2. **Rough Draft Missing Synopsis/Outline & Empty Chapter Write Missing Continuity (B1, B2)**: `featureDirectives.ts` instructed `writeMode: "first_draft_rough"` to rely on Synopsis and Outline in `<story_bible>`, but `selectStoryBibleDependencies` and `pruneStoryBibleForStream` omitted them; writing a new empty chapter (`feature === "write" && !chapterProse?.trim()`) omitted `<previous_chapter_continuity>`.
  3. **Strata Local Model Falling Through to OpenRouter in Novelcrafter (B5)**: `novelcrafterStreamRunner.server.ts` lacked a `providerId === "local"` branch, sending `strata-local` to `getOpenRouterClient()`.
  4. **Feedback Reply 400 Validation Error & Silent SSE Cutoff (B6, B7)**: Combining `item.comment` (up to 10,000 chars) + `replyText` (up to 2,000 chars) into `customInstruction` exceeded the 5,000-char limit in `NovelcrafterStreamRequestSchema`. When an SSE stream closed without `event: done` (e.g., `maxDuration = 300`), the client marked the run `completed` with `finishReason = undefined` and no warning.
  5. **Chat `thoughtSignatures` Stripped in `contextBuilder.ts` (B8)**: `messages.meta.thoughtSignatures` was persisted in PostgreSQL, but `buildMessageContext` in `src/app/api/chat-stream/contextBuilder.ts` constructed `{ role: msg.role, content: msg.content }` before calling `mapMessages`, dropping previous turns' `thoughtSignatures` for Gemini 3/4.

- **Root Cause**:
  1. Applying XML escaping piecemeal inside a shared data serializer (`storyBibleSerializer.ts`) instead of uniformly at the XML prompt assembly boundary (`promptBuilder.ts`, `featureDirectives.ts`) paired with entity decoding at the XML response parser boundary (`feedbackParser.ts`).
  2. Missing `writeMode` parameter in `selectStoryBibleDependencies` / `pruneStoryBibleForStream` and overly narrow `includeContinuity` condition in `promptBuilder.ts`.
  3. Shared `ModelSelector` exposed `providerId: "local"` in Novelcrafter without corresponding provider dispatch and pre-quota admission check in `/api/novelcrafter/stream`.
  4. Schema limit (`5,000` chars) was sized only for manual single-field custom instructions rather than composite reply instructions (`comment + reply`), and SSE loop termination assumed normal stream close implied a completed generation.
  5. `contextBuilder.ts` projected database rows down to `{ role, content }` without forwarding provider-required metadata (`thoughtSignatures` / legacy `thoughtSignature`) expected by downstream `mapMessages` (`thought-signatures.ts`).

- **Fix**:
  1. Kept `serializeStoryBibleWithStructuredCards` raw for exports, applied `escapeXmlPromptText` once at every XML tag interpolation point in `promptBuilder.ts` (`xmlNode`) and `featureDirectives.ts` (after slicing context/tail windows), added conditional `XML_ESCAPE_NOTICE`, and decoded entities via `unescapeXmlPromptText` in `parseFeedbackItems`. Removed `<studio_context>` (`NOVELCRAFTER_STUDIO_CONTEXT_BLOCK`) from system instructions (B4).
  2. Passed `writeMode` to `selectStoryBibleDependencies` and `pruneStoryBibleForStream` so `first_draft_rough` includes `synopsis` (with `braindump` fallback) and `outline`, and enabled `<previous_chapter_continuity>` when `feature === "write" && !chapterProse?.trim()`.
  3. Created `novelcrafterStrataProvider.server.ts` (`streamStrataProvider` with FIFO queue slot release in `finally`, `fitStrataPrompt`, creative sampling, and `StrataOfflineError` mapping), wired `providerId === "local"` in `novelcrafterStreamRunner.server.ts`, and added `getStrataAdmission()` before quota reservation in `src/app/api/novelcrafter/stream/route.ts`.
  4. Raised `MAX_CUSTOM_INSTRUCTION_CHARS` to `15_000`, added `buildFeedbackReplyInstruction` clamping comment + reply, added `maxLength={FIELD_MAX_LENGTHS.feedbackReply}` in `ChapterFeedbackGutter.tsx`, and added `readNovelcrafterSseStream` + `resolveStreamCloseOutcome` (`finishReason: "length"`, `closedWithoutDone: true`) with bilingual warning toast `novelcrafterStreamCutoffWarning`.
  5. Added `extractThoughtSignatures(meta)` in `contextBuilder.ts` and typed `ContextMessage` in `chatStreamHelpers.ts` so assistant `thoughtSignatures` / `thoughtSignature` flow into `mapMessages`.

- **Prevention Rule**:
  - **Always escape format-specific delimiters (such as XML `<`, `>`, `&`) at the final prompt assembly boundary—never inside shared serializers that also feed file exporters—and always slice character budgets before escaping so entity sequences are never split mid-token.**
  - **When building message context from database rows (`contextBuilder.ts`), never strip provider-required turn metadata (`thoughtSignatures`) before passing messages to provider mappers (`mapMessages`), and always validate/narrow untrusted JSONB fields before forwarding.**
  - **Whenever a shared UI selector (`ModelSelector`) exposes a new `providerId`, audit every stream runner and API route that consumes that selector (`chatStreamCore` and `novelcrafterStreamRunner`) to ensure provider parity.**

### 2026-10-24: Agent Harness Security Audit -- PowerShell Subexpression Bypass in `\S+` Allowlists & Prettier Table Padding in `always_on` Rules

- **Symptom**:
  1. **Command Allowlist Bypass (`P0-1`)**: Commands such as `git status (Remove-Item -Recurse src)` and `git diff <(cat .env)` were granted `decision: "allow"` by `code-freeze-guard.js` because `READ_ONLY_COMMANDS` used `(?: \S+)*` and `SHELL_ESCAPE_HATCHES` only blacklisted `[;|&`]|\$\(|>>?|\btee\b`, missing PowerShell grouping `(...)`, array subexpressions `@(...)`, scriptblocks `{...}`, Bash process substitution `<(...)`, and Unicode smart quotes.
  2. **Governance Character Budget Failure (`P0-4` / `TC-08`)**: `npx vitest run .agents/scripts/code-freeze-guard.test.ts` failed at `TC-08` (`expected 19434 to be less than 18000`) because the combined character count of `00-core.md`, `02-quality.md`, and `05-plan-review.md` exceeded the 18,000-character `always_on` budget.

- **Root Cause**:
  1. Relying on character blacklists and greedy `\S+` regexes for shell command validation instead of tokenizing arguments and validating each token against a strict positive character whitelist (`SAFE_TOKEN`).
  2. Using multi-column Markdown tables (especially with sparse or empty third columns) inside `always_on` rule files (`02-quality.md`), which `lint-staged` (`prettier --write` on `*.md`) automatically pads with whitespace on every commit, inflating line lengths to ~170 characters per row.

- **Fix**:
  1. Extracted `command-policy.js` with `tokenizeSegment`, `isSafeUnquotedToken`, and per-command validators (`validateGitArgs`, `validateVitestArgs`, `validateRunClaudeArgs`) that reject all unquoted shell metacharacters, smart quotes, `.env*` secret paths/globs (`isEnvSecretPath`), and `git --no-index`. Also added `plan-scope.js` (`P1-7`) to restrict approved plan writes to `[NEW]`/`[MODIFY]`/`[DELETE]` declared files and `PROTECTED_INFRA_FILES` (`P0-3`) for harness/build configs.
  2. Converted the Markdown tables in `02-quality.md` into compact bullet lists (`- **<Domain>**: <files> → <skill>`), reducing the `always_on` character total from `19,434` to `< 15,000` characters while preserving all 15 mandatory M5 items.

- **Prevention Rule**:
  - **Never validate shell command arguments with `\S+` plus a character blacklist.** Always tokenize commands and enforce a strict per-token positive character whitelist (`SAFE_TOKEN`), allowing quotes only in explicitly designated parameter slots.
  - **Never use multi-column Markdown tables with sparse/empty cells in `always_on` governance rule files (`.agents/rules/*.md`).** Use bullet lists instead so `prettier --write` does not pad rows and breach the `< 18,000` character budget.

### 2026-10-25: Unconditional `fs.readFileSync` on Gitignored Local Config (`.claude/settings.local.json`) Breaks Clean CI Checkouts & GitHub Actions Node 20 Runtime Deprecation

- **Symptom**:
  1. **CI Unit Test Failure (`ENOENT`)**: `npm run test:run` failed in GitHub Actions Linux runner at `.agents/scripts/code-freeze-guard.test.ts:1925:32` (`TC-H & TC-I: Claude Code surface (.claude/settings.json, CLAUDE.md, .claude/skills/)`) with `Error: ENOENT: no such file or directory, open '/home/runner/work/vikini/vikini/.claude/settings.local.json'`, even though the test passed locally.
  2. **GitHub Actions Node 20 Deprecation Warning**: CI emitted `"Node.js 20 is deprecated. The following actions target Node.js 20 but are being forced to run on Node.js 24: actions/checkout@v4, actions/setup-node@v4"` despite `package.json` (`engines.node: "24.x"`) and `.nvmrc` (`24`) already targeting Node.js 24.
- **Root Cause**:
  1. `.claude/settings.local.json` is an optional per-developer local overrides file ignored by Git (`.gitignore` line 55: `.claude/settings.local.json`). On a developer machine where the file exists, `fs.readFileSync(path.join(REPO_ROOT, ".claude", "settings.local.json"), "utf8")` succeeded; on a clean CI checkout where gitignored files are absent, `fs.readFileSync` threw `ENOENT`.
  2. GitHub Actions steps (`actions/checkout@v4`, `actions/setup-node@v4`) declare their own internal JavaScript action runtime (`runs.using: node20` in `v4` vs `runs.using: node24` in `v5`), which is independent of the project Node version configured via `setup-node`.
- **Fix**:
  1. Replaced direct `fs.readFileSync` on `.claude/settings.local.json` in `.agents/scripts/code-freeze-guard.test.ts` with an inline `readOptionalText(filePath)` helper (`fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : ""`), added an explicit assertion verifying the missing-file branch returns `""`, and preserved all 5 negative security assertions (`not.toContain(banned)`).
  2. Upgraded `.github/workflows/ci.yml` from `actions/checkout@v4` and `actions/setup-node@v4` to `@v5` (`runs.using: node24`) and switched `node-version: 24` to `node-version-file: .nvmrc`.
- **Prevention Rule**:
  - **Never call `fs.readFileSync` unconditionally in tests on files listed in `.gitignore` (such as `.claude/settings.local.json` or `.env.local`).** Always check `fs.existsSync` first when asserting optional local-only configuration invariants so tests pass on both developer workstations and clean CI checkouts.
  - **When upgrading the repository Node.js major version in `.nvmrc` and `package.json`, simultaneously upgrade GitHub Actions (`actions/checkout`, `actions/setup-node`) to the major version whose `action.yml` targets the matching `node<N>` runtime and bind `node-version-file: .nvmrc`.**

### 2026-10-25: `overflow-x-auto` Toolbar Containers Clip Non-Portaled `position: absolute` Dropdowns (`ModelSelector`)

- **Symptom**: Clicking the model selector button (`DEEPSEEK V4.1 FLASH ⌄`) in `NovelcrafterTopBar` (and `ChatControls`) rotated the chevron icon (`isOpen = true`) but the model selection dropdown did not appear on screen.
- **Root Cause**: Adding `overflow-x-auto` to horizontal toolbar wrappers (`NovelcrafterTopBar.tsx` and `ChatControls.tsx`) caused the browser to compute `overflow-y: auto` per CSS Overflow Module Level 3, turning the 36px-high toolbar row into a vertical scroll/clipping container. Unlike `GemQuickSwitch`, `PersonaQuickSwitch`, `ThinkingLevelSelector`, and `LocalSamplingSettings` (which render via Radix `PopoverPrimitive.Portal` / `DropdownMenuPrimitive.Portal` at `document.body`), `ModelSelector.tsx` rendered an inline `<Card className="absolute top-full mt-2 ...">` inside the toolbar DOM subtree, which was 100% clipped outside the 36px toolbar box.
- **Fix**: Wrapped `ModelSelector.tsx` in Radix `<Popover open={isOpen} onOpenChange={setIsOpen}>`, `<PopoverTrigger asChild>`, and `<PopoverContent side={expandDown ? "bottom" : "top"} align="start" sideOffset={8}>` (which portals into `document.body` at `z-(--z-popover)`), and scoped horizontal scroll on `NovelcrafterTopBar.tsx` (`sm:overflow-visible`) and `ChatControls.tsx` (`md:overflow-visible`).
- **Prevention Rule**: **Never render floating menus, popovers, or dropdowns as non-portaled `position: absolute` children inside toolbars or headers that may use `overflow-x-auto`, `overflow-hidden`, or `backdrop-blur-*`.** Always render floating menus through a `document.body` Portal (`@/components/ui/popover` or `@/components/ui/dropdown-menu`).

### 2026-10-26: Circular ES Module Import Between UI Component (`ChapterAiToolbar`) and Shared Label Dictionary (`promptStudioLabels`) Causes TDZ `ReferenceError` During `next build` Prerender

- **Symptom**: `next build` on Vercel failed when prerendering `/novelcrafter` with `ReferenceError: Cannot access 'H' before initialization at module evaluation (src/app/features/novelcrafter/components/prompt-studio/promptStudioLabels.ts:40:29) <- PromptSourceTooltip.tsx:23:1 <- NovelcrafterStudioApp.tsx:35:1`.
- **Root Cause**: `promptStudioLabels.ts` imported `{ BRAINSTORM_LABELS, FEEDBACK_MODE_LABELS } from "../ChapterAiToolbar"`. When `ChapterAiToolbar.tsx` was later updated to import `PromptSourceTooltip.tsx` (which imports `promptStudioLabels.ts`), it created a 3-node circular ES module cycle (`ChapterAiToolbar.tsx` → `PromptSourceTooltip.tsx` → `promptStudioLabels.ts` → `ChapterAiToolbar.tsx`). Because `/novelcrafter` evaluates `ChapterAiToolbar.tsx` first, its top-level `import` statements executed before `export const FEEDBACK_MODE_LABELS = ...` was initialized, leaving `FEEDBACK_MODE_LABELS` in the Temporal Dead Zone (`TDZ`).
- **Fix**: Removed the runtime import `from "../ChapterAiToolbar"` in `promptStudioLabels.ts` and declared the `TranslationKey` string literals directly, making `promptStudioLabels.ts` a pure leaf dictionary module with zero runtime imports, and added a regression test in `PromptSourceTooltip.test.tsx` importing `ChapterAiToolbar` first.
- **Prevention Rule**: **Shared label/constant dictionaries (`*Labels.ts`, `*Config.ts`) MUST be pure leaf modules with zero runtime imports from React UI components (`*.tsx`).** Never import constants out of a UI component file into a shared dictionary module that may later be imported back by that component's children.

### 2026-10-26: Stale Feedback Excerpt Locator Banner After Resolving/Closing Feedback & Missing `item.suggestion` Fallback in `scrollToFeedback`

- **Symptom**: After accepting (`✓`) or resolving a feedback item (so `Open 0` was shown and the Feedback Gutter was closed), the orange Feedback Excerpt Locator banner (`[CATEGORY] "quote..." Jump to quoted passage in chapter`) remained visible above the manuscript. Clicking it did nothing except show the toast `"Quote modified in editor"`.
- **Root Cause**:
  1. `ChapterEditorWorkspace.tsx` rendered the Excerpt Locator banner whenever `controller.activeFeedbackItem && controller.activeFeedbackItem.quote` was truthy, without checking whether `feedbackPane.isOpen` was true or whether `activeFeedbackItem.status === "open"`.
  2. When a feedback suggestion is accepted (`✓`), `applyFeedbackSuggestionToText` replaces `item.quote` in the chapter text with `item.suggestion` and sets `item.status = "resolved"`. Because `buildFeedbackDecorations` only renders `<mark data-feedback-id>` for `status === "open"`, `scrollToFeedback` in `ChapterManuscriptEditor.tsx` failed on `!markEl` and did not fall back to locating `item.suggestion` in the chapter text.
- **Fix**: Guarded the Excerpt Locator banner in `ChapterEditorWorkspace.tsx` with `feedbackPane.isOpen && controller.activeFeedbackItem?.status === "open"`, and updated `scrollToFeedback` in `ChapterManuscriptEditor.tsx` to fall back to `findQuoteRangeInText(content, item.quote) || findQuoteRangeInText(content, item.suggestion)` when `<mark data-feedback-id>` is absent.
- **Prevention Rule**: **UI banners or locators bound to an active item ID (`activeFeedbackId`) must always filter by the item's live lifecycle state (`status === "open"`) and parent pane visibility (`feedbackPane.isOpen`), and jump-to-quote handlers must fall back to `item.suggestion` for accepted/resolved items.**

### 2026-10-27: `lint-staged` Prettier Table Padding Inside Fenced ` ```markdown ` Blocks Inflates `.agents/agents/reviewer/agent.md` Beyond `< 7,500` Character Limit at Commit Time

- **Symptom**: `npm run verify` passed locally before committing (`reviewer/agent.md` was `7,462` characters), but GitHub Actions CI failed on `.agents/scripts/code-freeze-guard.test.ts:1538` with `AssertionError: expected 7717 to be less than 7500`.
- **Root Cause**: `reviewer/agent.md` contained an unformatted Markdown table template inside a fenced ` ```markdown ` code block (`#### Critic Findings` in `## 10. Output Template`) and was trimmed with only 38 characters of headroom (`7,462 < 7,500`). During `git commit`, Husky `pre-commit` ran `lint-staged` (`prettier --write`), which formats nested Markdown tables and inserts blank lines after `####` headings inside ` ```markdown ` blocks, adding 255 characters (`7,462` → `7,717`) after pre-commit verification had already been run manually.
- **Fix**: Compacted the table headers inside `## 10. Output Template` of `.agents/agents/reviewer/agent.md` in Prettier's canonical format and verified with `npx prettier --check .agents/agents/reviewer/agent.md` so `prettier --write` is a no-op (`7,358 < 7,500` characters).
- **Prevention Rule**: **Whenever editing governance Markdown files subject to character-budget tests (`.agents/rules/*.md`, `.agents/agents/*/agent.md`), always run `npx prettier --check <file>` (or format with Prettier first) BEFORE running `code-freeze-guard.test.ts` and `verify-docs.mjs`, and keep compact column headers in any ` ```markdown ` template tables so `lint-staged` never inflates character counts at commit time.**

### 2026-11-03: `lint-staged` Prettier Collapsing Multi-Line Imports Shifts Line Numbers Checked by `code-freeze-guard.test.ts` (`TC-G4 & TC-G5`)

- **Symptom**: `.agents/scripts/code-freeze-guard.test.ts` passed locally before `git commit`, but GitHub Actions CI failed on `.agents/scripts/code-freeze-guard.test.ts:1872` (`TC-G4 & TC-G5`) with `AssertionError: src/app/api/describe-image/route.ts:18 line 18: expected '  imageUrl: z.string().min(1, "Image URL is required"),' to contain 'maxDuration'`.
- **Root Cause**: `TC-G4 & TC-G5` parses `src/app/api/describe-image/route.ts:18` from `.agents/skills/streaming-patterns/SKILL.md` / `.agents/agents/reviewer/mental-simulation.md` and asserts that line 18 of `route.ts` contains `"maxDuration"`. Before committing, `route.ts` had a manually wrapped 4-line import (`import {\n  buildMinimalThinkingConfig,\n  extractGeminiResponseText,\n} from "@/lib/core/geminiSdkHelpers";`) that placed `export const maxDuration = 30;` on line 18. During `git commit`, `lint-staged` ran `prettier --write`, collapsing the 99-character import into 1 line (`<= 100` `printWidth`) and shifting `export const maxDuration = 30;` up to line 15.
- **Fix**: Formatted the import on a single Prettier-canonical line and added a 2-line single-line `//` comment header above `export const maxDuration = 30;` in `src/app/api/describe-image/route.ts` so `export const maxDuration = 30;` sits deterministically on line 18 both before and after `prettier --write`.
- **Prevention Rule**: **Whenever editing a source file whose exact line numbers are pinned by governance or plan tests (`code-freeze-guard.test.ts` `TC-G4 & TC-G5`), write imports in Prettier's canonical single/multi-line width (`printWidth: 100`) before running tests so `lint-staged` (`prettier --write`) never shifts line numbers at commit time.**

### 2026-11-11: Phase 6E Audit Bug Fixes -- Popover Empty-List Infinite Fetch Loop, Malformed Knowledge Array Crash (`M7`), Pre-Paint `<html lang>` Sync (`M6`) & Draft-Safe `exhaustive-deps`

- **Symptom**:
  1. **`PersonaQuickSwitch` Infinite Fetch & Toast Loop**: Opening the Persona popover when the user had `0` personas or when `/api/personas` returned `500` fired continuous `/api/personas` requests and repeated `toast.error` notifications.
  2. **Project Detail Page Crash (`M7`)**: Navigating to `/projects/[id]` when `/api/projects/[id]/knowledge` returned `{ success: true, data: {} }` (omitting `documents`) crashed the entire page with `TypeError: Cannot read properties of undefined (reading 'length')` inside `KnowledgePanel.tsx`, and the **New Chat** button rendered invisible due to dead shadcn classes `bg-primary text-primary-foreground`.
  3. **Screen Reader Wrong-Voice Flash (`M6`)**: `<html lang="en">` was hardcoded in `src/app/layout.tsx` until `LanguageUpdater` hydrated on the client, and the root skip-link rendered hardcoded English `"Skip to main content"` while colliding with workspace skip-links on `/` and `/novelcrafter`.
  4. **Draft-Clobbering Risk When Fixing `react-hooks/exhaustive-deps`**: Naively adding `persona` or `chapterContent` to `useEffect` dependencies in `PersonaEditor.tsx` and `useChapterEditorController.ts` would overwrite in-progress user edits whenever a parent component re-rendered with a cloned object sharing the same ID.
- **Root Cause**:
  1. `useEffect` in `PersonaQuickSwitch.tsx` gated fetching on `if (open && personas.length === 0)` with `[open, personas.length, t]` in its dependency array; whenever the API returned `[]` or failed, `personas.length` stayed `0` and any re-render/translation function identity change re-triggered the effect without a per-open request latch (`requestedRef`).
  2. Callers passed `data.data.documents` directly into `useState<KnowledgeDocument[]>([])` without `Array.isArray(...)` validation, flipping state from `[]` to `undefined`, and `KnowledgePanel.tsx` read `documents.length` directly without defensive normalization.
  3. Language persistence in `localStorage` (`"vikini-language"`) was only read inside a post-hydration `useEffect`, leaving SSR HTML stuck at `lang="en"` during initial parse/accessibility tree construction.
  4. Editor synchronization `useEffect`s conflated "switching to a different entity ID" with "any prop reference change".
- **Fix**:
  1. Added `requestedRef` (reset only when `!open`), `tRef`, and `cancelled` teardown flags in both `PersonaQuickSwitch.tsx` and `GemQuickSwitch.tsx` so each popover open cycle triggers at most one fetch.
  2. Added two-layer `Array.isArray(...) ? ... : []` guards across `src/app/projects/[id]/page.tsx`, `ProjectSettingsModal.tsx`, and `KnowledgePanel.tsx` (`safeDocuments`), and replaced `bg-primary text-primary-foreground` with `bg-(--accent) text-(--on-accent)`.
  3. Injected synchronous `LANGUAGE_BOOTSTRAP_SCRIPT` into `<head>` in `src/app/layout.tsx` sharing `resolveInitialLanguage` logic with `LanguageUpdater.tsx`, and replaced the static skip-link with route-aware bilingual `<RootSkipLink />`.
  4. Guarded form synchronization with `syncedPersonaKeyRef` (`PersonaEditor.tsx`) and `syncedChapterIdRef` (`useChapterEditorController.ts`), stabilized `useChatStreamController.ts` via module-scoped `parseSSEEvent` + `thinkingStatsSnapshotRef` + `resetTypewriterBuffer`, excluded `.claude/**` in `eslint.config.mjs` and `vitest.config.ts`, and promoted both `"react-hooks/exhaustive-deps": "error"` and `"vikini-design/no-uppercase": "error"`.
- **Prevention Rule**:
  - **Never gate a `useEffect` fetch solely on `items.length === 0` without a per-open/per-mount `requestedRef` latch, and keep unstable translation callbacks (`t`) in a `useRef` when they are only needed for error toasts.**
  - **Always normalize external API array fields with `Array.isArray(x) ? x : []` at both the fetch boundary and list component boundary so missing/null fields never turn initialized `[]` state into `undefined`.**
  - **When fixing `react-hooks/exhaustive-deps` on stateful editors, never overwrite user drafts on every prop object reference change — gate hydration with a `syncedIdRef` keyed by entity identity (`id ?? "__new__"`).**

### 2026-11-21: Code Audit Wave 1 — Zod v4 `.issues` Migration, Fail-Closed Auth/Crypto/IDOR, Atomic Redis Lua, Streaming Idle Timeouts & Zustand v5 `useShallow`

- **Symptom**:
  1. **Silent/Crashing Validation & Error Double-Sanitization**: Routes checking Zod v3 `.errors[0]` (`chatStreamCore.ts`, `conversations/route.ts`, `gems/route.ts`, `personas/route.ts`) broke under Zod v4 (which exposes `.issues[0]`), and `errorFromAppError` double-wrapped `AppError` messages through `new Error()` inside `error()`, wiping business validation messages in production while dropping `Retry-After` headers.
  2. **Auth/RBAC, IDOR & Crypto Gaps**: `/api/admin/*` trusted stale JWT `session.user.rank` instead of querying DB; `conversations.ts`/`gems.ts`/`personas.ts` allowed linking or reading foreign private resources; `encryption.ts` omitted `{ authTagLength: 16 }` on GCM cipher/decipher and `messages.ts` silently fell back to plaintext on encryption errors; `contextCache.ts` shared keys across tenants using 32-bit `djb2` without a memory cap.
  3. **Streaming, Rate-Limit, Chunking & Store Bugs**: `withIdleTimeout` lacked per-iteration timer cleanup and `iterator.return()`; `gemini-stream.ts` didn't enforce idle timeout or preserve partial content on mid-stream timeout; 4 stream providers ran `processPostStream` even when `streamFailed === true` (duplicate writes); `rateLimit.ts` called `ZADD` before rejecting (extending lockouts) and misread flat `zrange` arrays; `chunking.ts` dropped trailing chunks `< minChunkSize` and computed line numbers in $O(N^2)$; `projectStore.ts` returned fresh objects from `useProjectLimits()` causing Zustand v5 infinite re-renders.
- **Root Cause**: Legacy v3/prototype patterns (Zod v3 `.errors`, JWT-only role checks, `.or()` string interpolation, `djb2` non-tenant cache keys, non-atomic Redis pipelines, unguarded `window.open`/`req.json()`, un-shallow Zustand object selectors) accumulated across core modules without fail-closed invariants or negative security probes.
- **Fix**: Delivered Wave 1 end-to-end across 80+ source/test files (`docs/plans/2026-11-21-code-audit-wave-1-security-core-fixes-plan.md`): shared `redis.server.ts` + atomic 1-RTT Lua `rateLimit.ts`; strict 16-byte GCM `encryption.ts` + fail-closed `messages.ts` + 64-hex `envValidation.ts`; tenant-scoped SHA-256 bounded `contextCache.ts`; DB-backed `requireAdminUser()` across all 6 `/api/admin/*` routes + self-modification guard + blocked session PII stripping (`auth.ts` + `useAuthGate.ts`); IDOR guards across `conversations.ts`/`gems.ts`/`personas.ts`; model allowlists, BYOK enhancer isolation & orphan storage cleanup across image routes; strict `/api/messages` allowlist, `openSafeExternalUrl`, SVG/HTML storage neutralization & `timingSafeEqual` cron auth; Zod v4 `.issues[0]` + lazy `getGenAIClient()` + Direct Anthropic precedence + `web_search` rank enforcement + leak-free `withIdleTimeout` across all 5 stream providers; $O(N)$ lossless `chunking.ts`; and `useShallow` + `parseApiResponse` in `projectStore.ts`.
- **Prevention Rule**:
  - **Always inspect `e instanceof z.ZodError` and read `e.issues[0]` (never `.errors[0]`) under Zod v4, and always guard `req.json()` to return HTTP 400.**
  - **Never trust JWT claims alone for privileged routes or skip DB ownership/premade checks on linked foreign IDs (`gemId`, `personaId`, `projectId`) — enforce DB-backed fail-closed guards (`requireAdminUser`, `requireApprovedUser`, `assert*Owned`).**
  - **Every streaming `Promise.race` / `withIdleTimeout` MUST clear timers in `finally`, attach `.catch(() => {})` to orphaned `next()` promises, call `iterator.return()` on teardown, and avoid calling `processPostStream` after `streamFailed === true`.**
  - **Every Zustand v5 selector returning a new object/array MUST be wrapped with `useShallow` from `zustand/react/shallow`.**

### 2026-11-21: Code Audit Wave 2A — PostgREST 1,000-Row Cap, Shared Redis Singleton Test Mocks, OOXML Zip-Bomb Guard, Stream Quota Double-Count & Read-Only GET Invariants

- **Symptom**:
  1. **Silent 1,000-Row PostgREST Truncation & N+1 Fan-Out**: `/api/admin/stats` fetched raw rows (`select("id, is_blocked")`) and counted in JS, silently capping admin metrics at 1,000 rows and returning HTTP `200` with zeros on DB errors; `getUserProjects()` issued $2N$ sequential queries per user.
  2. **Duplicated Client Instances & Test Redis Trap**: 5 modules independently instantiated Upstash `Redis` (plus per-request `OpenAI` clients for OpenRouter/DeepSeek). Under Vitest (`tests/setup.ts:15-16` sets `UPSTASH_REDIS_REST_URL=https://test-redis.upstash.io`), switching `streamQuotaGuard.server.ts` to `getSharedRedis()` without mocking `@/lib/core/redis.server` in integration tests (`api/novelcrafter/stream/route.test.ts`) or using arrow-function constructors (`vi.fn(() => ...)`) in `cache.test.ts` breaks Redis instantiation.
  3. **OOXML Zip-Bomb DoS, SVG Bypass & Orphan Artifacts**: `documentParsers.ts` passed untrusted `.docx`/`.xlsx` buffers straight into `mammoth`/`exceljs` without inspecting ZIP Central Directory sizes; `ssrfGuard.server.ts`, `edit-image`, and `edit-image-multi` permitted `image/svg+xml` via `image/` prefix checks; `fileService.server.ts` leaked Gemini files when Storage upload threw; `chatStreamCore.ts` created orphan `conversations` if `getUserLimits` failed after conversation creation.
  4. **NovelCrafter Double-Count Quota & Destructive GET Mutation**: `streamQuotaGuard.server.ts` kept the Redis in-flight counter alive until stream end even after `incrementDailyMessageCount` had already incremented the DB count, rejecting concurrent streams at `limit - 1`; `storyPersistence.server.ts` deleted duplicate rows inside `fetchStoryStateRows` during `GET` ordered only by `created_at` (risking deletion of a higher-`meta.version` row); `novelcrafterStreamRunner.server.ts` lacked `ReadableStream.cancel()` abort propagation.
- **Root Cause**: Counting rows in JS instead of PostgREST `head: true` exact counts; non-singleton client wrappers and production code branching on `NODE_ENV === "test"`; missing ZIP Central Directory pre-validation and raster MIME allowlists; coupling in-flight quota release solely to stream termination instead of daily commit settlement; mutating DB state inside a shared `fetch*` helper invoked by `GET` handlers.
- **Fix**: Delivered Wave 2A across 38 source files and 39 test files (`docs/plans/2026-11-21-code-audit-wave-2a-backend-perf-storage-admin-novelcrafter-plan.md`): unified Upstash Redis via `getSharedRedis()` + singleton OpenRouter/DeepSeek clients + paginated bulk `getUserProjects()` + 1-query `verifyProjectOwnership()`; converted `/api/admin/stats` to 9 parallel `{ count: "exact", head: true }` fail-closed UTC queries, paginated `/api/admin/users`, hardened `/api/admin/gems` + cursor-SCAN `invalidateAllGemsCache()`, and split `/api/admin/rank-configs` into Validate-All-Upfront + `finally` cache invalidation; hardened `fileService.server.ts` (`Promise.allSettled` + lazy GenAI + per-bucket batch deletes + spin-loop `break`), DB-before-Storage delete in `/api/gallery/[id]`, `projectId`-scoped `deleteDocument` + 50-row chunk batching, ZIP EOCD/Central Directory guard (`validateZipArchiveSafety`), shared raster-only `ALLOWED_IMAGE_MIME_TYPES` (preserving pinned line 36 `maxDuration = 60` in `edit-image/route.ts`), non-orphan `getUserLimits` ordering + parallel GEM/Persona/RAG + full Anthropic/OpenAI/DeepSeek `usageMetadata` persistence, atomic `updateConversation()` + bounded `getMessages`/`branchConversation`, and NovelCrafter idempotent `.finally()` quota release, read-only `GET` + post-CAS dedup, `streamAc`/`cancel()`/`safeEnqueue()`, `Uint8Array(textLower.length)` Codex matching, and $O(\log N)$ binary-search payload budget trimming.
- **Prevention Rule**:
  - **NEVER count Supabase rows in JS (`select("id")` + `.length`) for stats or aggregates — always use `{ count: "exact", head: true }` (and paginate bulk `.in(...)` queries in 1,000-row chunks) and fail closed on any `{ error }`.**
  - **NEVER embed `NODE_ENV === "test"` or test URL checks in production runtime modules — use `getSharedRedis()` and mock `@/lib/core/redis.server` (with `function ()` constructor mocks + `resetSharedRedisForTests()`) inside test files.**
  - **Every untrusted OOXML (`.docx`/`.xlsx`) buffer MUST pass `validateZipArchiveSafety` (EOCD + Central Directory entry count, uncompressed size, compression ratio, ZIP64 sentinel) before `mammoth`/`exceljs`, and every image endpoint/SSRF guard MUST validate against raster-only `ALLOWED_IMAGE_MIME_TYPES` (blocking `image/svg+xml`).**
  - **NEVER perform DB mutations (`.delete()`/`.update()`) inside read helpers shared with `GET` endpoints; deduplicate rows only AFTER a winning CAS write succeeds, and release in-flight quota slots idempotently as soon as durable daily usage is committed.**

### 2026-11-21: CI `TC-13` Failure After Prettier / `lint-staged` Expanded Compact `useCallback` Dependency Arrays

- **Symptom**: GitHub Actions `Verify / Type Check + Lint + Test` failed on commit `adcb4b6` at `TC-13` (`src/lib/config/theme-config.test.ts:460`) because `src/app/features/chat/components/hooks/useChatStreamExecution.ts` reached `355` lines (`> MAX_HOOK_LINES = 350`), while `src/app/features/image-gen/components/hooks/useImageStudioActions.ts` grew to `345` lines (`5` lines below the ceiling), despite passing locally before commit.
- **Root Cause**: During Phase 6, both hooks were trimmed under `350` lines partly by packing multi-element `useCallback` dependency arrays onto compact lines without running Prettier afterward. When `adcb4b6` was committed, Husky's pre-commit hook (`lint-staged`) ran `prettier --write` (`printWidth: 100`), re-expanding dependency arrays to one item per line (`+37` lines in `useChatStreamExecution.ts` → `355` lines). _(Recurrence note: 4th Prettier/`lint-staged` drift incident — candidate to promote into `.agents/rules/02-quality.md` in a dedicated governance PR.)_
- **Fix**: Extracted pure/network helpers from `useChatStreamExecution.ts` into `src/lib/features/chat/streamProtocol.ts` (`resetStreamExecutionRefs`, `requestChatStream`, `StreamExecutionRefs`) and from `useImageStudioActions.ts` into `src/lib/features/image-gen/studioHelpers.ts` (`convertReferenceImagesToBase64`, `resolveBatchFailureReason`, `requestImageVariation`, `fetchStudioBatchQuota`), added co-located unit tests (`TC-HF-01`..`TC-HF-08`), and ran `npx prettier --write` + `npx prettier --check` before verifying `TC-13` (`294/350` and `316/350` lines after Prettier).
- **Prevention Rule**: **NEVER rely on manual line-packing to satisfy file-size limits (`TC-13`, `<= 350`L hooks / `<= 500`L components). Always reduce line count structurally by extracting helpers, and ALWAYS run `npx prettier --check` on every modified file before running `npm run verify` so `lint-staged` on commit is a strict no-op.**

### 2026-11-21: Code Audit Wave 2B — Unscoped Zustand Selectors (`PERF-03`), `React.memo` Prop Stability, Stream/Upload/Voice Concurrency & Post-Unmount Guards

- **Symptom**:
  1. **Whole-Tree 60fps Re-Render Storms**: 20+ components/hooks called `use*Store()` without a selector (subscribing to every field mutation), `ChatMessagesArea` passed 5 inline arrow functions per message into `React.memo(ChatBubble)` and recreated Markdown plugin arrays every render, and `useNovelcrafterStream` mirrored 60fps streaming chunks into 3 top-level React states inside `NovelcrafterStudioApp`.
  2. **Async Race Conditions & Orphaned State Across Hooks**: Selecting a chat double-fetched `GET /api/conversations?id=...` and could overwrite newer conversations with slower responses; overlapping chat streams cleared the newer stream's `isStreaming`/`abortControllerRef` in `finally`; `storySyncCoordinator` left stale `v2` inside `queuedByStory` when `sendPut(v1)` rejected so a later `v3` save replayed `v2`; `useStoryPersistenceLifecycle` scheduled zombie `retryTimerRef` callbacks if an in-flight `PUT` resolved `429` after unmount; `useFileUpload` risked self-aborting New Chat (`null -> conv-new`) uploads or continuing multi-file loops after conversation switch; `useSpeechRecognition` allowed delayed `R1.onerror`/`R1.onend` events to clobber a restarted `R2` session; `useImageStudioActions` lacked a synchronous `generatingRef` lock around `createConversation`; and `UserManager` lacked `AbortController`/`reqId` guards, bulk concurrency locks, and partial-failure reporting.
  3. **Silent HTTP 500 Failures & `[object Object]` Errors**: `useImageStudioActions` delete/favorite, `InputForm` file delete/clear, `useConversationMutations.loadConversation`, and `UserManager.bulkUpdate` swallowed non-OK HTTP responses or formatted JSON error objects as `"[object Object]"`.
  4. **Windows Webpack Casing Trap During Local Visual QA**: Launching `node c:\Users\...` (lowercase drive letter) while Next.js resolves `C:\Users\...` caused Webpack to duplicate internal React Context modules (`LayoutRouterContext`), throwing `invariant expected layout router to be mounted` on every dev page.
- **Root Cause**: Unscoped Zustand hook calls and inline JSX arrow closures breaking memoization; missing cancellation/session-token/unmount guards around multi-step async hooks (`AbortController`, monotonic `reqId`/`sessionId`, `isUnmountedRef` reset on mount for React 19 Strict Mode); failing to clear `queuedByStory` on `sendPut` rejection; checking `if (res.ok)` without throwing on `!res.ok`; and case-sensitive Webpack module keys on Windows paths.
- **Fix**: Delivered Wave 2B (`docs/plans/2026-11-21-code-audit-wave-2b-frontend-perf-hooks-ui-plan.md`): migrated 100% of non-test `use*Store()` calls across `src/` to atomic selectors locked permanently by Vitest AST guard `TC-14`/`TC-14b` (hoisting stable store state & `vi.fn()` in 5 test mocks); memoized `ChatMessagesArea`, hoisted `BubbleMarkdown` plugins, stabilized `useTTS`/`useImageGenController` callbacks, and isolated NovelCrafter 60fps streaming into `React.memo(NovelcrafterStreamingCard)`; hardened chat stream execution/reader/persistence/actions concurrency (`splitSSEFrames`, `activeConvIdRef`, `loadAbortRef`, `abortControllerRef.current === controller`, sequential `cancelStream`), `useFileUpload` (`fileUploadHelpers.ts`, `shouldClearQueue`, `uploadSessionIdRef`, abortable sleep), `useSpeechRecognition`/`VoiceButton` (`SpeechErrorCode`, `startSessionIdRef`, `recognitionRef.current !== recognition`), `storySyncCoordinator` (`queuedByStory.delete` in `finally`), `useStoryPersistenceLifecycle` (3-timer cleanup + post-await `isUnmountedRef` guard), `useImageStudioActions` (`generatingRef` + `isUnmountedRef` + `!res.ok`), `UserManager` (`patchAdminUser`, `detailAbortRef`/`detailReqIdRef`, `isBulkUpdatingRef`, partial failure sync, `confirmAction`), and `useConversationMutations`; verified 301/301 test files (2,514 tests), 0 TS/ESLint errors, and 16/16 Playwright Visual QA screenshots using canonical uppercase `C:\` paths.
- **Prevention Rule**:
  - **NEVER call any Zustand `use*Store()` hook without a selector (`TC-14` enforces 0 violations across `src/`), and NEVER pass inline arrow wrappers or freshly allocated plugin arrays into `React.memo` list items (`ChatBubble`, `BubbleMarkdown`) or top-level studio wrappers during 60fps streaming.**
  - **Every multi-step async React hook (chat stream, file upload, Web Speech, story save, image generation, detail modal fetch) MUST pair a monotonic `sessionId`/`reqId` or `AbortController` identity check with a React 19 Strict-Mode-safe `isUnmountedRef` (reset to `false` on mount) and ALWAYS check `if (!res.ok) throw ...` so HTTP 4xx/5xx responses never fail silently.**
  - **On Windows, ALWAYS launch `next dev` and Node scripts using canonical uppercase drive-letter paths (`C:\...`) so Webpack never duplicates Next.js React Contexts.**

### 2026-11-21: Anthropic `code_execution_tool_result` Schema Mismatch, Orphan Block Streaming Cursor & Upload Completion Duplicate-Card Ghost

- **Symptom**:
  1. **3-Minute Silent Streaming Freeze Illusion**: When Claude 4.5 Sonnet ran `code_execution`, the UI displayed only a lonely blinking orange vertical bar `|` dropped onto an empty line below the intro sentence and a static pulsing line above the composer for ~3 minutes with zero progress/phase/elapsed feedback, and `code_execution` outputs were silently dropped.
  2. **Upload Completion Duplicate-Card & Sort Teleport**: When a chat composer file upload finished, a second card spawned beside the spinning uploading card for 800ms, teleported from right to left upon SWR revalidation, flashed a generic icon while fetching signed URLs, and then the uploading card slid out and disappeared. Companion upload surfaces also had non-portaled popovers, dead drag-and-drop styling, index keys, touch-invisible delete buttons, and corrupt-image `analyzing` hangs.
- **Root Cause**:
  1. `anthropic-stream.ts` checked `block.type === "code_execution_result"` instead of Anthropic Beta SDK's actual wrapper `code_execution_tool_result`, never tracked `server_tool_use` separately from `tool_use` (leaking `input_json_delta`), emitted zero progress during long `input_json_delta` code generation, and client `useChatStreamReader.ts` ignored all tool status meta events while `BubbleMarkdown.tsx` mounted `<TypingCursor />` as a block sibling after `<ReactMarkdown>`.
  2. `useFileUpload.ts` called `onUploadComplete(uploadedFile)` immediately (mutating SWR `files`, keyed by `file.id`, while `GET /api/files` returned `created_at DESC`) and kept `tempId` in `uploadQueue` (keyed by `upload.tempId`) for 800ms before removing it, causing Framer Motion `AnimatePresence` to render two sibling cards for the same file.
- **Fix**:
  1. Extracted `anthropic-tool-helpers.ts` (`createAnthropicToolTracker`) isolating `server_tool_use` vs `tool_use`, parsing `code_execution_tool_result` / `bash_code_execution_tool_result` / `*_error`, emitting throttled `codeExecutionStatus` (`writing`+`chars` → `running` → `done`), `webSearchStatus`, `webFetchStatus`, and adding `TIMEOUT_CONFIG.CLAUDE` / `CLAUDE_DEEP_THINKING`. Built `streamActivity.ts` + `React.memo(StreamingActivityBar)` (single `role="status"`, GPU shimmer, 8s quiet-stream reassurance, interleaved thinking `isThinkingActive` fix) and replaced the orphan cursor with pure CSS `.chat-markdown-streaming` inline-end indicator + GPU `composer-stream-line`.
  2. Implemented 0ms atomic in-place upload morphing via `renderKeyByFileId` + `localPreviewByFileId` + `completeUpload` + `setPreviewUrl` in `useFileStore`, ascending `sortComposerFiles`, staged `queued → uploading → processing → ready`, per-file cancel (`cancelledTempIdsRef` + `Map<tempId, XHR>`), `React.forwardRef` for `AnimatePresence mode="popLayout"`, portaled Radix `<Popover>` for `FileManagerPanel` with sibling `<FileLightbox />` outside `<Popover>`, CSP-safe `FileReader` `data:` URL previews (`readImagePreviewDataUrl` + `hydrateQueuedImagePreviews`, avoiding `blob:` URLs blocked by `next.config.ts` `img-src 'self' data: https:`) with automatic signed-URL fallback in `FilePreviewCard`, and full upload/DnD/error-handling upgrades across `KnowledgePanel`, `ControlPanelReferenceImages`, `DescribeImageView`, and `TemplateModal`.
- **Prevention Rule**:
  - **Never render optimistic upload items and persisted items under different React keys across an overlapping timeout window.** Bind the persisted `file.id` to the optimistic `tempId` (`renderKeyByFileId`), transfer local `data:` URL previews (`localPreviewByFileId`), and commit queue-removal + cache-insertion in the same synchronous tick (and always forward `ref` on direct children of `<AnimatePresence mode="popLayout">`).
  - **Never use `URL.createObjectURL()` (`blob:`) for `<img>` thumbnails under Vikini's CSP (`img-src 'self' data: https:` in `next.config.ts`).** Use bounded `FileReader` `data:` URLs (`readImagePreviewDataUrl`) with a `WeakMap` cache and signed-URL `onError` fallback so browser CSP never silently breaks local image previews.
  - **Never render a streaming cursor as a sibling element after `<ReactMarkdown>`, and always consume every server-emitted tool lifecycle SSE meta event (`codeExecutionStatus`, `webSearchStatus`, `webFetchStatus`, `functionCall`) with a live elapsed timer and quiet-stream fallback so multi-minute tool executions never appear frozen.**

### 2026-11-21: Image Generation 60s Vercel 504 Timeout & Client Raw `response.json()` Crash

- **Symptom**: Generating images with `gemini-3-pro-image` (especially with reference images) frequently failed on Vercel Production with `504 Gateway Timeout` (`Vercel Runtime Timeout Error: Task timed out after 60 seconds`; `POST generativelanguage.g... Timeout 59.23s`), while the UI error modal displayed a raw JSON parse crash: `Unexpected token 'A', "An error o"... is not valid JSON`.
- **Root Cause**:
  1. All 3 image API routes (`src/app/api/generate-image/route.ts:61`, `src/app/api/edit-image/route.ts:36`, `src/app/api/edit-image-multi/route.ts:69`) still hardcoded `export const maxDuration = 60;` even though Vercel Fluid Compute was enabled (used by `chat-stream/route.ts` at `800` and `novelcrafter/stream/route.ts` at `300`).
  2. Client callers (`postGenerateImageRequest` in `studioHelpers.ts`, `useImageGenController.ts`, and `EditPanel.tsx`) called `await response.json()` directly without guarding non-JSON responses, so Vercel's plain-text 504 body (`"An error occurred with your deployment..."`) threw a raw `SyntaxError`.
- **Fix**: Raised `export const maxDuration` in-place from `60` to `300` across all 3 image routes (preserving pinned line 36 in `edit-image/route.ts`), added fail-closed `parseImageApiResponse()` in `src/lib/features/image-gen/studioHelpers.ts` wired into all 3 callers, added timeout/gateway classification in `classifyStudioError()` with bilingual `studioErrorTimeout` / `studioErrorTimeoutSuggestion` keys (`en.ts`, `vi.ts`), and added co-located unit tests (`TC-IMG-01`..`TC-IMG-09`).
- **Prevention Rule**: **Long-running AI image/video API routes on Vercel Fluid Compute MUST set `export const maxDuration = 300` (not `60`), and client API callers MUST parse responses via a safe text-first JSON parser (`parseImageApiResponse` or equivalent) so Vercel 502/503/504 plain-text/HTML bodies never surface raw `SyntaxError` to users.**

### 2026-11-21: Chat Composer Upload Blind Window (`ensureConversationId`), SWR Lag & Queue-to-Send Race Conditions

- **Symptom**: Uploading an image and immediately typing a prompt + pressing `Enter` sent the prompt without the image (leaving the image stranded in the composer, and on New Chat risking a duplicate conversation) or locked the Send button instead of queuing the send until uploads finished. Additionally, unconditional `useEffect([conversationId]) -> clearSentFileIds()` could wipe `markAsSent()` in the same commit as New Chat `null -> conv-new` promotion.
- **Root Cause**:
  1. `useFileUpload.ts` awaited `ensureConversationId()` (`300-800ms`) BEFORE validating/enqueueing files, creating a blind window where `isUploading === false`.
  2. When XHR completed, `uploadQueue` emptied synchronously before SWR `useFiles` or the `conversationId` prop propagated, so auto-send reading only `files` from SWR could drop newly uploaded IDs or dispatch before `selectedConversationId` updated.
  3. Calling `setStatus(..., "error")` / `removeFromQueue` BEFORE notifying `onError` (or ignoring HTTP 200 responses missing `file`) lowered `isUploadBusy` before pending-send cancellation ran, risking a prompt-only auto-send after upload failure.
- **Fix**: Enqueued validated files + hydrated previews synchronously BEFORE `await ensureConversationId()` with stale-guarded `preparingCountRef` / `isPreparingUpload` (`isUploadBusy = isPreparingUpload || isUploading`), enforced `if (isStale())` first after `ensureConversationId()` and cancel-before-clearing-busy ordering across error / `switchedAway` / `uploadedFile === null` / per-file cancel paths, extracted `usePendingUploadSend.ts` (cancel effects declared before auto-flush effect + synchronous `isPendingSendRef` guard + `mergeDispatchFileIds` + `currentConversationId === expectedConversationId` gate), `PendingUploadSendBanner.tsx`, `ComposerSubmitButton.tsx` (`type="button"` click-to-cancel vs idempotent double-Enter), `useComposerFileActions.ts`, and `useGlobalFileDropPaste.ts`, and scoped `clearSentFileIds()` strictly to real conversation switches (never `null -> conv-new`).
- **Prevention Rule**: **Always enqueue optimistic uploads synchronously BEFORE awaiting async conversation creation, ALWAYS cancel queued auto-sends BEFORE lowering busy flags on error/cancel/switch, NEVER call `clearSentFileIds()` unconditionally on `null -> conv-new` promotion, and ALWAYS merge SWR files with synchronously completed batch IDs when auto-dispatching.**

### 2026-12-17: App Audit Wave 1A — Novelcrafter Debounce/Diff Lifecycle, Streaming Continuation & Strict `TranslationKey`

- **Symptom**:
  1. Multi-chapter saves emitted a single `chapter` dirty scope, backup imports skipped full-story PUT or re-flushed old DOM state, debounced ProseMirror edits were lost or written to the wrong chapter on quick switch/unmount, Inline Diff `Tab` fired after story switch or unmount, and inline AI diff streams accepted refusal text without filtering.
  2. Attachment-only chat submits dropped queued files (`InputForm`), optimistic `temp-*` IDs hit UUID truncation Zod errors, active chat URLs persisted after deletion, `useImageGenController` leaked late fetches across switches, Gemini tool-less retry ran mid-stream after tokens/thoughts emitted, continuation streams swallowed errors/thoughts, and concurrent `upsertMessage` calls lacked a DB unique guard for `meta->>'clientMessageId'`.
  3. Untyped `t: (key: string) => string` allowed 13 missing/mismatched translation keys to ship undetected.
- **Root Cause**: Unscoped `useLanguage().t` parameter typing (`string` vs `TranslationKey`), `useEffect` cleanup running after Tiptap view destruction without binding the pending chapter callback, missing epoch/mount/storyId checks on async flows, continuation loops re-implementing partial chunk readers instead of sharing `consumeGeminiChunk` + rethrowing, and check-then-insert without a Postgres partial unique index.
- **Fix**: Delivered Wave 1A (`docs/plans/2026-12-17-audit-wave-1a-novelcrafter-chat-p0-p1.md`): tightened `TranslationKey` across `useLanguage` and 40+ UI callers, bound `pendingEmitCallbackRef` + `useLayoutEffect` flush + `onBeforeFlushRef` in Novelcrafter, moved `#nc-manuscript` `aria-label` into ProseMirror attributes, hardened Gemini/Anthropic continuations and `useImageGenController` epoch checks, and applied partial unique index `idx_messages_conv_client_msg_id_unique` with `23505` handling in `upsertMessage`. Verified `442/442` test files (`3,245` tests), `tsc`/`eslint`/`vikini-design-lint`, and `15/15` Playwright a11y specs.
- **Prevention Rule**:
  - **Always type `t` as `(key: TranslationKey) => string` everywhere (`TS` strict contravariance catches raw/missing keys at compile time).**
  - **Flushing debounced Tiptap state on chapter change or unmount MUST happen in `useLayoutEffect` before `useEditor` destroys the ProseMirror view, capturing the source chapter's commit callback at keystroke time.**
  - **Enforce idempotency (`clientMessageId`) with a PostgreSQL partial unique index + `23505` fallback rather than check-then-insert alone.**

### 2026-12-17: App Audit Wave 1B + Wave 2 — SSRF Pinning, Supabase Bucket MIME Match & Mock Reader Safety

- **Symptom**:
  1. `fetchSafeImage()` validated DNS before `fetch()`, leaving a check-to-use DNS rebinding window and failing under Vitest mocks when `res.emit("data")` fired in the same microtask as `resolve(res)` before subscribers attached.
  2. Uploading SVG files as `"text/plain; charset=utf-8"` failed Supabase bucket `allowed_mime_types` exact string matching (`"text/plain"`), while `storage.objects` `bucket_id` regex cleanup risked matching unrelated buckets like `vikini-attachments`.
  3. Unconditionally calling `reader.releaseLock()` in `useChatStreamReader` broke minimal test reader stubs that only define `read()`.
- **Root Cause**: Checking `fetch()` separately from OS socket DNS resolution, storing parameterized MIME strings against literal bucket allowlists, and calling unguarded reader cleanup methods against structural mocks.
- **Fix**: Switched `fetchSafeImage()` to `node:http`/`node:https` custom `lookup` IP pinning + RFC 6066 SNI; normalized sanitized active uploads to `"text/plain"` and applied migration `20261217120000` (`rowsecurity = true` on `projects`/`knowledge_documents`/`knowledge_chunks`/`files`, 41-MIME whitelist + `100 MiB` cap on `attachments`); guarded `if (typeof reader.releaseLock === "function") reader.releaseLock();` in `useChatStreamReader.ts`; removed 21 dead files + 10 unused packages and archived duplicate/older `CHANGELOG.md` entries.
- **Prevention Rule**:
  - **Always pin validated DNS IPs directly inside socket `lookup` (and set explicit `Host` + non-IP `servername`) when fetching untrusted external URLs.**
  - **Match `allowed_mime_types` entries byte-for-byte without `; charset=...` parameters when hardening Supabase Storage buckets, and guard optional Web Stream cleanup methods like `reader.releaseLock` when test doubles coexist.**

### 2026-12-18: Live Session Lock TOCTOU, Wire Event Schema & Parallel-Session Test Clobbering

- **Symptom**:
  1. Concurrent `POST /api/live/token` requests could bypass the pre-check and overwrite `live:active`/`live:pending` when `reconcilePendingLiveSession` unconditionally deleted `activeKey` or when `acquireLiveSession` lacked atomic `SET NX EX`; meanwhile `revokeInteractionAuthTokenBestEffort` passed `""`, `useVikiniLiveSession` sent `input` image turns instead of `input.video.append` and leaked connections on mid-connect abort, and `useSmartDictation` closed the WebSocket immediately after `audioStreamEnd: true` (dropping final punctuated transcripts) or leaked flush timers on unmount.
  2. Parallel sessions editing `StudioComposer.test.tsx`, `docs/CHANGELOG.md`, and `projects/[id]/page.test.tsx` overwrote 2 original NB3/PARITY tests, pushed `CHANGELOG.md` past 35 KB (`35,448` bytes), and left `TC-A3-04` firing unmocked `fetch` (`ECONNREFUSED 127.0.0.1:3000`).
- **Root Cause**: Checking Redis state outside Lua before mutating keys, testing against stale SDK event assumptions instead of inspecting `node_modules/@google/genai/dist/genai.d.ts`, calling `await` inside `connect()` teardown without re-checking generation counters (`connectionGenRef`), and running parallel sessions against shared test/changelog files without integration QA.
- **Fix**: Delivered [2026-12-18-qa-remediation-3-sessions.md](file:///c:/Users/wyemh/vikini/docs/plans/archive/2026-12/2026-12-18-qa-remediation-3-sessions.md): moved atomic Lua scripts to `liveSessionLockScripts.server.ts` (`reconcile_orphan` `-2`, `ACQUIRE_LOCK_LUA`, `UPDATE_METADATA_LUA`, `RELEASE_IF_MATCHES_LUA`), added lazy AES-256-GCM token sealing (`sealLiveAuthToken`/`unsealLiveAuthToken`) + `assertLiveFeatureAccess` upfront, typed `LiveConnectionLike.send` with `@google/genai` `ClientEvent` + `input.video.append`, extracted `liveSessionTransport.ts` with `connectionGenRef` guards across `teardown`/`fetch`/`openLiveConnection`/`pumpLiveEvents` + `onAutoDisconnect`, added `cancelPendingFlush()` + `awaitFlush` in `useSmartDictation.ts`, fixed controlled `ChatFeatureTooltip` + `not_whitelisted` Admin guard + per-route `consumeRateLimit` overrides, restored `StudioComposer.test.tsx`, isolated `fetch` in `projects/[id]/page.test.tsx`, and rotated `docs/CHANGELOG.md` to `docs/archive/CHANGELOG-legacy.md`.
- **Prevention Rule**:
  - **Enforce all Redis lock acquisitions, orphan reconciliations, metadata updates, and conditional releases inside single-RTT Lua scripts (`EXISTS` / `sessionId` checks before mutation), and guard multi-step async client hooks (`teardown` → `fetch` → `openConnection` → `pump`) with a single monotonic generation ref incremented on every teardown.**
  - **Verify third-party SDK event payloads directly against installed `node_modules/.../*.d.ts` (`ClientEvent`) and compile-check `send(...)` with the imported union type instead of `Record<string, unknown>`.**
  - **Never run parallel editing sessions on the same working tree without running a full integration QA pass across shared test files and `verify-docs.mjs` byte budgets.**
