import { z } from "zod";

export const createProjectSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name too long"),
  description: z.string().max(500, "Description too long").optional(),
  icon: z.string().max(10).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Invalid color format")
    .optional(),
});

export const updateProjectSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional().nullable(),
  icon: z.string().max(10).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export const uploadDocumentSchema = z.object({
  filename: z.string().min(1),
  content: z.string().min(1),
  mimeType: z.string().optional(),
});

export const knowledgeSearchSchema = z.object({
  query: z.string().min(1, "Query is required").max(1000, "Query too long"),
  threshold: z.number().min(0).max(1).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

export type CreateProjectRequest = z.infer<typeof createProjectSchema>;
export type UpdateProjectRequest = z.infer<typeof updateProjectSchema>;
export type UploadDocumentRequest = z.infer<typeof uploadDocumentSchema>;
export type KnowledgeSearchRequest = z.infer<typeof knowledgeSearchSchema>;
