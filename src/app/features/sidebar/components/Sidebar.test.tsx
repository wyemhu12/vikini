import { render, screen } from "@testing-library/react";
import React from "react";
import Sidebar from "./Sidebar";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { useLanguageStore } from "@/lib/store/languageStore";

interface MockSidebarItemProps {
  conversation: { id: string; title?: string };
  isActive?: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string) => void;
  onDelete: (id: string) => void;
}

// Spy to capture props passed into SidebarItem for TC-PERF-01
export let latestSidebarItemProps: MockSidebarItemProps | null = null;

vi.mock("./SidebarItem", () => ({
  default: (props: MockSidebarItemProps) => {
    latestSidebarItemProps = props;
    return (
      <div data-testid={`sidebar-item-${props.conversation.id}`}>{props.conversation.title}</div>
    );
  },
}));

// Mock next/navigation
let mockPathname = "/";
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
  usePathname: () => mockPathname,
}));

// Mock next/link
vi.mock("next/link", () => ({
  default: React.forwardRef(function MockLink(
    { children, ...props }: { children: React.ReactNode; href: string },
    ref: React.Ref<HTMLAnchorElement>
  ) {
    return (
      <a ref={ref} {...props}>
        {children}
      </a>
    );
  }),
}));

// Captured props from motion.nav for drag behavior verification
export let latestAsideProps: Record<string, unknown> = {};

// Mock framer-motion
vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => false,
  motion: {
    span: React.forwardRef(function MockSpan(
      props: Record<string, unknown>,
      ref: React.Ref<HTMLSpanElement>
    ) {
      const {
        initial: _initial,
        animate: _animate,
        exit: _exit,
        transition: _transition,
        ...htmlProps
      } = props;
      return <span ref={ref} {...(htmlProps as React.HTMLAttributes<HTMLSpanElement>)} />;
    }),
    nav: React.forwardRef(function MockNav(
      props: Record<string, unknown>,
      ref: React.Ref<HTMLElement>
    ) {
      const {
        drag: _drag,
        dragDirectionLock: _dragDirectionLock,
        dragConstraints: _dragConstraints,
        dragElastic: _dragElastic,
        dragSnapToOrigin: _dragSnapToOrigin,
        onDragEnd: _onDragEnd,
        initial: _initial,
        animate: _animate,
        exit: _exit,
        transition: _transition,
        ...htmlProps
      } = props;
      return <nav ref={ref} {...htmlProps} />;
    }),
    div: React.forwardRef(function MockDiv(
      props: Record<string, unknown>,
      ref: React.Ref<HTMLDivElement>
    ) {
      if ("drag" in props) {
        latestAsideProps = props;
      }
      const {
        drag: _drag,
        dragDirectionLock: _dragDirectionLock,
        dragConstraints: _dragConstraints,
        dragElastic: _dragElastic,
        dragSnapToOrigin: _dragSnapToOrigin,
        onDragEnd: _onDragEnd,
        initial: _initial,
        animate: _animate,
        exit: _exit,
        transition: _transition,
        ...htmlProps
      } = props;
      return <div ref={ref} {...(htmlProps as React.HTMLAttributes<HTMLDivElement>)} />;
    }),
  },
}));

// Mock project store (hoisted stable state/fns for selector-based Zustand v5)
const mockSidebarProjects: unknown[] = [];
const mockSidebarFetchProjects = vi.fn();
const stableSidebarProjectStore = {
  projects: mockSidebarProjects,
  fetchProjects: mockSidebarFetchProjects,
  currentProject: null,
};
vi.mock("@/lib/store/projectStore", () => ({
  useProjectStore: (selector?: (s: typeof stableSidebarProjectStore) => unknown) =>
    selector ? selector(stableSidebarProjectStore) : stableSidebarProjectStore,
}));

// Mock gem store
const stableSidebarGemStore = {
  openManager: vi.fn(),
};
vi.mock("../../gems/stores/useGemStore", () => ({
  useGemStore: (selector?: (s: typeof stableSidebarGemStore) => unknown) =>
    selector ? selector(stableSidebarGemStore) : stableSidebarGemStore,
}));

// Mock persona store
const stableSidebarPersonaStore = {
  openManager: vi.fn(),
};
vi.mock("../../personas/stores/usePersonaStore", () => ({
  usePersonaStore: (selector?: (s: typeof stableSidebarPersonaStore) => unknown) =>
    selector ? selector(stableSidebarPersonaStore) : stableSidebarPersonaStore,
}));

