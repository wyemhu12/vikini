// Zod v4 schema for GDPR Art. 17 self-service account deletion.
import { z } from "zod";

export const deleteUserAccountSchema = z
  .object({
    confirmText: z.literal("DELETE"),
  })
  .strict();

export type DeleteUserAccountInput = z.infer<typeof deleteUserAccountSchema>;
