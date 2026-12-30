# Báo cáo Audit Mảng 8/10: Software Supply Chain & CI/CD Security

- **Ngày kiểm toán**: 2026-12-30
- **Phạm vi**: `package.json`, `package-lock.json`, `.npmrc`, `.github/workflows/ci.yml`, `scripts/verify-security-guards.mjs` (`SG-09`), và cấu trúc `.github/`.
- **Bộ chuẩn đối chiếu**: **OWASP A03:2025 (Software Supply Chain Failures)**, **SLSA v1.0**, **CycloneDX / SPDX SBOM**.
- **Tình trạng**: **`PARTIAL`** — **`0` P0** | **`1` P1** | **`5` P2** | **`1` P3** _(Tổng: `7` phát hiện)_

---

## 1. Tóm tắt Đánh giá & Kết quả Cổng Tự động

| Hạng mục / Cổng tự động                                       | Kết quả  | Bằng chứng                                                                                                                                                                                          |
| :------------------------------------------------------------ | :------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI SHA Pinning & Quyền tối thiểu (`.github/workflows/ci.yml`) | **PASS** | `permissions: { contents: read }`; `100%` GitHub Actions & `opengrep/opengrep-rules` ghim SHA 40 ký tự; Opengrep v2.2.0 xác minh SHA-256 trước `chmod +x`.                                          |
| Cổng OSS CI miễn phí (Secrets, SCA, SBOM, SAST, Bundle, A11y) | **PASS** | Đã cấu hình TruffleHog OSS (`--results=verified`), `npm audit --omit=dev --audit-level=high`, CycloneDX SBOM (`upload-release-assets: false`), Opengrep SARIF, `--check-bundle` và Playwright A11y. |
| Thực thi thực tế `allowScripts` khi `npm ci`                  | **FAIL** | `npm` chuẩn không tự cưỡng chế trường `allowScripts` nếu thiếu `ignore-scripts=true` hoặc `@lavamoat/allow-scripts` (**D8-F01**).                                                                   |

---

## 2. Danh sách Phát hiện Chi tiết (Findings)

| ID         |  Mức   | Chuẩn                | Vị trí (`file:line`)                                                                                         | Phát hiện & Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                 | Khuyến nghị khắc phục                                                                                                                                                   | SLA  | Trạng thái |
| :--------- | :----: | :------------------- | :----------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--: | :--------: |
| **D8-F01** | **P1** | `A03:2025` / `SG-09` | `package.json:34-40`, `.npmrc:1-2`, `.github/workflows/ci.yml:34, 136`, `scripts/verify-security-guards.mjs` | **`allowScripts` chưa được `npm ci` cưỡng chế thật ở runtime cài đặt**. `SG-09` kiểm tra chặt nội dung JSON `allowScripts` (`5` gói đã duyệt), nhưng `npm` CLI chuẩn không đọc trường này nếu chưa cài `@lavamoat/allow-scripts` và chưa bật `ignore-scripts=true` trong `.npmrc` / `--ignore-scripts` trong `ci.yml`. Vì vậy script `postinstall` của dependency bắc cầu vẫn có thể chạy lúc cài gói. | Bật `ignore-scripts=true` trong `.npmrc` (hoặc `--ignore-scripts` ở `ci.yml`) và chạy `@lavamoat/allow-scripts` hoặc rebuild chọn lọc đúng `5` gói nằm trong allowlist. | 30d  |    Open    |
| **D8-F02** | **P2** | `A03:2025`           | `.github/workflows/ci.yml:109-117`                                                                           | Opengrep OSS SAST chạy với `--sarif-output opengrep-sast.sarif` mà chưa gắn cờ `--error`, nên phát hiện SAST chỉ xuất artifact SARIF mà chưa làm fail CI (chủ ý chờ bản baseline đầu tiên).                                                                                                                                                                                                            | Triage bản `opengrep-sast.sarif` đầu tiên trên CI thật, lọc false positive (nếu có), sau đó bật `--error` để chặn cứng lỗi High/Critical.                               | 60d  |    Open    |
| **D8-F03** | **P2** | `A03:2025`           | `.github/workflows/ci.yml:3-7`                                                                               | Workflow chỉ kích hoạt trên `push` / `pull_request` tới `[main, develop]`, chưa có lịch quét định kỳ (`schedule` cron) để phát hiện CVE mới công bố trong giai đoạn không có PR.                                                                                                                                                                                                                       | Thêm `schedule: [{ cron: "0 3 * * 1" }]` chạy hàng tuần cho `npm audit`, TruffleHog, CycloneDX SBOM và Opengrep.                                                        | 60d  |    Open    |
| **D8-F04** | **P2** | `A03:2025`           | `.github/` _(chỉ có `.github/workflows/ci.yml`)_                                                             | Thiếu `.github/dependabot.yml` hoặc cấu hình Renovate để tự động tạo PR cập nhật bảo mật cho `npm` và `github-actions` (đặc biệt khi actions đang ghim SHA 40 ký tự).                                                                                                                                                                                                                                  | Tạo `.github/dependabot.yml` theo dõi cả `npm` và `github-actions` (gom nhóm minor/patch + ưu tiên security updates).                                                   | 60d  |    Open    |
| **D8-F05** | **P2** | **SLSA v1.0**        | `.github/workflows/ci.yml:120-204`                                                                           | Chưa phát hành chứng thực nguồn gốc build (SLSA build provenance attestation) cho artifact triển khai.                                                                                                                                                                                                                                                                                                 | Bổ sung `actions/attest-build-provenance` (giới hạn `id-token: write`, `attestations: write` ở job release/build tương ứng) để đạt mức provenance có chữ ký.            | 90d  |    Open    |
| **D8-F06** | **P2** | `A03:2025`           | `package.json:86`, `package-lock.json`                                                                       | Gói xác thực cốt lõi `next-auth` đang ở bản prerelease `"^5.0.0-beta.32"` kèm toán tử caret `^`.                                                                                                                                                                                                                                                                                                       | Ghim chính xác `"5.0.0-beta.32"` (bỏ `^`) và theo dõi lộ trình nâng lên bản GA/ổn định của Auth.js v5 khi phát hành.                                                    | 60d  |    Open    |
| **D8-F07** | **P3** | `A03:2025`           | `package.json:41-98`, `.npmrc:2`                                                                             | Toàn bộ `38` dependencies runtime dùng khoảng `^` và `.npmrc:2` tắt kiểm tra `audit=false` cục bộ (hiện được bù trừ bởi `package-lock.json` + `npm ci` + `npm audit` trong CI).                                                                                                                                                                                                                        | Xóa `audit=false` khỏi `.npmrc` và cân nhắc ghim chính xác (`--save-exact`) cho các gói nhạy cảm (`next-auth`, `@supabase/supabase-js`, `zod`).                         | 180d |    Open    |

