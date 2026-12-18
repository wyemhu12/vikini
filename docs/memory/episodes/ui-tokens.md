# Episodic Memory — Design Tokens, Tailwind v4, React/Zustand & i18n

- **Domain**: Design Tokens (Vikini 3.0), Tailwind CSS v4, Zustand v5, React 19, Framer Motion, Radix A11y & Bilingual i18n
- **File Globs**: `src/app/styles/**`, `src/components/**`, `src/app/features/**/*.tsx`, `src/lib/store/**`, `src/lib/utils/translations/**`
- **Last Synced**: 2026-12-18
- **Navigation**: [Memory Index](../INDEX.md) | [Full Historical Archive](../archive/lessons-learned-v1-v2.md)

---

## Active Lessons (`status: active`)

### 2026-12-17: Strict `TranslationKey` Typing, Framer Motion Transform vs Tailwind `translate` & Radix `AlertDialog` Focus `[status: active]`

- **Symptom**: Untyped `t: (key: string) => string` shipped 13 missing translation keys; Tailwind `md:translate-y-0` failed to override Framer Motion inline `transform`; migrating `ConfirmDialog` to `AlertDialog` broke focus when `<AlertDialogCancel>` was omitted; `useCallback(..., [t])` triggered infinite loops.
- **Root Cause**: Unconstrained string `t` parameter; Framer Motion owning inline `style.transform`; `t` changing identity per render inside effects.
- **Prevention Rule**: Type translation helpers strictly as `(key: TranslationKey) => string` (`vi.ts`/`en.ts` matched); keep `animate` and `style.transform` on decoupled wrappers and drive responsive motion via JS state (`useIsDesktop()`); pair explicit `onOpenAutoFocus` + `sr-only` description on `AlertDialogContent`; stabilize callbacks with `tRef.current = t` and snapshot React refs synchronously before `await`. _(Source: Archive L74–96, L131–140, L1044–1056)_

### 2026-11-22: Shrink-to-Fit User Bubble LTR Overflow (`wrap-anywhere` + `min-w-0`) & Scrollport `-inset-px` Clipping `[status: active]`

- **Symptom**: Long unbroken URLs inside right-aligned user bubbles (`flex-col items-end`) pushed bubbles off the unscrollable left edge while `scrollWidth <= innerWidth` passed; `-inset-px` danger glow inside `overflow-y-auto` `DialogContent` caused horizontal scrollbars; `overflow-x-auto` toolbars clipped popovers.
- **Root Cause**: CSS `overflow-wrap: break-word` does not shrink `min-content`; `overflow-y-auto` coerces `overflow-x: auto`; `overflow-x-auto` traps non-portaled dropdowns.
- **Prevention Rule**: Pair `min-w-0 max-w-full` across every ancestor flex layer with Tailwind v4 `wrap-anywhere` (`overflow-wrap: anywhere`) for user bubbles, and assert `elRect.left >= containerRect.left - 1` in Visual QA; pair `overflow-y-auto` on dialogs with `overflow-x-hidden` (no `-inset-px` children); use `flex-wrap` or Radix `Popover` portals instead of `overflow-x-auto` dropdowns. _(Source: Archive L111–123, L402–419, L900–906)_

### 2026-11-21: Zustand v5 `useShallow`, Memoized List Props & `hasHydrated` Storage Latch `[status: active]`

- **Symptom**: Unscoped `use*Store()` calls triggered 60fps re-renders (`projectStore` infinite loops); passing inline arrow props into `React.memo(ChatBubble)` busted memoization; unlatched `useEffect` overwrote Vietnamese preference on page load.
- **Root Cause**: Returning fresh objects/closures from Zustand selectors or render; writing `localStorage` before client hydration settled.
- **Prevention Rule**: Always pass selector functions to Zustand hooks (wrap object/array selectors with `useShallow` — locked by `TC-14`/`TC-14b`); never define inline components inside render or pass unstable arrays into `React.memo`; gate `localStorage` writes on `hasHydrated`. _(Source: Archive L182–217, L660–674, L959–1008)_

### 2026-10-12: CSS Theme Test Traversal, Infinite Scroll Sentinel & `next build` TDZ Circular Imports `[status: active]`

- **Symptom**: `theme-config.test.ts` order varied across OSes; `Gallery` sentinel spun infinitely on error/empty data; circular import between `ChapterAiToolbar` and shared labels threw TDZ `ReferenceError` during prerender; custom `react-markdown` code overrides broke plain fenced blocks.
- **Root Cause**: Unsorted `fs.readdirSync`; `hasMore` defaulting to `true`; UI components re-exporting data constants imported by helpers; inspecting `inline` removed in `react-markdown` v10.
- **Prevention Rule**: Always sort directory listings in tests (`sort()`); initialize infinite scroll `hasMore = false` and hide sentinels when empty/errored; keep shared label/data modules leaf-only (`src/lib/`) so UI and helpers never form cycles; in `react-markdown` v10 detect fenced blocks by component reference (`children.type === CodeRenderer`), not `inline`/`type === "code"`. _(Source: Archive L44–57, L124–154, L165–181, L260–268, L402–419, L907–913)_

---

## Deprecated / Superseded Lessons (`status: deprecated`)

| Original Date & Topic                                                                                             |    Status    | Why Superseded                                                                                                                                                                                                                                                                                            | Archive Link                                            |
| :---------------------------------------------------------------------------------------------------------------- | :----------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------ |
| `2026-06`: `--surface-elevated` / `--border` / `--surface-muted` / `--text-primary` aliases & dead shadcn classes | `deprecated` | Vikini 2.x aliases were removed in Vikini 3.0 (`--bg`, `--surface`, `--raised`, `--line`, `--text`, `--muted`). Now banned & auto-caught by `scripts/vikini-design-lint.mjs` (`no-legacy-tokens`, `no-dead-shadcn-classes`). See [0002-vikini-3-design-tokens.md](../adr/0002-vikini-3-design-tokens.md). | [L51–71, L155–164](../archive/lessons-learned-v1-v2.md) |
