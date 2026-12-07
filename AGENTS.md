# QLLH — quy ước làm việc

Đọc `docs/HUONG-DAN-AI.md` và ADR trước khi thay đổi kiến trúc.

- Phạm vi hiện tại: **chỉ dựng khung**, không tự triển khai nghiệp vụ hoặc seed tài khoản/dữ liệu.
- Mã UI ở `frontend/`; mã máy chủ, database và worker ở `backend/`.
- Env thực tế chỉ ở `frontend/.env` và `backend/.env`; không commit env.
- Giữ modular monolith; tách thư mục không đồng nghĩa với thêm một API server.
- Mỗi thay đổi UI phải hỗ trợ Việt/Trung giản thể và Sáng/Tối/Theo thiết bị.
- Không thêm dependency cho một chức năng chưa được yêu cầu.
- Chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` trước khi bàn giao; ghi rõ kiểm thử chưa chạy.
