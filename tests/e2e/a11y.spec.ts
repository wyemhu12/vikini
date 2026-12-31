// tests/e2e/a11y.spec.ts
// Vikini 3.0 phase 3D / D6-F03 / D10-F04: all 16 routes must pass blocking axe-core checks
// (accessible names, color contrast, heading order, landmarks, and valid ARIA attribute values).
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import type { FrontendMessage } from "@/app/features/chat/hooks/useConversation";
import type { KnowledgeDocument, ProjectWithStats } from "@/types/projects";
import { mockAuthenticatedSession } from "./helpers/mock-session";
import { setupMockChat } from "./helpers/mock-chat";
import { setupMockProjects } from "./helpers/mock-projects";
import { setupMockImageGen } from "./helpers/mock-image-gen";

interface AxeNode {
  target: string[];
}
interface AxeViolation {
  id: string;
  nodes: AxeNode[];
}
declare global {
  interface Window {
    axe: {
      run: (
        context: Document,
        options: { resultTypes: string[] }
      ) => Promise<{ violations: AxeViolation[] }>;
    };
  }
}

const AXE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");

const NAME_RULES = new Set([
  "button-name",
  "link-name",
  "select-name",
  "label",
  "aria-toggle-field-name",
  "aria-input-field-name",
  "aria-prohibited-attr",
  "input-button-name",
  "aria-command-name",
  "svg-img-alt",
  "image-alt",
]);

const BLOCKING_RULES = new Set([
  ...NAME_RULES,
  "color-contrast",
  "heading-order",
  "region",
  "aria-valid-attr-value",
]);

// Note on server-side redirects under client-only mockAuthenticatedSession:
// - /features/chat redirects server-side to /
// - /admin calls requireAdminUser() server-side and redirects to /auth/signin without a real admin JWT
const ROUTES = [
  "/",
  "/?id=conv-e2e-123",
  "/images",
  "/gallery",
  "/describe",
  "/novelcrafter",
  "/auth/signin",
  "/features",
  "/features/chat",
  "/features/gems",
  "/features/personas",
  "/novelcrafter/prompts",
  "/admin",
  "/projects/proj-e2e-123",
  "/privacy",
  "/terms",
];

const SEEDED_PROJECTS: ProjectWithStats[] = [
  {
    id: "proj-e2e-123",
    user_id: "user-e2e-123",
    name: "Workspace E2E",
    description: "RAG workspace",
    icon: "Folder",
    color: "blue",
    embedding_model: "gemini-embedding-2",
    conversation_count: 1,
    document_count: 1,
    storage_bytes: 2048,
    created_at: "2026-12-30T00:00:00.000Z",
    updated_at: "2026-12-30T00:00:00.000Z",
  },
];

const SEEDED_DOCUMENTS: KnowledgeDocument[] = [
  {
    id: "doc-e2e-1",
    project_id: "proj-e2e-123",
    user_id: "user-e2e-123",
    filename: "handbook.md",
    mime_type: "text/markdown",
    size_bytes: 2048,
    total_chunks: 4,
    embedding_model: "gemini-embedding-2",
    status: "ready",
    error_message: null,
    created_at: "2026-12-30T00:00:00.000Z",
    updated_at: "2026-12-30T00:00:00.000Z",
  },
];

const VIEWPORTS = [
  { tag: "desktop", width: 1440, height: 900 },
  { tag: "mobile", width: 375, height: 812 },
] as const;

const CONVERSATION: FrontendMessage[] = [
  { id: "m-user", role: "user", content: "Xin chào" },
  {
    id: "m-bot",
    role: "assistant",
    content: "Chào bạn! Đây là **câu trả lời** mẫu.",
    meta: { model: "gemini-3.8-flash" },
  },
];

async function setup(page: Page): Promise<void> {
  // Catch-all FIRST: Playwright matches the most recently registered route first,
  // so the specific mocks below take precedence and unmocked APIs get an empty body.
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
  );
  await mockAuthenticatedSession(page);
  await setupMockChat(page, { messages: CONVERSATION });
  await setupMockProjects(page, { projects: SEEDED_PROJECTS, documents: SEEDED_DOCUMENTS });
  await setupMockImageGen(page);
}

async function blockingViolations(page: Page, contextLabel: string): Promise<string[]> {
  await page.addScriptTag({ path: AXE_PATH });
  const { violations } = await page.evaluate(() =>
    window.axe.run(document, { resultTypes: ["violations"] })
  );
  for (const v of violations.filter((v) => !BLOCKING_RULES.has(v.id))) {
    const targets = v.nodes.map((n) => n.target.join(" ")).join(" | ");
    console.warn(`[a11y:info] (${contextLabel}) ${v.id} ×${v.nodes.length}: ${targets}`);
  }
  return violations
    .filter((v) => BLOCKING_RULES.has(v.id))
    .map((v) => `[${contextLabel}] ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.locator("main, [role='main']").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(500);
}

test.describe("Blocking WCAG checks (axe)", () => {
  test.setTimeout(120_000);

  for (const vp of VIEWPORTS) {
    for (const route of ROUTES) {
      test(`${vp.tag} ${route}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await setup(page);
        await page.goto(route);
        await settle(page);
        expect(await blockingViolations(page, `${vp.tag} ${route}`)).toEqual([]);
      });
    }
  }

  test("mobile composer options sheet", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await setup(page);
    await page.goto("/");
    await settle(page);
    await page
      .getByRole("button", { name: /^(Tùy chọn|Options)/ })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await blockingViolations(page, "mobile composer options sheet")).toEqual([]);
  });
});
