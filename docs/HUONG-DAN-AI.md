# Hướng dẫn cho AI và người triển khai

## Phạm vi hiện tại

Chỉ dựng khung. Không tự thêm nghiệp vụ tuyển sinh, lớp học, tài liệu, bài tập, học phí, tài khoản demo hoặc thanh toán. Màn hình mẫu phải ghi rõ là bản xem trước. Thương hiệu “Lớp nhỏ” chỉ là tên làm việc, chưa phải tên chính thức.

## Ranh giới mã nguồn

- `frontend/src`: routes, components và server adapters mỏng.
- `frontend/ui`: primitives từ Base UI, kiểu shadcn Nova, CSS tokens.
- `frontend/i18n`: từ điển locale.
- `backend/src`: adapter auth, worker và các module nghiệp vụ tương lai.
- `backend/domain`: shared contracts an toàn để import vào browser.
- `backend/database`, `backend/services`: server-only. Không import trực tiếp vào client component.
- Env chỉ ở hai thư mục frontend/backend; `.env.example` là mẫu để commit, `.env` không commit. Compose dùng `--env-file`, không đặt `.env` tại root.

## Khi phát triển tiếp

Đọc nhóm docs liên quan và ADR. Triển khai nghiệp vụ chỉ khi người dùng yêu cầu. Chỉ tách API server khi có quyết định mới. Dùng transaction cho thay đổi cần đồng nhất; không tin workspace ID do client gửi. UI phải có Việt/Trung giản thể, cả hai theme và kiểm tra mobile.

## Xác minh

Lint, typecheck, unit, production build. Với thay đổi hạ tầng chạy thêm integration và Docker smoke test. Với thay đổi UI chạy E2E/a11y; không báo đã chạy khi chưa chạy. Không dùng dữ liệu thật để kiểm thử.
