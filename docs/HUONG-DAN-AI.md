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

## Quy tắc lưu trữ bắt buộc

Đọc và tuân thủ toàn bộ [Quy tắc lưu trữ V1](01-phan-tich/quy-tac-luu-tru-v1.md) trước khi sửa các phần tệp/media, upload, tài liệu, bài tập/bài nộp, quota, phân quyền tệp, CDN hoặc backup. Các bảng giới hạn trong đó là nguồn quyết định của dự án; không thay bằng mặc định thư viện hoặc chỉ kiểm tra ở frontend.

R2 Standard lưu tệp thật, PostgreSQL lưu metadata/quyền/phiên bản; tách bucket public/private. Tệp mặc định riêng tư, kiểm tra extension/MIME/chữ ký/nội dung/dung lượng và quét mã độc trước truy cập; quota khởi điểm 5 GB/không gian kiểm tra tại backend. Signed URL 1–5 phút, quyền theo workspace/lớp/trạng thái học/từng bài. Luôn áp dụng giới hạn thấp hơn giữa loại tệp và chức năng, giữ đúng quy tắc phiên bản/bài nộp và sao lưu độc lập.

RustFS hiện tại chỉ là hạ tầng local/test. [ADR 0002](adr/0002-storage-policy-v1.md) thay thế lựa chọn lưu trữ cũ. Chưa tự chuyển hạ tầng hoặc triển khai upload khi người dùng mới yêu cầu ghi nhận quy tắc; ghi rõ khoảng trống của scaffold thay vì coi đã đáp ứng quy định.

## Xác minh

Lint, typecheck, unit, production build. Với thay đổi hạ tầng chạy thêm integration và Docker smoke test. Với thay đổi UI chạy E2E/a11y; không báo đã chạy khi chưa chạy. Không dùng dữ liệu thật để kiểm thử.
