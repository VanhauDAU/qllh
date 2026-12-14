# ADR 0016 — Hẹn giao bài tập bằng bản đã chốt

Trạng thái **Accepted**, 12/12/2026. Bổ sung mục 8.2 và 8.14 của [thiết kế M05](../02-tong-quan/m05-thiet-ke-chi-tiet.md) và [ADR 0011](0011-m05-assignments-grading.md).

## Quyết định

- **D03.** Xác nhận hẹn tạo một bản đã chốt. Lưu nháp không đổi bản hẹn. Cập nhật hẹn cần xác nhận, kiểm phiên bản bài, mã bản nháp và mã lịch hiện tại. Nếu công bố ngay khi có hẹn, giáo viên chọn bản đã hẹn hoặc bản đang soạn.
- **D04.** Bài cả lớp giao cho người đang học lúc tới giờ. Bài riêng chốt danh sách lúc hẹn, chỉ giao cho người trong danh sách vẫn đang học lúc mở bài.
- **D05.** Chốt tiêu đề, đề, liên kết, loại bài, phạm vi, buổi, hạn, quy tắc nộp muộn, cách nộp, cách chấm, thang điểm, phiên bản tệp và cờ thông báo. Hạn phải hợp lệ khi hẹn và khi giao. Hạn đã qua thì dừng lịch và báo giáo viên. Workspace khóa thì bỏ qua lượt và kiểm lại khi mở khóa.
- **D09.** Hủy buổi dừng các lịch hẹn gắn với buổi đó, giữ nháp, báo giáo viên với lý do `LINKED_LESSON_CANCELLED`. Bài đã giao giữ nguyên. Khôi phục buổi không hồi sinh lịch hẹn.
- **D30.** Xóa giờ của các lịch cũ, giữ nháp, ghi nhật ký và báo giáo viên với lý do `POLICY_MIGRATION_RECONFIRM` để xác nhận lại.
- Khi giao bản đã hẹn, phần đề đang soạn khác bản giao được giữ làm bản nháp sửa đề. Cấu hình giao đang soạn khác bản giao được giữ để giáo viên xem và xử lý riêng.

## Database và thứ tự khóa

`AssignmentRelease` lưu lịch, bản chốt và trạng thái `PENDING`, `PUBLISHED`, `CANCELLED`, `SUPERSEDED`, `FAILED`. Chỉ một lịch chờ trên một bài. `AssignmentReleaseAttachment` trỏ tới từng phiên bản tệp theo thứ tự và giữ tệp trong phạm vi sử dụng khi lịch đang chờ. Hai bảng tách biệt với các bản đề học viên đọc. Khi xây bản chốt, tạo lịch, ghi tệp rồi niêm phong trong một transaction. Trigger khóa nội dung, cấu hình và tệp của bản đã chốt. Khi giao mới ghi bản đề M05 bất biến qua cùng đường `publishIn`. Cách này giữ nguyên số thứ tự và quyền của bản đề M05.

Hai bảng dùng khóa ngoại ghép theo workspace, FORCE RLS và chỉ cấp quyền ghi cần thiết. Quyền SYSTEM xuyên workspace chỉ dùng để lấy danh sách lịch tới giờ. Chỉ gửi tín hiệu lịch hẹn cho giáo viên. Sau khi giao thì các đường đọc của học viên tiếp tục dùng `AssignmentTarget` và bản hiện hành hoặc bản gắn với bài nộp. Lịch kết thúc giữ dấu vết; khi chuyển bài nháp vào Thùng rác thì hủy lịch đang chờ. Nhật ký giữ sự kiện hủy sau khi xóa vĩnh viễn.

Workspace → Lớp/Membership → Bài → Lịch/Tài liệu → Đối tượng/Bài nộp. Lệnh hủy buổi hoặc kết thúc lớp đã khóa lớp trước khi gọi hiệu ứng M05. Worker giữ khóa chia sẻ lớp trước khi khóa bài và đọc trạng thái buổi, tránh vòng khóa ngược với lệnh hủy buổi. Worker kiểm lại mã lịch và số lần thử dưới khóa trước khi ghi lỗi; bản hẹn mới không bị lần chạy cũ tác động. Số lần thử và giãn cách theo ADR 0015.

## Nâng cấp và quay về bản trước

Dừng worker cũ trong lúc đổi phiên bản để tránh thực thi lịch cũ trước khi D30 hoàn tất. Chạy câu đếm chỉ đọc sau và thống nhất với giáo viên có lịch cần xác nhận lại.

```sql
SELECT count(*) AS old_schedules
FROM "Assignment"
WHERE status = 'DRAFT' AND "scheduledPublishAt" IS NOT NULL;
```

Migration in số lịch đã hủy và ghi thông báo trong cùng transaction. Giữ schema mới nếu quay về mã cũ. Mã mới không ghi cột giờ cũ, nên worker cũ bỏ qua các lịch đã chốt. Bản ghi lịch chờ giữ nguyên khi quay về mã mới, khi đó worker kiểm lại điều kiện hiện hành. Nếu chuyển sang mã cũ để sửa hoặc công bố bài, thao tác xảy ra trên luồng quản lý của mã cũ; khi quay lại cần kiểm lại các lịch còn chờ. Khôi phục backup trước khi migrate là cách lấy lại các lịch cũ đã hủy theo D30, chỉ dùng theo quyết định vận hành của chủ dự án.
