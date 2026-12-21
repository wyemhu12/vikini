# Implementation Plan: Kiểm duyệt & Biên tập Tiếng Việt — Đợt 1 (`vi.ts` & `templates.ts`)

- **Status**: Completed
- **Date**: 2026-12-21
- **Risk Tier**: Tier 1 — Standard Copy & Localization Refactor

---

## Mục tiêu

Loại bỏ toàn bộ các đoạn dịch word-by-word, sai thuật ngữ chuyên môn, vi phạm bảng thuật ngữ cố định (`.agents/rules/02-bilingual-writing.md`), câu bị động tiếng Anh, Title Case kiểu Anh, từ `"Vui lòng"` máy móc, đuôi `"thành công"` thừa và số nhiều `-s` tiếng Anh trong `src/lib/utils/translations/vi.ts` và `src/lib/features/image-gen/templates.ts`. Đồng thời cập nhật các unit test UI bị ảnh hưởng do đổi câu chữ (Loại C) và đảm bảo `npm run verify` pass 100%.

### Ngoài phạm vi Đợt 1 (dành cho Đợt 2 & Đợt 3)

- Không sửa `src/lib/features/chat/legacyNotice.ts`.
- Không sửa `src/app/api/chat-stream/streaming/post-processing.ts`, `src/lib/utils/download.ts`, `src/app/layout.tsx`, `SourceLinks.tsx`, `useConversationBranching.ts`.
- Không thêm test glossary mới vào `src/lib/utils/translations/index.test.ts`.
- Không thêm, xóa hoặc đổi tên key trong `vi.ts` / `en.ts`. Giữ nguyên toàn bộ biến nội suy (`{count}`, `{model}`, `{{limit}}`, `{{requested}}`, ...).

## Phạm vi file thay đổi

- [MODIFY] `src/lib/utils/translations/vi.ts`
- [MODIFY] `src/lib/features/image-gen/templates.ts`
- [MODIFY] `docs/CHANGELOG.md`
- [MODIFY] `src/app/features/chat/components/AssistantBubbleHeader.test.tsx`
- [MODIFY] `src/app/features/chat/components/ChatModalsSection.test.tsx`
- [MODIFY] `src/app/features/chat/components/VoiceButton.test.tsx`
- [MODIFY] `src/app/features/gems/components/GemList.test.tsx`
- [MODIFY] `src/app/features/gems/components/GemManager.test.tsx`
- [MODIFY] `src/app/features/gems/components/GemQuickSwitch.test.tsx`
- [MODIFY] `src/app/features/layout/components/GlobalCommandPalette.test.tsx`
- [MODIFY] `src/app/features/layout/utils/navigationCommands.test.ts`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterAiComposer.test.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterAiSettingsWorkspace.test.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterInheritanceTable.test.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.test.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx`
- [MODIFY] `src/app/features/personas/components/PersonaManager.test.tsx`
- [MODIFY] `src/app/features/sidebar/components/AppRail.test.tsx`
- [MODIFY] `src/app/features/sidebar/components/Sidebar.test.tsx`
- [MODIFY] `src/components/ui/error-boundary.test.tsx`

## Các bước thực hiện

- [x] Rà soát toàn bộ 3.188 dòng `src/lib/utils/translations/vi.ts` đối chiếu `en.ts` và `templates.ts`.
- [ ] Biên tập chuẩn hóa toàn bộ key Nhóm A–F trong `src/lib/utils/translations/vi.ts`.
- [ ] Biên tập 3 mô tả tiếng Việt trong `src/lib/features/image-gen/templates.ts`.
- [ ] Chạy test và cập nhật literal string trong các unit test bị ảnh hưởng (Loại C).
- [ ] Chạy `npm run verify` và cập nhật `docs/CHANGELOG.md`.

[PLAN_APPROVED]
