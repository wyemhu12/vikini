# Plan: Đợt 3 — NovelCrafter Extended Blueprint/Codex Timeouts, Live Wizard Progress, CJK/Hanzi Leak Detector & Hygiene

- **Status**: Completed
- **Revision**: 2
- **Date**: 2026-12-24
- **Risk Tier**: Tier 2 (High-Risk — `*.server.ts` SSE stream timeouts & Codex Auto-Extract timeout mapping, Next.js API route `maxDuration` tiers, `src/app/api/AGENTS.md` governance contract — `CRITIC_REQUIRED: yes`)
- **Author**: Subagent @planner (`[PLANNER_MODEL: Gemini 4 Neon (High)]`)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Khắc phục 4 nhóm vấn đề thực tế ghi nhận từ kiểm thử Live Production QA trên `https://www.vikini.net/novelcrafter` sau commit `d7b3c6b`:

1. **Extended Blueprint/Outline & Codex Auto-Extract Timeouts (`src/app/api/novelcrafter/stream/route.ts`, `src/app/api/novelcrafter/codex-extract/route.ts`, `streamRouting.server.ts`, `novelcrafterStreamRunner.server.ts`, `streamQuotaGuard.server.ts`, `codexExtract.server.ts`, `src/app/api/AGENTS.md`, `storyWizardPrompts.ts`)**:
   - Nâng `maxDuration` của `POST /api/novelcrafter/stream` từ `300` lên `600` (giữ nguyên vị trí dòng 22 để vượt qua kiểm tra `TC-G5` trong `.agents/scripts/code-freeze-guard.test.ts:2017-2034`, thấp hơn trần `800` của `src/app/api/chat-stream/route.ts:6` trên Vercel Fluid Compute).
   - Bổ sung mức timeout dài chuyên biệt cho tác vụ tạo khung dài trong `streamRouting.server.ts`: `NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS = 540_000` (9 phút, giữ vùng đệm dọn dẹp 60s trước mốc `maxDuration = 600`) và `NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS = 240_000` (4 phút, reset trên cả `thinking` lẫn `token`), cùng hàm thuần `resolveNovelcrafterStreamTimeouts(request)` chọn mức dài khi `wizardTask === "blueprint"` hoặc `(feature === "bible" && bibleTarget === "outline")` và giữ nguyên mức chuẩn (`270_000` / `180_000`) cho mọi tác vụ khác (bao gồm `src/lib/features/novelcrafter/workshopChat.server.ts:78`).
   - Nối `resolveNovelcrafterStreamTimeouts(request)` vào `createStreamTimeoutGuard` trong `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:95`, đồng thời nâng `INFLIGHT_TTL_SECONDS` từ `360` lên `660` trong `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:16` (giữ vùng đệm `+60s` trên `maxDuration = 600` để khóa quota in-flight Redis không hết hạn sớm khi luồng suy luận dài `> 360s` trước lúc phát token đầu tiên).
   - Nâng `maxDuration` của `POST /api/novelcrafter/codex-extract` từ `60` lên `180` (giữ nguyên dòng 6; thực tế QA cho thấy Kimi K3.1 Pro tốn `48s` so với ngưỡng `50s`, chỉ dư `2s` biên an toàn), nâng `CODEX_EXTRACT_TIMEOUT_MS` từ `50_000` lên `150_000` (vùng đệm 30s trước `180s`), dùng `AbortController` + `setTimeout`/`clearTimeout` (tương thích `vi.useFakeTimers()` theo `AF-07`) kết hợp `raceWithAbortSignal`, và ánh xạ timeout-abort sang `AppError(504, "CODEX_EXTRACT_TIMEOUT")` với điều kiện chặt `!signal?.aborted` (không biến lệnh hủy chủ động từ client thành 504).
   - Cập nhật mục `Verified maxDuration Tiers` trong `src/app/api/AGENTS.md` để khai báo tầng `600s` (`src/app/api/novelcrafter/stream/route.ts:22`), `180s` (`src/app/api/novelcrafter/codex-extract/route.ts:6`), đồng thời chỉnh dòng bị lệch `src/app/api/generate-image/route.ts:48` → `:51` để `TC-G5` luôn xanh.
   - Bổ sung 1 quy tắc súc tích trong `buildWizardBlueprintDirective()` (`storyWizardPrompts.ts`) hướng dẫn các model suy luận luôn bật (như `MiMo V2.6 Flash`) giữ bước lập kế hoạch nội bộ ngắn gọn và sớm xuất thẻ `<story_blueprint>`.

2. **Blueprint / Interview Live Progress UX (`storyWizardStream.ts`, `StoryGuidedWizardCard.tsx`)**:
   - Bổ sung callback tùy chọn `onThinking?: (accumulatedThinking: string) => void` vào `RunWizardStreamParams` (`src/app/features/novelcrafter/utils/storyWizardStream.ts:19-40`) và gọi khi nhận khung `eventType === "thinking"` (giữ tương thích ngược 100%, không trộn nội dung thinking vào chuỗi trả về).
   - Nâng cấp trạng thái `isLoading` ở Bước 2 (Interview) và Bước 3 (Blueprint) trong `StoryGuidedWizardCard.tsx` thông qua 1 hàm render loading dùng chung (giữ file gọn quanh mốc `735` dòng hiện tại) để hiển thị đồng hồ đếm `m:ss` (reset `elapsedSec = 0` ngay khi bắt đầu chạy mới, cập nhật mỗi `1000ms`, dọn dẹp sạch khi kết thúc/unmount), giai đoạn thời gian thực (`connecting` → `thinking` → `writing`), số ký tự nhận được (`tabular-nums`), khung thu gọn xem trước tiến trình suy luận (`NovelcrafterThinkingDisclosure`, mặc định đóng để gọn giao diện) và nút Dừng (`Stop`).

3. **Deterministic CJK/Hanzi Leak Post-Check Detector (`chapterHealth.ts`, `ChapterHealthPolishPanel.tsx`, `chapterDirectorPrompts.ts`)**:
   - Mở rộng `ChapterHealthReport` trong `chapterHealth.ts` thêm `cjkLeakCount: number` và `cjkLeakSamples: string[]` (tối đa 5 đoạn trích ngắn quanh cụm chữ Hán/CJK `[\u4e00-\u9fff\u3400-\u4dbf]+`).
   - Chỉ kích hoạt quét khi văn bản mang chữ viết Latin/Việt chiếm ưu thế (`latinLetters / totalLetters >= 0.5` và `cjkCharCount / totalLetters < 0.2`), tránh báo động giả với truyện cố tình viết bằng tiếng Trung/Nhật.
   - Trừ điểm sức khỏe chương theo công thức `Math.min(25, cjkLeakCount * 6)` và không cộng điểm thưởng văn sạch `+4` khi `cjkLeakCount > 0`; giữ nguyên hợp đồng `score: null` và `level: null` khi `wordCount < 40` (nhưng vẫn điền `cjkLeakCount`/`cjkLeakSamples`).
   - Hiển thị huy hiệu cảnh báo màu `--danger` trong `ChapterHealthBar` (có `title` liệt kê `cjkLeakSamples.join(", ")`, đồng thời ẩn cả `ncHealthScoreLabel` lẫn `ncHealthDialoguePct` khi `report.score === null` để tránh hiển thị sai `Lời thoại 0%`), tự động giữ bật lớp `anti_slop` qua `const hasCjkLeaks = health.cjkLeakCount > 0` với deps `[open, hasCjkLeaks]` (không ghi đè thao tác bỏ chọn thủ công của người dùng khi `cjkLeakCount` giảm dần trong lúc mở sheet) và hiển thị hộp danh sách trích đoạn CJK trong `ChapterPolishSheet`, đồng thời bổ sung chỉ dẫn dọn sạch ký tự CJK/ngoại lai vào `POLISH_LAYER_RULES.anti_slop` (`src/lib/features/novelcrafter/chapterDirectorPrompts.ts:39-40`).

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
2. **Hợp đồng `codex-extract/route.test.ts`, `stream/route.test.ts` và `streamQuotaGuard.server.ts`**:
   - `src/app/api/novelcrafter/codex-extract/route.test.ts:100-101` hiện assert `expect(maxDuration).toBe(60);` `[SRC]` → cần cập nhật thành `expect(maxDuration).toBe(180);` (**Loại C** — thay đổi hợp đồng đã duyệt).
   - `src/app/api/novelcrafter/stream/route.test.ts:54` chưa import `maxDuration` `[SRC]` → import `maxDuration` và bổ sung assertion `expect(maxDuration).toBe(600);`.
   - `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:16` đang đặt `INFLIGHT_TTL_SECONDS = 360`, trong khi `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:111` chỉ gọi `onFirstModelOutput()` khi nhận `type === "token"` (không gọi khi nhận `thinking`) `[SRC]`. Luồng Blueprint suy luận dài `> 360s` (vẫn nằm trong `540s` / `maxDuration = 600`) sẽ làm khóa Redis hết hạn sớm. Nâng `INFLIGHT_TTL_SECONDS` lên `660` (`+60s` trên `maxDuration = 600`) và cập nhật **Loại C** tại `src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts:91,100` (`360` → `660`).
