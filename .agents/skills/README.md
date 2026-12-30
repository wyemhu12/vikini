# Vikini Agent Skills Catalog (`.agents/skills/`)

Thư mục `.agents/skills/` chứa toàn bộ các bản hướng dẫn kỹ năng chuyên sâu (Domain Skills) được đóng gói sẵn để các AI coding agents nạp vào ngữ cảnh làm việc khi thực hiện các tác vụ kỹ thuật cụ thể trong dự án **Vikini**.

---

## 1. Phân Loại Danh Mục Kỹ Năng

Hệ thống kỹ năng được chia thành 3 phân nhóm chức năng rõ ràng:

### A. Nhóm Core Vikini Backend & Fullstack

Các kỹ năng phục vụ trực tiếp kiến trúc cốt lõi của Vikini (Next.js 16, Supabase, AI Streaming, API Routes):

- [streaming-patterns](./streaming-patterns/SKILL.md): Chuẩn giao tiếp SSE Stream, xử lý events (`token`, `meta`, `thinking`, `done`, `error`), cơ chế hủy stream (AbortSignal listener), và partial persistence.
- [database-migration](./database-migration/SKILL.md): Quy trình di chuyển cơ sở dữ liệu Supabase, kiểm tra RLS (Row Level Security), cascade constraints và indexes hiệu năng cao.
- [api-patterns](./api-patterns/SKILL.md): Cấu trúc API Route chuẩn mực (Validate ➔ Execute ➔ Respond), xử lý lỗi với `AppError`, xác thực qua `await auth()` + `UnauthorizedError` (hoặc `requireUser()` tại `/api/conversations/**`, `/api/files/**`, `/api/messages/**`, `/api/user-templates/**`).
- [add-feature](./add-feature/SKILL.md): Quy trình thêm tính năng mới tuần tự theo đúng ranh giới kiến trúc.
- [add-model](./add-model/SKILL.md): Quy trình thêm mô hình AI mới vào registry và cấu hình provider.
- [add-translation](./add-translation/SKILL.md): Hướng dẫn bổ sung khóa dịch song ngữ an toàn kiểu (Type-safe i18n).

### B. Nhóm Frontend Taste & Motion Polish

Các kỹ năng nâng tầm trải nghiệm thị giác và vi tương tác:

- [animation-vocabulary](./animation-vocabulary/SKILL.md): Từ điển chuyển động (`<= 3 KB`, Progressive Disclosure với `references/glossary.md`).
- [emil-design-eng](./emil-design-eng/SKILL.md): Triết lý vi tương tác tinh tế, animation craft-grade (`<= 4 KB`, Progressive Disclosure với 4 file `references/*.md`).
- [review-animations](./review-animations/SKILL.md): Quy trình rà soát và tối ưu hóa hiệu năng render animation.

### C. Nhóm Vikini Workflow Skills

Các kỹ năng quy trình điều tra kiến trúc (read-only), gỡ lỗi hệ thống, kiểm toán chất lượng và rút gọn mã nguồn (behavior-preserving):

- [vikini-investigate](./vikini-investigate/SKILL.md): 4 chế độ điều tra read-only (`/how`, `/why`, `/recall`, `/blast-radius`) trước khi sửa các module dùng chung.
- [vikini-simplify](./vikini-simplify/SKILL.md): Quy trình rút gọn code, xóa dead code và làm phẳng luồng điều khiển mà không thay đổi hành vi runtime.
- [vikini-debug](./vikini-debug/SKILL.md): Quy trình gỡ lỗi hệ thống 5 pha (`/debug`, kèm 3-Strike Circuit Breaker) và giao thức hậu kiểm 5 bước sau khi sửa lỗi (`/post-fix`).
- [vikini-audit](./vikini-audit/SKILL.md): Quy trình kiểm toán đa tầng (`<= 4 KB`, Progressive Disclosure với 4 file `references/*.md`): Mode A tập trung (`/audit`: 0 `any`, tokens, song ngữ, `AF-05..AF-07`) và Mode B đầy đủ 10 miền 2026 (`CVSS v4.0 + EPSS/KEV`).

---

