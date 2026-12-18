// /app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import NovelcrafterTopBar from "./NovelcrafterTopBar";

const mockSetLanguage = vi.fn();

const DICT: Record<string, string> = {
  novelcrafterRoutingButton: "Cài đặt AI",
  novelcrafterAiSettingsSummary: "GEM tổng: {gem} · Persona tổng: {persona}",
  novelcrafterNoMasterGem: "Chưa chọn GEM Tổng",
  novelcrafterNoMasterPersona: "Không dùng Persona Tổng",
  novelcrafterMoreMenu: "Thêm",
  novelcrafterPromptStudioOpen: "Quản lý Prompt",
  novelcrafterExportMenuBtn: "Xuất bản thảo",
  novelcrafterExportIncludeBible: "Kèm hồ sơ truyện",
  novelcrafterExportIncludeSummaries: "Kèm tóm tắt chương",
  novelcrafterExportMarkdownBtn: "Xuất Markdown",
  novelcrafterExportPlainTextBtn: "Xuất văn bản thuần",
  novelcrafterExportFormatDocx: "Xuất Word (.docx)",
  novelcrafterExportFormatEpub: "Xuất Ebook (.epub)",
  novelcrafterExportFormatJson: "Sao lưu toàn bộ (.json)",
  novelcrafterImportBackupBtn: "Nhập bản sao lưu (.json)",
  novelcrafterLanguageSwitch: "Ngôn ngữ: {lang}",
  currentLanguageName: "Tiếng Việt",
  themes: "Giao diện",
  novelcrafterOpenStoriesMenu: "Mở danh sách truyện",
  novelcrafterToggleNavigatorPane: "Cột trái",
  novelcrafterQuickCheckMobileMenu: "Kiểm tra nhanh chương",
  novelcrafterQuickCheckGuideMenu: "Hướng dẫn Kiểm tra nhanh",
  novelcrafterQuickCheckGuideTitle: "Hướng dẫn Kiểm tra nhanh (Decisions API)",
  novelcrafterQuickCheckSubtitle: "Đánh giá tức thì 6 tiêu chí bằng Decisions API",
  novelcrafterQuickCheckGuideIntroTitle: "1. Kiểm tra nhanh là gì?",
};

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: mockSetLanguage,
    t: (key: string) => DICT[key] ?? key,
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("@/app/features/chat/components/ModelSelector", () => ({
  default: () => <div data-testid="model-selector" />,
}));

vi.mock("../../layout/components/ThemeMenuItems", () => ({
  default: () => <div data-testid="theme-items" />,
}));

vi.mock("next/link", () => ({
  default: React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>(
    function MockLink({ href, children, ...rest }, ref) {
      return (
        <a ref={ref} href={href} {...rest}>
          {children}
        </a>
      );
    }
  ),
}));

type Props = React.ComponentProps<typeof NovelcrafterTopBar>;

function makeProps(overrides: Partial<Props> = {}): Props {
  return {
    storyTitle: "Gió mùa cuối",
    onRenameTitle: vi.fn(),
    selectedModel: "gemini-3.8-flash",
    onSelectModel: vi.fn(),
    allowedModelIds: new Set<string>(),
    masterGem: { id: "g1", name: "Văn xuôi trữ tình" } as Props["masterGem"],
    masterPersona: null,
    saveStatus: "saved",
    chapterWordCount: 1284,
    onRetrySave: vi.fn(),
    onOpenRoutingModal: vi.fn(),
    onExportManuscript: vi.fn(),
    showLeftPane: true,
    onToggleLeftPane: vi.fn(),
    showRightPane: true,
    onToggleRightPane: vi.fn(),
    ...overrides,
  };
}

function openMenu() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Thêm" }), {
    button: 0,
    ctrlKey: false,
  });
}