3. **Cơ chế Timeout tương thích Fake Timers & Hành vi Provider thoát vòng lặp sạch trong `codexExtract.server.ts`**:
   - `src/lib/features/novelcrafter/streamProviders.server.ts:218` kiểm tra `if (signal?.aborted) break;` và trả về bình thường thay vì luôn ném lỗi `[SRC]`.
   - Vitest `4.1.12` (`@sinonjs/fake-timers`) **không** fake `AbortSignal.timeout()`, nên dùng `AbortSignal.timeout(150_000)` sẽ khiến bài test `TC-D3-04` với `vi.useFakeTimers()` (`AF-07`) bị treo. Thay bằng `timeoutAc = new AbortController()` + `setTimeout(() => timeoutAc.abort(), CODEX_EXTRACT_TIMEOUT_MS)` + `clearTimeout(timeoutId)` trong `finally`, ghép bằng `AbortSignal.any([timeoutAc.signal, signal])` và bọc `raceWithAbortSignal(collectNovelcrafterText(...), mergedSignal)`.
   - Kiểm tra điều kiện chặt `if (!signal?.aborted && (timeoutAc.signal.aborted || (err instanceof Error && err.name === "TimeoutError")))` trong `catch` và `if (!signal?.aborted && timeoutAc.signal.aborted)` sau `await` (tại `src/lib/features/novelcrafter/codexExtract.server.ts:122-147`) để luôn trả `504 CODEX_EXTRACT_TIMEOUT` khi quá giờ nhưng không bao giờ phân loại nhầm lệnh hủy chủ động của client (kể cả khi client hủy với `TimeoutError`).
   - `src/app/features/novelcrafter/hooks/useCodexAutoExtract.ts:154-156` đã xử lý mọi HTTP `res.status >= 500` (bao gồm `504`) bằng `opts.fallbackErrorMessage` và `toast.error` `[SRC]`, nên client không cần sửa.
4. **Unicode `Script=Latin` trên tiếng Việt & trạng thái `ChapterHealthPolishPanel`**:
   - Đã chạy kiểm chứng `[CMD]`: chuỗi `"Tiếng Việt đầy đủ ăâđêôơư Đếệừợ"` cho `\p{L}` = `26`, `\p{Script=Latin}` = `26` (khớp 100% các chữ cái có dấu và chữ `Đ/đ`).
   - Khi `wordCount < 40`, `src/lib/features/novelcrafter/chapterHealth.ts:61-71` trả sớm `score: null, dialoguePct: 0` `[SRC]` → `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:89-91` cần ẩn cả `ncHealthDialoguePct` khi `report.score === null` để tránh hiển thị sai `"Lời thoại 0%"`.
   - Tại `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:147-160`, dẫn xuất boolean `const hasCjkLeaks = health.cjkLeakCount > 0;` cho `useEffect([open, hasCjkLeaks])` để việc giảm `cjkLeakCount` (`2 → 1`) khi áp dụng từng gợi ý không ghi đè lựa chọn bỏ `anti_slop` thủ công của người dùng.
5. **Kích thước và số tiêu đề `CHANGELOG.md`**:
   - Kiểm chứng `[CMD]`: `docs/CHANGELOG.md` hiện dài `34,853` bytes (`19` tiêu đề `## `), chỉ còn `147` bytes dưới ngưỡng lỗi `35,000` bytes của `scripts/verify-docs.mjs:559-560`.
   - `docs/archive/CHANGELOG-legacy.md` hiện dài `501,957` bytes (`234` tiêu đề `## `). Tổng tiêu đề trước Đợt 3 là `253`.
   - Di chuyển 6 mục `2026-12-23` cuối file (`docs/CHANGELOG.md:83-124`, tổng `14,364` bytes, xóa đường `---` thừa tại `docs/CHANGELOG.md:81`) sang đầu `docs/archive/CHANGELOG-legacy.md` (ngay dưới dòng `---` ở `docs/archive/CHANGELOG-legacy.md:6`) và thêm 1 mục Đợt 3 (~`1,800` bytes) đưa `docs/CHANGELOG.md` về `~22,300` bytes và tổng tiêu đề thành `14 + 240 = 254` (khớp tuyệt đối `--expected-headings=254`).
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
| `streamQuotaGuard.server.ts` (được gọi bởi `/api/novelcrafter/stream`, `/api/novelcrafter/codex-extract`, `/api/novelcrafter/workshop-chat`, `/api/novelcrafter/quick-check`)                | `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:16,120-124`            | `1`          | `static import`          | Đặt TTL khóa Redis `nc-stream-inflight:*`; nâng từ `360` lên `660` (`+60s` trên `maxDuration = 600`)                       | `Yes` (nâng cấp chủ đích; vẫn dọn sớm qua Lua `DECR` khi stream xong)   |
| `streamQuotaGuard.server.test.ts`                                                                                                                                                            | `src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts:91,100`           | `1`          | `static import`          | Assert cứng `mockRedis.expire(..., 360)` và `expire(..., 360, "NX")`                                                       | `No` → Cập nhật Loại C sang `660`                                       |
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

| Package / Platform    | Version hiện tại (`package.json` / Runtime) | Nguồn xác thực (2026)                                                                   | Ghi chú API & Ràng buộc                                                                                                                                       |
| :-------------------- | :------------------------------------------ | :-------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `next`                | `^16.5.3` (`package.json:63`)               | `[URL]` https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config | Route Segment Config `export const maxDuration = 600` / `180` là literal số nguyên hợp lệ ở App Router                                                        |
| Vercel Fluid Compute  | Node.js `24.x` (`package.json:118`)         | `[URL]` https://vercel.com/docs/functions/configuring-functions/duration                | Pro/Enterprise Fluid Compute hỗ trợ chuẩn tối đa `800s`; `600s` (stream) và `180s` (codex-extract) nằm an toàn dưới trần `800s`                               |
| Node.js `AbortSignal` | `24.x` (`package.json:118`)                 | `[URL]` https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static         | `AbortSignal.any([...])` ổn định sẵn trong global; kết hợp `AbortController` + `setTimeout`/`clearTimeout` để tương thích 100% `vi.useFakeTimers()` (`AF-07`) |
| `react` / `react-dom` | `^19.2.3` (`package.json:68-69`)            | `package.json:68-69` `[SRC]`                                                            | `useEffect` cleanup cho `setInterval` & `AbortController` giữ an toàn React 19 Strict Mode                                                                    |
| `vitest`              | `^4.1.12` (`package.json:114`)              | `package.json:114` `[SRC]`                                                              | Hỗ trợ `vi.useFakeTimers()` + `vi.advanceTimersByTimeAsync()` tuân thủ `AF-07`                                                                                |
| `tailwindcss`         | `^4.1.18` (`package.json:111`)              | `src/components/AGENTS.md:5-14` `[SRC]`                                                 | Dùng token Vikini 3.0 (`border-(--danger)/40`, `bg-(--danger)/10`, `text-(--danger)`, `tabular-nums`, `motion-reduce:animate-none`)                           |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

