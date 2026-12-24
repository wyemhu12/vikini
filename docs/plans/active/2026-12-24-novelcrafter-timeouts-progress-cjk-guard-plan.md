# Plan: Đợt 3 — NovelCrafter Extended Blueprint/Codex Timeouts, Live Wizard Progress, CJK/Hanzi Leak Detector & Hygiene

- **Status**: Ready for Review
- **Revision**: 1
- **Date**: 2026-12-24
- **Risk Tier**: Tier 2 (High-Risk — `*.server.ts` SSE stream timeouts & Codex Auto-Extract timeout mapping, Next.js API route `maxDuration` tiers, `src/app/api/AGENTS.md` governance contract — `CRITIC_REQUIRED: yes`)
- **Author**: Subagent @planner (`[PLANNER_MODEL: Gemini 4 Neon (High)]`)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Khắc phục 4 nhóm vấn đề thực tế ghi nhận từ kiểm thử Live Production QA trên `https://www.vikini.net/novelcrafter` sau commit `d7b3c6b`:

1. **Extended Blueprint/Outline & Codex Auto-Extract Timeouts (`src/app/api/novelcrafter/stream/route.ts`, `src/app/api/novelcrafter/codex-extract/route.ts`, `streamRouting.server.ts`, `novelcrafterStreamRunner.server.ts`, `codexExtract.server.ts`, `src/app/api/AGENTS.md`, `storyWizardPrompts.ts`)**:
   - Nâng `maxDuration` của `POST /api/novelcrafter/stream` từ `300` lên `600` (giữ nguyên vị trí dòng 22 để vượt qua kiểm tra `TC-G5` trong `.agents/scripts/code-freeze-guard.test.ts:2017-2034`, thấp hơn trần `800` của `src/app/api/chat-stream/route.ts:6` trên Vercel Fluid Compute).
   - Bổ sung mức timeout dài chuyên biệt cho tác vụ tạo khung dài trong `streamRouting.server.ts`: `NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS = 540_000` (9 phút, giữ vùng đệm dọn dẹp 60s trước mốc `maxDuration = 600`) và `NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS = 240_000` (4 phút, reset trên cả `thinking` lẫn `token`), cùng hàm thuần `resolveNovelcrafterStreamTimeouts(request)` chọn mức dài khi `wizardTask === "blueprint"` hoặc `(feature === "bible" && bibleTarget === "outline")` và giữ nguyên mức chuẩn (`270_000` / `180_000`) cho mọi tác vụ khác (bao gồm `src/lib/features/novelcrafter/workshopChat.server.ts:78`).
   - Nối `resolveNovelcrafterStreamTimeouts(request)` vào `createStreamTimeoutGuard` trong `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:95`.
   - Nâng `maxDuration` của `POST /api/novelcrafter/codex-extract` từ `60` lên `180` (giữ nguyên dòng 6; thực tế QA cho thấy Kimi K3.1 Pro tốn `48s` so với ngưỡng `50s`, chỉ dư `2s` biên an toàn), nâng `CODEX_EXTRACT_TIMEOUT_MS` từ `50_000` lên `150_000` (vùng đệm 30s trước `180s`), và bọc `collectNovelcrafterText` bằng `raceWithAbortSignal` kèm ánh xạ lỗi `TimeoutError`/timeout-abort sang `AppError(504, "CODEX_EXTRACT_TIMEOUT")` (không biến lệnh hủy chủ động từ client thành 504).
   - Cập nhật mục `Verified maxDuration Tiers` trong `src/app/api/AGENTS.md` để khai báo tầng `600s` (`src/app/api/novelcrafter/stream/route.ts:22`), `180s` (`src/app/api/novelcrafter/codex-extract/route.ts:6`), đồng thời chỉnh dòng bị lệch `src/app/api/generate-image/route.ts:48` → `:51` để `TC-G5` luôn xanh.
   - Bổ sung 1 quy tắc súc tích trong `buildWizardBlueprintDirective()` (`storyWizardPrompts.ts`) hướng dẫn các model suy luận luôn bật (như `MiMo V2.6 Flash`) giữ bước lập kế hoạch nội bộ ngắn gọn và sớm xuất thẻ `<story_blueprint>`.

2. **Blueprint / Interview Live Progress UX (`storyWizardStream.ts`, `StoryGuidedWizardCard.tsx`)**:
   - Bổ sung callback tùy chọn `onThinking?: (accumulatedThinking: string) => void` vào `RunWizardStreamParams` (`src/app/features/novelcrafter/utils/storyWizardStream.ts:19-40`) và gọi khi nhận khung `eventType === "thinking"` (giữ tương thích ngược 100%, không trộn nội dung thinking vào chuỗi trả về).
   - Nâng cấp trạng thái `isLoading` ở Bước 2 (Interview) và Bước 3 (Blueprint) trong `StoryGuidedWizardCard.tsx` để hiển thị đồng hồ đếm `m:ss` (cập nhật mỗi `1000ms`, dọn dẹp sạch khi kết thúc/unmount), giai đoạn thời gian thực (`connecting` → `thinking` → `writing`), số ký tự nhận được (`tabular-nums`), khung thu gọn xem trước tiến trình suy luận (`NovelcrafterThinkingDisclosure`, mặc định đóng để gọn giao diện) và nút Dừng (`Stop`).

3. **Deterministic CJK/Hanzi Leak Post-Check Detector (`chapterHealth.ts`, `ChapterHealthPolishPanel.tsx`, `chapterDirectorPrompts.ts`)**:
   - Mở rộng `ChapterHealthReport` trong `chapterHealth.ts` thêm `cjkLeakCount: number` và `cjkLeakSamples: string[]` (tối đa 5 đoạn trích ngắn quanh cụm chữ Hán/CJK `[\u4e00-\u9fff\u3400-\u4dbf]+`).
   - Chỉ kích hoạt quét khi văn bản mang chữ viết Latin/Việt chiếm ưu thế (`latinLetters / totalLetters >= 0.5` và `cjkCharCount / totalLetters < 0.2`), tránh báo động giả với truyện cố tình viết bằng tiếng Trung/Nhật.
   - Trừ điểm sức khỏe chương theo công thức `Math.min(25, cjkLeakCount * 6)` và không cộng điểm thưởng văn sạch `+4` khi `cjkLeakCount > 0`; giữ nguyên hợp đồng `score: null` và `level: null` khi `wordCount < 40` (nhưng vẫn điền `cjkLeakCount`/`cjkLeakSamples`).
   - Hiển thị huy hiệu cảnh báo màu `--danger` trong `ChapterHealthBar` (có `title` liệt kê `cjkLeakSamples.join(", ")`), tự động giữ bật lớp `anti_slop` và hiển thị hộp danh sách trích đoạn CJK trong `ChapterPolishSheet` khi mở trên chương bị rò CJK, đồng thời bổ sung chỉ dẫn dọn sạch ký tự CJK/ngoại lai vào `POLISH_LAYER_RULES.anti_slop` (`src/lib/features/novelcrafter/chapterDirectorPrompts.ts:39-40`).

