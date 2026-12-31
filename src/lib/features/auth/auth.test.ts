import { describe, it, expect, vi, beforeEach } from "vitest";

interface CapturedNextAuthConfig {
  trustHost?: boolean;
  cookies: {
    sessionToken: {
      name: string;
      options: Record<string, unknown>;
    };
    callbackUrl: {
      name: string;
      options: Record<string, unknown>;
    };
    csrfToken: {
      name: string;
      options: Record<string, unknown>;
    };
  };
  events: {
    signOut: (message: {
      token?: Record<string, unknown> | null;
      session?: unknown;
    }) => Promise<void>;
  };
  callbacks: {
    signIn: (args: { user?: { email?: string | null }; account?: unknown }) => Promise<boolean>;
    jwt: (args: {
      token: Record<string, unknown>;
      user?: { email?: string | null; name?: string | null; image?: string | null };
      account?: { providerAccountId?: string };
    }) => Promise<Record<string, unknown> | null>;
    session: (args: {
      session: { user: Record<string, unknown>; expires: string };
      token: Record<string, unknown>;
    }) => Promise<{ user: Record<string, unknown>; expires: string }>;
  };
}

const {
  mockSupabaseFrom,
  mockGetAuthVersion,
  mockRefreshTokenFromDBDetailed,
  mockIsSessionRevoked,
  mockRevokeSessionJti,
  mockBumpAuthVersion,
  state,
} = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockGetAuthVersion: vi.fn(),
  mockRefreshTokenFromDBDetailed: vi.fn(),
  mockIsSessionRevoked: vi.fn(),
  mockRevokeSessionJti: vi.fn(),
  mockBumpAuthVersion: vi.fn(),
  state: { capturedConfig: null as CapturedNextAuthConfig | null },
}));

vi.mock("@/lib/env", () => ({}));
vi.mock("next-auth", () => ({
  default: (config: CapturedNextAuthConfig) => {
    state.capturedConfig = config;
    return {
      handlers: {},
      auth: vi.fn(),
      signIn: vi.fn(),
      signOut: vi.fn(),
    };
  },
}));
vi.mock("next-auth/providers/google", () => ({
  default: vi.fn(() => ({ id: "google" })),
}));
vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({ from: mockSupabaseFrom }),
}));
vi.mock("@/lib/features/auth/authRevocation", () => ({
  getAuthVersion: (...args: unknown[]) => mockGetAuthVersion(...args),
  refreshTokenFromDBDetailed: (...args: unknown[]) => mockRefreshTokenFromDBDetailed(...args),
  isSessionRevoked: (...args: unknown[]) => mockIsSessionRevoked(...args),
  revokeSessionJti: (...args: unknown[]) => mockRevokeSessionJti(...args),
  bumpAuthVersion: (...args: unknown[]) => mockBumpAuthVersion(...args),
}));
vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }),
  },
}));

// Import triggers NextAuth(config) and populates state.capturedConfig
import { hasPinnedHttpsAuthUrl, resolveTrustHost } from "./auth";

