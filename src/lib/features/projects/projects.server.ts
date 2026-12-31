/**
 * Projects Server-Side Operations
 * CRUD operations for projects with tier limit enforcement
 * Uses Typed Supabase Client and immutable gemini-embedding-2 model
 */
import { getTypedSupabaseAdmin } from "@/lib/core/supabase.server";
import type { Tables } from "@/types/database.types";
import {
  Project,
  ProjectWithStats,
  CreateProjectInput,
  UpdateProjectInput,
  PROJECT_LIMITS,
  UserTier,
} from "@/types/projects";
import { logger } from "@/lib/utils/logger";
import {
  AccessPendingError,
  NotFoundError,
  ServiceUnavailableError,
  UserBlockedError,
  ValidationError,
} from "@/lib/utils/errors";

const projectLogger = logger.withContext("projects");

/**
 * Maps database project row to domain Project model.
 * Always normalizes embedding_model to "gemini-embedding-2" and guarantees fallback defaults.
 */
export function toProject(row: Tables<"projects">): Project {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    description: row.description,
    icon: row.icon || "📁",
    color: row.color || "#6366f1",
    embedding_model: "gemini-embedding-2",
    created_at: row.created_at || "",
    updated_at: row.updated_at || "",
  };
}

// ============================================
// TIER DETECTION
// ============================================
export async function getUserTier(userId: string): Promise<UserTier> {
  const supabase = getTypedSupabaseAdmin();

  const { data, error } = await supabase
    .from("profiles")
    .select("rank, is_blocked")
    .eq("email", userId)
    .maybeSingle();

  if (error) {
    throw new ServiceUnavailableError("Unable to verify user tier");
  }
  if (!data || !data.rank) {
    throw new AccessPendingError();
  }
  if (data.is_blocked === true) {
    throw new UserBlockedError();
  }

  const rank = String(data.rank).toLowerCase();
  if (rank === "admin") return "admin";
  if (rank === "pro") return "pro";
  if (rank === "basic") return "basic";
  throw new AccessPendingError();
}

export function getTierLimits(tier: UserTier) {
  return PROJECT_LIMITS[tier];
}

// ============================================
// PROJECT CRUD
// ============================================

const BULK_STATS_PAGE_SIZE = 1000;
const BULK_STATS_MAX_PAGES = 10;

async function fetchBulkConversationCounts(projectIds: string[]): Promise<Map<string, number>> {
  const supabase = getTypedSupabaseAdmin();
  const counts = new Map<string, number>();

  for (let page = 0; page < BULK_STATS_MAX_PAGES; page++) {
    const offset = page * BULK_STATS_PAGE_SIZE;
    const { data, error } = await supabase
      .from("conversations")
      .select("project_id")
      .in("project_id", projectIds)
      .range(offset, offset + BULK_STATS_PAGE_SIZE - 1);

    if (error || !data) {
      if (error) {
        projectLogger.warn("Failed to fetch bulk conversation counts", error);
      }
      break;
    }

    for (const row of data) {
      if (row.project_id) {
        counts.set(row.project_id, (counts.get(row.project_id) || 0) + 1);
      }
    }

    if (data.length < BULK_STATS_PAGE_SIZE) {
      break;
    }
  }

  return counts;
}

async function fetchBulkDocumentStats(
  projectIds: string[]
): Promise<Map<string, { count: number; totalBytes: number }>> {
  const supabase = getTypedSupabaseAdmin();
  const stats = new Map<string, { count: number; totalBytes: number }>();

  for (let page = 0; page < BULK_STATS_MAX_PAGES; page++) {
    const offset = page * BULK_STATS_PAGE_SIZE;
    const { data, error } = await supabase
      .from("knowledge_documents")
      .select("project_id, size_bytes")
      .in("project_id", projectIds)
      .range(offset, offset + BULK_STATS_PAGE_SIZE - 1);

    if (error || !data) {
      if (error) {
        projectLogger.warn("Failed to fetch bulk document stats", error);
      }
      break;
    }

    for (const row of data) {
      if (!row.project_id) continue;
      const existing = stats.get(row.project_id) || { count: 0, totalBytes: 0 };
      existing.count += 1;
      existing.totalBytes += row.size_bytes || 0;
      stats.set(row.project_id, existing);
    }

    if (data.length < BULK_STATS_PAGE_SIZE) {
      break;
    }
  }

  return stats;
}

/**
 * Lightweight 1-query project ownership verification (avoids fetching stats).
 */
export async function verifyProjectOwnership(projectId: string, userId: string): Promise<boolean> {
  const supabase = getTypedSupabaseAdmin();

  const { data, error } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    projectLogger.error("Failed to verify project ownership", error);
    return false;
  }

  return Boolean(data?.id);
}

