import { test, expect } from "@playwright/test";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { setupNetworkGuard, assertNoUnhandledRequests } from "./helpers/network-guard";
import { mockAuthenticatedSession } from "./helpers/mock-session";
import { setupMockChat } from "./helpers/mock-chat";
import { setupMockProjects } from "./helpers/mock-projects";
import { setupMockImageGen } from "./helpers/mock-image-gen";
import { setupMockNovelcrafter } from "./helpers/mock-novelcrafter";

async function settleStudio(page: import("@playwright/test").Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.locator("#nc-manuscript, [role='tablist']").first().waitFor({ timeout: 45_000 });
}

test.describe("Novelcrafter Studio (Phase 8A E2E)", () => {
  test.setTimeout(120_000);

  test("1. Fresh Story Wizard builds and applies One-Shot blueprint", async ({ page }) => {
    const unhandled = await setupNetworkGuard(page, { mode: "enforce" });
    await mockAuthenticatedSession(page);
    await setupMockChat(page);
    await setupMockProjects(page);
    await setupMockImageGen(page);

    const emptyState = createDefaultStoryState("Chương 1");
    await setupMockNovelcrafter(page, { initialState: emptyState });

    await page.goto("/novelcrafter");
    await settleStudio(page);

    const ideaText = "Một thám tử mất trí nhớ ở Đà Lạt.";
    await page.getByRole("button", { name: /One-Shot/i }).click();
    await page.getByLabel(/Describe your story idea|Mô tả ý tưởng truyện/i).fill(ideaText);

    const streamReqPromise = page.waitForRequest(
      (req) => req.url().includes("/api/novelcrafter/stream") && req.method() === "POST"
    );
    await page.getByRole("button", { name: /Build Blueprint Now|Dựng khung ngay/i }).click();
    const streamReq = await streamReqPromise;
    const streamBody = streamReq.postDataJSON() as {
      wizardTask?: string;
      aiOutputLanguage?: string;
      storyBible?: { braindump?: string };
    };
    expect(streamBody.wizardTask).toBe("blueprint");
    expect(streamBody.aiOutputLanguage).toBe("off");
    expect(streamBody.storyBible?.braindump).toBe(ideaText);

    await expect(page.getByText("Minh Quân")).toBeVisible();
    await page
      .getByRole("button", { name: /Apply & Start Writing|Áp dụng & bắt đầu viết/i })
      .click();

    await expect(page.getByRole("tab", { name: /Outline|Dàn ý/i })).toHaveCount(0);
    assertNoUnhandledRequests(unhandled);
  });

  test("2. Next-Beat Choices generates 3 directions and appends selected beat", async ({
    page,
  }) => {
    const unhandled = await setupNetworkGuard(page, { mode: "enforce" });
    await mockAuthenticatedSession(page);
    await setupMockChat(page);
    await setupMockProjects(page);
    await setupMockImageGen(page);

    const seeded = createDefaultStoryState("Chương 1: Đêm Mưa");
    seeded.storyBible.storyFormat = "one_shot";
    seeded.chapters[0].scenes = "- Mở màn giữa cơn mưa lạnh.";
    seeded.chapters[0].content = "Mưa rơi dày đặc trên con đường dốc vắng bóng người.";
    await setupMockNovelcrafter(page, { initialState: seeded });

    await page.goto("/novelcrafter");
    await settleStudio(page);

    await page
      .getByRole("button", { name: /Suggest 3 Next Turns|Gợi ý 3 hướng tiếp theo/i })
      .click();
    await expect(page.getByText("Dòng chữ sau tấm ảnh")).toBeVisible();
    await page.getByRole("button", { name: /Dòng chữ sau tấm ảnh/i }).click();

    await expect(page.getByText(/chữ ký của chính mình/i)).toBeVisible({ timeout: 15_000 });
    assertNoUnhandledRequests(unhandled);
  });

  test("3. Style Studio preset switch and Anti-AI-Slop toggle persist in Story Bible", async ({
    page,
  }) => {
    const unhandled = await setupNetworkGuard(page, { mode: "enforce" });
    await mockAuthenticatedSession(page);
    await setupMockChat(page);
    await setupMockProjects(page);
    await setupMockImageGen(page);

    const seeded = createDefaultStoryState("Chương 1");
    seeded.chapters[0].content = "Nội dung mở đầu ngắn.";
    const { getSavedState } = await setupMockNovelcrafter(page, { initialState: seeded });

    await page.goto("/novelcrafter");
    await settleStudio(page);

    await page.getByRole("tab", { name: /Story Bible|Hồ sơ Truyện/i }).click();
    await page
      .getByRole("button", { name: /Style|Văn phong/i })
      .first()
      .click();
    const styleLibraryTab = page.getByRole("tab", { name: /Style Library|Văn phong có sẵn/i });
    await expect(styleLibraryTab).toBeVisible();
    await styleLibraryTab.click();

    const noirPresetBtn = page.getByRole("button", {
      name: /Crisp Noir Thriller|Trinh thám sắc lạnh/i,
    });
    await noirPresetBtn.click();
    await expect(noirPresetBtn).toHaveAttribute("aria-pressed", "true");

    const antiSlopToggle = page.getByRole("button", {
      name: /Anti-AI-Slop: On|Hạn chế văn mẫu AI: Bật/i,
    });
    await antiSlopToggle.click();
    await expect(
      page.getByRole("button", { name: /Anti-AI-Slop: Off|Hạn chế văn mẫu AI: Tắt/i })
    ).toHaveAttribute("aria-pressed", "false");

    await expect
      .poll(() => getSavedState().storyBible.stylePresetId, { timeout: 10_000 })
      .toBe("noir_thriller");
    await expect.poll(() => getSavedState().storyBible.antiAiSlop, { timeout: 10_000 }).toBe(false);
    assertNoUnhandledRequests(unhandled);
  });

  test("4. 1-Click AI Polish preview/accept and Snapshot A vs B diff comparison", async ({
    page,
  }) => {
    const unhandled = await setupNetworkGuard(page, { mode: "enforce" });
    await mockAuthenticatedSession(page);
    await setupMockChat(page);
    await setupMockProjects(page);
    await setupMockImageGen(page);

    const seeded = createDefaultStoryState("Chương 1");
    seeded.chapters[0].content =
      "Anh đứng lặng giữa căn phòng tối, tim đập thình thịch nghe tiếng bước chân ngoài hành lang gỗ. Mưa vẫn gõ đều lên khung cửa kính cũ kỹ, mang theo mùi thông ẩm lạnh của cao nguyên. Trên mặt bàn phủ bụi là phong bì màu vàng ố chưa bóc, bên cạnh chiếc đồng hồ quả quýt đã ngừng chạy từ nửa đêm qua. Anh hít sâu một hơi, vươn tay chạm vào dấu sáp đỏ in hình chiếc chìa khóa gãy và tự hỏi ai đã gửi nó đến đây lúc trời vừa đổ mưa lớn.";
    seeded.chapters[0].snapshots = [
      {
        id: "snap-a",
        label: "Bản A",
        content: "Anh đứng trong phòng tối.",
        wordCount: 5,
        createdAt: 1700000000000,
      },
      {
        id: "snap-b",
        label: "Bản B",
        content: "Anh đứng lặng trong phòng tối nghe gió rít.",
        wordCount: 9,
        createdAt: 1700000060000,
      },
    ];
    await setupMockNovelcrafter(page, { initialState: seeded });

    await page.goto("/novelcrafter");
    await settleStudio(page);

    await page.getByRole("button", { name: /1-Click AI Polish|Trau chuốt bằng AI/i }).click();
    await page.getByRole("button", { name: /Polish Full Chapter|Bắt đầu trau chuốt/i }).click();
    await expect(page.getByText(/chững lại giữa lồng ngực/i)).toBeVisible();
    await page.getByRole("button", { name: /Accept All|Áp dụng tất cả/i }).click();
    await expect(page.getByText(/hơi thở anh chững lại giữa lồng ngực/i)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: /Snapshots|Lịch sử bản lưu/i }).click();
    await expect(
      page.getByRole("button", { name: /Before AI Polish|Trước khi trau chuốt bằng AI/i })
    ).toBeVisible();
    await page.getByRole("button", { name: /Bản A/i }).click();
    const compareSelect = page.getByLabel(/Compare with|So sánh với/i);
    await compareSelect.selectOption("snap-b");
    await expect(page.getByText(/nghe gió rít/i)).toBeVisible();
    assertNoUnhandledRequests(unhandled);
  });

  test("5. Manuscript Import (.md) and Custom Export Modal work end-to-end", async ({ page }) => {
    const unhandled = await setupNetworkGuard(page, { mode: "enforce" });
    await mockAuthenticatedSession(page);
    await setupMockChat(page);
    await setupMockProjects(page);
    await setupMockImageGen(page);

    const seeded = createDefaultStoryState("Chương 1: Ban Đầu");
    seeded.chapters[0].content = "Câu chuyện bắt đầu tại ga xe lửa cũ.";
    await setupMockNovelcrafter(page, { initialState: seeded });

    await page.goto("/novelcrafter");
    await settleStudio(page);

    await page.getByRole("button", { name: /^(More|Thêm)$/i }).click();
    await page.getByRole("menuitem", { name: /Import manuscript|Nhập bản thảo/i }).click();

    const fileInput = page.locator('input[type="file"][accept*=".docx"]');
    await fileInput.setInputFiles({
      name: "import-test.md",
      mimeType: "text/markdown",
      buffer: Buffer.from(
        "# Bản Thảo Nhập\n\n## Chương 2: Ga Cuối\nĐoàn tàu lăn bánh trong sương."
      ),
    });

    await expect(page.getByText("Chương 2: Ga Cuối")).toBeVisible();
    await page.getByRole("button", { name: /Import 1 chapters|Nhập 1 chương/i }).click();
    await expect(page.getByText("Chương 2: Ga Cuối").first()).toBeVisible();

    await page.getByRole("button", { name: /^(More|Thêm)$/i }).click();
    await page
      .getByRole("menuitem", { name: /Custom export options|Tùy chọn xuất bản thảo/i })
      .click();
    const exportDialog = page.getByRole("dialog", { name: /Export Manuscript|Xuất bản thảo/i });
    await expect(exportDialog).toBeVisible();
    await exportDialog.getByRole("button", { name: /Word \(\.docx\)/i }).click();
    const downloadPromise = page.waitForEvent("download");
    await exportDialog.getByRole("button", { name: /^(Export|Xuất tệp)$/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.docx$/i);
    await expect(exportDialog).toHaveCount(0);
    assertNoUnhandledRequests(unhandled);
  });

  test("6. Workshop Chat 2.0: starters, Markdown reply, role pill, @mention popover, and quick push", async ({
    page,
  }) => {
    const unhandled = await setupNetworkGuard(page, { mode: "enforce" });
    await mockAuthenticatedSession(page);
    await setupMockChat(page);
    await setupMockProjects(page);
    await setupMockImageGen(page);

    const seeded = createDefaultStoryState("Chương 1: Đêm Mưa");
    seeded.chapters[0].content =
      "Mưa rơi dày đặc ngoài hiên nhà cũ, Minh Quân lặng lẽ mở tấm ảnh ố vàng tìm thấy trong ngăn kéo gỗ.";
    seeded.storyBible.codexEntries = [
      {
        id: "cx-minh",
        category: "character",
        name: "Minh Quân",
        role: "Thám tử",
        summary: "Mất trí nhớ",
        description: "Trầm tĩnh",
        visibleToAI: true,
      },
    ];
    const { getSavedState } = await setupMockNovelcrafter(page, { initialState: seeded });

    await page.goto("/novelcrafter");
    await settleStudio(page);

    const tabChat = page.getByTestId("right-tab-chat");
    if (!(await tabChat.isVisible())) {
      await page.getByRole("button", { name: /Toggle AI Cards Pane|Ẩn\/Hiện cột Thẻ AI/i }).click();
    }
    await tabChat.click();
    await expect(page.getByTestId("workshop-starters")).toBeVisible();

    await page.getByTestId("workshop-role-editor").click();
    await expect(page.getByTestId("workshop-role-editor")).toHaveAttribute("aria-pressed", "true");

    await page.getByTestId("workshop-starter-unblock").click();
    await expect(page.getByRole("heading", { name: /Hướng đẩy kịch tính/i })).toBeVisible();
    await expect(page.getByText(/chữ viết tay của anh ba năm trước/i)).toBeVisible();

    const input = page.getByTestId("workshop-input");
    await input.fill("@min");
    await expect(page.getByTestId("workshop-mention-popover")).toBeVisible();
    await page.getByRole("option", { name: /@Minh Quân/i }).click();
    await expect(input).toHaveValue("@Minh Quân ");

    await page.getByTestId("workshop-action-beat").click();
    await expect(page.getByRole("region", { name: /Scenes|Cảnh/i })).toBeVisible();
    await expect
      .poll(() => getSavedState().chapters[0]?.scenes ?? "", { timeout: 10_000 })
      .toContain("chữ viết tay của anh ba năm trước");
    assertNoUnhandledRequests(unhandled);
  });

  test("7. Phase 8B: Gemini BYOK status card, Cloud Prompt Studio sync, and 30-day Trash Bin archive + restore", async ({
    page,
  }) => {
    const unhandled = await setupNetworkGuard(page, { mode: "enforce" });
    await mockAuthenticatedSession(page);
    await setupMockChat(page);
    await setupMockProjects(page);
    await setupMockImageGen(page);

    const seeded = createDefaultStoryState("Chương 1: Khởi Hành");
    seeded.chapters.push({
      id: "ch-2",
      title: "Chương 2: Bóng Đêm",
      content: "Ánh đèn hắt lên con phố cũ khi tiếng chuông điểm nửa đêm.",
      scenes: "",
      extraInstructions: "",
      summary: "",
      feedbackItems: [],
      updatedAt: Date.now(),
    });
    const { getPromptStudioPutCount } = await setupMockNovelcrafter(page, {
      initialState: seeded,
    });

    await page.goto("/novelcrafter");
    await settleStudio(page);

    // 1. BYOK status card + Cloud Prompt Studio debounced PUT
    await page.getByRole("button", { name: /AI settings|Cài đặt AI/i }).click();
    const byokCard = page.getByTestId("nc-byok-status-card");
    await expect(byokCard).toBeVisible();
    await expect(byokCard).toContainText("AIza...8b9K");
    await expect(byokCard).toContainText(/Active|Đang bật/i);

    const langGroup = page.getByTestId("nc-ai-output-language-group");
    await expect(langGroup).toBeVisible();
    await expect(page.getByTestId("nc-ai-output-language-off")).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await page.getByTestId("nc-ai-output-language-vi").click();
    await expect(page.getByTestId("nc-ai-output-language-vi")).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(page.getByTestId("nc-ai-output-language-en")).toBeVisible();

    await page.getByTestId("prompt-inspector-toggle").click();
    await expect
      .poll(() => getPromptStudioPutCount(), { timeout: 5_000 })
      .toBeGreaterThanOrEqual(1);
    await page.getByRole("button", { name: /Back to Studio|Quay lại Studio/i }).click();

    // 2. Delete Chapter 2 (archive-first) -> confirm -> disappears from Left Navigator
    await expect(page.getByText("Chương 2: Bóng Đêm").first()).toBeVisible();
    await page
      .getByRole("button", { name: /Delete chapter|Xóa chương/i })
      .nth(1)
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(Delete|Xóa|Confirm|Xác nhận)$/i })
      .click();
    await expect(page.locator("aside").getByText("Chương 2: Bóng Đêm")).toHaveCount(0);

    // 3. Open Trash Modal -> verify 30d retention badge -> Restore Chapter 2
    await page.getByTestId("nc-left-trash-btn").click();
    const trashDialog = page.getByRole("dialog", { name: /Story Trash Bin|Thùng rác truyện/i });
    await expect(trashDialog).toBeVisible();
    await expect(trashDialog).toContainText("Chương 2: Bóng Đêm");
    await expect(trashDialog).toContainText(/30d left|Còn 30 ngày/i);

    await trashDialog.getByRole("button", { name: /^(Restore|Khôi phục)$/i }).click();
    await expect(page.getByTestId("nc-trash-empty")).toBeVisible();
    await trashDialog
      .getByRole("button", { name: /^(Close|Đóng)$/i })
      .first()
      .click();

    await expect(page.locator("aside").getByText("Chương 2: Bóng Đêm").first()).toBeVisible();
    assertNoUnhandledRequests(unhandled);
  });
});
