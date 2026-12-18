import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  ForbiddenError,
  ServiceUnavailableError,
  UnauthorizedError,
  UserBlockedError,
} from "@/lib/utils/errors";

const { mockRequireAdminUser, mockRedirect } = vi.hoisted(() => ({
  mockRequireAdminUser: vi.fn(),
  mockRedirect: vi.fn((target: string) => {
    const err = new Error(`NEXT_REDIRECT:${target}`);
    (err as Error & { digest?: string }).digest = `NEXT_REDIRECT;replace;${target};307;`;
    throw err;
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireAdminUser: mockRequireAdminUser,
}));

vi.mock("./components/AdminDashboard", () => ({
  default: ({ currentUserId }: { currentUserId?: string }) => (
    <div data-testid="admin-dashboard">{currentUserId}</div>
  ),
}));

import AdminPage from "./page";

describe("AdminPage (TC-A4-13)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects UnauthorizedError to /auth/signin outside try/catch", async () => {
    mockRequireAdminUser.mockRejectedValue(new UnauthorizedError());

    await expect(AdminPage()).rejects.toThrow("NEXT_REDIRECT:/auth/signin");
    expect(mockRedirect).toHaveBeenCalledWith("/auth/signin");
  });

  it("redirects ForbiddenError, UserBlockedError, and ServiceUnavailableError to /", async () => {
    mockRequireAdminUser.mockRejectedValueOnce(new ForbiddenError());
    await expect(AdminPage()).rejects.toThrow("NEXT_REDIRECT:/");

    mockRequireAdminUser.mockRejectedValueOnce(new UserBlockedError());
    await expect(AdminPage()).rejects.toThrow("NEXT_REDIRECT:/");

    mockRequireAdminUser.mockRejectedValueOnce(new ServiceUnavailableError());
    await expect(AdminPage()).rejects.toThrow("NEXT_REDIRECT:/");
  });

  it("renders AdminDashboard with currentUserId when admin verification succeeds", async () => {
    mockRequireAdminUser.mockResolvedValue({ userId: "admin@v.com" });

    const jsx = await AdminPage();
    render(jsx);

    expect(mockRedirect).not.toHaveBeenCalled();
    expect(screen.getByTestId("admin-dashboard")).toHaveTextContent("admin@v.com");
  });
});
