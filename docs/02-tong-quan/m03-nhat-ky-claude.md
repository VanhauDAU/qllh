# M03 — Nhật ký phần Claude

Theo [phân công M03](m03-phan-cong.md) mục 7. Codex đọc mục “Nền đã cung cấp” trước khi bắt đầu.

## 11/12/2026 — `feat/m03-foundation` (M03-00, M03-01)

### Spike (M03-00)

- `btree_gist` 1.8 có sẵn trên PostgreSQL 18.7 local; role migration tạo được extension. Exclusion `lesson_no_overlap` chặn trùng, cho phép buổi tiếp giáp, buổi nháp và workspace khác (Q09 không cần phương án dự phòng).
- `localToInstants` chỉ dùng `Intl`: đúng với giờ thiếu/lặp ở New York, London, Sydney và nửa đêm thiếu ở Santiago.

### Nền đã cung cấp

| Thành phần                 | Vị trí                                                                                                                                                                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema + migration         | `backend/database/prisma/schema.prisma`, migration `202612110001_m03_foundation` (một migration cho cả ba phần)                                                                                                                                                                                                           |
| Domain                     | `backend/domain/src/m03.ts` (enum, `M03_LIMITS`, `M03_SETTING_*`, `m03ErrorCodes`, `membershipChangeSources`, schema lịch lặp), `m03-time.ts` (múi giờ)                                                                                                                                                                   |
| Shared service             | `backend/services/src/m03/shared/`: `tz`, `eligibility`, `codes`, `lesson-hooks`, `context` (`memberTransaction`, `loadMemberState`), `projection` (`memberLessons`, `memberLessonJoin`), `events` (`M03_EVENTS`), `errors` (`m03Error`, `mapM03UniqueViolation`, `isLessonOverlapViolation`), `settings`, `member-class` |
| Ngữ cảnh MEMBER (database) | `memberContextTransaction` trong `backend/database/src/index.ts`; service dùng `memberTransaction`                                                                                                                                                                                                                        |
| Cấu hình Admin             | 17 khóa M03 đã vào registry `services/src/m01/admin.ts`                                                                                                                                                                                                                                                                   |
| i18n                       | `m03-shared.ts` (mã lỗi, nhãn trạng thái); `m03-students.ts`, `m03-schedule.ts`, `m03-attendance.ts` trống, **đã gộp sẵn** vào `index.ts`                                                                                                                                                                                 |
| UI                         | `frontend/src/features/m03/` (xem README trong thư mục); tab Điểm danh của lớp đã bỏ “Sắp có”                                                                                                                                                                                                                             |
| Test                       | `tests/support/m03-fixtures.ts` (`m03Class`, `m03Student`, `m03Membership`, `m03Lesson`, `cleanupM03`), `tests/support/m03-eligibility-cases.ts`, `tests/unit/m03.test.ts`, `tests/integration/m03-foundation.test.ts`                                                                                                    |

### Chỗ lệch so với bản đầu của tài liệu phân công (đã sửa m03-phan-cong.md cùng PR này)

- Trang chi tiết lớp của học viên là `/hocvien/lop-hoc/[membershipId]` (không phải `[classId]`): học viên có thể có nhiều membership cùng lớp qua các lần tham gia, và mọi lệnh ghi của học viên đi theo membership. Props của các mục vẫn là `{ classId, membershipId }`.
- Completion effect và lesson hook đăng ký ngay trong module service của mỗi phần (giống `m02/classrooms/lifecycle.ts`), không qua `backend/src/modules/m03/`. Module được nạp vì `services/src/m03/index.ts` export nó.
- Ngữ cảnh MEMBER không có quyền đọc bảng `Lesson`. Lệnh ghi của học viên cần thông tin buổi (giờ bắt đầu, trạng thái) đọc qua `memberLessons` trong cùng transaction (hàm chỉ dùng `app.user_id`, chạy được trong MEMBER).
- `member_lesson_join` nhận thêm hai tham số cửa sổ (phút) — `memberLessonJoin` tự đọc cấu hình Admin và truyền vào; SQL kẹp theo biên.

### Quyết định nhỏ

