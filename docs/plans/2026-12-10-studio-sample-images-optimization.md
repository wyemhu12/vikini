# Implementation Plan: Image Studio Sample & Style Images Optimization

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini-4-argon])
- **Date**: 2026-12-10
- **Status**: Completed
- **Revision**: 2
- **Plan File**: `docs/plans/2026-12-10-studio-sample-images-optimization.md`

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

1. Chuyển đổi và thu nhỏ toàn bộ 18 ảnh mẫu trong `public/templates/` (`14.81 MB`, bản chất là JPEG baseline 1024×1024 đặt đuôi `.png`) sang định dạng `.webp` kích thước `512×384` (`fit: "cover"`, `position: "centre"`, WebP `quality: 80`, `effort: 6`), hạ tổng dung lượng 18 file xuống `<= 1.0 MB` (6 ảnh mặc định hiển thị ngay từ `5.16 MB` xuống `<= 300 KB`), sau đó xóa 18 file `.png` cũ.
2. Chuyển đổi và thu nhỏ toàn bộ 18 ảnh phong cách trong `public/styles/` (`16.43 MB`, 1024×1024 JPEG baseline đặt đuôi `.png`) sang định dạng `.webp` kích thước `192×192` (`fit: "cover"`, `position: "centre"`, WebP `quality: 75`, `effort: 6`), hạ tổng dung lượng xuống `<= 350 KB`, sau đó xóa 18 file `.png` cũ.
3. Nén tại chỗ `public/assets/providers/gemini.png` (`1.04 MB` RGBA PNG) xuống `128×128` (`fit: "inside"`, `withoutEnlargement: true`, lossless RGBA PNG `compressionLevel: 9`, `adaptiveFiltering: true`, mục tiêu `< 30 KB`), giữ nguyên đường dẫn `public/assets/providers/gemini.png` để blast-radius bằng `0`.
4. Nâng cấp cách hiển thị ảnh xem trước trong `StudioStage.tsx`, `StyleSelector.tsx`, và `TemplateModal.tsx` bằng component tái sử dụng `StudioPreviewImage.tsx`:
   - Khai báo tường minh `width`, `height`, `decoding="async"`, phân tầng ưu tiên tải (`loading="eager"` + `fetchPriority="high"` cho 6 thẻ template phía trên màn hình và ảnh trong `TemplateModal`; `loading="lazy"` + `fetchPriority="low"` cho 18 ô style trong thanh Inspector bên phải).
   - Thay nền tối `bg-(--bg)` bằng khung giữ chỗ `<Skeleton>` (`src/components/ui/skeleton.tsx`) kết hợp `bg-(--surface)` theo token Vikini 3.0 để loại bỏ hiện tượng nháy đen khi mạng chậm hoặc chuyển template, xử lý an toàn trường hợp ảnh đã nằm sẵn trong bộ nhớ đệm trình duyệt (`img.complete && img.naturalWidth > 0`) và trạng thái lỗi tải ảnh (`onError`).
5. Bổ sung header `Cache-Control: public, max-age=604800, stale-while-revalidate=2592000` trong `next.config.ts` cho hai đường dẫn tĩnh `/templates/:path*` và `/styles/:path*` mà không ghi đè 8 security headers đang áp dụng trên `/:path*`.

#### Out of Scope (What We're NOT Doing)

- Không chuyển sang `next/image` cho ảnh tĩnh đã tiền tối ưu trong `public/templates/` và `public/styles/` (lý do kiến trúc và bằng chứng từ tài liệu Next.js 16 trình bày tại Mục 3 & Mục 6).
- Không thay đổi ảnh người dùng tạo ra từ Gemini API (`activeImage.url`, `StudioFilmstrip`, `Gallery`, `MaskCanvasOverlay`, `SplitCompareSlider`, `LayerStackPanel`) hay thay đổi pipeline tạo/sửa ảnh backend.
- Không đổi định dạng hay xóa các icon provider khác ngoài `public/assets/providers/gemini.png`, và không sửa `ModelAvatar.tsx` (đang dùng inline SVG tại `src/app/features/chat/components/ModelAvatar.tsx:10-36`).
- Không thay đổi nội dung prompt, số lượng 18 template, số lượng 19 lựa chọn style (`none` + 18 style), hay chuỗi dịch thuật VI/EN (`src/lib/utils/translations/`).
- Không giữ lại script chuyển đổi dùng một lần trong `scripts/` của repo (chạy qua script tạm trong thư mục `scratch/` ngoài git để tránh để lại dead code).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Đã Đọc Trong Phiên

- `.agents/rules/00-core.md`, `.agents/rules/01-coding.md`, `.agents/rules/02-quality.md`, `.agents/rules/03-ui.md`, `.agents/rules/05-plan-review.md`, `.agents/rules/06-writing-style.md`
- `.agents/agents/reviewer/evidence-bar.md`
- `docs/features.md:164-187` (Image Studio §2.5), `docs/architecture.md:64-101`, `docs/CHANGELOG.md:1-30`, `docs/lessons-learned.md:42-120`, `docs/plans/README.md`
- `node_modules/next/dist/docs/01-app/03-api-reference/02-components/image.md:266-295,768-773`
- `node_modules/next/dist/shared/lib/get-img-props.d.ts:15-33`
- `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/headers.md:43-74,395-400`
- `node_modules/@types/react/index.d.ts:3128-3146`
- `node_modules/sharp/package.json:1-15`

#### Bảng Skills Loaded & Applied

