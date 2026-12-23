# Plan: Uncensored Image Prompt Guide & Keyword Suggestions (`lustify-v8`, `chroma`)

- **Date**: 2026-12-23
- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 1 — Standard Feature (client UI + pure data/helpers + bilingual translations; zero `*.server.ts`, auth, DB, or `chat-stream` changes)
- **Author**: Antigravity Orchestrator

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

1. Cung cấp bảng gợi ý từ khóa, prompt mẫu và hướng dẫn viết prompt chuyên biệt cho **chỉ 2 model ảnh uncensored** (`lustify-v8` và `chroma`) thông qua component `UncensoredPromptGuideSheet`.
2. Tự động ẩn hoàn toàn (`return null`) khi chọn bất kỳ model Gemini Nano Banana nào (`gemini-nano-banana-3`, `gemini-nano-banana-2.1`, `gemini-3.1-flash-image`).
3. Gắn thống nhất ở cả **Image Studio** (`StudioComposer.tsx`) và **Chat thường — Image Mode** (`ChatControls.tsx`).
4. Áp dụng kiến thức prompt thực tế theo từng kiến trúc: `lustify-v8` (SDXL hybrid câu tự nhiên + tag ánh sáng/ống kính/chân thực da) và `chroma` (FLUX derivative câu mô tả tự nhiên đầy đủ, tránh tag spam/anime tags).

#### Out of Scope (What We're NOT Doing)

- Không thay đổi API backend, `openUncensoredImageService.server.ts`, auth/rank policy, hoặc database.
- Không hiển thị hướng dẫn này cho các model Gemini Nano Banana.
- Không thêm nút gợi ý LLM gọi API mới (100% static SSOT local data, 0 latency, 0 cost).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

- `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/rules/02-bilingual-writing.md`
- `src/components/AGENTS.md` (Vikini 3.0 tokens, `Sheet` responsive rules, a11y, Visual QA Playwright Gate)
- `src/lib/AGENTS.md` (AF-01..AF-07 layer boundaries, co-located unit tests)
- `.agents/skills/add-translation/SKILL.md` (1:1 `vi.ts`/`en.ts` parity)
- `[SRC]` `src/components/ui/sheet.tsx`, `src/lib/features/image-gen/modelCapabilities.ts`, `src/app/features/image-gen/components/StudioComposer.tsx`, `src/app/features/image-gen/components/ImageGenStudio.tsx`, `src/app/features/chat/components/ChatControls.tsx`

---

### 3. Assumptions & Cross-Task Dependencies

1. `isOpenUncensoredImageModel()` và `OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS` (`1500`) đã tồn tại tại `src/lib/features/image-gen/modelCapabilities.ts:13-30,247-250` `[SRC]`.
2. `Sheet` (`side="responsive"`, `size="full"`) đã hỗ trợ desktop right drawer (`320px–40vw` / max `520px`) và mobile bottom sheet với `overflow-hidden` tại `src/components/ui/sheet.tsx:1-267` `[SRC]`.
3. `src/app/features/chat/components/ChatControls.tsx` đã render `imageModeControls` bên trong `InputForm.tsx` khi `isImageMode === true` `[SRC]`.
4. `src/app/features/image-gen/components/StudioComposer.tsx` nằm trong `src/app/features/image-gen/`, và `ChatControls.tsx` nằm trong `src/app/features/chat/`; không tạo bất kỳ cross-feature import edge nào trong `src/lib/features/**` (tuân thủ `AF-01..AF-07`) `[SRC]` `tests/architecture/architectureRules.ts:86-119`.

---

### 4. Bảng Verified Versions

| Package         | Version   | Source                                                     |
| :-------------- | :-------- | :--------------------------------------------------------- |
| `next`          | `^16.5.1` | `package.json`                                             |
| `react`         | `^19.2.3` | `package.json`                                             |
| `framer-motion` | installed | `src/components/ui/sheet.tsx`                              |
| `lucide-react`  | installed | `src/app/features/image-gen/components/StudioComposer.tsx` |
| `vitest`        | `^4.1.12` | `package.json`                                             |
| `typescript`    | `^5.9.3`  | `package.json`                                             |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Tạo Mới (`[NEW]`)

- [NEW] `src/lib/features/image-gen/uncensoredPromptGuide.ts` — Pure SSOT data cho `lustify-v8` và `chroma` (keywords, formulas, tips, sample prompts) + helper `getUncensoredPromptGuide()`, `hasPromptKeyword()`, `togglePromptKeyword()`.
- [NEW] `src/lib/features/image-gen/uncensoredPromptGuide.test.ts` — Co-located unit tests (kiểm tra `null` cho Gemini, parity khóa dịch VI/EN, `<= 1500` chars, add/remove/limit keyword toggle).
- [NEW] `src/app/features/image-gen/components/UncensoredPromptGuideSheet.tsx` — Sheet responsive 3 tab (`Keywords`, `Samples`, `Guide`) chỉ hiển thị khi model là `lustify-v8` hoặc `chroma`.
- [NEW] `src/app/features/image-gen/components/UncensoredPromptGuideSheet.test.tsx` — Co-located unit tests (ẩn trên Gemini, mở/chuyển tab, toggle keyword, apply sample + aspect ratio, copy clipboard + toast lỗi).

#### Chỉnh Sửa (`[MODIFY]`)