- [MODIFY] `src/app/api/novelcrafter/stream/route.ts` — nâng `export const maxDuration = 600;` (giữ đúng dòng 22).
- [MODIFY] `src/app/api/novelcrafter/stream/route.test.ts` — bổ sung assertion `expect(maxDuration).toBe(600);`.
- [MODIFY] `src/lib/features/novelcrafter/streamRouting.server.ts` — thêm `NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS = 540_000`, `NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS = 240_000`, kiểu `NovelcrafterStreamTimeouts`, và hàm `resolveNovelcrafterStreamTimeouts(request)`.
- [MODIFY] `src/lib/features/novelcrafter/streamRouting.server.test.ts` — bổ sung unit tests cho `resolveNovelcrafterStreamTimeouts` (blueprint, bible+outline, standard tasks, non-outline bible).
- [MODIFY] `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts` — truyền `resolveNovelcrafterStreamTimeouts(request)` vào `createStreamTimeoutGuard`.
- [MODIFY] `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts` — bổ sung test fake-timer xác minh Blueprint dùng idle `240s` / total `540s` trong khi `write` giữ `180s` / `270s`.
- [MODIFY] `src/lib/features/novelcrafter/streamQuotaGuard.server.ts` — nâng `INFLIGHT_TTL_SECONDS` từ `360` lên `660` (giữ vùng đệm `+60s` trên `maxDuration = 600`).
- [MODIFY] `src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts` — cập nhật Loại C các assertion `mockRedis.expire` từ `360` lên `660` tại lines 91, 100.
- [MODIFY] `src/app/api/novelcrafter/codex-extract/route.ts` — nâng `export const maxDuration = 180;` (giữ đúng dòng 6).
- [MODIFY] `src/app/api/novelcrafter/codex-extract/route.test.ts` — cập nhật Loại C `expect(maxDuration).toBe(180);` và thêm case trả HTTP `504 CODEX_EXTRACT_TIMEOUT` không trừ quota.
- [MODIFY] `src/lib/features/novelcrafter/codexExtract.server.ts` — nâng `CODEX_EXTRACT_TIMEOUT_MS = 150_000 as const`, thay `AbortSignal.timeout` bằng `AbortController` + `setTimeout`/`clearTimeout` (tương thích `vi.useFakeTimers()`), bọc `collectNovelcrafterText` bằng `raceWithAbortSignal`, và ánh xạ timeout sang `AppError(504, "CODEX_EXTRACT_TIMEOUT")` với điều kiện chặt `!signal?.aborted`.
- [MODIFY] `src/lib/features/novelcrafter/codexExtract.server.test.ts` — kiểm chứng `CODEX_EXTRACT_TIMEOUT_MS === 150_000`, ánh xạ `504 CODEX_EXTRACT_TIMEOUT` bằng `vi.useFakeTimers()` (cả khi provider treo lẫn khi provider break sạch), và xác nhận client abort (kể cả mang `TimeoutError`) không bị chuyển thành `504`.
- [MODIFY] `src/app/api/AGENTS.md` — cập nhật bảng `Verified maxDuration Tiers` (`600s` stream, `180s` codex-extract, sửa lệch dòng `src/app/api/generate-image/route.ts:51`).
- [MODIFY] `src/lib/features/novelcrafter/storyWizardPrompts.ts` — thêm 1 quy tắc ngắn gọn về lập kế hoạch nội bộ trong `buildWizardBlueprintDirective`.
- [MODIFY] `src/lib/features/novelcrafter/storyWizardPrompts.test.ts` — assert quy tắc lập kế hoạch ngắn gọn xuất hiện trong Blueprint directive và không phá đuôi language rule.
- [MODIFY] `src/app/features/novelcrafter/utils/storyWizardStream.ts` — thêm `onThinking?: (accumulatedThinking: string) => void` và gọi trên `eventType === "thinking"`.
- [MODIFY] `src/app/features/novelcrafter/utils/storyWizardStream.test.ts` — test `onThinking` tách riêng khỏi chuỗi `token` trả về và kiểm tra tương thích ngược khi bỏ trống `onThinking`.
- [MODIFY] `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx` — gom khối loading Bước 2 & Bước 3 vào helper cục bộ dùng chung (giữ file gọn gần mốc `735` dòng), reset `elapsedSec = 0` khi bắt đầu chạy mới, hiển thị đồng hồ `m:ss`, trạng thái giai đoạn (`connecting`/`thinking`/`writing`), đếm ký tự (`tabular-nums`), khung thu gọn `NovelcrafterThinkingDisclosure`, và nút Stop.
- [MODIFY] `src/app/features/novelcrafter/components/StoryGuidedWizardCard.test.tsx` — test đồng hồ `m:ss` (fake timers `AF-07`), chuyển đổi giai đoạn `connecting` → `thinking` → `writing`, thu gọn/mở rộng thinking, và dọn timer sau abort/unmount.
- [MODIFY] `src/lib/features/novelcrafter/chapterHealth.ts` — thêm `cjkLeakCount`, `cjkLeakSamples`, hàm `detectCjkLeaks()` với ngưỡng script guard (`latin >= 50%` và `cjk < 20%`), trừ điểm `Math.min(25, cjkLeakCount * 6)`.
- [MODIFY] `src/lib/features/novelcrafter/chapterHealth.test.ts` — test phát hiện Hanzi trong văn bản Việt/Anh, giới hạn 5 mẫu trích đoạn, trừ điểm sức khỏe, không báo giả trên truyện tiếng Trung/Nhật, và giữ `score: null` khi `< 40` từ.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx` — hiển thị huy hiệu CJK `--danger` có tooltip `title` trong `ChapterHealthBar` (ẩn cả `ncHealthScoreLabel` lẫn `ncHealthDialoguePct` khi `report.score === null`), tự giữ `anti_slop` qua `const hasCjkLeaks = health.cjkLeakCount > 0` với deps `[open, hasCjkLeaks]` và hiển thị danh sách trích đoạn CJK trong `ChapterPolishSheet`.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.test.tsx` — test hiển thị badge CJK + tooltip trong `ChapterHealthBar` (và ẩn `ncHealthDialoguePct` khi `< 40` từ), tự bật lại `anti_slop` khi mở `ChapterPolishSheet`, và không bật đè lại `anti_slop` khi `cjkLeakCount` giảm `2 → 1` trong lúc sheet đang mở.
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
// src/lib/features/novelcrafter/streamQuotaGuard.server.ts
const INFLIGHT_TTL_SECONDS = 660; // +60s safety buffer above maxDuration = 600s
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
// const timeoutAc = new AbortController();
// const timeoutId = setTimeout(() => timeoutAc.abort(), CODEX_EXTRACT_TIMEOUT_MS);
// const mergedSignal = signal ? AbortSignal.any([timeoutAc.signal, signal]) : timeoutAc.signal;
// let collected: CollectNovelcrafterTextResult;
// try {
//   collected = await raceWithAbortSignal(
//     collectNovelcrafterText({ ...params, signal: mergedSignal }),
//     mergedSignal
//   );
// } catch (err: unknown) {
//   if (
//     !signal?.aborted &&
//     (timeoutAc.signal.aborted || (err instanceof Error && err.name === "TimeoutError"))
//   ) {
//     throw createCodexTimeoutError();
//   }
//   throw err;
// } finally {
//   clearTimeout(timeoutId);
// }
// if (!signal?.aborted && timeoutAc.signal.aborted) {
//   throw createCodexTimeoutError();
// }
```

**Security & Quota Invariants**:

- Phân tầng thời gian đồng nhất: `totalTimeoutMs (540s) < maxDuration (600s) < INFLIGHT_TTL_SECONDS (660s)` và `CODEX_EXTRACT_TIMEOUT_MS (150s) < maxDuration (180s)` để `finally` luôn chạy kịp `timeoutGuard.dispose()`, `clearTimeout(timeoutId)`, và `quotaReservation.releaseReservation()`, ngăn khóa Redis `nc-stream-inflight:*` hết hạn giữa chừng trên luồng suy luận dài hoặc bị rò rỉ.
- Lệnh hủy chủ động từ client (`signal?.aborted === true`) không bao giờ bị ghi đè thành `504 CODEX_EXTRACT_TIMEOUT` (kể cả khi `err.name === "TimeoutError"`) hay `STREAM_TIMEOUT`.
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
// - elapsedSec: reset to 0 immediately on runInterview()/runBlueprint() start AND inside useEffect([isLoading]) (avoiding 1s stale flash on Regenerate or Step 2->3); incremented every 1000ms via setInterval with clearInterval cleanup.
// - streamPhase: resets to "connecting" on run start; transitions to "thinking" on first non-empty thinking chunk (unless already "writing"); transitions to "writing" on first non-empty token chunk.
// - streamThinking / streamOutputChars: guarded by (!ac.signal.aborted && mountedRef.current).
// - Shared local helper `renderStreamLoadingPanel(loadingLabelKey: TranslationKey)` reused by Step 2 (lines 489-504) and Step 3 (lines 576-592), keeping file size near 735 lines (< 800-line advisory cap).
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
  - `ChapterHealthBar` (`src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:54-95`): trả về `null` khi `report.score === null && report.cjkLeakCount === 0`; chỉ render cả huy hiệu điểm (`ncHealthScoreLabel`) lẫn huy hiệu lời thoại (`ncHealthDialoguePct`, dòng 89-91) khi `report.score !== null` (tránh hiển thị sai `Lời thoại 0%` cho bản thảo `< 40` từ); khi `report.cjkLeakCount > 0`, render huy hiệu `data-testid="chapter-health-cjk-badge"` dùng `border-(--danger)/40 bg-(--danger)/10 text-(--danger) tabular-nums` với `title={report.cjkLeakSamples.join(", ")}`.
  - `ChapterPolishSheet` (`src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:147-160`): dẫn xuất `const hasCjkLeaks = health.cjkLeakCount > 0;` và dùng `useEffect([open, hasCjkLeaks])` để tự động bổ sung `"anti_slop"` vào `selectedLayers` khi mở sheet trên chương bị rò CJK mà không ghi đè lựa chọn bỏ `anti_slop` thủ công khi `cjkLeakCount` giảm `2 → 1` lúc sheet đang mở; đồng thời render khung liệt kê `health.cjkLeakSamples` bằng `t("ncPolishCjkListLabel")`.
- **Prompt Contract (`src/lib/features/novelcrafter/chapterDirectorPrompts.ts:39-40`)**:
  - Cập nhật `POLISH_LAYER_RULES.anti_slop` bổ sung yêu cầu loại bỏ mọi ký tự CJK/Hanzi hoặc chữ viết ngoại lai bị rò rỉ và thay thế bằng cách diễn đạt tự nhiên theo ngôn ngữ mục tiêu.

#### 6.4 Bilingual Translation Keys (`vi.ts`, `en.ts`)

| Key                             | Vietnamese (`vi.ts`)                       | English (`en.ts`)                       |
| :------------------------------ | :----------------------------------------- | :-------------------------------------- |
| `ncWizardStreamPhaseConnecting` | `"Đang kết nối với model AI…"`             | `"Connecting to AI model…"`             |
| `ncWizardStreamPhaseThinking`   | `"AI đang suy luận ({count} ký tự)…"`      | `"AI is thinking ({count} chars)…"`     |
| `ncWizardStreamPhaseWriting`    | `"AI đang viết nội dung ({count} ký tự)…"` | `"AI is writing ({count} chars)…"`      |
| `ncHealthCjkLeakCount`          | `"{count} cụm ký tự ngoại lai (CJK)"`      | `"{count} stray CJK leaks"`             |
| `ncPolishCjkListLabel`          | `"Ký tự ngoại lai (CJK) vừa phát hiện"`    | `"Stray CJK/Hanzi characters detected"` |

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Stream, Quota TTL & Codex Timeout Server Core**: Cập nhật `src/lib/features/novelcrafter/streamRouting.server.ts` (thêm hằng số `540_000` / `240_000` và `resolveNovelcrafterStreamTimeouts`), nối vào `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:95`, nâng `INFLIGHT_TTL_SECONDS = 660` trong `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:16`, và nâng `CODEX_EXTRACT_TIMEOUT_MS = 150_000` + `AbortController`/`setTimeout`/`clearTimeout` + `raceWithAbortSignal` + ánh xạ `504 CODEX_EXTRACT_TIMEOUT` (chặt `!signal?.aborted`) trong `src/lib/features/novelcrafter/codexExtract.server.ts`.
- [ ] **Bước 2 — API Route `maxDuration` & Governance `AGENTS.md`**: Cập nhật `export const maxDuration = 600;` tại `src/app/api/novelcrafter/stream/route.ts:22`, `export const maxDuration = 180;` tại `src/app/api/novelcrafter/codex-extract/route.ts:6`, và cập nhật `src/app/api/AGENTS.md` (thêm tầng `600s` và `180s`, sửa dòng `src/app/api/generate-image/route.ts:51`).
- [ ] **Bước 3 — Blueprint Prompt & CJK Polish Prompt**: Thêm 1 quy tắc lập kế hoạch nội bộ ngắn gọn vào `buildWizardBlueprintDirective()` (`src/lib/features/novelcrafter/storyWizardPrompts.ts:253-286`) và bổ sung hướng dẫn dọn ký tự CJK/Hanzi vào `POLISH_LAYER_RULES.anti_slop` (`src/lib/features/novelcrafter/chapterDirectorPrompts.ts:39-40`).
- [ ] **Bước 4 — Deterministic CJK Leak Detector**: Triển khai `detectCjkLeaks()`, bổ sung `cjkLeakCount` / `cjkLeakSamples`, và khấu trừ điểm `Math.min(25, cjkLeakCount * 6)` trong `src/lib/features/novelcrafter/chapterHealth.ts`.
- [ ] **Bước 5 — Bilingual Keys & Workshop Hygiene**: Thêm 5 khóa 1:1 vào `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`, đổi `\nTóm tắt:` thành `\nSummary:` tại `src/app/features/novelcrafter/hooks/useWorkshopChatStream.ts:56`.
- [ ] **Bước 6 — Wizard Live Progress & CJK UI Panels**: Bổ sung `onThinking` vào `src/app/features/novelcrafter/utils/storyWizardStream.ts`; nâng cấp trạng thái loading ở Bước 2 & Bước 3 trong `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx` qua 1 helper cục bộ dùng chung (reset `elapsedSec = 0`, đồng hồ `m:ss`, giai đoạn, bộ đếm `tabular-nums`, `NovelcrafterThinkingDisclosure`, nút Stop); thêm huy hiệu CJK (ẩn cả `ncHealthScoreLabel` & `ncHealthDialoguePct` khi `report.score === null`) + tự giữ `anti_slop` qua `hasCjkLeaks` (`[open, hasCjkLeaks]`) + danh sách trích đoạn CJK trong `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx`.
- [ ] **Bước 7 — Co-Located Tests**: Cập nhật và bổ sung đầy đủ 13 bộ test co-located liệt kê tại Mục 5 (bao gồm 2 cập nhật Loại C: `maxDuration === 180` trong `src/app/api/novelcrafter/codex-extract/route.test.ts:101` và TTL `660` trong `src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts:91,100`).
- [ ] **Bước 8 — CHANGELOG Rotation & Full Verification**: Luân chuyển 6 mục `2026-12-23` cuối từ `docs/CHANGELOG.md:83-124` (xóa đường `---` thừa tại `docs/CHANGELOG.md:81`) sang đầu `docs/archive/CHANGELOG-legacy.md`, ghi mục Đợt 3 lên đầu `docs/CHANGELOG.md`, chạy `npm run verify` + `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=254`, và thực hiện Playwright Visual QA trên Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light cho `StoryGuidedWizardCard` (trạng thái streaming) và `ChapterHealthBar` / `ChapterPolishSheet` (trạng thái CJK leak).

---

### 8. Test Contract

| ID         | Module / Surface                                      | Input                                                                                                                                                                                                                        | Expected Output / Behavior                                                                                                                                                                                                                                             | Boundary & Failure Modes                                                                                        |
| :--------- | :---------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `TC-D3-01` | `streamRouting.server.ts`                             | `wizardTask: "blueprint"`, `{ feature: "bible", bibleTarget: "outline" }`, `{ feature: "write" }`, `{ feature: "bible", bibleTarget: "synopsis" }`, `{ wizardTask: "interview" }`                                            | Blueprint & Bible Outline trả `{ totalTimeoutMs: 540_000, idleTimeoutMs: 240_000 }`; các trường hợp còn lại trả `{ totalTimeoutMs: 270_000, idleTimeoutMs: 180_000 }`                                                                                                  | `wizardTask` undefined + `bibleTarget` undefined → fallback chuẩn (`270_000` / `180_000`)                       |
| `TC-D3-02` | `novelcrafterStreamRunner.server.ts`                  | Stream Blueprint đứng im `200s` rồi tiếp tục phát chunk; sau đó đứng im `241s` (dùng `vi.useFakeTimers()`)                                                                                                                   | Không timeout ở mốc `200s` (vượt chuẩn cũ `180s`), chỉ phát `event: error` (`code: "STREAM_TIMEOUT"`) sau `240s` idle và chạy `onStreamComplete` đúng 1 lần                                                                                                            | Stream `write` vẫn timeout ở `180s` idle; client abort trước mốc timeout không bị ghi đè thành `STREAM_TIMEOUT` |
| `TC-D3-03` | `stream/route.ts` & `codex-extract/route.ts`          | Import `maxDuration` từ cả 2 route                                                                                                                                                                                           | `stream/route.ts` `maxDuration === 600` (dòng 22); `codex-extract/route.ts` `maxDuration === 180` (dòng 6, Loại C); HTTP `504 CODEX_EXTRACT_TIMEOUT` không trừ quota ngày                                                                                              | `code-freeze-guard.test.ts` `TC-G5` vượt qua 100%                                                               |
| `TC-D3-04` | `codexExtract.server.ts`                              | `CODEX_EXTRACT_TIMEOUT_MS`, provider treo quá `150s` (`vi.useFakeTimers()`), provider break sạch khi `timeoutAc.signal.aborted`, và client hủy `signal.abort(new DOMException("Client", "TimeoutError"))`                    | Hằng số `=== 150_000`; cả trường hợp treo lẫn break sạch do timeout nội bộ đều ném `AppError(504, "CODEX_EXTRACT_TIMEOUT")`; client abort (kể cả mang `TimeoutError`) không bị chuyển thành `504`                                                                      | `clearTimeout` chạy trong `finally` (không rò timer); dùng `vi.useFakeTimers()` (`AF-07`)                       |
| `TC-D3-05` | `storyWizardPrompts.ts` & `chapterDirectorPrompts.ts` | `buildWizardBlueprintDirective(...)` và `buildChapterPolishDirective({ layers: ["anti_slop"] })`                                                                                                                             | Blueprint chứa câu hướng dẫn giữ lập kế hoạch nội bộ ngắn gọn và sớm xuất `<story_blueprint>`; `anti_slop` nêu rõ dọn ký tự CJK/Hanzi/ngoại lai                                                                                                                        | `aiOutputLanguage: "off"` vẫn kết thúc bằng script rule (không có newline thừa cuối chuỗi)                      |
| `TC-D3-06` | `storyWizardStream.ts`                                | Chuỗi SSE xen kẽ `event: thinking` và `event: token`                                                                                                                                                                         | `onThinking` nhận chuỗi suy luận tích lũy; `onToken` và giá trị Promise trả về chỉ chứa phần `token`, không lẫn `thinking`                                                                                                                                             | Gọi không truyền `onThinking` hoạt động y nguyên (tương thích ngược)                                            |
| `TC-D3-07` | `StoryGuidedWizardCard.tsx`                           | Bấm tạo Interview/Blueprint với stream trả chậm `thinking` rồi `token`, tiến timer `65s` bằng `vi.useFakeTimers()`                                                                                                           | Hiển thị `1:05`, chuyển nhãn `ncWizardStreamPhaseConnecting` → `ncWizardStreamPhaseThinking` → `ncWizardStreamPhaseWriting`, hiển thị `NovelcrafterThinkingDisclosure` có thể mở rộng, và bấm Stop hủy sạch interval + request                                         | Unmount giữa chừng không gây React state update warning hay rò `setInterval`                                    |
| `TC-D3-08` | `chapterHealth.ts`                                    | (a) Văn bản Việt `>= 40` từ chứa 2 cụm Hanzi (`毛病`, `秘密`); (b) Truyện tiếng Trung thuần; (c) Văn bản ngắn `< 40` từ có 1 cụm Hanzi; (d) Văn bản Việt có `> 6` cụm Hanzi                                                  | (a) `cjkLeakCount === 2`, `cjkLeakSamples.length === 2`, `score` giảm `12` điểm và mất thưởng `+4`; (b) `cjkLeakCount === 0` (không báo giả); (c) `score === null`, `level === null`, `cjkLeakCount === 1`; (d) `cjkLeakSamples.length === 5`, mức trừ tối đa `25`     | Văn bản sạch trả `cjkLeakCount === 0`, `cjkLeakSamples === []`                                                  |
| `TC-D3-09` | `ChapterHealthPolishPanel.tsx`                        | (a) Render `ChapterHealthBar` với chương `>= 40` từ & `< 40` từ bị rò CJK; (b) Mở `ChapterPolishSheet` sau khi user từng bỏ `anti_slop`; (c) User bỏ chọn `anti_slop` trong lúc sheet đang mở và `cjkLeakCount` giảm `2 → 1` | (a) Hiện `chapter-health-cjk-badge` có `title` chứa snippet, và ở bản thảo `< 40` từ ẩn cả `ncHealthScoreLabel` lẫn `ncHealthDialoguePct`; (b) Tự bật lại `anti_slop` và hiện `ncPolishCjkListLabel`; (c) Không bật đè lại `anti_slop` khi `hasCjkLeaks` vẫn là `true` | Chương không có CJK không hiện badge hay hộp CJK                                                                |
| `TC-D3-10` | `useWorkshopChatStream.ts`                            | `buildWorkshopFullOutlineText` với chapter có `actTitle`, `summary`, `scenes`                                                                                                                                                | Xuất `\nSummary: ...`, tuyệt đối không chứa `"Tóm tắt:"`                                                                                                                                                                                                               | Chapter không có `summary` không xuất dòng `Summary:` thừa                                                      |
| `TC-D3-11` | `streamQuotaGuard.server.ts`                          | `reserveNovelcrafterStreamQuota` trên Redis cho luồng #1 (`inFlight=1`) và luồng #2 (`inFlight=2`)                                                                                                                           | Gọi `redis.expire(key, 660)` cho luồng #1 và `redis.expire(key, 660, "NX")` cho luồng #2 (Loại C: `360` → `660`), giữ `+60s` trên `maxDuration = 600`                                                                                                                  | Hoàn tác/giải phóng nguyên tử qua `DECR_AND_CLEANUP_LUA` không đổi                                              |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Automated Quality Gates (PowerShell 5.1)

1. **Targeted Vitest Suites**:
   ```powershell
   npx vitest run --reporter=dot src/app/api/novelcrafter/stream/route.test.ts src/app/api/novelcrafter/codex-extract/route.test.ts src/lib/features/novelcrafter/streamRouting.server.test.ts src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts src/lib/features/novelcrafter/codexExtract.server.test.ts src/lib/features/novelcrafter/storyWizardPrompts.test.ts src/lib/features/novelcrafter/chapterHealth.test.ts src/lib/features/novelcrafter/chapterDirectorPrompts.test.ts src/app/features/novelcrafter/utils/storyWizardStream.test.ts src/app/features/novelcrafter/components/StoryGuidedWizardCard.test.tsx src/app/features/novelcrafter/components/ChapterHealthPolishPanel.test.tsx src/app/features/novelcrafter/hooks/useWorkshopChatStream.test.ts .agents/scripts/code-freeze-guard.test.ts tests/architecture/fitness.test.ts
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
- **NP-02 (No Client-Abort Misclassification)**: Client gọi `abort()` trên `runCodexAutoExtract` (kể cả truyền `DOMException("TimeoutError")`) không bao giờ bị chuyển thành `504 CODEX_EXTRACT_TIMEOUT`; client abort trên `runNovelcrafterStream` không phát `STREAM_TIMEOUT`.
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
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **T1 — Prettier dịch dòng `maxDuration` làm vỡ `TC-G5`**: Khi thêm import hoặc chạy `lint-staged`, `export const maxDuration = 600` bị đẩy khỏi dòng 22 (`stream/route.ts`) hoặc dòng 6 (`codex-extract/route.ts`). | Cao        | Giữ nguyên số lượng dòng import trên `maxDuration` tại `src/app/api/novelcrafter/stream/route.ts:22` và `src/app/api/novelcrafter/codex-extract/route.ts:6`; sửa `src/app/api/generate-image/route.ts:48` → `src/app/api/generate-image/route.ts:51` trong `src/app/api/AGENTS.md`; chạy `.agents/scripts/code-freeze-guard.test.ts` sau khi format. |
| **T2 — Provider bỏ qua `AbortSignal` hoặc break sạch khiến Codex Extract treo quá `180s` hoặc trả nhầm `502`**: SDK OpenAI-compatible không ném lỗi khi timer `150_000ms` nổ.                                       | Cao        | Dùng `timeoutAc = new AbortController()` + `setTimeout`/`clearTimeout` (tương thích `vi.useFakeTimers()`), bọc `collectNovelcrafterText` bằng `raceWithAbortSignal(..., mergedSignal)` (giải phóng ngay tại `150s`, chừa 30s cho `finally` giải phóng quota Redis) và kiểm tra chặt `!signal?.aborted` ở cả `catch` và sau `await`.                  |
| **T3 — Báo động giả CJK với tác giả viết truyện tiếng Trung/Nhật hoặc trích dẫn Hán tự dày**: Nếu chỉ dùng regex CJK trần, chương tiếng Trung sẽ bị trừ 25 điểm oan.                                                | Trung bình | Bắt buộc hai điều kiện đồng thời trong `detectCjkLeaks`: `latinLetters / totalLetters >= 0.5` VÀ `cjkCharCount / totalLetters < 0.2`, kèm unit test âm tính (`NP-01`).                                                                                                                                                                               |
| **T4 — Rò rỉ `setInterval` hoặc lỗi `AF-07` trong test**: Đồng hồ `1000ms` trong `StoryGuidedWizardCard` không được dọn khi người dùng ấn Stop/chuyển trang, hoặc test dùng `setTimeout` thật vi phạm `AF-07`.      | Trung bình | Dọn `clearInterval` trong cleanup của `useEffect([isLoading])` và reset `elapsedSec = 0` khi bắt đầu chạy mới; mọi callback stream kiểm tra `ac.signal.aborted` và `!mountedRef.current`; test bắt buộc dùng `vi.useFakeTimers()` trong khối `try/finally`.                                                                                          |
| **T5 — `CHANGELOG.md` vượt trần `35,000` bytes hoặc mất tiêu đề khi luân chuyển**: Hiện file đã `34,853` bytes, thêm mục Đợt 3 trực tiếp sẽ làm `verify-docs.mjs` thất bại.                                         | Thấp       | Di chuyển chính xác 6 mục `2026-12-23` (`docs/CHANGELOG.md:83-124`, xóa `---` thừa tại `docs/CHANGELOG.md:81`) sang đầu `docs/archive/CHANGELOG-legacy.md` không bỏ sót tiêu đề `## `, xác minh bằng `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=254`.                                                                      |
| **T6 — Khóa quota in-flight Redis hết hạn sớm trên luồng Blueprint suy luận dài (`> 360s`)**: `onFirstModelOutput` chỉ chạy khi phát `token`, nên TTL cũ `360s` hết hạn trước mốc `540s` / `600s`.                  | Cao        | Nâng `INFLIGHT_TTL_SECONDS` từ `360` lên `660` tại `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:16` (`+60s` trên `maxDuration = 600`) và cập nhật Loại C `src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts:91,100`.                                                                                                        |