4. **Hygiene Cleanups (`useWorkshopChatStream.ts`, `vi.ts`, `en.ts`, `docs/CHANGELOG.md`, `docs/archive/CHANGELOG-legacy.md`)**:
   - Đổi chuỗi tiếng Việt cứng `\nTóm tắt: ${ch.summary.trim()}` tại `src/app/features/novelcrafter/hooks/useWorkshopChatStream.ts:56` thành nhãn trung lập ngôn ngữ `\nSummary: ${ch.summary.trim()}`.
   - Thêm 5 khóa dịch song ngữ khớp 1:1 trong `vi.ts` và `en.ts` tuân thủ `.agents/rules/02-bilingual-writing.md`.
   - Luân chuyển 6 mục `2026-12-23` cũ nhất (`docs/CHANGELOG.md:83-124`, `14,364` bytes) sang đầu `docs/archive/CHANGELOG-legacy.md` trước khi thêm mục Đợt 3, đưa `docs/CHANGELOG.md` về mức `~22,000` bytes (`< 35,000` bytes) và bảo toàn tổng số tiêu đề `## ` (`253 + 1 = 254`).

#### Out of Scope (What We're NOT Doing)

- Không thay đổi schema cơ sở dữ liệu Supabase, không tạo SQL migration mới.
- Không thay đổi `maxDuration` của `src/app/api/novelcrafter/workshop-chat/route.ts` (`300s`), `src/app/api/novelcrafter/quick-check/route.ts` (`60s`), hay `src/app/api/chat-stream/route.ts` (`800s`).
- Không thay đổi hợp đồng Zod `NovelcrafterStreamRequestSchema` hoặc giao thức dây SSE (`event: thinking` / `event: token` giữ nguyên cấu trúc `{"t":"..."}`).
- Không bổ sung danh sách model mới hay thay đổi quyền truy cập hạng tài khoản (`rank_configs`).
- Không viết tự động thay thế chữ Hán bằng regex phía client (chỉ cảnh báo xác định + dẫn người dùng sang 1-Click AI Polish có diff đỏ/xanh và snapshot dự phòng).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Pre-Work Reading (`[SRC]`)

- `.agents/rules/00-core.md` — quy tắc TS strict, cấm `any`/`console.log`, yêu cầu co-located tests, giới hạn kích thước mang tính tham khảo.
- `.agents/rules/01-workflow.md` — phân tầng Tier 2 High-Risk, quy trình `@planner` ↔ `@reviewer` + Independent Critic Pass, cổng kiểm thử PowerShell 5.1 & Visual QA.
- `.agents/rules/02-bilingual-writing.md` — tiêu chuẩn dịch song ngữ VI/EN, bảng thuật ngữ cố định (`Model`, `Suy luận`, `Hồ sơ Truyện`, `Thẻ Codex`), văn phong STE-lite.
- `src/app/api/AGENTS.md:1-21` — quy ước route mỏng, chuẩn lỗi `AppError`, và bảng `Verified maxDuration Tiers` được kiểm tra bởi `TC-G5`.
- `src/components/AGENTS.md:1-42` — token Vikini 3.0 (`--bg`, `--surface`, `--raised`, `--text`, `--muted`, `--line`, `--accent`, `--danger`, `--ring`), chuẩn `Sheet`/`Button`/A11y và Playwright Visual QA.
- `src/lib/AGENTS.md:1-21` — quy tắc ranh giới tự động `AF-01..AF-07` (`tests/architecture/fitness.test.ts:1-348`).
- `scripts/verify-plan.mjs:1-508` và `scripts/verify-docs.mjs:1-599` — quy tắc cổng kiểm tra plan, giới hạn `AGENTS.md <= 24,000` bytes và toàn vẹn tiêu đề `CHANGELOG.md`.

#### Skills Loaded & Applied

- **`.agents/skills/api-patterns/SKILL.md`**: Áp dụng chuẩn phản hồi `{ success, data } / { success, error: { message, code } }` và ném `AppError(message, 504, "CODEX_EXTRACT_TIMEOUT")` trong `codexExtract.server.ts` để `src/app/api/novelcrafter/codex-extract/route.ts:107-109` chuyển tiếp qua `errorFromAppError(redactAppError(err))`.
- **`.agents/skills/streaming-patterns/SKILL.md`**: Bảo toàn định dạng khung SSE (`event: thinking` / `event: token` / `event: error` / `event: done`), lắng nghe `req.signal` abort và dọn dẹp `timeoutGuard.dispose()` + `onStreamComplete()` trong `finally`.
- **`.agents/skills/add-translation/SKILL.md`**: Thêm đồng bộ 5 khóa song ngữ 1:1 vào `vi.ts` và `en.ts`, dùng `useLanguage()` + `t("key")`, xác minh cân bằng khóa bằng `npm run type-check`.
- **`.agents/skills/vikini-investigate/SKILL.md`**: Thực thi Mode 4 `/blast-radius` toàn diện trên mọi hàm/hằng số/kiểu xuất khẩu bị thay đổi trước khi chốt thiết kế.

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Facts & Evidence

1. **Vị trí dòng `maxDuration` được kiểm tra cứng bởi `TC-G5`**:
   - `.agents/scripts/code-freeze-guard.test.ts:2017-2034` quét mọi trích dẫn `` `src/...:<line>` `` trong `src/app/api/AGENTS.md` và assert dòng `lineNum - 1` chứa chuỗi `"maxDuration"` `[SRC]`.
   - `git grep -n "export const maxDuration" src/app/api/` xác nhận `[CMD]`:
     - `src/app/api/novelcrafter/stream/route.ts:22` (`export const maxDuration = 300;`)
     - `src/app/api/novelcrafter/codex-extract/route.ts:6` (`export const maxDuration = 60;`)
     - `src/app/api/generate-image/route.ts:51` (`export const maxDuration = 300;` — trong khi `src/app/api/AGENTS.md:18` đang ghi lệch `:48`, cần sửa về `:51` để `TC-G5` không thất bại).
   - **Ràng buộc**: Giữ nguyên vị trí dòng `22` ở `stream/route.ts` và dòng `6` ở `codex-extract/route.ts` sau khi Prettier chạy.
2. **Hợp đồng `codex-extract/route.test.ts` và `stream/route.test.ts`**:
   - `src/app/api/novelcrafter/codex-extract/route.test.ts:100-101` hiện assert `expect(maxDuration).toBe(60);` `[SRC]` → cần cập nhật thành `expect(maxDuration).toBe(180);` (**Loại C** — thay đổi hợp đồng đã duyệt).
   - `src/app/api/novelcrafter/stream/route.test.ts:54` chưa import `maxDuration` `[SRC]` → import `maxDuration` và bổ sung assertion `expect(maxDuration).toBe(600);`.