// Mock CreateProjectModal
vi.mock("@/components/features/projects", () => ({
  CreateProjectModal: () => null,
}));

describe("Sidebar component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    latestSidebarItemProps = null;
    mockPathname = "/";
    useLanguageStore.setState({ language: "en" });
  });

  afterEach(() => {
    useLanguageStore.setState({ language: "en" });
  });

  it("renders desktop context panel with unified custom-scrollbar container", () => {
    const { container } = render(<Sidebar chats={[]} collapsed={false} allConversations={[]} />);

    // Desktop aside is present
    const desktopAside = container.querySelector("aside.hidden.md\\:flex");
    expect(desktopAside).not.toBeNull();

    // Verify middle scroll area exists with expected flex and scrollbar classes
    const scrollContainer = desktopAside?.querySelector(".custom-scrollbar");
    expect(scrollContainer).not.toBeNull();
    expect(scrollContainer?.className).toContain("flex-1");
    expect(scrollContainer?.className).toContain("min-h-0");
    expect(scrollContainer?.className).toContain("overflow-y-auto");
  });

  it("TC-09: exposes the desktop sidebar as a nav landmark, not an aside with role=navigation", () => {
    const { container } = render(<Sidebar chats={[]} collapsed={false} allConversations={[]} />);

    const landmarks = screen.getAllByRole("navigation");
    expect(landmarks.some((el) => el.tagName === "NAV" && el.className.includes("md:flex"))).toBe(
      true
    );
    expect(container.querySelector('aside[role="navigation"]')).toBeNull();
  });

  it("TC-08 (2B): a collapsed panel hides the context panel but keeps the icon rail", () => {
    const { container } = render(<Sidebar chats={[]} collapsed={true} allConversations={[]} />);

    expect(container.querySelector("aside.hidden.md\\:flex")).toBeNull();
    const rail = container.querySelector("nav.hidden.md\\:flex");
    expect(rail).not.toBeNull();
    expect(rail?.className).toContain("w-[calc(4rem+var(--sal,0px))]");
  });

  it("TC-09 (2B): the section action labels the panel button while the rail keeps New chat", () => {
    const onNewChat = vi.fn();
    const onSectionAction = vi.fn();
    render(
      <Sidebar
        chats={[]}
        allConversations={[]}
        onNewChat={onNewChat}
        sectionActionLabel="New story"
        onSectionAction={onSectionAction}
      />
    );

    screen.getByRole("button", { name: /New story/ }).click();
    expect(onSectionAction).toHaveBeenCalledTimes(1);
    screen.getByRole("button", { name: "New Chat" }).click();
    expect(onNewChat).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["admin", 1],
    ["pro", 0],
  ])("TC-10 (2B): drawer shows the admin entry only for rank %s", (rank, count) => {
    render(
      <Sidebar
        chats={[]}
        mobileOpen={true}
        allConversations={[]}
        session={{ user: { rank, email: "u@example.com" } }}
      />
    );
    expect(screen.queryAllByText("Admin Management")).toHaveLength(count);
  });

  it("renders mobile drawer with X icon on close button and unified scroll container", () => {
    render(<Sidebar chats={[]} mobileOpen={true} allConversations={[]} />);

    // Close button has aria-label="Close sidebar" and contains an SVG icon
    const closeBtn = screen.getByLabelText("Close sidebar");
    expect(closeBtn).not.toBeNull();
    const svgIcon = closeBtn.querySelector("svg");
    expect(svgIcon).not.toBeNull();

    // Mobile dialog is portaled to document.body as a DIV (not <nav role="dialog">), containing an inner <nav>
    const mobileDialog = document.body.querySelector('[role="dialog"]');
    expect(mobileDialog).not.toBeNull();
    expect(mobileDialog?.tagName).toBe("DIV");
    expect(mobileDialog?.className).toContain("z-(--z-drawer)");
    expect(mobileDialog?.className).toContain("bg-(--surface)");
    expect(mobileDialog?.className).toContain("pb-[calc(1.25rem+var(--sab,0px))]");

    const innerNav = mobileDialog?.querySelector("nav");
    expect(innerNav).not.toBeNull();
    expect(innerNav?.getAttribute("role")).toBeNull();

    const overlay = document.body.querySelector(".bg-\\(--overlay\\)");
    expect(overlay).not.toBeNull();

    // Inside mobile drawer, the custom-scrollbar is present
    const mobileScrollContainer = mobileDialog?.querySelector(".custom-scrollbar");
    expect(mobileScrollContainer).not.toBeNull();
    expect(mobileScrollContainer?.className).toContain("flex-1");
    expect(mobileScrollContainer?.className).toContain("min-h-0");
    expect(mobileScrollContainer?.className).toContain("overflow-y-auto");
  });

  it("TC-P1-05: closes mobile drawer when clicking Admin Management or image section links", () => {
    mockPathname = "/images";
    const onCloseMobile = vi.fn();
    render(
      <Sidebar
        chats={[]}
        mobileOpen={true}
        onCloseMobile={onCloseMobile}
        allConversations={[]}
        session={{ user: { rank: "admin", email: "admin@example.com" } }}
      />
    );

    const mobileDialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    const galleryLink = Array.from(mobileDialog.querySelectorAll("a")).find(
      (a) => a.getAttribute("href") === "/gallery"
    );
    expect(galleryLink).toBeTruthy();
    galleryLink?.click();
    expect(onCloseMobile).toHaveBeenCalledTimes(1);

    screen.getByText("Admin Management").click();
    expect(onCloseMobile).toHaveBeenCalledTimes(2);
    mockPathname = "/";
  });

  it("attaches drag gesture props to mobile drawer motion.nav with snap-to-origin", () => {
    render(<Sidebar chats={[]} mobileOpen={true} allConversations={[]} />);

    expect(latestAsideProps.drag).toBe("x");
    expect(latestAsideProps.dragDirectionLock).toBe(true);
    expect(latestAsideProps.dragConstraints).toEqual({ left: -320, right: 0 });
    expect(latestAsideProps.dragElastic).toEqual({ left: 0.08, right: 0 });
    expect(latestAsideProps.dragSnapToOrigin).toBe(true);
    expect(typeof latestAsideProps.onDragEnd).toBe("function");
  });

  it("calls onCloseMobile when user drags beyond close threshold (-120px)", () => {
    const onCloseMobileMock = vi.fn();
    render(
      <Sidebar
        chats={[]}
        mobileOpen={true}
        allConversations={[]}
        onCloseMobile={onCloseMobileMock}
      />
    );

    const onDragEnd = latestAsideProps.onDragEnd as (
      event: unknown,
      info: { offset: { x: number }; velocity: { x: number } }
    ) => void;

    expect(onDragEnd).toBeDefined();

    // Drag beyond threshold (-120px)
    onDragEnd(undefined, { offset: { x: -120 }, velocity: { x: 0 } });
    expect(onCloseMobileMock).toHaveBeenCalledTimes(1);
  });

  it("does not call onCloseMobile when user drags below threshold (-50px)", () => {
    const onCloseMobileMock = vi.fn();
    render(
      <Sidebar
        chats={[]}
        mobileOpen={true}
        allConversations={[]}
        onCloseMobile={onCloseMobileMock}
      />
    );

    const onDragEnd = latestAsideProps.onDragEnd as (
      event: unknown,
      info: { offset: { x: number }; velocity: { x: number } }
    ) => void;

    expect(onDragEnd).toBeDefined();

    // Drag below threshold (-50px)
    onDragEnd(undefined, { offset: { x: -50 }, velocity: { x: 0 } });
    expect(onCloseMobileMock).not.toHaveBeenCalled();
  });

  it("maintains stable callback references passed to SidebarItem across re-renders (TC-PERF-01)", () => {
    const mockChats = [{ id: "conv-1", title: "Chat 1" }];
    const onSelectChat = vi.fn();
    const onRenameChat = vi.fn();
    const onDeleteChat = vi.fn();

    const { rerender } = render(
      <Sidebar
        chats={mockChats}
        onSelectChat={onSelectChat}
        onRenameChat={onRenameChat}
        onDeleteChat={onDeleteChat}
        session={{ user: { rank: "basic", email: "user1@example.com" } }}
      />
    );

    const props1 = latestSidebarItemProps;
    expect(props1).not.toBeNull();
    expect(props1?.conversation.id).toBe("conv-1");

    // Re-render with dummy prop change (unrelated prop session)
    rerender(
      <Sidebar
        chats={mockChats}
        onSelectChat={onSelectChat}
        onRenameChat={onRenameChat}
        onDeleteChat={onDeleteChat}
        session={{ user: { rank: "basic", email: "user2@example.com" } }}
      />
    );

    const props2 = latestSidebarItemProps;
    expect(props2).not.toBeNull();

    // Affirmation: callback instances MUST remain strictly identical (toBe)
    expect(props2?.onSelect).toBe(props1?.onSelect);
    expect(props2?.onRename).toBe(props1?.onRename);
    expect(props2?.onDelete).toBe(props1?.onDelete);

    // Counter-factual: changing callback prop MUST change the memoized reference (not.toBe)
    const newOnSelectChat = vi.fn();
    rerender(
      <Sidebar
        chats={mockChats}
        onSelectChat={newOnSelectChat}
        onRenameChat={onRenameChat}
        onDeleteChat={onDeleteChat}
        session={{ user: { rank: "basic", email: "user2@example.com" } }}
      />
    );

    const props3 = latestSidebarItemProps;
    expect(props3?.onSelect).not.toBe(props1?.onSelect);
    // Other callbacks whose inputs didn't change remain stable
    expect(props3?.onRename).toBe(props1?.onRename);
    expect(props3?.onDelete).toBe(props1?.onDelete);
  });

  it("renders localized UI labels in Vietnamese without prop drilling (TC-I18N-02)", () => {
    useLanguageStore.setState({ language: "vi" });

    render(
      <Sidebar
        chats={[]}
        mobileOpen={true}
        session={{ user: { rank: "admin", email: "admin@example.com" } }}
      />
    );

    // Admin management label localized in vi.ts (rendered in desktop & mobile)
    expect(screen.getAllByText("Quản lý hệ thống").length).toBeGreaterThanOrEqual(1);

    // Close button localized aria-label
    expect(screen.getByLabelText("Đóng thanh bên")).toBeInTheDocument();

    // Empty state hint localized in vi.ts
    expect(
      screen.getAllByText("Bắt đầu cuộc trò chuyện mới để sử dụng ngay").length
    ).toBeGreaterThanOrEqual(1);
  });

  it("phase 4 TC-12: desktop images aside avoids duplicate image section tabs while mobile drawer keeps them", () => {
    mockPathname = "/gallery";
    useLanguageStore.setState({ language: "vi" });
    const { container } = render(
      <Sidebar chats={[]} collapsed={false} mobileOpen={true} allConversations={[]} />
    );

    const desktopAside = container.querySelector("aside.hidden.md\\:flex");
    expect(desktopAside).not.toBeNull();
    expect(desktopAside?.querySelector('a[href="/images"]')).toBeNull();
    expect(desktopAside?.querySelector('a[href="/gallery"]')).toBeNull();
    expect(desktopAside?.querySelector('a[href="/describe"]')).toBeNull();

    const mobileDialog = document.body.querySelector('[role="dialog"]');
    expect(mobileDialog).not.toBeNull();
    const mobileLinks = Array.from(mobileDialog?.querySelectorAll("a") ?? []);
    expect(
      mobileLinks.some((a) => a.getAttribute("href") === "/images" && a.textContent === "Tạo ảnh")
    ).toBe(true);
    expect(
      mobileLinks.some((a) => a.getAttribute("href") === "/gallery" && a.textContent === "Thư viện")
    ).toBe(true);
    expect(
      mobileLinks.some(
        (a) => a.getAttribute("href") === "/describe" && a.textContent === "Mô tả ảnh"
      )
    ).toBe(true);
    expect(document.querySelector('[aria-label="Ảnh"]')).not.toBeNull();
    expect(screen.queryByText("Image Studio")).toBeNull();
  });

  it("D10-F02 & D10-F04: exposes /privacy, /terms, and Data & Privacy settings button in mobile drawer", () => {
    useLanguageStore.setState({ language: "en" });
    render(
      <Sidebar
        chats={[]}
        collapsed={false}
        mobileOpen={true}
        session={{ user: { rank: "basic", email: "user@example.com" } }}
      />
    );

    const mobileDialog = document.body.querySelector('[role="dialog"]');
    expect(mobileDialog).not.toBeNull();
    expect(mobileDialog?.querySelector('a[href="/privacy"]')).not.toBeNull();
    expect(mobileDialog?.querySelector('a[href="/terms"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Data & Privacy" })).toBeInTheDocument();
  });
});
