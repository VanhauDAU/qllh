# Phân tích và phạm vi

Nguồn yêu cầu: bản kế hoạch Word ngày 07/12/2026 do người dùng cung cấp. Bổ sung mới nhất: chỉ dựng khung, hai thư mục frontend/backend, env riêng, docs theo nhóm.

Quy định bổ sung bắt buộc ngày 08/12/2026: [Quy tắc lưu trữ tệp và media V1](quy-tac-luu-tru-v1.md). Các lần code tiếp theo phải giữ đầy đủ bảng giới hạn và quy tắc bảo mật/vòng đời trong tài liệu này.

Hệ thống dự kiến gồm Admin chỉ quản lý giáo viên; giáo viên có không gian riêng; học viên chỉ xem lớp và kết quả của mình; trang giới thiệu công khai không lộ dữ liệu nội bộ.

Thứ tự phát triển tương lai: nền tảng → tuyển sinh → vận hành lớp → nội dung/kết quả → học phí/trang kéo thả. M01 (nền tảng) đã hoàn thành ngày 09/12/2026; M02 tuyển sinh (khóa, lớp, đơn đăng ký, lời mời, danh sách chờ, giữ chỗ 48 giờ) đã hoàn thành ngày 10/12/2026. M03 vận hành lớp (học viên, lịch theo múi giờ, điểm danh, báo vắng) đã hoàn thành ngày 10/12/2026. M04 lưu trữ tệp, kho tài liệu và nhật ký buổi học đã duyệt thiết kế ngày 10/12/2026 (không dùng máy quét virus), chưa được code. Học phí có 5 hình thức thu kèm chính sách thu và lựa chọn cách đóng của từng học viên (M02 Q14/Q15, chỉ cấu hình); quy trình thu đề xuất cho M06 ở [tài liệu học phí](../02-tong-quan/hoc-phi-q14-quy-trinh.md). Ghi nhận học phí thủ công là yêu cầu tương lai, chưa phải tính năng đã hoàn thành.