3. **Hành vi `AbortSignal.timeout` khi provider thoát vòng lặp sạch**:
   - `src/lib/features/novelcrafter/streamProviders.server.ts:218` kiểm tra `if (signal?.aborted) break;` và trả về bình thường thay vì luôn ném lỗi `[SRC]`.
   - Do đó trong `src/lib/features/novelcrafter/codexExtract.server.ts:122-147`, khi `timeoutSignal` nổ, nếu chỉ bắt trong `catch` thì trường hợp provider break sạch với `collected.text === ""` sẽ bị rơi vào `502 CODEX_EXTRACT_INVALID_JSON` thay vì `504 CODEX_EXTRACT_TIMEOUT`. Bọc `raceWithAbortSignal(collectNovelcrafterText(...), mergedSignal)` và kiểm tra `timeoutSignal.aborted && !signal?.aborted` ở cả `catch` và sau khi `await` hoàn tất giải quyết triệt để hai nhánh lỗi này.
   - `src/app/features/novelcrafter/hooks/useCodexAutoExtract.ts:154-156` đã xử lý mọi HTTP `res.status >= 500` (bao gồm `504`) bằng `opts.fallbackErrorMessage` và `toast.error` `[SRC]`, nên client không cần sửa.
4. **Unicode `Script=Latin` trên tiếng Việt trong Node 24 / V8**:
   - Đã chạy kiểm chứng `[CMD]`: chuỗi `"Tiếng Việt đầy đủ ăâđêôơư Đếệừợ"` cho `\p{L}` = `26`, `\p{Script=Latin}` = `26` (khớp 100% các chữ cái có dấu và chữ `Đ/đ`).
5. **Kích thước và số tiêu đề `CHANGELOG.md`**:
   - Kiểm chứng `[CMD]`: `docs/CHANGELOG.md` hiện dài `34,853` bytes (`19` tiêu đề `## `), chỉ còn `147` bytes dưới ngưỡng lỗi `35,000` bytes của `scripts/verify-docs.mjs:559-560`.
   - `docs/archive/CHANGELOG-legacy.md` hiện dài `501,957` bytes (`234` tiêu đề `## `). Tổng tiêu đề trước Đợt 3 là `253`.
   - Di chuyển 6 mục `2026-12-23` cuối file (`docs/CHANGELOG.md:83-124`, tổng `14,364` bytes) sang đầu `docs/archive/CHANGELOG-legacy.md` (ngay dưới dòng `---` ở `docs/archive/CHANGELOG-legacy.md:6`) và thêm 1 mục Đợt 3 (~`1,800` bytes) đưa `docs/CHANGELOG.md` về `~22,300` bytes và tổng tiêu đề thành `14 + 240 = 254` (khớp tuyệt đối `--expected-headings=254`).
6. **Kiểm chứng ranh giới kiến trúc `AF-01..AF-07`**:
   - `tests/architecture/fitness.test.ts:138,195,277`: `ALLOWED_LIB_VALUE_CYCLES.size === 0`, `ALLOWED_CROSS_FEATURE_EDGES.size === 25`, `TIME_IN_TEST_BASELINE.size === 0` `[SRC]`.
   - Các import mới đều nội bộ trong cùng feature `novelcrafter` (`codexExtract.server.ts` → `streamRouting.server.ts`, `novelcrafterStreamRunner.server.ts` → `streamRouting.server.ts`, `StoryGuidedWizardCard.tsx` → `NovelcrafterThinkingDisclosure.tsx`) → `0` vòng lặp (`AF-05`), `0` cạnh chéo feature (`AF-06`), `0` client import `*.server` (`AF-02`).
   - Mọi test chạm timer (`StoryGuidedWizardCard.test.tsx`, `codexExtract.server.test.ts`, `streamRouting.server.test.ts`, `novelcrafterStreamRunner.server.test.ts`) phải dùng `vi.useFakeTimers()` + `finally { vi.useRealTimers(); }` (cấm gọi `setTimeout`/`setInterval` thật ngoài fake timers theo `AF-07`).

#### Blast-Radius Analysis (`/blast-radius`)

| Caller                                                                                                                                                                                       | `file:line`                                                                      | Tầng (1/2/3) | Cách tham chiếu          | Usage Pattern                                                                                                              | Compatible?                                                             |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------- | :----------- | :----------------------- | :------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------- |
| `novelcrafterStreamRunner.server.ts`                                                                                                                                                         | `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:17,95`         | `1`          | `static import`          | Gọi `createStreamTimeoutGuard({ controller: streamAc })`; sẽ truyền thêm `...resolveNovelcrafterStreamTimeouts(request)`   | `Yes` (nâng cấp chủ đích)                                               |
| `workshopChat.server.ts`                                                                                                                                                                     | `src/lib/features/novelcrafter/workshopChat.server.ts:14,78`                     | `1`          | `static import`          | Gọi `createStreamTimeoutGuard({ controller: streamAc })` giữ nguyên default `270_000` / `180_000` dưới `maxDuration = 300` | `Yes` (không đổi hành vi)                                               |
| `POST /api/novelcrafter/stream`                                                                                                                                                              | `src/app/api/novelcrafter/stream/route.ts:13,90`                                 | `2`          | `static import`          | Gọi `runNovelcrafterStream(...)` với `maxDuration = 600`                                                                   | `Yes`                                                                   |
| `POST /api/novelcrafter/codex-extract`                                                                                                                                                       | `src/app/api/novelcrafter/codex-extract/route.ts:17,92`                          | `1`          | `static import`          | Gọi `runCodexAutoExtract(...)`, bắt `AppError` (bao gồm `504 CODEX_EXTRACT_TIMEOUT`)                                       | `Yes`                                                                   |
| `useCodexAutoExtract.ts`                                                                                                                                                                     | `src/app/features/novelcrafter/hooks/useCodexAutoExtract.ts:108,154`             | `2`          | `HTTP fetch`             | Ánh xạ `res.status >= 500` sang `fallbackErrorMessage` + `toast.error`                                                     | `Yes`                                                                   |
| `ChapterEditorWorkspace.tsx`                                                                                                                                                                 | `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx:49,466,691` | `1`          | `static import`          | Truyền `healthReport` vào `ChapterHealthBar` và render `ChapterPolishSheet`                                                | `Yes` (`cjkLeakCount`/`cjkLeakSamples` tự có từ `analyzeChapterHealth`) |
| `ChapterHealthPolishPanel.tsx`                                                                                                                                                               | `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:22,149`   | `1`          | `static import`          | Đọc `analyzeChapterHealth` và truyền `ChapterHealthReport`                                                                 | `Yes` (mở rộng trong kế hoạch)                                          |
| `featureDirectives.ts`                                                                                                                                                                       | `src/lib/features/novelcrafter/featureDirectives.ts:36-44,126,152`               | `1`          | `static import`          | Gọi `buildWizardBlueprintDirective` và `buildChapterPolishDirective`                                                       | `Yes` (không đổi chữ ký hàm)                                            |
| `StoryGuidedWizardCard.tsx`                                                                                                                                                                  | `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx:34,167,225`  | `1`          | `static import`          | Gọi `runNovelcrafterWizardStream` — sẽ truyền thêm `onThinking` và `onToken`                                               | `Yes`                                                                   |
| Các caller khác của `runNovelcrafterWizardStream` (`StyleStudioCard`, `NextBeatChoicesCard`, `ChapterHealthPolishPanel`, `useBeatByBeatDrafter`, `useBatchChapterSummarizer`)                | `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:194`      | `1`          | `static import`          | Không truyền `onThinking` (tham số tùy chọn)                                                                               | `Yes` (tương thích ngược 100%)                                          |
| `stream/route.test.ts`, `codex-extract/route.test.ts`, `codexExtract.server.test.ts`, `StoryGuidedWizardCard.test.tsx`, `ChapterHealthPolishPanel.test.tsx`, `useWorkshopChatStream.test.ts` | `src/app/api/novelcrafter/codex-extract/route.test.ts:101`                       | `1`–`2`      | `mock` / `static import` | `src/app/api/novelcrafter/codex-extract/route.test.ts:101` assert cứng `maxDuration === 60`                                | `No` → Cập nhật Loại C sang `180` và mở rộng test                       |

