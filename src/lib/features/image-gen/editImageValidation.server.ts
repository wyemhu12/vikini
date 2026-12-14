import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ALLOWED_IMAGE_MIME_TYPES } from "@/lib/core/ssrfGuard.server";
import { ALLOWED_EDIT_IMAGE_MODELS } from "@/lib/utils/constants";
import { ForbiddenError, ValidationError } from "@/lib/utils/errors";
import type { ResolvedReferenceImage } from "./core/types";
import { customDimensionsSchema } from "./generateImageValidation.server";
import { ALL_ASPECT_RATIOS } from "./modelCapabilities";
import { detectImageMimeFromBytes, MAX_STUDIO_REF_IMAGE_COUNT } from "./referenceImageStorage";

const MAX_BASE64_IMAGE_CHARS = 14_000_000;
const MAX_DECODED_IMAGE_BYTES = 10 * 1024 * 1024;
const DATA_IMAGE_URI_REGEX = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i;

export const editTurnSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().optional(),
  storagePath: z.string().max(500).optional(),
  imageUrl: z.string().optional(),
  imageBase64: z
    .string()
    .max(MAX_BASE64_IMAGE_CHARS, "Image payload exceeds 10MB limit")
    .refine((val) => {
      if (!/^data:/i.test(val)) return true;
      const match = DATA_IMAGE_URI_REGEX.exec(val);
      return Boolean(match && ALLOWED_IMAGE_MIME_TYPES.has(match[1].toLowerCase()));
    }, "Unsupported or malformed data URI image format")
    .optional(),
  imageMimeType: z
    .string()
    .refine((val) => ALLOWED_IMAGE_MIME_TYPES.has(val.trim().toLowerCase()), "Unsupported MIME")
    .optional(),
  thoughtSignature: z.string().optional(),
});

export const editImageMultiSchema = z
  .object({
    conversationId: z.string().uuid("Invalid conversation ID"),
    prompt: z.string().max(10000).optional(),
    editHistory: z.array(editTurnSchema).min(1).max(20).optional(),
    parentMessageId: z.string().uuid().optional(),
    previousInteractionId: z.string().min(1).max(256).optional(),
    baseImageStoragePath: z.string().min(1).max(512).optional(),
    maskStoragePath: z.string().min(1).max(512).optional(),
    batchSize: z.number().int().min(1).max(4).optional(),
    options: z
      .object({
        model: z.enum(ALLOWED_EDIT_IMAGE_MODELS).optional(),
        aspectRatio: z.enum(["auto", ...ALL_ASPECT_RATIOS]).optional(),
        customDimensions: customDimensionsSchema.optional(),
        resolution: z.enum(["0.5K", "1K", "2K", "4K", "8K"]).optional(),
        mimeType: z.enum(["image/png", "image/jpeg"]).optional(),
        background: z.enum(["auto", "transparent", "opaque"]).optional(),
        thinkingLevel: z.enum(["minimal", "medium", "high"]).optional(),
        searchTypes: z
          .array(z.enum(["web_search", "image_search"]))
          .max(2)
          .optional(),
        numberOfImages: z.number().int().min(1).max(4).optional(),
        referenceImagePaths: z
          .array(z.string().min(1).max(512))
          .max(MAX_STUDIO_REF_IMAGE_COUNT)
          .optional(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    const totalInputs =
      (data.baseImageStoragePath ? 1 : 0) +
      (data.maskStoragePath ? 1 : 0) +
      (data.options?.referenceImagePaths?.length ?? 0);
    if (totalInputs > MAX_STUDIO_REF_IMAGE_COUNT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options", "referenceImagePaths"],
        message: `Maximum ${MAX_STUDIO_REF_IMAGE_COUNT} input items allowed`,
      });
    }
  });

export function decodeBase64Turn(turn: z.infer<typeof editTurnSchema>): ResolvedReferenceImage {
  const raw = turn.imageBase64 || "";
  const match = DATA_IMAGE_URI_REGEX.exec(raw);
  const buffer = Buffer.from(match ? match[2] : raw, "base64");
  if (buffer.byteLength <= 0 || buffer.byteLength > MAX_DECODED_IMAGE_BYTES) {
    throw new ValidationError("Decoded image exceeds 10MB limit or is empty");
  }
  const detectedMime = detectImageMimeFromBytes(buffer);
  if (!detectedMime) {
    throw new ValidationError("Unsupported or spoofed image data");
  }
  return { buffer, mimeType: detectedMime, sizeBytes: buffer.byteLength };
}

export async function resolveParentEditDepth(
  supabase: SupabaseClient,
  conversationId: string,
  parentMessageId: string | undefined,
  editHistory: ReadonlyArray<z.infer<typeof editTurnSchema>> | undefined
): Promise<number> {
  if (parentMessageId) {
    const { data, error } = await supabase
      .from("messages")
      .select("id, conversation_id, meta")
      .eq("id", parentMessageId)
      .maybeSingle();

    if (error || !data) {
      throw new ForbiddenError("Parent message not found or not accessible");
    }
    const row = data as { conversation_id?: string; meta?: { editDepth?: unknown } | null };
    if (row.conversation_id !== conversationId) {
      throw new ForbiddenError("Parent message does not belong to this conversation");
    }
    const parentDepth = typeof row.meta?.editDepth === "number" ? row.meta.editDepth : 0;
    return Math.max(1, parentDepth + 1);
  }
  return Math.max(1, (editHistory?.filter((t) => t.role === "model").length ?? 0) + 1);
}
