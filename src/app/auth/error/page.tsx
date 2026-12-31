"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signOut } from "next-auth/react";
import { Loader2, Lock, TriangleAlert } from "lucide-react";
import { useByokStore } from "@/lib/store/byokStore";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { useLanguage } from "../../features/chat/hooks/useLanguage";
import { AuthShell } from "../../features/layout/components/AuthShell";

type AuthErrorVariant = "blocked" | "configuration" | "signin" | "denied";

const SIGNIN_ERROR_CODES = new Set([
  "OAuthCallbackError",
  "OAuthAccountNotLinked",
  "Verification",
  "MissingCSRF",
]);

const AUTH_ERROR_CONFIG = {
  blocked: {
    icon: Lock,
    titleKey: "authErrorBlockedTitle",
    descKey: "authErrorBlockedDesc",
    hintKey: null,
    showContactAdmin: false,
  },
  configuration: {
    icon: TriangleAlert,
    titleKey: "authErrorConfigTitle",
    descKey: "authErrorConfigDesc",
    hintKey: "authErrorConfigHint",
    showContactAdmin: true,
  },
  signin: {
    icon: TriangleAlert,
    titleKey: "authErrorSignInTitle",
    descKey: "authErrorSignInDesc",
    hintKey: "authErrorSignInHint",
    showContactAdmin: false,
  },
  denied: {
    icon: TriangleAlert,
    titleKey: "authErrorDeniedTitle",
    descKey: "authErrorDeniedDesc",
    hintKey: "authErrorAllowlistHint",
    showContactAdmin: true,
  },
} as const;

function resolveAuthErrorVariant(error: string | null): AuthErrorVariant {
  if (error === "blocked") return "blocked";
  if (error === "Configuration") return "configuration";
  if (error && SIGNIN_ERROR_CODES.has(error)) return "signin";
  return "denied";
}

function AuthErrorContent() {
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mounted, setMounted] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);

  const error = searchParams.get("error");
  const variant = resolveAuthErrorVariant(error);
  const config = AUTH_ERROR_CONFIG[variant];

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return <div className="min-h-dvh bg-(--bg)" />;

  const handleBackToSignIn = async () => {
    if (isNavigating) return;
    setIsNavigating(true);
    useByokStore.getState().reset();
    if (variant === "configuration") {
      router.push("/auth/signin");
      return;
    }
    try {
      await signOut({ callbackUrl: "/auth/signin" });
    } catch (err: unknown) {
      logger.error("[AuthErrorPage] Sign-out redirect failed:", err);
      toast.error(t("authErrorSignOutFailed"));
      setIsNavigating(false);
      router.push("/auth/signin");
    }
  };
  const Icon = config.icon;

  return (
    <AuthShell>
      <div
        aria-hidden="true"
        className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-(--danger)/30 bg-(--danger)/10 text-(--danger)"
      >
        <Icon className="h-9 w-9" />
      </div>

      <div className="space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight text-(--text) sm:text-4xl">
          {t(config.titleKey)}
        </h1>

        <div
          role="alert"
          className="rounded-3xl border border-(--danger)/30 bg-(--danger)/10 p-6 text-left"
        >
          <p className="text-base leading-relaxed text-(--text)">{t(config.descKey)}</p>
          {config.hintKey && (
            <p className="mt-3 text-sm leading-relaxed text-(--muted)">{t(config.hintKey)}</p>
          )}
        </div>

        {config.showContactAdmin && (
          <p className="text-sm text-(--muted)">{t("authErrorContactAdmin")}</p>
        )}
      </div>

      <button
        type="button"
        disabled={isNavigating}
        aria-busy={isNavigating}
        onClick={() => void handleBackToSignIn()}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-(--line) bg-(--surface) px-6 text-sm font-semibold text-(--text) transition-[background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 hover:bg-(--raised) disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
      >
        {isNavigating && (
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
        )}
        {t("authErrorBackToSignIn")}
      </button>
    </AuthShell>
  );
}

export default function AuthErrorPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-(--bg)" />}>
      <AuthErrorContent />
    </Suspense>
  );
}
