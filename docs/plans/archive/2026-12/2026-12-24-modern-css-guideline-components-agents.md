# Implementation Plan: Codify Modern Plain CSS Guideline in `src/components/AGENTS.md`

- **Date**: 2026-12-24
- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 2 — High-Risk (modifies subtree governance file `src/components/AGENTS.md` matching `**/AGENTS.md`)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope / What We're NOT Doing

#### Mục Tiêu (Goal)

Bổ sung 1 mục quy ước **Modern Plain CSS (`src/app/styles/**`)** ngắn gọn (`766 chars / 766 UTF-8 bytes`, `+1`LF =`767 bytes`, `0`bảng GFM) vào cuối section`## Design Tokens (Vikini 3.0 — Tailwind CSS v4)`trong`src/components/AGENTS.md` (`src/components/AGENTS.md:5-14`), nhằm khóa nhất quán 3 cú pháp plain CSS hiện đại đã đạt Baseline và 3 ranh giới an toàn sau khi hoàn tất chuyển đổi `src/app/styles/themes/\_shared/hljs.css`sang`light-dark()`:

1. Chỉ áp dụng cho các rule plain CSS **viết mới** dưới `src/app/styles/**`; không viết lại hàng loạt (bulk-rewrite) các file CSS ổn định hiện có.
2. Ưu tiên **Native CSS Nesting** (`&:hover`, `&:focus-visible`) cho state selector, **Range Media Queries** (`@media (width >= ...)`, `@media (height <= ...)`) cho truy vấn kích thước viewport, và `light-dark(<light>, <dark>)` cho các shared token thuần kiểu `<color>` chạy theo khai báo `color-scheme` tường minh của từng theme (như `src/app/styles/themes/_shared/hljs.css`).
3. Giữ nguyên các non-color token (ví dụ `--shadow-elevated` trong `src/app/styles/themes/_shared/base.css`), 5 bảng màu family theme tách biệt (`hoanghon`, `muc`, `reu`, `sen`, `than`), và các khối token bị đọc bằng static WCAG regex test (`theme-config.test.ts`, `xmlPreviewHighlighter.test.ts`) trên explicit theme selector, trừ khi cập nhật đồng bộ cùng bộ test trong một đợt riêng.

Đồng thời ghi nhận 1 dòng cập nhật `2026-12-24` vào `docs/CHANGELOG.md` (giữ chặt `< 35,000` bytes), đóng và lưu trữ plan về `docs/plans/archive/2026-12/2026-12-24-modern-css-guideline-components-agents.md`, đồng bộ `docs/plans/INDEX.md`, và chạy đầy đủ Verification Gate `npm run verify` + `--strict-shorthand`.

#### Out of Scope / What We're NOT Doing

- Không sửa bất kỳ file CSS runtime nào trong `src/app/styles/**` (`base.css`, `hljs.css`, `animations.css`, `utilities.css`, `features-landing.css`, 5 file theme family) — không bulk-rewrite `@media (max-height: 500px)` ở `src/app/styles/themes/_shared/base.css:202-208` hay các khối `--danger`/`--xml-*` ở `src/app/styles/themes/_shared/base.css:139-155`.
- Không sửa `src/lib/config/theme-config.test.ts`, `src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts`, hay bất kỳ file TypeScript / React nào trong `src/`.
- Không sửa `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/rules/02-bilingual-writing.md`, `AGENTS.md` gốc, hay script bảo vệ trong `.agents/scripts/`.
- Không chạy Visual QA Playwright vì đợt này chỉ sửa tài liệu governance và changelog Markdown, không đổi giao diện hay CSS runtime.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Cần Tham Chiếu (Pre-Work Reading)

- `.agents/rules/00-core.md:1-31` — Chuẩn báo cáo tiếng Việt, code/tài liệu kỹ thuật chính xác, cấm mutating git commands.
- `.agents/rules/01-workflow.md:1-34` — Quy trình Tier 2 High-Risk (`**/AGENTS.md`), Verification Gate PowerShell 5.1 (`;`), ngân sách `AGENTS.md <= 24,000` UTF-8 bytes và `docs/CHANGELOG.md < 35,000` bytes, quy trình đóng plan về `docs/plans/archive/`.
- `.agents/rules/02-bilingual-writing.md:74-86` — Chuẩn STE-lite cho `docs/**` (câu chủ động, 1 ý chính/câu, không từ hoa mỹ, giữ nguyên Untouchables).
- `src/components/AGENTS.md:1-41` — File đích (`41` dòng, `5,656 chars / 5,672 UTF-8 bytes`, LF); điểm neo chèn ngay sau dòng `13`.
- `src/app/styles/themes/_shared/hljs.css:1-16` — Mẫu tham chiếu thực tế của `light-dark(<light>, <dark>)` cho 8 pure `<color>` token `--hljs-*`.
- `src/app/styles/themes/_shared/base.css:70-71,113,127-155,202-208` — Xác minh `:root { color-scheme: dark; }`, non-color token `--shadow-elevated` (dòng `113,146`), 5-theme light override block (dòng `139-155`), và `@media (max-height: 500px)` (dòng `202-208`).
- `src/lib/config/theme-config.test.ts:187-194,218-222` — `TC-08` khóa `color-scheme` cho từng theme; `TC-09` dùng static regex đọc `:root` và `.theme-hoanghon-light` trong `base.css`.
- `src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts:298-305` — `TC-XML-07` dùng static regex đọc `:root` và `.theme-hoanghon-light` trong `base.css` cho `360` phép kiểm tra tương phản WCAG AA.
- `docs/CHANGELOG.md:1-15` — Cấu trúc mục `2026-12-24` hiện tại (`91` dòng, `24,269 chars / 24,392 UTF-8 bytes`, LF).
- `scripts/verify-docs.mjs:12-13,134-149,450-488,558` — Kiểm tra trần `16,000` chars / `24,000` UTF-8 bytes cho mọi `AGENTS.md`, cấm shorthand prefix khi chạy `--strict-shorthand`, và trần `< 35,000` bytes cho `docs/CHANGELOG.md`.
- `scripts/sync-plans-index.mjs:260-285` — Đồng bộ tự động `docs/plans/INDEX.md` sau khi đóng và di chuyển plan.