---

### 4. Bảng Verified Versions

| Package / Platform    | Version hiện tại (`package.json` / Runtime) | Nguồn xác thực (2026)                                                                   | Ghi chú API & Ràng buộc                                                                                                             |
| :-------------------- | :------------------------------------------ | :-------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| `next`                | `^16.5.3` (`package.json:63`)               | `[URL]` https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config | Route Segment Config `export const maxDuration = 600` / `180` là literal số nguyên hợp lệ ở App Router                              |
| Vercel Fluid Compute  | Node.js `24.x` (`package.json:118`)         | `[URL]` https://vercel.com/docs/functions/configuring-functions/duration                | Pro/Enterprise Fluid Compute hỗ trợ chuẩn tối đa `800s`; `600s` (stream) và `180s` (codex-extract) nằm an toàn dưới trần `800s`     |
| Node.js `AbortSignal` | `24.x` (`package.json:118`)                 | `[URL]` https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static     | `AbortSignal.timeout(ms)` ném `DOMException` có `name === "TimeoutError"`; `AbortSignal.any([...])` ổn định sẵn trong global        |
| `react` / `react-dom` | `^19.2.3` (`package.json:68-69`)            | `package.json:68-69` `[SRC]`                                                            | `useEffect` cleanup cho `setInterval` & `AbortController` giữ an toàn React 19 Strict Mode                                          |
| `vitest`              | `^4.1.12` (`package.json:114`)              | `package.json:114` `[SRC]`                                                              | Hỗ trợ `vi.useFakeTimers()` + `vi.advanceTimersByTimeAsync()` tuân thủ `AF-07`                                                      |
| `tailwindcss`         | `^4.1.18` (`package.json:111`)              | `src/components/AGENTS.md:5-14` `[SRC]`                                                 | Dùng token Vikini 3.0 (`border-(--danger)/40`, `bg-(--danger)/10`, `text-(--danger)`, `tabular-nums`, `motion-reduce:animate-none`) |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

- [MODIFY] `src/app/api/novelcrafter/stream/route.ts` — nâng `export const maxDuration = 600;` (giữ đúng dòng 22).
- [MODIFY] `src/app/api/novelcrafter/stream/route.test.ts` — bổ sung assertion `expect(maxDuration).toBe(600);`.
- [MODIFY] `src/lib/features/novelcrafter/streamRouting.server.ts` — thêm `NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS = 540_000`, `NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS = 240_000`, kiểu `NovelcrafterStreamTimeouts`, và hàm `resolveNovelcrafterStreamTimeouts(request)`.
- [MODIFY] `src/lib/features/novelcrafter/streamRouting.server.test.ts` — bổ sung unit tests cho `resolveNovelcrafterStreamTimeouts` (blueprint, bible+outline, standard tasks, non-outline bible).
- [MODIFY] `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts` — truyền `resolveNovelcrafterStreamTimeouts(request)` vào `createStreamTimeoutGuard`.
- [MODIFY] `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts` — bổ sung test fake-timer xác minh Blueprint dùng idle `240s` / total `540s` trong khi `write` giữ `180s` / `270s`.
- [MODIFY] `src/app/api/novelcrafter/codex-extract/route.ts` — nâng `export const maxDuration = 180;` (giữ đúng dòng 6).
- [MODIFY] `src/app/api/novelcrafter/codex-extract/route.test.ts` — cập nhật Loại C `expect(maxDuration).toBe(180);` và thêm case trả HTTP `504 CODEX_EXTRACT_TIMEOUT` không trừ quota.
- [MODIFY] `src/lib/features/novelcrafter/codexExtract.server.ts` — nâng `CODEX_EXTRACT_TIMEOUT_MS = 150_000 as const`, bọc `collectNovelcrafterText` bằng `raceWithAbortSignal` và ánh xạ timeout sang `AppError(504, "CODEX_EXTRACT_TIMEOUT")`.
- [MODIFY] `src/lib/features/novelcrafter/codexExtract.server.test.ts` — kiểm chứng `CODEX_EXTRACT_TIMEOUT_MS === 150_000`, ánh xạ `504 CODEX_EXTRACT_TIMEOUT` (cả khi SDK reject lẫn khi provider break sạch), và giữ nguyên abort từ client.
- [MODIFY] `src/app/api/AGENTS.md` — cập nhật bảng `Verified maxDuration Tiers` (`600s` stream, `180s` codex-extract, sửa lệch dòng `src/app/api/generate-image/route.ts:51`).
- [MODIFY] `src/lib/features/novelcrafter/storyWizardPrompts.ts` — thêm 1 quy tắc ngắn gọn về lập kế hoạch nội bộ trong `buildWizardBlueprintDirective`.
- [MODIFY] `src/lib/features/novelcrafter/storyWizardPrompts.test.ts` — assert quy tắc lập kế hoạch ngắn gọn xuất hiện trong Blueprint directive và không phá đuôi language rule.
- [MODIFY] `src/app/features/novelcrafter/utils/storyWizardStream.ts` — thêm `onThinking?: (accumulatedThinking: string) => void` và gọi trên `eventType === "thinking"`.
- [MODIFY] `src/app/features/novelcrafter/utils/storyWizardStream.test.ts` — test `onThinking` tách riêng khỏi chuỗi `token` trả về và kiểm tra tương thích ngược khi bỏ trống `onThinking`.
- [MODIFY] `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx` — bổ sung đồng hồ `m:ss`, trạng thái giai đoạn (`connecting`/`thinking`/`writing`), đếm ký tự (`tabular-nums`), khung thu gọn `NovelcrafterThinkingDisclosure`, và nút Stop.
- [MODIFY] `src/app/features/novelcrafter/components/StoryGuidedWizardCard.test.tsx` — test đồng hồ `m:ss` (fake timers `AF-07`), chuyển đổi giai đoạn `connecting` → `thinking` → `writing`, thu gọn/mở rộng thinking, và dọn timer sau abort/unmount.
- [MODIFY] `src/lib/features/novelcrafter/chapterHealth.ts` — thêm `cjkLeakCount`, `cjkLeakSamples`, hàm `detectCjkLeaks()` với ngưỡng script guard (`latin >= 50%` và `cjk < 20%`), trừ điểm `Math.min(25, cjkLeakCount * 6)`.
- [MODIFY] `src/lib/features/novelcrafter/chapterHealth.test.ts` — test phát hiện Hanzi trong văn bản Việt/Anh, giới hạn 5 mẫu trích đoạn, trừ điểm sức khỏe, không báo giả trên truyện tiếng Trung/Nhật, và giữ `score: null` khi `< 40` từ.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx` — hiển thị huy hiệu CJK `--danger` có tooltip `title` trong `ChapterHealthBar`, tự giữ `anti_slop` và hiển thị danh sách trích đoạn CJK trong `ChapterPolishSheet`.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.test.tsx` — test hiển thị badge CJK + tooltip trong `ChapterHealthBar`, tự bật lại `anti_slop` trong `ChapterPolishSheet` khi mở trên chương bị rò CJK.
- [MODIFY] `src/lib/features/novelcrafter/chapterDirectorPrompts.ts` — bổ sung chỉ dẫn loại bỏ ký tự CJK/Hanzi/ngoại lai trong `POLISH_LAYER_RULES.anti_slop`.
- [MODIFY] `src/lib/features/novelcrafter/chapterDirectorPrompts.test.ts` — assert `buildChapterPolishDirective({ layers: ["anti_slop"] })` chứa chỉ dẫn dọn CJK/Hanzi.
- [MODIFY] `src/app/features/novelcrafter/hooks/useWorkshopChatStream.ts` — thay `\nTóm tắt:` bằng `\nSummary:` tại dòng 56.
- [MODIFY] `src/app/features/novelcrafter/hooks/useWorkshopChatStream.test.ts` — thêm unit test cho `buildWorkshopFullOutlineText` kiểm tra `Summary:` và không còn `Tóm tắt:`.
- [MODIFY] `src/lib/utils/translations/vi.ts` — thêm 5 khóa VI chuẩn ngữ pháp tiếng Việt và bảng thuật ngữ cố định.
- [MODIFY] `src/lib/utils/translations/en.ts` — thêm 5 khóa EN khớp 1:1 với `vi.ts`.
- [MODIFY] `docs/CHANGELOG.md` — luân chuyển 6 mục `2026-12-23` cũ nhất sang archive và ghi mục Đợt 3.
- [MODIFY] `docs/archive/CHANGELOG-legacy.md` — nhận nguyên vẹn 6 mục `2026-12-23` được luân chuyển lên đầu archive.

