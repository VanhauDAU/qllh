# Architectural Decision Records

| ADR                                             | Quyết định                                                                       |
| ----------------------------------------------- | -------------------------------------------------------------------------------- |
| [0001](0001-project-foundation.md)              | Chốt stack, thư mục, env và giới hạn scaffold                                    |
| [0002](0002-storage-policy-v1.md)               | R2 Standard và quy tắc lưu trữ V1 bắt buộc                                       |
| [0003](0003-m01-identity-tenancy.md)            | Kiến trúc danh tính và tenant M01                                                |
| [0004](0004-m02-admissions-capacity.md)         | Coordinator sức chứa, giữ chỗ, ngữ cảnh RLS tuyển sinh M02                       |
| [0005](0005-production-deploy-r2-no-scanner.md) | Production giai đoạn đầu: R2, không ClamAV, backup R2                            |
| [0006](0006-m03-schedule-attendance.md)         | Lịch theo múi giờ, chống trùng, quyền học viên theo lịch sử, điểm danh M03       |
| [0007](0007-m04-storage-library-journal.md)     | M04: pipeline tệp không máy quét, chia sẻ theo phiên bản, nhật ký JSON           |
| [0008](0008-google-meet-integration.md)         | Google Meet giai đoạn 1: kết nối Google theo workspace                           |
| [0009](0009-student-account-provisioning.md)    | Giáo viên cấp tài khoản học viên (mật khẩu tạm), duyệt đơn là vào lớp            |
| [0010](0010-email-policy-resend.md)             | Gửi email qua Resend, chỉ email thiết yếu (`EMAIL_POLICY`) giai đoạn đầu         |
| [0011](0011-m05-assignments-grading.md)         | M05: bản đề bất biến, đối tượng giao, điểm chính thức đã trả                     |
| [0012](0012-realtime-sse-notifications.md)      | Realtime: SSE + LISTEN/NOTIFY, âm báo giọng Pinky, cài đặt theo thiết bị         |
| [0013](0013-thay-nhat-ky-bang-nhan-xet.md)      | Thay nhật ký bằng Nhận xét · Chương trình · Tiến độ; Điểm danh nhập trực tiếp    |
| [0014](0014-che-do-giang-day.md)                | Chế độ giảng dạy: một trang cho một buổi, ghép lại bộ xử lý có sẵn               |
| [0015](0015-cong-bo-chuong-trinh-snapshot.md)   | Công bố chương trình bằng bản chốt bất biến, hẹn giờ; thay Q06 của thiết kế 0013 |
| [0016](0016-m05-hen-giao-ban-da-chot.md)        | Hẹn giao bài tập bằng bản chốt, giữ nháp và xác nhận lại các lịch cũ             |
| [0017](0017-m05-bai-tap-tuong-tac.md)           | Bài tập tương tác M05, nhập câu hỏi XLSX, chấm và trả theo câu                   |