- `MembershipChange` vẫn append-only: runtime chỉ được `UPDATE ("voidedAt", "voidReason")`, và trigger chỉ cho đặt một lần. Bản sửa sai bắt buộc `source = 'HISTORY_CORRECTION'` ⇔ có `correctsId` (CHECK).
- Allowlist `MembershipChange.source` (F-03) là CHECK `membership_change_source`; thêm giá trị mới phải thêm migration và `membershipChangeSources`.
- Học viên (STUDENT và MEMBER) đọc `AttendanceRoster`, `Attendance`, `AttendanceRevision`, `AbsenceRequest`, `AbsenceRevision`, `AttendanceDispute`, `MembershipRequest` của membership mình qua `app_my_membership_ids()`. Ghi chú riêng và nháp chỉ giáo viên.
- `Attendance.voidedAt` bất biến sau khi đặt (vô hiệu một lần, không hoàn tác).

## 11/12/2026 — `feat/m03-schedule` (M03-03, M03-04)

### Đã làm

| Phần      | Vị trí                                                                                                                                                                                                                       |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain    | `backend/domain/src/m03-schedule.ts`: `expandRecurrence`, `resolveLessonTime`, `ruleFromPlannedSchedule`, schema lệnh lịch học                                                                                               |
| Service   | `backend/services/src/m03/schedule/` (`recurrence`, `lessons`, `calendar`, `holidays`, `member`, `lifecycle` — hiệu ứng kết thúc lớp `m03.schedule`)                                                                         |
| Migration | `202612110301_m03_schedule_student_conflicts`: hàm `teacher_student_conflicts` (SECURITY DEFINER) đếm học viên trùng lịch lớp khác mà không lộ lớp đó                                                                        |
| API       | `frontend/src/app/api/m03/` — `lessons/**`, `classes/[classId]/{schedule,lessons}`, `holidays`, `admin/holidays`, `me/lessons`, `me/lessons/next`, `me/calendar.ics`, `lessons/[lessonId]/join` (303, no-store, no-referrer) |
| UI        | Tab Lịch học của lớp, `/giaovien/lich-day`, `/hocvien/lich-hoc`, trang chờ `/hocvien/lich-hoc/vao-lop/[lessonId]`, mục Lịch học trong chi tiết lớp của học viên, nút Q10 trong popup tạo lớp, menu hai cổng                  |
| Test      | `tests/unit/m03-schedule.test.ts` (9), `tests/integration/m03-schedule.test.ts` (10)                                                                                                                                         |

### Chỗ lệch / quyết định nhỏ

- Sửa theo phạm vi chuỗi (`THIS_AND_FOLLOWING`, `ALL_FUTURE`) không đổi ngày; đổi giờ chỉ áp cho buổi cùng khung (thứ + giờ bắt đầu) với buổi được chọn. Đổi giờ cả chuỗi tách `Recurrence` (bản mới có `splitFromId`, bản cũ `ENDED`); id và mã buổi giữ nguyên.
- Q10 chạy hai transaction: tạo lớp (M02) rồi `createScheduleFromPlan`. Lỗi DST/giới hạn/quá khứ trả `NEEDS_REVIEW` và UI chuyển sang tab Lịch học — không chặn tạo lớp.
- Lớp nháp được soạn buổi nháp; chỉ công bố khi lớp `ACTIVE`.
- Hoàn thành buổi chỉ ghi audit, không phát outbox (không có thông báo cho học viên trong thiết kế).
- Link họp không vào outbox/audit/revision (`linkChanged` thay thế), `.ics` và DTO học viên; giáo viên thấy và sao chép được link (Q13).
- Xóa buổi nháp dựa vào FK cascade để xóa `LessonRevision` (runtime không có quyền DELETE trên bảng revision).

### Chưa làm trong nhánh này (đề xuất làm sau)

- Kéo-thả trên lịch dạy: bỏ, lịch dạy là danh sách theo tuần; thao tác từng buổi ở tab Lịch học của lớp.
- Giao diện Admin cho ngày nghỉ hệ thống: đã có API `admin/holidays`, chưa có màn hình.
- Ghi chú riêng của buổi: có API `PUT lessons/[lessonId]/note`, chưa có ô nhập trên UI.
- Số cảnh báo lịch học trong `completion-preview` của M02 (file M02, cần thống nhất trước khi sửa).

### Kiểm thử

`pnpm lint`, `typecheck`, `format:check`, `test` (166), `build` đạt. `test:integration`: 110/111 — ca lỗi là `foundation.test.ts` gửi email qua worker tới Mailpit, cần worker chạy nền (không chạy khi kiểm tra); các file M03 đều đạt. Chưa kiểm tra giao diện trên trình duyệt (không có tài khoản thử, quy ước không seed).

## 10/12/2026 — `feat/m03-followups` (đóng các mục còn dở trước nghiệm thu)

