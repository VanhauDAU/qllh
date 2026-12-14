# ADR 0006 — Lịch học, điểm danh và quyền học viên theo lịch sử M03

Trạng thái: Accepted, 10/12/2026. Chủ dự án duyệt cùng [thiết kế chi tiết M03](../02-tong-quan/m03-thiet-ke-chi-tiet.md) và các quyết định Q01–Q13 của thiết kế.

## Bối cảnh

M03 mở vận hành lớp (SRS nhóm 10–12, `AT-014`–`AT-018`): trạng thái học viên tạm nghỉ/quay lại/thôi học, lịch lặp theo múi giờ, link học online, điểm danh và báo vắng. Đây là milestone đầu tiên có dữ liệu phụ thuộc **thời gian** (buổi học theo múi giờ và DST, quyền theo trạng thái tại một thời điểm), có **bí mật cấp cho học viên** (link họp), và có **học viên ghi dữ liệu** vào workspace của giáo viên. M02 đã có coordinator sức chứa, `MembershipChange` với `effectiveAt`, completion registry, link lớp mã hóa và các ngữ cảnh RLS hẹp ([ADR 0004](0004-m02-admissions-capacity.md)).

## Quyết định

1. Thêm ba module backend `students`, `schedule`, `attendance` trong modular monolith; gọi nhau bằng service function cùng transaction, không HTTP nội bộ, không thêm API server.
2. Buổi học lưu `startsAt`/`endsAt` (UTC, khoảng nửa mở) cùng múi giờ IANA gốc và giờ địa phương gốc. Lịch lặp được mở rộng theo giờ địa phương; giờ thiếu/trùng do DST luôn trả về để giáo viên chọn. Chuyển đổi dùng `Intl` của Node, **không thêm dependency** múi giờ hoặc rrule.
3. Không trùng lịch được bảo đảm bởi kiểm tra dưới khóa hàng `Workspace` **và** exclusion constraint `btree_gist` trên `(workspaceId, tstzrange(startsAt, endsAt, '[)'))` cho buổi `SCHEDULED`/`COMPLETED`. Buổi nháp chỉ cảnh báo.
4. Mọi thay đổi trạng thái membership đi qua coordinator `withCapacityLock` của M02 và ghi `MembershipChange`; quyền học viên và đủ điều kiện điểm danh được tính từ lịch sử trạng thái tại thời điểm liên quan (giờ bắt đầu buổi), không từ trạng thái hiện tại. Không có job tự kích hoạt lại membership.
5. Học viên không có quyền đọc trực tiếp bảng `Lesson`. Lịch và link học chỉ đi qua hàm projection `SECURITY DEFINER` có `search_path` cố định, áp dụng quy tắc quyền theo trạng thái và cửa sổ tham gia bằng giờ database.
6. Học viên ghi dữ liệu (báo vắng, yêu cầu tạm nghỉ/quay lại/thôi học, đối soát, click tham gia) bằng ngữ cảnh RLS hẹp mới `MEMBER`, gắn với một `app.membership_id` đã được service xác minh thuộc tài khoản; không cấp quyền ghi chung cho vai trò `STUDENT`.
7. Với học viên, link họp chỉ được giải mã trong lệnh tham gia đã qua kiểm tra và trả về bằng redirect `303` không cache. Giáo viên chủ workspace thấy link đầy đủ trong cổng giáo viên (Q13). Ở mọi trường hợp link không bao giờ nằm trong email, `.ics`, export, thông báo, revision hay log. Click tham gia được ghi nhận nhưng không dùng làm điểm danh.
8. Điểm danh chỉ được tạo khi giáo viên lưu toàn danh sách; lưu dùng optimistic concurrency cấp buổi, xung đột trả lỗi thay vì ghi đè. Nháp, báo vắng và đối soát là thực thể riêng, không tự sinh hay tự sửa kết quả điểm danh.
9. Nhắc lịch và nhắc điểm danh được sinh bởi sweeper đọc dữ liệu thật trong database, chống trùng bằng bảng `ReminderDispatch` gắn `lessonVersion`; không dựa vào timer trong bộ nhớ hay job hẹn giờ cố định, để đổi lịch và khôi phục backup không gửi nhắc sai.
10. M03 đăng ký hiệu ứng kết thúc lớp vào completion registry M02 (hủy buổi tương lai, hủy báo vắng/yêu cầu đang mở); mở lại lớp không khôi phục chúng.
11. Bổ sung ngày 14/12/2026 theo quyết định chủ dự án. Giáo viên có thể ẩn buổi đã hủy khỏi lịch. Giữ hàng `Lesson` và các quan hệ để bảo toàn hồ sơ. Projection lịch học viên dùng `member_schedule_lessons` để lọc các buổi ẩn sau khi áp dụng đầy đủ quyền của `member_lessons`. Thao tác hiện lại chỉ đổi hiển thị. Khôi phục buổi tiếp tục tuân thủ quy tắc lịch hiện hành.

## Hệ quả

- Migration M03 cần SQL thủ công: extension `btree_gist`, exclusion constraint, partial unique, constraint trigger cùng lớp, trigger bất biến cho revision, RLS ngữ cảnh `MEMBER`, hai hàm projection `member_lessons`/`member_lesson_join`. Role migration cần quyền tạo extension; nếu môi trường không cho phép, ghi ngoại lệ và chỉ còn lớp kiểm tra dưới khóa.
- Logic “trạng thái tại thời điểm” tồn tại ở cả TypeScript và SQL (hàm projection) nên phải có bộ ca test dùng chung để hai bên không lệch.
- Mọi đường ghi `Lesson` công bố/đổi giờ phải khóa `Workspace`; mọi đường ghi membership phải qua coordinator; có test race với PostgreSQL thật.
- Cần test quét payload outbox/thông báo/`.ics`/CSV để bảo đảm không lọt link họp.
- Hàm múi giờ tự viết trên `Intl` phải có test DST cho nhiều múi giờ; nếu sau này runtime có `Temporal` ổn định có thể thay thế mà không đổi dữ liệu lưu.

## Liên kết

- [Thiết kế chi tiết M03](../02-tong-quan/m03-thiet-ke-chi-tiet.md)
- [Thiết kế chi tiết M02](../02-tong-quan/m02-thiet-ke-chi-tiet.md)
- [ADR 0004](0004-m02-admissions-capacity.md)
- [ADR 0003](0003-m01-identity-tenancy.md)
