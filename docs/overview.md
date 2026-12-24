# Giới Thiệu Tổng Quan Về Vikini

## 1. Vikini Là Gì?

Vikini là một nền tảng Web AI tiên tiến, cung cấp trải nghiệm làm việc và trò chuyện thông minh. Với mục tiêu mang đến một không gian làm việc tích hợp (Workspace-first layout), Vikini kết hợp sức mạnh của nhiều mô hình trí tuệ nhân tạo hàng đầu như Google Gemini, Anthropic Claude, và các mô hình thông qua OpenRouter để hỗ trợ người dùng xử lý văn bản, tệp tin, hình ảnh và âm thanh.

## 2. Các Tính Năng Nổi Bật

### 💬 Hệ Thống Chat & Trải Nghiệm Streaming

- **Real-time Streaming**: Trải nghiệm chat ổn định với hiệu ứng Typewriter, tự động cuộn (smart auto-scroll), rẽ nhánh hội thoại (Branching) và hiển thị tiến trình tư duy "Thinking" trực tiếp cho **15 chat models** (`Gemini 3.5 Flash-Lite`, `Gemini 4 Hydrogen`, `Gemini 4 Neon`, `Claude 5.5 Haiku/Sonnet`, 5 model `OpenUncensored`, `Mistral Uncensored 1.2` qua Venice AI, `Grok 4.7`, `GLM 5.2`, `GPT-OSS 120B` làm mặc định hệ thống, và `Strata Local`).
- **Định tuyến Thông minh & Đa Mô Hình**: Tích hợp **Gemini Decisions API** (`gemini-decision-1`) cho **Auto Model/Thinking Router** và Smart Web Search; hỗ trợ ghim model mặc định cá nhân (`profiles.default_model`), hộp thoại **So sánh & Bảng giá 15 models**, hiển thị chi tiết số lượng token sử dụng (Token Count Display), tự động đọc liên kết công khai Google Docs/Sheets/Slides (**Google Workspace Public Link Auto-Resolution**), và bảo mật tin nhắn bằng chuẩn mã hóa AES-256-GCM.
- **Voice Features**: Hỗ trợ nhập liệu bằng giọng nói (Speech-to-Text) kèm biểu đồ sóng âm và tính năng đọc phản hồi của AI (Text-to-Speech) tự động nhận diện ngôn ngữ.

### ✍️ Novelcrafter Studio & Prompt Studio

- **Không gian sáng tác tiểu thuyết (`/novelcrafter`)**: Tích hợp Story Bible (Codex nhân vật/thế giới tự động khớp biệt danh, tóm tắt chương lũy tiến `<story_so_far>`), trình soạn thảo bản thảo `contentEditable="plaintext-only"` có trang trí nội tuyến (gạch chân nhận xét, tô sáng thực thể Codex), lưu Snapshot so sánh từ (word-level diff), và xuất bản thảo `.md`/`.txt`.
- **Prompt Studio (`/novelcrafter/prompts`) & Quick Check**: Tùy chỉnh chỉ dẫn gốc và công tắc bật/tắt 11 nút ngữ cảnh cho toàn bộ 37 hành động AI, kèm thẻ xem trước nguồn ngữ cảnh động (`PromptSourceTooltip`) trên mọi nút AI và tính năng kiểm tra nhanh chất lượng/nhất quán chương qua Gemini Decisions API (`POST /api/novelcrafter/quick-check`).

### 📚 Projects & Knowledge Base (RAG)

- **Quản lý theo dự án**: Tổ chức các cuộc hội thoại và dữ liệu theo từng Project riêng biệt với giao diện tập trung.
- **Tương tác tài liệu**: Người dùng có thể tải lên các tài liệu để xây dựng kho kiến thức riêng (Knowledge Base). Hệ thống tự động phân mảnh (auto-chunking) và sử dụng vector embedding 3072 chiều (`gemini-embedding-2`) cùng **RAG Reranker** (`gemini-decision-1`) để AI trả lời chuẩn xác dựa trên ngữ cảnh tài liệu.

