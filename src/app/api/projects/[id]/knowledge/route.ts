/**
 * Knowledge API Routes for a Project
 * GET: List documents in project (with opportunistic cleanup)
 * POST: Upload new document (pre-insert check, strict 400 rejection for embedding_model)
 * DELETE: Delete a document
 */
export const maxDuration = 60;

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import {
  getProjectDocuments,
  uploadDocument,
  deleteDocument,
  cleanupStuckProcessingDocuments,
} from "@/lib/features/projects/knowledge.server";
import { getProject, verifyProjectOwnership } from "@/lib/features/projects/projects.server";
import { ValidationError, NotFoundError, AppError, RateLimitError } from "@/lib/utils/errors";
import { success, errorFromAppError, error, rateLimitError } from "@/lib/utils/apiResponse";
import { readBoundedJsonBody } from "@/lib/utils/requestBody";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import { isSupportedFileType, ALL_SUPPORTED_EXTENSIONS } from "@/types/projects";
import {
  extractDocumentText,
  isBinaryCorruptText,
  stripNulCharacters,
} from "@/lib/features/files/documentParsers";
import { uploadDocumentSchema } from "../../validators";

const routeLogger = logger.withContext("api/projects/[id]/knowledge");

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/projects/[id]/knowledge - List documents in project
 */
export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const { userId } = await requireApprovedUser();
    const rl = await consumeRateLimit(`knowledge-read:${userId}`, {
      limit: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return rateLimitError("Too many requests", rl.retryAfterSeconds);
    }
    const { id: projectId } = await params;

    // 1. Verify project exists and user owns it
    const project = await getProject(projectId, userId);
    if (!project) {
      throw new NotFoundError("Project");
    }

    // 2. Opportunistic cleanup for stuck processing documents in this project (non-blocking)
    try {
      await cleanupStuckProcessingDocuments(projectId);
    } catch (cleanupErr) {
      routeLogger.warn("Opportunistic cleanup failed, continuing", { error: cleanupErr });
    }

    const documents = await getProjectDocuments(projectId, userId);

    return success({
      documents,
      project_id: projectId,
      storage_used_bytes: project.storage_bytes,
    });
  } catch (err: unknown) {
    routeLogger.error("Failed to list documents", err);
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to fetch documents", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

/**
 * POST /api/projects/[id]/knowledge - Upload a document
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const { userId } = await requireApprovedUser();
    const rl = await consumeRateLimit(`knowledge-upload:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests. Please wait.", rl.retryAfterSeconds);
    }
    const { id: projectId } = await params;

    // Verify project exists and user owns it (lightweight 1-query check)
    const owned = await verifyProjectOwnership(projectId, userId);
    if (!owned) {
      throw new NotFoundError("Project");
    }

    // 4.5MB ceiling check on Content-Length (M-12, m-18)
    const contentLength = req.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > 4.5 * 1024 * 1024) {
      return error("Payload exceeds 4.5MB limit", HTTP_STATUS.PAYLOAD_TOO_LARGE);
    }

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();

      // Strict Rejection 400: embedding_model is immutable
      if (form.has("embedding_model")) {
        throw new ValidationError("embedding_model cannot be specified for knowledge uploads");
      }

      const file = form.get("file");
      if (!file || !(file instanceof File)) {
        throw new ValidationError("Missing file");
      }

      if (!isSupportedFileType(file.name)) {
        throw new ValidationError(
          `Unsupported file type. Allowed: ${ALL_SUPPORTED_EXTENSIONS.join(", ")}`
        );
      }

      if (file.size > 4 * 1024 * 1024) {
        throw new ValidationError("File size exceeds 4MB limit");
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const text = await extractDocumentText(buffer, file.type, file.name, 400000);
      if (!text || isBinaryCorruptText(text)) {
        throw new ValidationError("Could not extract clean text from document");
      }

      const isTruncated = text.length >= 400000;

      const document = await uploadDocument({
        projectId,
        userId,
        filename: file.name,
        content: text,
        mimeType: file.type || "text/plain",
      });

      routeLogger.info(`Uploaded document via multipart: ${document.filename} (${document.id})`);
      return success({ document, truncated: isTruncated }, HTTP_STATUS.CREATED);
    }

    // JSON branch (bounded stream read prevents chunked payload bypass — MINOR-01)
    const rawBody = await readBoundedJsonBody(req, Math.floor(4.5 * 1024 * 1024));

    // Strict Rejection 400: embedding_model is immutable and cannot be specified
    if (rawBody && typeof rawBody === "object" && "embedding_model" in rawBody) {
      throw new ValidationError("embedding_model cannot be specified for knowledge uploads");
    }

    let parsed;
    try {
      parsed = uploadDocumentSchema.parse(rawBody);
    } catch (e: unknown) {
      if (e instanceof z.ZodError) {
        throw new ValidationError(`Invalid request: ${e.issues[0].message}`);
      }
      throw new ValidationError("Invalid request body");
    }

    // Validate file type
    if (!isSupportedFileType(parsed.filename)) {
      throw new ValidationError(
        `Unsupported file type. Allowed: ${ALL_SUPPORTED_EXTENSIONS.join(", ")}`
      );
    }

    const cleanedContent = stripNulCharacters(parsed.content);
    if (!cleanedContent.trim() || isBinaryCorruptText(cleanedContent)) {
      throw new ValidationError("Could not extract clean text from document");
    }

    const document = await uploadDocument({
      projectId,
      userId,
      filename: parsed.filename,
      content: cleanedContent,
      mimeType: parsed.mimeType,
    });

    routeLogger.info(`Uploaded document via json: ${document.filename} (${document.id})`);
    return success({ document }, HTTP_STATUS.CREATED);
  } catch (err: unknown) {
    routeLogger.error(
      `Failed to upload document (content-length: ${req.headers.get("content-length")})`,
      err
    );
    if (err instanceof AppError) return errorFromAppError(err);
    if (err instanceof Error && err.message.includes("limit")) {
      return error(err.message, HTTP_STATUS.FORBIDDEN);
    }
    if (err instanceof Error && err.message.includes("Storage")) {
      return error(err.message, HTTP_STATUS.FORBIDDEN);
    }
    return error("Failed to upload document", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

/**
 * DELETE /api/projects/[id]/knowledge?documentId=xxx - Delete a document
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const { userId } = await requireApprovedUser();
    const rl = await consumeRateLimit(`knowledge-delete:${userId}`, {
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return rateLimitError("Too many requests", rl.retryAfterSeconds);
    }
    const { id: projectId } = await params;

    // Verify project exists and user owns it
    const owned = await verifyProjectOwnership(projectId, userId);
    if (!owned) {
      throw new NotFoundError("Project");
    }

    // Get documentId from query params
    const documentId = req.nextUrl.searchParams.get("documentId");
    if (!documentId) {
      throw new ValidationError("documentId is required");
    }

    await deleteDocument(documentId, userId, projectId);

    routeLogger.info(`Deleted document: ${documentId}`);
    return success({ deleted: true });
  } catch (err: unknown) {
    routeLogger.error("Failed to delete document", err);
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to delete document", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}
