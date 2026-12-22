/**
 * Vikini 3.0 Design Token & Typography ESLint Plugin (Phase 6D).
 *
 * Enforces:
 * 1. `no-raw-tailwind-colors`: bans raw Tailwind palette classes (`bg-blue-500`, `text-white`,
 *    `bg-black/60`, `border-white/10`) and arbitrary hex/rgb color classes (`bg-[#0a0a0a]`).
 * 2. `no-legacy-tokens`: bans removed Vikini 2.x CSS custom property aliases (`--surface-muted`,
 *    `--text-primary`, `--control-bg`, `--border`, `--accent-foreground`, etc.).
 * 3. `no-sub-12px-text`: bans font-size utility classes smaller than 12px (`text-[10px]`, `text-[0.65rem]`).
 * 4. `no-px-font-size`: bans pixel font-size utility classes >= 12px (`text-[13px]`, `md:text-[15px]`).
 */

const RAW_TAILWIND_PALETTE_RE =
  /(?<![a-zA-Z0-9_-])(?:[a-z0-9-]+:)*(?:!)?(?:bg|text|border|ring|outline|from|via|to|fill|stroke|divide|placeholder|decoration|accent|caret|shadow)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)(?:\/[0-9]+)?|(?:white|black)(?:\/[0-9]+)?)(?![a-zA-Z0-9_-])/g;

