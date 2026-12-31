# Báo cáo Audit Mảng 6/10: Accessibility (WCAG 2.2 AA / EAA), Design Tokens & i18n

- **Ngày kiểm toán**: 2026-12-30
- **Phạm vi**: Kiến trúc A11y cho chat streaming (`ChatApp.tsx`, `ChatMessagesArea.tsx`, `ChatBubbleFooter.tsx`, `StreamingActivityBar.tsx`, `InputForm.tsx`, `NovelcrafterHistoryPane.tsx`), kéo thả `@dnd-kit` (`NovelcrafterLeftNavigator.tsx`, `NovelcrafterOutlineBoard.tsx`, `NovelcrafterOutlineDetailPanel.tsx`), bộ test tự động `tests/e2e/a11y.spec.ts`, hệ thống Design Tokens (`scripts/vikini-design-lint.mjs`), tính tinh khiết của `src/components/ui/`, và đối soát song ngữ `src/lib/utils/translations/{vi,en}.ts`.
- **Bộ chuẩn đối chiếu**: **W3C WCAG 2.2 Level AA**, **ISO/IEC 40500**, **EN 301 549**, **European Accessibility Act (EAA, có hiệu lực từ 28/06/2025)**, Vikini 3.0 Design Tokens, `.agents/rules/02-bilingual-writing.md`.
- **Tình trạng**: **`PASS (5/5 Closed)`** — **`0` P0** | **`0` Open P1** | **`0` Open P2** | **`0` Open P3** _(Đã vá 5/5 phát hiện; chờ kiểm thử thủ công NVDA/VoiceOver nếu cần chứng nhận EAA)_

---

## 1. Tóm tắt Đánh giá & Kết quả Cổng Tự động

| Hạng mục / Cổng tự động                          |   Kết quả   | Bằng chứng                                                                                                                                   |
| :----------------------------------------------- | :---------: | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `vikini-design` ESLint (`npm.cmd run lint`)      |  **PASS**   | `0` vi phạm màu palette thô, token cũ/`--border`, class shadcn chết, `px` font-size hay `uppercase`.                                         |
| Đối soát từ điển `vi.ts` vs `en.ts`              |  **PASS**   | Khớp chính xác **`3,219 / 3,219`** keys (`0` thiếu, `0` trùng lặp, `0` ternary `language === "vi" ? ... : ...` trong UI).                    |
| `tests/e2e/a11y.spec.ts` (live Chrome + axe)     |  **PASS**   | Quét `14` routes × `2` viewports với `BLOCKING_RULES` (`NAME_RULES` + `color-contrast`, `heading-order`, `region`, `aria-valid-attr-value`). |
| Kiểm thử thủ công Screen Reader (NVDA/VoiceOver) | **PENDING** | Chưa hoàn tất ma trận kiểm thử screen reader thật cho luồng streaming; phát hiện **D6-F01** qua mã nguồn.                                    |

---

## 2. Danh sách Phát hiện Chi tiết (Findings)

| ID         |  Mức   | Chuẩn                                      | Vị trí (`file:line`)                                                                                                                                                                                                             | Phát hiện & Bằng chứng                                                                                                                                                                                                                                                                                                                                                                 | Khuyến nghị khắc phục                                                                                                                                                                           | SLA  | Trạng thái |
| :--------- | :----: | :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--: | :--------: |
| **D6-F01** | **P1** | WCAG `4.1.3` / Streaming 3-Region A11y     | `ChatApp.tsx`, `ChatMessagesArea.tsx`, `ChatBubble.tsx:332`, `StreamingActivityBar.tsx`, `ChatStreamStatusAnnouncer.tsx`, `NovelcrafterHistoryPane.tsx`, `NovelcrafterStreamAnnouncer.tsx`                                       | Đã tách kiến trúc 3 vùng chống "Screen Reader Scream": (1) completed log dùng `role="log" aria-live="off"`; (2) active streaming bubble/card nằm **ngoài** `role="log"` với `aria-busy="true"` và gỡ nested `role="status"` khỏi `StreamingActivityBar` và `ChatBubble` khi streaming; (3) `sr-only` milestone announcer báo mốc rời rạc song ngữ (`streamStatus` / `lastRunOutcome`). | Đã kiểm chứng qua unit tests (`ChatStreamStatusAnnouncer.test.tsx`, `NovelcrafterStreamAnnouncer.test.tsx`, `ChatMessagesArea.test.tsx`, `NovelcrafterHistoryPane.test.tsx`) và live DOM probe. | 30d  | **Closed** |
| **D6-F02** | **P1** | WCAG 2.2 `2.5.7` & `2.5.8`                 | `dndAccessibility.ts`, `NovelcrafterLeftNavigator.tsx`, `NovelcrafterOutlineBoard.tsx`, `NovelcrafterOutlineDetailPanel.tsx`                                                                                                     | Đã bổ sung nút single-pointer _Move Up / Move Down_ (`disabled` tại biên, ngoài card `<button>` ở Outline Board để tránh `nested-interactive`, `aria-label` dùng `{number}`), cấu hình `@dnd-kit` `accessibility` song ngữ qua `dndAccessibility.ts`, và nâng toàn bộ drag handle (Act/Chapter/Beat) lên `h-6 w-6` (`24×24px`).                                                        | Đã kiểm chứng qua 3 test suite và Visual QA `1440×900` / `375×812`.                                                                                                                             | 30d  | **Closed** |
| **D6-F03** | **P2** | WCAG `1.4.3`, `2.1.1`, `1.3.1`             | `tests/e2e/a11y.spec.ts`, `tests/e2e/helpers/mock-projects.ts`                                                                                                                                                                   | Đã mở rộng `ROUTES` từ `7 -> 14` route (ghi nhận redirect `/features/chat -> /`, `/admin -> /auth/signin`), seed dữ liệu `proj-e2e-123` + `/knowledge` trong `mock-projects.ts`, và nâng `color-contrast`, `heading-order`, `region`, `aria-valid-attr-value` thành `BLOCKING_RULES`.                                                                                                  | `0` blocking axe violations qua live Chrome scan.                                                                                                                                               | 60d  | **Closed** |
| **D6-F04** | **P2** | WCAG `2.4.3` (Focus Order)                 | `src/app/features/chat/components/ComposerSubmitButton.tsx`, `src/app/features/chat/components/ChatControls.tsx`                                                                                                                 | Đã gắn `data-chat-stop-button` trên `ComposerSubmitButton` khi streaming và thêm focus handoff trong `ChatControls` (chuyển focus sang nút Stop khi controls hiển thị & enabled, fallback `#main-content` khi abort sớm hoặc mobile ẩn, hủy `cancelAnimationFrame` khi unmount).                                                                                                       | Đã kiểm chứng qua `ComposerSubmitButton.test.tsx` và `ChatControls.test.tsx`.                                                                                                                   | 60d  | **Closed** |
| **D6-F05** | **P3** | Bilingual i18n (`02-bilingual-writing.md`) | `src/app/features/chat/components/ComposerOptionsSheet.tsx:297`, `src/app/features/chat/components/FilePreviewCard.tsx:171`, `src/app/features/chat/components/ImageGenPreview.tsx:191`, `src/lib/utils/translations/{vi,en}.ts` | Đã đưa cả `3` chuỗi cứng vào `vi.ts`/`en.ts` (`composerModelLabel`, `fileStatusGeminiReady`, `imageEnhancerMagic`) và kiểm thử qua `ComposerOptionsSheet.test.tsx`, `FilePreviewCard.test.tsx`, `ImageGenPreview.test.tsx`.                                                                                                                                                            | `0` chuỗi cứng còn sót.                                                                                                                                                                         | 180d | **Closed** |

