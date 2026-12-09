# Quy ước Git và PR

## Nhánh

- `main`: nhánh phát hành; `dev`: nhánh tích hợp. Không commit trực tiếp vào hai nhánh này.
- Nhánh công việc tạo từ `dev` mới nhất theo mẫu `<type>/<scope>-<slug>`, chữ thường ASCII và dấu gạch ngang. Không thêm tiền tố theo tên công cụ hoặc người làm.
- `type`: `feat`, `fix`, `refactor`, `docs`, `chore`.
- `scope`: module hoặc mốc thay đổi, ví dụ `m01`, `frontend`, `backend`, `storage`.
- Ví dụ: `feat/m01-identity-portals`, `fix/admin-totp-redirect`, `docs/storage-policy-v1`.

## Commit và tích hợp

1. Chỉ stage tệp thuộc thay đổi; không commit `.env`, secret, dữ liệu thật hoặc kết quả build/test.
2. Dùng commit message dạng `type(scope): mô tả ngắn`, ví dụ `feat(m01): organize identity and portal foundations`.
3. Trước PR chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Với UI chạy thêm E2E/a11y; với hạ tầng chạy integration/Docker smoke theo `AGENTS.md`. Ghi rõ kiểm thử chưa chạy và trạng thái nghiệm thu trong PR.
4. Mở PR từ nhánh công việc vào `dev`, kiểm tra diff và kết quả CI, rồi merge qua PR. Không coi việc merge vào `dev` là nghiệm thu production hoặc hoàn thành một milestone; milestone chỉ hoàn thành khi tài liệu trạng thái của nó ghi đủ bằng chứng và chủ dự án xác nhận.

Workflow `.github/workflows/branch-name.yml` kiểm tra tên nhánh khi mở PR vào `dev`.