---

## 3. Phân tích Chuyên sâu & Kịch bản Rủi ro

- **Khoảng trống lớn nhất (`D8-F01` — Security Theater của `allowScripts`)**: Nhiều đội ngũ giả định trường `"allowScripts"` trong `package.json` tự động chặn `postinstall` giống pnpm `onlyBuiltDependencies`, nhưng trên `npm` (`11.21.3`) trường này không tự kích hoạt bảo vệ khi chạy `npm ci` trần. Bổ sung `ignore-scripts=true` ở `.npmrc` và thử nghiệm build sạch sẽ biến chốt chặn `SG-09` từ kiểm tra cấu hình tĩnh thành lớp phòng thủ thực thi.

---

## 4. Các Điểm Đạt Chuẩn (Verified Clean Controls)

- **Ghim bất biến & Least Privilege**: `.github/workflows/ci.yml` khóa `permissions: { contents: read }`, ghim 100% SHA 40 ký tự cho 6 GitHub Actions và `opengrep/opengrep-rules` (`ref: 0f5a85ceab1b82b193d0eaa418784c932d237d68`), kiểm chứng SHA-256 `opengrep_linux_x86` trước `chmod +x`, tắt `upload-release-assets: false` trên `anchore/sbom-action`.
- **Tránh công cụ rủi ro / đòi license trả phí**: Không dùng `aquasecurity/trivy-action` (từng chịu sự cố `CVE-2026-33634`), không đòi `GITLEAKS_LICENSE` hay `SEMGREP_APP_TOKEN`, sử dụng TruffleHog OSS (`--results=verified`) + `npm audit` + CycloneDX SBOM + Opengrep OSS miễn phí.
- **Khóa cấu hình `SG-09` & `SG-10`**: `verify-security-guards.mjs` khóa chặt allowlist `5` gói và quét rò rỉ bí mật trong `.next/static/`.

---

## 5. Lộ trình Khắc phục Ưu tiên & Kiểm chứng Đóng lỗi (Closed-Loop Retest)

1. **Immediate (P0, 3–14d)**: Không có phát hiện `P0`.
2. **Short-term (P1, 30d)**:
   - Vá **D8-F01**: bật `ignore-scripts=true` / `--ignore-scripts` + rebuild chọn lọc `5` gói allowlist; kiểm chứng bằng `npm.cmd run verify` và CI build sạch.
3. **Next Release (P2, 60–90d)**:
   - Thêm lịch cron hàng tuần (**D8-F03**), tạo `.github/dependabot.yml` (**D8-F04**), ghim exact `next-auth` (**D8-F06**), bật Opengrep `--error` sau khi triage baseline (**D8-F02**), và thêm SLSA provenance (**D8-F05**).
4. **Backlog (P3, 180d)**:
   - Gỡ `audit=false` trong `.npmrc` (**D8-F07**).