describe("NovelcrafterTopBar (5A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("has a single non-accent AI settings button describing the master GEM/Persona (TC-01)", () => {
    const props = makeProps();
    render(<NovelcrafterTopBar {...props} />);

    const settings = screen.getByRole("button", { name: "Cài đặt AI" });
    expect(settings).toHaveAccessibleDescription(
      "GEM tổng: Văn xuôi trữ tình · Persona tổng: Không dùng Persona Tổng"
    );
    expect(settings.className).not.toContain("bg-(--accent)");

    for (const button of screen.getAllByRole("button")) fireEvent.click(button);
    expect(props.onOpenRoutingModal).toHaveBeenCalledTimes(1);
  });

  it("drops the GEM/Persona badges, uppercase labels and horizontal scrolling (TC-02)", () => {
    const { container } = render(<NovelcrafterTopBar {...makeProps()} />);
    expect(screen.queryByText(/novelcrafterMasterGemBadge/)).toBeNull();
    expect(screen.queryByText(/novelcrafterMasterPersonaBadge/)).toBeNull();
    const classes = Array.from(container.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(classes.filter((c) => /(^|\s)(uppercase|overflow-x-auto)(\s|$)/.test(c))).toEqual([]);
    expect(container.querySelector("header")?.querySelectorAll("button, a, input").length).toBe(5);
  });

  it("groups secondary actions in the More menu (TC-03)", () => {
    render(<NovelcrafterTopBar {...makeProps()} />);
    openMenu();

    expect(screen.getByRole("menuitem", { name: "Quản lý Prompt" })).toHaveAttribute(
      "href",
      "/novelcrafter/prompts"
    );
    expect(screen.getAllByRole("menuitemcheckbox")).toHaveLength(2);
    expect(screen.getByRole("menuitem", { name: "Xuất Markdown" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Xuất văn bản thuần" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Xuất Word (.docx)" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Xuất Ebook (.epub)" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Sao lưu toàn bộ (.json)" })).toBeInTheDocument();
    // TC-U10: on desktop, language & theme live only in the bottom-left settings menu.
    expect(screen.queryByRole("menuitem", { name: "Ngôn ngữ: Tiếng Việt" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Giao diện" })).toBeNull();
  });

  it("exports with the chosen options (TC-04)", () => {
    const props = makeProps();
    render(<NovelcrafterTopBar {...props} />);
    openMenu();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Kèm hồ sơ truyện" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Xuất Markdown" }));
    expect(props.onExportManuscript).toHaveBeenCalledWith({
      format: "md",
      includeStoryBible: false,
      includeChapterSummaries: true,
    });
  });

  it("TC-U11: mobile layout adds the story-list button and app settings in the More menu", () => {
    const onOpenSidebar = vi.fn();
    const props = makeProps({ isMobileLayout: true, onOpenSidebar });
    render(<NovelcrafterTopBar {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Mở danh sách truyện" }));
    expect(onOpenSidebar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Cài đặt AI" })).toBeNull();

    openMenu();
    expect(screen.getByRole("menuitem", { name: "Ngôn ngữ: Tiếng Việt" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Giao diện" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Cài đặt AI" }));
    expect(props.onOpenRoutingModal).toHaveBeenCalledTimes(1);

    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Ngôn ngữ: Tiếng Việt" }));
    expect(mockSetLanguage).toHaveBeenCalledWith("en");
  });

  it("omits export entries when export is unavailable (TC-05)", () => {
    render(<NovelcrafterTopBar {...makeProps({ onExportManuscript: undefined })} />);
    openMenu();
    expect(screen.queryAllByRole("menuitemcheckbox")).toHaveLength(0);
    expect(screen.queryByRole("menuitem", { name: "Xuất Markdown" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Quản lý Prompt" })).toBeInTheDocument();
  });

  it("opens built-in Quick Check Guide dialog from More menu and triggers mobile Quick Check", () => {
    const onOpenQuickCheck = vi.fn();
    render(<NovelcrafterTopBar {...makeProps({ isMobileLayout: true, onOpenQuickCheck })} />);

    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Kiểm tra nhanh chương" }));
    expect(onOpenQuickCheck).toHaveBeenCalledTimes(1);

    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Hướng dẫn Kiểm tra nhanh" }));
    expect(
      screen.getByRole("dialog", { name: "Hướng dẫn Kiểm tra nhanh (Decisions API)" })
    ).toBeInTheDocument();
    expect(screen.getByText("1. Kiểm tra nhanh là gì?")).toBeInTheDocument();
  });

  it("uses novelcrafterRenameStory title inside rename story dialog", () => {
    render(
      <NovelcrafterTopBar
        {...makeProps({
          renamingStoryId: "story-1",
          renameStoryTitle: "Tên cũ",
          onChangeRenameStoryTitle: vi.fn(),
          onConfirmRenameStory: vi.fn(),
          onCloseRenameStoryModal: vi.fn(),
        })}
      />
    );

    expect(screen.getByRole("dialog", { name: "novelcrafterRenameStory" })).toBeInTheDocument();
  });

  it("opens unified Prompt Studio directly when onOpenPromptStudio is provided and triggers DOCX/JSON export options (Phase 4 Wave 7)", () => {
    const onOpenPromptStudio = vi.fn();
    const onImportBackupFile = vi.fn();
    const props = makeProps({ onOpenPromptStudio, onImportBackupFile });
    render(<NovelcrafterTopBar {...props} />);

    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Quản lý Prompt" }));
    expect(onOpenPromptStudio).toHaveBeenCalledTimes(1);

    openMenu();
    expect(screen.getByRole("menuitem", { name: "Nhập bản sao lưu (.json)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Xuất Word (.docx)" }));
    expect(props.onExportManuscript).toHaveBeenCalledWith({
      format: "docx",
      includeStoryBible: true,
      includeChapterSummaries: true,
    });
  });

  it("TC-MW-01: ignores Enter during IME composition in title input and rename story modal", () => {
    const onConfirmRenameStory = vi.fn();
    render(
      <NovelcrafterTopBar
        {...makeProps({
          renamingStoryId: "story-1",
          renameStoryTitle: "Tên mới",
          onChangeRenameStoryTitle: vi.fn(),
          onConfirmRenameStory,
          onCloseRenameStoryModal: vi.fn(),
        })}
      />
    );

    const titleInput = screen.getByLabelText("novelcrafterStoryTitlePlaceholder");
    const blurSpy = vi.spyOn(titleInput, "blur");
    titleInput.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
        isComposing: true,
      })
    );
    titleInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, cancelable: true })
    );
    expect(blurSpy).not.toHaveBeenCalled();
    titleInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    );
    expect(blurSpy).toHaveBeenCalledTimes(1);

    const modalInput = screen.getByDisplayValue("Tên mới");
    modalInput.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
        isComposing: true,
      })
    );
    modalInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, cancelable: true })
    );
    expect(onConfirmRenameStory).not.toHaveBeenCalled();

    modalInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    );
    expect(onConfirmRenameStory).toHaveBeenCalledTimes(1);
  });
});
