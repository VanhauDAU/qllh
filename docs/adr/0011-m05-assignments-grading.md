# ADR 0011 — M05: bài tập có bản đề bất biến, đối tượng giao ghi thành hàng, điểm chính thức theo bản đã trả

Trạng thái: **Proposed**, 11/12/2026. Chờ chủ dự án duyệt cùng [thiết kế chi tiết M05](../02-tong-quan/m05-thiet-ke-chi-tiet.md) và trả lời Q01–Q14 của thiết kế. Chưa được code nghiệp vụ M05 trước khi ADR này chuyển sang Accepted.

## Bối cảnh

M05 mở bài tập, bài nộp và chấm điểm (SRS chương 16–17, `AT-024`–`AT-026`; cổng "bài nộp, revision, trả và đối soát"). Nền đã có:

- pipeline tệp chung không máy quét, dự trữ quota có hạn, phục vụ tệp kiểm quyền mỗi yêu cầu, chia sẻ theo phiên bản, nội dung JSON có schema và trình soạn Tiptap ([ADR 0007](0007-m04-storage-library-journal.md));
- trạng thái membership, quyền học viên theo lịch sử, lesson hooks ([ADR 0006](0006-m03-schedule-attendance.md));
- completion registry và `CompletionMode` ([ADR 0004](0004-m02-admissions-capacity.md)).

Yêu cầu khó của M05: hạn do máy chủ quyết định; người vào lớp sau chỉ nhận bài còn hạn; thay bài trước hạn mà không mất bài cũ khi tệp mới lỗi; nộp lại giữ bài và điểm cũ; sửa đề sau khi có bài nộp; điểm chính thức không bao giờ là nháp; học viên được nộp tệp lên kho của giáo viên.

## Quyết định

1. **Hai module trong modular monolith:** `assignments` và `grading` (`backend/services/src/m05`), route `/api/m05`. Không thêm API server, không thêm dependency.
2. **Đề bài có bản bất biến.** `Assignment` giữ con trỏ bản nháp và bản hiện hành; bản đã công bố không sửa được (trigger). Sửa đề tạo bản mới, giáo viên phân loại "Sửa lỗi nhỏ" hay "Đổi yêu cầu"; mỗi lần nộp ghim bản đề lúc nộp. Chế độ và thang chấm nằm trong bản đề, khóa khi đã có kết quả.
3. **Đối tượng giao được ghi thành hàng** (`AssignmentTarget` theo membership) lúc công bố và qua **membership hook** mới (gọi ở mọi đường membership chuyển sang `ACTIVE`). Chỉ giao bài còn mở và chưa hết hạn; không tự gia hạn.
4. **Hạn hiệu lực tính lúc đọc** từ hạn nộp lại đang mở, hạn cá nhân, hạn chung; mọi so sánh dùng giờ database. Hàm thuần dùng chung cho service, projection và giao diện.
5. **Bài nộp gồm nhiều lần nộp** (`DRAFT → SUBMITTED → SUPERSEDED | RETAINED`). Nộp là một transaction khóa bài nộp, chỉ đổi con trỏ khi mọi tệp `READY`; tệp bị bỏ chỉ thành mồ côi sau commit. Tệp dùng chung giữa các lần nộp bằng tham chiếu.
6. **Học viên tải tệp qua pipeline M04** (mục đích `SUBMISSION_FILE`) trong ngữ cảnh học viên; quota tính vào workspace của giáo viên; giới hạn S13-C áp ở guard.
7. **Tệp đề bài là phiên bản tài liệu kho** (ghim phiên bản); học viên đọc qua grant đề bài, độc lập với chia sẻ lớp (R-07). Thu hồi chia sẻ lớp cảnh báo grant đề bài còn hiệu lực.
8. **Kết quả là các bản chấm bất biến sau khi trả.** Điểm chính thức = bản đã trả mới nhất của lần nộp còn hiệu lực/được giữ mới nhất. Không trung bình, không trọng số, không xếp hạng, không điểm 0 giả. Ghi chú riêng ở bảng riêng.
9. **Học viên chỉ đọc qua projection SQL** và chỉ ghi qua hàm `SECURITY DEFINER` kiểm membership; bài riêng không lộ tồn tại với người khác.
10. **Đổi so với thiết kế database V1:** không tạo `JournalAssignment` (bài tập hiện trong nhật ký theo liên kết buổi, như Tài liệu buổi ở M04 Q13 — chờ Q03); ghi chú riêng gắn với lần nộp thay vì từng bản chấm; thêm `AssignmentDueChange` để có lịch sử đổi hạn.

## Hệ quả

- Cần sửa nền: membership hook ở M02/M03, đường tải lên cho học viên ở storage M04, kiểm tra tham chiếu phiên bản (nơi dùng, thùng rác, xóa vĩnh viễn) tính bài tập, `deleteDraftLesson` tính bài tập, nhóm dung lượng "Bài nộp" trên đồng hồ quota (thiết kế mục 19).
- **Rủi ro chấp nhận mới:** học viên (không chỉ giáo viên) tải tệp lên mà không có máy quét virus; tệp chỉ tới giáo viên của lớp và đi qua cùng các lớp kiểm tra của ADR 0007. Học viên có thể dùng dung lượng của giáo viên; giới hạn bằng S13-C và số lần tự thay bài.
- Số bản ghi tăng theo (số bài × số học viên); truy vấn bảng điểm cần index theo lớp/membership và tính điểm chính thức bằng một truy vấn.
- Bỏ `JournalAssignment` lệch thiết kế database V1; nếu chủ dự án chọn phương án khác ở Q03 thì thêm lại bảng này.
