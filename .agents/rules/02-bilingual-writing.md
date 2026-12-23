---
trigger: model_decision
description: Mandatory bilingual VI/EN translation standards, Fixed Bilingual UI Glossary, and STE-lite technical writing guidelines for UI text and docs/**.
---

# Bilingual UI & STE-Lite Writing Standards

## 1. Bilingual UI Text (`src/lib/utils/translations/`)

Every user-visible UI string MUST come from `src/lib/utils/translations/` (`vi.ts`, `en.ts`, `index.ts`). Hardcoded English or Vietnamese UI copy in JSX is BANNED.

```tsx
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

export function Welcome() {
  const { t, language } = useLanguage();
  return <h1>{t("greeting")}</h1>;
}
```

### Anti-Patterns (BANNED)

- Inline ternaries: `language === "vi" ? "Xin chào" : "Hello"`
- Direct dictionary property access: `t.greeting` (use `t("greeting")`)
- Prop drilling translations: passing `t` as a `Record<string, string>` prop from parent to child
- Direct store access: `useLanguageStore()` + `translations[language]`
- **Class component exception**: Pass `t` typed strictly as `(key: string) => string` from a parent function component calling `useLanguage()`.
- **Enforcement**: Keep `translations.vi` and `translations.en` keys matched 1:1; follow `.agents/skills/add-translation/SKILL.md` for every UI text change.

### STE-Lite Microcopy Guidelines (VI & EN)

- **Buttons & CTAs**: Start with one direct imperative verb, 1–3 words (`Lưu`, `Xóa`, `Tạo ảnh`, `Thử lại` / `Save`, `Delete`, `Generate`, `Retry`).
- **Empty States**: State 1 concrete fact (what is empty) + 1 clear next action.
- **Toast & Error Messages**: Follow `[What failed] + [Next step]` in active voice without empty apologies or internal jargon.
- **Natural Phrasing**: Translate intent naturally (`"Branch in new chat"` → `"Tách sang chat mới"`). Keep product names (`Vikini`, `Gemini`, `Claude`, `DeepSeek`, `Grok`, `Strata`, `Gem`, `Persona`, `Image Studio`, `Novelcrafter`, `Prompt Studio`), shortcuts, extensions, and interpolation vars (`{count}`, `{{limit}}`) verbatim. Apply to new and edited keys only.

### Vietnamese Translation Quality Rules (BẮT BUỘC)

1. **Rõ nghĩa và đầy đủ thay vì rút gọn mơ hồ**: Viết đầy đủ ngữ nghĩa để người dùng hiểu ngay không cần đoán (`"Độ mờ đục"` thay vì `"Độ đục"` / `"Độ rõ"`, `"Xóa tin nhắn"` thay vì `"Xóa tin"`, `"Hạng tài khoản"` thay vì rút gọn gây hiểu nhầm, `"mã nguồn"` thay vì `"mã"`).
2. **Tiêu chuẩn văn viết tiếng Việt chuyên nghiệp**: Không dùng văn nói, khẩu ngữ hay từ lóng. Nhất quán `"Hãy..."` cho câu hướng dẫn và khôi phục lỗi (tránh `"Vui lòng..."`); tránh `"Soi"`, `"đẩy sang"`, `"nhảy tới"`, `"nhà Claude"`, `"mở mắt"`, `"30p"`, `"vd:"`, `"Đã chép"`.
3. **Giữ nguyên thuật ngữ tiếng Anh chuyên ngành khi dịch gây hiểu sai**: Giữ nguyên `Model`, `Prompt`, `Preset`, `Embedding`, `Negative Prompt`, `Pixel Art`, `Isometric`, `BYOK`, `WebRTC`, `RAG` thay vì dịch gượng (`Model nhúng`, `Bộ mẫu`, `Phóng nét`).
4. **Đúng ngữ pháp tiếng Việt tự nhiên**: Tránh đảo ngữ ngược (`"[Tag chân thực da]"` → `"[Tag kết cấu da chân thực]"`, `"Tắt tự động khi..."` → `"Tự động tắt khi..."`), tránh thiếu từ nối/chỉ định (`"mục từ thùng rác"` → `"mục này từ thùng rác"`), tránh bị động dịch máy (`"đã được di chuyển"` → `"đã chuyển sang địa chỉ khác"`), và tránh lặp từ thừa sau `"Đã ..."` (`xong`, `thành công`, `hoàn tất`).

### Fixed Bilingual UI Glossary (Bảng thuật ngữ cố định Anh–Việt)

Use 1 canonical term per UI concept across all new and edited keys:

| EN                                        | Canonical VI                                          | Usage                                                                                                                                                         |
| :---------------------------------------- | :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Conversation`                            | `Cuộc trò chuyện`                                     | Prefer over `Cuộc hội thoại`; use `Chat` for compact buttons                                                                                                  |
| `Message`                                 | `Tin nhắn`                                            | App-wide standard                                                                                                                                             |
| `Project`                                 | `Dự án`                                               | App-wide standard                                                                                                                                             |
| `Knowledge Base`                          | `Kho kiến thức`                                       | Avoid `cơ sở kiến thức` / `cơ sở tri thức`                                                                                                                    |
| `Document`                                | `Tài liệu`                                            | RAG & Google Docs items                                                                                                                                       |
| `File` / `Attachments`                    | `Tệp` / `Tệp đính kèm`                                | Avoid raw `file` in new Vietnamese copy                                                                                                                       |
| `Model`                                   | `Model`                                               | Keep verbatim (`model` mid-sentence); avoid `Mô hình`                                                                                                         |
| `Thinking` / `Reasoning`                  | `Suy luận`                                            | Reasoning level picker & stream state                                                                                                                         |
| `Context`                                 | `Ngữ cảnh`                                            | Context window & token usage                                                                                                                                  |
| `Web Search`                              | `Tìm kiếm web`                                        | Compact toolbar label: `Tìm web`                                                                                                                              |
| `Gem` / `Persona`                         | `Gem` / `Persona`                                     | Keep feature names verbatim                                                                                                                                   |
| `Prompt`                                  | `Prompt`                                              | Keep verbatim                                                                                                                                                 |
| `Image Studio` / `Gallery`                | `Image Studio` / `Thư viện`                           | Use `Thư viện` for gallery tab/heading                                                                                                                        |
| `Reference Image`                         | `Ảnh tham chiếu`                                      | Image Studio standard                                                                                                                                         |
| `Aspect Ratio` / `Resolution`             | `Tỷ lệ khung hình` / `Độ phân giải`                   | Compact label: `Tỷ lệ`                                                                                                                                        |
| `Story Bible` / `Outline` / `Scene Beats` | `Hồ sơ Truyện` / `Dàn ý` / `Phân cảnh`                | Novelcrafter Studio (`Chương` / `Hồi` for Chapter / Act)                                                                                                      |
| `Settings` / `Theme`                      | `Cài đặt` / `Giao diện`                               | Navigation & header standard                                                                                                                                  |
| `Delete` vs `Remove`                      | `Xóa` vs `Gỡ`                                         | `Xóa` = permanent delete; `Gỡ` = detach/unlink                                                                                                                |
| `Cancel`                                  | `Hủy`                                                 | Standard tone mark `Hủy` (avoid `Huỷ`)                                                                                                                        |
| `Copy` / `Retry`                          | `Sao chép` / `Thử lại`                                | Action & error recovery buttons                                                                                                                               |
| `Upload` / `Download`                     | `Tải lên` / `Tải xuống`                               | Files & images                                                                                                                                                |
| `Sign in` / `Sign out` / `Rank` / `Block` | `Đăng nhập` / `Đăng xuất` / `Hạng tài khoản` / `Khóa` | Auth & Admin (`Hạng` for compact modifiers like `Hạng Pro`, `nâng hạng tài khoản`; keep `Basic`/`Pro`/`Admin`; `Mở khóa` = `Unblock`, `Máy cục bộ` = `Local`) |
| `Upscale`                                 | `Nâng độ phân giải`                                   | Image Studio standard (ban coined word `Phóng nét`)                                                                                                           |
| `Opacity`                                 | `Độ mờ đục`                                           | Layer/graphic control (avoid `Độ rõ` / `Độ đục`)                                                                                                              |
| `Preset`                                  | `Preset`                                              | Keep capitalized in Prompt Studio (avoid `Bộ mẫu`, `bộ Preset`, `preset`)                                                                                     |
| `Codex entry` / `Tags`                    | `Thẻ Codex` / `Nhãn`                                  | Distinguish Codex entries from classification tags (avoid calling tags `thẻ`)                                                                                 |
| `Embedding`                               | `Embedding`                                           | Keep technical term verbatim (avoid `Model nhúng`)                                                                                                            |

## 2. Technical Writing Style (STE-Lite — VI & EN)

- **Scope & Non-Goals**: Applies to `docs/*.md`, `docs/plans/**/*.md`, `docs/memory/**/*.md`, and `docs/CHANGELOG.md`. Adapted from ASD-STE100 Issue 9 — NOT a 900-word English-only dictionary or 20-word Vietnamese cap. Never a `[BLOCKER]` in review/QA unless wording causes concrete technical risk.
- **Procedural vs. Descriptive**:
  - **Procedural** steps (`- [ ]`, runbooks): use numbered or checklist steps starting with 1 imperative verb (`Create`/`Tạo`, `Run`/`Chạy`), 1 action per step, conditions before actions.
  - **Descriptive** prose (goals, root causes, risks): 1 main idea per sentence, active voice naming the concrete actor (`code-freeze-guard.js blocks...`).
- **Consistency & Zero Fluff**: Reuse 1 canonical term per concept (`Code Freeze Guard`, `Plan Scope Guard`, `Independent Critic Pass`, `Fast-Track Mode`, `co-located test`, `Negative Probe`, `Wiring Probe`, `Server-Only`). Ban `"mượt mà"`, `"mạnh mẽ"`, `"toàn diện"`, `"tối ưu hóa tối đa"`, `"đột phá"`, `"seamlessly"`, `"robust"`, `"comprehensive"`, `"crucial"`, `"leverage"`, `"delve"`, `"streamline"`; cite concrete metrics/`[SRC]`/`[CMD]`.
- **Untouchables**: Preserve code blocks, paths, symbols, CLI commands, regexes, schemas, exact errors, governance tokens (`[PLAN_APPROVED]`, `[CHANGES_REQUESTED]`, `[AWAITING_CRITIC]`, `[BLOCKER]`, `[MAJOR]`, `[MINOR]`), and historical records verbatim.
- **Document Types**: Plans name exact files/symbols/checks; Changelogs lead with concrete verb + module; Lessons keep `Symptom`/`Root Cause`/`Fix`/`Prevention Rule` causal. `@reviewer`/`@qa` never fail for word-count nitpicks.