---

### 6. Caller-First Design Sketch

#### 6.1 Stream & Codex Timeout Contracts (`streamRouting.server.ts`, `codexExtract.server.ts`)

```ts
// src/lib/features/novelcrafter/streamRouting.server.ts
export const NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS = 270_000 as const;
export const NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS = 180_000 as const;
export const NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS = 540_000 as const;
export const NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS = 240_000 as const;

export interface NovelcrafterStreamTimeouts {
  totalTimeoutMs: number;
  idleTimeoutMs: number;
}

export function resolveNovelcrafterStreamTimeouts(
  request: Pick<NovelcrafterStreamRequest, "wizardTask" | "feature" | "bibleTarget">
): NovelcrafterStreamTimeouts {
  const isLongTask =
    request.wizardTask === "blueprint" ||
    (request.feature === "bible" && request.bibleTarget === "outline");
  return isLongTask
    ? {
        totalTimeoutMs: NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS,
        idleTimeoutMs: NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS,
      }
    : {
        totalTimeoutMs: NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS,
        idleTimeoutMs: NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS,
      };
}
```

```ts
// src/lib/features/novelcrafter/codexExtract.server.ts
export const CODEX_EXTRACT_TIMEOUT_MS = 150_000 as const;

function createCodexTimeoutError(): AppError {
  return new AppError(
    `Codex extraction timed out after ${Math.round(CODEX_EXTRACT_TIMEOUT_MS / 1000)}s. Please try again or switch to a faster model.`,
    504,
    "CODEX_EXTRACT_TIMEOUT"
  );
}
// In runCodexAutoExtract():
// 1. Wrap collectNovelcrafterText(...) in raceWithAbortSignal(..., mergedSignal).
// 2. In catch: if ((timeoutSignal.aborted && !signal?.aborted) || (err instanceof Error && err.name === "TimeoutError")) throw createCodexTimeoutError();
// 3. After await: if (timeoutSignal.aborted && !signal?.aborted) throw createCodexTimeoutError();
```

**Security & Quota Invariants**:

- Tổng timeout nội bộ luôn nhỏ hơn `maxDuration` (`540s < 600s` và `150s < 180s`) để `finally` luôn chạy kịp `timeoutGuard.dispose()` và `quotaReservation.releaseReservation()`, ngăn rò rỉ khóa Redis in-flight.
- Lệnh hủy chủ động từ client (`signal?.aborted === true`) không bao giờ bị ghi đè thành `504 CODEX_EXTRACT_TIMEOUT` hay `STREAM_TIMEOUT`.
- Không làm lộ API key/prompt trong thông điệp lỗi (vẫn đi qua `redactAppError` ở route).

#### 6.2 Wizard Stream `onThinking` & Live Progress UI (`storyWizardStream.ts`, `StoryGuidedWizardCard.tsx`)

```ts
// src/app/features/novelcrafter/utils/storyWizardStream.ts
export interface RunWizardStreamParams {
  // ...existing fields unchanged...
  onToken?: (accumulatedText: string) => void;
  onThinking?: (accumulatedThinking: string) => void;
}
// Inside readNovelcrafterSseStream callback:
// - eventType === "thinking" && typeof parsed.parsedData.t === "string":
//     accumulatedThinking += parsed.parsedData.t;
//     onThinking?.(accumulatedThinking);
// - eventType === "token" && typeof parsed.parsedData.t === "string":
//     accumulated += parsed.parsedData.t;
//     onToken?.(accumulated);
```

```ts
// src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx
type WizardStreamPhase = "connecting" | "thinking" | "writing";
// State during isLoading (Step 2 Interview & Step 3 Blueprint):
// - elapsedSec: incremented every 1000ms via setInterval inside useEffect([isLoading]) with clearInterval cleanup.
// - streamPhase: resets to "connecting" on run start; transitions to "thinking" on first non-empty thinking chunk (unless already "writing"); transitions to "writing" on first non-empty token chunk.
// - streamThinking / streamOutputChars: guarded by (!ac.signal.aborted && mountedRef.current).
// - Renders: Loader2 (motion-reduce:animate-none), step title, m:ss clock (tabular-nums), role="status" aria-live="polite" phase label with char count, connecting skeleton when phase === "connecting", collapsible <NovelcrafterThinkingDisclosure content={streamThinking} defaultOpen={false} isStreaming={true} />, and Stop button.
```

#### 6.3 Deterministic CJK/Hanzi Leak Detector & Polish Integration (`chapterHealth.ts`, `ChapterHealthPolishPanel.tsx`, `chapterDirectorPrompts.ts`)

