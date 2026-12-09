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

## Yêu cầu từ Codex

(Codex ghi yêu cầu ở `m03-nhat-ky-codex.md`; Claude trả lời tại đây kèm commit.)