---

## Audit History

### Audit Run 1

- **Reviewer**: `@reviewer` `[REVIEWER_MODEL: Gemini 4 Neon (High)]`
- **Target Revision**: Revision 1
- **Verification Output**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-novelcrafter-timeouts-progress-cjk-guard-plan.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`src/app/api/AGENTS.md`, `codexExtract.server.ts`, `novelcrafterStreamRunner.server.ts`, `streamRouting.server.ts`).
  - `[CMD]` `git grep -n "export const maxDuration" src/app/api/` → xác nhận chính xác `stream/route.ts:22` (`300`), `codex-extract/route.ts:6` (`60`), `generate-image/route.ts:51` (`300`).
  - `[CMD]` `npx vitest run .agents/scripts/code-freeze-guard.test.ts -t "TC-G5" --reporter=dot` → xác nhận `TC-G5` hiện đang fail trên `src/app/api/generate-image/route.ts:48` (lệch sang dòng `51`), khớp chẩn đoán của kế hoạch.
  - `[CMD]` Kiểm tra `docs/CHANGELOG.md` (`34,853` bytes, `19` tiêu đề `## `), `docs/archive/CHANGELOG-legacy.md` (`501,957` bytes, `234` tiêu đề), và lát cắt dòng `83-124` (`14,362` bytes, `6` tiêu đề `## `).
  - `[CMD]` Kiểm tra Node 24 Unicode `\p{Script=Latin}` trên tiếng Việt có dấu (`26/26` khớp) và kiểm tra `@sinonjs/fake-timers` trong Vitest `4.1.12` (`AbortSignal.timeout` **không** bị fake bởi `vi.useFakeTimers()`).
