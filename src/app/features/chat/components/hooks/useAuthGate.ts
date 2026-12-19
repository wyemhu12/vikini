// /app/features/chat/components/hooks/useAuthGate.ts
"use client";

import { useEffect } from "react";
import { useSession, signIn, signOut } from "next-auth/react";
import { useByokStore } from "@/lib/store/byokStore";

/** Extended session user with rank */
interface SessionUser {
  email?: string | null;
  name?: string | null;
  image?: string | null;
  rank?: string;
  id?: string;
}

/**
 * Session gate for the chat shell: signs blocked users out and
 * redirects unauthenticated visitors to sign in.
 */
export function useAuthGate() {
  const { data: session, status } = useSession();
  const isAuthLoading = status === "loading";
  const isBlocked = session?.user?.rank === "__blocked__";
  const isRemoved = session?.user?.rank === "__removed__";
  const isAuthed = status === "authenticated" && !!session?.user?.email;

  // SECURITY: If user has been blocked or removed, force sign out with distinct destination
  useEffect(() => {
    if (isBlocked) {
      useByokStore.getState().reset();
      void signOut({ callbackUrl: "/auth/error?error=blocked" });
    } else if (isRemoved) {
      useByokStore.getState().reset();
      void signOut({ callbackUrl: "/auth/signin" });
    }
  }, [isBlocked, isRemoved]);

  // Auto sign in (skip when user is blocked or removed so signIn doesn't race with signOut)
  useEffect(() => {
    if (!isAuthLoading && !isAuthed && !isBlocked && !isRemoved) {
      void signIn();
    }
  }, [isAuthed, isAuthLoading, isBlocked, isRemoved]);

  const isPendingAccess =
    isAuthed && (session?.user as SessionUser | undefined)?.rank === "not_whitelisted";

  return { session, isAuthLoading, isAuthed, isPendingAccess };
}
