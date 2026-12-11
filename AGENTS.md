# QLLH — quy ước làm việc

Đọc `docs/HUONG-DAN-AI.md` và ADR trước khi thay đổi kiến trúc.

**Quy tắc lưu trữ bắt buộc:** đọc `docs/01-phan-tich/quy-tac-luu-tru-v1.md` trước mọi thay đổi liên quan đến tệp, media, upload, bài tập/bài nộp, quota, quyền truy cập, bucket/CDN hoặc backup. Đây là bản quy định V1 của chủ dự án; áp dụng cả các lần code tiếp theo, không tự thay giới hạn. R2 Standard là lưu trữ triển khai thật; RustFS hiện tại chỉ dùng local/test. Quyết định này thay thế phần lựa chọn lưu trữ cũ của ADR 0001; xem ADR 0002.

- Phạm vi hiện tại: **M01** (danh tính/workspace, ADR 0003), **M02** (khóa học/lớp/tuyển sinh, ADR 0004) và **M03** (học viên, lịch học, điểm danh, báo vắng, ADR 0006) đã hoàn thành. **M04** (lưu trữ tệp, kho tài liệu, nhật ký buổi học) được chủ dự án đánh dấu hoàn thành ngày 11/12/2026; bảng AT còn thiếu bằng chứng xem `docs/02-tong-quan/m04-trang-thai-trien-khai.md`. Thiết kế đã duyệt ngày 10/12/2026 — làm theo `docs/02-tong-quan/m04-thiet-ke-chi-tiet.md`, ADR 0007 và `docs/02-tong-quan/m04-phan-cong.md`, gồm các quyết định Q01–Q12 ở mục 18; không dùng máy quét virus (ClamAV). Sửa hoặc mở rộng M03 phải giữ đúng `docs/02-tong-quan/m03-thiet-ke-chi-tiet.md` và các quyết định Q01–Q13 ở mục 18; việc còn để ngỏ ghi ở `docs/02-tong-quan/m03-trang-thai-trien-khai.md`. **Tích hợp Google Meet giai đoạn 1** đã được duyệt ngày 10/12/2026 — làm theo `docs/02-tong-quan/google-meet-thiet-ke-chi-tiet.md` và ADR 0008 (Q01–Q06 ở mục 15), chỉ bắt đầu sau khi M04 hoàn thành; giai đoạn 2 (ghi hình/Drive/YouTube) cần thiết kế riêng. Chỉ triển khai nghiệp vụ M05 trở đi khi thiết kế/ADR tương ứng đã được chủ dự án phê duyệt. Mở rộng M02 ngày 10/12/2026 (giáo viên cấp tài khoản học viên với mật khẩu tạm, duyệt đơn là vào lớp): làm theo ADR 0009 và mục 8.11, Q17/Q18 của thiết kế M02. Không seed tài khoản/dữ liệu.
- Mã UI ở `frontend/`; mã máy chủ, database và worker ở `backend/`.
- Env thực tế chỉ ở `frontend/.env` và `backend/.env`; không commit env.
- Giữ modular monolith; tách thư mục không đồng nghĩa với thêm một API server.
- Mỗi thay đổi UI phải hỗ trợ Việt/Trung giản thể và Sáng/Tối/Theo thiết bị.
- Mỗi `page.tsx` dưới `frontend/src/app` phải export `metadata` hoặc `generateMetadata` với tiêu đề tab riêng đã dịch (helper `@/lib/page-metadata`); trang chỉ chuyển hướng thì ghi vào danh sách miễn kèm lý do trong `tests/unit/page-metadata.test.ts`. Xem `docs/08-frontend/README.md`.
- Không thêm dependency cho một chức năng chưa được yêu cầu.
- Chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` trước khi bàn giao; ghi rõ kiểm thử chưa chạy.
- Nhánh làm việc mới dùng `<type>/<scope>-<slug>` (ví dụ `feat/m01-identity-portals`), không thêm tiền tố theo tên công cụ/agent. Tạo từ `dev` mới nhất; đưa thay đổi vào `dev` qua PR sau khi kiểm tra. Xem `docs/05-huong-dan/quy-uoc-git.md`.
