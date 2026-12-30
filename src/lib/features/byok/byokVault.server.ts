// /lib/features/byok/byokVault.server.ts
// Server-only AES-256-GCM encrypted vault for user Gemini BYOK API keys stored in public.user_byok_keys.

import { parseEncryptedText } from "@/lib/core/brandedTypes";
import { decryptEncryptedText, encryptText } from "@/lib/core/encryption";
import { getTypedSupabaseAdmin } from "@/lib/core/supabase.server";
import { AppError, ServiceUnavailableError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import {
  BYOK_PROVIDER_GEMINI,
  formatRedactedError,
  maskGeminiApiKey,
  validateGeminiApiKeyFormat,
  type ByokStatusDto,
} from "@/lib/core/byokHelpers";

const vaultLogger = logger.withContext("byokVault");

export const BYOK_GCM_CIPHERTEXT_REGEX = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/;

function normalizeUserId(userId: string): string {
  const uid = typeof userId === "string" ? userId.trim().toLowerCase() : "";
  if (!uid) {
    throw new ValidationError("Invalid user identifier");
  }
  return uid;
}

function emptyStatus(): ByokStatusDto {
  return { configured: false, keyHint: null, updatedAt: null };
}

/**
 * Returns non-sensitive BYOK status metadata without selecting encrypted_key.
 */
export async function getUserByokStatus(userId: string): Promise<ByokStatusDto> {
  const uid = normalizeUserId(userId);
  const supabase = getTypedSupabaseAdmin();
  const { data, error } = await supabase
    .from("user_byok_keys")
    .select("key_hint, updated_at")
    .eq("user_id", uid)
    .eq("provider", BYOK_PROVIDER_GEMINI)
    .maybeSingle();

  if (error) {
    vaultLogger.error(`Failed to read BYOK status: ${formatRedactedError(error)}`);
    throw new ServiceUnavailableError("Failed to read API key status");
  }

  if (!data) return emptyStatus();
  return {
    configured: true,
    keyHint: data.key_hint,
    updatedAt: data.updated_at,
  };
}

/**
 * Decrypts and returns the user's Gemini BYOK key for server-side SDK calls only.
 * Fail-closed: rejects non-GCM ciphertext or invalid decrypted values without plaintext fallback.
 */
export async function resolveUserByokKey(userId: string): Promise<string | null> {
  const uid = normalizeUserId(userId);
  const supabase = getTypedSupabaseAdmin();
  const { data, error } = await supabase
    .from("user_byok_keys")
    .select("encrypted_key")
    .eq("user_id", uid)
    .eq("provider", BYOK_PROVIDER_GEMINI)
    .maybeSingle();

  if (error) {
    vaultLogger.error(`Failed to query BYOK vault: ${formatRedactedError(error)}`);
    throw new ServiceUnavailableError("Failed to access API key vault");
  }

  if (!data) return null;

  const storedCipher = data.encrypted_key;
  if (typeof storedCipher !== "string" || !BYOK_GCM_CIPHERTEXT_REGEX.test(storedCipher)) {
    vaultLogger.error("Stored BYOK entry failed GCM ciphertext format check");
    throw new AppError(
      "Stored Gemini API key is invalid or corrupted. Please re-save your key in Settings.",
      500,
      "BYOK_VAULT_CORRUPTED"
    );
  }

  let decrypted: string;
  try {
    decrypted = decryptEncryptedText(parseEncryptedText(storedCipher));
  } catch (err: unknown) {
    vaultLogger.error(`Failed to decrypt BYOK entry: ${formatRedactedError(err)}`);
    throw new AppError(
      "Stored Gemini API key is invalid or corrupted. Please re-save your key in Settings.",
      500,
      "BYOK_VAULT_CORRUPTED"
    );
  }

  if (!validateGeminiApiKeyFormat(decrypted)) {
    vaultLogger.error("Decrypted BYOK value failed Gemini API key format validation");
    throw new AppError(
      "Stored Gemini API key is invalid or corrupted. Please re-save your key in Settings.",
      500,
      "BYOK_VAULT_CORRUPTED"
    );
  }

  return decrypted;
}

/**
 * Validates, encrypts (AES-256-GCM), and upserts the user's Gemini BYOK API key.
 */
export async function saveUserByokKey(userId: string, rawKey: string): Promise<ByokStatusDto> {
  const uid = normalizeUserId(userId);
  const trimmed = typeof rawKey === "string" ? rawKey.trim() : "";
  if (!validateGeminiApiKeyFormat(trimmed)) {
    throw new ValidationError("Invalid Gemini API key format");
  }

  let encrypted: string;
  try {
    encrypted = encryptText(trimmed);
  } catch (err: unknown) {
    vaultLogger.error(`Failed to encrypt BYOK key: ${formatRedactedError(err)}`);
    throw new AppError("Failed to encrypt API key", 500, "ENCRYPTION_ERROR");
  }

  if (!BYOK_GCM_CIPHERTEXT_REGEX.test(encrypted)) {
    vaultLogger.error("Encrypted BYOK output did not match GCM 3-part format");
    throw new AppError("Failed to encrypt API key", 500, "ENCRYPTION_ERROR");
  }

  const keyHint = maskGeminiApiKey(trimmed);
  const nowIso = new Date().toISOString();
  const supabase = getTypedSupabaseAdmin();
  const { data, error } = await supabase
    .from("user_byok_keys")
    .upsert(
      {
        user_id: uid,
        provider: BYOK_PROVIDER_GEMINI,
        encrypted_key: encrypted,
        key_hint: keyHint,
        updated_at: nowIso,
      },
      { onConflict: "user_id,provider" }
    )
    .select("key_hint, updated_at")
    .single();

  if (error || !data) {
    vaultLogger.error(`Failed to save BYOK key: ${formatRedactedError(error)}`);
    throw new ServiceUnavailableError("Failed to save API key");
  }

  return {
    configured: true,
    keyHint: data.key_hint,
    updatedAt: data.updated_at,
  };
}

/**
 * Deletes the user's Gemini BYOK key idempotently.
 */
export async function deleteUserByokKey(userId: string): Promise<ByokStatusDto> {
  const uid = normalizeUserId(userId);
  const supabase = getTypedSupabaseAdmin();
  const { error } = await supabase
    .from("user_byok_keys")
    .delete()
    .eq("user_id", uid)
    .eq("provider", BYOK_PROVIDER_GEMINI);

  if (error) {
    vaultLogger.error(`Failed to delete BYOK key: ${formatRedactedError(error)}`);
    throw new ServiceUnavailableError("Failed to delete API key");
  }

  return emptyStatus();
}
