import type { Page } from "@playwright/test";
import { MODEL_IDS } from "@/lib/utils/constants";
import type { NovelcrafterStoryState } from "@/lib/features/novelcrafter/types";

export const E2E_STORY_ID = "nc-story-e2e-1";

export function buildSseTokenResponse(text: string): string {
  const frames = [
    `event: token\ndata: ${JSON.stringify({ t: text })}\n\n`,
    `event: done\ndata: ${JSON.stringify({ finishReason: "stop" })}\n\n`,
  ];
  return frames.join("");
}

export interface SetupMockNovelcrafterOptions {
  storyId?: string;
  storyTitle?: string;
  initialState: NovelcrafterStoryState;
  blueprintXml?: string;
  nextChoicesXml?: string;
  polishXml?: string;
  defaultProse?: string;
}

const DEFAULT_BLUEPRINT_XML = `<story_blueprint>
<title>Đêm Mưa Đà Lạt</title>
<genre>Trinh thám tâm lý</genre>
<synopsis>Một thám tử mất trí nhớ lần theo bức ảnh cũ giữa đêm mưa Đà Lạt.</synopsis>
<codex_entry>
<category>character</category>
<name>Minh Quân</name>
<role>Thám tử chính</role>
<summary>Người đàn ông mang vết sẹo mờ trên tay trái.</summary>
<description>Trầm tĩnh, nhạy bén, ám ảnh bởi ký ức vụn vỡ.</description>
</codex_entry>
<chapter>
<title>Đêm Mưa Đầu Tiên</title>
<summary>Minh Quân nhận phong bì không ghi tên người gửi.</summary>
<beats>
- Mở màn bằng tiếng mưa trên mái ngói cũ.
- Minh Quân tìm thấy tấm ảnh chụp căn biệt thự bỏ hoang.
</beats>
</chapter>
</story_blueprint>`;

const DEFAULT_NEXT_CHOICES_XML = `<next_choice>
<kind>tension</kind>
<title>Tiếng bước chân ngoài hiên</title>
<summary>Có người vừa đẩy cánh cổng sắt trong màn sương.</summary>
<beat>Cánh cổng sắt kẽo kẹt mở ra, bóng người cầm đèn pin tiến sát bậc thềm.</beat>
</next_choice>
<next_choice>
<kind>twist</kind>
<title>Dòng chữ sau tấm ảnh</title>
<summary>Nét bút quen thuộc hé lộ thủ phạm chính là đồng nghiệp cũ.</summary>
<beat>Minh Quân lật mặt sau tấm ảnh và sững người trước chữ ký của chính mình.</beat>
</next_choice>
<next_choice>
<kind>emotion</kind>
<title>Cuộc gọi lúc nửa đêm</title>
<summary>Em gái gọi điện nhắc lại lời hứa năm xưa.</summary>
<beat>Điện thoại rung lên, giọng nói run rẩy ở đầu dây bên kia khiến Minh Quân lặng đi.</beat>
</next_choice>`;

const DEFAULT_POLISH_XML = `<polish_edit>
<layer>anti_slop</layer>
<quote>tim đập thình thịch</quote>
<reason>Thay cụm từ sáo rỗng bằng chi tiết vật lý cụ thể hơn.</reason>
<replacement>hơi thở anh chững lại giữa lồng ngực</replacement>
</polish_edit>`;