/**
 * Get all projects for a user with stats (bulk aggregated to eliminate N+1)
 */
export async function getUserProjects(userId: string): Promise<ProjectWithStats[]> {
  const supabase = getTypedSupabaseAdmin();

  const { data: projects, error } = await supabase
    .from("projects")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    projectLogger.error("Failed to fetch projects", error);
    throw new Error("Failed to fetch projects");
  }

  if (!projects || projects.length === 0) {
    return [];
  }

  const projectIds = projects.map((project) => project.id);
  const [convCounts, docStatsMap] = await Promise.all([
    fetchBulkConversationCounts(projectIds),
    fetchBulkDocumentStats(projectIds),
  ]);

  return projects.map((project) => {
    const docStats = docStatsMap.get(project.id) || { count: 0, totalBytes: 0 };
    return {
      ...toProject(project),
      conversation_count: convCounts.get(project.id) || 0,
      document_count: docStats.count,
      storage_bytes: docStats.totalBytes,
    };
  });
}

/**
 * Get a single project by ID
 */
export async function getProject(
  projectId: string,
  userId: string
): Promise<ProjectWithStats | null> {
  const supabase = getTypedSupabaseAdmin();

  const { data: project, error } = await supabase
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .eq("user_id", userId)
    .single();

  if (error || !project) {
    return null;
  }

  const [convCount, docStats] = await Promise.all([
    getProjectConversationCount(projectId),
    getProjectDocumentStats(projectId, userId, { failClosed: false }),
  ]);

  return {
    ...toProject(project),
    conversation_count: convCount,
    document_count: docStats.count,
    storage_bytes: docStats.totalBytes,
  };
}

/**
 * Create a new project
 */
export async function createProject(userId: string, input: CreateProjectInput): Promise<Project> {
  const supabase = getTypedSupabaseAdmin();

  // Check tier limits
  const tier = await getUserTier(userId);
  const limits = getTierLimits(tier);
  const existingCount = await getUserProjectCount(userId);

  if (existingCount >= limits.maxProjects) {
    throw new Error(`Project limit reached. ${tier} tier allows ${limits.maxProjects} projects.`);
  }

  const { data, error } = await supabase
    .from("projects")
    .insert({
      user_id: userId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      icon: input.icon || "📁",
      color: input.color || "#6366f1",
      embedding_model: "gemini-embedding-2",
    })
    .select()
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error("A project with this name already exists");
    }
    projectLogger.error("Failed to create project", error);
    throw new Error("Failed to create project");
  }

  projectLogger.info(`Created project: ${data.name} (${data.id}) for user ${userId}`);
  return toProject(data);
}

/**
 * Update a project (embedding_model is immutable and cannot be modified)
 */
export async function updateProject(
  projectId: string,
  userId: string,
  input: UpdateProjectInput
): Promise<Project> {
  const supabase = getTypedSupabaseAdmin();

  const updates: {
    name?: string;
    description?: string | null;
    icon?: string;
    color?: string;
    updated_at: string;
  } = { updated_at: new Date().toISOString() };

  if (input.name !== undefined) updates.name = input.name.trim();
  if (input.description !== undefined) updates.description = input.description?.trim() || null;
  if (input.icon !== undefined) updates.icon = input.icon;
  if (input.color !== undefined) updates.color = input.color;

  const { data, error } = await supabase
    .from("projects")
    .update(updates)
    .eq("id", projectId)
    .eq("user_id", userId)
    .select()
    .single();

  if (error || !data) {
    if (error?.code === "PGRST116") {
      throw new NotFoundError("Project");
    }
    if (error?.code === "23505") {
      throw new ValidationError("A project with this name already exists");
    }
    projectLogger.error("Failed to update project", error);
    throw new Error("Failed to update project");
  }

  return toProject(data);
}

/**
 * Delete a project and unconditionally cascade-delete all conversations belonging to it (D10-F06).
 */
export interface DeleteProjectOptions {
  deleteConversationById?: (userId: string, conversationId: string) => Promise<unknown>;
}

const MAX_PROJECT_CASCADE_CONCURRENCY = 4;

