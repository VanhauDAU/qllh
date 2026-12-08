# QLLH — quy ước làm việc

Đọc `docs/HUONG-DAN-AI.md` và ADR trước khi thay đổi kiến trúc.

**Quy tắc lưu trữ bắt buộc:** đọc `docs/01-phan-tich/quy-tac-luu-tru-v1.md` trước mọi thay đổi liên quan đến tệp, media, upload, bài tập/bài nộp, quota, quyền truy cập, bucket/CDN hoặc backup. Đây là bản quy định V1 của chủ dự án; áp dụng cả các lần code tiếp theo, không tự thay giới hạn. R2 Standard là lưu trữ triển khai thật; RustFS hiện tại chỉ dùng local/test. Quyết định này thay thế phần lựa chọn lưu trữ cũ của ADR 0001; xem ADR 0002.

- Phạm vi hiện tại: **khung + M01 nền tảng danh tính/workspace** theo ADR 0003; không tự triển khai nghiệp vụ milestone sau hoặc seed tài khoản/dữ liệu.
- Mã UI ở `frontend/`; mã máy chủ, database và worker ở `backend/`.
- Env thực tế chỉ ở `frontend/.env` và `backend/.env`; không commit env.
- Giữ modular monolith; tách thư mục không đồng nghĩa với thêm một API server.
- Mỗi thay đổi UI phải hỗ trợ Việt/Trung giản thể và Sáng/Tối/Theo thiết bị.
- Không thêm dependency cho một chức năng chưa được yêu cầu.
- Chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` trước khi bàn giao; ghi rõ kiểm thử chưa chạy.
- Nhánh làm việc mới dùng `<type>/<scope>-<slug>` (ví dụ `feat/m01-identity-portals`), không thêm tiền tố theo tên công cụ/agent. Tạo từ `dev` mới nhất; đưa thay đổi vào `dev` qua PR sau khi kiểm tra. Xem `docs/05-huong-dan/quy-uoc-git.md`.
