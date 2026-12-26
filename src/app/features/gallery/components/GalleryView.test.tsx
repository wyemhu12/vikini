import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { GalleryView } from "./GalleryView";

const mockSetSelectedImage = vi.fn();
const SAMPLE_IMAGE = {
  id: "img-1",
  url: "https://example.com/test.png",
  prompt: "A beautiful mountain",
  createdAt: "2026-06-01T00:00:00Z",
  model: "gemini-3.1-flash-image",
};
const mockSetModeFilter = vi.fn();
const mockHandleOpenInStudio = vi.fn();
let mockImages: Array<{
  id: string;
  url: string;
  prompt: string;
  createdAt: string;
  model?: string;
  resolution?: string;
  hasSvgOnlyPreview?: boolean;
  isLegacyModel?: boolean;
  svgAsset?: { storagePath: string; downloadUrl: string; sizeBytes: number; layerCount: number };
}> = [SAMPLE_IMAGE];
let mockSelectedImage: (typeof mockImages)[number] | null = SAMPLE_IMAGE;
let mockAvailableModels: string[] = [];
let mockHasLegacyModels = false;
let mockLoading = false;
let mockError: string | null = null;
const mockRetryLoad = vi.fn();
const mockSetShowFavoritesOnly = vi.fn();
let mockCompareMode = false;
let mockShowFavoritesOnly = false;
const mockToggleCompareImage = vi.fn();

vi.mock("./hooks/useGalleryController", () => ({
  useGalleryController: () => ({
    t: (key: string) => key,
    language: "en",
    router: { push: vi.fn() },
    images: mockImages,
    filteredImages: mockImages,
    availableModels: mockAvailableModels,
    hasLegacyModels: mockHasLegacyModels,
    selectedImage: mockSelectedImage,
    setSelectedImage: mockSetSelectedImage,
    loading: mockLoading,
    error: mockError,
    retryLoad: mockRetryLoad,
    loadingMore: false,
    hasMore: false,
    searchQuery: "",
    setSearchQuery: vi.fn(),
    dateFilter: "all",
    setDateFilter: vi.fn(),
    modelFilter: "all",
    setModelFilter: vi.fn(),
    modeFilter: "all",
    setModeFilter: mockSetModeFilter,
    showFavoritesOnly: mockShowFavoritesOnly,
    setShowFavoritesOnly: mockSetShowFavoritesOnly,
    deleting: null,
    compareMode: mockCompareMode,
    compareImages: [],
    showCompareModal: false,
    setShowCompareModal: vi.fn(),
    handleToggleCompareMode: vi.fn(),
    handleToggleCompareImage: mockToggleCompareImage,
    handleOpenCompare: vi.fn(),
    handleSwapCompareImages: vi.fn(),
    isImageSelectedForCompare: vi.fn().mockReturnValue(false),
    currentImageIndex: 0,
    handlePrevImage: vi.fn(),
    handleNextImage: vi.fn(),
    handleRemix: vi.fn(),
    handleOpenInStudio: mockHandleOpenInStudio,
    handleDelete: vi.fn(),
    loadMoreRef: { current: null },
  }),
  DATE_FILTER_OPTIONS: [],
  MODE_FILTER_OPTIONS: [
    { value: "all", labelKey: "galleryModeAll" },
    { value: "svg_layering", labelKey: "studioModeSvgLayering" },
  ],
}));

vi.mock("../../chat/hooks/useTheme", () => ({
  useTheme: () => ({
    theme: "muc-dark",
    toggleMode: vi.fn(),
  }),
}));

vi.mock("../../layout/components/AppFrame", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="app-frame-mock">{children}</div>
  ),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: React.ReactNode; href: string }) => (
    <a {...props}>{children}</a>
  ),
}));

vi.mock("./ImageCompareModal", () => ({
  default: () => <div data-testid="compare-modal-mock" />,
}));