#### Skills Loaded & Applied

- **Rule `.agents/rules/02-bilingual-writing.md`**: Áp dụng chuẩn STE-lite (câu mệnh lệnh trực diện, 1 khái niệm = 1 thuật ngữ, giữ nguyên path/symbol/CSS syntax verbatim, không dùng từ hoa mỹ).
- **Subtree Guide `src/components/AGENTS.md`**: Tuân thủ cấu trúc danh sách bullet hiện hữu trong `## Design Tokens (Vikini 3.0 — Tailwind CSS v4)`, giữ `0` bảng GFM và ngữ điệu súc tích.
- **Online Grounding (`[URL]`)**: Kiểm chứng Baseline 2026 trên MDN Web Docs (`developer.mozilla.org`) và pipeline Tailwind CSS v4 + Lightning CSS (`tailwindcss.com`, `lightningcss.dev`) cho Native CSS Nesting, Media Queries Level 4 Range Syntax, và `light-dark()`.

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Facts & Assumptions

1. **Mọi theme đều khai báo `color-scheme` tường minh (`[SRC]` & `[CMD]`)**:
   - `src/app/styles/themes/_shared/base.css:71` khai báo `color-scheme: dark;` trên `:root`.
   - Cả 5 file theme family (`src/app/styles/themes/hoanghon.css:7,22`, `src/app/styles/themes/muc.css:7,22`, `src/app/styles/themes/reu.css:7,22`, `src/app/styles/themes/sen.css:7,22`, `src/app/styles/themes/than.css:7,22`) khai báo tường minh `color-scheme: dark;` cho biến thể `-dark` và `color-scheme: light;` cho biến thể `-light`.
   - `src/lib/config/theme-config.test.ts:187-194` (`TC-08`) khóa bất biến này trong CI, đảm bảo `light-dark(<light>, <dark>)` luôn phân giải đúng màu theo theme đang chọn (không phụ thuộc mù vào OS `prefers-color-scheme`).
2. **Mẫu thực tế `hljs.css` đã hoàn tất chuyển đổi `light-dark()` (`[SRC]` `src/app/styles/themes/_shared/hljs.css:6-15`)**:
   - 8 biến pure `<color>` (`--hljs-comment` đến `--hljs-deletion`) đã hợp nhất vào `:root` bằng `light-dark(<light>, <dark>)`, và được ghi nhận tại `docs/CHANGELOG.md:11-13`.
3. **Các ranh giới bắt buộc giữ nguyên explicit theme selector (`[SRC]`)**:
   - **Non-color tokens**: `light-dark()` trong CSS Color Module Level 5 chỉ hợp lệ cho kiểu `<color>`, không áp dụng cho `box-shadow` như `--shadow-elevated` tại `src/app/styles/themes/_shared/base.css:113,146`.
   - **5 family theme palettes**: Mỗi họ (`hoanghon`, `muc`, `reu`, `sen`, `than`) sở hữu 11 token màu riêng biệt giữa 5 họ, nên không thể rút gọn thành một cặp duy nhất bằng `light-dark()`.
   - **Static WCAG regex tests**: `src/lib/config/theme-config.test.ts:220-221` và `src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts:302-303` dùng regex cứng khớp `:root { ... }` và `.theme-hoanghon-light ... { ... }` trong `base.css` để trích hex/rgba cho `--danger`, `--danger-hover`, `--danger-foreground`, `--success`, `--warning`, `--xml-*`. Đổi khối đó sang `light-dark()` mà không sửa test tương ứng sẽ làm fail CI ngay lập tức.
4. **Pipeline PostCSS / Tailwind CSS v4 hiện tại (`[SRC]` `postcss.config.mjs:1-8`, `package.json:54,113`)**:
   - Dự án chạy `@tailwindcss/postcss` `^4.1.18` và `tailwindcss` `^4.1.18`, sử dụng Lightning CSS nội bộ để parse/lower Native CSS Nesting và Range Media Queries theo browser target của Tailwind v4 (`Chrome 111+`, `Safari 16.4+`, `Firefox 128+`).
5. **Đo lường kích thước byte trước và sau thay đổi (`[CMD]` đo thực tế ngày 2026-12-24)**:
   - `src/components/AGENTS.md`: hiện `41` dòng, `5,656 chars`, `5,672 UTF-8 bytes` (`LF`). Chèn bullet mới `766 chars / 766 UTF-8 bytes` (`+1` LF = `767 bytes`) cho tổng `6,423 chars / 6,439 UTF-8 bytes` — còn dư `9,577 chars` dưới trần `16,000` chars và dư `17,561 bytes` dưới trần `24,000` UTF-8 bytes (`scripts/verify-docs.mjs:12-13,134-149`).
   - `docs/CHANGELOG.md`: hiện `91` dòng, `24,269 chars`, `24,392 UTF-8 bytes` (`LF`). Thêm bullet `389 chars / 389 UTF-8 bytes` (`+1` LF = `390 bytes`) ngay sau dòng `13` cho tổng `24,659 chars / 24,782 UTF-8 bytes` — còn dư `10,218 bytes` dưới trần `35,000` bytes (`scripts/verify-docs.mjs:558`).