- **Prior Findings Check**: `N/A` (Revision 1 — lần kiểm toán đầu tiên).

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                   | Bằng chứng                                                                                                                                             | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| :-- | :--------------- | :-------- | :---------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:16`                 | `[SRC]` `streamQuotaGuard.server.ts:16` (`INFLIGHT_TTL_SECONDS = 360`), `novelcrafterStreamRunner.server.ts:111`, `streamQuotaGuard.server.test.ts:91` | **Lỗ hổng TTL khóa quota in-flight Redis khi nâng `maxDuration` lên `600s` (`totalTimeoutMs = 540s`)**: `onFirstModelOutput()` chỉ chạy khi nhận `type === "token"`, không chạy khi nhận `thinking`. Luồng Blueprint suy luận `> 360s` (vẫn hợp lệ dưới `540s`) sẽ khiến khóa `nc-stream-inflight:*` hết hạn sớm ở giây 360 → cho phép vượt hạn mức ngày đồng thời, và khi kết thúc `DECR_AND_CLEANUP_LUA` có thể trừ/xóa nhầm slot của luồng đồng thời khác. **Yêu cầu sửa**: Thêm `streamQuotaGuard.server.ts` (nâng `INFLIGHT_TTL_SECONDS` từ `360` lên `660` — giữ đúng vùng đệm `+60s` trên `maxDuration = 600`) và cập nhật Loại C cho `streamQuotaGuard.server.test.ts:91,100` vào đầy đủ các Mục 1, 3, 5, 6.1, 7, 8, 9.                                                                                                                                                                                                  |
| 2   | `DEFECT`         | `[MAJOR]` | `src/lib/features/novelcrafter/codexExtract.server.ts:122`                    | `[SRC]` `codexExtract.server.ts:122`, `decisionsClient.test.ts:173-196`; `[CMD]` Vitest `4.1.12` fake timers (`AbortSignal.timeout` = 0 mentions)      | **`AbortSignal.timeout(150_000)` không hoạt động với `vi.useFakeTimers()` trong `TC-D3-04` + lỗi phân loại nhầm khi client abort bằng `TimeoutError`**: (a) `vi.useFakeTimers()` không mock `AbortSignal.timeout`, nên bài test treo `150s` ở `TC-D3-04` sẽ treo/thất bại; (b) biểu thức `catch` ở Mục 6.1 `((timeoutSignal.aborted && !signal?.aborted) \|\| (err instanceof Error && err.name === "TimeoutError"))` bỏ qua `!signal?.aborted` ở vế phải, làm client abort mang `TimeoutError` bị biến thành `504 CODEX_EXTRACT_TIMEOUT` (trái `NP-02`). **Yêu cầu sửa**: Dùng `timeoutAc = new AbortController()` + `setTimeout(..., CODEX_EXTRACT_TIMEOUT_MS)` + `clearTimeout` trong `finally` (sạch timer khi xong sớm và chạy chuẩn 100% với `vi.useFakeTimers()` theo `AF-07`), đồng thời đặt điều kiện `if (!signal?.aborted && (timeoutAc.signal.aborted \|\| (err instanceof Error && err.name === "TimeoutError")))`. |
| 3   | `DEFECT`         | `[MAJOR]` | `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:89-91` | `[SRC]` `chapterHealth.ts:61-71`, `ChapterHealthPolishPanel.tsx:89-91`, `ChapterHealthPolishPanel.tsx:147`                                             | **Hai lỗi trạng thái UI trong `ChapterHealthBar` và `ChapterPolishSheet`**: (a) Khi `wordCount < 40` và `cjkLeakCount > 0`, `chapterHealth.ts:66` trả sớm `dialoguePct: 0` mà chưa tính tỷ lệ thoại; nếu Mục 6.3 chỉ ẩn huy hiệu điểm (`report.score !== null`) mà quên ẩn `ncHealthDialoguePct` ở dòng 89-91, thanh sức khỏe sẽ hiển thị sai `"Lời thoại 0%"` trên cả đoạn văn 100% hội thoại; (b) `useEffect([open, health.cjkLeakCount])` sẽ chạy lại mỗi khi `cjkLeakCount` giảm từ `2` → `1` lúc chấp nhận từng gợi ý khi sheet đang mở, tự bật đè lại `anti_slop` nếu người dùng vừa chủ động bỏ chọn. **Yêu cầu sửa**: Ẩn cả `ncHealthDialoguePct` khi `report.score === null`; dùng `const hasCjkLeaks = health.cjkLeakCount > 0;` với deps `[open, hasCjkLeaks]` và bổ sung kiểm chứng vào `TC-D3-09`.                                                                                                                  |
| 4   | `DEFECT`         | `[MINOR]` | `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx:489-592`  | `[SRC]` `StoryGuidedWizardCard.tsx:489-592` (`735` dòng hiện tại), Plan Mục 6.2 & 6.4                                                                  | **Hai điểm tối ưu nhỏ (không chặn nếu riêng lẻ)**: (a) Nêu rõ reset `elapsedSec = 0` ngay khi bắt đầu chạy mới (`isLoading` chuyển sang `true`) để tránh nháy thời gian cũ 1 giây khi bấm Tạo lại / chuyển Bước 2→3, và gom khối loading trùng lặp ở Bước 2 & Bước 3 thành 1 helper cục bộ để giữ file dưới ngưỡng tham khảo `800` dòng; (b) `ncHealthCjkLeakCount` bản VI ghi `"{count} ký tự ngoại lai (CJK)"` trong khi `cjkLeakCount` đếm số cụm (`matches.length`), nên đổi thành `"{count} cụm ký tự ngoại lai (CJK)"` để khớp 1:1 với bản EN `"{count} stray CJK leaks"`.                                                                                                                                                                                                                                                                                                                                                 |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/AGENTS.md:17-21`                                                 | `[SRC]` `.agents/scripts/code-freeze-guard.test.ts:2017-2034`, `src/app/api/AGENTS.md:17-21` (`2,047` bytes); `[CMD]` `git grep` & `TC-G5`             | Xác nhận vị trí dòng `maxDuration` (`stream/route.ts:22`, `codex-extract/route.ts:6`, `generate-image/route.ts:51`) và dung lượng `src/app/api/AGENTS.md` (`~2,150B << 24,000B`) an toàn tuyệt đối cho `TC-G5` và governance cap.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 6   | `RISK_DISMISSED` | `[MINOR]` | `docs/CHANGELOG.md:83-124`                                                    | `[SRC]` `scripts/verify-docs.mjs:559-560`, `docs/archive/CHANGELOG-legacy.md:6`; `[CMD]` Node byte/heading check                                       | Xác nhận toán học luân chuyển `CHANGELOG.md` chính xác (`19 - 6 + 1 = 14` + `234 + 6 = 240` = `254`, kích thước còn `~22,300B < 35,000B`). Lưu ý xóa đường `---` thừa ở cuối file (dòng 81) khi cắt 6 mục cũ sang archive.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 7   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/novelcrafter/chapterHealth.ts:59-133`                       | `[SRC]` `tests/architecture/fitness.test.ts:138,195,277`; `[CMD]` Node 24 `\p{Script=Latin}` check (`26/26`)                                           | Xác nhận ngưỡng `latinLetters / totalLetters >= 0.5 && cjkChars / totalLetters < 0.2` nhận đúng 100% tiếng Việt có dấu, chặn báo động giả tiếng Trung/Nhật, và toàn bộ đồ thị import nội bộ feature `novelcrafter` tuân thủ `AF-01..AF-07`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Types)**: `PASS` — `Pick<NovelcrafterStreamRequest, "wizardTask" | "feature" | "bibleTarget">` khớp chính xác `streamSchemas.ts:141-142,185-186`; 5 khóa dịch mới không trùng lặp khóa cũ trong `vi.ts`/`en.ts`.
- **S2 (Lifecycle & Timer/Abort Cleanup)**: `FAIL` (`Finding #2`, `Finding #4`) — `AbortSignal.timeout(150_000)` trong `codexExtract.server.ts:122` không tương thích `vi.useFakeTimers()` cho `TC-D3-04` và vế `||` trong `catch` bỏ qua `!signal?.aborted` khi client abort bằng `TimeoutError`.
- **S3 (DB & Migrations)**: `N/A` — không thay đổi schema hay RLS Supabase.
- **S4 (Client State & UI Edge Cases)**: `FAIL` (`Finding #3`) — `ChapterHealthBar` sẽ hiện nhầm `"Lời thoại 0%"` cho đoạn `< 40` từ có CJK leak, và `useEffect([open, health.cjkLeakCount])` ghi đè lựa chọn `anti_slop` của người dùng khi `cjkLeakCount` giảm `2 → 1`.
- **S5 (Security & Quota Concurrency)**: `FAIL` (`Finding #1`) — `INFLIGHT_TTL_SECONDS = 360` trong `streamQuotaGuard.server.ts:16` nhỏ hơn `NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS = 540_000` và `maxDuration = 600`, gây hết hạn khóa in-flight Redis giữa chừng ở giây 360 trên luồng suy luận dài.
- **S6 (Governance & Size Caps)**: `PASS` — `src/app/api/AGENTS.md` (`~2.1KB <= 24KB`), `CHANGELOG.md` sau luân chuyển (`~22.3KB < 35KB`, `254` tiêu đề), `TC-G5` được khắc phục triệt để.

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: `@reviewer` `[REVIEWER_MODEL: Gemini 4 Neon (High)]`
- **Target Revision**: Revision 2
- **Verification Output**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-novelcrafter-timeouts-progress-cjk-guard-plan.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`src/app/api/AGENTS.md`, `codexExtract.server.ts`, `novelcrafterStreamRunner.server.ts`, `streamQuotaGuard.server.ts`, `streamRouting.server.ts`).
  - `[CMD]` `git grep -n "streamRouting" src/lib/features/novelcrafter/` → xác nhận `streamRouting.server.ts` không import ngược `codexExtract.server.ts` hay `novelcrafterStreamRunner.server.ts` (`0` chu trình `AF-05`, `0` cạnh chéo feature `AF-06`).
  - `[SRC]` Kiểm chứng trực tiếp `collectNovelcrafterText.server.ts:32` (`export interface CollectNovelcrafterTextResult`) và `streamQuotaGuard.server.ts:16,124-129` (`INFLIGHT_TTL_SECONDS`, `redis.expire` có/không `"NX"`).
