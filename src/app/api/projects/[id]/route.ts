/**
 * Single Project API Routes
 * GET: Get project details
 * PATCH: Update project (strict 400 rejection for embedding_model)
 * DELETE: Delete project and unconditionally cascade-delete its conversations (D10-F06)
 */
export const maxDuration = 60;

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { runWithRequestContext } from "@/lib/core/requestContext.server";
import { deleteConversation } from "@/lib/features/chat/conversations";
import { getProject, updateProject, deleteProject } from "@/lib/features/projects/projects.server";
import { ValidationError, NotFoundError, AppError } from "@/lib/utils/errors";
import { success, errorFromAppError, error, rateLimitError } from "@/lib/utils/apiResponse";
import { readBoundedJsonBody } from "@/lib/utils/requestBody";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import { updateProjectSchema } from "../validators";

const routeLogger = logger.withContext("api/projects/[id]");

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/projects/[id] - Get project details with stats
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  return runWithRequestContext(req, async () => {
    try {
      const { userId } = await requireApprovedUser();
      const rl = await consumeRateLimit(`projects-read:${userId}`, {
        limit: 60,
        windowSeconds: 60,
      });
      if (!rl.allowed) {
        return rateLimitError("Too many requests", rl.retryAfterSeconds);
      }
      const { id: projectId } = await params;

      const project = await getProject(projectId, userId);
      if (!project) {
        throw new NotFoundError("Project");
      }

      return success({ project });
    } catch (err: unknown) {
      routeLogger.error("Failed to get project", err);
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to fetch project", HTTP_STATUS.INTERNAL_SERVER_ERROR);
    }
  });
}

/**
 * PATCH /api/projects/[id] - Update project
 */
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  return runWithRequestContext(req, async () => {
    try {
      const { userId } = await requireApprovedUser();
      const rl = await consumeRateLimit(`projects-write:${userId}`, {
        limit: 20,
        windowSeconds: 60,
      });
      if (!rl.allowed) {
        return rateLimitError("Too many requests", rl.retryAfterSeconds);
      }
      const { id: projectId } = await params;

      const rawBody = await readBoundedJsonBody(req, 64 * 1024);

      // Strict Rejection 400: embedding_model is immutable and cannot be updated (TC-EMB-02)
      if (rawBody && typeof rawBody === "object" && "embedding_model" in rawBody) {
        throw new ValidationError("embedding_model is immutable and cannot be updated");
      }

      let parsed;
      try {
        parsed = updateProjectSchema.parse(rawBody);
      } catch (e: unknown) {
        if (e instanceof z.ZodError) {
          const firstIssue = e.issues[0];
          throw new ValidationError(`${firstIssue.path.join(".")}: ${firstIssue.message}`);
        }
        throw new ValidationError("Invalid request body");
      }

      const project = await updateProject(projectId, userId, parsed);

      routeLogger.info(`Updated project: ${project.name} (${project.id})`);
      return success({ project });
    } catch (err: unknown) {
      routeLogger.error("Failed to update project", err);
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to update project", HTTP_STATUS.INTERNAL_SERVER_ERROR);
    }
  });
}

/**
 * DELETE /api/projects/[id] - Delete project and unconditionally cascade-delete all project conversations
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  return runWithRequestContext(req, async () => {
    try {
      const { userId } = await requireApprovedUser();
      const rl = await consumeRateLimit(`project-delete:${userId}`, {
        limit: 10,
        windowSeconds: 60,
      });
      if (!rl.allowed) {
        return rateLimitError("Too many delete requests", rl.retryAfterSeconds);
      }

      const { id: projectId } = await params;

      // Verify project exists
      const existing = await getProject(projectId, userId);
      if (!existing) {
        throw new NotFoundError("Project");
      }

      await deleteProject(projectId, userId, {
        deleteConversationById: deleteConversation,
      });

      routeLogger.info(`Deleted project: ${existing.name} (${projectId})`);
      return success({ deleted: true });
    } catch (err: unknown) {
      routeLogger.error("Failed to delete project", err);
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to delete project", HTTP_STATUS.INTERNAL_SERVER_ERROR);
    }
  });
}