#### Cross-Task Dependencies & Blast Radius

- **Phụ thuộc trước đó**: Dựa trực tiếp trên đợt `Migrate Syntax Highlighting Tokens (hljs.css) to CSS light-dark()` đã hoàn tất (`docs/CHANGELOG.md:11-13`, `src/app/styles/themes/_shared/hljs.css:1-16`).
- **Blast Radius (`[CMD]` `git grep -n "src/components/AGENTS.md"`)**: `src/components/AGENTS.md` được tham chiếu từ `AGENTS.md:25`, `.agents/rules/01-workflow.md:21`, `.agents/README.md:55`, `.agents/agents/qa/agent.md:26`, `docs/architecture.md:66`, và kiểm tra bảo vệ trong `.agents/scripts/code-freeze-guard.test.ts:1638,1655,1687,2090,2355,3083`. Thay đổi mang tính cộng thêm thuần túy (additive) ở cuối `## Design Tokens (Vikini 3.0 — Tailwind CSS v4)`, không đổi tiêu đề section, không sửa dòng hiện hữu, `0` thay đổi runtime TS/CSS/SQL.
- **Thư mục lưu trữ plan (`[CMD]` `Test-Path docs/plans/archive/2026-12` = `True`)**: Đã tồn tại sẵn, sẵn sàng cho bước đóng plan.

---

### 4. Bảng Verified Versions

Kiểm chứng từ `package.json` (`[SRC]`) và tài liệu chuẩn web / công cụ 2026 (`[URL]`):

| Công nghệ / Chuẩn CSS                  | Phiên bản / Hỗ trợ trình duyệt                                                                                  | Nguồn kiểm chứng (`[SRC]` / `[URL]`)                                                                                                                       |
| :------------------------------------- | :-------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tailwindcss` / `@tailwindcss/postcss` | `^4.1.18` (Oxide + Lightning CSS; Chrome 111+, Safari 16.4+, Firefox 128+)                                      | `[SRC]` `package.json:54,113`, `postcss.config.mjs:4`; `[URL]` `https://tailwindcss.com/docs/compatibility`, `https://lightningcss.dev/transpilation.html` |
| `next` / `react`                       | `^16.5.3` / `^19.2.3`                                                                                           | `[SRC]` `package.json:68,73`                                                                                                                               |
| `postcss` / `typescript` / `vitest`    | `^8.5.23` / `^5.9.3` / `^4.1.12`                                                                                | `[SRC]` `package.json:110,115-116`                                                                                                                         |
| CSS Native Nesting (`&`)               | Baseline Widely Available (Chrome 112+, Edge 112+, Firefox 117+, Safari 16.5+; Lightning CSS lowers if needed)  | `[URL]` `https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_nesting`                                                                                     |
| Media Queries Level 4 Range Syntax     | Baseline Widely Available (Chrome 104+, Edge 104+, Firefox 102+, Safari 16.4+; Lightning CSS lowers if needed)  | `[URL]` `https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_media_queries/Using_media_queries`                                                           |
| CSS `light-dark(<light>, <dark>)`      | Baseline (Chrome 123+, Edge 123+, Firefox 120+, Safari 17.5+; requires explicit `color-scheme`; `<color>` only) | `[URL]` `https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/light-dark`                                                                          |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới & Caller-First Design Sketch

#### Files Phạm Vi

- [MODIFY] `src/components/AGENTS.md` — Chèn 1 bullet `- **Modern Plain CSS (\`src/app/styles/**\`)**: ...` (`766 UTF-8 bytes`, `+1`LF =`767 bytes`) ngay sau dòng `13` (`- **Typography & Viewport Units ...**`) và trước dòng `14`(dòng trống ngăn cách`## Component, State & Bilingual Discipline`).
- [MODIFY] `docs/CHANGELOG.md` — Chèn 1 bullet `- **Governance (\`src/components/AGENTS.md\`)\*\*: ...` (`389 UTF-8 bytes`, `+1`LF =`390 bytes`) ngay sau dòng `13`dưới mục`## 2026-12-24: Migrate Syntax Highlighting Tokens (\`hljs.css\`) to CSS \`light-dark()\``.
- [MODIFY] `docs/plans/INDEX.md` — Đồng bộ tự động qua `node scripts/sync-plans-index.mjs` sau khi đánh dấu `Status: Completed` và chuyển plan sang `docs/plans/archive/2026-12/2026-12-24-modern-css-guideline-components-agents.md`.

#### Caller-First Design Sketch (Exact Additive Content & Invariants)

##### 1. Nội dung chèn vào `src/components/AGENTS.md` (ngay sau dòng `13`)

