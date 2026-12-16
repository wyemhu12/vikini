// Test setup file for Vitest
import "@testing-library/jest-dom";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// Cleanup after each test
afterEach(() => {
  cleanup();
});

// Guarded DOM geometry polyfills required by ProseMirror/Tiptap under happy-dom
if (typeof Element !== "undefined" && !Element.prototype.getClientRects) {
  Element.prototype.getClientRects = (() =>
    Object.assign([], { item: () => null })) as unknown as typeof Element.prototype.getClientRects;
}
if (typeof Range !== "undefined" && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = (() =>
    Object.assign([], { item: () => null })) as unknown as typeof Range.prototype.getClientRects;
}

// Mock environment variables for tests
// Note: NODE_ENV is read-only and set automatically by Vitest
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
process.env.UPSTASH_REDIS_REST_URL = "https://test-redis.upstash.io";
process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";

// Suppress console errors in tests (optional - remove if you want to see them)
global.console = {
  ...console,
  error: vi.fn(),
  warn: vi.fn(),
};
