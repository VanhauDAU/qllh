# ADR 0015 — Công bố chương trình bằng bản chốt bất biến, tách khỏi bản soạn

Trạng thái: **Accepted**, 12/12/2026. Chủ dự án giao triển khai theo đúng quy trình của [đặc tả công bố chương trình](../02-tong-quan/m04-cong-bo-chuong-trinh-thiet-ke.md) phiên bản 1.0 bằng yêu cầu trực tiếp ngày 12/12/2026, gồm các quyết định D01–D24 ở mục 2. Số 0014 đã dùng ở nhánh `feat/m04-teaching-mode`.

ADR này **thay thế Q06** của [thiết kế Nhận xét · Chương trình](../02-tong-quan/m04-nhan-xet-chuong-trinh-thiet-ke.md) và ý cuối quyết định 2 của [ADR 0013](0013-thay-nhat-ky-bang-nhan-xet.md) (“Học viên đọc mọi phần trừ ghi chú riêng”). Phần còn lại của ADR 0013 giữ nguyên.

## Bối cảnh

Học viên đang đọc thẳng `LessonPlan` và `ClassSyllabus` đang soạn. Giáo viên tự lưu câu nào thì học viên thấy câu đó. Vì vậy không soạn trước cả khóa được mà không lộ bài, và không sửa bài đã mở một cách yên tâm. Các bước dạy, thường chứa đáp án, cũng đang công khai.

## Quyết định

1. **Bản soạn và bản công bố là hai dữ liệu khác nhau.** `LessonPlan`, `ClassSyllabus` chỉ là bản soạn. Học viên chỉ đọc bản chốt bất biến (`LessonPlanPublicRevision`, `ClassSyllabusPublicRevision`) qua con trỏ `LessonPlanPublication`, `ClassSyllabusPublication`. Projection SQL không bao giờ đọc bản soạn thay thế, kể cả khi chưa có bản chốt.
2. **Năm trường công khai:** `title`, `objectives`, `content`, `preparation`, `studentNotes`. `steps` và `teacherNote` luôn nội bộ; bảng bản chốt không có cột cho chúng.
3. **Hẹn giờ luôn ghim bản đã chốt lúc xác nhận** (`LessonPlanRelease.revisionId`). Worker không đọc bản soạn. Mỗi buổi có tối đa một yêu cầu PENDING, do unique index một phần bảo đảm.
4. **Xác nhận hai bước:** xem trước cấp token ký HMAC (5 phút, gắn người dùng, workspace, lớp, hành động, phiên bản, mã băm nội dung), rồi thực hiện. Token không phải quyền: máy chủ khóa và kiểm lại mọi điều kiện.
5. **Thứ tự khóa dùng chung với M02/M03:** Workspace → Classroom → Lesson theo ID → con trỏ công bố/yêu cầu/bản soạn. Đường ghi bản soạn khóa cùng hàng Lesson (tổng quan: hàng Classroom).
6. **Khóa workspace hủy lịch chờ bằng trigger DB** khi `Workspace.status` rời `ACTIVE`. Trạng thái workspace đổi ở nhiều lệnh M01; đặt ở DB thì không lệnh nào bỏ sót và việc hủy nằm đúng trong transaction khóa, nên khóa rồi mở giữa hai lượt worker không làm lịch cũ chạy lại.
7. **Thời gian:** hàng đợi `m04-program-releases` chạy mỗi 60 giây, mỗi lượt tối đa 50 yêu cầu, mỗi yêu cầu một transaction. Lỗi tạm thời thử lại sau 1, 2, 4, 8, 16, 30 phút (giữ 30), đủ 10 lần thì FAILED.
8. **Lịch sử dùng `AuditEvent`** (tiền tố `m04.program.`). Bảng này không có job xóa theo thời hạn nên đủ giữ lịch sử trong vòng đời lớp; không tạo bảng sự kiện song song. Metadata chỉ có định danh, số bản, mốc, lý do.
9. **Realtime:** thêm `program_draft_changed` chỉ gửi giáo viên; `program_changed` chỉ phát khi công bố. Không tạo Notification, email hay âm báo.
10. **Migration chuyển đổi không quay lui bằng mã cũ** (`@rollback unsafe`). Nội dung đang công khai được chốt thành bản 1 (`origin = MIGRATION`); `steps` không được chép sang.

## Hệ quả

- Học viên không còn thấy “Các bước dạy”. Giáo viên muốn cho học viên xem phần nào thì chuyển sang Nội dung bài học rồi công bố lại; cần ghi trong thông báo phát hành.
- Chuyển đổi phải dừng ghi và worker cũ, sao lưu, migrate rồi mới mở web và worker mới. Sự cố sau chuyển đổi sửa tiến (forward fix) hoặc phục hồi bản sao lưu có xác nhận của chủ dự án.
- Có thêm sáu bảng và một hàng đợi, đổi lại quyền đọc của học viên được kiểm ở SQL, không phụ thuộc giao diện.
- Quyền tài liệu (`DocumentShare`) độc lập: công bố không cấp, ẩn không thu hồi tài liệu.