## 2. Bảng Chỉ Dẫn Định Tuyến Kỹ Năng (Task-to-Skill Routing)

Thứ tự ưu tiên: **Vikini-First, Superpowers-Complementary** (xem [.agents/rules/01-workflow.md](../rules/01-workflow.md)). Trước khi viết mã nguồn, agent BẮT BUỘC tra cứu bảng dưới đây và nạp tài liệu kỹ năng tương ứng:

| Miền Nghiệp Vụ Cần Thao Tác                                      | Kỹ Năng Bắt Buộc Phải Đọc                                                   | Quy Chuẩn Ràng Buộc                                                                                            |
| :--------------------------------------------------------------- | :-------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| **Chat & AI Streaming**                                          | [.agents/skills/streaming-patterns/SKILL.md](./streaming-patterns/SKILL.md) | Bắt buộc hỗ trợ thinking block, abort listener và partial saving.                                              |
| **Database, Schema, RLS**                                        | [.agents/skills/database-migration/SKILL.md](./database-migration/SKILL.md) | Bắt buộc bật RLS cho 100% bảng mới; cascade foreign keys.                                                      |
| **API Route & Backend Helper**                                   | [.agents/skills/api-patterns/SKILL.md](./api-patterns/SKILL.md)             | Dùng `await auth()` + `UnauthorizedError` (hoặc `requireUser()`), validate Zod schema trước khi execute.       |
| **Thêm Tính Năng Mới**                                           | [.agents/skills/add-feature/SKILL.md](./add-feature/SKILL.md)               | Tuân thủ ranh giới layer: `src/app/` mỏng, logic tại `src/lib/features/`.                                      |
| **Tích Hợp AI Model Mới**                                        | [.agents/skills/add-model/SKILL.md](./add-model/SKILL.md)                   | Xác minh SDK năm 2026, cập nhật registry và types.                                                             |
| **Văn Bản UI / Thêm Khóa Dịch**                                  | [.agents/skills/add-translation/SKILL.md](./add-translation/SKILL.md)       | Đồng bộ cả `vi.ts` và `en.ts` theo [.agents/rules/02-bilingual-writing.md](../rules/02-bilingual-writing.md).  |
| **Gỡ Lỗi Phức Tạp & Ghi Nhận Bài Học (`/debug`, `/post-fix`)**   | [.agents/skills/vikini-debug/SKILL.md](./vikini-debug/SKILL.md)             | Tra cứu `docs/memory/INDEX.md` trước; ghi bài học kèm `status: active` vào `docs/memory/episodes/<domain>.md`. |
| **Kiểm Toán Chất Lượng & Toàn Diện 10 Miền 2026 (`/audit`)**     | [.agents/skills/vikini-audit/SKILL.md](./vikini-audit/SKILL.md)             | Mode A (`npm run verify` kèm `verify-security-guards.mjs`) & Mode B (`references/01..04*.md`).                 |
| **Câu Hỏi Kiến Trúc / Lịch Sử / Khôi Phục Ngữ Cảnh**             | [.agents/skills/vikini-investigate/SKILL.md](./vikini-investigate/SKILL.md) | Read-only tuyệt đối (`/how`, `/why`, `/recall`), có dẫn chứng `[SRC]`/`[CMD]`.                                 |
| **Sửa Module Dùng Chung (`src/lib/core/`, `src/lib/features/`)** | [.agents/skills/vikini-investigate/SKILL.md](./vikini-investigate/SKILL.md) | Chạy `/blast-radius` lập bảng callers và co-located tests bị ảnh hưởng.                                        |
| **Rút Gọn / Dọn Dead Code**                                      | [.agents/skills/vikini-simplify/SKILL.md](./vikini-simplify/SKILL.md)       | Giữ nguyên hành vi runtime; chứng minh 0 tham chiếu bằng `git grep`.                                           |
| **Chỉnh Sửa Giao Diện & Animation**                              | [.agents/skills/emil-design-eng/SKILL.md](./emil-design-eng/SKILL.md)       | Tuân thủ [src/components/AGENTS.md](../../src/components/AGENTS.md) và hệ thống Design Tokens.                 |
