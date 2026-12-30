// /lib/utils/envValidation.ts

import { z } from "zod";
import { logger } from "./logger";

const envLogger = logger.withContext("envValidation");

// Helper to pick first available env var (supports aliases)
function pickFirstEnv(keys: string[]): string | undefined {
  for (const k of keys) {
    const v = process.env[k];
    if (v && String(v).trim()) return String(v).trim();
  }
  return undefined;
}

// Schema for required environment variables
const requiredEnvSchema = z.object({
  // Supabase (accepts aliases)
  supabaseUrl: z.string().url(),
  supabaseServiceKey: z.string().min(1),

  // NextAuth
  nextAuthSecret: z.string().min(1),
  googleClientId: z.string().min(1),
  googleClientSecret: z.string().min(1),

  // Gemini API
  geminiApiKey: z.string().min(1),

  // Data Encryption (CRITICAL: Required for security)
  dataEncryptionKey: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "DATA_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)"),
});

// Schema for optional environment variables
const optionalEnvSchema = z
  .object({
    // NextAuth URL
    nextAuthUrl: z.string().url().optional(),
    authTrustHost: z.string().optional(),

    // Whitelist
    whitelistEmails: z.string().optional(),

    // Redis (Upstash)
    upstashRedisUrl: z.string().url().optional(),
    upstashRedisToken: z.string().optional(),

    // App Environment
    appEnv: z.enum(["development", "production", "test"]).optional(),

    // Features
    webSearchEnabled: z.string().optional(),
    urlContextEnabled: z.string().optional(),
    decisionsApiEnabled: z.string().optional(),
    decisionsTimeoutMs: z.string().optional(),

    // Attachments
    attachmentsBucket: z.string().optional(),
    attachmentsTtlHours: z.string().optional(),
    attachmentsCronSecret: z.string().optional(),

    // Attachment Limits
    attachMaxTextBytes: z.string().optional(),
    attachMaxImageBytes: z.string().optional(),
    attachMaxFilesPerConv: z.string().optional(),
    attachMaxTotalBytesPerConv: z.string().optional(),

    // Safety Settings
    geminiSafetySettingsJson: z.string().optional(),

    // OpenUncensored API
    openUncensoredApiKey: z.string().optional(),

    // Venice AI API
    veniceApiKey: z.string().optional(),
  })
  .passthrough(); // Allow other env vars

// Non-fatal Zod 4 schemas for optional alerting vars (NEVER throw inside validateEnv() so
// production cold-start via src/lib/env.ts:20-21 can never crash due to a typo in alerting config).
const positiveIntStringSchema = z.string().regex(/^[1-9]\d*$/);

const errorAlertWebhookUrlSchema = z
  .string()
  .url()
  .refine((raw) => {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "https:") return false;
      if (parsed.username || parsed.password) return false;
      if (
        parsed.hostname.toLowerCase() === "api.telegram.org" &&
        /^\/bot[^/]+\/sendMessage$/i.test(parsed.pathname)
      ) {
        return Boolean(parsed.searchParams.get("chat_id")?.trim());
      }
      return true;
    } catch {
      return false;
    }
  });

function parseOptionalAlertEnv(
  envName: string,
  rawValue: string | undefined,
  schema: z.ZodType<string>,
  hint: string
): string | undefined {
  if (rawValue === undefined) return undefined;
  const result = schema.safeParse(rawValue);
  if (!result.success) {
    // SECURITY: NEVER log rawValue (could contain webhook tokens/secrets)
    envLogger.warn(`Ignoring invalid optional env var ${envName}: ${hint}`);
    return undefined;
  }
  return result.data;
}

interface ValidatedEnv {
  // Required
  supabaseUrl: string;
  supabaseServiceKey: string;
  nextAuthSecret: string;
  googleClientId: string;
  googleClientSecret: string;
  geminiApiKey: string;
  dataEncryptionKey: string;

  // Optional
  nextAuthUrl?: string;
  authTrustHost?: string;
  whitelistEmails?: string;
  upstashRedisUrl?: string;
  upstashRedisToken?: string;
  appEnv?: "development" | "production" | "test";
  webSearchEnabled?: string;
  urlContextEnabled?: string;
  decisionsApiEnabled?: string;
  decisionsTimeoutMs?: string;
  attachmentsBucket?: string;
  attachmentsTtlHours?: string;
  attachmentsCronSecret?: string;
  attachMaxTextBytes?: string;
  attachMaxImageBytes?: string;
  attachMaxFilesPerConv?: string;
  attachMaxTotalBytesPerConv?: string;
  geminiSafetySettingsJson?: string;
  openUncensoredApiKey?: string;
  veniceApiKey?: string;
  errorAlertWebhookUrl?: string;
  errorAlertThreshold?: string;
  errorAlertWindowSeconds?: string;
  errorAlertCooldownSeconds?: string;
}

/**
 * Validates environment variables at app startup.
 * Throws error if required variables are missing or invalid.
 *
 * @returns Validated environment variables
 * @throws Error if validation fails
 */