| Skill (`SKILL.md` đã đọc bằng `read_file`)  | Đường Dẫn                                    | Quyết Định Kỹ Thuật Chịu Ảnh Hưởng                                                                                                                                                                                                                                                                                                                                                                                                                             |
| :------------------------------------------ | :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vikini-investigate`                        | `.agents/skills/vikini-investigate/SKILL.md` | Thực hiện phân tích blast-radius 3 tầng cho `IMAGE_TEMPLATES` (`src/lib/features/image-gen/templates.ts:21`), `STYLE_THUMBNAILS` (`src/app/features/image-gen/components/StyleSelector.tsx:14-33`), và `public/assets/providers/gemini.png` (`src/app/features/chat/components/ModelAvatar.tsx:10-36` dùng inline SVG nên giữ nguyên tên `.png` cho `gemini.png` đạt blast-radius bằng `0`).                                                                   |
| `emil-design-eng`                           | `.agents/skills/emil-design-eng/SKILL.md`    | Chỉ chuyển động `opacity` và `transform` bằng GPU (`transition-[opacity,transform] duration-200 ease-out`, thời lượng `<= 200ms`, cấm `transition-all`); không dùng `scale(0)`; giữ chuyển đổi `opacity` thân thiện với `prefers-reduced-motion`.                                                                                                                                                                                                              |
| UI & Design System Rules (`03-ui.md`)       | `.agents/rules/03-ui.md`                     | Tái sử dụng primitive `<Skeleton>` (`src/components/ui/skeleton.tsx:13-21`) đặt trên nền `bg-(--surface)` thay cho `bg-(--bg)`; chỉ dùng semantic token Vikini 3.0 vượt qua `eslint.config.mjs:126-143`; bắt buộc Visual QA qua `scripts/visual-qa-runner.mjs` (Desktop `1440×900` & Mobile `375×812` × Dark/Light).                                                                                                                                           |
| Coding & Testing Standards (`01-coding.md`) | `.agents/rules/01-coding.md`                 | Không dùng `any` hay hardcoded dimension; tách hằng số `TEMPLATE_PREVIEW_DIMENSIONS` & `STYLE_THUMBNAIL_DIMENSIONS`; bổ sung co-located tests (`templates.test.ts`, `StudioPreviewImage.test.tsx`, `StudioStage.test.tsx`, `StyleSelector.test.tsx`, `TemplateModal.test.tsx`); giữ kích thước file trong ngưỡng `<= 450` dòng (`StudioStage.tsx` ~412 dòng, `StyleSelector.tsx` ~152 dòng, `TemplateModal.tsx` ~185 dòng, `StudioPreviewImage.tsx` ~75 dòng). |

---

### 3. Assumptions & Cross-Task Dependencies

#### Assumptions (Có Dẫn Chứng `[SRC]`)

1. **Nguyên nhân gốc gây tải chậm**:
   - Toàn bộ 18 ảnh `public/templates/*.png` (`src/lib/features/image-gen/templates.ts:32-255`) và 18 ảnh `public/styles/*.png` (`src/app/features/image-gen/components/StyleSelector.tsx:15-32`) có dung lượng rất lớn (`14.81 MB` và `16.43 MB`) vì chứa dữ liệu ảnh 1024×1024 chưa thu nhỏ và chưa nén WebP.
   - `src/app/features/image-gen/components/StudioStage.tsx:126-132` gán `loading="lazy"` cho cả 6 ảnh template nằm ngay phía trên màn hình (above-the-fold) trên nền đen `bg-(--bg)` mà không có `width`/`height` hay `<Skeleton>`, làm trình duyệt trì hoãn tải ảnh và lộ nền tối trước khi giải mã xong.
   - `src/app/features/image-gen/components/StyleSelector.tsx:103-109` không có `width`/`height`, không có `decoding="async"`, không có `fetchPriority="low"`, và không có placeholder chờ tải.
   - `src/app/features/image-gen/components/TemplateModal.tsx:113-118` dùng `template.previewUrl` từ `IMAGE_TEMPLATES` nhưng không có `width`/`height` hay placeholder surface.
2. **Quyết định kiến trúc: Dùng `<img>` thuần + WebP tiền tối ưu thay cho `next/image`**:
   - `[SRC] next.config.ts:12` bật `images.formats: ["image/avif", "image/webp"]`.
   - `[SRC] node_modules/next/dist/docs/01-app/03-api-reference/02-components/image.md:771` xác nhận: mã hóa AVIF tốn thời gian lâu hơn 50% so với WebP nên lần yêu cầu đầu tiên qua `/_next/image` sẽ chậm hơn; ngoài ra gọi qua `/_next/image` bỏ qua trực tiếp header `Cache-Control` cấu hình trên `/templates/:path*` và `/styles/:path*` và tiêu tốn quota Image Optimization trên Vercel.
   - `[SRC] node_modules/next/dist/docs/01-app/03-api-reference/02-components/image.md:284-295` và `node_modules/next/dist/shared/lib/get-img-props.d.ts:24-28` xác nhận: prop `priority` đã bị deprecated trong Next.js 16 (thay bằng `preload`), đồng thời Next.js 16 khuyến cáo **không dùng `preload`** khi lưới có nhiều ảnh cạnh tranh LCP mà nên dùng `loading="eager"` hoặc `fetchPriority="high"`.
   - `[SRC] node_modules/@types/react/index.d.ts:3128-3146` xác nhận React 19 (`@types/react 19.2.9`) hỗ trợ native `fetchPriority?: "high" | "low" | "auto"`, `decoding?: "async" | "auto" | "sync"`, `loading?: "eager" | "lazy"`, `width`, `height` trên `<img>`.
   - Kết luận: Ảnh mẫu và ảnh style đã được nén tĩnh đúng kích thước 2× DPR (`512×384` ~20–35 KB; `192×192` ~5–10 KB), phục vụ trực tiếp từ Static CDN Edge qua `<img>` đạt TTFB thấp nhất, không tốn CPU server giải mã lại, hưởng trọn `Cache-Control` mới trên `/templates/:path*` và `/styles/:path*`, và không cần mock `next/image` trong Vitest.
3. **Cơ chế ghép `headers()` trong Next.js 16**:
   - `[SRC] node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/headers.md:43-74` xác nhận: `headers()` áp dụng trước cả file trong `public/`, và khi nhiều quy tắc khớp cùng đường dẫn thì header nào trùng key mới bị quy tắc sau ghi đè; các key khác (8 security headers trên `/:path*` tại `next.config.ts:43-86`) vẫn được giữ nguyên.
   - `[SRC] node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/headers.md:397` xác nhận: `immutable` chỉ dành cho asset có hash nội dung trong tên file. Vì tên file trong `public/templates/` và `public/styles/` không có hash, chọn `public, max-age=604800, stale-while-revalidate=2592000` (7 ngày fresh + 30 ngày SWR) để tránh kẹt cache 1 năm nếu sau này thay đổi ảnh cùng tên.
4. **Thư viện `sharp` đã cài sẵn**:
   - `[SRC] package.json:125` và `node_modules/sharp/package.json:4` xác nhận `sharp` phiên bản `0.35.5` có sẵn trong `node_modules` (không cần thay đổi `package.json`).
5. **Blast-Radius & Caller Map**:

| Target Symbol / Asset                                                             | Caller (`file:line`)                                                            | Tầng | Cách Tham Chiếu         | Compatible Sau Thay Đổi?                                                                                       |
| :-------------------------------------------------------------------------------- | :------------------------------------------------------------------------------ | :--: | :---------------------- | :------------------------------------------------------------------------------------------------------------- |
| `IMAGE_TEMPLATES` (`src/lib/features/image-gen/templates.ts:21`)                  | `src/app/features/image-gen/components/StudioStage.tsx:18,119-143`              |  1   | static import           | Yes — dùng `previewUrl` (`.webp`) qua `StudioPreviewImage`                                                     |
| `ImageTemplate` (`src/lib/features/image-gen/templates.ts:4`)                     | `src/app/features/image-gen/components/TemplateModal.tsx:17,114`                |  1   | type import             | Yes — dùng `template.previewUrl` (`.webp`) qua `StudioPreviewImage`, bổ sung test tại `TemplateModal.test.tsx` |
| `ImageTemplate` (`src/lib/features/image-gen/templates.ts:4`)                     | `src/app/features/image-gen/components/TemplateModal.test.tsx:32-84`            |  1   | type import             | Yes — cập nhật test xác minh `<img>`/`<Skeleton>` và chuyển `template` A → B                                   |
| `ImageTemplate` (`src/lib/features/image-gen/templates.ts:4`)                     | `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:7,64,200-220` |  1   | type import             | Yes — không phụ thuộc đuôi file ảnh                                                                            |
| `IMAGE_TEMPLATES` (`src/lib/features/image-gen/templates.ts:21`)                  | `src/lib/features/image-gen/templates.test.ts:2`                                |  1   | static import           | Yes — cập nhật test khẳng định `.webp` & file trên đĩa                                                         |
| `STYLE_THUMBNAILS` (`src/app/features/image-gen/components/StyleSelector.tsx:14`) | `src/app/features/image-gen/components/StudioInspector.tsx:28,374`              |  2   | component render        | Yes — nội bộ `StyleSelector.tsx`, giữ nguyên `selectedStyle` / `onSelect` props                                |
| `StyleSelector` (`src/app/features/image-gen/components/StyleSelector.tsx:57`)    | `src/app/features/image-gen/components/StyleSelector.test.tsx:5`                |  1   | static import           | Yes — cập nhật test khẳng định `.webp`, `loading="lazy"`, skeleton                                             |
| `public/assets/providers/gemini.png`                                              | `src/app/features/chat/components/ModelAvatar.tsx:10-36`                        |  —   | Không dùng (inline SVG) | Yes — giữ nguyên đường dẫn `.png`, nén tại chỗ về `128×128` RGBA PNG                                           |

#### Cross-Task Dependencies

- **Plan Scope Guard (`.agents/scripts/plan-scope.js:145`)**: Bộ trích xuất file từ chối ký tự wildcard (`*`, `?`), do đó Mục 5 liệt kê tường minh toàn bộ 36 file `[NEW]` `.webp`, 36 file `[DELETE]` `.png`, và file `[MODIFY]` `public/assets/providers/gemini.png`.
- **Independent Critic Pass (`scripts/verify-plan.mjs:230` & `.agents/scripts/code-freeze-guard.js:104`)**: Việc sửa `next.config.ts` kích hoạt `CRITIC_REQUIRED yes (next.config.ts)` và yêu cầu xác nhận người dùng khi ghi vào `next.config.ts` và các file `*.test.ts(x)`.
- **Không phụ thuộc database / auth / API routes**: Không thay đổi schema Supabase, không sửa API routes, không sửa `package.json`.

---

### 4. Bảng Verified Versions

| Công Cụ / Thư Viện                     | Phiên Bản Xác Minh (2026)            | Nguồn Xác Minh (`[SRC]` / `[URL]`)                                                                                                                                                      | Ghi Chú Tương Thích                                                                                                                                                                                                                                        |
| :------------------------------------- | :----------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next`                                 | `^16.4.0`                            | `[SRC] package.json:64`; `[SRC] node_modules/next/dist/docs/01-app/03-api-reference/02-components/image.md:292-295`; `[URL]` https://nextjs.org/docs/app/api-reference/components/image | Prop `priority` deprecated thay bằng `preload`; dùng `loading="eager"` + `fetchPriority="high"` cho grid nhiều ảnh; `headers()` áp dụng trước `public/` (`node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/headers.md:43`). |
| `react` / `react-dom` / `@types/react` | `^19.2.3` / `19.2.9`                 | `[SRC] package.json:69-70`; `[SRC] node_modules/@types/react/package.json:3`; `[SRC] node_modules/@types/react/index.d.ts:3128-3146`                                                    | Hỗ trợ chuẩn `fetchPriority="high" \| "low" \| "auto"` và `decoding="async"` trên `<img>`.                                                                                                                                                                 |
| `sharp`                                | `0.35.5` (installed via `overrides`) | `[SRC] package.json:125`; `[SRC] node_modules/sharp/package.json:4`; `[URL]` https://sharp.pixelplumbing.com/api-output                                                                 | Hỗ trợ `.rotate().resize(w, h, { fit: "cover", position: "centre" }).webp({ quality, effort })` và `.png({ compressionLevel: 9, adaptiveFiltering: true })`.                                                                                               |
| `tailwindcss`                          | `^4.1.18`                            | `[SRC] package.json:113`; `[SRC] src/app/styles/themes/_shared/base.css:79-117`                                                                                                         | Không có `@config`; chỉ dùng cú pháp arbitrary token `bg-(--surface)`, `bg-(--raised)`, `text-(--muted)` (không dùng `--faint` trên `--raised` theo `.agents/rules/03-ui.md:24`).                                                                          |
| `lucide-react`                         | `^0.562.0`                           | `[SRC] package.json:62`                                                                                                                                                                 | Cung cấp icon `ImageOff` cho fallback lỗi tải ảnh.                                                                                                                                                                                                         |
| `vitest` / `@testing-library/react`    | `^4.1.12` / `^16.3.1`                | `[SRC] package.json:88,117`; `[SRC] vitest.config.ts:8`                                                                                                                                 | Chạy trên môi trường `happy-dom` (hỗ trợ `node:fs` kiểm tra tồn tại file và header RIFF/WEBP trên đĩa).                                                                                                                                                    |
| `@playwright/test` / `axe-core`        | `^1.62.1` / `4.11.1`                 | `[SRC] package.json:86,99`; `[SRC] scripts/visual-qa-runner.mjs:494`                                                                                                                    | Dùng cho Visual QA Gate chụp Desktop `1440×900` & Mobile `375×812` × Dark/Light.                                                                                                                                                                           |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Mã Nguồn, Cấu Hình, Test & Tài Liệu

- `[NEW]` `src/app/features/image-gen/components/StudioPreviewImage.tsx` — Component hiển thị ảnh xem trước với `<Skeleton>` theo token Vikini 3.0, kiểm tra cache `img.complete`, chuyển tiếp `opacity`/`transform` `200ms ease-out`, và fallback lỗi `onError`.
- `[NEW]` `src/app/features/image-gen/components/StudioPreviewImage.test.tsx` — Unit test co-located kiểm tra đủ 5 trạng thái (`loading`, `onLoad`, đã cache sẵn `complete && naturalWidth > 0`, đổi `src` động, `onError`).
- `[MODIFY]` `src/lib/features/image-gen/templates.ts` — Đổi 18 `previewUrl` sang `/templates/*.webp` và export hằng số `TEMPLATE_PREVIEW_DIMENSIONS`.
- `[MODIFY]` `src/lib/features/image-gen/templates.test.ts` — Bổ sung kiểm tra định dạng `.webp`, hằng số kích thước, kiểm tra file tồn tại + RIFF/WEBP magic bytes + ngưỡng dung lượng trên đĩa và đảm bảo không còn `.png` cũ trong `public/templates/`.
- `[MODIFY]` `src/app/features/image-gen/components/StudioStage.tsx` — Dùng `StudioPreviewImage` cho 6 thẻ template mặc định (`loading="eager"`, `fetchPriority="high"`, `decoding="async"`, `width={512}`, `height={384}`, `showErrorIcon`).
- `[MODIFY]` `src/app/features/image-gen/components/StudioStage.test.tsx` — Bổ sung kiểm tra thuộc tính tối ưu tải (`loading="eager"`, `fetchpriority="high"`, `decoding="async"`, `width="512"`, `height="384"`, đuôi `.webp`) và vòng đời `<Skeleton>`.
- `[MODIFY]` `src/app/features/image-gen/components/StyleSelector.tsx` — Đổi 18 `STYLE_THUMBNAILS` sang `/styles/*.webp`, export `STYLE_THUMBNAILS` và `STYLE_THUMBNAIL_DIMENSIONS`, dùng `StudioPreviewImage` (`loading="lazy"`, `fetchPriority="low"`, `decoding="async"`, `width={192}`, `height={192}`).
- `[MODIFY]` `src/app/features/image-gen/components/StyleSelector.test.tsx` — Bổ sung kiểm tra 18 URL `.webp`, tồn tại file + RIFF/WEBP + ngưỡng dung lượng + không còn `.png` cũ trong `public/styles/`, cùng thuộc tính `loading="lazy"` và vòng đời `<Skeleton>`.
- `[MODIFY]` `src/app/features/image-gen/components/TemplateModal.tsx` — Dùng `StudioPreviewImage` cho ảnh xem trước trong modal (`loading="eager"`, `fetchPriority="high"`, `decoding="async"`, `width={512}`, `height={384}`, `showErrorIcon`).
- `[MODIFY]` `src/app/features/image-gen/components/TemplateModal.test.tsx` — Bổ sung kiểm thử thuộc tính tối ưu tải trên `<img>`, vòng đời `<Skeleton>`, và chuyển đổi `template` A → B (reset `<Skeleton>` theo `src` mới) trong khi giữ nguyên toàn bộ kiểm thử file upload/drop sẵn có.
- `[MODIFY]` `next.config.ts` — Thêm quy tắc `Cache-Control: public, max-age=604800, stale-while-revalidate=2592000` cho `/templates/:path*` và `/styles/:path*` sau khối `/:path*`.
- `[MODIFY]` `docs/CHANGELOG.md` — Ghi nhận thay đổi tối ưu ảnh mẫu và ảnh style Image Studio.
- `[MODIFY]` `docs/plans/README.md` — Thêm dòng ghi nhận kế hoạch sau khi hoàn tất.

#### Tài Nguyên Ảnh Tĩnh (`public/templates/` — 18 `[NEW]` WebP + 18 `[DELETE]` PNG)

- `[NEW]` `public/templates/template_anime.webp`
- `[NEW]` `public/templates/template_cinematic.webp`
- `[NEW]` `public/templates/template_clay.webp`
- `[NEW]` `public/templates/template_neon.webp`
- `[NEW]` `public/templates/template_headshot.webp`
- `[NEW]` `public/templates/template_watercolor.webp`
- `[NEW]` `public/templates/template_chibi.webp`
- `[NEW]` `public/templates/template_oil_painting.webp`
- `[NEW]` `public/templates/template_pop_art.webp`
- `[NEW]` `public/templates/template_origami.webp`
- `[NEW]` `public/templates/template_bronze.webp`
- `[NEW]` `public/templates/template_plushie.webp`
- `[NEW]` `public/templates/template_pixel_art.webp`
- `[NEW]` `public/templates/template_marble.webp`
- `[NEW]` `public/templates/template_pastel.webp`
- `[NEW]` `public/templates/template_sticker.webp`
- `[NEW]` `public/templates/template_3d_render.webp`
- `[NEW]` `public/templates/template_pulp.webp`
- `[DELETE]` `public/templates/template_anime.png`
- `[DELETE]` `public/templates/template_cinematic.png`
- `[DELETE]` `public/templates/template_clay.png`
- `[DELETE]` `public/templates/template_neon.png`
- `[DELETE]` `public/templates/template_headshot.png`
- `[DELETE]` `public/templates/template_watercolor.png`
- `[DELETE]` `public/templates/template_chibi.png`
- `[DELETE]` `public/templates/template_oil_painting.png`
- `[DELETE]` `public/templates/template_pop_art.png`
- `[DELETE]` `public/templates/template_origami.png`
- `[DELETE]` `public/templates/template_bronze.png`
- `[DELETE]` `public/templates/template_plushie.png`
- `[DELETE]` `public/templates/template_pixel_art.png`
- `[DELETE]` `public/templates/template_marble.png`
- `[DELETE]` `public/templates/template_pastel.png`
- `[DELETE]` `public/templates/template_sticker.png`
- `[DELETE]` `public/templates/template_3d_render.png`
- `[DELETE]` `public/templates/template_pulp.png`

#### Tài Nguyên Ảnh Tĩnh (`public/styles/` — 18 `[NEW]` WebP + 18 `[DELETE]` PNG)

- `[NEW]` `public/styles/style_photorealistic.webp`
- `[NEW]` `public/styles/style_anime.webp`
- `[NEW]` `public/styles/style_digital_art.webp`
- `[NEW]` `public/styles/style_cinematic.webp`
- `[NEW]` `public/styles/style_3d_render.webp`
- `[NEW]` `public/styles/style_watercolor.webp`
- `[NEW]` `public/styles/style_oil_painting.webp`
- `[NEW]` `public/styles/style_sketch.webp`
- `[NEW]` `public/styles/style_pop_art.webp`
- `[NEW]` `public/styles/style_minimalist.webp`
- `[NEW]` `public/styles/style_surrealist.webp`
- `[NEW]` `public/styles/style_pixel_art.webp`
- `[NEW]` `public/styles/style_isometric.webp`
- `[NEW]` `public/styles/style_low_poly.webp`
- `[NEW]` `public/styles/style_steampunk.webp`
- `[NEW]` `public/styles/style_cyberpunk.webp`
- `[NEW]` `public/styles/style_fantasy_art.webp`
- `[NEW]` `public/styles/style_art_nouveau.webp`
- `[DELETE]` `public/styles/style_photorealistic.png`
- `[DELETE]` `public/styles/style_anime.png`
- `[DELETE]` `public/styles/style_digital_art.png`
- `[DELETE]` `public/styles/style_cinematic.png`
- `[DELETE]` `public/styles/style_3d_render.png`
- `[DELETE]` `public/styles/style_watercolor.png`
- `[DELETE]` `public/styles/style_oil_painting.png`
- `[DELETE]` `public/styles/style_sketch.png`
- `[DELETE]` `public/styles/style_pop_art.png`
- `[DELETE]` `public/styles/style_minimalist.png`
- `[DELETE]` `public/styles/style_surrealist.png`
- `[DELETE]` `public/styles/style_pixel_art.png`
- `[DELETE]` `public/styles/style_isometric.png`
- `[DELETE]` `public/styles/style_low_poly.png`
- `[DELETE]` `public/styles/style_steampunk.png`
- `[DELETE]` `public/styles/style_cyberpunk.png`
- `[DELETE]` `public/styles/style_fantasy_art.png`
- `[DELETE]` `public/styles/style_art_nouveau.png`

#### Tài Nguyên Biểu Tượng Provider (`public/assets/providers/`)

- `[MODIFY]` `public/assets/providers/gemini.png` — Thu nhỏ và nén tại chỗ sang `128×128` lossless RGBA PNG (`compressionLevel: 9`, `adaptiveFiltering: true`, giữ alpha channel và giữ nguyên tên file).

---

### 6. Caller-First Design Sketch

#### 6.1 Call Sites Tại 3 Component Sử Dụng

```tsx
// 1. StudioStage.tsx — 6 starter templates (above-the-fold)
<StudioPreviewImage
  src={tpl.previewUrl}
  alt={language === "vi" ? tpl.name.vi : tpl.name.en}
  width={TEMPLATE_PREVIEW_DIMENSIONS.width}
  height={TEMPLATE_PREVIEW_DIMENSIONS.height}
  loading="eager"
  fetchPriority="high"
  decoding="async"
  showErrorIcon
  containerClassName="aspect-4/3 w-full bg-(--surface)"
  imgClassName="h-full w-full object-cover group-hover:scale-105"
/>

// 2. StyleSelector.tsx — 18 style tiles (right inspector sidebar)
<StudioPreviewImage
  src={thumbnail}
  alt=""
  width={STYLE_THUMBNAIL_DIMENSIONS.width}
  height={STYLE_THUMBNAIL_DIMENSIONS.height}
  loading="lazy"
  fetchPriority="low"
  decoding="async"
  containerClassName="absolute inset-0 h-full w-full bg-(--surface)"
  imgClassName="h-full w-full object-cover group-hover:scale-110"
/>

// 3. TemplateModal.tsx — Modal hero preview
<StudioPreviewImage
  src={template.previewUrl}
  alt={template.name[language]}
  width={TEMPLATE_PREVIEW_DIMENSIONS.width}
  height={TEMPLATE_PREVIEW_DIMENSIONS.height}
  loading="eager"
  fetchPriority="high"
  decoding="async"
  showErrorIcon
  containerClassName="w-full h-56 sm:h-64 bg-(--surface)"
  imgClassName="h-full w-full object-cover"
/>
```

#### 6.2 Interface & State Machine Của `StudioPreviewImage.tsx`

```tsx
export interface StudioPreviewImageProps {
  src: string;
  alt: string;
  width: number;
  height: number;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  decoding?: "async" | "sync" | "auto";
  containerClassName?: string;
  imgClassName?: string;
  showErrorIcon?: boolean;
}
```

- **Hợp đồng Wrapper & Positioning**:
  - Khung bọc ngoài dùng đúng `cn("relative overflow-hidden", containerClassName)` (`tailwind-merge` giải xung đột vị trí khi `StyleSelector` truyền `absolute inset-0`, đồng thời đảm bảo `StudioStage` và `TemplateModal` luôn có khối chứa `relative overflow-hidden` để `<Skeleton className="absolute inset-0">` và fallback không bị tràn lên tổ tiên).
- **State Machine gắn khóa theo `src`**:
  - Lưu `settled: { src: string; status: "loaded" | "error" } | null` (khởi tạo `null`).
  - Suy dẫn đồng bộ ngay trong lần render:
    - `isLoaded = settled?.src === src && settled.status === "loaded"`
    - `hasError = settled?.src === src && settled.status === "error"`
  - Khi `src` thay đổi (ví dụ mở `TemplateModal` sang template khác), `isLoaded` và `hasError` tự động trở về `false` ngay trong cùng frame render mà không cần `useEffect` reset state.
  - `useEffect([src])` đọc `imgRef.current`: nếu `el.complete === true`, đồng bộ ngay `status = el.naturalWidth > 0 ? "loaded" : "error"` để ảnh đã nằm trong cache trình duyệt không bao giờ bị kẹt ở `opacity-0`.
  - Khi `!isLoaded && !hasError`: render `<Skeleton data-testid="studio-preview-skeleton" className="absolute inset-0 h-full w-full rounded-none bg-(--raised)" />` trên nền `bg-(--surface)`.
  - Khi `hasError`: ẩn `<img>`, dừng `<Skeleton>`, hiển thị fallback container `<div data-testid="studio-preview-fallback" className="absolute inset-0 flex items-center justify-center bg-(--raised)">` (kèm `<ImageOff aria-hidden="true" className="h-5 w-5 text-(--muted)" />` khi `showErrorIcon` bật — tuân thủ `.agents/rules/03-ui.md:24` cấm dùng `--faint` trên `--raised` ở light mode, đồng bộ với `src/app/features/image-gen/components/StyleSelector.tsx:112-113`).
  - Trên `<img>`: dùng `transition-[opacity,transform] duration-200 ease-out` (chỉ chuyển đổi thuộc tính GPU, `<= 200ms`, không dùng `transition-all`).

#### 6.3 Cấu Hình `headers()` Trong `next.config.ts`

```ts
// Giữ nguyên mục đầu tiên `source: "/:path*"` với toàn bộ 8 security headers (next.config.ts:42-86)
// Bổ sung 2 mục ngay sau đó:
{
  source: "/templates/:path*",
  headers: [
    {
      key: "Cache-Control",
      value: "public, max-age=604800, stale-while-revalidate=2592000",
    },
  ],
},
{
  source: "/styles/:path*",
  headers: [
    {
      key: "Cache-Control",
      value: "public, max-age=604800, stale-while-revalidate=2592000",
    },
  ],
},
```

#### 6.4 Cấu Hình Pipeline Chuyển Đổi `sharp` (Chạy Idempotent Qua Scratch Script Ngoài Git)

- `public/templates/<name>.png` ➔ `public/templates/<name>.webp`:
  `sharp(src).rotate().resize(512, 384, { fit: "cover", position: "centre" }).webp({ quality: 80, effort: 6 }).toFile(dest)`
- `public/styles/<name>.png` ➔ `public/styles/<name>.webp`:
  `sharp(src).rotate().resize(192, 192, { fit: "cover", position: "centre" }).webp({ quality: 75, effort: 6 }).toFile(dest)`
- `public/assets/providers/gemini.png` ➔ nén hoàn toàn trong bộ nhớ (in-memory) bằng `.toBuffer()`, xác minh `sharp(buf).metadata()` (`format === "png"`, `width <= 128`, `height <= 128`, `hasAlpha === true`) và `buf.byteLength < 30 * 1024`, sau đó mới gọi `fs.writeFileSync(target, buf)` (không tạo file tạm `.tmp.png` trong repo):
  `const buf = await sharp(target).rotate().resize(128, 128, { fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer()`
- Chỉ xóa file `.png` gốc trong `public/templates/` và `public/styles/` sau khi xác minh từng file `.webp` đầu ra khớp chính xác `format === "webp"` và kích thước (`512×384` hoặc `192×192`).

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [x] **Bước 1 — Quét xác nhận toàn bộ tham chiếu chuỗi đường dẫn ảnh trước khi xóa `.png`**:
      Chạy `grep_search` trong `src/` và `tests/` cho các mẫu `/templates/`, `/styles/`, và `providers/gemini` để xác nhận không có caller nào ngoài danh sách ở Mục 3 & Mục 5.
- [x] **Bước 2 — Chuyển đổi và xác minh 36 ảnh WebP + nén `gemini.png` trong bộ nhớ**:
      Tạo script tạm `.js` tại `<ARTIFACT_ROOT>/<conv-id>/scratch/` (ngoài git, khớp `.agents/scripts/code-freeze-guard.js:83`) gọi `sharp` chuyển đổi 18 file `public/templates/*.png` sang `.webp` (`512×384`, `quality: 80`, `effort: 6`), 18 file `public/styles/*.png` sang `.webp` (`192×192`, `quality: 75`, `effort: 6`), và nén `public/assets/providers/gemini.png` qua `.toBuffer()` (`128×128` RGBA PNG, `compressionLevel: 9`, `adaptiveFiltering: true`) rồi ghi bằng `fs.writeFileSync` sau khi xác minh metadata trong RAM. Xác minh `sharp(out).metadata()` và kích thước byte của cả 37 file, sau đó xóa 36 file `.png` cũ trong `public/templates/` và `public/styles/`.
- [x] **Bước 3 — Cập nhật `src/lib/features/image-gen/templates.ts`**:
      Export `TEMPLATE_PREVIEW_DIMENSIONS = { width: 512, height: 384 } as const` và cập nhật toàn bộ 18 `previewUrl` từ `.png` sang `.webp`.
- [x] **Bước 4 — Tạo `src/app/features/image-gen/components/StudioPreviewImage.tsx`**:
      Triển khai component hiển thị ảnh với `<Skeleton>`, kiểm tra cache `imgRef.current.complete`, xử lý chuyển đổi `src` động, fallback `onError` kèm `<ImageOff>`, và chỉ dùng token Vikini 3.0.
- [x] **Bước 5 — Tích hợp `StudioPreviewImage` vào `StudioStage.tsx`, `StyleSelector.tsx`, và `TemplateModal.tsx`**:
  - Cập nhật `StudioStage.tsx` dùng `StudioPreviewImage` (`loading="eager"`, `fetchPriority="high"`, `decoding="async"`, `width={512}`, `height={384}`, `showErrorIcon`).
  - Cập nhật `StyleSelector.tsx` đổi 18 đường dẫn `STYLE_THUMBNAILS` sang `.webp`, export `STYLE_THUMBNAILS` & `STYLE_THUMBNAIL_DIMENSIONS = { width: 192, height: 192 } as const`, và dùng `StudioPreviewImage` (`loading="lazy"`, `fetchPriority="low"`, `decoding="async"`).
  - Cập nhật `TemplateModal.tsx` dùng `StudioPreviewImage` (`loading="eager"`, `fetchPriority="high"`, `decoding="async"`, `width={512}`, `height={384}`, `showErrorIcon`).
- [x] **Bước 6 — Cập nhật `next.config.ts`**:
      Bổ sung 2 mục `Cache-Control: public, max-age=604800, stale-while-revalidate=2592000` cho `/templates/:path*` và `/styles/:path*` ngay sau mục `/:path*` trong `headers()`.
- [x] **Bước 7 — Tạo mới và cập nhật co-located tests**:
      Tạo `StudioPreviewImage.test.tsx`, cập nhật `templates.test.ts`, `StudioStage.test.tsx`, `StyleSelector.test.tsx`, và `TemplateModal.test.tsx` theo đúng Test Contract tại Mục 8.
- [x] **Bước 8 — Chạy verification suite và Visual QA Gate**:
      Chạy `npm run type-check; npm run lint; npm run test:run`, thực thi script Visual QA `.js` tại `<ARTIFACT_ROOT>/<conv-id>/scratch/visual-qa-studio-images.js` (dùng route mocks nội tuyến kèm catch-all `**/api/**`) qua `node scripts/visual-qa-runner.mjs --script <artifact-scratch-js> --ready-path /images`, kiểm tra HTTP headers, network status 200 cho `.webp`, `scrollWidth <= innerWidth`, `axe-core`, và đọc trực tiếp ảnh chụp màn hình bằng `read_file` ở Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light.
- [x] **Bước 9 — Cập nhật living docs và đóng trạng thái plan**:
      Cập nhật `docs/CHANGELOG.md` và `docs/plans/README.md`, sau đó đổi Header file plan này sang `- **Status**: Completed`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

Mọi test case dưới đây phải pass 100% không có ngoại lệ; cấm giảm `expect()` hiện có trên `templates.test.ts`, `StudioStage.test.tsx`, `StyleSelector.test.tsx`, `TemplateModal.test.tsx`.

| Mã TC       | Mục Tiêu                                                               | Input / Kịch Bản                                                                                                                                                                                        | Output / Hành Vi Kỳ Vọng (Pass Criteria)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Failure Mode Bị Chặn                                                                                                 |
| :---------- | :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| `TC-OPT-01` | `templates.test.ts` — Hợp đồng URL & file WebP                         | Toàn bộ 18 phần tử `IMAGE_TEMPLATES`                                                                                                                                                                    | Mọi `previewUrl` khớp `/^\/templates\/[a-z0-9_]+\.webp$/`, không trùng lặp; `TEMPLATE_PREVIEW_DIMENSIONS` bằng `{ width: 512, height: 384 }`; mọi file tồn tại trong `public/templates/`, có magic bytes `RIFF....WEBP`, dung lượng `0 < bytes <= 100 KB`; tổng 18 file `<= 1.0 MB`.                                                                                                                                                                                                                            | Quên đổi 1 đường dẫn `.png`, ảnh hỏng 0 byte, hoặc vẫn là JPEG đổi đuôi.                                             |
| `TC-OPT-02` | `templates.test.ts` — Negative Probe ảnh `.png` thừa                   | Quét `fs.readdirSync("public/templates")`                                                                                                                                                               | Số lượng file kết thúc bằng `.png` bằng `0` (trả về mảng rỗng `[]`).                                                                                                                                                                                                                                                                                                                                                                                                                                            | Sót file `.png` cũ làm phình dung lượng deploy.                                                                      |
| `TC-OPT-03` | `StyleSelector.test.tsx` — Hợp đồng URL & file WebP                    | Toàn bộ 18 mục trong `STYLE_THUMBNAILS`                                                                                                                                                                 | Mọi đường dẫn khớp `/^\/styles\/style_[a-z0-9_]+\.webp$/`; `STYLE_THUMBNAIL_DIMENSIONS` bằng `{ width: 192, height: 192 }`; mọi file tồn tại trong `public/styles/`, có magic bytes `RIFF....WEBP`, dung lượng `0 < bytes <= 50 KB`; số file `.png` trong `public/styles/` bằng `0`.                                                                                                                                                                                                                            | Đường dẫn gõ sai (`style_sketch` vs `sketch-pencil`), ảnh hỏng, hoặc còn sót `.png`.                                 |
| `TC-OPT-04` | `StudioPreviewImage.test.tsx` — Vòng đời Loading → Loaded & Wrapper    | Render `<StudioPreviewImage src="/templates/template_anime.webp" alt="Anime" width={512} height={384} loading="eager" fetchPriority="high" />` (và case truyền `containerClassName="absolute inset-0"`) | Wrapper mặc định có `relative overflow-hidden` (khi truyền `absolute inset-0`, `cn()` chỉ giữ `absolute` và không giữ `relative`). Trước `onLoad`: `studio-preview-skeleton` hiển thị, `<img>` có class `opacity-0` và đủ thuộc tính `width="512"`, `height="384"`, `loading="eager"`, `decoding="async"`, `fetchpriority="high"`. Sau `fireEvent.load(img)`: `studio-preview-skeleton` biến mất, `<img>` có class `opacity-100`.                                                                               | Nháy nền đen, `<Skeleton>` tràn lên tổ tiên vì thiếu `relative`, hoặc `relative` đè `absolute` trên `StyleSelector`. |
| `TC-OPT-05` | `StudioPreviewImage.test.tsx` — Ảnh đã nằm sẵn trong cache trình duyệt | Mount `StudioPreviewImage` với `img.complete = true` và `img.naturalWidth = 512` (không bắn `onLoad`)                                                                                                   | Sau mount `useEffect`, `studio-preview-skeleton` biến mất và `<img>` chuyển sang `opacity-100`.                                                                                                                                                                                                                                                                                                                                                                                                                 | Regression ảnh đã cache bị kẹt tàng hình vĩnh viễn ở `opacity-0`.                                                    |
| `TC-OPT-06` | `StudioPreviewImage.test.tsx` — Đổi `src` động                         | Đã `onLoad` xong cho `srcA`, sau đó `rerender` sang `srcB` chưa tải xong                                                                                                                                | `studio-preview-skeleton` xuất hiện trở lại và `<img>` về `opacity-0` cho đến khi `fireEvent.load` trên `srcB`.                                                                                                                                                                                                                                                                                                                                                                                                 | Hiện ảnh cũ hoặc mất trạng thái loading khi đổi template trong `TemplateModal`.                                      |
| `TC-OPT-07` | `StudioPreviewImage.test.tsx` — Negative Probe lỗi tải ảnh (`onError`) | Bắn `fireEvent.error(img)` (và case `complete = true, naturalWidth = 0`) với `showErrorIcon={true}` và `showErrorIcon={false}`                                                                          | `studio-preview-skeleton` biến mất, thẻ `<img>` không hiển thị icon vỡ, fallback container (`data-testid="studio-preview-fallback"`) có class `absolute inset-0` + `bg-(--raised)`; chỉ render icon `svg` (`aria-hidden="true"`, class `text-(--muted)`, không dùng `text-(--faint)`) khi `showErrorIcon={true}`.                                                                                                                                                                                               | Skeleton nhấp nháy vô hạn, lộ icon ảnh hỏng, hoặc vi phạm `.agents/rules/03-ui.md:24` (`--faint` trên `--raised`).   |
| `TC-OPT-08` | `StudioStage.test.tsx` — 6 Starter Templates                           | Render `StudioStage` khi `activeImage={null}` và `generating={false}`                                                                                                                                   | Render đúng 6 thẻ ảnh `<img>` có `src` bắt đầu bằng `/templates/` và kết thúc bằng `.webp`, `loading="eager"`, `fetchpriority="high"`, `decoding="async"`, `width="512"`, `height="384"`; không còn class nền đen `bg-(--bg)` trên khung ảnh; vẫn vượt qua tất cả assertion sẵn có.                                                                                                                                                                                                                             | Giữ nhầm `loading="lazy"` trên vùng above-the-fold hoặc mất thuộc tính kích thước.                                   |
| `TC-OPT-09` | `StyleSelector.test.tsx` — 18 Style Tiles                              | Render `<StyleSelector selectedStyle="anime" onSelect={...} />`                                                                                                                                         | Render đúng 18 thẻ `<img>` có `src` kết thúc `.webp`, `alt=""`, `loading="lazy"`, `fetchpriority="low"`, `decoding="async"`, `width="192"`, `height="192"`; toàn bộ DOM không chứa raw Tailwind color / sub-12px text; `aria-pressed` và `onSelect` hoạt động đúng.                                                                                                                                                                                                                                             | Style sidebar tải tranh băng thông với stage chính hoặc vi phạm `vikini-design` tokens.                              |
| `TC-OPT-10` | Asset & HTTP Headers Verification (`gemini.png` & `next.config.ts`)    | Đọc metadata `public/assets/providers/gemini.png` + gửi HTTP `GET` trên dev server tới `/templates/template_anime.webp`, `/styles/style_anime.webp`, và `/assets/providers/gemini.png`                  | `gemini.png` có `format === "png"`, `width <= 128`, `height <= 128`, `hasAlpha === true`, dung lượng `< 30 KB`, phản hồi HTTP trả status `200`, `content-type: image/png` và giữ đủ security headers của `/:path*` (không kiểm tra custom `Cache-Control` cho `/assets/providers/*`). Hai URL `.webp` trả status `200`, `content-type: image/webp`, `cache-control` chứa `public, max-age=604800, stale-while-revalidate=2592000`, và giữ nguyên `x-content-type-options: nosniff` + `content-security-policy`. | Nén hỏng alpha `gemini.png` hoặc rule `headers()` mới làm mất security headers của `/:path*`.                        |
| `TC-OPT-11` | `TemplateModal.test.tsx` — Preview Image & Chuyển `template` A → B     | Render `TemplateModal` với `templateA`, bắn `fireEvent.load(img)`, sau đó `rerender` sang `templateB` có `previewUrl` khác                                                                              | Ảnh trong modal có `width="512"`, `height="384"`, `loading="eager"`, `fetchpriority="high"`, `decoding="async"`; `studio-preview-skeleton` ẩn sau `load` của `templateA`, xuất hiện lại ngay khi `rerender` sang `templateB`, và ẩn lại sau `load` của `templateB`; toàn bộ test chọn/kéo-thả ảnh hiện có tiếp tục pass.                                                                                                                                                                                        | Gắn sai props `StudioPreviewImage` trong `TemplateModal` hoặc kẹt ảnh cũ khi đổi template.                           |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Co-Located Test Files

- `src/lib/features/image-gen/templates.test.ts` (cập nhật — cạnh `templates.ts`)
- `src/app/features/image-gen/components/StudioPreviewImage.test.tsx` (tạo mới — cạnh `StudioPreviewImage.tsx`)
- `src/app/features/image-gen/components/StudioStage.test.tsx` (cập nhật — cạnh `StudioStage.tsx`)
- `src/app/features/image-gen/components/StyleSelector.test.tsx` (cập nhật — cạnh `StyleSelector.tsx`)
- `src/app/features/image-gen/components/TemplateModal.test.tsx` (cập nhật — cạnh `TemplateModal.tsx`)
- Tái chạy hồi quy không sửa: `src/app/features/image-gen/components/StudioInspector.test.tsx`

#### Lệnh Kiểm Chứng (PowerShell 5.1 — dùng `;`, cấm `&&`)

```powershell
# 1. Targeted unit tests (co-located + regression)
npx vitest run --reporter=dot src/lib/features/image-gen/templates.test.ts src/app/features/image-gen/components/StudioPreviewImage.test.tsx src/app/features/image-gen/components/StudioStage.test.tsx src/app/features/image-gen/components/StyleSelector.test.tsx src/app/features/image-gen/components/TemplateModal.test.tsx src/app/features/image-gen/components/StudioInspector.test.tsx

# 2. Full project verification gate
npm run type-check; npm run lint; npm run test:run
```

#### Wiring Probes & Negative Probes

- **Wiring Probe 1 (`vikini-design/*` ESLint rules)**: Chạy `npx eslint src/app/features/image-gen/components/StudioPreviewImage.tsx src/app/features/image-gen/components/StudioStage.tsx src/app/features/image-gen/components/StyleSelector.tsx src/app/features/image-gen/components/TemplateModal.tsx` xác nhận `0` errors và `0` warnings.
- **Wiring Probe 2 (HTTP Response Headers trên Next.js 16 dev server)**: Trong script Visual QA (chạy qua `scripts/visual-qa-runner.mjs`), tách rõ 2 nhóm assertion:
  - Nhóm A (`GET /templates/template_anime.webp` và `GET /styles/style_anime.webp`): status `200`, `content-type: image/webp`, `cache-control` chứa `public, max-age=604800, stale-while-revalidate=2592000`, và giữ đầy đủ security headers từ `/:path*` (`x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`, `content-security-policy`).
  - Nhóm B (`GET /assets/providers/gemini.png`): status `200`, `content-type: image/png`, và giữ đầy đủ security headers từ `/:path*` (không áp dụng assertion `cache-control` tùy biến của `/templates/:path*` và `/styles/:path*`).
- **Negative Probe 1 (`NP-IMG-01` — Không còn `.png` thừa & chặn lỗi file hỏng)**: `TC-OPT-02` & `TC-OPT-03` khẳng định `0` file `.png` trong `public/templates/` & `public/styles/`; kiểm tra yêu cầu `GET /templates/template_anime.png` trả `404` và trên giao diện `/images` có `0` request mạng thất bại (`status >= 400`).
- **Negative Probe 2 (`NP-IMG-02` — Chặn skeleton treo & ảnh hỏng)**: `TC-OPT-07` mô phỏng `fireEvent.error` và `complete = true, naturalWidth = 0` trên `StudioPreviewImage`, chứng minh `<Skeleton>` biến mất và fallback hiển thị sạch; kết hợp Playwright `page.route` trì hoãn `/templates/*.webp` trong Visual QA để xác nhận trạng thái `<Skeleton>` hiển thị đúng bố cục trước khi giải phóng phản hồi.

#### Visual QA Gate (Bắt Buộc Theo `.agents/rules/03-ui.md:121-128`)

1. Viết script Visual QA dạng CommonJS thuần (`.js`, không import `.ts` có alias `@/`) đặt tại `<ARTIFACT_ROOT>/<conv-id>/scratch/visual-qa-studio-images.js` (khớp `.agents/scripts/code-freeze-guard.js:83` và `scripts/visual-qa-runner.mjs:26,158-160`), chạy bằng:
   `node scripts/visual-qa-runner.mjs --script <ARTIFACT_ROOT>/<conv-id>/scratch/visual-qa-studio-images.js --ready-path /images`
2. Khai báo route mocks nội tuyến trong script theo đúng thứ tự của `tests/e2e/a11y.spec.ts:70-80`:
   - Đăng ký catch-all `await page.route("**/api/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }))` **trước tiên** (chặn mọi route phụ như `/api/conversations` từ `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:34` không gọi vào `SUPABASE_URL` giả gây HTTP `500`).
   - Đăng ký tiếp các mock cụ thể cho `/api/auth/session` (authenticated session), `/api/conversations` (`[]`), `/api/batch-gen-quota`, và `/api/prompt-suggest`; không chặn request tĩnh `/templates/*.webp`, `/styles/*.webp`, và `/assets/providers/gemini.png`.
3. Kiểm tra và chụp `.png` ra thư mục `scratch/` trên đủ 4 tổ hợp:
   - **Desktop (`1440×900`) — Dark (`hoanghon-dark`)**: trạng thái `/images` rỗng hiển thị 6 template cards + 18 style tiles bên Inspector phải, và trạng thái mở `TemplateModal` (click thẻ `Anime`).
   - **Desktop (`1440×900`) — Light (`hoanghon-light`)**: cùng bố cục 6 template + Inspector styles + `TemplateModal`.
   - **Mobile (`375×812`) — Dark (`hoanghon-dark`)**: lưới 2 cột 6 template + mở mobile Inspector drawer hiển thị `StyleSelector`.
   - **Mobile (`375×812`) — Light (`hoanghon-light`)**: cùng bố cục trên Mobile Light.
4. Trong cùng script, khẳng định:
   - Toàn bộ ảnh `.webp` hiển thị có `complete === true && naturalWidth > 0`.
   - `0` lỗi console error, `0` request mạng `>= 400`.
   - `document.documentElement.scrollWidth <= window.innerWidth` ở cả Desktop và Mobile.
   - Chạy `axe-core` khẳng định `0` vi phạm nhóm accessible-name (`image-alt`, `button-name`, ...).
5. Gọi `read_file` đọc trực tiếp từng file `.png` vừa chụp để tự kiểm tra bố cục cắt cúp `4:3` (`512×384`), độ nét tile `192×192`, độ tương phản chữ trên overlay style ở cả Dark và Light mode trước khi kết thúc tác vụ.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi Ro                                                                                                                                            |     Mức Độ     | Ảnh Hưởng                                                                                        | Biện Pháp Kiểm Soát Kỹ Thuật (`[SRC]` / Probe)                                                                                                                                                                                                                                                                  |
| :------------------------------------------------------------------------------------------------------------------------------------------------ | :------------: | :----------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ảnh nằm sẵn trong cache trình duyệt không bắn sự kiện `onLoad`, khiến `StudioPreviewImage` kẹt ở `opacity-0` và hiện `<Skeleton>` vĩnh viễn.      |    **Cao**     | Người dùng chỉ thấy khung xám thay vì ảnh mẫu sau khi tải lại trang hoặc mở lại `TemplateModal`. | Kiểm tra đồng bộ `imgRef.current?.complete` và `naturalWidth > 0` trong `useEffect([src])` của `StudioPreviewImage.tsx`; xác minh bằng `TC-OPT-05` và kiểm tra trực tiếp `complete && naturalWidth > 0` trong Visual QA.                                                                                        |
| Quy tắc `headers()` mới trong `next.config.ts` ghi đè hoặc làm mất 8 security headers đang áp dụng trên `/:path*`.                                |    **Cao**     | Giảm mức độ bảo mật HTTP (`CSP`, `nosniff`, `HSTS`) trên asset tĩnh.                             | Đặt 2 khối `/templates/:path*` và `/styles/:path*` sau `/:path*` (`next.config.ts:42-86`), chỉ khai báo duy nhất key `Cache-Control` theo cơ chế ghép key trong `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/headers.md:47-74`; xác minh bằng Wiring Probe 2 (`TC-OPT-10`). |
| Xóa 36 file `.png` trong khi vẫn còn caller ẩn trong codebase hoặc E2E tham chiếu đuôi `.png`.                                                    | **Trung bình** | Ảnh trả HTTP `404` trên giao diện hoặc làm gãy test E2E.                                         | Chạy `grep_search` toàn repo ở Bước 1 trước khi xóa `.png`; chạy `TC-OPT-01..03` và Negative Probe `NP-IMG-01` (`0` network error `>= 400` trên `/images`).                                                                                                                                                     |
| Nén `public/assets/providers/gemini.png` bằng quantized palette làm vỡ dải chuyển màu liền mạch hoặc mất kênh trong suốt (alpha).                 | **Trung bình** | Biểu tượng Gemini bị sọc màu hoặc có nền đặc nếu được hiển thị ở nơi khác.                       | Dùng lossless RGBA PNG (`compressionLevel: 9`, `adaptiveFiltering: true`, không bật `palette: true`) với `resize(128, 128, { fit: "inside", withoutEnlargement: true })`, giữ nguyên tên file và xác minh `format === "png"`, `hasAlpha === true`, `size < 30 KB` (`TC-OPT-10`).                                |
| Thay đổi `TemplateModal` hoặc `StyleSelector` gây vỡ lớp xếp chồng (z-index) khiến `<Skeleton>` che mất chữ nhãn style hoặc nút chọn.             | **Trung bình** | Chữ tên phong cách bị mờ/che khuất trên nền Dark hoặc Light.                                     | Giữ `StudioPreviewImage` làm phần tử con đầu tiên trong DOM (không đặt `z-10`), giữ nguyên gradient `bg-gradient-to-t` và nhãn `relative z-10` tại `src/app/features/image-gen/components/StyleSelector.tsx:118-136`; xác minh bằng Visual QA (Desktop/Mobile × Dark/Light) đọc ảnh trực tiếp qua `read_file`.  |
| Mất đồng bộ trạng thái loading khi `TemplateModal` đổi từ template A sang template B (vẫn giữ trạng thái `loaded` cũ).                            | **Trung bình** | Ảnh cũ nhấp nháy trước khi ảnh mới giải mã xong.                                                 | Gắn trạng thái `settled` kèm chuỗi `src` (`settled?.src === src`), giúp `isLoaded` lập tức trở về `false` ngay khi prop `src` đổi; kiểm chứng bằng `TC-OPT-06` và `TC-OPT-11`.                                                                                                                                  |
| Quá trình nén `sharp` thất bại giữa chừng làm mất file gốc `.png` trước khi `.webp` hợp lệ được ghi xong, hoặc để lại file tạm mồ côi trong repo. | **Trung bình** | Mất vĩnh viễn ảnh mẫu hoặc sót tệp rác `.tmp.png` trong `public/`.                               | Luôn ghi đủ file `.webp` đích và xác minh `sharp(out).metadata()` đạt chuẩn định dạng và kích thước cho 100% file trước khi gọi `fs.unlinkSync` xóa `.png` cũ; nén `public/assets/providers/gemini.png` hoàn toàn trong RAM bằng `.toBuffer()` + xác minh metadata trước khi gọi `fs.writeFileSync` (Bước 2).   |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Lệnh kiểm chứng: `node scripts/verify-plan.mjs docs/plans/2026-12-10-studio-sample-images-optimization.md` ➔ `exit 0` (`SECTIONS 7/7`, 0 failures, 0 warnings, `CRITIC_REQUIRED yes (next.config.ts)`).
- Revision 1: chưa có lỗi cũ từ lượt trước.

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                     | Bằng chứng | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | -------------- | ------- | ------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | DEFECT         | [MAJOR] | `src/app/features/image-gen/components/StudioStage.tsx:124-133`                 | [SRC]      | Mục 6.2 chưa khóa hợp đồng class wrapper `cn("relative overflow-hidden", containerClassName)` và fallback `absolute inset-0 flex items-center justify-center bg-(--raised)` cho `StudioPreviewImage.tsx`. Ở `StudioStage.tsx:124-133`, `<button>` không có `relative` nên thiếu `relative` sẽ làm `<Skeleton className="absolute inset-0">` tràn lên container tổ tiên (`src/app/features/image-gen/components/ImageGenStudio.tsx:92`); ngược lại, ở `src/app/features/image-gen/components/StyleSelector.tsx:96,104-109`, `containerClassName` truyền `absolute inset-0`, nếu không ghép qua `cn()` thì `.relative` sẽ ghi đè `.absolute` trong CSS Tailwind v4 làm vỡ lưới 18 ô style. Đồng thời, Mục 6.2 dùng `text-(--faint)` trên `bg-(--raised)` vi phạm trực tiếp `.agents/rules/03-ui.md:24` (`--faint` cấm dùng trên `--raised` ở light mode); cần đổi sang `text-(--muted)` khớp `src/app/features/image-gen/components/StyleSelector.tsx:112-113`.                                                                                                                                                            |
| 2   | DEFECT         | [MAJOR] | `scripts/visual-qa-runner.mjs:26`                                               | [SRC]      | Kế hoạch Visual QA ở Mục 9 có 2 lỗi sẽ thất bại khi chạy thật: (a) `/images` gọi `useConversation()` (`src/app/features/image-gen/components/ImageGenStudio.tsx:36`, `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:34`) phát request `/api/conversations`, nhưng `tests/e2e/helpers/mock-session.ts:34-58` và `tests/e2e/helpers/mock-image-gen.ts:25-92` không mock route này nên dev server trả HTTP `500` (vì `STATIC_E2E_ENV` trỏ Supabase giả `127.0.0.1:54321`), làm trượt điều kiện `0 request >= 400` (cần catch-all `page.route("**/api/**", ...)` như `tests/e2e/a11y.spec.ts:70-80`); (b) `scripts/visual-qa-runner.mjs:158-160,402,478` chạy thẳng `node <script>` và chỉ chấp nhận `.js/.mjs/.cjs` trong `<ARTIFACT_ROOT>/<conv-id>/scratch/`, trong khi `.agents/scripts/code-freeze-guard.js:83` chỉ cho phép `.js` (không cho `.mjs`), và file `.js` ngoài repo không nằm dưới `"type": "module"` để import trực tiếp `.ts` helper có alias `@/`. Cần chỉ rõ dùng script `.js` trong thư mục `scratch/` của Antigravity brain với route mocks nội tuyến (kèm catch-all `**/api/**`). |
| 3   | DEFECT         | [MAJOR] | `src/app/features/image-gen/components/TemplateModal.test.tsx:32-84`            | [SRC]      | `src/app/features/image-gen/components/TemplateModal.tsx:113-118` được khai báo `[MODIFY]` để gắn `StudioPreviewImage` với 8 props tối ưu (`width`, `height`, `loading="eager"`, `fetchPriority="high"`, `decoding="async"`, `showErrorIcon`, ...) và Mục 10 xếp rủi ro đổi template A → B trên `TemplateModal` ở mức Trung bình, nhưng Mục 5 & Mục 9 giữ nguyên không sửa `TemplateModal.test.tsx` vốn hiện không có assertion nào kiểm tra `<img>`, `<Skeleton>` hay chuyển `src` giữa hai template. Cần bổ sung `TemplateModal.test.tsx` vào Mục 5 `[MODIFY]`, Test Contract (Mục 8) và Mục 9.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 4   | DEFECT         | [MINOR] | `src/app/features/image-gen/components/StyleSelector.tsx:104-109`               | [SRC]      | (a) Pipeline nén `public/assets/providers/gemini.png` ở Mục 6.4 ghi file tạm `.tmp.png` ngay trong thư mục repo; nên dùng `sharp(...).toBuffer()` xác minh metadata trong RAM trước khi gọi `fs.writeFileSync` để không bao giờ để lại file `.tmp.png` mồ côi nếu tiến trình ngắt giữa chừng. (b) Ở Wiring Probe 2, cần tách rõ assertion `cache-control` áp dụng cho `/templates/*.webp` và `/styles/*.webp` (không áp dụng cho `/assets/providers/gemini.png`). (c) Lưu ý vận hành: `git status` hiện có plan song song chưa duyệt cùng ngày `2026-12-10` — theo `.agents/scripts/plan-scope.js:198-209`, mọi plan cùng ngày mới nhất phải `Approved` hoặc `Completed` thì Plan Scope Guard mới mở khóa.                                                                                                                                                                                                                                                                                                                                                                                                               |
| 5   | RISK_DISMISSED | [MINOR] | `node_modules/next/dist/server/lib/router-utils/resolve-routes.js:546-567`      | [SRC]      | Bác bỏ rủi ro rule `headers()` mới ghi đè 8 security headers của `/:path*` (`next.config.ts:40-88`): `resolve-routes.js:546-567` gán từng key độc lập `resHeaders[key] = value`, và `node_modules/next/dist/server/lib/router-server.js:448-452,483,508` áp `resHeaders` trước `serveStatic` cho tệp `public/`, chỉ điền `Cache-Control` mặc định khi header chưa tồn tại.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 6   | RISK_DISMISSED | [MINOR] | `node_modules/happy-dom/lib/nodes/html-image-element/HTMLImageElement.js:11-13` | [SRC]      | Bác bỏ rủi ro `happy-dom` khởi tạo `img.complete === true` làm sai `TC-OPT-04..07`: `HTMLImageElement.js:11-13` đặt mặc định `complete = false`, `naturalWidth = 0`. Đồng thời toàn bộ 18 đường dẫn trong `src/lib/features/image-gen/templates.ts:21-259` và 18 đường dẫn trong `src/app/features/image-gen/components/StyleSelector.tsx:14-33` khớp 1-1 với danh sách 36 `[NEW]` / 36 `[DELETE]` không wildcard, và `src/app/features/chat/components/ModelAvatar.tsx:10-36` dùng inline SVG nên nén tại chỗ `gemini.png` không ảnh hưởng caller.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng                                                                                                                         | Chi tiết                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục)           | FAIL    | [CMD] `verify-plan.mjs` + [SRC]                                                                                                    | `verify-plan.mjs` đạt 7/7 heading (`exit 0`), nhưng Mục 5/8/9 thiếu cập nhật `TemplateModal.test.tsx`, Mục 6.2 thiếu hợp đồng `cn("relative overflow-hidden", containerClassName)` và vi phạm token `--faint` trên `--raised` (`.agents/rules/03-ui.md:24`).                                                                           |
| S1: Cold-start & Build                   | PASS    | [CMD] `npm run type-check`, `npm run lint`, `npm run test:run`, `npm ls sharp`, `npx eslint --print-config`                        | Baseline sạch: `tsc --noEmit` exit 0, `eslint .` exit 0, `vitest run` exit 0 (363 files / 2,957 tests pass), `sharp@0.35.5` đã cài, 4 rule `vikini-design/*` ở mức `2` trên `StudioStage.tsx`. Ghi chú nền: `node scripts/verify-docs.mjs` vượt ngưỡng dung lượng `docs/CHANGELOG.md` sẵn có (`154,759` bytes; 4/5 bước còn lại PASS). |
| S2: Runner Lifecycle & Teardown          | FAIL    | [SRC] `scripts/visual-qa-runner.mjs:26,158-160,402,478`, `.agents/scripts/code-freeze-guard.js:83`, `tests/e2e/a11y.spec.ts:70-80` | Kịch bản Visual QA ở Mục 9 thiếu catch-all `**/api/**` mock cho `/api/conversations` (gây HTTP `500`) và chưa khóa định dạng script `.js` trong `scratch/` với mock nội tuyến phù hợp runtime `node` thuần.                                                                                                                            |
| S3: Database & Temporal Logic            | N/A     | [SRC] `next.config.ts:40-88`                                                                                                       | Tác vụ chỉ tối ưu ảnh tĩnh trong `public/`, UI preview và header cache; không thay đổi bảng Supabase, migration, RLS hay logic thời gian.                                                                                                                                                                                              |
| S4: Cross-Task State Flow                | FAIL    | [SRC] `StudioStage.tsx:124-133`, `StyleSelector.tsx:96,104-109`, `TemplateModal.test.tsx:32-84`, `.agents/rules/03-ui.md:24`       | Thiếu hợp đồng `cn("relative overflow-hidden", ...)` cho wrapper `StudioPreviewImage`, dùng `text-(--faint)` trên `bg-(--raised)`, và thiếu kiểm thử call-site trên `TemplateModal.test.tsx` cho kịch bản chuyển đổi template A → B.                                                                                                   |
| S5: Security Boundary & 3-Tier Auth      | PASS    | [SRC] `next.config.ts:40-88`, `resolve-routes.js:546-567`, `router-server.js:448-452,483,508` + [ADV]                              | Không chạm API route, auth hay `.server.ts`. Rule `Cache-Control` trên `/templates/:path*` và `/styles/:path*` bảo toàn đủ 8 security headers của `/:path*` và có Wiring Probe 2 (`TC-OPT-10`).                                                                                                                                        |
| S6: External Resilience & Serverless Cap | N/A     | [SRC] `src/app/features/image-gen/components/StudioStage.tsx:118-145`                                                              | Không gọi dịch vụ AI ngoài hay chỉnh sửa route handler serverless.                                                                                                                                                                                                                                                                     |
| Domain (Vikini Specifics)                | PASS    | [SRC] `templates.ts:21-259`, `StyleSelector.tsx:14-33`, `ModelAvatar.tsx:10-36`                                                    | Không thêm văn bản UI mới (giữ nguyên `vi.ts`/`en.ts`), không đổi model registry hay giới hạn token; danh sách 36 ảnh mẫu/style khớp 1-1 với source.                                                                                                                                                                                   |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời**: `N/A` — Không có trạng thái chia sẻ server/quota/database bị ghi đồng thời; ảnh tĩnh phục vụ chỉ đọc từ `public/`.
- **Trục 2 — Khoảng trống check→use (TOCTOU)**:
  - Cơ chế: Gắn `Cache-Control` cho `/templates/:path*` và `/styles/:path*` trên `next.config.ts:40-88`.
  - T1: Client gửi `GET /templates/template_anime.webp` | T2: Next.js chạy `fsChecker.headers` (`resolve-routes.js:546-567`) khớp `/:path*` rồi `/templates/:path*` | T3: `router-server.js:448-452,508` áp đủ 8 security headers + `Cache-Control` trước khi `serveStatic` trả tệp `public/`.
  - Kết cục: Không mất `CSP`/`nosniff`/`HSTS`, không tạo đường dẫn vượt quyền -> An toàn.
- **Trục 3 — Thất bại giữa chừng & thất bại bước dọn dẹp**:
  - Cơ chế: Chuyển đổi `sharp` + dọn `.png` và chạy `scripts/visual-qa-runner.mjs` trên `/images`.
  - T1: Visual QA khởi chạy `next dev` với `STATIC_E2E_ENV` (`SUPABASE_URL=http://127.0.0.1:54321`) và chỉ gắn `mock-session.ts` + `mock-image-gen.ts` | T2: `ImageGenStudio` gọi `useConversation()` gửi `GET /api/conversations` không được mock | T3: Route API trả HTTP `500`, khiến cổng `0 request mạng >= 400` trượt ngay lập tức.
  - Kết cục: Visual QA fail do thiếu mock catch-all `**/api/**` -> Lỗi (`[MAJOR]`).
- **Trục 4 — Môi trường serverless**: `N/A` — Asset tĩnh phục vụ trực tiếp từ Static Edge/CDN mà không qua `/_next/image` hay serverless function có trạng thái bộ nhớ.
- **Commands Executed**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-10-studio-sample-images-optimization.md` (exit 0)
  - `npm run type-check` (exit 0)
  - `npm run lint` (exit 0)
  - `npx vitest run --reporter=dot src/lib/features/image-gen/templates.test.ts src/app/features/image-gen/components/StudioStage.test.tsx src/app/features/image-gen/components/StyleSelector.test.tsx src/app/features/image-gen/components/TemplateModal.test.tsx src/app/features/image-gen/components/StudioInspector.test.tsx` (exit 0 — 5 files, 11 tests pass)
  - `npm run test:run` (exit 0 — 363 files, 2,957 tests pass)
  - `npm ls sharp` (exit 0 — `sharp@0.35.5`)
  - `npx eslint --print-config src/app/features/image-gen/components/StudioStage.tsx` (exit 0)
  - `npx vitest list --filesOnly` (exit 0)
  - `node scripts/verify-docs.mjs` (exit 1 — pre-existing `CHANGELOG.md` size `154,759` bytes)
  - `git status` (exit 0)
  - `git show --stat HEAD` (exit 0)

#### 4. Kết Luận

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Lệnh kiểm chứng: `node scripts/verify-plan.mjs docs/plans/2026-12-10-studio-sample-images-optimization.md` ➔ `exit 0` (`SECTIONS 7/7`, 0 failures, 0 warnings, `CRITIC_REQUIRED yes (next.config.ts)`).

| # Lỗi Cũ (Audit Run 1)                                                                                                                               | Mức     | Trạng Thái | Bằng Chứng Xác Minh                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #1 Hợp đồng `cn("relative overflow-hidden", containerClassName)` + fallback layout + đổi `text-(--faint)` sang `text-(--muted)` trên `bg-(--raised)` | [MAJOR] | ĐÃ SỬA     | `[SRC]` `src/app/features/image-gen/components/StudioStage.tsx:124-133`, `src/app/features/image-gen/components/StyleSelector.tsx:96,104-113`, `.agents/rules/03-ui.md:24` — Mục 4, 6.2, `TC-OPT-04` và `TC-OPT-07` đã khóa rõ `cn("relative overflow-hidden", containerClassName)`, fallback `absolute inset-0 flex items-center justify-center bg-(--raised)` và icon `text-(--muted)`. |
| #2 Visual QA thiếu catch-all `**/api/**` mock cho `/api/conversations` & xung đột `.js`/`.mjs`/TS import trong `scratch/`                            | [MAJOR] | ĐÃ SỬA     | `[SRC]` `scripts/visual-qa-runner.mjs:26,158-160,402,478`, `.agents/scripts/code-freeze-guard.js:83`, `tests/e2e/a11y.spec.ts:70-80` — Mục 7 và Mục 9 đã chỉ rõ dùng script CommonJS `.js` tại `<ARTIFACT_ROOT>/<conv-id>/scratch/`, đăng ký catch-all `**/api/**` trước các mock cụ thể và không import `.ts` có alias `@/`.                                                             |
| #3 Thiếu cập nhật `TemplateModal.test.tsx` cho file `[MODIFY]` `TemplateModal.tsx` và rủi ro đổi template A → B                                      | [MAJOR] | ĐÃ SỬA     | `[SRC]` `src/app/features/image-gen/components/TemplateModal.tsx:113-118`, `src/app/features/image-gen/components/TemplateModal.test.tsx:32-84` — Mục 3, 5, 7, 8 (`TC-OPT-11`), 9, 10 đã bổ sung đầy đủ `TemplateModal.test.tsx` kèm kiểm thử chuyển `templateA` → `templateB`.                                                                                                           |
| #4 Pipeline `gemini.png` tạo `.tmp.png` trong repo & làm rõ Wiring Probe 2                                                                           | [MINOR] | ĐÃ SỬA     | `[SRC]` `next.config.ts:42-86` — Mục 6.4, 7, 10 đổi sang nén trong RAM bằng `sharp(...).toBuffer()` trước `fs.writeFileSync`; `TC-OPT-10` & Wiring Probe 2 đã tách riêng Nhóm A (`.webp` có custom `Cache-Control`) và Nhóm B (`gemini.png` chỉ kiểm status `200`, `image/png`, security headers).                                                                                        |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                | Bằng chứng | Lý do                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | -------------- | ------- | -------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MINOR] | `tests/e2e/helpers/mock-chat.ts:45-51`                                     | [SRC]      | Trong Visual QA Gate Mục 9, mock nội tuyến cho `GET /api/conversations` đang mô tả gọn là `[]`; khi triển khai script `.js`, nên trả đúng payload `{ success: true, data: { conversations: [] } }` khớp `tests/e2e/helpers/mock-chat.ts:45-51` để tránh sai lệch contract với `useConversation()`.                                                                                             |
| 2   | RISK_DISMISSED | [MINOR] | `src/app/features/image-gen/components/StyleSelector.tsx:96`               | [SRC]      | Bác bỏ rủi ro xung đột CSS `relative` vs `absolute` trên 18 ô style: Mục 6.2 đã yêu cầu ghép qua `cn("relative overflow-hidden", containerClassName)` (`tailwind-merge` tại `package.json:78`) và `TC-OPT-04` kiểm tra trực tiếp không còn class `relative` khi truyền `absolute inset-0`.                                                                                                     |
| 3   | RISK_DISMISSED | [MINOR] | `node_modules/next/dist/server/lib/router-utils/resolve-routes.js:546-567` | [SRC]      | Bác bỏ rủi ro mất security headers khi bổ sung `Cache-Control` trên `/templates/:path*` và `/styles/:path*`: `resolve-routes.js:546-567` và `node_modules/next/dist/server/lib/router-server.js:448-452,483,508` giữ nguyên toàn bộ 8 security headers của `/:path*` (`next.config.ts:40-88`), đồng thời Wiring Probe 2 (`TC-OPT-10`) xác minh trực tiếp phản hồi HTTP sống.                   |
| 4   | RISK_DISMISSED | [MINOR] | `.agents/scripts/code-freeze-guard.js:83`                                  | [SRC]      | Bác bỏ rủi ro script Visual QA bị chặn bởi hook hoặc lỗi tải module: `.js` thuộc giao tập hợp lệ của `SAFE_SCRATCH_EXTENSIONS` (`.agents/scripts/code-freeze-guard.js:83`) và `ALLOWED_EXTS` (`scripts/visual-qa-runner.mjs:26`), đặt trong `<ARTIFACT_ROOT>/<conv-id>/scratch/` (`scripts/visual-qa-runner.mjs:158-160`), kèm mock catch-all `**/api/**` khớp `tests/e2e/a11y.spec.ts:70-80`. |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng                                                                                                                                                                             | Chi tiết                                                                                                                                                                                                                                                       |
| ---------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục)           | PASS    | [CMD] `verify-plan.mjs` + [SRC]                                                                                                                                                        | Đủ 7/7 mục (`exit 0`, 0 failures, 0 warnings); mọi file `[NEW]`/`[MODIFY]`/`[DELETE]` tường minh không wildcard, đủ 11 test case `TC-OPT-01..11` và 2 Negative Probes.                                                                                         |
| S1: Cold-start & Build                   | PASS    | [CMD] `npm run type-check`, `npm run lint`, `npm run test:run`, `npm ls sharp`, `npx eslint --print-config`                                                                            | Baseline sạch (`tsc` exit 0, `eslint` exit 0, `vitest` 363 files / 2,957 tests pass, `sharp@0.35.5`, 4 rule `vikini-design/*` ở mức `2`).                                                                                                                      |
| S2: Runner Lifecycle & Teardown          | PASS    | [SRC] `scripts/visual-qa-runner.mjs:26,158-160,402,478`, `.agents/scripts/code-freeze-guard.js:83`, `tests/e2e/a11y.spec.ts:70-80` + [ADV]                                             | Visual QA chạy qua `visual-qa-runner.mjs` (tự dừng cây tiến trình `next dev` & khôi phục `next-env.d.ts`), dùng script CommonJS `.js` trong `scratch/` với catch-all `**/api/**`; nén `gemini.png` qua `.toBuffer()` không để lại file `.tmp.png`.             |
| S3: Database & Temporal Logic            | N/A     | [SRC] `next.config.ts:40-88`                                                                                                                                                           | Không thay đổi bảng, cột, index, migration, RLS Supabase hay logic thời gian.                                                                                                                                                                                  |
| S4: Cross-Task State Flow                | PASS    | [SRC] `StudioStage.tsx:124-133`, `StyleSelector.tsx:96,104-113`, `TemplateModal.tsx:113-118`, `TemplateModal.test.tsx:32-84`, `.agents/rules/03-ui.md:24`, `HTMLImageElement.js:11-13` | Hợp đồng wrapper `cn("relative overflow-hidden", ...)`, state machine khóa theo `src` (`settled?.src === src`), token `text-(--muted)` trên `bg-(--raised)`, và test `TC-OPT-04..11` bao phủ cả 3 call site (`StudioStage`, `StyleSelector`, `TemplateModal`). |
| S5: Security Boundary & 3-Tier Auth      | PASS    | [SRC] `next.config.ts:40-88`, `resolve-routes.js:546-567`, `router-server.js:448-452,483,508` + [ADV]                                                                                  | Không chạm API route, auth hay `.server.ts`; 8 security headers của `/:path*` được bảo toàn trên `/templates/:path*` và `/styles/:path*`, kiểm chứng bằng Wiring Probe 2 (`TC-OPT-10`).                                                                        |
| S6: External Resilience & Serverless Cap | N/A     | [SRC] `src/app/features/image-gen/components/StudioStage.tsx:118-145`                                                                                                                  | Không gọi dịch vụ AI ngoài hay chỉnh sửa serverless route handler.                                                                                                                                                                                             |
| Domain (Vikini Specifics)                | PASS    | [SRC] `templates.ts:21-259`, `StyleSelector.tsx:14-33`, `ModelAvatar.tsx:10-36`                                                                                                        | Không thêm text UI mới (`vi.ts`/`en.ts` giữ nguyên), không chạm model registry/limits, toàn bộ 36 đường dẫn ảnh khớp 1-1 với codebase.                                                                                                                         |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời**: `N/A` — Không có trạng thái chia sẻ server/quota/database bị ghi đồng thời; asset tĩnh đọc từ `public/`.
- **Trục 2 — Khoảng trống check→use (TOCTOU)**:
  - Cơ chế: Gắn `Cache-Control` cho `/templates/:path*` và `/styles/:path*` trong `next.config.ts:40-88`.
  - T1: Trình duyệt gửi `GET /templates/template_anime.webp` | T2: `resolve-routes.js:546-567` áp lần lượt `/:path*` rồi `/templates/:path*` | T3: `router-server.js:448-452,508` ghi đủ 8 security headers + `Cache-Control` trước khi `serveStatic` trả tệp WebP.
  - Kết cục: Không mất security headers, không mở đường dẫn vượt quyền -> An toàn.
- **Trục 3 — Thất bại giữa chừng & thất bại bước dọn dẹp**:
  - Cơ chế: Nén `gemini.png` trong RAM và chạy Visual QA trên `/images` bằng `scripts/visual-qa-runner.mjs`.
  - T1: `sharp(target)...toBuffer()` lỗi giữa chừng trước `fs.writeFileSync` (hoặc `visual-qa-runner.mjs` nhận SIGINT/timeout) | T2: File gốc `gemini.png` chưa bị ghi đè và không có `.tmp.png` nào trên đĩa; `visual-qa-runner.mjs` dọn cây tiến trình `next dev` | T3: Trạng thái đĩa giữ nguyên, và trên lượt chạy bình thường catch-all `**/api/**` chặn HTTP `500` từ `/api/conversations`.
  - Kết cục: Không mất dữ liệu gốc, không sót tiến trình/tệp rác -> An toàn.
- **Trục 4 — Môi trường serverless**: `N/A` — Phục vụ trực tiếp tệp tĩnh từ `public/` qua Static Edge/CDN, không chạy qua `/_next/image` hay serverless function có state bộ nhớ.
- **Commands Executed**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-10-studio-sample-images-optimization.md` (exit 0)
  - `git status` (exit 0)
  - Kế thừa kết quả baseline codebase chưa đổi kể từ Audit Run 1 (`npm run type-check`, `npm run lint`, `npm run test:run`, `npm ls sharp`, `npx eslint --print-config` — toàn bộ `exit 0`, xác nhận qua `git status` không có thay đổi `src/`).

#### 4. Kết Luận

- Tất cả lỗi `[MAJOR]` từ Audit Run 1 đã được xử lý triệt để (`0` `[BLOCKER]`, `0` `[MAJOR]`, `1` góp ý `[MINOR]`).
- Vì kế hoạch chỉnh sửa `next.config.ts` (`CRITIC_REQUIRED yes (next.config.ts)`), chuyển trạng thái sang `Awaiting Critic` để phiên `@reviewer` độc lập mới thực hiện **Independent Critic Pass**.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

[REVIEWER_MODEL: gemini-4-argon (critic)]

CRITIC_VERDICT: AGREE

#### 1. Output verify-plan.mjs & Kiểm Chứng Độc Lập

- Lệnh kiểm chứng: `node scripts/verify-plan.mjs docs/plans/2026-12-10-studio-sample-images-optimization.md` ➔ `exit 0` (`SECTIONS 7/7`, 0 failures, 0 warnings, `CRITIC_REQUIRED yes (next.config.ts)`).
- Phiên phản biện độc lập (zero shared history) đã đọc lại toàn bộ kế hoạch và đối chiếu trực tiếp mã nguồn thực tế trên `next.config.ts`, `node_modules/next/dist/compiled/send/index.js`, `resolve-routes.js`, `router-server.js`, `templates.ts`, `StudioStage.tsx`, `StyleSelector.tsx`, `TemplateModal.tsx`, `skeleton.tsx`, `cn.ts`, `ModelAvatar.tsx`, `plan-scope.js`, `code-freeze-guard.js`, `visual-qa-runner.mjs`, và bộ test co-located. Không phát hiện lỗi `[BLOCKER]` hoặc `[MAJOR]` bị bỏ sót.

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                     | Bằng chứng | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | -------------- | ------- | --------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MINOR] | `src/app/features/image-gen/components/StudioStage.tsx:124-133` | [SRC]      | Khi triển khai `StudioPreviewImage.tsx`, `useEffect([src])` nên cập nhật `setSettled` theo kiểu idempotent (`prev?.src === src && prev.status === next ? prev : { src, status: next }`) để tránh re-render dư nếu `onLoad` đã chạy trước effect; đồng thời kiểm tra kỹ độ tách biệt màu giữa `bg-(--surface)` và `<Skeleton>` (`bg-(--raised)`) trên thẻ `bg-(--raised)` ở Light mode trong bước Visual QA.                                                                                                                                                                  |
| 2   | RISK_DISMISSED | [MINOR] | `node_modules/next/dist/compiled/send/index.js:59`              | [SRC]      | Bác bỏ rủi ro `serveStatic` (`send`) ghi đè `Cache-Control` tùy biến từ `next.config.ts` hoặc thiếu MIME `image/webp`: `send/index.js:59` chỉ đặt `Cache-Control` mặc định khi `!res.getHeader("Cache-Control")`, `send/index.js:70` đã ánh xạ `"image/webp": ["webp"]`, và `node_modules/next/dist/server/lib/router-server.js:448-452,508` áp các header từ `resolve-routes.js:546-567` trước khi gọi `serveStatic`.                                                                                                                                                       |
| 3   | RISK_DISMISSED | [MINOR] | `next.config.ts:43-86`                                          | [SRC]      | Bác bỏ rủi ro `Cache-Control: public, max-age=604800, stale-while-revalidate=2592000` trên `/templates/:path*` và `/styles/:path*` làm lộ dữ liệu phiên người dùng hoặc mất 8 security headers của `/:path*`: không tồn tại route động `src/app/templates/page.tsx`, `src/app/styles/page.tsx`, `src/proxy.ts` hay `src/middleware.ts`; CSP (`next.config.ts:75`) đã cho phép `img-src 'self' data: https:`, và `resolve-routes.js:546-567` ghi đè theo từng key nên 8 security headers được bảo toàn.                                                                       |
| 4   | RISK_DISMISSED | [MINOR] | `scripts/visual-qa-runner.mjs:207-225`                          | [SRC]      | Bác bỏ rủi ro script Visual QA CommonJS `.js` đặt tại `<ARTIFACT_ROOT>/<conv-id>/scratch/` không tìm thấy `@playwright/test` / `axe-core` hoặc bị khóa bởi Plan Scope Guard: `buildQaChildEnv` (`visual-qa-runner.mjs:210-222`) đã gắn `NODE_PATH` trỏ `<repoRoot>/node_modules`, `.agents/scripts/code-freeze-guard.js:83` cho phép `.js` trong `scratch/`, và kế hoạch cùng ngày `docs/plans/2026-12-10-fix-gallery-timeout-and-studio-handoff.md:4` đã ở trạng thái `Approved` nên `.agents/scripts/plan-scope.js:198-211` sẽ mở khóa hợp lệ khi plan này được phê duyệt. |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng                                                                                                                                                                               | Chi tiết                                                                                                                                                                                                                                                |
| ---------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục)           | PASS    | [CMD] `verify-plan.mjs` + [SRC]                                                                                                                                                          | Đủ 7/7 mục (`exit 0`, 0 failures, 0 warnings); 36 `[NEW]` WebP và 36 `[DELETE]` PNG khớp 1-1 với `templates.ts:21-259` và `StyleSelector.tsx:14-33`, không dùng wildcard (`.agents/scripts/plan-scope.js:145`).                                         |
| S1: Cold-start & Build                   | PASS    | [CMD] `npm run type-check`, `npm run lint`, `npx vitest run`, `npm ls sharp`, `npx eslint --print-config`                                                                                | Độc lập xác nhận baseline sạch: `tsc --noEmit` exit 0, `eslint .` exit 0, 5 file test liên quan (11 tests) pass, `sharp@0.35.5` đã cài, ESLint config hợp lệ trên `StudioStage.tsx`.                                                                    |
| S2: Runner Lifecycle & Teardown          | PASS    | [SRC] `scripts/visual-qa-runner.mjs:26,158-160,207-225,445-490`, `.agents/scripts/code-freeze-guard.js:83`                                                                               | `visual-qa-runner.mjs` quản lý vòng đời `next dev` (dọn cây tiến trình + khôi phục `next-env.d.ts`), truyền `NODE_PATH` cho script `.js` trong `scratch/`, và nén `gemini.png` qua `.toBuffer()` trong RAM không tạo file tạm.                          |
| S3: Database & Temporal Logic            | N/A     | [SRC] `next.config.ts:40-88`                                                                                                                                                             | Tác vụ chỉ tối ưu tệp tĩnh `public/`, component preview ảnh và header cache tĩnh; không chạm Supabase schema, migration hay RLS.                                                                                                                        |
| S4: Cross-Task State Flow                | PASS    | [SRC] `StudioStage.tsx:118-144`, `StyleSelector.tsx:85-138`, `TemplateModal.tsx:107-133`, `src/lib/utils/cn.ts:4-6`, `src/components/ui/skeleton.tsx:13-21`, `HTMLImageElement.js:11-13` | `cn("relative overflow-hidden", containerClassName)` giải đúng xung đột `relative` vs `absolute` qua `tailwind-merge`; state machine `settled?.src === src` đặt lại trạng thái đồng bộ khi đổi `src` và bao phủ đủ 3 call site (`TC-OPT-04..11`).       |
| S5: Security Boundary & 3-Tier Auth      | PASS    | [SRC] `next.config.ts:40-88`, `resolve-routes.js:546-567`, `router-server.js:448-452,483,508`, `send/index.js:59,70` + [ADV]                                                             | Không chạm auth, API route hay `.server.ts`; không tồn tại route động dưới `/templates/*` hay `/styles/*`; 8 security headers của `/:path*` được bảo toàn và `Cache-Control` tùy biến không bị `serveStatic` ghi đè.                                    |
| S6: External Resilience & Serverless Cap | N/A     | [SRC] `src/app/features/image-gen/components/StudioStage.tsx:118-145`                                                                                                                    | Không gọi dịch vụ AI bên ngoài và không thay đổi serverless API route handler.                                                                                                                                                                          |
| Domain (Vikini Specifics)                | PASS    | [SRC] `src/app/styles/themes/_shared/base.css:79-116`, `scripts/vikini-design-lint.mjs:12-24`, `.agents/rules/03-ui.md:24`, `ModelAvatar.tsx:10-36`                                      | Không thêm chuỗi UI mới (`vi.ts`/`en.ts` không đổi); toàn bộ class đề xuất dùng semantic token Vikini 3.0 (`bg-(--surface)`, `bg-(--raised)`, `text-(--muted)`); `ModelAvatar.tsx` dùng inline SVG nên nén `gemini.png` tại chỗ có blast-radius bằng 0. |

#### 3. Adversarial Timelines & Commands Executed

- **Trục 1 — Đồng thời**: `N/A` — Không có trạng thái ghi chia sẻ trên server/DB/quota; tài nguyên tĩnh phục vụ chỉ đọc từ `public/`.
- **Trục 2 — Khoảng trống check→use (TOCTOU)**:
  - Cơ chế: Chuỗi áp header `next.config.ts` ➔ `resolve-routes.js` ➔ `router-server.js` ➔ `serveStatic` (`send`).
  - T1: Client gửi `GET /templates/template_anime.webp` (hoặc `/styles/style_anime.webp`) | T2: `resolve-routes.js:546-567` áp 8 security headers từ `/:path*` rồi thêm `Cache-Control` từ `/templates/:path*`, sau đó `router-server.js:448-452` ghi toàn bộ lên `res` | T3: `send/index.js:59` kiểm tra `!res.getHeader("Cache-Control")` (false) nên giữ nguyên `Cache-Control` tùy biến và gán `Content-Type: image/webp` (`send/index.js:70`).
  - Kết cục: Giữ nguyên đủ 8 security headers + đúng `Cache-Control` + đúng MIME `image/webp` -> An toàn.
- **Trục 3 — Thất bại giữa chừng & thất bại bước dọn dẹp**:
  - Cơ chế: Script chuyển đổi `sharp` trong `scratch/` và `scripts/visual-qa-runner.mjs`.
  - T1: Lỗi I/O xảy ra giữa chừng khi nén WebP hoặc `gemini.png` | T2: Bước xóa `.png` chỉ chạy sau khi xác minh metadata toàn bộ file `.webp` đích, và `gemini.png` chỉ ghi sau khi `.toBuffer()` + kiểm metadata trong RAM đạt ngưỡng | T3: Không mất file gốc và không sót tệp `.tmp.png`; Visual QA chạy qua `visual-qa-runner.mjs` dọn tiến trình con qua `killProcessTree` và khôi phục `next-env.d.ts` trong `finally`.
  - Kết cục: Không hỏng tài nguyên gốc, không rò tiến trình hay tệp rác -> An toàn.
- **Trục 4 — Môi trường serverless**: `N/A` — Tệp tĩnh trong `public/` phục vụ trực tiếp từ Static CDN Edge / `serveStatic`, không qua `/_next/image` hay serverless state in-memory.
- **Commands Executed**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-10-studio-sample-images-optimization.md` (exit 0)
  - `git status` (exit 0)
  - `npm run type-check` (exit 0)
  - `npm run lint` (exit 0)
  - `npx vitest run --reporter=dot src/lib/features/image-gen/templates.test.ts src/app/features/image-gen/components/StudioStage.test.tsx src/app/features/image-gen/components/StyleSelector.test.tsx src/app/features/image-gen/components/TemplateModal.test.tsx src/app/features/image-gen/components/StudioInspector.test.tsx` (exit 0 — 5 files, 11 tests pass)
  - `npx eslint --print-config src/app/features/image-gen/components/StudioStage.tsx` (exit 0)
  - `npm ls sharp` (exit 0 — `sharp@0.35.5`)

#### 4. Kết Luận

- `CRITIC_VERDICT: AGREE` (`0` `[BLOCKER]`, `0` `[MAJOR]`, `1` góp ý `[MINOR]` không chặn phê duyệt).
- Đã cập nhật Header sang `- **Status**: Approved` và cấp thẻ phê duyệt cuối file kế hoạch.

[PLAN_APPROVED]