### 🎨 Image Studio & Gallery

- **AI Image Generation & Editing (Nano Banana 3)**: Công cụ tạo ảnh và chỉnh sửa ảnh theo kiến trúc Canvas-First chạy trên **Nano Banana 3** (`gemini-nano-banana-3`, Gemini Interactions API `v1beta`) cùng 2 model dự phòng (`gemini-nano-banana-2.1`, `gemini-3.1-flash-image`), hỗ trợ **6 chế độ** (`create`, `edit_mask`, `upscale` tới 8K, `svg_layering`, `layers`, `perception`), tối đa 14 ảnh tham chiếu, Google Search grounding, Gemini BYOK và AI cải thiện câu lệnh.
- **Gallery**: Thư viện quản lý tài sản ảnh raster, ảnh nền trong suốt (checkerboard), lớp tách RGBA, Perception map và Vector SVG với cuộn vô hạn (Infinite scroll), chế độ xem toàn màn hình (Image Lightbox), chuyển nhanh sang Studio, và so sánh hai ảnh (Image Compare).

### 🤖 Hệ Thống GEMs & Personas

- **GEMs**: Cho phép tạo và sử dụng các "Nhân vật AI" (GEMs) với hướng dẫn hệ thống (system instructions) riêng biệt và lịch sử phiên bản (`gem_versions`).
- **Personas**: Cá nhân hóa giọng điệu (tone), quy tắc trình bày và ngữ cảnh cá nhân của người dùng, chuyển đổi nhanh ngay trên khung chat.

### 📁 Quản Lý File Tiện Lợi

- Hỗ trợ tải lên và trích xuất nội dung từ nhiều định dạng tệp (PDF, tài liệu văn bản, hình ảnh, video, âm thanh). Giao diện xem trước nội tuyến (inline-first UX) và cơ chế dọn dẹp tự động (TTL 30 ngày) giúp tối ưu lưu trữ.

### ⚙️ Quản Trị Hệ Thống (Admin Dashboard)

- Cung cấp giao diện quản lý tập trung cho Admin: kiểm soát người dùng, phân quyền (Rank Limits), quản lý GEMs/Personas hệ thống, xem nhật ký kiểm toán (`Audit Logs`) và thống kê sử dụng.

## 3. Nền Tảng Công Nghệ

Vikini được xây dựng dựa trên một kiến trúc hiện đại, đảm bảo tính bảo mật, hiệu suất tối đa và khả năng dễ dàng mở rộng:

- **Core & Frontend**: Next.js 16 (App Router), TypeScript (strict), Tailwind CSS 4.
- **Giao Diện (UI/UX)**: Shadcn/UI, Radix UI, Framer Motion (xử lý animation), Lucide Icons. Thiết kế tuân theo hệ thống **Design System Vikini 3.0** với semantic tokens và 10 themes Dark/Light.
- **State Management**: Zustand (Client state), SWR (Server state).
- **Backend, Auth & Database**: NextAuth v5 (Google OAuth), Supabase (PostgreSQL + `pgvector`, Storage).
- **Cache & Rate Limit**: Upstash Redis.
- **AI Integration**: `@google/genai ^3.8.0` (`apiVersion: "v1beta"` — Gemini 3.5/4, Decisions API `gemini-decision-1`, Interactions API Nano Banana 3), kết hợp cấu trúc Provider hỗ trợ Anthropic Claude 5.5, OpenUncensored, OpenRouter, Groq và Local LLM (Strata Engine).

## 4. Trải Nghiệm Người Dùng (UX/UI) & Điểm Nhấn Thiết Kế

Vikini đặt trọng tâm vào việc xây dựng một giao diện **Minimal & Premium** (Tối giản & Cao cấp), ưu tiên không gian làm việc (Workspace-first) với các tiêu chuẩn thiết kế rõ ràng:

