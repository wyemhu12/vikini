import { NextRequest } from "next/server";
import { auth } from "@/lib/features/auth/auth";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { REFERENCE_IMAGE_BUCKET } from "@/lib/features/image-gen/referenceImageStorage";
import { MAX_SVG_READ_BYTES, sanitizeSvgMarkup } from "@/lib/features/image-gen/svgSanitizer";
import { UUID_REGEX } from "@/lib/utils/constants";
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/utils/errors";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const routeLogger = logger.withContext("GET /api/image-studio/svg/[messageId]");

function isOwnedSvgPath(storagePath: string, userId: string): boolean {
  if (!storagePath || typeof storagePath !== "string") return false;
  const trimmed = storagePath.trim();
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f\\]/.test(trimmed) || trimmed.includes("..")) {
    return false;
  }
  return trimmed.startsWith(`${userId}/`);
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ messageId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      throw new UnauthorizedError();
    }
    const userId = session.user.email.toLowerCase();

    const { messageId } = await params;
    if (!messageId || !UUID_REGEX.test(messageId)) {
      throw new ValidationError("Invalid message ID");
    }

    const rl = await consumeRateLimit(`image-studio-svg:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many SVG preview requests. Please wait.");
    }

    const supabase = getSupabaseAdmin();
    const { data: msg, error: fetchError } = await supabase
      .from("messages")
      .select(
        `
        id,
        meta,
        conversations!messages_conversation_id_fkey!inner(user_id)
      `
      )
      .eq("id", messageId)
      .single();

    if (fetchError || !msg) {
      throw new NotFoundError("Message");
    }

    const conversation = msg.conversations as unknown as { user_id: string };
    if (conversation.user_id !== userId) {
      throw new ForbiddenError("You do not have permission to access this SVG");
    }

    const meta = msg.meta as {
      svgAsset?: { storagePath?: string; downloadUrl?: string };
    } | null;
    const svgPath = meta?.svgAsset?.storagePath;
    if (!svgPath) {
      throw new NotFoundError("SVG asset");
    }

    if (!isOwnedSvgPath(svgPath, userId)) {
      throw new ForbiddenError("SVG storage path ownership check failed");
    }

    const { data: blob, error: dlError } = await supabase.storage
      .from(REFERENCE_IMAGE_BUCKET)
      .download(svgPath);

    if (dlError || !blob) {
      throw new NotFoundError("SVG file");
    }

    if (blob.size <= 0 || blob.size > MAX_SVG_READ_BYTES) {
      throw new AppError("SVG file exceeds 5 MB read safety limit", 413, "SVG_TOO_LARGE");
    }

    const rawText = await blob.text();
    const sanitized = sanitizeSvgMarkup(rawText);

    const { data: signed } = await supabase.storage
      .from(REFERENCE_IMAGE_BUCKET)
      .createSignedUrl(svgPath, 3600, { download: "vikini-layered.svg" });

    return success({
      sanitizedSvg: sanitized.sanitizedSvg,
      dataUri: sanitized.dataUri,
      layerTree: sanitized.layerTree,
      sizeBytes: sanitized.sizeBytes,
      downloadUrl: signed?.signedUrl || meta?.svgAsset?.downloadUrl || "",
    });
  } catch (err: unknown) {
    routeLogger.error("SVG Read Route Error:", err);
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to load SVG asset", 500);
  }
}
