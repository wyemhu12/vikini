import js from "@eslint/js";
import tseslint from "@typescript-eslint/eslint-plugin";
import tsparser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import { vikiniDesignPlugin } from "./scripts/vikini-design-lint.mjs";

export default [
  js.configs.recommended,
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        project: "./tsconfig.json",
        // Keep legacy `import React from "react"` valid on @typescript-eslint/parser >= 8.79
        jsxPragma: "React",
      },
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    plugins: {
      "@typescript-eslint": tseslint,
      "react-hooks": reactHooks,
    },
    rules: {
      // =====================================================
      // REACT HOOKS
      // =====================================================
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",

      // =====================================================
      // CONSOLE RULES
      // =====================================================
      // Warn for console.log, allow warn/error for production logging
      "no-console": [
        "error",
        {
          allow: ["warn", "error"],
        },
      ],

      // =====================================================
      // CODE QUALITY
      // =====================================================
      "prefer-const": "warn",
      "no-var": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-duplicate-imports": "error",

      // =====================================================
      // TYPESCRIPT RULES
      // =====================================================
      // Turn off base rule in favor of TypeScript-aware version
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],

      // IMPORTANT: Prevent `any` type usage for type safety
      // Use `unknown` instead and narrow with type guards
      // BANNED by rules/01-coding.md — must be "error" to fail CI
      "@typescript-eslint/no-explicit-any": "error",

      // Ensure async functions are properly awaited
      "@typescript-eslint/no-floating-promises": "error",

      // Prevent duplicate class members
      "no-dupe-class-members": "off",
      "@typescript-eslint/no-dupe-class-members": "error",

      // Require explicit return types on exported functions
      // This helps with API contracts and documentation
      // "@typescript-eslint/explicit-function-return-type": ["warn", {
      //   allowExpressions: true,
      //   allowTypedFunctionExpressions: true,
      // }],

      // =====================================================
      // BEST PRACTICES
      // =====================================================
      // Enforce curly braces for all control statements
      curly: ["warn", "multi-line"],

      // No assignment in conditional expressions
      "no-cond-assign": ["error", "except-parens"],

      // Disallow returning values from setters
      "no-setter-return": "error",

      // Warn about unreachable code
      "no-unreachable": "warn",

      // Disallow unused expressions
      "no-unused-expressions": [
        "warn",
        {
          allowShortCircuit: true,
          allowTernary: true,
          allowTaggedTemplates: true,
        },
      ],

      // Disable no-undef for TypeScript — tsc handles this far better.
      // ESLint's no-undef doesn't understand TS globals, JSX automatic runtime,
      // or type-only imports, causing false positives (e.g. 'React' is not defined).
      // See: https://typescript-eslint.io/troubleshooting/faqs/eslint
      "no-undef": "off",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    plugins: {
      "vikini-design": vikiniDesignPlugin,
    },
    rules: {
      "vikini-design/no-raw-tailwind-colors": "error",
      "vikini-design/no-legacy-tokens": "error",
      "vikini-design/no-sub-12px-text": "error",
      "vikini-design/no-px-font-size": "error",
      "vikini-design/no-dead-shadcn-classes": "error",
    },
  },
  {
    files: ["src/**/*.tsx"],
    ignores: [
      "**/*.test.tsx",
      "**/*.spec.tsx",
      "src/app/features/sidebar/components/SidebarSection.tsx",
    ],
    plugins: {
      "vikini-design": vikiniDesignPlugin,
    },
    rules: {
      "vikini-design/no-uppercase": "error",
    },
  },
  {
    files: ["tests/e2e/**/*.{ts,tsx}"],
    rules: {
      // Playwright's fixture callback parameter `use` is not `React.use()`
      "react-hooks/rules-of-hooks": "off",
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "dist/**",
      "build/**",
      "coverage/**",
      "reports/**",
      "stryker-tmp/**",
      ".stryker-tmp/**",
      ".agents/**",
      ".claude/worktrees/**",
      "*.config.{js,mjs,ts}",
      "inspect_ai.ts",
      "src/types/database.types.ts",
    ],
  },
];