- **Prior Findings Check**:
  - Finding #1 (`[MAJOR]` — `streamQuotaGuard.server.ts:16` TTL `360` < `600s` & `streamQuotaGuard.server.test.ts:91,100` Loại C): **ĐÃ SỬA** — bổ sung đồng bộ vào Mục 1, 3, 5, 6.1 (`INFLIGHT_TTL_SECONDS = 660`), 7, 8 (`TC-D3-11`), 9, 10 (`T6`).
  - Finding #2 (`[MAJOR]` — `codexExtract.server.ts:122` `AbortSignal.timeout` vs `vi.useFakeTimers()` + điều kiện `catch` client `TimeoutError`): **ĐÃ SỬA** — chuyển sang `timeoutAc = new AbortController()` + `setTimeout`/`clearTimeout` trong `finally`, bọc `raceWithAbortSignal`, và kiểm tra chặt `!signal?.aborted` ở cả `catch` lẫn sau `await` (Mục 1, 3, 4, 5, 6.1, 7, 8 `TC-D3-04`, 9 `NP-02`, 10 `T2`).
  - Finding #3 (`[MAJOR]` — `ChapterHealthPolishPanel.tsx:89-91,147-160` ẩn `ncHealthDialoguePct` khi `< 40` từ & tránh re-toggle `anti_slop`): **ĐÃ SỬA** — ẩn cả `ncHealthScoreLabel` lẫn `ncHealthDialoguePct` khi `report.score === null`, dẫn xuất `const hasCjkLeaks = health.cjkLeakCount > 0` với deps `[open, hasCjkLeaks]`, và phủ test trong `TC-D3-09`.
  - Finding #4 (`[MINOR]` — `StoryGuidedWizardCard.tsx:489-592` reset `elapsedSec = 0`, gom helper loading, tinh chỉnh VI `ncHealthCjkLeakCount` & xóa `---` thừa ở `docs/CHANGELOG.md:81`): **ĐÃ SỬA** — cập nhật đầy đủ tại Mục 1, 3, 5, 6.2, 6.4 (`"{count} cụm ký tự ngoại lai (CJK)"`), 7, 10.

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                   | Bằng chứng                                                                                                                                         | Lý do                                                                                                                                                                                                                                                                                                                                                                          |
| :-- | :--------------- | :-------- | :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:16`                 | `[SRC]` `streamQuotaGuard.server.ts:16,124-129`, `streamQuotaGuard.server.test.ts:91,100`, `novelcrafterStreamRunner.server.ts:111`                | Chuỗi bất biến thời gian `540s (totalTimeoutMs) < 600s (maxDuration) < 660s (INFLIGHT_TTL_SECONDS)` đã khép kín; cập nhật Loại C `360 → 660` trong `streamQuotaGuard.server.test.ts` khớp chính xác hai lệnh `redis.expire` ở dòng 125 và 127, không ảnh hưởng giải phóng nguyên tử qua `DECR_AND_CLEANUP_LUA`.                                                                |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/novelcrafter/codexExtract.server.ts:122-147`                | `[SRC]` `codexExtract.server.ts:122-147`, `collectNovelcrafterText.server.ts:32`, `streamRouting.server.ts:124-146`; `[ADV]` 5 nhánh abort/timeout | Cơ chế `AbortController` + `setTimeout` + `clearTimeout` trong `finally` + `AbortSignal.any` + `raceWithAbortSignal` tương thích 100% `vi.useFakeTimers()` (`AF-07`), dọn timer sạch ở mọi nhánh (kể cả khi `signal` đã abort sẵn trước khi gọi), và điều kiện `!signal?.aborted` ngăn tuyệt đối việc biến client abort mang `TimeoutError` thành `504 CODEX_EXTRACT_TIMEOUT`. |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:54-95` | `[SRC]` `chapterHealth.ts:61-71`, `ChapterHealthPolishPanel.tsx:54-95,147-160`                                                                     | Cả `ncHealthScoreLabel` và `ncHealthDialoguePct` đều bị ẩn khi `report.score === null`, loại bỏ hiển thị sai `"Lời thoại 0%"` trên bản thảo `< 40` từ có CJK leak; `hasCjkLeaks` boolean đảm bảo giảm `cjkLeakCount` (`2 → 1`) lúc đang mở sheet không bật đè lại `anti_slop`.                                                                                                 |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx:489-592`  | `[SRC]` `StoryGuidedWizardCard.tsx:153-270,489-592`; `[CMD]` `git grep` khóa dịch `vi.ts`/`en.ts`                                                  | Helper `renderStreamLoadingPanel` gom trùng lặp Bước 2 & Bước 3 giúp giữ file dưới ngưỡng tham khảo `800` dòng; `elapsedSec` reset về `0` khi bắt đầu chạy mới và dọn `clearInterval` khi dừng/unmount; 5 khóa dịch song ngữ khớp 1:1 chuẩn `.agents/rules/02-bilingual-writing.md`.                                                                                           |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Types)**: `PASS` — `CollectNovelcrafterTextResult` (`collectNovelcrafterText.server.ts:32`), `Pick<NovelcrafterStreamRequest, "wizardTask" | "feature" | "bibleTarget">` (`streamSchemas.ts:141-142,185-186`), 0 chu trình `AF-05`, 0 cạnh chéo `AF-06`, 5 khóa i18n khớp 1:1 không trùng khóa cũ.
- **S2 (Lifecycle & Timer/Abort Cleanup)**: `PASS` — `timeoutGuard.dispose()`, `clearTimeout(timeoutId)` trong `codexExtract.server.ts`, và `clearInterval` + reset `elapsedSec = 0` + guard `ac.signal.aborted`/`mountedRef.current` trong `StoryGuidedWizardCard.tsx` dọn sạch trên mọi nhánh.
- **S3 (DB & Migrations)**: `N/A` — không có thay đổi schema/RLS Supabase.
- **S4 (Client State & UI Edge Cases)**: `PASS` — `ChapterHealthBar` ẩn cả điểm & tỷ lệ thoại khi `< 40` từ; `ChapterPolishSheet` không ghi đè lựa chọn `anti_slop` thủ công khi `cjkLeakCount` giảm `2 → 1`; `StoryGuidedWizardCard` xử lý đúng `connecting` → `thinking` → `writing`, Stop, và unmount.
- **S5 (Security & Quota Concurrency)**: `PASS` — `540s < 600s < 660s` và `150s < 180s`; lỗi đi qua `redactAppError`/`formatRedactedError`; client abort không bị ghi đè thành `504`/`STREAM_TIMEOUT`; không trừ quota ngày khi `504 CODEX_EXTRACT_TIMEOUT`.
- **S6 (Governance & Size Caps)**: `PASS` — `src/app/api/AGENTS.md` (`~2.1KB <= 24KB`, khắc phục `TC-G5` gồm cả `generate-image/route.ts:51`), `CHANGELOG.md` (`~22.3KB < 35KB`, `14 + 240 = 254` tiêu đề, xóa `---` thừa dòng 81), `0` `[BLOCKER]`, `0` `[MAJOR]`.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: `@reviewer` `[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`
- **Target Revision**: Revision 2
- **Mode**: Fresh Zero-History Independent Critic Pass (`CRITIC_REQUIRED: yes`)

