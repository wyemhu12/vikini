import { z } from "zod";

export const patchDefaultModelSchema = z.object({
  default_model: z.string().trim().min(1, "Model ID cannot be empty").max(100).nullable(),
});

export type PatchDefaultModelRequest = z.infer<typeof patchDefaultModelSchema>;