```ts
// src/lib/features/novelcrafter/chapterHealth.ts
export interface ChapterHealthReport {
  wordCount: number;
  score: number | null;
  level: ChapterHealthLevel | null;
  clicheCount: number;
  clicheMatches: ClicheMatch[];
  dialoguePct: number;
  repeatedOpenersCount: number;
  cjkLeakCount: number;
  cjkLeakSamples: string[];
}

const CJK_IDEOGRAPH_RUN_RE = /[\u4e00-\u9fff\u3400-\u4dbf]+/g;
const LETTER_RE = /\p{L}/gu;
const LATIN_LETTER_RE = /\p{Script=Latin}/gu;
const MAX_CJK_SAMPLES = 5;

function detectCjkLeaks(cleanProse: string): { cjkLeakCount: number; cjkLeakSamples: string[] } {
  const matches = [...cleanProse.matchAll(CJK_IDEOGRAPH_RUN_RE)];
  if (matches.length === 0) return { cjkLeakCount: 0, cjkLeakSamples: [] };

  const totalLetters = cleanProse.match(LETTER_RE)?.length ?? 0;
  const latinLetters = cleanProse.match(LATIN_LETTER_RE)?.length ?? 0;
  const cjkChars = matches.reduce((sum, m) => sum + m[0].length, 0);

  // Guard against false positives on intentional Chinese/Japanese/mixed-CJK manuscripts
  if (totalLetters === 0 || latinLetters / totalLetters < 0.5 || cjkChars / totalLetters >= 0.2) {
    return { cjkLeakCount: 0, cjkLeakSamples: [] };
  }

  const samples: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    if (samples.length >= MAX_CJK_SAMPLES) break;
    const idx = m.index ?? 0;
    const start = Math.max(0, idx - 10);
    const end = Math.min(cleanProse.length, idx + m[0].length + 10);
    const body = cleanProse.slice(start, end).replace(/\s+/g, " ").trim();
    const snippet = `${start > 0 ? "…" : ""}${body}${end < cleanProse.length ? "…" : ""}`;
    if (!seen.has(snippet)) {
      seen.add(snippet);
      samples.push(snippet);
    }
  }
  return { cjkLeakCount: matches.length, cjkLeakSamples: samples };
}
```

- **UI Contract (`ChapterHealthPolishPanel.tsx`)**:
  - `ChapterHealthBar`: trả về `null` khi `report.score === null && report.cjkLeakCount === 0`; chỉ render huy hiệu điểm khi `report.score !== null`; khi `report.cjkLeakCount > 0`, render huy hiệu `data-testid="chapter-health-cjk-badge"` dùng `border-(--danger)/40 bg-(--danger)/10 text-(--danger) tabular-nums` với `title={report.cjkLeakSamples.join(", ")}`.
  - `ChapterPolishSheet`: thêm `useEffect([open, health.cjkLeakCount])` tự động bổ sung `"anti_slop"` vào `selectedLayers` khi mở sheet trên chương có `cjkLeakCount > 0`, và render khung liệt kê `health.cjkLeakSamples` bằng `t("ncPolishCjkListLabel")`.
- **Prompt Contract (`src/lib/features/novelcrafter/chapterDirectorPrompts.ts:39-40`)**:
  - Cập nhật `POLISH_LAYER_RULES.anti_slop` bổ sung yêu cầu loại bỏ mọi ký tự CJK/Hanzi hoặc chữ viết ngoại lai bị rò rỉ và thay thế bằng cách diễn đạt tự nhiên theo ngôn ngữ mục tiêu.

#### 6.4 Bilingual Translation Keys (`vi.ts`, `en.ts`)

| Key                             | Vietnamese (`vi.ts`)                       | English (`en.ts`)                       |
| :------------------------------ | :----------------------------------------- | :-------------------------------------- |
| `ncWizardStreamPhaseConnecting` | `"Đang kết nối với model AI…"`             | `"Connecting to AI model…"`             |
| `ncWizardStreamPhaseThinking`   | `"AI đang suy luận ({count} ký tự)…"`      | `"AI is thinking ({count} chars)…"`     |
| `ncWizardStreamPhaseWriting`    | `"AI đang viết nội dung ({count} ký tự)…"` | `"AI is writing ({count} chars)…"`      |
| `ncHealthCjkLeakCount`          | `"{count} ký tự ngoại lai (CJK)"`          | `"{count} stray CJK leaks"`             |
| `ncPolishCjkListLabel`          | `"Ký tự ngoại lai (CJK) vừa phát hiện"`    | `"Stray CJK/Hanzi characters detected"` |

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Stream & Codex Timeout Server Core**: Cập nhật `src/lib/features/novelcrafter/streamRouting.server.ts` (thêm hằng số `540_000` / `240_000` và `resolveNovelcrafterStreamTimeouts`), nối vào `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:95`, và nâng `CODEX_EXTRACT_TIMEOUT_MS = 150_000` + `raceWithAbortSignal` + ánh xạ `504 CODEX_EXTRACT_TIMEOUT` trong `src/lib/features/novelcrafter/codexExtract.server.ts`.
- [ ] **Bước 2 — API Route `maxDuration` & Governance `AGENTS.md`**: Cập nhật `export const maxDuration = 600;` tại `src/app/api/novelcrafter/stream/route.ts:22`, `export const maxDuration = 180;` tại `src/app/api/novelcrafter/codex-extract/route.ts:6`, và cập nhật `src/app/api/AGENTS.md` (thêm tầng `600s` và `180s`, sửa dòng `src/app/api/generate-image/route.ts:51`).
- [ ] **Bước 3 — Blueprint Prompt & CJK Polish Prompt**: Thêm 1 quy tắc lập kế hoạch nội bộ ngắn gọn vào `buildWizardBlueprintDirective()` (`src/lib/features/novelcrafter/storyWizardPrompts.ts:253-286`) và bổ sung hướng dẫn dọn ký tự CJK/Hanzi vào `POLISH_LAYER_RULES.anti_slop` (`src/lib/features/novelcrafter/chapterDirectorPrompts.ts:39-40`).
- [ ] **Bước 4 — Deterministic CJK Leak Detector**: Triển khai `detectCjkLeaks()`, bổ sung `cjkLeakCount` / `cjkLeakSamples`, và khấu trừ điểm `Math.min(25, cjkLeakCount * 6)` trong `src/lib/features/novelcrafter/chapterHealth.ts`.
- [ ] **Bước 5 — Bilingual Keys & Workshop Hygiene**: Thêm 5 khóa 1:1 vào `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`, đổi `\nTóm tắt:` thành `\nSummary:` tại `src/app/features/novelcrafter/hooks/useWorkshopChatStream.ts:56`.
- [ ] **Bước 6 — Wizard Live Progress & CJK UI Panels**: Bổ sung `onThinking` vào `src/app/features/novelcrafter/utils/storyWizardStream.ts`; nâng cấp trạng thái loading ở Bước 2 & Bước 3 trong `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx` (đồng hồ `m:ss`, giai đoạn, bộ đếm `tabular-nums`, `NovelcrafterThinkingDisclosure`, nút Stop); thêm huy hiệu CJK + tự giữ `anti_slop` + danh sách trích đoạn CJK trong `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx`.
- [ ] **Bước 7 — Co-Located Tests**: Cập nhật và bổ sung đầy đủ 12 bộ test co-located liệt kê tại Mục 5 (bao gồm cập nhật Loại C `maxDuration === 180` trong `src/app/api/novelcrafter/codex-extract/route.test.ts:101`).
- [ ] **Bước 8 — CHANGELOG Rotation & Full Verification**: Luân chuyển 6 mục `2026-12-23` cuối từ `docs/CHANGELOG.md:83-124` sang đầu `docs/archive/CHANGELOG-legacy.md`, ghi mục Đợt 3 lên đầu `docs/CHANGELOG.md`, chạy `npm run verify` + `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=254`, và thực hiện Playwright Visual QA trên Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light cho `StoryGuidedWizardCard` (trạng thái streaming) và `ChapterHealthBar` / `ChapterPolishSheet` (trạng thái CJK leak).