CRITIC_VERDICT: AGREE

- **Verification Output**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-novelcrafter-timeouts-progress-cjk-guard-plan.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`src/app/api/AGENTS.md`, `codexExtract.server.ts`, `novelcrafterStreamRunner.server.ts`, `streamQuotaGuard.server.ts`, `streamRouting.server.ts`).
  - `[CMD]` `git grep -n "export const maxDuration" src/app/api/` & `npx vitest run .agents/scripts/code-freeze-guard.test.ts -t "TC-G5" --reporter=dot` → xác nhận toàn bộ 14 route trong `src/app/api/AGENTS.md` khớp chính xác số dòng ngoại trừ lỗi hiện hữu `src/app/api/generate-image/route.ts:48` (thực tế ở dòng `51`) đã được kế hoạch sửa.
  - `[CMD]` `git grep -n "Tóm tắt:" src/`, `git grep -n "ChapterHealthReport\|analyzeChapterHealth" src/`, `git grep -n "ncWizardStreamPhase\|ncHealthCjkLeakCount\|ncPolishCjkListLabel" src/lib/utils/translations/` → xác nhận chỉ có duy nhất `useWorkshopChatStream.ts:56` chứa `"Tóm tắt:"`, không có mock thủ công nào bị vỡ khi mở rộng `ChapterHealthReport`, và 5 khóa dịch mới không trùng lặp.
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → xác nhận `docs/CHANGELOG.md` hiện `34,853` bytes (`19` tiêu đề) + `docs/archive/CHANGELOG-legacy.md` (`234` tiêu đề) = `253` tiêu đề; luân chuyển 6 mục `2026-12-23` (`docs/CHANGELOG.md:83-124`, xóa `---` thừa ở dòng `81`) + thêm 1 mục Đợt 3 cho ra đúng `14 + 240 = 254` tiêu đề và `~22.3KB < 35KB`.
- **Prior Findings Check**:
  - Audit Run 1 Finding #1 (`[MAJOR]` — `streamQuotaGuard.server.ts:16` `INFLIGHT_TTL_SECONDS` `360 → 660` & Loại C `streamQuotaGuard.server.test.ts:91,100`): **ĐÃ SỬA** (xác minh độc lập trên `streamQuotaGuard.server.ts:16,124-129` và `novelcrafterStreamRunner.server.ts:108-120`).
  - Audit Run 1 Finding #2 (`[MAJOR]` — `codexExtract.server.ts:122` `AbortController`/`setTimeout`/`clearTimeout` + `raceWithAbortSignal` + `!signal?.aborted`): **ĐÃ SỬA** (xác minh độc lập tương thích `collectNovelcrafterText.server.ts:62-65`, `streamProviders.server.ts:218` và `AF-07`).
  - Audit Run 1 Finding #3 (`[MAJOR]` — `ChapterHealthPolishPanel.tsx:89-91,147-160` ẩn `ncHealthDialoguePct` khi `< 40` từ & dẫn xuất `hasCjkLeaks`): **ĐÃ SỬA** (xác minh độc lập trên `chapterHealth.ts:61-71` và `featureDirectives.ts:149-156`).
  - Audit Run 1 Finding #4 (`[MINOR]` — reset `elapsedSec`, helper loading, VI `ncHealthCjkLeakCount`, xóa `---` dòng `81` ở `CHANGELOG.md`): **ĐÃ SỬA**.

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                  | Bằng chứng                                                                                                                                                      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| :-- | :--------------- | :-------- | :--------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:16`                | `[SRC]` `streamQuotaGuard.server.ts:16,124-129`, `novelcrafterStreamRunner.server.ts:95,108-120`, `codex-extract/route.ts:91-106`                               | Xác nhận độc lập `INFLIGHT_TTL_SECONDS = 660` an toàn cho cả 4 route dùng chung (`/stream` `600s`, `/workshop-chat` `300s`, `/codex-extract` `180s`, `/quick-check` `60s`) vì TTL chỉ là lưới an toàn khi crash, còn luồng bình thường/lỗi/timeout/abort luôn giải phóng ngay qua `DECR_AND_CLEANUP_LUA` trong `finally`; chuỗi bất biến `540s < 600s < 660s` khép kín.                                                                                                                                                                                      |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/novelcrafter/codexExtract.server.ts:107-147`               | `[SRC]` `codexExtract.server.ts:107-147`, `collectNovelcrafterText.server.ts:62-65,159-166`, `streamProviders.server.ts:218`, `streamRouting.server.ts:124-146` | Xác nhận độc lập toàn bộ các nhánh race/abort: nhánh chương rỗng trả sớm trước khi tạo timer (`:107-115`); `hitCharCap` trong `collectNovelcrafterText` không kích hoạt `timeoutAc` hay `signal`; provider thoát sạch khi `signal?.aborted` được bắt bởi kiểm tra hậu `await`; `clearTimeout` chạy trong `finally` ở mọi nhánh; `!signal?.aborted` chặn tuyệt đối việc biến client abort thành `504 CODEX_EXTRACT_TIMEOUT`; đồ thị import `codexExtract.server.ts -> streamRouting.server.ts` không tạo chu trình (`AF-05`) hay cạnh chéo feature (`AF-06`). |
| 3   | `DEFECT`         | `[MINOR]` | `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx:161-263` | `[SRC]` `StoryGuidedWizardCard.tsx:161-263,491`, `NovelcrafterThinkingDisclosure.tsx:35-61`                                                                     | **Lưu ý thực thi không chặn phê duyệt**: Khi bắt đầu `runInterview()` hoặc `runBlueprint()`, ngoài việc reset `elapsedSec = 0` và `streamPhase = "connecting"`, nhớ reset đồng thời `streamThinking = ""` và `streamOutputChars = 0` để tránh hiển thị suy luận cũ từ Bước 2 trong lúc Bước 3 đang kết nối (và giữ `text-left` cho khung `<NovelcrafterThinkingDisclosure>` khi đặt trong thẻ loading căn giữa).                                                                                                                                             |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/novelcrafter/chapterHealth.ts:59-133`                      | `[SRC]` `chapterHealth.ts:59-133`, `ChapterHealthPolishPanel.tsx:54-95,147-160,204`, `featureDirectives.ts:149-156`; `[CMD]` `git grep` callers                 | Xác nhận độc lập ngưỡng `latinLetters / totalLetters >= 0.5 && cjkChars / totalLetters < 0.2` đúng trên cả Unicode NFC và NFD tiếng Việt, không báo động giả với truyện tiếng Trung/Nhật hay dấu ngoặc `「」`; `ChapterPolishSheet` gửi `selectedLayers.join(",")` khớp bộ tách `/[\s,                                                                                                                                                                                                                                                                       | ]+/`tại`featureDirectives.ts:151`; không có caller nào khởi tạo thủ công `ChapterHealthReport` bị vỡ kiểu. |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/AGENTS.md:17-21`                                                | `[SRC]` `src/app/api/AGENTS.md:17-21`, `.agents/scripts/code-freeze-guard.test.ts:2017-2034`; `[CMD]` `git grep` `maxDuration` & `verify-docs.mjs`              | Xác nhận độc lập toàn bộ 14 tham chiếu `maxDuration` trong `src/app/api/AGENTS.md` khớp chính xác sau khi nâng `stream/route.ts:22` (`600`), `codex-extract/route.ts:6` (`180`) và sửa `generate-image/route.ts:48 → :51`; `useWorkshopChatStream.ts:56` không có test nào phụ thuộc `"Tóm tắt:"`; 5 khóa VI/EN tuân thủ 100% `.agents/rules/02-bilingual-writing.md`; toán học `CHANGELOG.md` khớp `254` tiêu đề và `< 35,000` bytes.                                                                                                                       |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Types)**: `PASS` — `NovelcrafterStreamRequest` export từ `./types` (`streamSchemas.ts:161`), `CollectNovelcrafterTextResult` export từ `./collectNovelcrafterText.server`, `ChapterHealthReport` không có mock literal thủ công ngoài `analyzeChapterHealth`, `0` chu trình (`AF-05`) và `0` cạnh chéo feature (`AF-06`).
- **S2 (Lifecycle & Timer/Abort Cleanup)**: `PASS` — `createStreamTimeoutGuard.dispose()`, `clearTimeout(timeoutId)` trong `codexExtract.server.ts`, `clearInterval` + `mountedRef` + `ac.signal.aborted` trong `StoryGuidedWizardCard.tsx`; toàn bộ test timer tương thích `vi.useFakeTimers()` (`AF-07`).
- **S3 (DB & Migrations)**: `N/A` — không thay đổi schema, migration hay RLS Supabase.
- **S4 (Client State & UI Edge Cases)**: `PASS` — `ChapterHealthBar` ẩn điểm & tỷ lệ thoại khi `< 40` từ nhưng vẫn hiện badge CJK + nút Polish; `ChapterPolishSheet` dùng `hasCjkLeaks` tránh ghi đè thao tác bỏ chọn `anti_slop`; `StoryGuidedWizardCard` tách rõ `onThinking` vs `onToken` (kèm lưu ý `[MINOR]` reset `streamThinking`/`streamOutputChars` khi chạy mới).
- **S5 (Security & Quota Concurrency)**: `PASS` — `540s < 600s < 660s` và `150s < 180s`; `504 CODEX_EXTRACT_TIMEOUT` không trừ quota ngày và đi qua `redactAppError`; lệnh client abort không bao giờ bị phân loại nhầm thành `504` hay `STREAM_TIMEOUT`.
- **S6 (Governance & Size Caps)**: `PASS` — `src/app/api/AGENTS.md` (`~2.1KB <= 24KB`), `TC-G5` khắc phục đầy đủ, `CHANGELOG.md` sau luân chuyển (`~22.3KB < 35KB`, `254` tiêu đề), `0` `[BLOCKER]`, `0` `[MAJOR]`.

[PLAN_APPROVED]