- **Design System Vikini 3.0**: Sử dụng Tailwind CSS 4 với kiến trúc Design Tokens (`--bg`, `--surface`, `--raised`, `--line`, `--text`, `--accent`), triển khai **5 họ theme** (`hoanghon` mặc định, `muc`, `reu`, `sen`, `than`) × Dark/Light (**10 themes**), được kiểm soát tự động bằng `scripts/vikini-design-lint.mjs`.
- **Micro-Interactions & Animations**: Tích hợp **Framer Motion** cho phản hồi UI dưới 300ms (hiệu ứng con trỏ khi AI gõ `Typing Cursor`, khối hiển thị tiến trình tư duy `Thinking` mở rộng, và hiệu ứng xuất hiện tin nhắn).
- **Thành Phần Giao Diện Chuẩn Xác**: Xây dựng dựa trên các component của **Shadcn/UI** và **Radix UI**, đảm bảo tính nhất quán. Các thành phần tương tác tuân thủ nguyên tắc Mobile First, hỗ trợ Focus Trap, điều hướng bằng bàn phím (ESC) và chuẩn Accessibility (ARIA).
- **Phản Hồi Trạng Thái Thông Minh**: Loại bỏ hoàn toàn các popup native (`alert`/`confirm`) của trình duyệt. Hệ thống sử dụng **Toast Notifications** cho các thông báo không gián đoạn và **ConfirmDialogHost** toàn cục cho các thao tác quan trọng (như xóa dữ liệu), tạo trải nghiệm liền mạch và an toàn.
- **Giao Diện Song Ngữ Đồng Bộ (Bilingual UI)**: Hệ thống dịch thuật an toàn kiểu (Type Safety), hỗ trợ chuyển đổi hoàn chỉnh toàn bộ giao diện và các thông báo lỗi giữa Tiếng Việt và Tiếng Anh mà không cần tải lại trang.

## 5. Bối Cảnh & Phạm Vi Sản Phẩm (Scale, Scope & Core Use Cases)

> Phần nội dung này được hợp nhất từ `context.md` nhằm tập trung hóa bức tranh sản phẩm tại một nguồn chân lý duy nhất.

### 5.1. Quy Mô & Bản Chất Hệ Thống (Scale and Scope)

- **Người Dùng (Users)**: Công cụ nội bộ chuyên biệt dành riêng cho nhóm 5–10 power users (internal team).
- **Bản Chất**: Không phải sản phẩm SaaS thương mại đại trà. Ưu tiên độ ổn định, tính chính xác và chất lượng phản hồi AI thay vì tối ưu hóa tải cho hàng nghìn người dùng đồng thời.
- **Ranh Giới Kiến Trúc**: Triết lý _Keep It Simple Monolith_. Với quy mô nhóm nhỏ, hệ thống kiên quyết không phân tán thành microservices hay Kubernetes mà duy trì kiến trúc Next.js monolithic tinh gọn, sạch sẽ.

### 5.2. Các Trường Hợp Sử Dụng Trọng Tâm (Core Use Cases)

- **Sáng Tạo & Viết Lách (Creative Writing)**: Viết tiểu thuyết, xây dựng dàn ý, phát triển nhân vật, brainstorming cốt truyện. Đòi hỏi cửa sổ ngữ cảnh cực lớn và hệ thống GEM tùy biến linh hoạt (đóng vai trò Editor / Co-author).
- **Nghiên Cứu & Phát Triển (R&D)**: Phân tích tài liệu kỹ thuật, tóm tắt tệp tải lên (PDF/Docx), đối chiếu dữ liệu. Đòi hỏi độ chính xác cao trong phân tích nội dung và mã hóa an toàn dữ liệu nội bộ.
- **Tư Vấn Chiến Thuật & Gaming**: Hướng dẫn chơi game, xây dựng cấu hình nhân vật (character builds) thông qua các System GEMs chuyên biệt.
