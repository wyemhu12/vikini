/**
 * Projects API Routes
 * GET: List user projects
 * POST: Create new project (strict 400 rejection for embedding_model)
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import {
  getUserProjects,
  createProject,
  getUserTier,
  getTierLimits,
} from "@/lib/features/projects/projects.server";
import { ValidationError, AppError } from "@/lib/utils/errors";
import { success, errorFromAppError, error, rateLimitError } from "@/lib/utils/apiResponse";
import { readBoundedJsonBody } from "@/lib/utils/requestBody";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import { createProjectSchema } from "./validators";

const routeLogger = logger.withContext("api/projects");

/**
 * GET /api/projects - List all projects for current user
 */
export async function GET() {
  try {
    const { userId } = await requireApprovedUser();
    const rl = await consumeRateLimit(`projects-read:${userId}`, { limit: 60, windowSeconds: 60 });
    if (!rl.allowed) {
      return rateLimitError("Too many requests. Please wait.", rl.retryAfterSeconds);
    }

    const [projects, tier] = await Promise.all([getUserProjects(userId), getUserTier(userId)]);

    const limits = getTierLimits(tier);

    return success({
      projects,
      tier,
      limits: {
        maxProjects: limits.maxProjects,
        currentProjects: projects.length,
        maxStorageBytesPerProject: limits.maxStorageBytesPerProject,
      },
    });
  } catch (err: unknown) {
    routeLogger.error("Failed to list projects", err);
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to fetch projects", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

/**
 * POST /api/projects - Create a new project
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();
    const rl = await consumeRateLimit(`projects-write:${userId}`, { limit: 20, windowSeconds: 60 });
    if (!rl.allowed) {
      return rateLimitError("Too many requests. Please wait.", rl.retryAfterSeconds);
    }

    const rawBody = await readBoundedJsonBody(req, 64 * 1024);

    // Strict Rejection 400: embedding_model is not configurable (TC-EMB-01)
    if (rawBody && typeof rawBody === "object" && "embedding_model" in rawBody) {
      throw new ValidationError("embedding_model is not configurable");
    }

    let parsed;
    try {
      parsed = createProjectSchema.parse(rawBody);
    } catch (e: unknown) {
      if (e instanceof z.ZodError) {
        const firstIssue = e.issues[0];
        throw new ValidationError(`${firstIssue.path.join(".")}: ${firstIssue.message}`);
      }
      throw new ValidationError("Invalid request body");
    }

    const project = await createProject(userId, parsed);

    routeLogger.info(`Created project: ${project.name} (${project.id})`);
    return success({ project }, 201);
  } catch (err: unknown) {
    routeLogger.error("Failed to create project", err);
    if (err instanceof AppError) return errorFromAppError(err);
    if (err instanceof Error && err.message.includes("limit")) {
      return error(err.message, HTTP_STATUS.FORBIDDEN);
    }
    if (err instanceof Error && err.message.includes("already exists")) {
      return error(err.message, HTTP_STATUS.BAD_REQUEST);
    }
    return error("Failed to create project", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}