const ARBITRARY_TAILWIND_COLOR_RE =
  /(?<![a-zA-Z0-9_-])(?:[a-z0-9-]+:)*(?:!)?(?:bg|text|border|ring|outline|from|via|to|fill|stroke|shadow)-\[(?:#[0-9a-fA-F]{3,8}|rgba?\([^\]]+\))\](?:\/[0-9]+)?/g;

const LEGACY_TOKEN_RE =
  /(?<![a-zA-Z0-9_-])--(?:surface-strong|surface-muted|surface-elevated|control-bg-hover|control-bg|control-border|text-primary|text-secondary|accent-foreground|primary-light|primary-dark|bg-glow|border(?![a-zA-Z0-9_-])|primary(?![a-zA-Z0-9_-]))/g;

const ARBITRARY_FONT_SIZE_CLASS_RE =
  /(?<![a-zA-Z0-9_-])(?:[a-z0-9@/_-]+:)*(?:!)?text-\[(?:length:)?([0-9]+(?:\.[0-9]+)?|\.[0-9]+)(px|rem)\](?:\/[a-zA-Z0-9._[\]-]+)?(?:!)?(?![a-zA-Z0-9_-])/g;

const UPPERCASE_CLASS_RE = /(?<![a-zA-Z0-9_-])(?:[a-z0-9-]+:)*(?:!)?uppercase(?![a-zA-Z0-9_-])/g;

const DEAD_SHADCN_CLASS_RE =
  /(?<![a-zA-Z0-9_-])(?:[a-z0-9-]+:)*(?:!)?(?:bg|text|border|ring|ring-offset|outline|from|via|to|fill|stroke|divide|placeholder|decoration|caret|shadow)-(?:(?:primary|secondary|destructive|popover|card|muted|accent)(?:-foreground)?|background|foreground|input|ring|border)(?:\/[0-9]+)?(?![a-zA-Z0-9_-])/g;

/**
 * @param {string} value
 * @returns {string[]}
 */
export function findRawTailwindColors(value) {
  if (typeof value !== "string" || !value) return [];
  const matches = [
    ...value.matchAll(RAW_TAILWIND_PALETTE_RE),
    ...value.matchAll(ARBITRARY_TAILWIND_COLOR_RE),
  ].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return matches.map((m) => m[0]);
}

/**
 * @param {string} value
 * @returns {string[]}
 */
export function findLegacyTokens(value) {
  if (typeof value !== "string" || !value) return [];
  return [...value.matchAll(LEGACY_TOKEN_RE)].map((m) => m[0]);
}

/**
 * Flags arbitrary font-size classes smaller than 12px (`< 12px` or `< 0.75rem`),
 * including Tailwind v4 `length:` type hints, leading zeros, `/line-height`, and `!`.
 *
 * @param {string} value
 * @returns {string[]}
 */
export function findSub12PxClasses(value) {
  if (typeof value !== "string" || !value) return [];
  return [...value.matchAll(ARBITRARY_FONT_SIZE_CLASS_RE)]
    .filter((m) =>
      m[2] === "px" ? Number.parseFloat(m[1]) < 12 : Number.parseFloat(m[1]) < 0.75
    )
    .map((m) => m[0]);
}

/**
 * Flags Tailwind arbitrary pixel font-size classes >= 12px (`text-[13px]`, `md:text-[15px]`,
 * `text-[14px]/6`, `text-[length:14px]`, `!text-[14px]`, `text-[14px]!`).
 * Sub-12px pixel utilities are exclusively reported by `no-sub-12px-text` with 0 overlap and 0 gaps.
 *
 * @param {string} value
 * @returns {string[]}
 */
export function findPxFontSizeClasses(value) {
  if (typeof value !== "string" || !value) return [];
  return [...value.matchAll(ARBITRARY_FONT_SIZE_CLASS_RE)]
    .filter((m) => m[2] === "px" && Number.parseFloat(m[1]) >= 12)
    .map((m) => m[0]);
}

/**
 * @param {string} value
 * @returns {string[]}
 */
export function findUppercaseClasses(value) {
  if (typeof value !== "string" || !value) return [];
  return Array.from(new Set([...value.matchAll(UPPERCASE_CLASS_RE)].map((m) => m[0])));
}

/**
 * @param {string} value
 * @returns {string[]}
 */
export function findDeadShadcnClasses(value) {
  if (typeof value !== "string" || !value) return [];
  return [...value.matchAll(DEAD_SHADCN_CLASS_RE)].map((m) => m[0]);
}

/**
 * @param {(text: string) => string[]} finder
 * @param {(token: string) => string} buildMessage
 * @returns {import("eslint").Rule.RuleModule}
 */
function createStringTokenRule(finder, buildMessage) {
  return {
    meta: {
      type: "problem",
      schema: [],
    },
    create(context) {
      /**
       * @param {import("estree").Node} node
       * @param {string} rawText
       */
      function checkNode(node, rawText) {
        const hits = finder(rawText);
        for (const hit of hits) {
          context.report({
            node,
            message: buildMessage(hit),
          });
        }
      }

      return {
        Literal(node) {
          if (typeof node.value === "string") {
            // Skip import/export source specifiers
            const parentType = node.parent?.type;
            if (
              parentType === "ImportDeclaration" ||
              parentType === "ExportAllDeclaration" ||
              parentType === "ExportNamedDeclaration"
            ) {
              return;
            }
            checkNode(node, node.value);
          }
        },
        TemplateElement(node) {
          if (typeof node.value?.cooked === "string") {
            checkNode(node, node.value.cooked);
          }
        },
      };
    },
  };
}

export const vikiniDesignPlugin = {
  meta: {
    name: "vikini-design",
    version: "1.0.0",
  },
  rules: {
    "no-raw-tailwind-colors": createStringTokenRule(
      findRawTailwindColors,
      (token) =>
        `Raw color utility "${token}" is banned in Vikini 3.0. Use semantic CSS tokens (--bg, --surface, --raised, --line, --text, --muted, --faint, --accent, --on-accent, --soft, --danger, --success, --warning, --overlay, --on-overlay).`
    ),
    "no-legacy-tokens": createStringTokenRule(
      findLegacyTokens,
      (token) =>
        `Legacy Vikini 2.x token alias "${token}" was removed in Phase 6. Use Vikini 3.0 semantic tokens instead.`
    ),
    "no-sub-12px-text": createStringTokenRule(
      findSub12PxClasses,
      (token) =>
        `Sub-12px font size utility "${token}" is banned in Vikini 3.0 (minimum 12px / text-xs).`
    ),
    "no-px-font-size": createStringTokenRule(
      findPxFontSizeClasses,
      (token) =>
        `Pixel font-size utility "${token}" is banned in Vikini 3.0. Use Vikini typography tokens (text-xs, text-13, text-sm, text-base, text-xl, text-2xl, text-3xl) or rem (e.g. text-[0.9375rem]) so text scales with browser font-size settings.`
    ),
    "no-uppercase": createStringTokenRule(
      findUppercaseClasses,
      (token) =>
        `Uppercase utility "${token}" is banned in Vikini 3.0 outside sidebar group headings (SidebarSection.tsx).`
    ),
    "no-dead-shadcn-classes": createStringTokenRule(
      findDeadShadcnClasses,
      (token) =>
        `Dead shadcn utility "${token}" is banned in Vikini 3.0 (renders unstyled without @config). Use bg-(--surface), text-(--text), border-(--line) CSS tokens instead.`
    ),
  },
};
