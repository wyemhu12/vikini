// /app/api/conversations/auth.ts

import { NextRequest, NextResponse } from "next/server";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { error, errorFromAppError } from "@/lib/utils/apiResponse";
import { AppError } from "@/lib/utils/errors";

export interface RequireUserResult {
  ok: false;
  response: NextResponse;
}

export interface RequireUserSuccess {
  ok: true;
  userId: string;
  session: unknown; // Session type from NextAuth (avoiding type conflicts)
}

export type RequireUserResponse = RequireUserResult | RequireUserSuccess;

/**
 * Centralized auth for /api/conversations.*
 *
 * Returns a uniform shape so route handlers can remain concise without changing behavior.
 */
export async function requireUser(_req: NextRequest): Promise<RequireUserResponse> {
  try {
    const user = await requireApprovedUser();
    return {
      ok: true,
      userId: user.userId,
      session: { user: { email: user.userId, rank: user.rank } } as unknown,
    };
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return {
        ok: false,
        response: errorFromAppError(err),
      };
    }
    return {
      ok: false,
      response: error("Unauthorized", 401),
    };
  }
}
