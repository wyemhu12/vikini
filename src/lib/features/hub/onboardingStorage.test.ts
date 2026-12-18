import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  FEATURES_ONBOARDING_STORAGE_KEY,
  hasSeenFeaturesOnboarding,
  markFeaturesOnboardingSeen,
  resetFeaturesOnboardingForTest,
  shouldRedirectToFeaturesOnboarding,
} from "./onboardingStorage";

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe("onboardingStorage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetFeaturesOnboardingForTest();
  });

  it("redirects an authenticated visitor who has not seen onboarding yet", () => {
    expect(hasSeenFeaturesOnboarding()).toBe(false);
    expect(
      shouldRedirectToFeaturesOnboarding({
        isAuthed: true,
        isPendingAccess: false,
        hasConversationParam: false,
        isRemixMode: false,
      })
    ).toBe(true);
  });

  it("persists seen flag and suppresses subsequent redirects", () => {
    markFeaturesOnboardingSeen();
    expect(window.localStorage.getItem(FEATURES_ONBOARDING_STORAGE_KEY)).toBe("1");
    expect(hasSeenFeaturesOnboarding()).toBe(true);
    expect(
      shouldRedirectToFeaturesOnboarding({
        isAuthed: true,
        isPendingAccess: false,
        hasConversationParam: false,
        isRemixMode: false,
      })
    ).toBe(false);
  });

  it("skips redirect when unauthenticated, pending access, or deep-linking", () => {
    expect(
      shouldRedirectToFeaturesOnboarding({
        isAuthed: false,
        isPendingAccess: false,
        hasConversationParam: false,
        isRemixMode: false,
      })
    ).toBe(false);

    expect(
      shouldRedirectToFeaturesOnboarding({
        isAuthed: true,
        isPendingAccess: true,
        hasConversationParam: false,
        isRemixMode: false,
      })
    ).toBe(false);

    expect(
      shouldRedirectToFeaturesOnboarding({
        isAuthed: true,
        isPendingAccess: false,
        hasConversationParam: true,
        isRemixMode: false,
      })
    ).toBe(false);

    expect(
      shouldRedirectToFeaturesOnboarding({
        isAuthed: true,
        isPendingAccess: false,
        hasConversationParam: false,
        isRemixMode: true,
      })
    ).toBe(false);
  });

  it("fails safe to true when localStorage.getItem throws to prevent redirect loops", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
      key: vi.fn(),
      length: 0,
    });

    expect(hasSeenFeaturesOnboarding()).toBe(true);
    expect(
      shouldRedirectToFeaturesOnboarding({
        isAuthed: true,
        isPendingAccess: false,
        hasConversationParam: false,
        isRemixMode: false,
      })
    ).toBe(false);

    vi.unstubAllGlobals();
  });
});
