// Test setup file for Vitest
import "@testing-library/jest-dom";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// Cleanup after each test
afterEach(() => {
  cleanup();
});

// Guarded Web Storage polyfill for Node.js 25+/26+ where global localStorage
// is undefined unless --localstorage-file is provided (breaks happy-dom tests).
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(String(key)) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };
}

function ensureStorage(name: "localStorage" | "sessionStorage") {
  let existing: Storage | undefined;
  try {
    existing = globalThis[name];
  } catch {
    existing = undefined;
  }
  if (existing && typeof existing.clear === "function") return;

  const fallback = createMemoryStorage();
  Object.defineProperty(globalThis, name, {
    value: fallback,
    writable: true,
    configurable: true,
  });
  if (typeof window !== "undefined" && window !== globalThis) {
    Object.defineProperty(window, name, {
      value: fallback,
      writable: true,
      configurable: true,
    });
  }
}

ensureStorage("localStorage");
ensureStorage("sessionStorage");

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
