# M03 — Trạng thái triển khai

Trạng thái: **Đã hoàn thành** (10/12/2026, chủ dự án xác nhận bằng việc merge PR #57 nghiệm thu M03-08, nhánh `test/m03-acceptance`, commit `af08829`). Mã nghiệp vụ M03 đã vào `dev` qua các PR của M03-00 đến M03-07, sau đó là PR #52 (UX điểm danh), PR #53 (đóng các mục còn dở) và PR #54 (thông báo N22 cho báo vắng, điểm danh và đối soát).

Thiết kế: [thiết kế chi tiết M03](m03-thiet-ke-chi-tiet.md), [ADR 0006](../adr/0006-m03-schedule-attendance.md). Chi tiết từng phần: [phân công](m03-phan-cong.md), [nhật ký Claude](m03-nhat-ky-claude.md).

Giống M01 và M02, đây là chứng nhận trên hạ tầng local/CI, chưa phải production-ready. Cổng production vẫn là E5 và `M01-A06`.

## Đã triển khai

- **Nền (M03-00, M03-01):**
  - Schema và các migration `202612110001_m03_foundation`, `202612110301_m03_schedule_student_conflicts`, `202612110401_m03_member_link_check`, `202612110501_m03_draft_cleanup`.
  - Ràng buộc không trùng giờ `lesson_no_overlap` theo workspace, áp dụng cho buổi `SCHEDULED`/`COMPLETED`.
  - Mã buổi tuần tự theo lớp; ngữ cảnh RLS `MEMBER` cho thao tác ghi của học viên; hàm `member_lessons` và `member_lesson_join`.
  - Lịch sử membership chỉ ghi thêm, không xóa; registry hook buổi học và hiệu ứng khi kết thúc lớp.
- **Học viên (STUDENT):**
  - Danh sách một dòng cho mỗi học viên của workspace, tìm/lọc/thao tác hàng loạt/xuất CSV, hồ sơ 8 tab, ghi chú riêng và nhãn.
  - Tạm nghỉ (giữ hoặc trả chỗ), quay lại (lớp đầy thì báo `CLASS_FULL` và vẫn giữ `PAUSED`), thôi học.
  - Yêu cầu tạm nghỉ/quay lại/thôi học do học viên gửi và giáo viên xử lý; sửa lịch sử membership có xem trước; nhắc khi tạm nghỉ dài.
- **Lịch học (SCHEDULE):**
  - Lịch lặp theo tuần, tính theo múi giờ IANA: bỏ qua ngày nghỉ mà không trừ số buổi, bắt buộc chọn khi gặp DST, xem trước có hash (`PREVIEW_STALE`), cảnh báo khi hai buổi cách nhau dưới `schedule.min_gap_warning_minutes`, báo trùng giờ với học viên.
  - Buổi lẻ, buổi bù, buổi thêm; công bố từng buổi hoặc hàng loạt; sửa một buổi hoặc cả chuỗi về sau (chuỗi được tách); hủy, khôi phục, hoàn thành, mở lại; xóa buổi nháp.
  - Ngày nghỉ của hệ thống (Admin) và của workspace; sinh buổi nháp từ lịch dự kiến của lớp (Q10).
  - Lịch tuần và danh sách cho giáo viên; lịch và "Vào lớp" của học viên: server kiểm tra cửa sổ −15 phút đến `endsAt` + 30 phút theo giờ DB rồi chuyển hướng 303 tới link họp, link không bao giờ nằm trong HTML/JSON; trang chờ; tải `.ics` không chứa link.
  - Khi kết thúc lớp: hủy các buổi tương lai, xóa nháp, cảnh báo các buổi chưa điểm danh hoặc chưa hoàn thành ngay trong hộp thoại kết thúc lớp.
- **Điểm danh và báo vắng (ATTENDANCE):**
  - Roster xác định theo lịch sử membership (`PAUSED` giữa kỳ bị loại khỏi roster và mẫu số).
  - Lưu nháp; lưu toàn danh sách với `ATTENDANCE_STALE` khi hai tab cùng lưu.
  - Sửa cần lý do; quá `edit_window_days` phải xác nhận điều chỉnh lịch sử. Vô hiệu kết quả có lý do. Ghi chú nội bộ chỉ giáo viên thấy.
  - Báo vắng của học viên: chọn nhiều buổi, sửa, rút, xác nhận lại khi buổi đổi giờ. Giáo viên có thể ghi thay. Duyệt hoặc từ chối không tạo kết quả điểm danh.
  - Đối soát: học viên mở hoặc rút; giáo viên trả lời và sửa kết quả trong cùng một lệnh.
  - Ma trận chuyên cần, thống kê lớp, cờ cảnh báo, xuất CSV (chặn công thức).
- **Worker và thông báo (M03-07, N22):**
  - Sweeper mỗi phút gửi:
    - Nhắc học viên trước 24 giờ (web và email) và trước 15 phút (web).
    - Báo giáo viên buổi trực tuyến còn thiếu link trước 60 phút, buổi trực tiếp còn thiếu địa điểm trước 24 giờ.
    - **Nhắc giáo viên điểm danh 30 phút và 24 giờ sau giờ bắt đầu** với buổi chưa lưu điểm danh lần nào.
  - Mỗi lần nhắc được chống trùng theo `(buổi, loại, version, người nhận)`. Lúc gửi, worker đọc lại trạng thái buổi. **Workspace bị khóa thì không nhắc** (kiểm tra cả lúc quét lẫn lúc gửi).
  - Job hằng ngày:
    - Nhắc giáo viên khi học viên tạm nghỉ dài.
    - **Cảnh báo chuyên cần**, chỉ gửi giáo viên và chỉ khi học viên vừa vượt ngưỡng; chống trùng theo membership và ngày.
    - Dọn `LessonJoinEvent` quá 180 ngày; **dọn `AttendanceDraft` của buổi đã hủy quá 30 ngày**.
  - Thông báo web/email ba locale cho lịch, membership, báo vắng, điểm danh và đối soát. Bấm thông báo nhắc điểm danh sẽ mở thẳng màn điểm danh của buổi.
- **Idempotency-Key (race 15.2 mục 10):**
  - Áp dụng cho tạo buổi, tạo lịch lặp, học viên gửi báo vắng và giáo viên ghi thay báo vắng.
  - Gửi lại cùng key và cùng nội dung thì nhận lại kết quả cũ; khác nội dung thì nhận `IDEMPOTENCY_CONFLICT` (409).
  - Giao diện giữ nguyên key khi gửi lại đúng dữ liệu đó (ví dụ sau lỗi mạng).
- **Chọn nhiều buổi nháp (10/12/2026):** tab Lịch học của lớp có nút “Chọn nhiều” để công bố hoặc xóa nhiều buổi nháp cùng lúc (giáo viên nhập lại lịch của các tuần đã dạy thường sinh hàng loạt nháp).
  - `POST /api/m03/lessons/delete-drafts` nhận tối đa 200 buổi/lần (giao diện tự chia lô). Một buổi lệch version hoặc không còn là nháp thì cả lô dừng, không xóa gì.
  - Buổi có phụ thuộc (buổi bù, nhật ký, tài liệu gắn buổi) được **giữ lại** và trả về trong `kept`; các buổi còn lại vẫn xóa. Mỗi buổi xóa vẫn ghi audit `m03.lesson.deleted`, mã buổi không tái dùng (M03-D13).
  - Trang Lịch dạy (lịch tuần/tháng) chưa có chọn nhiều.

## Bằng chứng nghiệm thu

| Mã                 | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AT-014             | `m03-students.test.ts` (quay lại khi lớp đầy → `CLASS_FULL`, vẫn `PAUSED`; yêu cầu của học viên; sửa lịch sử); `m03-acceptance.test.ts` (tạm nghỉ giữ chỗ vẫn chiếm sĩ số; thôi học trả chỗ, mất quyền vào lớp/báo vắng, giữ lịch sử); `m03-foundation.test.ts` (lịch sử chỉ ghi thêm); E2E `m03-students.spec.ts`                                                                                            |
| AT-015             | `m03-schedule.test.ts` (lặp tuần, bỏ ngày nghỉ không trừ số buổi, bắt buộc chọn DST, `PREVIEW_STALE`, trùng giờ bị từ chối, một trong hai lệnh công bố đồng thời thắng); `m03-foundation.test.ts` (tiếp giáp được, nháp không chặn); `m03-acceptance.test.ts` (cách < 15 phút chỉ `GAP_WARNING`, chồng giờ là `CONFLICT`); E2E `m03-schedule.spec.ts` (08:00 giờ lớp đúng instant, cách đúng 7 ngày)          |
| AT-016             | `m03-acceptance.test.ts` (19:00 Hồ Chí Minh = 21:00 Tokyo; −16 phút bị từ chối, −14 phút được vào, sau `endsAt` + 30 phút bị từ chối; buổi hủy/hoàn thành chặn vào); `m03-schedule.test.ts` (sửa/hủy/bù/khôi phục giữ ID và mã, sửa chuỗi, `.ics` không có link); `m03-worker.test.ts` (email không có link); E2E `m03-schedule.spec.ts` (303 tới link họp, JSON/HTML không lộ link)                          |
| AT-017             | `m03-attendance.test.ts` (mở màn/lưu nháp không tạo kết quả; buổi hủy bị loại khỏi thống kê); `m03-acceptance.test.ts` (duyệt báo vắng không tạo kết quả; đã báo vắng vẫn ghi `PRESENT`; `PAUSED` giữa kỳ bị loại khỏi roster; sửa sau 7 ngày phải xác nhận → `HISTORY_ADJUSTED`; 7/9 = 77,78%; cảnh báo chuyên cần); `tests/unit/m03-attendance.test.ts`; E2E `m03-attendance.spec.ts`                       |
| AT-018             | `m03-attendance.test.ts` (hai báo vắng đồng thời → một yêu cầu; hai tab lưu → một `ATTENDANCE_STALE`; đối soát; ghi chú nội bộ không lộ cho học viên); `m03-worker.test.ts` (đổi giờ → cần xác nhận lại); `m03-acceptance.test.ts` (hủy buổi thì báo vắng `CANCELLED`, khôi phục không hồi sinh; nhắc giáo viên đúng mốc 30 phút/24 giờ, một lần, không nhắc khi đã điểm danh); E2E `m03-absences.spec.ts`    |
| AT-004 (M03)       | `m03-acceptance.test.ts` (giáo viên B nhận 404 với buổi, điểm danh, học viên và membership của A; học viên lớp khác vào lớp → `NOT_FOUND`, không link, không ghi sự kiện); `m03-foundation.test.ts` (RLS bảng `Lesson`, DTO học viên)                                                                                                                                                                         |
| AT-005 (M03)       | `m03-acceptance.test.ts` (khóa workspace: lịch giữ nguyên, vào lớp → `WORKSPACE_INACTIVE`, tạo buổi/lưu điểm danh/đổi membership → `WORKSPACE_LOCKED`, sweeper không nhắc, thông báo đã xếp hàng cũng không gửi)                                                                                                                                                                                              |
| AT-035 (M03)       | M03 không thêm trường dữ liệu cá nhân mới. Email chỉ chứa link tới trang QLLH (phải đăng nhập), không chứa link họp, ghi chú nội bộ hay token (`m03-worker.test.ts`). Chặn dữ liệu thật vẫn do guard M01/M02 (`REAL_DATA_ENABLED`) đảm nhận                                                                                                                                                                   |
| AT-036 (M03)       | Văn bản tự do lưu dạng text thuần và được React escape khi hiển thị; không có `dangerouslySetInnerHTML` trong `frontend/src/features/m03`; CSV chặn công thức (`tests/unit/m03-attendance.test.ts`)                                                                                                                                                                                                           |
| Race 15.2          | Mục 1–2: `m03-schedule.test.ts`, `m03-foundation.test.ts` (hai lệnh công bố, mã buổi đồng thời). Mục 3: `m03-acceptance.test.ts` (quay lại học và lời mời tranh chỗ cuối → chỉ một bên được). Mục 4–6: `m03-attendance.test.ts`. Mục 7: `m03-worker.test.ts`. Mục 8: `m03-acceptance.test.ts` (kết thúc lớp đồng thời công bố buổi → không còn buổi tương lai `SCHEDULED`). Mục 10: `m03-idempotency.test.ts` |
| A11y/mobile/locale | E2E `m03-schedule.spec.ts`, `m03-attendance.spec.ts`, `m03-absences.spec.ts`, `m03-students.spec.ts`: axe WCAG 2.1 AA không có lỗi serious/critical, không tràn ngang ở 390 px, Việt/Trung, Sáng/Tối. Ảnh chụp ở `tests/e2e/screenshots/m03-*`                                                                                                                                                                |

Test tích hợp nằm ở `tests/integration/`, E2E ở `tests/e2e/`.

## Quyết định khi nghiệm thu

- **Nhắc điểm danh 30 phút/24 giờ:** "chưa điểm danh" được hiểu là buổi chưa lưu điểm danh lần nào (`attendanceVersion = 0`). Buổi đã lưu nhưng còn học viên chưa có kết quả thì không nhắc; danh sách "việc cần làm" ở màn Điểm danh vẫn hiện các buổi này.
- **Cảnh báo chuyên cần "chỉ khi vừa vượt ngưỡng":** job so sánh trạng thái cảnh báo khi tính mọi kết quả với khi bỏ các kết quả lưu/sửa trong 24 giờ qua. Chỉ gửi khi trước đó chưa cảnh báo mà nay có. Học viên đã ở trạng thái cảnh báo từ trước sẽ không bị báo lại mỗi ngày.
- **Dọn nháp điểm danh:** thêm migration `202612110501_m03_draft_cleanup` gồm hai policy hẹp, chỉ cho worker (SYSTEM gắn workspace) ĐỌC và XÓA `AttendanceDraft` trong workspace đang xử lý.
- **Lỗi a11y tìm thấy khi nghiệm thu:** trên điện thoại, nút chuyển Tuần/Danh sách của lịch chỉ còn biểu tượng nên không có tên cho trình đọc màn hình. Đã thêm `aria-label` (`schedule-week.tsx`).

### Làm lại trang Điểm danh của giáo viên (11/12/2026)

- Trang `/giaovien/diem-danh`: 4 ô tổng quan (cần điểm danh/trễ hạn, đang diễn ra, đã điểm danh 30 ngày, chuyên cần 30 ngày), bảng nhiều cột (giờ, lớp · khóa, buổi, hình thức, sĩ số, kết quả theo 4 trạng thái, trạng thái, thao tác) nhóm theo ngày; vùng hẹp chuyển sang thẻ. Bộ lọc trạng thái/khóa/lớp/khoảng thời gian/hình thức/sắp xếp nằm trên URL. Buổi chưa điểm danh kết thúc quá 24 giờ gắn nhãn “Trễ hạn”.
- `attendanceTasks` trả thêm `title`, `mode`, `location`, `kind`, `activeStudents` và chi tiết `summary` (`late`, `excused`, `unexcused`; `present` vẫn là có mặt + muộn). Chỉ đọc, không đổi quyền.
- Nhắc lúc vào học: API `GET /api/m03/attendance/alerts` (`attendanceAlerts`, buổi `SCHEDULED` chưa điểm danh, chưa kết thúc, bắt đầu trong 12 giờ tới). `LessonStartAlert` gắn ở layout cổng giáo viên, hẹn giờ theo `startsAt` (bù lệch đồng hồ), hiện hộp nhắc, phát chuông tổng hợp bằng Web Audio và gửi thông báo hệ thống của trình duyệt (Notification API) khi tab đang ẩn và giáo viên đã cho phép. Mỗi buổi reo một lần trên một trình duyệt; đóng thì không hiện lại. Tùy chọn âm báo lưu theo thiết bị.
- Giới hạn: chỉ nhắc khi cổng giáo viên đang mở trong một tab. Web Push khi đã đóng trình duyệt vẫn là `NOTIFY-001`, ngoài M03 (mục 2.3).

## Chưa kiểm thử hoặc còn để ngỏ

- R2 Standard và Gmail bằng khóa thật: kiểm ở staging/production cùng cổng E5.
- Worker Docker chạy thật lịch `m03-daily` và sweeper với dữ liệu nhiều workspace: mới chạy qua test tích hợp gọi trực tiếp hàm.
- `createScheduleFromPlan` (sinh buổi từ lịch dự kiến) chưa có Idempotency-Key. Thao tác này chỉ tạo nháp và đã chặn trùng bằng ràng buộc, nên chưa bổ sung.
- Ghi thay báo vắng (`createAbsenceOnBehalf`) đã nhận Idempotency-Key ở API nhưng chưa có form giao diện.

## Không thuộc M03

- Tài liệu, nhật ký, bài tập, điểm, học phí đầy đủ: M04–M06.
- Production: R2/SMTP/scanner/backup provider thật, dữ liệu thật của học viên chưa thành niên (E5).