- [MODIFY] `src/lib/utils/translations/vi.ts` — Thêm các khóa song ngữ tiếng Việt cho hướng dẫn prompt uncensored.
- [MODIFY] `src/lib/utils/translations/en.ts` — Thêm các khóa song ngữ tiếng Anh đối xứng 1:1 với `vi.ts`.
- [MODIFY] `src/app/features/image-gen/components/StudioComposer.tsx` — Thêm prop optional `onAspectRatioChange` và render `UncensoredPromptGuideSheet` cạnh `Prompt Tools`.
- [MODIFY] `src/app/features/image-gen/components/ImageGenStudio.tsx` — Truyền `onAspectRatioChange={studio.setAspectRatio}` vào `StudioComposer`.
- [MODIFY] `src/app/features/image-gen/components/StudioComposer.test.tsx` — Kiểm thử chỉ hiện trigger trên `lustify-v8`/`chroma`, ẩn trên `gemini-nano-banana-3`.
- [MODIFY] `src/app/features/chat/components/ChatControls.tsx` — Render `UncensoredPromptGuideSheet` (`compact`) cạnh `ChatImageModelSelector` trong `imageModeControls`.
- [MODIFY] `src/app/features/chat/components/ChatControls.test.tsx` — Kiểm thử wiring `imageModeControls` và sự xuất hiện theo model.
- [MODIFY] `docs/CHANGELOG.md` — Ghi tóm tắt tính năng bảng gợi ý từ khóa & hướng dẫn prompt uncensored.

---

### 6. Caller-First Design Sketch

```typescript
export interface PromptKeywordGroup {
  id: string;
  labelKey: TranslationKey;
  keywords: readonly string[];
}

export interface UncensoredSamplePrompt {
  id: string;
  titleKey: TranslationKey;
  suggestedAspectRatio: ImageAspectRatioValue;
  prompt: string;
}

export interface UncensoredPromptGuideSpec {
  modelId: OpenUncensoredImageModelId;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  formulaKey: TranslationKey;
  tipKeys: readonly TranslationKey[];
  avoidTipKey: TranslationKey;
  keywordGroups: readonly PromptKeywordGroup[];
  samples: readonly UncensoredSamplePrompt[];
}

export function getUncensoredPromptGuide(modelId: unknown): UncensoredPromptGuideSpec | null;
export function hasPromptKeyword(currentPrompt: string, keyword: string): boolean;
export function togglePromptKeyword(
  currentPrompt: string,
  keyword: string,
  maxChars?: number
): { nextPrompt: string; action: "added" | "removed" | "limit_exceeded" };
```

- `UncensoredPromptGuideSheet` trả `null` ngay khi `getUncensoredPromptGuide(model) === null`.
- `SheetContent` dùng `side="responsive"`, `size="full"`, `className="p-0 overflow-hidden"`, header `pr-12`, body cuộn `flex-1 min-h-0 overflow-y-auto`.
- `togglePromptKeyword()` thêm dấu phẩy sạch, xóa bỏ dấu phẩy thừa khi bỏ chọn, và trả `action: "limit_exceeded"` nếu vượt `maxChars` (`1500`).

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1**: Viết `src/lib/features/image-gen/uncensoredPromptGuide.ts` và co-located `uncensoredPromptGuide.test.ts`.
- [ ] **Bước 2**: Thêm toàn bộ khóa song ngữ đối xứng 1:1 vào `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`.
- [ ] **Bước 3**: Xây dựng `src/app/features/image-gen/components/UncensoredPromptGuideSheet.tsx` và co-located `UncensoredPromptGuideSheet.test.tsx`.
- [ ] **Bước 4**: Gắn `UncensoredPromptGuideSheet` vào `StudioComposer.tsx`, `ImageGenStudio.tsx`, `ChatControls.tsx` và cập nhật `StudioComposer.test.tsx` + `ChatControls.test.tsx`.
- [ ] **Bước 5**: Cập nhật `docs/CHANGELOG.md`, chạy `npm run type-check; npm run lint; npx vitest run ...; node scripts/verify-docs.mjs --strict-shorthand`, và chạy Playwright Visual QA Desktop/Mobile × Dark/Light inspecting mọi PNG qua `read_file`.

#### Test Contract & Verification Plan

- **TC-UPG-01**: `getUncensoredPromptGuide()` trả `null` cho cả 3 model Gemini và trả đúng spec cho `lustify-v8` / `chroma`.
- **TC-UPG-02**: `togglePromptKeyword()` thêm keyword vào prompt rỗng/có nội dung, bỏ keyword mà không để dấu phẩy thừa, và từ chối thêm khi vượt `1500` ký tự.
- **TC-UPG-03**: Mọi `TranslationKey` trong `uncensoredPromptGuide.ts` tồn tại ở cả `vi.ts` và `en.ts`; mọi sample prompt `<= 1500` ký tự.
- **TC-UPG-04**: `UncensoredPromptGuideSheet` render `null` khi `model` là Gemini; mở Sheet trên `lustify-v8`/`chroma`, chuyển 3 tab, toggle keyword, apply sample (kèm `onAspectRatioChange`), copy clipboard (xử lý lỗi `toast.error`).
- **TC-UPG-05**: Visual QA Playwright xác nhận `overflow: false`, `0` severe axe violations trên `UncensoredPromptGuideSheet` ở cả Dark/Light × Desktop/Mobile.

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

- **Vượt giới hạn `1500` ký tự của Venice khi gắn nhiều keyword**: `togglePromptKeyword()` chặn và báo `toast.error(t("studioPromptMaxCharsExceeded"))`.
- **Lệch `overflow`/trùng nút đóng `X` trên Sheet mobile**: Tuân thủ `p-0 overflow-hidden` trên `SheetContent`, `pr-12` trên `SheetHeader`, và `flex-1 min-h-0 overflow-y-auto` trên body.
- **Hiển thị nhầm trên Gemini models**: Gate kép bằng `getUncensoredPromptGuide(model)` trả `null` và `useEffect` đóng `open` nếu model đổi sang Gemini.

[PLAN_APPROVED]
