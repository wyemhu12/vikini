// Validate environment variables on import
import "@/lib/env";

import crypto from "node:crypto";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { logger } from "@/lib/utils/logger";
import {
  getAuthVersion,
  isSessionRevoked,
  refreshTokenFromDBDetailed,
  revokeSessionJti,
} from "@/lib/features/auth/authRevocation";

const authLogger = logger.withContext("auth");
const MAX_STALE_ERROR_MS = 5 * 60 * 1000; // 5 minutes max grace on DB refresh error for non-admins

function resolveSessionRevocationId(
  token: { sessionId?: unknown; jti?: unknown } | null | undefined
): string | null {
  if (!token) return null;
  if (typeof token.sessionId === "string" && token.sessionId.trim()) {
    return token.sessionId.trim();
  }
  if (typeof token.jti === "string" && token.jti.trim()) {
    return token.jti.trim();
  }
  return null;
}

export function hasPinnedHttpsAuthUrl(env: NodeJS.ProcessEnv = process.env): boolean {
  // Mirror next-auth's nullish coalescing (`env.AUTH_URL ?? env.NEXTAUTH_URL`) so an explicit
  // empty `AUTH_URL=""` fails closed instead of trusting a fallback `NEXTAUTH_URL` that
  // `reqWithEnvURL` and `createActionURL` will ignore.
  const rawUrl = (env.AUTH_URL ?? env.NEXTAUTH_URL)?.trim();
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function resolveTrustHost(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== "production") {
    return true;
  }
  const explicit = env.AUTH_TRUST_HOST?.trim().toLowerCase();
  if (explicit === "false") {
    return false;
  }
  if (explicit === "true") {
    return true;
  }
  return Boolean(env.VERCEL) || hasPinnedHttpsAuthUrl(env);
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: resolveTrustHost(),
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  ],

  pages: {
    signIn: "/auth/signin",
    error: "/auth/error",
  },

  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
    updateAge: 24 * 60 * 60, // Update session every 24 hours
  },

  // SECURITY: Configure cookies for CSRF protection and host-only session binding (RFC 6265bis)
  cookies: {
    sessionToken: {
      name: `${process.env.NODE_ENV === "production" ? "__Host-" : ""}next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        // Intentionally NO `domain` attribute to satisfy RFC 6265bis __Host- requirement
      },
    },
    callbackUrl: {
      name: `${process.env.NODE_ENV === "production" ? "__Secure-" : ""}next-auth.callback-url`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
    csrfToken: {
      name: `${process.env.NODE_ENV === "production" ? "__Host-" : ""}next-auth.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },

  events: {
    async signOut(message) {
      if (!("token" in message) || !message.token) return;
      const revocationId = resolveSessionRevocationId(message.token);
      if (!revocationId) return;
      const exp = typeof message.token.exp === "number" ? message.token.exp : undefined;
      await revokeSessionJti(revocationId, exp);
      // Do NOT call bumpAuthVersion() — other active devices remain signed in
    },
  },

  callbacks: {
    async signIn({ user, account: _account }) {
      const email = (user?.email || "").trim().toLowerCase();
      if (!email) return false;

      const supabase = getSupabaseAdmin();

      // Check if user exists in profiles
      const { data: profile, error: fetchError } = await supabase
        .from("profiles")
        .select("*")
        .eq("email", email)
        .maybeSingle();

      if (fetchError) {
        authLogger.warn("Error checking profile:", fetchError);
        return false;
      }

      // If profile exists, check if blocked
      if (profile) {
        if (profile.is_blocked) {
          authLogger.warn(`Blocked user attempted login: ${email}`);
          return false;
        }
        // Allow login for existing users (even if not_whitelisted - they can see pending message)
        return true;
      }

      // Auto-create profile for NEW user with "not_whitelisted" rank
      // Admin must manually approve by changing rank
      // CANONICAL IDENTITY: email (lowercased) is used as profile.id

      // Create profile with pending approval status
      const { error: insertError } = await supabase.from("profiles").insert({
        id: email, // Canonical userId = email
        email,
        rank: "not_whitelisted", // Manual approval required
        is_blocked: false,
      });

      if (insertError) {
        // Concurrent first sign-in race: re-fetch existing profile on PostgreSQL unique violation (23505)
        if (insertError.code === "23505") {
          const { data: existingProfile, error: retryError } = await supabase
            .from("profiles")
            .select("is_blocked")
            .eq("email", email)
            .maybeSingle();

          if (retryError || !existingProfile) {
            authLogger.warn("Error re-fetching profile after 23505 race:", retryError);
            return false;
          }
          if (existingProfile.is_blocked) {
            authLogger.warn(`Blocked user attempted login during concurrent sign-in: ${email}`);
            return false;
          }
          return true;
        }
        authLogger.warn("Error creating profile:", insertError);
        return false;
      }

      authLogger.info(`New user pending approval: ${email}`);
      return true; // Allow login but restrict access via rank
    },

    async jwt({ token, user, account }) {
      // Initial sign-in: populate token with user data
      if (user) {
        const sessionId = resolveSessionRevocationId(token) ?? crypto.randomUUID();
        token.sessionId = sessionId;
        if (typeof token.jti !== "string" || !token.jti.trim()) {
          token.jti = sessionId;
        }

        token.email = user.email || undefined;
        token.name = user.name || undefined;
        token.picture = user.image || undefined;

        // Store Google providerAccountId for reference (legacy)
        if (account?.providerAccountId) {
          token.profileId = account.providerAccountId;
        }

        // Fetch user rank from profiles
        const email = (user.email || "").trim().toLowerCase();
        if (email) {
          const supabase = getSupabaseAdmin();
          const { data: profile } = await supabase
            .from("profiles")
            .select("id, rank, is_blocked")
            .eq("email", email)
            .maybeSingle();

          if (profile) {
            if (profile.is_blocked) {
              authLogger.warn(`Blocked user signed in: ${email}`);
              return { blocked: true } as typeof token;
            }
            token.rank = profile.rank;
            // CANONICAL: userId = email (lowercased)
            token.userId = email;
            token.rankVersion = Date.now();
            token.rankRefreshedAt = Date.now();
          }
        }
        return token;
      }

      // Preserve blocked/removed sentinels so useAuthGate can sign out with explicit UX reason
      if (token.blocked || token.removed) {
        return token;
      }

      const revocationId = resolveSessionRevocationId(token);

      // Subsequent requests: check single-session revocation + rank/block version concurrently (1 Redis RTT)
      if (token.userId && token.email) {
        const userId = token.userId as string;
        const email = (token.email as string).trim().toLowerCase();
        let needsRefresh = false;

        const [revoked, currentVersion] = await Promise.all([
          revocationId ? isSessionRevoked(revocationId) : Promise.resolve(false),
          getAuthVersion(userId),
        ]);

        if (revoked) {
          authLogger.info("Rejected revoked session token");
          return null;
        }

        // Strategy 1: Redis version check (instant, O(1))
        if (currentVersion !== null) {
          const tokenVersion = (token.rankVersion as number) || 0;
          if (currentVersion > tokenVersion) {
            needsRefresh = true;
          }
        } else {
          // Strategy 2: Time-based fallback when Redis unavailable (2 min)
          const lastRefresh = (token.rankRefreshedAt as number) || 0;
          const FALLBACK_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes
          if (Date.now() - lastRefresh > FALLBACK_INTERVAL_MS) {
            needsRefresh = true;
          }
        }

        if (needsRefresh) {
          const fresh = await refreshTokenFromDBDetailed(email);
          if (fresh.status === "ok") {
            if (fresh.isBlocked) {
              authLogger.warn(`Blocked user detected during JWT refresh: ${email}`);
              return { blocked: true } as typeof token;
            }
            token.rank = fresh.rank;
            token.userId = fresh.userId;
            token.rankVersion = Date.now();
            token.rankRefreshedAt = Date.now();
          } else if (fresh.status === "not_found") {
            authLogger.warn(`Profile not found during JWT refresh (removed): ${email}`);
            return { removed: true } as typeof token;
          } else {
            // Transient DB error: do NOT bump rankRefreshedAt; fail-closed for admin or stale token
            const lastRefresh = (token.rankRefreshedAt as number) || 0;
            const isStale = Date.now() - lastRefresh > MAX_STALE_ERROR_MS;
            if (token.rank === "admin" || isStale) {
              authLogger.warn(
                `DB error during JWT refresh for ${email} (rank=${String(token.rank)}, stale=${isStale}) - failing closed`
              );
              token.rank = "not_whitelisted";
            }
          }
        }
      } else if (revocationId && (await isSessionRevoked(revocationId))) {
        authLogger.info("Rejected revoked session token");
        return null;
      }

      return token;
    },

    async session({ session, token }) {
      // If token is marked as blocked, strip credentials/PII and signal client to sign out
      if (token.blocked) {
        return {
          ...session,
          user: {
            id: "",
            rank: "__blocked__",
            email: undefined,
            name: undefined,
            image: undefined,
          },
        };
      }

      // If token is marked as removed (deleted from profiles, not blocked), strip PII and sign out cleanly
      if (token.removed) {
        return {
          ...session,
          user: {
            id: "",
            rank: "__removed__",
            email: undefined,
            name: undefined,
            image: undefined,
          },
        };
      }

      if (session.user) {
        if (token.email) session.user.email = token.email as string;
        if (token.name) session.user.name = token.name as string;
        if (token.picture) session.user.image = token.picture as string;
        if (token.rank) session.user.rank = token.rank as string;
        if (token.userId) session.user.id = token.userId as string;
      }
      return session;
    },
  },

  secret: process.env.NEXTAUTH_SECRET,
});