- Hộp chi tiết buổi ở Lịch dạy: nút **Điểm danh** (`/giaovien/diem-danh/{lessonId}`) khi buổi đã bắt đầu, chưa hủy và lớp `ACTIVE`/`COMPLETED` (đúng điều kiện `saveLessonAttendance`); trước giờ học hiện gợi ý “Điểm danh mở khi buổi học bắt đầu”. Đáp ứng yêu cầu của Codex.
- Ghi chú riêng của buổi (`LessonPrivateNote`) có ô nhập trong hộp chi tiết buổi, lưu kèm `expectedVersion`, lệch version thì tải lại.
- `completion-preview` (M02) có `warnings` gộp từ hook `preview` mới trong registry hiệu ứng kết thúc lớp; `m03.schedule` trả `lessonsToCancel`, `draftsToRemove`, `lessonsWithoutAttendance`, `lessonsNotCompleted` (mục 8.13). Hộp xác nhận kết thúc lớp hiện các cảnh báo khác 0, không chặn.
- Đối soát: `resolveDispute` nhận `correction` để sửa kết quả và đóng đối soát trong một transaction (lý do sửa = câu trả lời; ngoài `edit_window_days` ghi `HISTORY_ADJUSTED`); khóa hàng đối soát chống hai tab trả lời. Học viên rút đối soát đang mở (`withdrawMyDispute`, RLS `MEMBER`). Mã lỗi mới `DISPUTE_NOT_OPEN`, `ATTENDANCE_UNCHANGED`.
- Ghi chú nội bộ điểm danh (`AttendancePrivateNote`): `PUT /api/m03/attendance/{id}/note`, chỉ trong DTO giáo viên; menu “⋯” của dòng đã lưu trên màn điểm danh.
- Kiểm thử: `pnpm lint`, `typecheck`, `test` (176), `build` đạt; `test:integration` cho `m03-attendance`, `m03-schedule`, `m02-classrooms-classes` đạt (20). `format:check` chỉ báo file trong `.claude/worktrees` (có sẵn). Chưa chạy E2E và chưa xem trên trình duyệt.

## 10/12/2026 — `feat/m03-attendance-notifications` (thông báo N22 cho báo vắng, điểm danh, đối soát)

- Worker: `backend/services/src/m03/worker/attendance.ts`, nối từ `dispatch.ts`. Đọc lại trạng thái lúc gửi; dedupe web theo `(outboxEventId, userId, kind)`, email theo `EmailDelivery` như các sự kiện M03 khác. Thông báo web mới thuộc nhóm `ATTENDANCE`.

| Sự kiện                                      | Web                         | Email                                             |
| -------------------------------------------- | --------------------------- | ------------------------------------------------- |
| `absence.submitted` (học viên gửi)           | Giáo viên                   | Không (giáo viên ghi thay: không báo)             |
| `absence.edited` / `absence.withdrawn`       | Giáo viên                   | Không                                             |
| `absence.needs_reconfirm`                    | Giáo viên + học viên        | Học viên (SQ-M03-05)                              |
| `absence.approved/rejected/decision_changed` | Học viên                    | Từ chối, đổi quyết định, duyệt có phản hồi (R-14) |
| `attendance.recorded` / `corrected`          | Học viên có kết quả mới/sửa | Chỉ người bị sửa kết quả đã có                    |
| `attendance.voided`                          | Học viên                    | Có (không kèm lý do vô hiệu)                      |
| `dispute.opened` / `dispute.withdrawn`       | Giáo viên                   | Không                                             |
| `dispute.resolved`                           | Học viên                    | Có (kết quả hiện tại + phản hồi của giáo viên)    |