---

## 3. Phân tích Chuyên sâu & Kịch bản Rủi ro

- **Vì sao `axe-core` không đủ cho chuẩn EAA (28/06/2025)**: Công cụ quét DOM tĩnh chỉ bắt khoảng `30–40%` lỗi WCAG thực tế và không phát hiện được lỗi đọc lặp token thời gian thực (**D6-F01**) hay thao tác kéo thả thiếu single-pointer (**D6-F02**).
- **Kịch bản người dùng bàn phím / screen reader**: Khi stream câu trả lời dài 500 từ trong Chat hoặc Novelcrafter History, việc cập nhật bên trong `role="log" aria-live="polite"` liên tục gây nhiễu thính giác nghiêm trọng và làm gián đoạn việc đọc lại tin nhắn cũ phía trên (vi phạm nguyên tắc _Non-Interference_ của WCAG).

---

## 4. Các Điểm Đạt Chuẩn (Verified Clean Controls)

- **Đồng bộ từ điển song ngữ**: `3,199` keys trong `vi.ts` khớp 1:1 với `3,199` keys trong `en.ts`; `0` missing/duplicate keys và `0` ternary ngôn ngữ trực tiếp trong `src/app/` và `src/components/`.
- **Không dùng popup gốc trình duyệt**: `0` lời gọi `window.alert()` / `window.confirm()` trong `src/`; toàn bộ đi qua `useConfirmStore` / `confirm()`.
- **Tinh khiết tầng UI primitive**: `src/components/ui/` có `0` import từ `@/lib/features`, `@/lib/core` hoặc `@/lib/store`.
- **Ổn định focus khi bấm Stop**: `ComposerSubmitButton.tsx:66-76` giữ nguyên node `<button type="submit">` khi chuyển trạng thái Send ↔ Stop kèm `onMouseDown={(e) => e.preventDefault()}`.
- **Hệ thống Design Tokens**: Cổng `vikini-design` trong `npm.cmd run lint` xác nhận sạch hoàn toàn các lỗi token/typography cũ.

---

## 5. Lộ trình Khắc phục Ưu tiên & Kiểm chứng Đóng lỗi (Closed-Loop Retest)

1. **Immediate (P0, 3–14d)**: Không có phát hiện `P0`.
2. **Short-term (P1, 30d)**:
   - Vá **D6-F01** (tách 3 vùng A11y cho Chat và Novelcrafter History) và **D6-F02** (thêm Move Up/Down, lời nhắc tiếng Việt, nâng drag handle lên `>= 24×24px`).
   - Retest thủ công bằng **NVDA** (Windows) / **VoiceOver** (macOS/iOS), zoom `400%` (WCAG `1.4.10 Reflow`) và duyệt `100%` bằng bàn phím.
3. **Next Release (P2, 60d)**:
   - Nâng cấp `tests/e2e/a11y.spec.ts` (**D6-F03**) và sửa quản lý focus khi bấm Regenerate (**D6-F04**).
4. **Backlog (P3, 180d)**:
   - Quốc tế hóa `3` chuỗi cứng (**D6-F05**).