describe("auth.ts NextAuth callbacks (TC-W1-04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsSessionRevoked.mockResolvedValue(false);
    mockRevokeSessionJti.mockResolvedValue(undefined);
  });

  function getConfig() {
    if (!state.capturedConfig) {
      throw new Error("NextAuth config was not captured");
    }
    return state.capturedConfig;
  }

  function getCallbacks() {
    return getConfig().callbacks;
  }

  describe("signIn callback", () => {
    it("recovers from 23505 concurrent first-sign-in duplicate insert race when profile is not blocked", async () => {
      const maybeSingle = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({ data: { is_blocked: false }, error: null });

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ maybeSingle }),
        }),
        insert: vi.fn().mockResolvedValue({
          error: { code: "23505", message: "duplicate key value" },
        }),
      });

      const allowed = await getCallbacks().signIn({ user: { email: "RaceUser@Example.com" } });
      expect(allowed).toBe(true);
    });

    it("denies sign-in after 23505 race if existing profile is blocked", async () => {
      const maybeSingle = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({ data: { is_blocked: true }, error: null });

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ maybeSingle }),
        }),
        insert: vi.fn().mockResolvedValue({
          error: { code: "23505", message: "duplicate key value" },
        }),
      });

      const allowed = await getCallbacks().signIn({ user: { email: "blocked@example.com" } });
      expect(allowed).toBe(false);
    });
  });

  describe("jwt callback", () => {
    it("fails closed to { removed: true } when refreshTokenFromDBDetailed returns not_found", async () => {
      mockGetAuthVersion.mockResolvedValue(Date.now() + 10_000);
      mockRefreshTokenFromDBDetailed.mockResolvedValue({ status: "not_found" });

      const result = await getCallbacks().jwt({
        token: {
          userId: "deleted@example.com",
          email: "deleted@example.com",
          rank: "pro",
          rankVersion: 1,
          rankRefreshedAt: Date.now(),
        },
      });

      expect(result).toEqual({ removed: true });
    });

    it("downgrades admin rank on transient DB error and does not bump rankRefreshedAt", async () => {
      const oldRefresh = Date.now() - 10_000;
      mockGetAuthVersion.mockResolvedValue(Date.now() + 10_000);
      mockRefreshTokenFromDBDetailed.mockResolvedValue({ status: "error" });

      const result = await getCallbacks().jwt({
        token: {
          userId: "admin@example.com",
          email: "admin@example.com",
          rank: "admin",
          rankVersion: 1,
          rankRefreshedAt: oldRefresh,
        },
      });

      expect(result).not.toBeNull();
      expect(result?.rank).toBe("not_whitelisted");
      expect(result?.rankRefreshedAt).toBe(oldRefresh);
    });

    it("fails closed for non-admin token when DB error occurs past 5-minute stale threshold", async () => {
      const staleRefresh = Date.now() - 6 * 60 * 1000;
      mockGetAuthVersion.mockResolvedValue(null);
      mockRefreshTokenFromDBDetailed.mockResolvedValue({ status: "error" });

      const result = await getCallbacks().jwt({
        token: {
          userId: "user@example.com",
          email: "user@example.com",
          rank: "pro",
          rankVersion: 1,
          rankRefreshedAt: staleRefresh,
        },
      });

      expect(result).not.toBeNull();
      expect(result?.rank).toBe("not_whitelisted");
      expect(result?.rankRefreshedAt).toBe(staleRefresh);
    });

    it("TC-SEC-02: assigns stable sessionId and jti on initial sign-in when missing", async () => {
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: "user@example.com", rank: "pro", is_blocked: false },
              error: null,
            }),
          }),
        }),
      });

      const result = await getCallbacks().jwt({
        token: {},
        user: { email: "user@example.com", name: "User" },
      });

      expect(result).not.toBeNull();
      expect(typeof result?.sessionId).toBe("string");
      expect((result?.sessionId as string).length).toBeGreaterThan(0);
      expect(result?.jti).toBe(result?.sessionId);
    });

    it("NP-01: rejects replayed pre-refresh cookie via stable sessionId after sign-out with rotated jti", async () => {
      const revokedIds = new Set<string>();
      mockRevokeSessionJti.mockImplementation(async (id: string) => {
        revokedIds.add(id);
      });
      mockIsSessionRevoked.mockImplementation(async (id: string) => revokedIds.has(id));
      mockGetAuthVersion.mockResolvedValue(null);

      // User signs out with rotated jti=J2 while sessionId remains S1
      await getConfig().events.signOut({
        token: { sessionId: "S1", jti: "J2", exp: Math.floor(Date.now() / 1000) + 3600 },
      });

      expect(mockRevokeSessionJti).toHaveBeenCalledWith("S1", expect.any(Number));
      expect(mockBumpAuthVersion).not.toHaveBeenCalled();

      // Attacker replays stolen pre-refresh cookie carrying sessionId=S1, jti=J1
      const replayed = await getCallbacks().jwt({
        token: {
          sessionId: "S1",
          jti: "J1",
          userId: "user@example.com",
          email: "user@example.com",
          rank: "pro",
          rankVersion: Date.now(),
          rankRefreshedAt: Date.now(),
        },
      });
      expect(replayed).toBeNull();
      expect(mockRefreshTokenFromDBDetailed).not.toHaveBeenCalled();

      // NP-02: Device B with sessionId=S2 stays signed in
      const otherDevice = await getCallbacks().jwt({
        token: {
          sessionId: "S2",
          jti: "J9",
          userId: "user@example.com",
          email: "user@example.com",
          rank: "pro",
          rankVersion: Date.now(),
          rankRefreshedAt: Date.now(),
        },
      });
      expect(otherDevice).not.toBeNull();
      expect(otherDevice?.sessionId).toBe("S2");
    });

    it("rejects revoked session without userId/email and preserves blocked/removed sentinels", async () => {
      mockIsSessionRevoked.mockResolvedValueOnce(true);
      const minimalRevoked = await getCallbacks().jwt({
        token: { sessionId: "sid-min" },
      });
      expect(minimalRevoked).toBeNull();

      const blocked = await getCallbacks().jwt({ token: { blocked: true } });
      expect(blocked).toEqual({ blocked: true });
      const removed = await getCallbacks().jwt({ token: { removed: true } });
      expect(removed).toEqual({ removed: true });
    });
  });

  describe("events.signOut (TC-SEC-02)", () => {
    it("is a safe no-op when message has no token or no revocation id", async () => {
      await getConfig().events.signOut({ session: { id: "db-session" } });
      await getConfig().events.signOut({ token: null });
      await getConfig().events.signOut({ token: { email: "a@b.com" } });

      expect(mockRevokeSessionJti).not.toHaveBeenCalled();
      expect(mockBumpAuthVersion).not.toHaveBeenCalled();
    });
  });

  describe("cookies.sessionToken (TC-SEC-03)", () => {
    it("uses non-prefixed session cookie name in non-production", () => {
      const { sessionToken } = getConfig().cookies;
      expect(sessionToken.name).toBe("next-auth.session-token");
      expect(sessionToken.options.secure).toBe(false);
      expect(sessionToken.options.httpOnly).toBe(true);
      expect(sessionToken.options.sameSite).toBe("lax");
      expect(sessionToken.options.path).toBe("/");
      expect("domain" in sessionToken.options).toBe(false);
    });

    it("uses RFC 6265bis __Host- prefix with secure/path/no-domain in production", async () => {
      const prevConfig = state.capturedConfig;
      vi.stubEnv("NODE_ENV", "production");
      vi.resetModules();
      try {
        await import("./auth");
        const prodConfig = getConfig();
        expect(prodConfig.cookies.sessionToken.name).toBe("__Host-next-auth.session-token");
        expect(prodConfig.cookies.sessionToken.options).toEqual({
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: true,
        });
        expect("domain" in prodConfig.cookies.sessionToken.options).toBe(false);
      } finally {
        vi.unstubAllEnvs();
        state.capturedConfig = prevConfig;
      }
    });
  });

  describe("session callback", () => {
    it("strips id/email/name/image and sets rank=__blocked__ when token.blocked is true", async () => {
      const session = await getCallbacks().session({
        session: {
          expires: "2030-01-01T00:00:00.000Z",
          user: {
            id: "victim@example.com",
            email: "victim@example.com",
            name: "Blocked User",
            image: "https://example.com/a.png",
            rank: "admin",
          },
        },
        token: { blocked: true },
      });

      expect(session.user).toEqual({
        id: "",
        rank: "__blocked__",
        email: undefined,
        name: undefined,
        image: undefined,
      });
    });

    it("strips id/email/name/image and sets rank=__removed__ when token.removed is true", async () => {
      const session = await getCallbacks().session({
        session: {
          expires: "2030-01-01T00:00:00.000Z",
          user: {
            id: "removed@example.com",
            email: "removed@example.com",
            name: "Removed User",
            image: "https://example.com/b.png",
            rank: "pro",
          },
        },
        token: { removed: true },
      });

      expect(session.user).toEqual({
        id: "",
        rank: "__removed__",
        email: undefined,
        name: undefined,
        image: undefined,
      });
    });
  });

  describe("resolveTrustHost (D1-F06 / NP-05)", () => {
    it("defaults to false in production unless AUTH_TRUST_HOST=true or VERCEL is set", () => {
      expect(resolveTrustHost({ NODE_ENV: "production" })).toBe(false);
      expect(resolveTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "false" })).toBe(false);
      expect(resolveTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "true" })).toBe(true);
      expect(resolveTrustHost({ NODE_ENV: "production", VERCEL: "1" })).toBe(true);
      expect(resolveTrustHost({ NODE_ENV: "development" })).toBe(true);
      expect(resolveTrustHost({ NODE_ENV: "test" })).toBe(true);
    });

    it("TC-TH-01: trusts pinned HTTPS NEXTAUTH_URL/AUTH_URL and trimmed AUTH_TRUST_HOST=true in production", () => {
      expect(
        resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "https://www.vikini.net" })
      ).toBe(true);
      expect(resolveTrustHost({ NODE_ENV: "production", AUTH_URL: "https://www.vikini.net" })).toBe(
        true
      );
      expect(
        resolveTrustHost({ NODE_ENV: "production", AUTH_URL: "https://www.vikini.net/api/auth" })
      ).toBe(true);
      expect(
        hasPinnedHttpsAuthUrl({ NODE_ENV: "production", AUTH_URL: "  https://www.vikini.net  " })
      ).toBe(true);
      expect(resolveTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "  TRUE  " })).toBe(true);
    });

    it("NP-TH-01: enforces explicit AUTH_TRUST_HOST=false kill-switch over VERCEL and pinned URLs", () => {
      expect(
        resolveTrustHost({
          NODE_ENV: "production",
          AUTH_TRUST_HOST: "false",
          NEXTAUTH_URL: "https://www.vikini.net",
          AUTH_URL: "https://www.vikini.net",
          VERCEL: "1",
        })
      ).toBe(false);
      expect(
        resolveTrustHost({
          NODE_ENV: "production",
          AUTH_TRUST_HOST: "  FALSE  ",
          NEXTAUTH_URL: "https://www.vikini.net",
          VERCEL: "1",
        })
      ).toBe(false);
    });

    it("NP-TH-02: mirrors next-auth nullish coalescing so empty AUTH_URL fails closed", () => {
      expect(
        hasPinnedHttpsAuthUrl({
          NODE_ENV: "production",
          AUTH_URL: "",
          NEXTAUTH_URL: "https://www.vikini.net",
        })
      ).toBe(false);
      expect(
        hasPinnedHttpsAuthUrl({
          NODE_ENV: "production",
          AUTH_URL: "   ",
          NEXTAUTH_URL: "https://www.vikini.net",
        })
      ).toBe(false);
      expect(
        resolveTrustHost({
          NODE_ENV: "production",
          AUTH_URL: "",
          NEXTAUTH_URL: "https://www.vikini.net",
        })
      ).toBe(false);
      expect(
        resolveTrustHost({
          NODE_ENV: "production",
          AUTH_URL: "   ",
          NEXTAUTH_URL: "https://www.vikini.net",
        })
      ).toBe(false);
    });

    it("NP-TH-03: rejects non-HTTPS protocols in production", () => {
      expect(
        resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "http://www.vikini.net" })
      ).toBe(false);
      expect(
        resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "http://localhost:3000" })
      ).toBe(false);
      expect(
        resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "ftp://www.vikini.net" })
      ).toBe(false);
      expect(
        resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "javascript:alert(1)" })
      ).toBe(false);
    });

    it("NP-TH-04: rejects malformed URLs and embedded userinfo credentials", () => {
      expect(resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "not-a-url" })).toBe(false);
      expect(resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "https://" })).toBe(false);
      expect(
        resolveTrustHost({
          NODE_ENV: "production",
          NEXTAUTH_URL: "https://user:pass@www.vikini.net",
        })
      ).toBe(false);
      expect(
        resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "https://user@www.vikini.net" })
      ).toBe(false);
      expect(
        resolveTrustHost({ NODE_ENV: "production", NEXTAUTH_URL: "https://:pass@www.vikini.net" })
      ).toBe(false);
    });

    it("NP-TH-05: rejects unrecognized AUTH_TRUST_HOST values without VERCEL or HTTPS URL", () => {
      expect(resolveTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "yes" })).toBe(false);
      expect(resolveTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "1" })).toBe(false);
    });

    it("WP-01: initializes NextAuth trustHost=true in production with NEXTAUTH_URL and false when unset", async () => {
      const prevConfig = state.capturedConfig;
      try {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("NEXTAUTH_URL", "https://www.vikini.net");
        vi.stubEnv("AUTH_URL", undefined);
        vi.stubEnv("AUTH_TRUST_HOST", undefined);
        vi.stubEnv("VERCEL", undefined);
        vi.resetModules();
        await import("./auth");
        expect(getConfig().trustHost).toBe(true);

        vi.stubEnv("NEXTAUTH_URL", undefined);
        vi.stubEnv("AUTH_URL", undefined);
        vi.stubEnv("AUTH_TRUST_HOST", undefined);
        vi.stubEnv("VERCEL", undefined);
        vi.resetModules();
        await import("./auth");
        expect(getConfig().trustHost).toBe(false);
      } finally {
        vi.unstubAllEnvs();
        state.capturedConfig = prevConfig;
      }
    });
  });
});