---

### 8. Test Contract

| ID         | Module / Surface                                      | Input                                                                                                                                                                             | Expected Output / Behavior                                                                                                                                                                                                                                         | Boundary & Failure Modes                                                                                        |
| :--------- | :---------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `TC-D3-01` | `streamRouting.server.ts`                             | `wizardTask: "blueprint"`, `{ feature: "bible", bibleTarget: "outline" }`, `{ feature: "write" }`, `{ feature: "bible", bibleTarget: "synopsis" }`, `{ wizardTask: "interview" }` | Blueprint & Bible Outline trả `{ totalTimeoutMs: 540_000, idleTimeoutMs: 240_000 }`; các trường hợp còn lại trả `{ totalTimeoutMs: 270_000, idleTimeoutMs: 180_000 }`                                                                                              | `wizardTask` undefined + `bibleTarget` undefined → fallback chuẩn (`270_000` / `180_000`)                       |
| `TC-D3-02` | `novelcrafterStreamRunner.server.ts`                  | Stream Blueprint đứng im `200s` rồi tiếp tục phát chunk; sau đó đứng im `241s` (dùng `vi.useFakeTimers()`)                                                                        | Không timeout ở mốc `200s` (vượt chuẩn cũ `180s`), chỉ phát `event: error` (`code: "STREAM_TIMEOUT"`) sau `240s` idle và chạy `onStreamComplete` đúng 1 lần                                                                                                        | Stream `write` vẫn timeout ở `180s` idle; client abort trước mốc timeout không bị ghi đè thành `STREAM_TIMEOUT` |
| `TC-D3-03` | `stream/route.ts` & `codex-extract/route.ts`          | Import `maxDuration` từ cả 2 route                                                                                                                                                | `stream/route.ts` `maxDuration === 600` (dòng 22); `codex-extract/route.ts` `maxDuration === 180` (dòng 6, Loại C); HTTP `504 CODEX_EXTRACT_TIMEOUT` không trừ quota ngày                                                                                          | `code-freeze-guard.test.ts` `TC-G5` vượt qua 100%                                                               |
| `TC-D3-04` | `codexExtract.server.ts`                              | `CODEX_EXTRACT_TIMEOUT_MS`, provider treo quá `150s`, provider break sạch khi `timeoutSignal.aborted`, và client chủ động hủy `signal.abort()`                                    | Hằng số `=== 150_000`; cả trường hợp treo lẫn break sạch do timeout đều ném `AppError(504, "CODEX_EXTRACT_TIMEOUT")`; client abort không bị biến thành `504`                                                                                                       | Không có timer rò rỉ; dùng `vi.useFakeTimers()` (`AF-07`)                                                       |
| `TC-D3-05` | `storyWizardPrompts.ts` & `chapterDirectorPrompts.ts` | `buildWizardBlueprintDirective(...)` và `buildChapterPolishDirective({ layers: ["anti_slop"] })`                                                                                  | Blueprint chứa câu hướng dẫn giữ lập kế hoạch nội bộ ngắn gọn và sớm xuất `<story_blueprint>`; `anti_slop` nêu rõ dọn ký tự CJK/Hanzi/ngoại lai                                                                                                                    | `aiOutputLanguage: "off"` vẫn kết thúc bằng script rule (không có newline thừa cuối chuỗi)                      |
| `TC-D3-06` | `storyWizardStream.ts`                                | Chuỗi SSE xen kẽ `event: thinking` và `event: token`                                                                                                                              | `onThinking` nhận chuỗi suy luận tích lũy; `onToken` và giá trị Promise trả về chỉ chứa phần `token`, không lẫn `thinking`                                                                                                                                         | Gọi không truyền `onThinking` hoạt động y nguyên (tương thích ngược)                                            |
| `TC-D3-07` | `StoryGuidedWizardCard.tsx`                           | Bấm tạo Interview/Blueprint với stream trả chậm `thinking` rồi `token`, tiến timer `65s` bằng `vi.useFakeTimers()`                                                                | Hiển thị `1:05`, chuyển nhãn `ncWizardStreamPhaseConnecting` → `ncWizardStreamPhaseThinking` → `ncWizardStreamPhaseWriting`, hiển thị `NovelcrafterThinkingDisclosure` có thể mở rộng, và bấm Stop hủy sạch interval + request                                     | Unmount giữa chừng không gây React state update warning hay rò `setInterval`                                    |
| `TC-D3-08` | `chapterHealth.ts`                                    | (a) Văn bản Việt `>= 40` từ chứa 2 cụm Hanzi (`毛病`, `秘密`); (b) Truyện tiếng Trung thuần; (c) Văn bản ngắn `< 40` từ có 1 cụm Hanzi; (d) Văn bản Việt có `> 6` cụm Hanzi       | (a) `cjkLeakCount === 2`, `cjkLeakSamples.length === 2`, `score` giảm `12` điểm và mất thưởng `+4`; (b) `cjkLeakCount === 0` (không báo giả); (c) `score === null`, `level === null`, `cjkLeakCount === 1`; (d) `cjkLeakSamples.length === 5`, mức trừ tối đa `25` | Văn bản sạch trả `cjkLeakCount === 0`, `cjkLeakSamples === []`                                                  |
| `TC-D3-09` | `ChapterHealthPolishPanel.tsx`                        | Render `ChapterHealthBar` & `ChapterPolishSheet` với chương bị rò CJK (kể cả khi user từng bỏ chọn `anti_slop` rồi mở lại sheet)                                                  | `ChapterHealthBar` hiện `chapter-health-cjk-badge` có `title` chứa snippet; `ChapterPolishSheet` tự bật lại `anti_slop` và hiển thị hộp `ncPolishCjkListLabel`                                                                                                     | Chương không có CJK không hiện badge hay hộp CJK                                                                |
| `TC-D3-10` | `useWorkshopChatStream.ts`                            | `buildWorkshopFullOutlineText` với chapter có `actTitle`, `summary`, `scenes`                                                                                                     | Xuất `\nSummary: ...`, tuyệt đối không chứa `"Tóm tắt:"`                                                                                                                                                                                                           | Chapter không có `summary` không xuất dòng `Summary:` thừa                                                      |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Automated Quality Gates (PowerShell 5.1)

