# ADR 0013 — Thay nhật ký buổi học bằng Nhận xét · Chương trình · Tiến độ; tab Điểm danh nhập trực tiếp

Trạng thái: **Accepted**, 11/12/2026. Chủ dự án duyệt kế hoạch cùng [thiết kế chi tiết](../02-tong-quan/m04-nhan-xet-chuong-trinh-thiet-ke.md) và các quyết định Q01–Q11 của thiết kế. ADR này **thay thế phần nhật ký** của [ADR 0007](0007-m04-storage-library-journal.md):

- quyết định 6, chỉ phần `member_journals`;
- quyết định 7;
- quyết định 8, phần ảnh nhật ký.

Pipeline tệp, kho tài liệu và chia sẻ theo phiên bản của ADR 0007 giữ nguyên.

## Bối cảnh

Nhật ký buổi học (M04) mỗi buổi có:

- một tài liệu rich text (Tiptap);
- các bản nháp, bản đăng bất biến và lịch đăng;
- mẫu, ghi chú riêng có đánh giá mục tiêu;
- ảnh riêng không qua kho;
- một hàng đợi worker, cùng projection và trigger SQL riêng.

Giáo viên thấy phần này rối, trùng ý với “Kế hoạch buổi” của M03 và với tab Tài liệu. Hơn nữa, nhật ký không trả lời câu hỏi chính sau mỗi buổi: **từng học viên học thế nào**.

Tab Điểm danh của lớp hiện chỉ là bảng xem. Muốn điểm danh phải mở trang riêng của từng buổi.

Chủ dự án tham khảo một sản phẩm cùng ngành có 4 tab, rồi chọn ngày 11/12/2026:

- làm cả 4 tab: Điểm danh dạng bảng nhập trực tiếp, Nhận xét theo buổi, Chương trình (giáo án) và Tiến độ;
- nhận xét gửi cho học viên qua app và email;
- **xóa hẳn** nhật ký;
- thang 4 mức có thẻ nhanh.

## Quyết định

1. **Nhận xét theo buổi là dữ liệu chính sau buổi học.**
   - Mỗi cặp (buổi, học viên) có một `LessonFeedback` gồm bản nháp và ảnh chụp bản đã gửi.
   - Học viên chỉ đọc ảnh chụp đã gửi, qua projection `member_lesson_feedback()`.
   - Thang 4 mức, quy điểm 1–4, có thẻ nhanh mã cố định. Không rich text, không HTML.
2. **Giáo án là văn bản có cấu trúc**, không rich text.
   - `LessonPlan` mỗi buổi có các trường văn bản thường và danh sách bước.
   - `Lesson.plan` của M03 được chuyển vào `LessonPlan.content`, để chỉ còn một nơi soạn giáo án.
   - ~~Học viên đọc mọi phần trừ ghi chú riêng.~~ Thay bằng [ADR 0015](0015-cong-bo-chuong-trinh-snapshot.md) ngày 12/12/2026: học viên chỉ đọc bản đã công bố; các bước dạy và ghi chú riêng là nội bộ.
3. **Luồng chuẩn: một bộ xử lý, một nguồn dữ liệu.** Soạn giáo án chỉ ở tab Chương trình. Điểm danh ở tab Điểm danh của lớp (chế độ Bảng hoặc Buổi); tab Nhận xét cũng đổi được trạng thái nhưng dùng đúng bộ xử lý và popover đó (`useAttendanceEditing`, `AttendanceCellEditor`), không có logic thứ hai. Mặc định Có mặt (đơn báo vắng đã duyệt là Vắng có phép), đúng M03; giáo viên chỉ đổi ngoại lệ; buổi chỉ có Chưa lưu/Đã lưu. Gửi nhận xét lưu điểm danh trước nếu buổi chưa lưu. Mọi lối vào khác chỉ dẫn tới qua `attendanceHref`; URL `/giaovien/diem-danh/<id>` chỉ chuyển hướng. Quy tắc M03 giữ nguyên:
   - lần lưu đầu của buổi vẫn phải đủ roster; nhập dở nằm trong `AttendanceDraft`;
   - sửa một kết quả đã lưu đi qua `correctAttendanceRow`, bắt buộc có lý do;
   - quá `attendance.edit_window_days` thì là sửa lịch sử.
4. **Email nhận xét là không thiết yếu** theo [ADR 0010](0010-email-policy-resend.md). Một lớp 15 học viên sẽ tốn 15 thư mỗi buổi, vượt hạn mức Resend miễn phí. Thông báo trong app (realtime, [ADR 0012](0012-realtime-sse-notifications.md)) luôn có.
5. **Xóa nhật ký bằng migration**:
   - bỏ bảng, trigger, policy, hàm `member_journals`;
   - bỏ các nhánh journal trong `m04_check_links` và `member_can_read_object`;
   - bỏ cột `nextJournalSeq`;
   - bỏ hàng đợi `m04-journal-publish`;
   - bỏ các dòng `CompletionMaterial` loại JOURNAL.

   Ảnh nhật ký chuyển sang `TRASHED` để job dọn rác có sẵn xóa khỏi bucket và trả quota. Giá trị enum `JOURNAL_IMAGE` được giữ (ngừng dùng), vì bỏ giá trị enum Postgres phải dựng lại kiểu. Gỡ Tiptap, dependency duy nhất M04 đã thêm.

6. **Tab lớp mới:** Tổng quan · Tuyển sinh · Học viên · Lịch học · Điểm danh · Nhận xét · Chương trình · Bài tập (sắp có, M05) · Tiến độ · Học phí (sắp có) · Cài đặt.
   - Tab Tài liệu gộp vào Chương trình: mục “Tổng quát” chứa tài liệu của lớp, mỗi buổi chứa tài liệu của buổi.
   - Tab “Bảng điểm” thành “Tiến độ”.
   - Các link cũ chuyển hướng sang tab mới.

## Hệ quả

- Ít bảng, ít mã và ít dependency hơn nhiều. Không còn nội dung rich text nên không còn bề mặt XSS ở nhật ký.
- Mất khả năng soạn bài giảng có định dạng hoặc ảnh chèn trong nội dung. Tài liệu và ảnh vẫn đi kèm buổi qua kho (`LessonDocument`).
- Dữ liệu nhật ký đã có bị xóa vĩnh viễn. Hệ thống mới chạy từ 10/12/2026, chủ dự án chấp nhận.
- M05 (ADR 0011, đang _Proposed_): bài tập của buổi hiện trong tab Chương trình thay vì trong nhật ký. Câu Q03 của thiết kế M05 được sửa theo.
- Lưu ở cấp ô của bảng điểm danh vẫn tôn trọng `attendanceVersion`. Khi hai giáo viên cùng mở, thao tác đến sau nhận `ATTENDANCE_STALE` và phải tải lại.