export async function setupMockNovelcrafter(
  page: Page,
  options: SetupMockNovelcrafterOptions
): Promise<{
  getSavedState: () => NovelcrafterStoryState;
  getPromptStudioPutCount: () => number;
}> {
  const storyId = options.storyId ?? E2E_STORY_ID;
  let storyTitle = options.storyTitle ?? "Truyện Kiểm Thử";
  let savedState: NovelcrafterStoryState = structuredClone(options.initialState);

  await page.addInitScript(() => {
    window.localStorage.setItem("language", "vi");
    window.localStorage.setItem("theme", "muc-dark");
  });

  await page.route("**/api/conversations*", async (route, request) => {
    const method = request.method();
    if (method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            conversations: [
              {
                id: storyId,
                title: storyTitle,
                model: MODEL_IDS.NOVELCRAFTER,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
            ],
          },
        }),
      });
    }
    if (method === "PATCH") {
      const body = request.postDataJSON() as { title?: string } | null;
      if (body?.title) storyTitle = body.title;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { conversation: { id: storyId, title: storyTitle, model: MODEL_IDS.NOVELCRAFTER } },
        }),
      });
    }
    if (method === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            conversation: {
              id: `${storyId}-new`,
              title: storyTitle,
              model: MODEL_IDS.NOVELCRAFTER,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          },
        }),
      });
    }
    return route.fallback();
  });

  await page.route("**/api/novelcrafter/state*", async (route, request) => {
    if (request.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { state: savedState } }),
      });
    }
    if (request.method() === "PUT") {
      const body = request.postDataJSON() as { state?: NovelcrafterStoryState } | null;
      if (body?.state) {
        savedState = {
          ...body.state,
          version: savedState.version + 1,
          updatedAt: Date.now(),
        };
      }
      const chapterVersions: Record<string, number> = {};
      for (const ch of savedState.chapters) {
        chapterVersions[ch.id] = (ch.version ?? 1) + 1;
        ch.version = chapterVersions[ch.id];
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            version: savedState.version,
            updatedAt: savedState.updatedAt,
            chapterVersions,
          },
        }),
      });
    }
    return route.fallback();
  });

  await page.route("**/api/novelcrafter/chapters/*", async (route, request) => {
    if (request.method() === "PATCH") {
      const urlParts = new URL(request.url()).pathname.split("/");
      const urlChapterId = decodeURIComponent(urlParts[urlParts.length - 1] ?? "");
      const body = request.postDataJSON() as {
        chapterId?: string;
        chapter?: NovelcrafterStoryState["chapters"][number];
        patch?: Partial<NovelcrafterStoryState["chapters"][number]>;
      } | null;
      const targetId = body?.chapter?.id ?? body?.chapterId ?? urlChapterId;
      if (body?.chapter) {
        savedState = {
          ...savedState,
          version: savedState.version + 1,
          updatedAt: Date.now(),
          chapters: savedState.chapters.map((ch) =>
            ch.id === targetId ? { ...body.chapter!, version: (ch.version ?? 1) + 1 } : ch
          ),
        };
      } else if (body?.patch && targetId) {
        savedState = {
          ...savedState,
          version: savedState.version + 1,
          updatedAt: Date.now(),
          chapters: savedState.chapters.map((ch) =>
            ch.id === targetId ? { ...ch, ...body.patch, version: (ch.version ?? 1) + 1 } : ch
          ),
        };
      }
      const target = savedState.chapters.find((c) => c.id === targetId);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            storyVersion: savedState.version,
            chapterVersion: target?.version ?? 2,
            updatedAt: savedState.updatedAt,
          },
        }),
      });
    }
    return route.fallback();
  });

  await page.route("**/api/novelcrafter/stream", async (route, request) => {
    const body = request.postDataJSON() as { wizardTask?: string } | null;
    let payload =
      options.defaultProse ?? "Mưa rơi lách tách trên mái ngói rêu phong trong đêm lạnh.";
    if (body?.wizardTask === "blueprint") {
      payload = options.blueprintXml ?? DEFAULT_BLUEPRINT_XML;
    } else if (body?.wizardTask === "next_choices") {
      payload = options.nextChoicesXml ?? DEFAULT_NEXT_CHOICES_XML;
    } else if (body?.wizardTask === "polish") {
      payload = options.polishXml ?? DEFAULT_POLISH_XML;
    }
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body: buildSseTokenResponse(payload),
    });
  });

  await page.route("**/api/novelcrafter/workshop-chat", async (route) => {
    const reply = [
      "### Hướng đẩy kịch tính",
      "",
      "- **Khựng lại**: Sốc khi nhận ra nét mực đỏ quen thuộc.",
      "- **Nghi ngờ**: Đối chiếu dấu sáp với bức thư cũ.",
      "",
      "> Anh xoay ngược tấm ảnh. Nét mực đỏ phía sau chính là chữ viết tay của anh ba năm trước.",
    ].join("\n");
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body: [
        `event: meta\ndata: ${JSON.stringify({ model: "gemini-2.5-flash" })}\n\n`,
        `event: token\ndata: ${JSON.stringify({ t: reply })}\n\n`,
        `event: done\ndata: ${JSON.stringify({ finishReason: "stop" })}\n\n`,
      ].join(""),
    });
  });

  await page.route("**/api/gems*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { gems: [] } }),
    })
  );

  await page.route("**/api/personas*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { personas: [] } }),
    })
  );

  await page.route("**/api/user/byok*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: { configured: true, keyHint: "AIza...8b9K", updatedAt: "2026-12-23T00:00:00Z" },
      }),
    })
  );

  let promptStudioPutCount = 0;
  await page.route("**/api/novelcrafter/prompt-studio*", async (route, request) => {
    if (request.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            exists: false,
            ownerHash: "e2e0123456789abc",
            version: 0,
            updatedAt: null,
            settings: {
              overrides: {},
              customPresets: [],
              activePresetId: null,
              showPromptInspector: false,
            },
          },
        }),
      });
    }
    promptStudioPutCount += 1;
    const body = request.postDataJSON() as { settings?: unknown; expectedVersion?: number } | null;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          ownerHash: "e2e0123456789abc",
          version: (body?.expectedVersion ?? 0) + 1,
          updatedAt: new Date().toISOString(),
          settings: body?.settings ?? {},
        },
      }),
    });
  });

  type MockTrashEntry = {
    summary: Record<string, unknown>;
    itemType: string;
    item: Record<string, unknown>;
  };
  let trashSeq = 0;
  const trashStore: MockTrashEntry[] = [];
  await page.route("**/api/novelcrafter/trash*", async (route, request) => {
    const method = request.method();
    if (method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { items: trashStore.map((t) => t.summary) },
        }),
      });
    }
    if (method === "POST") {
      const body = request.postDataJSON() as {
        action: string;
        itemType?: string;
        item?: Record<string, unknown>;
        trashItemId?: string;
      };
      if (body.action === "trash") {
        trashSeq += 1;
        const id = `223e4567-e89b-12d3-a456-${String(trashSeq).padStart(12, "0")}`;
        const rawItem = body.item ?? {};
        const summary = {
          id,
          itemType: body.itemType ?? "chapter",
          originalItemId: String(rawItem.id ?? "item-1"),
          itemSubtype: body.itemType === "codex" ? String(rawItem.category ?? "character") : null,
          title: String(rawItem.title || rawItem.name || "Untitled"),
          preview: String(rawItem.content || rawItem.summary || "").slice(0, 120),
          wordCount: 0,
          deletedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
          remainingDays: 30,
        };
        trashStore.unshift({
          summary,
          itemType: body.itemType ?? "chapter",
          item: structuredClone(rawItem),
        });
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: { item: summary } }),
        });
      }
      const idx = trashStore.findIndex((t) => t.summary.id === body.trashItemId);
      if (idx === -1) {
        return route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            error: { message: "Trash item not found", code: "NOT_FOUND" },
          }),
        });
      }
      const [restored] = trashStore.splice(idx, 1);
      if (restored.itemType === "chapter") {
        savedState = {
          ...savedState,
          version: savedState.version + 1,
          updatedAt: Date.now(),
          chapters: [
            ...savedState.chapters,
            restored.item as NovelcrafterStoryState["chapters"][number],
          ],
        };
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            state: savedState,
            restoredItemType: restored.itemType,
            restoredItemId: String(restored.item.id ?? "ch-restored"),
          },
        }),
      });
    }
    const url = new URL(request.url());
    const idParam = url.searchParams.get("id");
    if (url.searchParams.get("all") === "true") {
      const deletedCount = trashStore.length;
      trashStore.length = 0;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { deletedCount } }),
      });
    }
    const idx = trashStore.findIndex((t) => t.summary.id === idParam);
    if (idx !== -1) trashStore.splice(idx, 1);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { deletedCount: idx !== -1 ? 1 : 0 } }),
    });
  });

  return {
    getSavedState: () => savedState,
    getPromptStudioPutCount: () => promptStudioPutCount,
  };
}
