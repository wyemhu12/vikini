// /lib/features/hub/onboardingStorage.ts
// Browser-scoped onboarding gate flag for the first-login /features landing page.

import { logger } from "@/lib/utils/logger";

export const FEATURES_ONBOARDING_STORAGE_KEY = "vikini_features_onboarding_seen_v1";

let seenInMemory = false;

export interface OnboardingRedirectInput {
  isAuthed: boolean;
  isPendingAccess: boolean;
  hasConversationParam: boolean;
  isRemixMode: boolean;
}

/**
 * Returns true if this browser has already seen the /features onboarding landing page.
 * Fails safe (returns true) when localStorage is unavailable or throws SecurityError
 * so users are never trapped in an infinite redirect loop.
 */
export function hasSeenFeaturesOnboarding(): boolean {
  if (seenInMemory) return true;
  if (typeof window === "undefined") return true;

  try {
    const stored = window.localStorage.getItem(FEATURES_ONBOARDING_STORAGE_KEY);
    if (stored === "1") {
      seenInMemory = true;
      return true;
    }
    return false;
  } catch (err: unknown) {
    logger.warn("[onboardingStorage] Failed to read onboarding flag; skipping redirect:", err);
    return true;
  }
}

/**
 * Marks the /features onboarding landing page as seen in this browser.
 */
export function markFeaturesOnboardingSeen(): void {
  seenInMemory = true;
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(FEATURES_ONBOARDING_STORAGE_KEY, "1");
  } catch (err: unknown) {
    logger.warn("[onboardingStorage] Failed to persist onboarding flag:", err);
  }
}

/**
 * Determines whether an authenticated visitor on "/" should be redirected to /features.
 */
export function shouldRedirectToFeaturesOnboarding(params: OnboardingRedirectInput): boolean {
  if (!params.isAuthed || params.isPendingAccess) return false;
  if (params.hasConversationParam || params.isRemixMode) return false;
  return !hasSeenFeaturesOnboarding();
}

/**
 * Resets module memory state for isolated unit tests.
 */
export function resetFeaturesOnboardingForTest(): void {
  seenInMemory = false;
}