export async function deleteProject(
  projectId: string,
  userId: string,
  options?: DeleteProjectOptions
): Promise<void> {
  const owned = await verifyProjectOwnership(projectId, userId);
  if (!owned) throw new NotFoundError("Project");

  const supabase = getTypedSupabaseAdmin();

  const { data: convRows, error: listErr } = await supabase
    .from("conversations")
    .select("id")
    .eq("project_id", projectId)
    .eq("user_id", userId);

  if (listErr) {
    projectLogger.error("Failed to list project conversations before cascade delete", listErr);
    throw new Error("Failed to delete project conversations");
  }

  const conversationIds = (Array.isArray(convRows) ? convRows : [])
    .map((r) => (r as { id?: unknown }).id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  if (options?.deleteConversationById && conversationIds.length > 0) {
    const deleteFn = options.deleteConversationById;
    for (let i = 0; i < conversationIds.length; i += MAX_PROJECT_CASCADE_CONCURRENCY) {
      const batch = conversationIds.slice(i, i + MAX_PROJECT_CASCADE_CONCURRENCY);
      await Promise.all(
        batch.map(async (conversationId) => {
          try {
            await deleteFn(userId, conversationId);
          } catch (err: unknown) {
            if (err instanceof NotFoundError) {
              return;
            }
            throw err;
          }
        })
      );
    }
  }

  // Fail-closed DB delete sweeps any remaining/concurrently inserted conversations before deleting project
  const { error: convDeleteErr } = await supabase
    .from("conversations")
    .delete()
    .eq("project_id", projectId)
    .eq("user_id", userId);

  if (convDeleteErr) {
    projectLogger.error("Failed to delete project conversations", convDeleteErr);
    throw new Error("Failed to delete project conversations");
  }

  // Delete project (ON DELETE CASCADE also guarantees documents, chunks, and racing conversations are removed)
  const { error } = await supabase
    .from("projects")
    .delete()
    .eq("id", projectId)
    .eq("user_id", userId);

  if (error) {
    projectLogger.error("Failed to delete project", error);
    throw new Error("Failed to delete project");
  }

  const { invalidateConversationsCache } = await import("@/lib/core/cache");
  await invalidateConversationsCache(userId);

  projectLogger.info(
    `Deleted project ${projectId} and cascaded ${conversationIds.length} conversation(s) for user ${userId}`
  );
}

// ============================================
// HELPER FUNCTIONS
// ============================================

async function getUserProjectCount(userId: string): Promise<number> {
  const supabase = getTypedSupabaseAdmin();

  const { count, error } = await supabase
    .from("projects")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);

  if (error) return 0;
  return count || 0;
}

async function getProjectConversationCount(projectId: string): Promise<number> {
  const supabase = getTypedSupabaseAdmin();

  const { count, error } = await supabase
    .from("conversations")
    .select("*", { count: "exact", head: true })
    .eq("project_id", projectId);

  if (error) return 0;
  return count || 0;
}

async function getProjectDocumentStats(
  projectId: string,
  userId: string,
  options?: { failClosed?: boolean }
): Promise<{ count: number; totalBytes: number }> {
  const supabase = getTypedSupabaseAdmin();
  const failClosed = options?.failClosed ?? false;

  const [countResult, bytesResult] = await Promise.all([
    supabase
      .from("knowledge_documents")
      .select("*", { count: "exact", head: true })
      .eq("project_id", projectId),
    supabase.rpc("get_project_storage_bytes", { p_project_id: projectId, p_user_id: userId }),
  ]);

  let count = countResult.count ?? 0;
  let totalBytes: number | null = null;

  if (bytesResult && !bytesResult.error && typeof bytesResult.data === "number") {
    totalBytes = bytesResult.data;
  } else {
    projectLogger.warn(
      "get_project_storage_bytes RPC failed; falling back to knowledge_documents sum:",
      { projectId, userId, error: bytesResult?.error?.message ?? "non-numeric response" }
    );
    const { data, error } = await supabase
      .from("knowledge_documents")
      .select("size_bytes")
      .eq("project_id", projectId);

    if (error || !data) {
      if (failClosed) {
        throw new ServiceUnavailableError("Unable to verify project storage quota");
      }
      projectLogger.warn("Fallback knowledge_documents storage sum failed:", {
        projectId,
        error: error?.message ?? "missing data",
      });
      return { count: countResult.error ? 0 : count, totalBytes: 0 };
    }

    if (countResult.error || typeof countResult.count !== "number") {
      count = data.length;
    }
    totalBytes = data.reduce((sum, doc) => sum + (doc.size_bytes || 0), 0);
  }

  return { count, totalBytes };
}

/**
 * Check if user can add more storage to a project
 */
export async function canAddStorageToProject(
  projectId: string,
  userId: string,
  additionalBytes: number
): Promise<{ allowed: boolean; currentBytes: number; maxBytes: number }> {
  const tier = await getUserTier(userId);
  const limits = getTierLimits(tier);
  const stats = await getProjectDocumentStats(projectId, userId, { failClosed: true });

  const maxBytes = limits.maxStorageBytesPerProject;
  const allowed = stats.totalBytes + additionalBytes <= maxBytes;

  return {
    allowed,
    currentBytes: stats.totalBytes,
    maxBytes,
  };
}
