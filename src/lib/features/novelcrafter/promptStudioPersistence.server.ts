// /lib/features/novelcrafter/promptStudioPersistence.server.ts
// AES-256-GCM encrypted server persistence for Prompt Studio settings with mandatory CAS version.

import { createHash } from "crypto";
import { getTypedSupabaseAdmin } from "@/lib/core/supabase.server";
import { AppError, DatabaseError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { encryptCodexJsonField, GCM_CIPHERTEXT_REGEX } from "./codexEncryption.server";
import { parseEncryptedText } from "@/lib/core/brandedTypes";
import { decryptEncryptedText } from "@/lib/core/encryption";
import {
  createDefaultPromptStudioSettings,
  sanitizePromptStudioSettings,
  type PromptStudioSettings,
} from "./promptStudioSettings";

const persistLogger = logger.withContext("promptStudioPersistence");

export interface PromptStudioCloudSnapshot {
  exists: boolean;
  ownerHash: string;
  settings: PromptStudioSettings;
  version: number;
  updatedAt: string | null;
}

export class StalePromptStudioConflictError extends AppError {
  readonly serverSettings: PromptStudioSettings;
  readonly serverVersion: number;
  readonly updatedAt: string | null;

  constructor(
    serverSettings: PromptStudioSettings,
    serverVersion: number,
    updatedAt: string | null
  ) {
    super(
      `Prompt Studio settings conflict (server version ${serverVersion})`,
      409,
      "STALE_PROMPT_STUDIO_SETTINGS"
    );
    this.name = "StalePromptStudioConflictError";
    this.serverSettings = serverSettings;
    this.serverVersion = serverVersion;
    this.updatedAt = updatedAt;
  }
}

export function computePromptStudioOwnerHash(userId: string): string {
  const canonical = userId.trim().toLowerCase();
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

function decryptPromptStudioSettings(ciphertext: unknown): PromptStudioSettings {
  if (typeof ciphertext !== "string" || !GCM_CIPHERTEXT_REGEX.test(ciphertext)) {
    throw new AppError(
      "Stored Prompt Studio settings ciphertext is corrupted",
      500,
      "PROMPT_STUDIO_CORRUPTED"
    );
  }
  try {
    const parsed = JSON.parse(decryptEncryptedText(parseEncryptedText(ciphertext))) as unknown;
    return sanitizePromptStudioSettings(parsed);
  } catch (err: unknown) {
    persistLogger.error(
      "Failed to decrypt Prompt Studio settings:",
      err instanceof Error ? err.name : "unknown"
    );
    throw new AppError(
      "Failed to decrypt stored Prompt Studio settings",
      500,
      "PROMPT_STUDIO_CORRUPTED"
    );
  }
}

export async function getPromptStudioSettings(userId: string): Promise<PromptStudioCloudSnapshot> {
  const ownerHash = computePromptStudioOwnerHash(userId);
  const supabase = getTypedSupabaseAdmin();
  const { data, error } = await supabase
    .from("user_prompt_studio_settings")
    .select("settings_encrypted, version, updated_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    persistLogger.error("Failed to read Prompt Studio settings:", error.message);
    throw new DatabaseError("Failed to load Prompt Studio settings");
  }

  if (!data) {
    return {
      exists: false,
      ownerHash,
      settings: createDefaultPromptStudioSettings(),
      version: 0,
      updatedAt: null,
    };
  }

  return {
    exists: true,
    ownerHash,
    settings: decryptPromptStudioSettings(data.settings_encrypted),
    version: data.version,
    updatedAt: data.updated_at,
  };
}

export async function savePromptStudioSettings(
  userId: string,
  rawSettings: PromptStudioSettings,
  expectedVersion: number
): Promise<Omit<PromptStudioCloudSnapshot, "exists">> {
  const ownerHash = computePromptStudioOwnerHash(userId);
  const sanitized = sanitizePromptStudioSettings(rawSettings);
  const encrypted = encryptCodexJsonField(sanitized, "promptStudio.settings");
  const nowIso = new Date().toISOString();
  const supabase = getTypedSupabaseAdmin();

  if (expectedVersion === 0) {
    const { data, error } = await supabase
      .from("user_prompt_studio_settings")
      .insert({
        user_id: userId,
        settings_encrypted: encrypted,
        version: 1,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select("version, updated_at")
      .single();

    if (error) {
      if (error.code === "23505") {
        const current = await getPromptStudioSettings(userId);
        throw new StalePromptStudioConflictError(
          current.settings,
          current.version,
          current.updatedAt
        );
      }
      persistLogger.error("Failed to insert Prompt Studio settings:", error.message);
      throw new DatabaseError("Failed to save Prompt Studio settings");
    }

    return {
      ownerHash,
      settings: sanitized,
      version: data.version,
      updatedAt: data.updated_at,
    };
  }

  const nextVersion = expectedVersion + 1;
  const { data, error } = await supabase
    .from("user_prompt_studio_settings")
    .update({
      settings_encrypted: encrypted,
      version: nextVersion,
      updated_at: nowIso,
    })
    .eq("user_id", userId)
    .eq("version", expectedVersion)
    .select("version, updated_at")
    .maybeSingle();

  if (error) {
    persistLogger.error("Failed to update Prompt Studio settings:", error.message);
    throw new DatabaseError("Failed to save Prompt Studio settings");
  }

  if (!data) {
    const current = await getPromptStudioSettings(userId);
    throw new StalePromptStudioConflictError(current.settings, current.version, current.updatedAt);
  }

  return {
    ownerHash,
    settings: sanitized,
    version: data.version,
    updatedAt: data.updated_at,
  };
}