export function validateEnv(): ValidatedEnv {
  // Normalize env vars (support aliases)
  const normalizedEnv = {
    supabaseUrl: pickFirstEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]),
    supabaseServiceKey: pickFirstEnv([
      "SUPABASE_SERVICE_ROLE_KEY",
      "SUPABASE_SERVICE_KEY",
      "SUPABASE_SERVICE_ROLE",
      "SUPABASE_SERVICE",
    ]),
    nextAuthSecret: process.env.NEXTAUTH_SECRET,
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
    geminiApiKey: pickFirstEnv(["GEMINI_API_KEY", "GOOGLE_API_KEY"]),
    dataEncryptionKey: process.env.DATA_ENCRYPTION_KEY,
    nextAuthUrl: process.env.NEXTAUTH_URL,
    authTrustHost: process.env.AUTH_TRUST_HOST,
    whitelistEmails: process.env.WHITELIST_EMAILS,
    upstashRedisUrl: process.env.UPSTASH_REDIS_REST_URL,
    upstashRedisToken: process.env.UPSTASH_REDIS_REST_TOKEN,
    appEnv: process.env.NEXT_PUBLIC_APP_ENV,
    webSearchEnabled: process.env.WEB_SEARCH_ENABLED,
    urlContextEnabled: process.env.URL_CONTEXT_ENABLED,
    decisionsApiEnabled: process.env.DECISIONS_API_ENABLED,
    decisionsTimeoutMs: process.env.DECISIONS_TIMEOUT_MS,
    attachmentsBucket: pickFirstEnv(["ATTACHMENTS_BUCKET", "SUPABASE_ATTACHMENTS_BUCKET"]),
    attachmentsTtlHours: pickFirstEnv(["ATTACHMENTS_TTL_HOURS", "ATTACH_TTL_HOURS"]),
    attachmentsCronSecret: process.env.ATTACHMENTS_CRON_SECRET,
    attachMaxTextBytes: process.env.ATTACH_MAX_TEXT_BYTES,
    attachMaxImageBytes: process.env.ATTACH_MAX_IMAGE_BYTES,
    attachMaxFilesPerConv: process.env.ATTACH_MAX_FILES_PER_CONV,
    attachMaxTotalBytesPerConv: process.env.ATTACH_MAX_TOTAL_BYTES_PER_CONV,
    geminiSafetySettingsJson: pickFirstEnv(["GEMINI_SAFETY_SETTINGS_JSON"]),
    openUncensoredApiKey: pickFirstEnv(["OPENUNCENSORED_API_KEY"]),
    veniceApiKey: pickFirstEnv(["VENICE_API_KEY"]),
  };

  try {
    // Validate required vars
    const required = requiredEnvSchema.parse({
      supabaseUrl: normalizedEnv.supabaseUrl,
      supabaseServiceKey: normalizedEnv.supabaseServiceKey,
      nextAuthSecret: normalizedEnv.nextAuthSecret,
      googleClientId: normalizedEnv.googleClientId,
      googleClientSecret: normalizedEnv.googleClientSecret,
      geminiApiKey: normalizedEnv.geminiApiKey,
      dataEncryptionKey: normalizedEnv.dataEncryptionKey,
    });

    // Validate optional vars (won't throw if missing)
    const optional = optionalEnvSchema.parse(normalizedEnv);

    // Non-fatal validation for optional alerting vars (kept outside normalizedEnv/.passthrough())
    const errorAlertWebhookUrl = parseOptionalAlertEnv(
      "ERROR_ALERT_WEBHOOK_URL",
      pickFirstEnv(["ERROR_ALERT_WEBHOOK_URL"]),
      errorAlertWebhookUrlSchema,
      "must be https:// without credentials (and include chat_id for Telegram sendMessage)"
    );
    const errorAlertThreshold = parseOptionalAlertEnv(
      "ERROR_ALERT_THRESHOLD",
      pickFirstEnv(["ERROR_ALERT_THRESHOLD"]),
      positiveIntStringSchema,
      "must be a positive integer"
    );
    const errorAlertWindowSeconds = parseOptionalAlertEnv(
      "ERROR_ALERT_WINDOW_SECONDS",
      pickFirstEnv(["ERROR_ALERT_WINDOW_SECONDS"]),
      positiveIntStringSchema,
      "must be a positive integer"
    );
    const errorAlertCooldownSeconds = parseOptionalAlertEnv(
      "ERROR_ALERT_COOLDOWN_SECONDS",
      pickFirstEnv(["ERROR_ALERT_COOLDOWN_SECONDS"]),
      positiveIntStringSchema,
      "must be a positive integer"
    );

    envLogger.info("Environment variables validated successfully");

    return {
      ...required,
      ...optional,
      errorAlertWebhookUrl,
      errorAlertThreshold,
      errorAlertWindowSeconds,
      errorAlertCooldownSeconds,
    };
  } catch (error: unknown) {
    if (!(error instanceof z.ZodError)) {
      envLogger.error("Unexpected environment validation error:", error);
      throw error instanceof Error ? error : new Error("Environment validation failed");
    }

    envLogger.error("Environment validation failed:", error);

    const missingVars: string[] = [];
    error.issues.forEach((err: z.ZodIssue) => {
      const field = err.path.join(".");
      missingVars.push(`  - ${field}: ${err.message}`);
    });

    const errorMessage = `Missing or invalid required environment variables:\n${missingVars.join("\n")}\n\nPlease check your .env.local file or environment configuration.`;

    throw new Error(errorMessage);
  }
}

/**
 * Validates environment variables and returns a boolean.
 * Useful for non-critical validation that shouldn't crash the app.
 *
 * @returns true if validation passes, false otherwise
 */
export function validateEnvSafe(): boolean {
  try {
    validateEnv();
    return true;
  } catch {
    return false;
  }
}
