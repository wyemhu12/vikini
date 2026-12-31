// src/app/auth/error/page.test.tsx
import React from "react";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useByokStore } from "@/lib/store/byokStore";
import AuthErrorPage from "./page";

const mockSignOut = vi.fn();
const mockPush = vi.fn();
const mockToastError = vi.fn();
const mockLoggerError = vi.fn();
let mockError: string | null = null;

vi.mock("next-auth/react", () => ({
  signOut: (opts: unknown) => mockSignOut(opts),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => ({ get: (key: string) => (key === "error" ? mockError : null) }),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
  },
}));

vi.mock("../../features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

const RAW_STYLE = /(#[0-9a-fA-F]{3,8}\b|text-white|bg-white|text-\[10px\]|(^|\s)uppercase(\s|$))/;

describe("AuthErrorPage (6B)", () => {
  beforeEach(() => {
    mockSignOut.mockClear();
    mockPush.mockClear();
    mockToastError.mockClear();
    mockLoggerError.mockClear();
    mockError = null;
    window.localStorage.clear();
    useByokStore.getState().reset();
    mockSignOut.mockResolvedValue(undefined);
  });

  it("explains a denied sign-in inside an alert, purges legacy BYOK keys, and returns to sign-in (TC-05, Loại C)", () => {
    window.localStorage.setItem("vikini-gemini-key", "legacy-secret");
    render(<AuthErrorPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: "authErrorDeniedTitle" })
    ).toBeInTheDocument();
    expect(within(screen.getByRole("alert")).getByText("authErrorDeniedDesc")).toBeInTheDocument();
    expect(
      within(screen.getByRole("alert")).getByText("authErrorAllowlistHint")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "authErrorBackToSignIn" }));
    expect(window.localStorage.getItem("vikini-gemini-key")).toBeNull();
    expect(mockSignOut).toHaveBeenCalledWith({ callbackUrl: "/auth/signin" });
  });

  it("shows the blocked-account message for error=blocked (TC-05, Loại C)", () => {
    mockError = "blocked";
    render(<AuthErrorPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: "authErrorBlockedTitle" })
    ).toBeInTheDocument();
    expect(within(screen.getByRole("alert")).getByText("authErrorBlockedDesc")).toBeInTheDocument();
  });

  it("WP-02: renders server configuration error and navigates directly without calling signOut", () => {
    mockError = "Configuration";
    window.localStorage.setItem("vikini-gemini-key", "legacy-secret");
    render(<AuthErrorPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "authErrorConfigTitle" })
    ).toBeInTheDocument();
    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("authErrorConfigDesc")).toBeInTheDocument();
    expect(within(alert).getByText("authErrorConfigHint")).toBeInTheDocument();
    expect(screen.getByText("authErrorContactAdmin")).toBeInTheDocument();
    expect(screen.queryByText("authErrorDeniedTitle")).not.toBeInTheDocument();
    expect(screen.queryByText("authErrorAllowlistHint")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "authErrorBackToSignIn" }));
    expect(window.localStorage.getItem("vikini-gemini-key")).toBeNull();
    expect(mockPush).toHaveBeenCalledWith("/auth/signin");
    expect(mockSignOut).toHaveBeenCalledTimes(0);
  });

  it.each(["OAuthCallbackError", "OAuthAccountNotLinked", "Verification", "MissingCSRF"])(
    "TC-AE-01: renders sign-in interrupted message for error=%s",
    (code) => {
      mockError = code;
      render(<AuthErrorPage />);

      expect(
        screen.getByRole("heading", { level: 1, name: "authErrorSignInTitle" })
      ).toBeInTheDocument();
      const alert = screen.getByRole("alert");
      expect(within(alert).getByText("authErrorSignInDesc")).toBeInTheDocument();
      expect(within(alert).getByText("authErrorSignInHint")).toBeInTheDocument();
      expect(screen.queryByText("authErrorAllowlistHint")).not.toBeInTheDocument();
      expect(screen.queryByText("authErrorContactAdmin")).not.toBeInTheDocument();
    }
  );

  it.each(["AccessDenied", "UnknownCode"])(
    "TC-AE-01: renders denied message for error=%s",
    (code) => {
      mockError = code;
      render(<AuthErrorPage />);

      expect(
        screen.getByRole("heading", { level: 1, name: "authErrorDeniedTitle" })
      ).toBeInTheDocument();
      const alert = screen.getByRole("alert");
      expect(within(alert).getByText("authErrorDeniedDesc")).toBeInTheDocument();
      expect(within(alert).getByText("authErrorAllowlistHint")).toBeInTheDocument();
      expect(screen.getByText("authErrorContactAdmin")).toBeInTheDocument();
    }
  );

  it("NP-AE-01: logs, shows toast, re-enables button, and falls back to /auth/signin when signOut rejects", async () => {
    mockError = "OAuthCallbackError";
    const err = new Error("CSRF 500");
    mockSignOut.mockRejectedValueOnce(err);
    window.localStorage.setItem("vikini-gemini-key", "legacy-secret");

    render(<AuthErrorPage />);
    const button = screen.getByRole("button", { name: "authErrorBackToSignIn" });
    fireEvent.click(button);

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/auth/signin");
    });
    expect(window.localStorage.getItem("vikini-gemini-key")).toBeNull();
    expect(mockLoggerError).toHaveBeenCalledWith("[AuthErrorPage] Sign-out redirect failed:", err);
    expect(mockToastError).toHaveBeenCalledWith("authErrorSignOutFailed");
    expect(button).not.toBeDisabled();
  });

  it("NP-AE-02: prevents duplicate signOut calls while navigation is in flight", async () => {
    mockError = "OAuthCallbackError";
    let resolveSignOut: (() => void) | undefined;
    mockSignOut.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveSignOut = resolve;
      })
    );

    render(<AuthErrorPage />);
    const button = screen.getByRole("button", { name: "authErrorBackToSignIn" });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");

    resolveSignOut?.();
    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
    });
  });

  it("uses theme tokens and no styled-jsx block (TC-06)", () => {
    const { container } = render(<AuthErrorPage />);
    const classes = Array.from(container.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(classes.filter((c) => RAW_STYLE.test(c))).toEqual([]);
    expect(container.querySelector("style")).toBeNull();
  });
});