```markdown
- **Modern Plain CSS (`src/app/styles/**`)**: For **newly written** plain CSS rules only (do not bulk-rewrite existing stable CSS), prefer **Native CSS Nesting** (`&:hover`, `&:focus-visible`) for state selectors, **Range Media Queries** (`@media (width >= ...)`, `@media (height <= ...)`) for viewport size queries, and `light-dark(<light>, <dark>)`for pure`<color>`shared tokens driven by each theme's explicit`color-scheme`(as in`src/app/styles/themes/\_shared/hljs.css`). Keep non-color tokens (e.g. `--shadow-elevated`in`base.css`), the 5 distinct family theme palettes, and blocks parsed by static WCAG regex tests (`theme-config.test.ts`, `xmlPreviewHighlighter.test.ts`) on explicit theme selectors unless updated with their tests in a dedicated task.
```

##### 2. Nội dung chèn vào `docs/CHANGELOG.md` (ngay sau dòng `13`)

```markdown
- **Governance (`src/components/AGENTS.md`)**: Codified the Modern Plain CSS guideline for newly written `src/app/styles/**` rules (Native CSS Nesting for state selectors, Media Queries Level 4 range syntax, and `light-dark(<light>, <dark>)` for pure `<color>` shared tokens, while keeping non-color tokens, the 5 family theme palettes, and regex-parsed WCAG blocks on explicit selectors).
```

##### 3. Governance & Boundary Invariants

- **Byte & Char Caps**: `src/components/AGENTS.md` sau sửa `<= 6,500` UTF-8 bytes (`<< 24,000` bytes và `<< 16,000` chars); `docs/CHANGELOG.md` sau sửa `<= 25,000` UTF-8 bytes (`< 35,000` bytes).
- **Zero Legacy / Shorthand Leakage**: Không chứa đường dẫn rút gọn (`rules/`, `skills/`, `workflows/` thiếu `.agents/`), không chứa tên rule V2 đã xóa, không chứa bảng GFM dư thừa.
- **Zero Runtime Side Effects**: Không sửa file thực thi TS/TSX/CSS/SQL; toàn bộ bộ test WCAG tĩnh (`theme-config.test.ts`, `xmlPreviewHighlighter.test.ts`) và `code-freeze-guard.test.ts` giữ nguyên xanh 100%.

---

### 6. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1**: Dùng `edit_file` chèn chính xác bullet `- **Modern Plain CSS (...)**: ...` từ mục 5 vào `src/components/AGENTS.md` ngay sau dòng `13` (`- **Typography & Viewport Units ...**`) và trước dòng trống dẫn vào `## Component, State & Bilingual Discipline` (`src/components/AGENTS.md:13-15`).
- [ ] **Bước 2**: Dùng `edit_file` chèn chính xác bullet `- **Governance (...)**: ...` từ mục 5 vào `docs/CHANGELOG.md` ngay sau dòng `13` dưới tiêu đề `## 2026-12-24: Migrate Syntax Highlighting Tokens` (`docs/CHANGELOG.md:11-14`).
- [ ] **Bước 3**: Kiểm tra byte/char cap thực tế của `src/components/AGENTS.md` và `docs/CHANGELOG.md`, chạy `node scripts/verify-docs.mjs --strict-shorthand` để xác nhận `0` lỗi link, `0` legacy path, `0` shorthand prefix, và đúng hạn mức byte.
- [ ] **Bước 4**: Đóng plan — cập nhật `- **Status**: Completed` trong plan, di chuyển plan từ `docs/plans/active/2026-12-24-modern-css-guideline-components-agents.md` sang `docs/plans/archive/2026-12/2026-12-24-modern-css-guideline-components-agents.md` bằng thao tác filesystem (`Move-Item` hoặc `node:fs`, cấm `git mv`), và chạy `node scripts/sync-plans-index.mjs` để cập nhật `docs/plans/INDEX.md`.
- [ ] **Bước 5**: Chạy Verification Gate đầy đủ trên PowerShell 5.1: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand` (tương đương `npm run verify` bổ sung `--strict-shorthand`), xác nhận exit code `0` toàn bộ trước khi báo cáo người dùng.

---

### 7. Test Contract, Verification Plan & Rủi Ro Tiềm Ẩn

#### Test Contract

Vì đợt này chỉ cập nhật tài liệu governance Markdown (`src/components/AGENTS.md`, `docs/CHANGELOG.md`, `docs/plans/INDEX.md`), không sửa mã nguồn thực thi trong `src/lib/core/`, `src/lib/features/`, hay `.agents/scripts/`, nên không phát sinh file `*.test.ts` mới; hợp đồng kiểm thử được khóa bằng bộ governance checks và regression suite hiện có:

| Case ID | Input / Điều kiện kiểm tra                                                                                                                                                | Expected Output                                                                                                                                                                                                                                                                                                      | Failure / Boundary Mode                                                                                     |
| :------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `TC-01` | `src/components/AGENTS.md` sau chèn bullet `Modern Plain CSS`                                                                                                             | Chứa đầy đủ 3 cú pháp (`Native CSS Nesting`, `Range Media Queries`, `light-dark(<light>, <dark>)`) và 3 ranh giới ngoại lệ (`--shadow-elevated` / non-color, 5 family palettes, `theme-config.test.ts` & `xmlPreviewHighlighter.test.ts`); tổng `<= 16,000` chars và `<= 24,000` UTF-8 bytes (dự kiến `6,439` bytes) | Thiếu ranh giới ngoại lệ hoặc vượt `24,000` UTF-8 bytes làm `verify-docs.mjs` trả exit `1`                  |
| `TC-02` | `docs/CHANGELOG.md` sau thêm bullet `2026-12-24`                                                                                                                          | Tổng kích thước `< 35,000` UTF-8 bytes (dự kiến `24,782` bytes); định dạng Markdown hợp lệ, không vỡ link                                                                                                                                                                                                            | Vượt `35,000` bytes làm `verify-docs.mjs` fail ở bước `[5/5]`                                               |
| `TC-03` | `node scripts/verify-docs.mjs --strict-shorthand`                                                                                                                         | Exit `0`; `[1/5]` `0` broken links, `[2/5]` `0` legacy refs, `[3/5]` `0` shorthand prefixes, `[4/5]` governance limits PASS, `[5/5]` CHANGELOG `< 35,000` bytes PASS                                                                                                                                                 | Chèn link sai đường dẫn hoặc viết shorthand `rules/...` khiến bước `[1/5]`/`[3/5]` trả exit `1`             |
| `TC-04` | `npx vitest run src/lib/config/theme-config.test.ts src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts .agents/scripts/code-freeze-guard.test.ts --reporter=dot` | 100% test PASS (bao gồm `TC-08`, `TC-09`, `TC-XML-07` `360` checks, và các test governance `src/components/AGENTS.md`)                                                                                                                                                                                               | Sửa nhầm `base.css` hoặc xóa nhầm mục bắt buộc trong `src/components/AGENTS.md` làm fail regression         |
| `TC-05` | Plan closure + `node scripts/sync-plans-index.mjs`                                                                                                                        | Plan mới nằm tại `docs/plans/archive/2026-12/2026-12-24-modern-css-guideline-components-agents.md` với `- **Status**: Completed`; `docs/plans/active/` không còn plan này; `docs/plans/INDEX.md` liệt kê mục archived hợp lệ                                                                                         | Plan còn kẹt ở `docs/plans/active/` hoặc `INDEX.md` có link gãy làm fail bước `[1/5]` của `verify-docs.mjs` |

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

##### Wiring Probes

1. **Probe cấu trúc `src/components/AGENTS.md`**: Dùng `git diff src/components/AGENTS.md` xác nhận diff chỉ cộng thêm 1 dòng bullet duy nhất ngay dưới dòng `13` (`Typography & Viewport Units`) trong `## Design Tokens (Vikini 3.0 — Tailwind CSS v4)`, giữ nguyên 100% các mục khác.
2. **Probe ngân sách byte**: Chạy đo UTF-8 byte trên `src/components/AGENTS.md` (kỳ vọng `6,439B <= 24,000B`) và `docs/CHANGELOG.md` (kỳ vọng `24,782B < 35,000B`).
3. **Probe Verification Gate đầy đủ (PowerShell 5.1)**:
   ```powershell
   npm run type-check; if ($LASTEXITCODE -eq 0) { npm run lint }; if ($LASTEXITCODE -eq 0) { npm run test:run }; if ($LASTEXITCODE -eq 0) { node scripts/verify-docs.mjs --strict-shorthand }
   ```

##### Negative Probes

1. **Negative Probe — Zero Runtime CSS/TS Drift**: Chạy `git status --short` xác nhận **0** file thay đổi trong `src/app/styles/**`, `src/lib/**`, `.agents/**`, hay `AGENTS.md` gốc; chỉ có `src/components/AGENTS.md`, `docs/CHANGELOG.md`, `docs/plans/INDEX.md`, và file plan đã chuyển sang `docs/plans/archive/2026-12/2026-12-24-modern-css-guideline-components-agents.md`.
2. **Negative Probe — Zero Shorthand & Legacy Pollution**: Chạy `node scripts/verify-docs.mjs --strict-shorthand` xác nhận không phát sinh shorthand prefix (`rules/`, `skills/`, `workflows/`) hay tên file V2 đã xóa trong `src/components/AGENTS.md`.
3. **Negative Probe — Static WCAG Regex Integrity**: Chạy `npx vitest run src/lib/config/theme-config.test.ts src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts --reporter=dot` xác nhận không có bất kỳ hồi quy nào trên 2 bộ regex test mà guideline mới nhắc tới.

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Adversarial Timeline                                                                                                      | Kịch bản sự cố cụ thể                                                                                                                                                                                                                                                                                                                                                                                                               | Biện pháp kiểm soát kỹ thuật (Technical Control)                                                                                                                                                                                                                                                                          |
| :--------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. Tác nhân phiên sau hiểu nhầm quy tắc và bulk-rewrite `base.css` bằng `light-dark()`**                                         | Một agent sau này đọc câu khuyến nghị `light-dark()` rồi tự ý gom `--danger`/`--xml-*` hoặc `--shadow-elevated` trong `src/app/styles/themes/_shared/base.css:113,139-155` sang `light-dark()`, khiến `--shadow-elevated` vô hiệu (CSS không hỗ trợ `light-dark()` cho `<shadow>`) và làm vỡ `TC-09` (`src/lib/config/theme-config.test.ts:221`) + `TC-XML-07` (`src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts:303`). | Bullet quy ước ghi tường minh ngay trong cùng 2 câu cả 4 chốt chặn: **"newly written plain CSS rules only (do not bulk-rewrite existing stable CSS)"**, **"pure `<color>` shared tokens"**, ví dụ cụ thể **`--shadow-elevated` in `base.css`**, và đích danh **`theme-config.test.ts`, `xmlPreviewHighlighter.test.ts`**. |
| **2. Tràn ngân sách Governance (`24,000B` cho `AGENTS.md` hoặc `35,000B` cho `CHANGELOG.md`) hoặc làm hỏng link trong `INDEX.md`** | Chèn quá dài hoặc tạo liên kết sai khi đóng plan khiến `scripts/verify-docs.mjs` trả exit `1` và chặn CI.                                                                                                                                                                                                                                                                                                                           | Đo trước chính xác bằng UTF-8 byte (`5,672B -> 6,439B` với `17,561B` headroom; `24,392B -> 24,782B` với `10,218B` headroom), tạo `INDEX.md` qua `node scripts/sync-plans-index.mjs` (không sửa tay), và chạy bắt buộc `node scripts/verify-docs.mjs --strict-shorthand`.                                                  |
| **3. Vô tình dùng lệnh git mutating (`git mv`) khi archive plan**                                                                  | Dùng `git mv` để chuyển file từ `docs/plans/active/` sang `docs/plans/archive/2026-12/` vi phạm lệnh cấm mutating git trong `.agents/rules/00-core.md:27`.                                                                                                                                                                                                                                                                          | Bước 4 chỉ định tường minh dùng thao tác filesystem thuần (`Move-Item` hoặc `node:fs`), tuyệt đối không dùng `git mv` / `git add` / `git commit`.                                                                                                                                                                         |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Pre-Audit Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-modern-css-guideline-components-agents.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`; `SECTIONS 7/7`; `CRITIC_REQUIRED yes (src/components/AGENTS.md)`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `PASS` 5/5 (`0` broken links, `0` legacy refs, `0` shorthand prefixes, governance limits PASS, `CHANGELOG.md` = `24,392` bytes `< 35,000` bytes).
  - `npx vitest run src/lib/config/theme-config.test.ts src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts --reporter=dot` ➔ `2 passed (73 passed)`.
  - `npx vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot` ➔ `1 passed (149 passed)`.
- **Prior Findings Check**: `N/A` (Lượt audit đầu tiên — Revision 1).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                      | Bằng chứng                                                                                                                                                                                                                                                                                                                                                         | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| :-- | :--------------- | :-------- | :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | —         | `src/components/AGENTS.md:13-15`               | `[SRC]` `src/components/AGENTS.md:1-41`, `scripts/verify-docs.mjs:12-13,134-149,450-488`, `.agents/scripts/code-freeze-guard.test.ts:1638-1645`; `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`, `npx vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot`                                                                              | Điểm neo chèn ngay sau dòng `13` (`- **Typography & Viewport Units ...**`) và trước dòng trống dẫn sang `## Component, State & Bilingual Discipline` khớp live file; bullet mới thuần ASCII (`766B + 1B LF`), `0` bảng GFM, `0` shorthand prefix, `0` legacy V2 refs, tổng `~6,439B` còn dư `>17,500B` dưới trần `24,000B` (`16,000` chars) và giữ nguyên toàn bộ các chuỗi bị khóa bởi `code-freeze-guard.test.ts:1638-1645`.                                                                             |
| 2   | `RISK_DISMISSED` | —         | `src/app/styles/themes/_shared/base.css:113`   | `[SRC]` `src/app/styles/themes/_shared/base.css:70-71,113,139-155,202-208`, `src/app/styles/themes/_shared/hljs.css:6-15`, `src/app/styles/themes/hoanghon.css:7,22`, `src/lib/config/theme-config.test.ts:187-194,220-221`, `src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts:298-305`; `[URL]` MDN `light-dark()` & Tailwind v4 browser compatibility | Mọi tuyên bố kỹ thuật khớp ground truth: `color-scheme` được khai báo tường minh trên `:root` và cả 5 theme family (khóa bởi `TC-08`), `hljs.css` đã dùng `light-dark()` cho 8 pure `<color>` tokens, và 3 ngoại lệ (`--shadow-elevated` non-color, 5 family palettes, và khối regex WCAG trong `theme-config.test.ts` + `xmlPreviewHighlighter.test.ts`) được khóa rõ trong nội dung bullet để ngăn agent phiên sau bulk-rewrite sai.                                                                     |
| 3   | `RISK_DISMISSED` | —         | `.agents/scripts/code-freeze-guard.js:673-687` | `[SRC]` `.agents/scripts/code-freeze-guard.js:274-276,673-687`, `.agents/scripts/plan-scope.js:140-169`, `scripts/sync-plans-index.mjs:154-285`, `docs/CHANGELOG.md:11-14`; `[CMD]` `git ls-files docs/plans/archive/2026-12/`, `node scripts/verify-docs.mjs --strict-shorthand`                                                                                  | Khai báo `[MODIFY] src/components/AGENTS.md` mở khóa đúng Gate 4 (`protected_infra`) sau 1-click plan approval; chuyển `Status: Approved` ➔ `Completed` hợp lệ theo `isApprovedToCompletedOnlyTransition`; thư mục `docs/plans/archive/2026-12/` đã tồn tại và Bước 4 di chuyển filesystem thuần (cấm `git mv`) + chạy `node scripts/sync-plans-index.mjs` là cần thiết vì `archiveRootPlans()` chỉ quét root `docs/plans/`; `docs/CHANGELOG.md` hiện `24,392B`, sau chèn `+390B` đạt `24,782B < 35,000B`. |
| 4   | `DEFECT`         | `[MINOR]` | `src/app/styles/themes/_shared/hljs.css:6-15`  | `[CMD]` `git status --short` (`M src/app/styles/themes/_shared/hljs.css`, `M docs/CHANGELOG.md`, `M debug.log`, `M next-env.d.ts`, `M tsconfig.tsbuildinfo`)                                                                                                                                                                                                       | Workspace hiện đã có diff chưa commit từ tác vụ `hljs.css` liền trước (`M src/app/styles/themes/_shared/hljs.css`). Do đó ở Negative Probe 1 mục 7, kỳ vọng `git status --short` có `0` file sửa trong `src/app/styles/**` cần hiểu là `0` thay đổi **mới** phát sinh so với baseline trước khi thực thi (kiểm tra bằng `git diff src/app/styles/` không đổi). Không chặn phê duyệt.                                                                                                                       |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / Architecture)**: `PASS` — `[SRC]` `src/components/AGENTS.md:1-41`, `docs/CHANGELOG.md:11-14`; `[CMD]` `npx vitest run src/lib/config/theme-config.test.ts src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts --reporter=dot` (`73/73`) & `code-freeze-guard.test.ts` (`149/149`). Phạm vi thuần 3 file Markdown (`src/components/AGENTS.md`, `docs/CHANGELOG.md`, `docs/plans/INDEX.md`), `0` chỉnh sửa runtime TS/CSS/SQL.
- **S2 (Lifecycle / Execution Anchors & Closure)**: `PASS` — `[SRC]` `src/components/AGENTS.md:13-15`, `docs/CHANGELOG.md:11-14`, `.agents/scripts/plan-scope.js:140-169`, `scripts/sync-plans-index.mjs:154-285`. Cả hai điểm neo chèn additive khớp chính xác file live; bước đóng plan (`Status: Completed` + filesystem move sang `docs/plans/archive/2026-12/` + `node scripts/sync-plans-index.mjs`) tương thích hoàn toàn với `plan-scope.js` và cấm mutating git (`git mv`).
- **S3 (Database / Migrations)**: `N/A` — Không đụng `supabase/**` hay SQL migration.
- **S4 (State / Runtime & Test Integrity)**: `PASS` — `[SRC]` `src/lib/config/theme-config.test.ts:187-194,220-221`, `src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts:298-305`. Không sửa test, không sửa `base.css`/`hljs.css`, không làm yếu bất kỳ assertion WCAG nào.
- **S5 (Security / Auth / Boundary)**: `PASS` — `[SRC]` `.agents/scripts/code-freeze-guard.js:673-687`, `src/components/AGENTS.md:1-41`. Không rò rỉ boundary `*.server.*`, auth, hay secrets; chỉ bổ sung hướng dẫn CSS thuần phía client.
- **S6 (Governance Caps & Policy)**: `PASS` — `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`; `[SRC]` `scripts/verify-docs.mjs:12-13,134-149,558`. `src/components/AGENTS.md` dự kiến `~6,439B <= 24,000B` (`6,423 <= 16,000` chars), `0` bảng GFM; `docs/CHANGELOG.md` dự kiến `24,782B < 35,000B` (`10,218B` headroom); `0` `[BLOCKER]`, `0` `[MAJOR]`, `1` `[MINOR]` ➔ Chuyển trạng thái sang Independent Critic Pass (`CRITIC_REQUIRED yes`).

### Audit Run 2 (Independent Critic Pass)

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Pre-Audit Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-modern-css-guideline-components-agents.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`; `SECTIONS 7/7`; `CRITIC_REQUIRED yes (src/components/AGENTS.md)`; `CRITIC_FLOOR 4 findings with valid file:line`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `PASS` 5/5 (`60` active files, `0` broken links, `0` legacy refs, `0` shorthand prefixes, governance limits PASS, `CHANGELOG.md` = `24,392` bytes `< 35,000` bytes).
  - `npx vitest run src/lib/config/theme-config.test.ts src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts .agents/scripts/code-freeze-guard.test.ts --reporter=dot` ➔ `3 passed (222 passed)`.
  - `git status --short` ➔ xác nhận diff hiện hữu trước thực thi gồm `M src/app/styles/themes/_shared/hljs.css`, `M docs/CHANGELOG.md`, `M debug.log`, `M next-env.d.ts`, `M tsconfig.tsbuildinfo`, và 2 plan mở trong `docs/plans/active/`.
- **Prior Findings Check**:
  - **Audit Run 1 #4 (`[MINOR]` — baseline `git status` đã có `M src/app/styles/themes/_shared/hljs.css`)**: `CHƯA SỬA` (chấp nhận không chặn phê duyệt vì là `[MINOR]`; khi chạy Negative Probe 1 cần đối chiếu `git diff src/app/styles/` không đổi so với baseline).

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức | file:line                                      | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| :-- | :--------------- | :-- | :--------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | —   | `src/components/AGENTS.md:13-15`               | `[SRC]` `src/components/AGENTS.md:1-41`, `scripts/verify-docs.mjs:12-13,134-149,450-488`, `.agents/scripts/code-freeze-guard.test.ts:1638-1645`; `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`, `npx vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot`                                                                                                                                                                                                                                                                                                                                                                                 | Điểm neo chèn additive ngay sau dòng `13` (`- **Typography & Viewport Units ...**`) và trước dòng trống dẫn sang `## Component, State & Bilingual Discipline` khớp live file; bullet mới thuần ASCII (`766B + 1B LF`), `0` bảng GFM, `0` link vỡ, `0` shorthand prefix (`rules/`/`skills/`/`workflows/`), `0` V2 legacy refs, đưa tổng lên `~6,439B` (rất xa trần `16,000` chars / `24,000` UTF-8 bytes) và bảo toàn toàn bộ assertion trong `code-freeze-guard.test.ts:1638-1645`.                        |
| 2   | `RISK_DISMISSED` | —   | `src/app/styles/themes/_shared/base.css:70-71` | `[SRC]` `src/app/styles/themes/_shared/base.css:70-71,113,139-155,202-208`, `src/app/styles/themes/_shared/hljs.css:6-15`, `src/app/styles/themes/hoanghon.css:7,22`, `src/app/styles/themes/muc.css:7,22`, `src/app/styles/themes/reu.css:7,22`, `src/app/styles/themes/sen.css:7,22`, `src/app/styles/themes/than.css:7,22`, `src/lib/config/theme-config.test.ts:187-194,218-222`, `src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts:298-305`, `package.json:54,113`, `postcss.config.mjs:1-8`; `[URL]` MDN `light-dark()` / `color-scheme` Baseline Widely Available & Tailwind CSS v4 browser compatibility (Chrome 111+, Safari 16.4+, Firefox 128+) | Xác minh độc lập toàn bộ 5 file theme family đều có `color-scheme: dark`/`light` đúng dòng `7,22` (khóa bởi `TC-08`), `hljs.css` đã dùng `light-dark()` cho 8 pure `<color>` token, `--shadow-elevated` tại `base.css:113,146` là non-color, và cả 2 regex test WCAG (`TC-09`, `TC-XML-07`) đọc trực tiếp `:root` + `.theme-hoanghon-light` trong `base.css`. Nội dung bullet khóa chặt 4 chốt chặn chống bulk-rewrite sai.                                                                                |
| 3   | `RISK_DISMISSED` | —   | `docs/CHANGELOG.md:11-14`                      | `[SRC]` `docs/CHANGELOG.md:11-14`, `scripts/verify-docs.mjs:558`, `scripts/sync-plans-index.mjs:184-199,266-277`, `.agents/scripts/plan-scope.js:140-169`; `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Điểm neo sau dòng `13` dưới mục `2026-12-24: Migrate Syntax Highlighting Tokens` khớp chính xác; kích thước hiện tại `24,392B`, sau chèn `+390B` đạt `24,782B < 35,000B` (`10,218B` headroom). Quy trình đóng plan (`Status: Approved -> Completed` hợp lệ theo `isApprovedToCompletedOnlyTransition`, di chuyển filesystem thuần sang `docs/plans/archive/2026-12/`, rồi chạy `node scripts/sync-plans-index.mjs`) khớp chính xác thiết kế `sync-plans-index.mjs` và không vi phạm lệnh cấm mutating git. |
| 4   | `RISK_DISMISSED` | —   | `.agents/scripts/plan-scope.js:483-504`        | `[SRC]` `.agents/scripts/plan-scope.js:483-504`, `.agents/scripts/code-freeze-guard.js:673-687`; `[CMD]` `git status --short`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Ghi nhận thực tế workspace hiện còn 1 plan song song chưa phê duyệt trong `docs/plans/active/` (`Status: Ready for Review`). Do `evaluateActiveDirPlans` đóng băng fail-safe khi bất kỳ plan nào trong `active/` chưa `Approved`/`Completed`, thao tác sửa `src/components/AGENTS.md` ở Gate 4 (`protected_infra`) có thể yêu cầu thêm 1 lần `force_ask` nếu plan kia chưa đóng/duyệt. Đây là trạng thái workspace ngoài phạm vi plan này, không phải lỗi kỹ thuật của plan.                               |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / Architecture)**: `PASS` — `[SRC]` `src/components/AGENTS.md:1-41`, `docs/CHANGELOG.md:11-14`; `[CMD]` `npx vitest run src/lib/config/theme-config.test.ts src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts .agents/scripts/code-freeze-guard.test.ts --reporter=dot` (`222/222`). Phạm vi thuần 3 file Markdown governance/index, không sửa code TS/TSX/CSS/SQL.
- **S2 (Lifecycle / Execution Anchors & Closure)**: `PASS` — `[SRC]` `src/components/AGENTS.md:13-15`, `docs/CHANGELOG.md:11-14`, `scripts/sync-plans-index.mjs:184-199,266-277`, `.agents/scripts/plan-scope.js:140-169`. Hai điểm neo additive chính xác tuyệt đối; luồng đóng plan và đồng bộ `INDEX.md` khớp live script và cấm `git mv`.
- **S3 (Database / Migrations)**: `N/A` — Không tác động `supabase/**` hay SQL.
- **S4 (State / Runtime & Test Integrity)**: `PASS` — `[SRC]` `src/lib/config/theme-config.test.ts:187-194,218-222`, `src/lib/features/novelcrafter/xmlPreviewHighlighter.test.ts:298-305`, `src/app/styles/themes/_shared/base.css:113,139-155`. Không sửa CSS runtime hay test; không suy yếu bất kỳ assertion nào.
- **S5 (Security / Auth / Boundary)**: `PASS` — `[SRC]` `.agents/scripts/code-freeze-guard.js:673-687`, `src/components/AGENTS.md:1-41`. Không chạm auth, secrets, hay `*.server.*`; `src/components/AGENTS.md` được khai báo `[MODIFY]` minh bạch trong `## Technical Plan`.
- **S6 (Governance Caps & Policy)**: `PASS` — `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`; `[SRC]` `scripts/verify-docs.mjs:12-13,134-149,558`. `src/components/AGENTS.md` sau sửa `~6,439B <= 24,000B` (`<= 16,000` chars, `0` bảng GFM); `docs/CHANGELOG.md` sau sửa `24,782B < 35,000B`; `0` `[BLOCKER]`, `0` `[MAJOR]` ➔ Phê duyệt kế hoạch (`CRITIC_VERDICT: AGREE`).

[PLAN_APPROVED]