1. **Targeted Vitest Suites**:
   ```powershell
   npx vitest run --reporter=dot src/app/api/novelcrafter/stream/route.test.ts src/app/api/novelcrafter/codex-extract/route.test.ts src/lib/features/novelcrafter/streamRouting.server.test.ts src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts src/lib/features/novelcrafter/codexExtract.server.test.ts src/lib/features/novelcrafter/storyWizardPrompts.test.ts src/lib/features/novelcrafter/chapterHealth.test.ts src/lib/features/novelcrafter/chapterDirectorPrompts.test.ts src/app/features/novelcrafter/utils/storyWizardStream.test.ts src/app/features/novelcrafter/components/StoryGuidedWizardCard.test.tsx src/app/features/novelcrafter/components/ChapterHealthPolishPanel.test.tsx src/app/features/novelcrafter/hooks/useWorkshopChatStream.test.ts .agents/scripts/code-freeze-guard.test.ts tests/architecture/fitness.test.ts
   ```
2. **Full Repository Verification Gate**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=254
   ```

#### Wiring Probes (WP)

- **WP-01 (Stream Long-Timeout Wiring)**: Xác nhận `novelcrafterStreamRunner.server.ts` gọi `resolveNovelcrafterStreamTimeouts(request)` và truyền kết quả vào `createStreamTimeoutGuard` — kiểm chứng bằng fake timer vượt mốc `180s` trên `wizardTask: "blueprint"`.
- **WP-02 (Wizard `onThinking` Wiring)**: Xác nhận `StoryGuidedWizardCard.tsx` truyền cả `onThinking` và `onToken` vào `runNovelcrafterWizardStream` ở cả `runInterview` và `runBlueprint`.
- **WP-03 (CJK Detector → HealthBar → PolishSheet Wiring)**: Xác nhận `ChapterHealthBar` hiển thị badge khi `report.cjkLeakCount > 0` và `ChapterPolishSheet` gửi `anti_slop` trong `customInstruction` để kích hoạt `POLISH_LAYER_RULES.anti_slop` có chỉ dẫn dọn CJK.

#### Negative Probes (NP)

- **NP-01 (No False-Positive on Chinese/Japanese Prose)**: `analyzeChapterHealth` trên đoạn văn tiếng Trung/Nhật thuần trả `cjkLeakCount === 0`, không trừ điểm.
- **NP-02 (No Client-Abort Misclassification)**: Client gọi `abort()` trên `runCodexAutoExtract` không bao giờ bị chuyển thành `504 CODEX_EXTRACT_TIMEOUT`; client abort trên `runNovelcrafterStream` không phát `STREAM_TIMEOUT`.
- **NP-03 (No Legacy Hardcoded Vietnamese in Workshop Outline)**: `git grep -n "Tóm tắt:" src/app/features/novelcrafter/hooks/useWorkshopChatStream.ts` trả về `0` kết quả.
- **NP-04 (Architecture & Timer Hygiene)**: `tests/architecture/fitness.test.ts` vượt qua `AF-01..AF-07` (`0` vi phạm, `0` stale baseline, `0` real timers trong test).
- **NP-05 (`maxDuration` Line Invariant)**: `.agents/scripts/code-freeze-guard.test.ts` `TC-G5` vượt qua sau khi chạy Prettier trên mọi route API và `src/app/api/AGENTS.md`.

#### Playwright Visual QA Gate (MANDATORY cho UI `StoryGuidedWizardCard` & `ChapterHealthPolishPanel`)

- Chạy qua `node scripts/visual-qa-runner.mjs --script <temp-script>` (`stdio: "ignore"`), chụp ảnh Desktop (`1440×900`) và Mobile (`375×812`) trên cả giao diện **Dark** và **Light** cho:
  1. `StoryGuidedWizardCard` đang ở trạng thái streaming Step 3 (đồng hồ `m:ss`, pha `thinking`/`writing`, nút Stop, disclosure mở/đóng).
  2. `ChapterHealthBar` có huy hiệu CJK leak + `ChapterPolishSheet` đang mở có hộp danh sách trích đoạn CJK.
- Kiểm tra `scrollWidth <= innerWidth`, `0` lỗi `axe-core` nghiêm trọng/khẩn cấp, không lộ raw translation key, và đọc từng file `.png` bằng `read_file`.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản đối kháng (Adversarial Timeline)                                                                                                                                                                  | Mức độ     | Biện pháp kiểm soát kỹ thuật (Technical Controls)                                                                                                                                                                                                                                                                                                    |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ------------------------------------------------------------------------------------- |
| **T1 — Prettier dịch dòng `maxDuration` làm vỡ `TC-G5`**: Khi thêm import hoặc chạy `lint-staged`, `export const maxDuration = 600` bị đẩy khỏi dòng 22 (`stream/route.ts`) hoặc dòng 6 (`codex-extract/route.ts`). | Cao        | Giữ nguyên số lượng dòng import trên `maxDuration` tại `src/app/api/novelcrafter/stream/route.ts:22` và `src/app/api/novelcrafter/codex-extract/route.ts:6`; sửa `src/app/api/generate-image/route.ts:48` → `src/app/api/generate-image/route.ts:51` trong `src/app/api/AGENTS.md`; chạy `.agents/scripts/code-freeze-guard.test.ts` sau khi format. |
| **T2 — Provider bỏ qua `AbortSignal` hoặc break sạch khiến Codex Extract treo quá `180s` hoặc trả nhầm `502`**: SDK OpenAI-compatible không ném lỗi khi `AbortSignal.timeout(150_000)` nổ.                          | Cao        | Bọc `collectNovelcrafterText` bằng `raceWithAbortSignal(..., mergedSignal)` (giải phóng ngay tại `150s`, chừa 30s cho `finally` giải phóng quota Redis) và kiểm tra `timeoutSignal.aborted && !signal?.aborted` ở cả `catch` và sau `await`.                                                                                                         |
| **T3 — Báo động giả CJK với tác giả viết truyện tiếng Trung/Nhật hoặc trích dẫn Hán tự dày**: Nếu chỉ dùng regex CJK trần, chương tiếng Trung sẽ bị trừ 25 điểm oan.                                                | Trung bình | Bắt buộc hai điều kiện đồng thời trong `detectCjkLeaks`: `latinLetters / totalLetters >= 0.5` VÀ `cjkCharCount / totalLetters < 0.2`, kèm unit test âm tính (`NP-01`).                                                                                                                                                                               |
| **T4 — Rò rỉ `setInterval` hoặc lỗi `AF-07` trong test**: Đồng hồ `1000ms` trong `StoryGuidedWizardCard` không được dọn khi người dùng ấn Stop/chuyển trang, hoặc test dùng `setTimeout` thật vi phạm `AF-07`.      | Trung bình | Dọn `clearInterval` trong cleanup của `useEffect([isLoading])`; mọi callback stream kiểm tra `ac.signal.aborted                                                                                                                                                                                                                                      |     | !mountedRef.current`; test bắt buộc dùng `vi.useFakeTimers()`trong khối`try/finally`. |
| **T5 — `CHANGELOG.md` vượt trần `35,000` bytes hoặc mất tiêu đề khi luân chuyển**: Hiện file đã `34,853` bytes, thêm mục Đợt 3 trực tiếp sẽ làm `verify-docs.mjs` thất bại.                                         | Thấp       | Di chuyển chính xác 6 mục `2026-12-23` (`lines 83–124`) sang đầu `docs/archive/CHANGELOG-legacy.md` không bỏ sót tiêu đề `## `, xác minh bằng `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=254`.                                                                                                                             |

---

## Audit History