- Email theo `UserProfile.locale` của học viên (vi/en/zh-CN); chưa có hồ sơ thì gửi đủ ba ngôn ngữ. Tiêu đề gộp locale + tên lớp một lần, cắt ở 200 ký tự (`mailSchema`). Chỉ có link `/hocvien/lop-hoc/{membershipId}?tab=bao-vang|chuyen-can`; không link họp, lý do báo vắng của học viên, ghi chú nội bộ, lý do sửa/vô hiệu hay token.
- Payload `attendance.recorded/corrected` thêm `recordedIds`/`correctedIds` (chỉ ID) để biết ai cần báo; sửa khi trả lời đối soát mang `disputeId` và không gửi thêm thư “đã sửa” (thư `dispute.resolved` thay). Sự kiện cũ không có ID: lần lưu đầu báo mọi kết quả của buổi.
- Mở thông báo (`resolveTarget`): giáo viên → `/giaovien/diem-danh?tab=bao-vang|doi-soat`; học viên → tab Báo vắng/Chuyên cần của trang lớp.
- Chuông: chuỗi `m03AttendanceNotify_*` trong `frontend/i18n/src/m03-attendance.ts` (vi/en/zh-CN).
- Quyết định nhỏ: không báo `absence.cancelled` (học viên đã nhận thư hủy buổi/đổi trạng thái lớp); email xác nhận lại theo SQ-M03-05 dù bảng N22 chỉ ghi phía giáo viên.
- Kiểm thử: `pnpm lint`, `typecheck`, `test` (176), `build` đạt. `test:integration`: `m03-worker` (7, gồm 3 ca mới: báo vắng/duyệt/từ chối/xác nhận lại; điểm danh/sửa/vô hiệu + đối soát mở/rút/trả lời; quét payload outbox và email không có link họp/token), `m03-attendance/schedule/students/foundation` (34), `m02-admissions-acceptance` (20) đạt. Test gọi trực tiếp hàm dispatch, không cần worker chạy nền; chưa kiểm tra thư thật trong Mailpit và chưa xem chuông trên trình duyệt. Chưa có ca test riêng cho `absence.decision_changed`.

## 10/12/2026 — `test/m03-acceptance` (M03-08 nghiệm thu)

- Bổ sung phần thiết kế đã duyệt nhưng chưa làm:
  - Nhắc giáo viên điểm danh 30 phút và 24 giờ sau giờ bắt đầu (sweeper, nhóm `teacher_attendance_30m/24h`, loại thông báo `attendance_due`, mở thẳng `/giaovien/diem-danh/{lessonId}`).
  - Cảnh báo chuyên cần hằng ngày, chỉ gửi khi học viên vừa vượt ngưỡng (`attendance_warning`, chỉ giáo viên). Hàm `attendanceWarning` được tách ra để ma trận và job cùng dùng.
  - Dọn `AttendanceDraft` của buổi hủy quá 30 ngày, kèm migration `202612110501_m03_draft_cleanup`.
  - Sweeper và lúc phát nhắc bỏ qua workspace không `ACTIVE` (AT-005).
- Idempotency-Key (race 15.2 mục 10), do agent con làm:
  - Helper `m01/idempotency.ts` trên bảng `IdempotencyRecord` có sẵn.
  - Áp dụng cho tạo buổi, tạo lịch lặp, gửi báo vắng và ghi thay báo vắng.
  - Header `Idempotency-Key` ở 4 route; hook `useIdempotencyKey` ở hai dialog tạo lịch và form báo vắng.
  - Mã lỗi `IDEMPOTENCY_CONFLICT`; test `m03-idempotency.test.ts`.
- Test nghiệm thu `tests/integration/m03-acceptance.test.ts` (14 ca):
  - AT-004, AT-005, AT-014 (giữ chỗ, thôi học), AT-015 (khoảng cách < 15 phút).
  - AT-016 (múi giờ, cửa sổ vào lớp), AT-017 (7/9, cảnh báo, roster, sửa sau 7 ngày), AT-018 (khôi phục không hồi sinh báo vắng, nhắc điểm danh).
  - Race 3 và 8.
- E2E `tests/e2e/m03-schedule.spec.ts`: giáo viên tạo và công bố lịch lặp qua giao diện, học viên thấy buổi và được chuyển 303 tới link họp; chạy ở desktop và 390 px, Việt/Trung, Sáng/Tối.
- Lỗi a11y tìm thấy khi chạy E2E: nút chuyển Tuần/Danh sách trên điện thoại thiếu tên truy cập. Đã thêm `aria-label`.
- Tài liệu: [trạng thái triển khai M03](m03-trang-thai-trien-khai.md).
- Kiểm thử:
  - Chạy trên worktree tạm chỉ chứa thay đổi của nhánh này, vì một phiên khác đang sửa dở các file M02/M03 (chuyển sang react-query) ngay trong thư mục chính: `pnpm lint`, `typecheck`, `test` (176) và `build` đạt.
  - `test:integration`: 149/150 đạt. Ca còn lại là `foundation.test.ts` "delivers a queued email through the worker to Mailpit", trượt vì worker Docker gửi qua Gmail SMTP thật và Gmail báo hết hạn mức gửi trong ngày (`550-5.4.5`), không phải do code.
  - E2E M03 (`m03-schedule/attendance/absences/students`, desktop và mobile) đạt. Chưa chạy lại E2E của M01/M02.

## Yêu cầu từ Codex

(Codex ghi yêu cầu ở `m03-nhat-ky-codex.md`; Claude trả lời tại đây kèm commit.)
