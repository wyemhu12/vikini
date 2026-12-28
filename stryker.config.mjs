/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
const config = {
  packageManager: "npm",
  testRunner: "vitest",
  plugins: ["@stryker-mutator/vitest-runner"],
  coverageAnalysis: "perTest",
  tempDirName: "stryker-tmp",
  cleanTempDir: "always",
  concurrency: 2,
  reporters: ["clear-text", "progress", "html"],
  htmlReporter: {
    fileName: "reports/mutation/mutation.html",
  },
  thresholds: {
    high: 85,
    low: 75,
    break: null, // On-demand advisory; targeted CI/smoke checks verify score >= 80%
  },
  vitest: {
    configFile: "vitest.config.ts",
    related: true,
  },
  mutate: [
    "src/lib/core/brandedTypes.ts",
    "src/lib/core/batchGenQuota.ts",
    "src/lib/core/limits.ts",
    "src/lib/core/encryption.ts",
    "src/lib/core/ssrfGuard.server.ts",
    "src/lib/utils/xssProtection.ts",
  ],
  ignorePatterns: [
    ".next",
    "out",
    "coverage",
    "reports",
    "stryker-tmp",
    ".stryker-tmp",
    "playwright-report",
    "test-results",
    "docs",
    "public",
    "supabase",
    "tests/e2e",
    ".claude",
    ".agents",
    ".git",
  ],
};

export default config;