describe("GalleryView - Modal Close Button & Tokens (UI-02, M5, M8)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: { projects: [] } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );
    mockImages = [SAMPLE_IMAGE];
    mockSelectedImage = SAMPLE_IMAGE;
    mockAvailableModels = [];
    mockLoading = false;
    mockError = null;
    mockRetryLoad.mockClear();
    mockSetShowFavoritesOnly.mockClear();
    mockCompareMode = false;
    mockShowFavoritesOnly = false;
    mockToggleCompareImage.mockClear();
    mockSetSelectedImage.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders inside the shared AppFrame with a single page h1", () => {
    mockSelectedImage = null;
    render(<GalleryView />);
    expect(screen.getByTestId("app-frame-mock")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("TC-10: shows an empty state linking to Image Studio when there are no images", () => {
    mockImages = [];
    mockSelectedImage = null;
    render(<GalleryView />);
    expect(screen.getByRole("status")).toHaveTextContent("galleryNoImages");
    expect(screen.getByRole("link", { name: "galleryEmptyAction" })).toHaveAttribute(
      "href",
      "/images"
    );
  });

  it("renders image details modal with accessible close buttons", () => {
    render(<GalleryView />);

    expect(screen.getAllByText("galleryImageDetails").length).toBeGreaterThanOrEqual(1);

    const closeButtons = screen.getAllByRole("button", { name: "closeImageDetails" });
    expect(closeButtons.length).toBeGreaterThanOrEqual(1);
    expect(closeButtons[0].getAttribute("aria-label")).toBe("closeImageDetails");
  });

  it("calls setSelectedImage(null) when close button is clicked", () => {
    render(<GalleryView />);

    const closeButtons = screen.getAllByRole("button", { name: "closeImageDetails" });
    fireEvent.click(closeButtons[0]);

    expect(mockSetSelectedImage).toHaveBeenCalledWith(null);
  });

  it("uses text-(--on-accent) on Remix button rather than raw text-white", () => {
    render(<GalleryView />);

    const remixBtn = screen.getByRole("button", { name: /galleryRemix/i });
    expect(remixBtn).toBeInTheDocument();
    expect(remixBtn.className).toContain("text-(--on-accent)");
    expect(remixBtn.className).not.toContain("text-white");
  });

  it("3D TC-02: names both filter selects", () => {
    mockSelectedImage = null;
    mockAvailableModels = ["gemini-3.1-flash-image"];
    render(<GalleryView />);
    expect(screen.getByRole("combobox", { name: "galleryDateFilter" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "galleryModelFilter" })).toBeInTheDocument();
  });

  it("phase 4 TC-09: an empty library shows only the empty state", () => {
    mockImages = [];
    mockSelectedImage = null;
    render(<GalleryView />);
    expect(screen.queryByPlaceholderText("gallerySearch")).toBeNull();
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /compareImages/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /galleryFavorites/ })).toBeNull();
    expect(screen.getByRole("link", { name: "galleryEmptyAction" })).toHaveAttribute(
      "href",
      "/images"
    );
  });

  it("phase 4 TC-10: filter controls share one height and favorites is a toggle", () => {
    mockSelectedImage = null;
    mockAvailableModels = ["gemini-3.1-flash-image"];
    render(<GalleryView />);
    const search = screen.getByPlaceholderText("gallerySearch");
    const [dateSelect, modelSelect] = screen.getAllByRole("combobox");
    const favorites = screen.getByRole("button", { name: /galleryFavorites/ });
    for (const el of [search, dateSelect, modelSelect, favorites]) {
      expect(el.className).toContain("h-10");
    }
    expect(favorites).toHaveAttribute("aria-pressed", "false");
    expect(favorites.className).not.toMatch(/pink/);
    fireEvent.click(favorites);
    expect(mockSetShowFavoritesOnly).toHaveBeenCalledWith(true);
  });

  it("phase 4 TC-11: keeps filters while the library is still loading", () => {
    mockImages = [];
    mockSelectedImage = null;
    mockLoading = true;
    render(<GalleryView />);
    expect(screen.getByPlaceholderText("gallerySearch")).toBeInTheDocument();
  });

  it("phase 4: uses the shared Images header and no uppercase detail labels", () => {
    const { unmount } = render(<GalleryView />);
    // Detail labels live in the image modal (open by default in this mock).
    const modalClasses = Array.from(document.body.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(modalClasses.filter((c) => c.split(/\s+/).includes("uppercase"))).toEqual([]);
    unmount();
    mockSelectedImage = null;
    render(<GalleryView />);
    expect(screen.getByRole("navigation", { name: /Chế độ ảnh|Image modes/ })).toBeInTheDocument();
    const classes = Array.from(document.body.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(classes.filter((c) => c.split(/\s+/).includes("uppercase"))).toEqual([]);
  });

  it("6C TC-01: image cards are keyboard-reachable buttons that open the details", () => {
    mockSelectedImage = null;
    render(<GalleryView />);
    const card = screen.getByRole("button", { name: SAMPLE_IMAGE.prompt });
    expect(card).not.toHaveAttribute("aria-pressed");
    expect(card.className).toContain("focus-visible:ring-2");
    expect(card.innerHTML).toContain("group-focus-visible:opacity-100");
    fireEvent.click(card);
    expect(mockSetSelectedImage).toHaveBeenCalledWith(SAMPLE_IMAGE);
  });

  it("6C TC-02: in compare mode a card toggles its selection instead of opening", () => {
    mockSelectedImage = null;
    mockCompareMode = true;
    render(<GalleryView />);
    const card = screen.getByRole("button", { name: SAMPLE_IMAGE.prompt });
    expect(card).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(card);
    expect(mockToggleCompareImage).toHaveBeenCalledWith(SAMPLE_IMAGE);
    expect(mockSetSelectedImage).not.toHaveBeenCalled();
  });

  it("NP-4: renders role='alert' + Retry instead of EmptyState when gallery load fails", () => {
    mockImages = [];
    mockSelectedImage = null;
    mockError = "galleryLoadFailed";
    render(<GalleryView />);

    expect(screen.queryByText("galleryNoImages")).toBeNull();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("galleryLoadFailed");
    fireEvent.click(screen.getByRole("button", { name: "tryAgain" }));
    expect(mockRetryLoad).toHaveBeenCalledTimes(1);
  });

  it("TC-NB3-GAL: renders SVG-only placeholder without broken Image, Legacy badge, and Mode filter pills", () => {
    mockSelectedImage = null;
    mockHasLegacyModels = true;
    mockAvailableModels = ["gemini-nano-banana-3", "dall-e-3"];
    mockImages = [
      {
        id: "svg-1",
        url: "",
        prompt: "Vector emblem",
        createdAt: "2026-12-10T00:00:00Z",
        model: "gemini-nano-banana-3",
        hasSvgOnlyPreview: true,
        svgAsset: {
          storagePath: "u/c/vec.svg",
          downloadUrl: "https://signed/vec.svg",
          sizeBytes: 300,
          layerCount: 3,
        },
      },
      {
        id: "old-1",
        url: "https://cdn/old.png",
        prompt: "Old DALL-E artwork",
        createdAt: "2025-01-01T00:00:00Z",
        model: "dall-e-3",
        isLegacyModel: true,
      },
    ];

    render(<GalleryView />);
    expect(screen.getByText("SVG")).toBeInTheDocument();
    expect(screen.getByText("galleryLegacyBadge")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "studioModeSvgLayering" }));
    expect(mockSetModeFilter).toHaveBeenCalledWith("svg_layering");
  });

  it("TC-BUG3-01 & TC-BUG3-02: shows SVG badge on Layered SVG with raster preview, once on SVG-only, and never on regular raster", () => {
    mockSelectedImage = null;
    mockImages = [
      {
        id: "svg-raster-1",
        url: "https://cdn/preview.png",
        prompt: "Mountain sunrise emblem",
        createdAt: "2026-12-10T00:00:00Z",
        model: "gemini-nano-banana-3",
        resolution: "2K",
        svgAsset: {
          storagePath: "u/c/mountain.svg",
          downloadUrl: "https://signed/mountain.svg",
          sizeBytes: 1200,
          layerCount: 4,
        },
      },
      {
        id: "svg-only-1",
        url: "",
        prompt: "Vector only emblem",
        createdAt: "2026-12-10T00:00:00Z",
        model: "gemini-nano-banana-3",
        hasSvgOnlyPreview: true,
        svgAsset: {
          storagePath: "u/c/only.svg",
          downloadUrl: "https://signed/only.svg",
          sizeBytes: 300,
          layerCount: 3,
        },
      },
      {
        id: "raster-1",
        url: "https://cdn/photo.png",
        prompt: "Espresso cup photo",
        createdAt: "2026-12-10T00:00:00Z",
        model: "gemini-nano-banana-3",
        resolution: "1K",
      },
    ];

    render(<GalleryView />);

    const svgRasterCard = screen.getByRole("button", { name: "Mountain sunrise emblem" });
    expect(svgRasterCard.querySelector("img")).toHaveAttribute("src", "https://cdn/preview.png");
    expect(svgRasterCard).toHaveTextContent("2K");
    expect(svgRasterCard).toHaveTextContent("SVG");

    const svgOnlyCard = screen.getByRole("button", { name: "Vector only emblem" });
    expect(svgOnlyCard.textContent?.match(/SVG/g)).toHaveLength(1);

    const regularCard = screen.getByRole("button", { name: "Espresso cup photo" });
    expect(regularCard).not.toHaveTextContent("SVG");

    const classes = Array.from(document.body.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(classes.filter((c) => c.split(/\s+/).includes("uppercase"))).toEqual([]);
  });

  it("TC-W3-01 (A3-08): keeps search/filter toolbar visible when Favorites filter returns empty and resets filter on click", () => {
    mockSelectedImage = null;
    mockImages = [];
    mockShowFavoritesOnly = true;

    render(<GalleryView />);

    expect(screen.getByPlaceholderText("gallerySearch")).toBeInTheDocument();
    const favBtn = screen.getByRole("button", { name: "galleryFavorites" });
    expect(favBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("galleryNoFavorites");

    fireEvent.click(screen.getByRole("button", { name: "galleryShowAllImages" }));
    expect(mockSetShowFavoritesOnly).toHaveBeenCalledWith(false);
  });

  it("TC-P2-04 & TC-P3-02: keeps disabled fixed-width model filter combobox mounted while loading to prevent CLS", () => {
    mockSelectedImage = null;
    mockImages = [];
    mockAvailableModels = [];
    mockLoading = true;

    render(<GalleryView />);

    const modelSelect = screen.getByRole("combobox", { name: "galleryModelFilter" });
    expect(modelSelect).toBeInTheDocument();
    expect(modelSelect).toBeDisabled();
    expect(modelSelect.className).toContain("w-44");
    expect(modelSelect.className).toContain("sm:w-48");
  });
});
