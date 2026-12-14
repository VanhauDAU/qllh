# M03 — Thiết kế chi tiết vận hành lớp: học viên, lịch học, điểm danh

Trạng thái: **Accepted**, ngày 10/12/2026. Chủ dự án đã duyệt thiết kế và trả lời các quyết định Q01–Q13 ở mục 18 (Q13 chọn khác phương án đề xuất); được phép triển khai M03 theo tài liệu này. Tài liệu này chuyển các yêu cầu `STUDENT-001`–`045`, `SCHEDULE-001`–`056`, `ATTENDANCE-001`–`057` và nghiệm thu `AT-014`–`AT-018` của SRS V1 thành thiết kế có thể triển khai. Đây **chưa** phải bằng chứng chức năng đã được code hoặc kiểm thử. Kiến trúc ghi nhận tại [ADR 0006](../adr/0006-m03-schedule-attendance.md). Nếu chủ dự án điều chỉnh quyết định sau này, cập nhật tài liệu, ADR và test cùng lúc.

Nguồn quyết định:

- `QLLH-SRS-V1.docx`, phiên bản 1.0 ngày 08/12/2026: chương 10–12, Phụ lục A (N22), C (ma trận nghiệm thu), R-05, R-14.
- `QLLH-Thiet-Ke-Database-Kien-Truc-V1.docx`: mục 4.4 (`MembershipRequest`), 4.5 (12 model SCHEDULE/ATTENDANCE), 5.2 (exclusion constraint), 5.3, 7 (state machine), 8 (thuật toán lịch/điểm danh), 10 (jobs), 11 (migration M03).
- [Thiết kế chi tiết M02](m02-thiet-ke-chi-tiet.md) (mục 2.2 lát cắt membership, 5.2 các loại số buổi, Q13), [ADR 0004](../adr/0004-m02-admissions-capacity.md), [ADR 0003](../adr/0003-m01-identity-tenancy.md), [Hướng dẫn AI](../HUONG-DAN-AI.md).
- Mã nguồn `dev` tại commit `77a48fa` (coordinator `withCapacityLock`, completion registry, `MembershipChange.source`, `Classroom.planned*`).

## 1. Mục tiêu và cổng hoàn thành

Cổng M03 theo ma trận SRS: **lịch, trạng thái học viên, điểm danh, báo vắng**. Khi hoàn thành M03, hệ thống phải chứng minh được:

1. Giáo viên tạo buổi lẻ hoặc lịch lặp theo tuần theo múi giờ IANA, xem trước ngày nghỉ/xung đột/DST, không bao giờ công bố hai buổi trùng giờ trong cùng workspace.
2. Buổi học lưu instant UTC + múi giờ gốc; hiển thị đúng theo múi giờ tài khoản; đổi/hủy/bù/khôi phục/hoàn thành giữ ID, mã và lịch sử.
3. Học viên chỉ vào link học qua cửa sổ tham gia do server kiểm tra; link thô không xuất hiện trong email, `.ics`, export hay DTO danh sách.
4. Membership chuyển `ACTIVE ↔ PAUSED`, `→ WITHDRAWN` bằng command có lý do, giữ/trả chỗ đúng công thức sức chứa M02, không tự kích hoạt lại; quyền học viên đổi đúng theo `STUDENT-003`.
5. Điểm danh dựa trên lịch sử membership tại giờ bắt đầu buổi, chỉ ghi khi giáo viên bấm Lưu, chống ghi đè âm thầm giữa hai tab; tỷ lệ chuyên cần đúng công thức `ATTENDANCE-046`–`048`.
6. Báo vắng tách khỏi điểm danh: một yêu cầu hiện hành/học viên/buổi, đổi lịch đánh dấu cần xác nhận lại, hủy buổi hủy hiệu lực, khôi phục không hồi sinh.
7. `AT-014`–`AT-018` và phần M03 của `AT-004`, `AT-005`, `AT-035`, `AT-036` có bằng chứng PASS.

Không mở production hay dữ liệu thật của học viên chưa thành niên chỉ vì M03 đạt; cổng production vẫn là E5 và `M01-A06`.

## 2. Phạm vi

### 2.1 Trong M03

- **Học viên (STUDENT):** danh sách học viên workspace một dòng/người, tìm/lọc/thống kê, chi tiết 8 tab, ghi chú nội bộ cấp workspace và cấp lớp, nhãn, tạm nghỉ (giữ/trả chỗ), quay lại, thôi học, yêu cầu của học viên (nghỉ/quay lại/thôi học), sửa sai lịch sử có lý do, bulk nhãn/xuất, nhập CSV email để mời (đi qua luồng mời M02).
- **Lịch học (SCHEDULE):** lịch lặp, buổi lẻ, buổi bù, buổi bổ sung, nháp/công bố, sửa theo phạm vi, hủy/khôi phục, hoàn thành/mở lại, link tham gia và cửa sổ join, nhắc lịch, lịch giáo viên (ngày/tuần/tháng/danh sách) và học viên, xuất `.ics`, ngày nghỉ hệ thống/workspace.
- **Điểm danh và báo vắng (ATTENDANCE):** roster theo lịch sử, nháp, lưu toàn danh sách, sửa/vô hiệu có lý do, báo vắng của học viên và giáo viên ghi thay, đối soát, thống kê và cảnh báo chuyên cần, nhắc giáo viên, xuất CSV.
- **Q13 của M02:** nút “Lưu và tạo lịch học” trong popup tạo lớp, sinh buổi **nháp** từ lịch dự kiến.
- Thông báo web + email ba locale cho sự kiện M03 theo bảng N22.

### 2.2 Lát cắt hẹp của milestone khác

| Lát cắt                                     | Có trong M03                                                               | Để lại                                              |
| ------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------- |
| `Membership TRANSFERRED` (M06)              | Enum đã có; quyền đọc lịch sử và loại khỏi roster sau ngày rời đã tính sẵn | Chuyển lớp, giữ chỗ chuyển lớp, `STUDENT-026` — M06 |
| Công nợ trên hồ sơ học viên (M06)           | Tab Học phí hiển thị `Receivable.originalFee` đã có, ghi “Chưa có sổ cái”  | Ledger, đợt thu, công nợ thật — M06                 |
| Tài liệu/nhật ký theo buổi (M04)            | `Lesson` là đích tham chiếu ổn định (ID không đổi khi sửa lịch)            | `LessonDocument`, nhật ký buổi — M04                |
| Bài tập/kết quả trên hồ sơ học viên (M05)   | Tab ghi “Sắp có”                                                           | M05                                                 |
| Tùy chọn kênh thông báo (`NOTIFY-010`, M08) | Gửi theo mặc định N22; email bắt buộc theo N22 không tắt được              | Tùy chọn theo nhóm/kênh, digest — M08               |

### 2.3 Ngoài M03

- Tạo phòng họp nội bộ (`SCHEDULE-039`), đồng bộ lịch hai chiều (`SCHEDULE-055`), upload minh chứng báo vắng (`ATTENDANCE-029`).
- Xuất `.xlsx` — giữ quyết định Q09 của M02: CSV UTF-8 BOM, không thêm dependency.
- Thông báo Web Push/SMS/Zalo (`NOTIFY-001`).
- Seed tài khoản/dữ liệu.

## 3. Các quyết định thiết kế M03

| Mã      | Quyết định                                                                                                                                                                                                                                                                                                            |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M03-D01 | Ba module backend mới trong modular monolith: `students` (hồ sơ, membership transition, yêu cầu, ghi chú, nhãn), `schedule` (Recurrence, Lesson, revision, join, nhắc, ngày nghỉ), `attendance` (roster, điểm danh, báo vắng, đối soát, thống kê). Gọi nhau qua service function cùng transaction, không HTTP nội bộ. |
| M03-D02 | Thời gian buổi học = `startsAt`/`endsAt` `timestamptz` (khoảng nửa mở `[start, end)`) + `timezone` IANA + `localOrigin` (ngày/giờ địa phương và lựa chọn DST). Lịch lặp được mở rộng **theo giờ địa phương** rồi đổi từng lần sang UTC; không cộng `7 × 24h`.                                                         |
| M03-D03 | Đổi giờ địa phương ↔ UTC dùng `Intl.DateTimeFormat` của Node (dò offset, trả 0/1/2 instant cho giờ thiếu/trùng). **Không thêm dependency** múi giờ/rrule. Giờ thiếu/trùng do DST luôn trả về để giáo viên chọn, không tự đoán (`SCHEDULE-017`).                                                                       |
| M03-D04 | Không trùng lịch được bảo đảm bằng hai lớp: service kiểm tra dưới khóa `Workspace` (cho thông báo lỗi chi tiết) **và** exclusion constraint `btree_gist` trên `(workspaceId, tstzrange(startsAt, endsAt, '[)'))` với `status IN ('SCHEDULED','COMPLETED')` (chặn race cuối cùng). Buổi nháp chỉ cảnh báo (R-05).      |
| M03-D05 | Mọi thay đổi trạng thái membership (tạm nghỉ, quay lại, thôi học, sửa lịch sử) đi qua coordinator `withCapacityLock` của M02 và ghi `MembershipChange` có `effectiveAt`. Quay lại kiểm tra chỗ như cấp chỗ mới; không có job tự kích hoạt.                                                                            |
| M03-D06 | Đủ điều kiện điểm danh = trạng thái membership **tại `lesson.startsAt`**, suy từ `MembershipChange.effectiveAt`, không dùng trạng thái hiện tại. Roster được chụp (`AttendanceRoster`) trong transaction lưu điểm danh đầu tiên; sửa lịch sử membership sau đó chạy lại roster có preview tác động.                   |
| M03-D07 | Lưu điểm danh là command “nộp toàn danh sách” với `expectedVersion` cấp buổi (`Lesson.attendanceVersion`); lệch version trả `409 ATTENDANCE_STALE`, không ghi đè. Nháp nằm ở bảng riêng `AttendanceDraft`, không hiện cho học viên và không vào thống kê.                                                             |
| M03-D08 | Học viên **không có quyền SELECT trực tiếp** trên `Lesson`. Đọc lịch và lấy link học đi qua hàm projection `SECURITY DEFINER` (`member_lessons`, `member_lesson_join`) có `search_path` cố định, áp dụng `STUDENT-003` + cửa sổ episode trong SQL, không bao giờ trả cột `meetingUrlCipher` ra ngoài hàm join.        |
| M03-D09 | Học viên ghi dữ liệu vào workspace giáo viên (báo vắng, yêu cầu nghỉ/quay lại/thôi học, đối soát, click join) bằng ngữ cảnh RLS hẹp mới `MEMBER` (`app.workspace_id` + `app.membership_id` do service đặt sau khi xác minh membership thuộc `app.user_id`); không cấp quyền ghi chung cho `STUDENT`.                  |
| M03-D10 | Link họp không bao giờ nằm trong email/`.ics`/export/thông báo. Học viên bấm “Vào lớp” → `GET /api/m03/lessons/{id}/join` → server kiểm tra → `303` tới URL đã giải mã, header `Cache-Control: no-store`, `Referrer-Policy: no-referrer`; ghi `LessonJoinEvent` (không phải điểm danh).                               |
| M03-D11 | Nhắc lịch không dựa vào timer trong bộ nhớ: sweeper đọc **sự thật trong database** (buổi `SCHEDULED` sắp tới) và ghi `ReminderDispatch` unique `(lessonId, kind, lessonVersion, userId)`; đổi lịch tăng `version` nên nhắc cũ tự hết hiệu lực, lúc gửi recheck quyền và giờ hiện tại (`SCHEDULE-050`, `NOTIFY-009`).  |
| M03-D12 | Kết thúc lớp đăng ký hiệu ứng `m03.schedule` và `m03.attendance` vào completion registry M02: hủy buổi tương lai, hủy báo vắng đang mở, dừng nhắc. Mở lại lớp **không** khôi phục buổi đã hủy.                                                                                                                        |
| M03-D13 | Mã buổi `B001` tuần tự **trong lớp** dùng cột `Classroom.nextLessonSeq` cập nhật dưới khóa lớp (`UPDATE … RETURNING`); mã báo vắng `BV001` tuần tự trong workspace dùng `CodeCounter` series `BV`. Không tái dùng mã kể cả khi xóa nháp.                                                                              |

M03-D02, D04, D06, D08, D09, D10 và D11 ảnh hưởng kiến trúc; ghi nhận tại [ADR 0006](../adr/0006-m03-schedule-attendance.md).

## 4. Kiến trúc module

```mermaid
flowchart LR
  UI[Next.js UI: giáo viên / học viên] --> ADAPTER[Route Handler / Server Action]
  ADAPTER --> STU[students]
  ADAPTER --> SCH[schedule]
  ADAPTER --> ATT[attendance]
  STU --> COORD[coordinator M02: withCapacityLock]
  SCH --> WSLOCK[khóa Workspace cho lịch]
  ATT --> ELIG[eligibility theo MembershipChange]
  ELIG --> STU
  SCH --> TZ[tz: Intl local↔UTC, DST]
  SCH --> CRYPTO[crypto M02: link họp AES-GCM]
  STU --> DB[(PostgreSQL + RLS)]
  SCH --> DB
  ATT --> DB
  SCH --> REG[completion registry M02]
  ATT --> REG
  SCH --> OUTBOX[transactional outbox]
  ATT --> OUTBOX
  STU --> OUTBOX
  OUTBOX --> WORKER[pg-boss worker]
  SWEEP[sweeper nhắc lịch / điểm danh / nghỉ dài] --> DB
  WORKER --> SMTP[SMTP / Mailpit]
  WORKER --> NOTI[Notification web]
```

### 4.1 Thư mục dự kiến

```text
backend/
  domain/src/m03.ts                 enums, Zod schemas, giới hạn, error codes, DTO dùng chung
  services/src/m03/
    students/                       hồ sơ, danh sách, ghi chú, nhãn, transition, request, history-correction
    schedule/                       recurrence (expand/preview), lessons (CRUD/publish/edit-scope),
                                    cancel/restore/makeup, complete/reopen, join, ics, holidays
    attendance/                     roster/eligibility, draft, save, correct/void, absence, dispute, stats
    shared/                         tz.ts (local↔UTC, DST), overlap.ts, codes.ts, settings.ts, events.ts
  database/prisma/                  model + migration SQL đã review (exclusion, partial unique, RLS, hàm projection)
  src/modules/m03/                  composition, đăng ký completion effects, worker handlers
frontend/src/
  app/(portals)/giaovien/lich-day                    lịch giáo viên
  app/(portals)/giaovien/hoc-vien[/[ma]]             danh sách + chi tiết học viên (8 tab)
  app/(portals)/giaovien/diem-danh                   việc điểm danh cần làm, báo vắng chờ xử lý
  app/(portals)/giaovien/lop-hoc/[ma]?tab=lich|diem-danh   tab Lịch học, Điểm danh của lớp
  app/(portals)/hocvien/lich-hoc                     lịch tổng hợp, buổi kế tiếp
  app/(portals)/hocvien/lop/[ma]                      chi tiết lớp: lịch, chuyên cần, báo vắng, yêu cầu
  features/m03/                                       lịch, bảng điểm danh, form, view model, khóa dịch
```

`frontend/src` chỉ nhận DTO đã lọc; không import `backend/database`. Tên route cụ thể chốt khi làm UI theo quy ước slug tiếng Việt hiện có.

## 5. Mô hình dữ liệu

Kiểu dữ liệu giữ quy ước M02: ID `cuid`, instant `timestamptz`, ngày lịch `date`, mọi bảng tenant có `workspaceId NOT NULL`, unique `(workspaceId, id)`, FK tenant composite, FK mặc định `RESTRICT`, `version` cho optimistic concurrency.

### 5.1 Học viên và membership (mở rộng bảng M02)

| Thực thể                       | Thay đổi / trường chính                                                                                                                                                                                                                                                                | Bất biến                                                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Membership` (có sẵn)          | Thêm `pausedSince?`, `expectedReturnAt?` (date), `lastPauseReminderAt?`. M03 mở các chuyển `ACTIVE→PAUSED`, `PAUSED→ACTIVE`, `ACTIVE/PAUSED→WITHDRAWN`.                                                                                                                                | Partial unique `membership_live` và `CHECK membership_keep_seat_paused` của M02 giữ nguyên.                                                                                            |
| `MembershipChange` (có sẵn)    | Thêm `correctsId?` (FK tự tham chiếu), `voidedAt?`, `voidReason?`. `source` mở rộng: `TEACHER_PAUSE`, `STUDENT_REQUEST`, `TEACHER_RETURN`, `TEACHER_WITHDRAW`, `HISTORY_CORRECTION`.                                                                                                   | Append-only (trigger M02); sửa sai = bản ghi mới `HISTORY_CORRECTION` trỏ `correctsId` + đánh dấu `voidedAt` trên bản cũ qua hàm riêng — cột khác vẫn bất biến.                        |
| `MembershipRequest`            | `membershipId`, `kind` (`PAUSE`/`RETURN`/`WITHDRAW`), `status` (`PENDING`/`APPROVED`/`REJECTED`/`WITHDRAWN`/`CANCELLED`), `requestedStart?` (date), `expectedReturn?` (date), `reason?` (≤1.000), `reviewReason?` (≤1.000), `requestedById`, `reviewedById?`, `reviewedAt?`, `version` | Partial unique `(workspaceId, membershipId) WHERE status='PENDING'` — một yêu cầu đang chờ/membership; `REJECTED` cần `reviewReason`; quyết định không tự đổi học phí (`STUDENT-016`). |
| `StudentNote`                  | `studentId`, `classId?` (null = cấp workspace), `body` (≤5.000), `updatedById`, `version`                                                                                                                                                                                              | Unique `(workspaceId, studentId, classId)` (dùng `NULLS NOT DISTINCT`); một ghi chú mỗi loại; không bao giờ vào DTO học viên (`STUDENT-033`).                                          |
| `StudentTag`, `StudentTagLink` | `StudentTag`: `label` (1–30, chuẩn hóa NFC/trim), `normalizedLabel`; `StudentTagLink`: `studentId`, `tagId`                                                                                                                                                                            | Unique `(workspaceId, normalizedLabel)`; unique `(workspaceId, studentId, tagId)`; tối đa 10 nhãn/học viên kiểm tra dưới khóa hàng `WorkspaceStudent` (`STUDENT-034`).                 |

### 5.2 Lịch học

| Thực thể            | Trường chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Bất biến                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Recurrence`        | `classId`, `timezone` (IANA), `localStartDate` (date), `rule` (JSON có `schemaVersion`: `intervalWeeks` 1–4, `slots[]` = `{weekday 0–6, startLocal "HH:MM", durationMin}`, `end` = `{count}`, `{untilDate}` hoặc `{open: true}` (lớp chạy liên tục, M02 Q16), `skipHolidays`, `exclusions[]` (date), `dstChoices{}`), `status` (`ACTIVE`/`ENDED`), `generatedThrough?` (date — chuỗi `open` đã sinh buổi tới hết ngày này; chuỗi tách kế thừa), `splitFromId?`, `createdById`, `version`                                                                                                | Bắt buộc có `count`, `untilDate` hoặc `open` (M02 Q16, chủ dự án duyệt 10/12/2026). Chuỗi `open` không bao giờ sinh vô hạn: chỉ có buổi trong 8 tuần tới (`M03_LIMITS.rollingWeeks`), job hằng ngày sinh tiếp — giữ tinh thần `SCHEDULE-005`; `slots` khác thứ có thể khác giờ (`SCHEDULE-006`); “sửa từ buổi này về sau” tạo `Recurrence` mới với `splitFromId`, chuỗi cũ `ENDED`. |
| `Lesson`            | `classId`, `recurrenceId?`, `makeupForId?`, `code` (`B001`), `title?` (≤150), `startsAt`, `endsAt`, `timezone`, `localOrigin` (JSON: `localDate`, `startLocal`, `endLocal`, `dstChoice?`), `mode` (`ONLINE`/`IN_PERSON`), `modeOverridden`, `location?` (≤300), `meetingUrlCipher?`, `meetingUrlKeyVer?`, `plan?` (≤5.000), `kind` (`REGULAR`/`MAKEUP`/`EXTRA`), `status` (`DRAFT`/`SCHEDULED`/`COMPLETED`/`CANCELLED`), `isSeriesException`, `publishedAt?`, `cancelledAt?`, `cancelReason?`, `completedAt?`, `completionNote?`, `pastCreationReason?`, `attendanceVersion`, `version` | Unique `(workspaceId, classId, code)`; CHECK `endsAt > startsAt`, thời lượng 15 phút–12 giờ (`SCHEDULE-009`); exclusion `lesson_no_overlap` (M03-D04); partial unique `(workspaceId, makeupForId) WHERE makeupForId IS NOT NULL AND status <> 'CANCELLED'` (`SCHEDULE-033`); `kind='MAKEUP'` ⇔ `makeupForId` có giá trị; `status='CANCELLED'` cần `cancelReason`.                   |
| `LessonPrivateNote` | `lessonId`, `body` (≤5.000), `updatedById`, `version`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Một bản/buổi; không vào DTO học viên.                                                                                                                                                                                                                                                                                                                                               |
| `LessonRevision`    | `lessonId`, `version`, `kind` (`CREATED`/`PUBLISHED`/`RESCHEDULED`/`EDITED`/`CANCELLED`/`RESTORED`/`COMPLETED`/`REOPENED`/`CORRECTED`), `scope` (`THIS`/`THIS_AND_FOLLOWING`/`ALL_FUTURE`/`BULK`), `before` (JSON), `after` (JSON), `reason?`, `actorId`                                                                                                                                                                                                                                                                                                                                | Unique `(workspaceId, lessonId, version)`; append-only; JSON chỉ chứa **cờ** “link đã đổi”, không chứa link hay cipher (`SCHEDULE-056`).                                                                                                                                                                                                                                            |
| `LessonJoinEvent`   | `lessonId`, `membershipId`, `clickedAt`, `outcome` (`REDIRECTED`/`DENIED_WINDOW`/`DENIED_STATUS`/`NO_LINK`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Append-only; không đọc trong tính điểm danh (`SCHEDULE-046`); giữ 180 ngày.                                                                                                                                                                                                                                                                                                         |
| `Holiday`           | `workspaceId?` (null = hệ thống do Admin), `date` (date), `name` (≤100), `createdById`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Unique `(workspaceId, date)` `NULLS NOT DISTINCT`; chỉ dùng khi xem trước/tạo lịch, **không** tự hủy buổi đã có (`SCHEDULE-014`).                                                                                                                                                                                                                                                   |
| `ReminderDispatch`  | `lessonId`, `kind` (`STUDENT_24H_WEB`/`STUDENT_24H_EMAIL`/`STUDENT_15M_WEB`/`TEACHER_LINK_MISSING`/`TEACHER_LOCATION_MISSING`/`TEACHER_ATTENDANCE_30M`/`TEACHER_ATTENDANCE_24H`), `lessonVersion`, `userId`, `outboxEventId`, `createdAt`                                                                                                                                                                                                                                                                                                                                               | Unique `(workspaceId, lessonId, kind, lessonVersion, userId)` — chống gửi trùng khi sweeper chạy lại hoặc restore.                                                                                                                                                                                                                                                                  |

`Classroom` thêm `nextLessonSeq` (mặc định 1) và `lateThresholdMinutes?` (null = cấu hình Admin). Mã buổi: `B` + đệm 0 tối thiểu 3 chữ số, mở rộng khi >999 (giống `CodeCounter`).

Hình thức/địa điểm/link: buổi mới **kế thừa** từ lớp (`mode`, `location`, `meetingUrlCipher`) tại thời điểm tạo và lưu bản sao trên buổi; `modeOverridden=true` khi giáo viên sửa riêng buổi (`SCHEDULE-038`). Đổi mặc định của lớp hỏi “áp dụng cho các buổi tương lai chưa ghi đè?” (preview số buổi).

### 5.3 Điểm danh và báo vắng

| Thực thể                | Trường chính                                                                                                                                                                                                                                                                                                                                                        | Bất biến                                                                                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AttendanceRoster`      | `lessonId`, `membershipId`, `eligible`, `ineligibleReason?` (`PAUSED_AT_START`/`JOINED_AFTER_START`/`LEFT_BEFORE_START`), `exceptionReason?` (≤1.000), `exceptionById?`, `asOf` (= `lesson.startsAt` lúc chụp)                                                                                                                                                      | Unique `(workspaceId, lessonId, membershipId)`; ngoại lệ late-join cần lý do + audit (`ATTENDANCE-008`).                                                                                                                  |
| `Attendance`            | `rosterId`, `absenceRequestId?`, `status` (`PRESENT`/`LATE`/`EXCUSED_ABSENCE`/`UNEXCUSED_ABSENCE`), `lateMinutes?`, `earlyLeaveMinutes?` (0–720), `studentNote?` (≤1.000), `recordedById`, `recordedAt`, `firstRecordedAt`, `voidedAt?`, `voidReason?`, `version`                                                                                                   | Unique `(workspaceId, rosterId)` — **một kết quả hiện hành/học viên/buổi** (`ATTENDANCE-056`); chỉ tạo khi giáo viên Lưu; `voidedAt` không phải trạng thái thứ năm; không hard-delete (`ATTENDANCE-021`).                 |
| `AttendancePrivateNote` | `attendanceId`, `body` (≤2.000), `updatedById`, `version`                                                                                                                                                                                                                                                                                                           | Một bản/kết quả; không bao giờ vào DTO học viên.                                                                                                                                                                          |
| `AttendanceRevision`    | `attendanceId`, `version`, `kind` (`CREATED`/`CORRECTED`/`VOIDED`/`HISTORY_ADJUSTED`), `before` (JSON), `after` (JSON), `reason?`, `actorId`                                                                                                                                                                                                                        | Append-only; `CORRECTED`/`VOIDED`/`HISTORY_ADJUSTED` bắt buộc `reason` (`ATTENDANCE-019/020`).                                                                                                                            |
| `AttendanceDraft`       | `lessonId`, `payload` (JSON: membershipId → trạng thái/phút/ghi chú), `basedOnVersion` (= `attendanceVersion` lúc mở), `updatedById`, `updatedAt`                                                                                                                                                                                                                   | Unique `(workspaceId, lessonId)`; không đọc trong thống kê hay DTO học viên (`ATTENDANCE-016`); xóa khi Lưu thành công.                                                                                                   |
| `AbsenceRequest`        | `lessonId`, `membershipId`, `code` (`BV`), `status` (`PENDING`/`APPROVED`/`REJECTED`/`WITHDRAWN`/`CANCELLED`), `reason?` (≤1.000), `reviewNote?` (≤1.000), `rejectReason?` (≤1.000), `source` (`STUDENT`/`TEACHER_ON_BEHALF`), `lessonVersion`, `needsReconfirm`, `afterStartException?`, `requestedById`, `requestedAt`, `reviewedById?`, `reviewedAt?`, `version` | Unique `(workspaceId, code)`; partial unique `(workspaceId, lessonId, membershipId) WHERE status IN ('PENDING','APPROVED')` — một yêu cầu hiện hành (`ATTENDANCE-031`); `REJECTED` cần `rejectReason` (`ATTENDANCE-035`). |
| `AbsenceRevision`       | `requestId`, `version`, `kind` (`SUBMITTED`/`EDITED`/`APPROVED`/`REJECTED`/`WITHDRAWN`/`CANCELLED`/`RESCHEDULED`/`DECISION_CHANGED`), `snapshot` (JSON), `actorId`                                                                                                                                                                                                  | Append-only.                                                                                                                                                                                                              |
| `AttendanceDispute`     | `attendanceId`, `requestedById`, `body` (≤1.000), `status` (`OPEN`/`RESOLVED_CHANGED`/`RESOLVED_UNCHANGED`/`WITHDRAWN`), `response?` (≤1.000), `resolvedById?`, `resolvedAt?`                                                                                                                                                                                       | Partial unique `(workspaceId, attendanceId) WHERE status='OPEN'`; giải quyết **không** tự sửa điểm danh — đổi kết quả là lệnh sửa riêng có lý do (`ATTENDANCE-045`).                                                      |

### 5.4 Cấu hình mới trong registry Admin

Bổ sung vào `settingRegistry` (M01-D07), có schema và safe bounds. Biên chọn theo R-21, cần duyệt ở Q11.

| Khóa                                        | Mặc định | Biên     | Nguồn                            |
| ------------------------------------------- | -------- | -------- | -------------------------------- |
| `schedule.max_lessons_per_batch`            | 100      | 10–200   | SCHEDULE-008                     |
| `schedule.max_lessons_per_class`            | 500      | 50–1.000 | SCHEDULE-008                     |
| `schedule.horizon_months`                   | 24       | 3–36     | SCHEDULE-008                     |
| `schedule.join_open_before_minutes`         | 15       | 0–60     | SCHEDULE-042                     |
| `schedule.join_close_after_minutes`         | 30       | 0–180    | SCHEDULE-042                     |
| `schedule.short_notice_hours`               | 2        | 0–24     | SCHEDULE-030                     |
| `schedule.min_gap_warning_minutes`          | 15       | 0–60     | SCHEDULE-021                     |
| `schedule.student_reminder_hours`           | 24       | 1–72     | SCHEDULE-049                     |
| `schedule.student_reminder_minutes`         | 15       | 5–120    | SCHEDULE-049                     |
| `attendance.edit_window_days`               | 7        | 1–30     | ATTENDANCE-020                   |
| `attendance.dispute_window_days`            | 7        | 1–30     | ATTENDANCE-045                   |
| `attendance.late_threshold_minutes`         | 10       | 1–60     | ATTENDANCE-014 (lớp ghi đè được) |
| `attendance.warn_rate_percent`              | 80       | 50–100   | ATTENDANCE-050                   |
| `attendance.warn_min_recorded`              | 5        | 1–20     | ATTENDANCE-050                   |
| `attendance.warn_consecutive_unexcused`     | 3        | 2–10     | ATTENDANCE-050                   |
| `attendance.absence_max_lessons_per_submit` | 10       | 1–20     | ATTENDANCE-030                   |
| `student.pause_reminder_days`               | 30       | 7–90     | STUDENT-013                      |

## 6. Ràng buộc database và RLS

### 6.1 Constraint/index bắt buộc trong migration SQL

- `CREATE EXTENSION IF NOT EXISTS btree_gist;` (có sẵn trong contrib của image `postgres:18-bookworm`; migration role cần quyền tạo extension — xem Q09). Exclusion:

  ```sql
  ALTER TABLE "Lesson" ADD CONSTRAINT lesson_no_overlap
    EXCLUDE USING gist ("workspaceId" WITH =,
      tstzrange("startsAt", "endsAt", '[)') WITH &&)
    WHERE (status IN ('SCHEDULED', 'COMPLETED'));
  ```

  Hai buổi tiếp giáp (`end = start`) không trùng. Workspace = một giáo viên chủ sở hữu, nên “trùng lịch của giáo viên trong workspace” (`SCHEDULE-020`) tương đương ràng buộc theo `workspaceId`.

- Các partial unique ở mục 5 (`membership_request_pending`, `lesson_makeup_live`, `absence_current`, `dispute_open`).
- `CHECK`: thời lượng buổi 15–720 phút; `lateMinutes`, `earlyLeaveMinutes` ≥ 0; `kind='MAKEUP' = (makeupForId IS NOT NULL)`; `status='CANCELLED'` ⇒ `cancelReason IS NOT NULL`; `mode='ONLINE'` mới có `meetingUrlCipher`; allowlist `MembershipChange.source` (F-03); độ dài chuỗi theo mục 5.
- Constraint trigger hoãn kiểm tra `AttendanceRoster.membershipId` và `Lesson` cùng `classId`; `AbsenceRequest.membershipId` cùng lớp với `lessonId`; `makeupForId` trỏ buổi cùng lớp.
- Trigger chặn `UPDATE` bảng `*Revision`, `LessonJoinEvent`, `ReminderDispatch`, cột `Lesson.code`, `AbsenceRequest.code`, `Attendance.firstRecordedAt`.
- Index: `Lesson (workspaceId, classId, startsAt)`, `(workspaceId, status, startsAt)` cho sweeper, `(workspaceId, recurrenceId)`; `MembershipChange (workspaceId, membershipId, effectiveAt)` đã có; `AbsenceRequest (workspaceId, lessonId, status)`.
- Không dùng `now()` trong predicate index; không `CHECK` tổng số buổi/lớp bằng truy vấn bảng khác — giới hạn 500 buổi/lớp kiểm tra trong service dưới khóa lớp.

### 6.2 Ngữ cảnh truy cập mới

Mở rộng transaction-local context M01/M02:

```text
app.actor_role       … | MEMBER                 (mới)
app.workspace_id     workspace của lớp, do service resolve từ membership của chính user
app.membership_id    chỉ với MEMBER; service xác minh membership.studentId → WorkspaceStudent.userId = app.user_id
```

`MEMBER` được dùng cho mọi lệnh ghi của học viên trong M03. Lệnh đọc của học viên vẫn chạy với `STUDENT` + hàm projection.

### 6.3 Chính sách RLS

| Bảng                                                                                                                          | Teacher (owner)                       | Student (`STUDENT`)                                                                        | Ngữ cảnh hẹp                                                                   | Admin                          |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------ |
| `Recurrence`, `LessonPrivateNote`, `LessonRevision`, `AttendanceDraft`, `AttendancePrivateNote`, `StudentNote`, `StudentTag*` | Đọc/ghi                               | Không                                                                                      | —                                                                              | Không                          |
| `Lesson`                                                                                                                      | Đọc/ghi                               | **Không đọc bảng**; chỉ qua `member_lessons(from, to)` và `member_lesson_join(id)`         | `MEMBER`: không                                                                | Không                          |
| `Holiday`                                                                                                                     | Đọc hệ thống + ghi của workspace mình | Không                                                                                      | —                                                                              | Ghi hàng `workspaceId IS NULL` |
| `AttendanceRoster`, `Attendance`, `AttendanceRevision`                                                                        | Đọc/ghi                               | Đọc hàng của membership mình (qua hàm `app_my_membership_ids()` `STABLE SECURITY DEFINER`) | —                                                                              | Không                          |
| `AbsenceRequest`, `AbsenceRevision`                                                                                           | Đọc/ghi                               | Đọc hàng của membership mình                                                               | `MEMBER`: `INSERT`/`UPDATE` đúng `app.membership_id`                           | Không                          |
| `AttendanceDispute`                                                                                                           | Đọc/ghi                               | Đọc hàng của membership mình                                                               | `MEMBER`: `INSERT`/`UPDATE` (rút) với `attendanceId` thuộc `app.membership_id` | Không                          |
| `MembershipRequest`                                                                                                           | Đọc/ghi                               | Đọc của mình                                                                               | `MEMBER`: `INSERT`/`UPDATE` (rút) đúng `app.membership_id`                     | Không                          |
| `LessonJoinEvent`                                                                                                             | Đọc                                   | Không                                                                                      | `MEMBER`: `INSERT` đúng `app.membership_id`                                    | Không                          |
| `ReminderDispatch`                                                                                                            | Không                                 | Không                                                                                      | `SYSTEM` (worker có workspace): `SELECT`/`INSERT`                              | Không                          |
| `CodeCounter`                                                                                                                 | Như M02                               | Không                                                                                      | `MEMBER`: chỉ series `BV` của `app.workspace_id`                               | Không                          |

Hàm projection (`SECURITY DEFINER`, `SET search_path = pg_catalog, public`, chủ sở hữu là role migration, `GRANT EXECUTE` cho runtime role):

- `member_lessons(p_from timestamptz, p_to timestamptz)` — trả các buổi `status <> 'DRAFT'` và `publishedAt IS NOT NULL` của mọi membership của `app.user_id` mà buổi nằm trong **khoảng hiệu lực** theo `STUDENT-003` (mục 8.1). Cột trả về: id, mã, lớp, tiêu đề, `startsAt`, `endsAt`, `timezone`, `mode`, `location`, `hasMeetingLink` (boolean), `plan`, `kind`, `status`, `cancelReason`. Không trả `meetingUrlCipher`, `LessonPrivateNote`, `pastCreationReason`.
- `member_lesson_join(p_lesson_id text)` — kiểm tra toàn bộ điều kiện join (mục 8.5) bằng giờ database; trả `(outcome, cipher, keyVer, membershipId, workspaceId)`; cipher chỉ khác null khi `outcome = 'ALLOWED'`. Giải mã nằm ở service, không ở SQL.

Admin chỉ thấy số tổng hợp (số buổi đã xếp/hoàn thành trong `WorkspaceUsage` nếu cần); không có policy đọc bảng M03. Worker dùng `SYSTEM` có workspace với quyền tối thiểu theo job.

## 7. State machine

### 7.1 Membership (M03 mở thêm)

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: nhận lời / giáo viên thêm (M02)
  ACTIVE --> PAUSED: giáo viên khởi tạo hoặc duyệt yêu cầu; chọn giữ/trả chỗ
  PAUSED --> ACTIVE: quay lại (yêu cầu hoặc giáo viên); kiểm tra tài khoản, lớp, chỗ
  PAUSED --> PAUSED: không còn chỗ → giữ PAUSED, đề xuất lớp khác/chờ
  ACTIVE --> WITHDRAWN: thôi học (ghi nhận hoặc duyệt yêu cầu)
  PAUSED --> WITHDRAWN: thôi học
  ACTIVE --> COMPLETED: kết thúc lớp (M02)
  PAUSED --> COMPLETED: kết thúc lớp (M02)
  COMPLETED --> ACTIVE: mở lại lớp, chọn từng người (M02)
  ACTIVE --> TRANSFERRED: chuyển lớp (M06)
  PAUSED --> TRANSFERRED: chuyển lớp (M06)
```

`WITHDRAWN`/`TRANSFERRED` là terminal cho episode; tái gia nhập = lời mời mới → `Membership` mới, mã `HV` cũ (`STUDENT-025`, đã có ở M02). `PAUSED` không có hạn cứng; nhắc giáo viên mỗi `student.pause_reminder_days` (`STUDENT-013`). Ngày dự kiến quay lại chỉ để nhắc, **không** tự `ACTIVE` (`STUDENT-012`).

`MembershipRequest`: `PENDING → APPROVED | REJECTED | WITHDRAWN (học viên rút) | CANCELLED (membership đổi trạng thái khác, lớp kết thúc)`.

### 7.2 Buổi học

```mermaid
stateDiagram-v2
  [*] --> DRAFT: tạo (lẻ / lặp / từ lịch dự kiến)
  DRAFT --> [*]: xóa nháp (không phụ thuộc)
  DRAFT --> SCHEDULED: công bố (không trùng, trong giới hạn)
  SCHEDULED --> SCHEDULED: đổi lịch / sửa (giữ ID, mã; version+1)
  SCHEDULED --> CANCELLED: hủy có lý do
  CANCELLED --> SCHEDULED: khôi phục (không trùng, chưa có buổi bù hiệu lực)
  SCHEDULED --> COMPLETED: giáo viên đánh dấu sau giờ kết thúc (sớm: có lý do)
  COMPLETED --> SCHEDULED: mở lại để sửa sai (lý do + audit; không tự mở join)
```

Nhãn hiển thị “sắp diễn ra / đang diễn ra / đã qua” tính lúc đọc từ `startsAt`/`endsAt` và giờ server, không lưu (`SCHEDULE-024`). Buổi `SCHEDULED` đã qua giờ kết thúc mà chưa hoàn thành hiện trong “việc cần làm” của giáo viên; **không** có job tự chuyển `COMPLETED` (Q04).

### 7.3 Báo vắng, điểm danh, đối soát

```text
AbsenceRequest:    PENDING → APPROVED | REJECTED | WITHDRAWN | CANCELLED
                   APPROVED/REJECTED → (đổi quyết định có lý do, trước khi lưu điểm danh) REJECTED/APPROVED
                   needsReconfirm = true khi buổi đổi ngày/giờ (giữ nguyên ID và trạng thái)
Attendance:        (chưa có hàng) → PRESENT | LATE | EXCUSED_ABSENCE | UNEXCUSED_ABSENCE  khi Lưu
                   sửa = revision; voidedAt = vô hiệu bản sai (loại khỏi thống kê, giữ lịch sử)
AttendanceDispute: OPEN → RESOLVED_CHANGED | RESOLVED_UNCHANGED | WITHDRAWN
```

## 8. Thuật toán và giao dịch chính

### 8.1 Quyền học viên theo trạng thái (STUDENT-003) và khoảng hiệu lực

Từ `MembershipChange` (bỏ bản ghi `voidedAt`), dựng các đoạn trạng thái `[effectiveAt_i, effectiveAt_{i+1})` cho từng membership. Hàm thuần `statusAt(changes, t)` và `episodeWindow(changes)` dùng chung cho service và SQL (`member_lessons` cài cùng logic, test đối chiếu hai bên bằng bảng ca chung).

| Trạng thái hiện tại       | Lịch                                               | Join  | Báo vắng | Yêu cầu            | Điểm danh/kết quả của mình |
| ------------------------- | -------------------------------------------------- | ----- | -------- | ------------------ | -------------------------- |
| `ACTIVE`                  | Toàn bộ buổi đã công bố từ `joinedAt`              | Có    | Có       | Nghỉ, thôi học     | Có                         |
| `PAUSED`                  | Có (thấy thay đổi lịch), **không nhắc**            | Không | Không    | Quay lại, thôi học | Có                         |
| `TRANSFERRED`/`WITHDRAWN` | Chỉ buổi có `startsAt < endedAt` (lịch sử cá nhân) | Không | Không    | Không              | Có (lịch sử)               |
| `COMPLETED`               | Chỉ buổi trước `completedAt`                       | Không | Không    | Không              | Có                         |

Tài khoản `LOCKED` hoặc workspace không `ACTIVE` ghi đè: chặn join, báo vắng, yêu cầu; đọc lịch sử vẫn theo chính sách M01 (`STUDENT-031/032`, `SCHEDULE-052`).

### 8.2 Tạm nghỉ, quay lại, thôi học

Mọi lệnh dưới `withCapacityLock(workspace, [classId])`, đọc `now()` database, recheck sau khóa:

- **Tạm nghỉ** (`STUDENT-009–013`): input `effectiveDate` (bắt buộc, theo múi giờ lớp, không quá khứ quá `attendance.edit_window_days` nếu không có lý do sửa lịch sử), `expectedReturn?`, `keepSeat` (chọn riêng từng người), `reason`. Ghi `Membership(PAUSED, keepSeat, pausedSince, expectedReturnAt)` + `MembershipChange(ACTIVE→PAUSED, effectiveAt = 00:00 ngày đó theo TZ lớp)`; nếu có `MembershipRequest PENDING` loại `PAUSE` thì `APPROVED`. Trả chỗ (`keepSeat=false`) làm giảm `occupied` → nếu lớp có waitlist, thông báo web cho giáo viên (không tự mời — INVITATION-037). Báo vắng `PENDING/APPROVED` cho buổi trong kỳ nghỉ → `CANCELLED`. Học viên nhận email + web.
- **Quay lại** (`STUDENT-014/015`): kiểm tra tài khoản `ACTIVE`, lớp `ACTIVE`, workspace `ACTIVE`; nếu `keepSeat=false` thì cần `available ≥ 1` (công thức M02 8.2); hạn mức người không đổi (PAUSED đã tính vào `persons` — `STUDENT-045`). Không đủ chỗ → `CLASS_FULL`, membership giữ `PAUSED`, phản hồi gợi ý lớp khác/danh sách chờ. Thành công → `ACTIVE`, `keepSeat=false`, `MembershipChange(PAUSED→ACTIVE)`. Không tự mở lại hạn bài tập (`STUDENT-019`, M05).
- **Thôi học** (`STUDENT-021–024`): lý do + ngày hiệu lực + xác nhận; `WITHDRAWN`, `endedAt`, `keepSeat=false`; trả chỗ; hủy báo vắng tương lai và `MembershipRequest` đang chờ; không điều kiện hết nợ, không đụng `Receivable`.
- **Sửa sai lịch sử** (`STUDENT-043`): chỉ giáo viên, lý do bắt buộc; bước `preview` trả tác động: số buổi đổi điều kiện điểm danh, số kết quả điểm danh sẽ bị loại/thêm, thay đổi `occupied`/`persons`; bước `apply` với `expectedVersion` ghi `MembershipChange HISTORY_CORRECTION`, chạy lại roster các buổi bị ảnh hưởng (8.6), ghi `AttendanceRevision HISTORY_ADJUSTED` cho kết quả bị loại (void, không xóa).

### 8.3 Mở rộng lịch lặp và xem trước

```text
expand(rule, tz, localStartDate, holidays, limits):
  out := []; week := startOfWeek(localStartDate)
  while not done(rule.end, out) and guard < limits.maxIterations:
    if weekIndex(week) % rule.intervalWeeks == 0:
      for slot in rule.slots sorted by weekday:
        d := week + slot.weekday
        if d < localStartDate or d in rule.exclusions: continue
        if rule.skipHolidays and d in holidays: mark SKIPPED_HOLIDAY; continue   -- count không bị trừ
        candidates := localToInstants(d, slot.startLocal, tz)                     -- 0, 1 hoặc 2
        if |candidates| == 0: need DST_GAP choice (SHIFT_FORWARD | SKIP)
        if |candidates| == 2: need DST_OVERLAP choice (EARLIER | LATER)
        start := chosen; end := start + slot.durationMin                           -- buổi qua nửa đêm hợp lệ
        out += { d, start, end }
    week += 7 days (theo lịch, không phải 168 giờ)
  enforce: |out| ≤ max_lessons_per_batch; total(class) + |out| ≤ max_lessons_per_class;
           last ≤ now + horizon_months (trừ khi Admin cho phép)
```

- `localToInstants(date, time, tz)`: lấy offset tại các instant lân cận bằng `Intl.DateTimeFormat(…, { timeZone, timeZoneName: 'longOffset' })`, thử mỗi offset ứng viên và giữ những instant format ngược lại đúng `date time` → 0 (giờ thiếu), 1, hoặc 2 (giờ trùng). Hàm thuần, test bằng `America/New_York`, `Europe/London`, `Australia/Sydney` và `Asia/Ho_Chi_Minh`.
- Tạo theo số buổi: ngày bị bỏ do ngày nghỉ/ngoại lệ **không** tính vào `count` → lịch kéo dài cho đủ (`SCHEDULE-013`).
- `preview` (không ghi DB) trả từng dòng: ngày địa phương, giờ theo TZ lớp và TZ người xem, cờ `HOLIDAY_SKIPPED`, `DST_CHOICE_REQUIRED`, `CONFLICT` (trùng buổi đã công bố — chặn), `DRAFT_CONFLICT` (trùng nháp — cảnh báo), `GAP_WARNING` (<15 phút), `STUDENT_CONFLICT` (số học viên cùng workspace bị trùng, không nêu tên lớp khác — `SCHEDULE-022`), `PAST` (cần lý do, không nhắc — `SCHEDULE-011`). Giáo viên bỏ từng dòng hoặc chọn DST rồi `create` với `previewHash` để server phát hiện dữ liệu đã đổi (`SCHEDULE-023`).
- `create` mặc định tạo **nháp**; tùy chọn “Tạo và công bố” chạy 8.4 trong cùng transaction cho các dòng hợp lệ.

### 8.4 Công bố, đổi lịch và chống trùng

```text
publish(lessonIds, expectedVersions):
  lock Workspace FOR UPDATE                   -- tuần tự hóa mọi thay đổi lịch của workspace
  now := select now()
  lock Classroom(s) theo id; lock Lesson rows theo id
  recheck: lớp ACTIVE, workspace ACTIVE, version khớp, status DRAFT
  conflicts := lessons SCHEDULED/COMPLETED của workspace có tstzrange && range mới
  if conflicts: 409 LESSON_OVERLAP + danh sách (mã buổi, lớp, giờ) — không ghi gì
  update status = SCHEDULED, publishedAt = now, version+1; LessonRevision PUBLISHED
  outbox lesson.published (gộp theo lớp + lô: một thông báo/học viên — SCHEDULE-047)
  -- exclusion constraint là lưới an toàn cuối: lỗi 23P01 map sang LESSON_OVERLAP
```

Đổi lịch (`SCHEDULE-027–031`) dùng cùng khóa và các phạm vi:

| Phạm vi              | Hành vi                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `THIS`               | Sửa một buổi; đánh dấu `isSeriesException = true` nếu thuộc chuỗi.                                                                                                                                        |
| `THIS_AND_FOLLOWING` | Kết thúc chuỗi cũ tại buổi trước; tạo `Recurrence` mới (`splitFromId`) với rule mới; cập nhật **tại chỗ** các buổi tương lai chưa `COMPLETED`/`CANCELLED` (giữ ID/mã), sinh thêm/hủy phần chênh số lượng. |
| `ALL_FUTURE`         | Như trên nhưng áp dụng từ buổi tương lai đầu tiên của chuỗi.                                                                                                                                              |

- Buổi ngoại lệ (`isSeriesException`) **giữ nguyên** mặc định; muốn ghi đè phải xác nhận rõ (`SCHEDULE-028`). Buổi `COMPLETED` không bao giờ bị sửa bằng bulk.
- Mọi lệnh có preview (danh sách buổi đổi, xung đột, báo vắng bị ảnh hưởng) trước khi áp dụng.
- Còn dưới `short_notice_hours` trước giờ học: bắt buộc lý do và gửi thông báo (`SCHEDULE-030`). Buổi đang diễn ra/đã qua: lệnh `correct` riêng với lý do + preview tác động lên điểm danh/báo vắng (`SCHEDULE-031`).
- Đổi ngày/giờ: `version+1` (vô hiệu nhắc cũ — M03-D11); báo vắng `PENDING/APPROVED` của buổi → `needsReconfirm = true`, `AbsenceRevision RESCHEDULED`, thông báo hai bên, **không tự duyệt lại** (`ATTENDANCE-041`); nếu chưa có điểm danh, roster sẽ tính theo `startsAt` mới khi lưu.
- Đổi link/hình thức: buổi mới cấp link mới từ lần join kế tiếp; thông báo học viên “link đã cập nhật” (không chứa link); revision chỉ ghi cờ (`SCHEDULE-045`).
- Đổi múi giờ lớp chỉ áp dụng buổi tạo sau; đổi buổi cũ là lệnh riêng với lựa chọn “giữ instant” hoặc “giữ giờ địa phương”, có preview (`SCHEDULE-019`).
- Kéo thả trên lịch giáo viên = `reschedule THIS` với dialog xác nhận và cùng kiểm tra trùng (`SCHEDULE-053`).

### 8.5 Hủy, bù, khôi phục, hoàn thành, tham gia

- **Hủy** (`SCHEDULE-032`): lý do + xác nhận; `CANCELLED`, `cancelledAt`; join/điểm danh mới bị chặn; kết quả điểm danh đã có giữ nhưng loại khỏi thống kê (`ATTENDANCE-022`); báo vắng `PENDING/APPROVED` → `CANCELLED` (`ATTENDANCE-042`); thông báo web + email (cả học viên `PAUSED` — `SCHEDULE-048`).
- **Ẩn buổi đã hủy khỏi lịch** (chủ dự án duyệt 14/12/2026). Giáo viên của lớp đang hoạt động hoặc đã kết thúc có thể ẩn và hiện lại buổi `CANCELLED`. Buổi ẩn nằm trong bộ lọc **Đã ẩn** của tab Lịch học của lớp. Lịch giáo viên, lịch học viên và bản tải lịch `.ics` bỏ qua buổi này. Trang chi tiết, trạng thái hủy, mã buổi, buổi bù, lịch sử và mọi dữ liệu gắn buổi vẫn được giữ. Khôi phục buổi theo `SCHEDULE-034` cũng đưa buổi về lịch. Thao tác dùng `PATCH /api/m03/lessons/{id}/schedule-visibility` với `{ expectedVersion, hidden }`, ghi phiên bản và làm mới lịch đang mở.
- **Buổi bù** (`SCHEDULE-033`): tạo `Lesson MAKEUP` với `makeupForId` → buổi gốc `CANCELLED` cùng lớp; partial unique chặn bù thứ hai còn hiệu lực. Báo vắng không sao chép sang buổi bù (`ATTENDANCE-043`).
- **Buổi bổ sung** (`SCHEDULE-035`): `EXTRA`, không đụng học phí.
- **Khôi phục** (`SCHEDULE-034`): chỉ khi không có buổi bù hiệu lực, không trùng, lớp `ACTIVE`; về `SCHEDULED`, `version+1`; báo vắng đã hủy **không** hồi sinh.
- **Hoàn thành** (`SCHEDULE-036/037`): chỉ sau `endsAt`, trước đó cần lý do; không tự tạo điểm danh. Buổi chưa điểm danh vẫn hoàn thành được nhưng hộp xác nhận phải báo rõ và có nút Điểm danh (Audit 06, D11). Mở lại `COMPLETED → SCHEDULED` chỉ để sửa sai, lý do + audit, join vẫn bị chặn vì đã qua cửa sổ.
- **Tham gia** (`SCHEDULE-042–046`): `member_lesson_join` kiểm tra theo thứ tự: tài khoản `ACTIVE` → workspace `ACTIVE` → lớp `ACTIVE` → membership của user `ACTIVE` → buổi `SCHEDULED` và đã công bố → `now ∈ [startsAt − open_before, endsAt + close_after]` → có link. Kết quả ghi `LessonJoinEvent` với `outcome`. Thành công: service giải mã (AES-256-GCM, `keyVersion`), trả `303 Location` + `Cache-Control: no-store` + `Referrer-Policy: no-referrer`. Từ chối: trang lobby giải thích (chưa mở/đã đóng/buổi đã hủy) và giờ mở cửa theo TZ của học viên. Buổi trực tiếp: lobby hiện địa điểm, không có nút join.
- **Xuất `.ics`** (`SCHEDULE-055`): sinh text thủ công (RFC 5545, không dependency), mỗi `VEVENT` có `UID = lessonId@qllh`, `DTSTART/DTEND` UTC, `SUMMARY`, `LOCATION` (buổi trực tiếp), `DESCRIPTION` chỉ có **link tới trang lớp trong QLLH** (phải đăng nhập), không link họp; `STATUS:CANCELLED` cho buổi hủy.

### 8.6 Roster điểm danh theo lịch sử

```text
rosterFor(lesson):
  for m in Membership of lesson.classId (mọi trạng thái, kể cả đã rời):
    s := statusAt(changes(m), lesson.startsAt)
    if s == null  (chưa vào lớp tại startsAt): ineligible JOINED_AFTER_START   -- ngoại lệ được với lý do
    elif s == PAUSED: ineligible PAUSED_AT_START                               -- không điểm danh, không mẫu số
    elif s in (TRANSFERRED, WITHDRAWN, COMPLETED): ineligible LEFT_BEFORE_START
    else eligible (ACTIVE)
```

- Màn điểm danh hiển thị roster tính động; chỉ khi Lưu lần đầu mới ghi `AttendanceRoster` (`asOf = lesson.startsAt`). Đổi giờ buổi trước khi có điểm danh không cần làm gì; sau khi có điểm danh thì đổi giờ là `correct` (8.4) kèm tính lại roster.
- Tài khoản bị khóa **không** loại khỏi roster (`ATTENDANCE-011`).
- Ngoại lệ “vào lớp sau giờ bắt đầu nhưng thực tế có học” (`ATTENDANCE-008`): giáo viên thêm `exceptionReason`, roster `eligible = true`, audit.

### 8.7 Lưu điểm danh

1. Policy: Teacher owner, workspace `ACTIVE`, lớp `ACTIVE` (lớp `COMPLETED`: chỉ bổ sung/sửa lịch sử có lý do — `ATTENDANCE-024`), buổi `SCHEDULED`/`COMPLETED` và `now ≥ startsAt` (`ATTENDANCE-006`).
2. Mở màn: gợi ý `PRESENT` cho người đủ điều kiện **chưa có kết quả**; báo vắng `APPROVED` gợi ý `EXCUSED_ABSENCE`; báo vắng `PENDING` hiện cảnh báo, không kết luận (`ATTENDANCE-005/036/037`). Nếu có `AttendanceDraft` thì nạp nháp, cảnh báo khi `basedOnVersion ≠ attendanceVersion`. Lưu nháp khóa hàng `Lesson`, đòi `basedOnVersion = attendanceVersion` và `expectedDraftVersion = AttendanceDraft.version` (lệch → `409 ATTENDANCE_DRAFT_STALE` kèm nháp hiện tại).
3. Lưu: client gửi **toàn bộ** danh sách eligible + `expectedAttendanceVersion`. Transaction: khóa hàng `Lesson FOR UPDATE`; so version → lệch thì `409 ATTENDANCE_STALE` kèm bản mới nhất; kiểm tra danh sách gửi khớp roster eligible (thiếu/thừa → `ROSTER_MISMATCH`); upsert `AttendanceRoster`; với mỗi hàng: chưa có → tạo `Attendance` + revision `CREATED`; đã có và khác → cần `reason` nếu ngoài lần lưu đầu, revision `CORRECTED`; ngoài `edit_window_days` kể từ `firstRecordedAt` → bắt buộc lý do + cờ xác nhận `historicalAdjustment` (`ATTENDANCE-020`); `attendanceVersion+1`; xóa `AttendanceDraft`; audit; outbox `attendance.recorded` / `attendance.corrected`.
4. Preview trước Lưu: số theo bốn trạng thái + số chưa chọn (`ATTENDANCE-015`). Nút “Tất cả có mặt” chỉ đổi state client (`ATTENDANCE-018`). Rời trang có thay đổi chưa lưu → dialog Tiếp tục / Lưu nháp / Bỏ (`ATTENDANCE-017`).
5. Vô hiệu (`ATTENDANCE-021`): lệnh riêng, lý do bắt buộc, `voidedAt`, revision `VOIDED`; hàng vẫn hiển thị trong lịch sử, loại khỏi thống kê.

### 8.8 Báo vắng

- **Gửi** (`ATTENDANCE-025–031`): học viên chọn ≤ `absence_max_lessons_per_submit` buổi tương lai **cùng lớp**; mỗi buổi một `AbsenceRequest` riêng, mã `BV` riêng, trong một transaction `MEMBER`. Điều kiện mỗi buổi: membership `ACTIVE`, buổi `SCHEDULED` đã công bố, `now < startsAt`; đã có yêu cầu hiện hành → trả lỗi dòng `ABSENCE_EXISTS` kèm liên kết sửa. Sau giờ bắt đầu: chỉ giáo viên tạo với cờ `afterStartException` + lý do.
- **Sửa/rút** (`ATTENDANCE-033/034`): `PENDING` sửa lý do trước `startsAt` (revision `EDITED`); rút trước `startsAt` nếu buổi chưa có điểm danh → `WITHDRAWN`, báo giáo viên.
- **Xử lý** (`ATTENDANCE-035/039`): giáo viên duyệt (phản hồi tùy chọn) hoặc từ chối (lý do bắt buộc). Đổi quyết định trước khi lưu điểm danh: lý do + revision `DECISION_CHANGED`; sau khi lưu: phải dùng sửa điểm danh riêng (8.7). Duyệt **không** tạo `Attendance`.
- **Ghi thay** (`ATTENDANCE-040`): giáo viên tạo với `source = TEACHER_ON_BEHALF`, `requestedById` = giáo viên (tác nhân thật), không giả danh học viên.
- **Đi học dù đã báo vắng** (`ATTENDANCE-038`): giáo viên ghi `PRESENT/LATE`, yêu cầu giữ nguyên, `Attendance.absenceRequestId` liên kết để truy vết.
- **Mã `BV`**: `CodeCounter` series `BV` trong ngữ cảnh `MEMBER` (RLS chỉ cho series này của workspace).

### 8.9 Đối soát

Học viên mở đối soát trong `dispute_window_days` kể từ lần lưu/sửa gần nhất của kết quả đó (`ATTENDANCE-045`); một đối soát mở/kết quả. Giáo viên trả lời `RESOLVED_UNCHANGED` hoặc sửa điểm danh (8.7 với lý do) rồi đánh dấu `RESOLVED_CHANGED`. Quá hạn: UI hướng dẫn liên hệ giáo viên, không cho gửi.

### 8.10 Thống kê và cảnh báo chuyên cần

```text
valid(m)        = Attendance của m: voidedAt IS NULL ∧ roster.eligible ∧ lesson.status ≠ CANCELLED
rate(m)         = count(valid ∧ status ∈ {PRESENT, LATE}) / count(valid) × 100      -- EXCUSED vẫn ở mẫu số
pending(m)      = buổi eligible, lesson SCHEDULED/COMPLETED, startsAt ≤ now, chưa có Attendance hợp lệ
count(valid)=0  → "Chưa có dữ liệu" (không 0%/100%)
```

Ví dụ bắt buộc (thiết kế DB 8): 6 có mặt + 1 muộn + 1 vắng có phép + 1 vắng không phép = 7/9 = 77,78%; thêm 1 buổi chưa điểm danh thì mẫu số vẫn 9. Làm tròn 2 chữ số thập phân khi hiển thị, tính bằng số nguyên trong SQL.

Cảnh báo (`ATTENDANCE-050`): `rate < warn_rate_percent` khi `count(valid) ≥ warn_min_recorded`, **hoặc** `warn_consecutive_unexcused` buổi `UNEXCUSED_ABSENCE` liên tiếp theo `startsAt`. Chỉ hiển thị/thông báo cho giáo viên; không tự đổi membership. Thống kê lớp (`ATTENDANCE-049`) tách: đủ điều kiện, đã/chưa điểm danh, bốn trạng thái, tỷ lệ, số buổi `PAUSED`, số buổi hủy.

### 8.11 Các loại số buổi (hoàn tất bảng M02 5.2)

| Chỉ số              | Định nghĩa M03                                                                  |
| ------------------- | ------------------------------------------------------------------------------- |
| Số buổi đã xếp lịch | `count(Lesson)` với `status IN ('SCHEDULED','COMPLETED')` (nháp hiển thị riêng) |
| Số buổi hoàn thành  | `status = 'COMPLETED'`                                                          |
| Số buổi bị hủy      | `status = 'CANCELLED'`                                                          |
| Số buổi học bù      | `kind = 'MAKEUP'` và `status <> 'CANCELLED'`                                    |
| Tiến độ             | hoàn thành / `plannedSessions`; chênh lệch “đã xếp − dự kiến” báo thiếu/thừa    |

### 8.12 Q13 — “Lưu và tạo lịch học” khi tạo lớp

Bước Xem lại của popup tạo lớp có thêm nút thứ hai khi đủ `plannedWeekdays`, `plannedStartTime/EndTime`, `expectedStart` và (`plannedSessions` hoặc `expectedEnd`). Một transaction: tạo lớp `DRAFT` (như M02) → `Recurrence` từ lịch dự kiến (`count = plannedSessions` hoặc `untilDate = expectedEnd`, `skipHolidays = true`) → buổi **nháp**.

_Cập nhật theo M02 Q16 (10/12/2026):_ trang tạo lớp chỉ còn nút “Tạo và mở lớp”; `createScheduleFromPlan` cần `plannedWeekdays`, giờ bắt đầu/kết thúc và `expectedStart`. Mỗi thứ dùng giờ riêng trong `Classroom.plannedDayTimes` nếu có (thời lượng dùng chung). Không có `plannedSessions` → chuỗi `end: { open: true }`, chỉ sinh buổi tới hết 8 tuần kể từ hôm nay (hoặc từ ngày bắt đầu nếu muộn hơn). Nếu preview có dòng cần chọn DST hoặc vượt giới hạn: lớp vẫn được tạo, không sinh buổi, chuyển giáo viên tới tab Lịch học với preview để xử lý. Lớp `DRAFT` không công bố buổi được; công bố sau khi kích hoạt lớp.

### 8.13 Kết thúc lớp và khóa workspace

Hiệu ứng registry `m03.schedule` (chạy trong transaction kết thúc lớp của M02):

- Buổi `startsAt > now` ở `DRAFT` không phụ thuộc → xóa; còn lại `SCHEDULED` → `CANCELLED` với `cancelReason = 'CLASS_COMPLETED'` (`SCHEDULE-052`); buổi đang diễn ra giữ nguyên.
- `Recurrence ACTIVE` → `ENDED`.
- `completion-preview` thêm cảnh báo: số buổi tương lai bị hủy, số buổi đã qua chưa điểm danh/chưa hoàn thành (không chặn).

Hiệu ứng `m03.attendance`: báo vắng `PENDING/APPROVED` của buổi bị hủy → `CANCELLED`; `MembershipRequest PENDING` → `CANCELLED`. Mở lại lớp không khôi phục buổi, không hồi sinh yêu cầu.

Workspace `LOCKED`: buổi giữ nguyên, join bị chặn, sweeper bỏ qua nhắc, mọi lệnh ghi M03 bị chặn (`AT-005`).

## 9. Sơ đồ tuần tự chính

### SQ-M03-01 — Hai lệnh công bố trùng giờ

Áp dụng: `SCHEDULE-020/023`, `AT-015`.

```mermaid
sequenceDiagram
  autonumber
  participant T1 as Giáo viên (lớp L001)
  participant T2 as Giáo viên (lớp L002, tab khác)
  participant Svc as schedule
  participant DB as PostgreSQL

  par
    T1->>Svc: publish(B005 của L001, 19:00–20:30)
  and
    T2->>Svc: publish(B003 của L002, 20:00–21:00)
  end
  Svc->>DB: BEGIN; lock Workspace (tx1)
  Note over Svc,DB: tx2 chờ khóa Workspace
  Svc->>DB: không có buổi SCHEDULED giao nhau → UPDATE SCHEDULED; COMMIT
  Svc-->>T1: 200 đã công bố
  Svc->>DB: tx2 nhận khóa; tìm thấy B005 L001 giao nhau
  Svc->>DB: ROLLBACK
  Svc-->>T2: 409 LESSON_OVERLAP (B005 · L001 · 19:00–20:30)
  Note over DB: nếu có đường ghi bỏ qua khóa, exclusion lesson_no_overlap trả 23P01
```

### SQ-M03-02 — Tạo lịch lặp qua ngày đổi giờ mùa hè

Áp dụng: `SCHEDULE-012/013/016/017`, `AT-015`.

```mermaid
sequenceDiagram
  autonumber
  actor T as Giáo viên
  participant UI
  participant Svc as schedule
  participant TZ as tz (Intl)
  participant DB as PostgreSQL

  T->>UI: Lặp CN 02:30, 10 buổi, TZ America/New_York, bỏ ngày nghỉ
  UI->>Svc: preview(rule)
  Svc->>DB: đọc Holiday hệ thống + workspace, buổi hiện có của workspace
  Svc->>TZ: localToInstants(từng ngày, 02:30)
  TZ-->>Svc: 08/03: [] (giờ thiếu); ngày khác: [1 instant]
  Svc-->>UI: 11 dòng (1 ngày nghỉ bỏ qua → kéo dài), dòng 08/03 DST_CHOICE_REQUIRED
  T->>UI: chọn SHIFT_FORWARD (03:30)
  UI->>Svc: create(rule + dstChoices, previewHash)
  Svc->>DB: lock Workspace, Classroom; recheck giới hạn + hash
  Svc->>DB: INSERT Recurrence + 10 Lesson DRAFT (B001–B010); COMMIT
  Svc-->>UI: 201, đủ 10 buổi
```

### SQ-M03-03 — Học viên vào lớp online

Áp dụng: `SCHEDULE-042–046`, `AT-016`.

```mermaid
sequenceDiagram
  autonumber
  actor S as Học viên
  participant UI
  participant Adapter as GET /lessons/{id}/join
  participant Svc as schedule.join
  participant DB as PostgreSQL

  S->>UI: Bấm "Vào lớp" (14:44, buổi 15:00)
  UI->>Adapter: GET (phiên STUDENT)
  Adapter->>Svc: join(actor, lessonId)
  Svc->>DB: member_lesson_join(lessonId) — giờ DB, STUDENT-003, cửa sổ
  DB-->>Svc: DENIED_WINDOW (mở lúc 14:45)
  Svc->>DB: MEMBER: INSERT LessonJoinEvent(DENIED_WINDOW)
  Svc-->>UI: lobby "Mở lúc 14:45 (giờ của bạn)"
  S->>UI: Bấm lại lúc 14:46
  Svc->>DB: member_lesson_join → ALLOWED + cipher
  Svc->>Svc: giải mã AES-GCM
  Svc->>DB: INSERT LessonJoinEvent(REDIRECTED)
  Svc-->>S: 303 Location: https://meet…  (no-store, no-referrer)
  Note over Svc: không tạo Attendance
```

### SQ-M03-04 — Hai tab cùng lưu điểm danh

Áp dụng: `ATTENDANCE-015/056`, `AT-018`.

```mermaid
sequenceDiagram
  autonumber
  participant A as Tab A
  participant B as Tab B
  participant Svc as attendance
  participant DB as PostgreSQL

  A->>Svc: open(B005) → attendanceVersion = 0
  B->>Svc: open(B005) → attendanceVersion = 0
  A->>Svc: save(rows, expected 0)
  Svc->>DB: lock Lesson; version 0 = 0 → roster + Attendance + revision; version = 1; COMMIT
  Svc-->>A: 200
  B->>Svc: save(rows, expected 0)
  Svc->>DB: lock Lesson; version 1 ≠ 0 → ROLLBACK
  Svc-->>B: 409 ATTENDANCE_STALE + bản hiện hành
  Note over B: UI hiện khác biệt, giáo viên chọn giữ bản mới hoặc sửa (có lý do)
```

### SQ-M03-05 — Báo vắng rồi buổi bị đổi giờ

Áp dụng: `ATTENDANCE-031/041/042`, `AT-018`.

```mermaid
sequenceDiagram
  autonumber
  actor S as Học viên
  actor T as Giáo viên
  participant Att as attendance
  participant Sch as schedule
  participant DB as PostgreSQL
  participant W as Worker

  S->>Att: submit(B007, lý do) [MEMBER]
  Att->>DB: AbsenceRequest BV012 PENDING, lessonVersion = 3
  T->>Att: approve(BV012)
  T->>Sch: reschedule(B007, THIS, 19:00 → 20:00)
  Sch->>DB: lock Workspace; không trùng; Lesson version = 4
  Sch->>DB: BV012.needsReconfirm = true; AbsenceRevision RESCHEDULED; outbox
  W->>S: web + email "Buổi đổi giờ, xác nhận lại báo vắng"
  W->>T: web "BV012 cần xác nhận lại"
  T->>Sch: cancel(B007, lý do)
  Sch->>DB: B007 CANCELLED; BV012 → CANCELLED
  T->>Sch: restore(B007)
  Sch->>DB: B007 SCHEDULED; BV012 vẫn CANCELLED (không hồi sinh)
```

### SQ-M03-06 — Quay lại khi lớp đã đầy

Áp dụng: `STUDENT-014/015`, `AT-014`.

```mermaid
sequenceDiagram
  autonumber
  actor S as Học viên (PAUSED, trả chỗ)
  actor T as Giáo viên
  participant Stu as students
  participant Co as withCapacityLock
  participant DB as PostgreSQL

  S->>Stu: requestReturn(lý do) [MEMBER]
  Stu->>DB: MembershipRequest RETURN PENDING
  T->>Stu: approve(request)
  Stu->>Co: lock Workspace, Classroom
  Co->>DB: occupied = 20 = capacity
  Stu-->>T: 409 CLASS_FULL; request vẫn PENDING, gợi ý lớp khác / danh sách chờ
  Note over DB: membership vẫn PAUSED, không tự ACTIVE khi có chỗ
```

## 10. Authorization matrix M03

| Hành động                                     | Admin    | Teacher (owner)        | Student                                                 |
| --------------------------------------------- | -------- | ---------------------- | ------------------------------------------------------- |
| Xem danh sách/hồ sơ học viên, ghi chú, nhãn   | Không    | Có                     | Hồ sơ của mình (không ghi chú/nhãn)                     |
| Tạm nghỉ/quay lại/thôi học                    | Không    | Có, lý do bắt buộc     | Gửi yêu cầu cho membership của mình                     |
| Sửa sai lịch sử membership                    | Không    | Có, preview + lý do    | Không                                                   |
| Tạo/sửa/công bố/hủy/khôi phục/hoàn thành buổi | Không    | Có                     | Không                                                   |
| Ngày nghỉ                                     | Hệ thống | Workspace mình         | Không                                                   |
| Xem lịch                                      | Không    | Mọi buổi workspace     | Buổi đã công bố theo `STUDENT-003`; xung đột lịch riêng |
| Vào link học                                  | Không    | Có (xem link khi sửa)  | Chỉ qua join, membership `ACTIVE`, đúng cửa sổ          |
| Điểm danh, sửa, vô hiệu, xem ghi chú nội bộ   | Không    | Có                     | Kết quả và ghi chú dành cho mình                        |
| Báo vắng                                      | Không    | Duyệt/từ chối/ghi thay | Gửi/sửa/rút của mình (membership `ACTIVE`)              |
| Đối soát                                      | Không    | Trả lời                | Gửi/rút của mình trong hạn                              |
| Xuất CSV điểm danh/học viên, `.ics`           | Không    | Có, audit              | `.ics` lịch của mình                                    |

Thứ tự kiểm tra theo B3: phiên/tài khoản → vai trò → workspace → ownership hoặc membership → trạng thái membership/lớp/buổi và thời gian → chính sách tuổi. Đối tượng ngoài phạm vi trả 404. Workspace `LOCKED` chặn mọi lệnh ghi M03 và join.

## 11. Hợp đồng HTTP và lỗi

Theo quy ước M01/M02: adapter chỉ parse Zod → resolve actor/context → gọi service → map kết quả. Workspace suy ra từ phiên; mutation rủi ro lặp có `Idempotency-Key`; lệnh sửa có `expectedVersion`; thời gian vào/ra là ISO 8601 có offset, kèm `timezone`.

| Nhóm                 | Route/command chính                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Học viên (giáo viên) | `GET /api/m03/students` (tìm/lọc/cursor, `STUDENT-036`); `GET …/{id}`; `PUT …/{id}/note`, `PUT …/{id}/classes/{classId}/note`; `PUT …/{id}/tags`; `POST /api/m03/students/bulk` (nhãn/xuất); `GET …/export.csv`; `GET /api/m03/students/stats`                                                                                                                                                                                                                        |
| Membership           | `POST /api/m03/memberships/{id}/pause`, `/return`, `/withdraw`; `POST …/{id}/history/preview`, `/history/apply`; `GET /api/m03/membership-requests`; `POST …/{id}/approve`, `/reject`                                                                                                                                                                                                                                                                                 |
| Lịch                 | `GET /api/m03/lessons?from&to&classId&status`; `POST /api/m03/classes/{id}/schedule/preview`, `/schedule`; `POST /api/m03/classes/{id}/lessons` (buổi lẻ/bù/bổ sung); `PATCH /api/m03/lessons/{id}` (`scope`); `POST …/{id}/publish`, `/cancel`, `/restore`, `/complete`, `/reopen`, `/correct`; `POST /api/m03/lessons/publish` (bulk); `DELETE …/{id}` (nháp); `POST /api/m03/lessons/delete-drafts` (xóa nhiều nháp, giữ lại buổi có phụ thuộc); `PUT …/{id}/note` |
| Ngày nghỉ            | `GET/POST/DELETE /api/m03/holidays` (workspace); Admin: `…/admin/holidays`                                                                                                                                                                                                                                                                                                                                                                                            |
| Điểm danh            | `GET /api/m03/lessons/{id}/attendance`; `PUT …/attendance/draft`; `POST …/attendance` (lưu toàn danh sách); `POST /api/m03/attendance/{id}/void`; `GET /api/m03/classes/{id}/attendance/matrix`; `GET …/attendance/export.csv`                                                                                                                                                                                                                                        |
| Báo vắng (giáo viên) | `GET /api/m03/absences`; `POST …/{id}/approve`, `/reject`, `/change-decision`; `POST /api/m03/lessons/{id}/absences` (ghi thay)                                                                                                                                                                                                                                                                                                                                       |
| Đối soát             | `GET /api/m03/disputes`; `POST …/{id}/resolve`                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Học viên             | `GET /api/m03/me/lessons?from&to`; `GET /api/m03/me/lessons/next`; `GET /api/m03/lessons/{id}/join`; `GET /api/m03/me/calendar.ics`; `GET /api/m03/me/attendance?classId`; `POST /api/m03/me/absences`; `PATCH …/{id}`; `POST …/{id}/withdraw`; `POST /api/m03/me/disputes`; `POST /api/m03/me/memberships/{id}/requests`; `POST /api/m03/me/membership-requests/{id}/withdraw`                                                                                       |

Mã lỗi mới (envelope M01): `LESSON_OVERLAP`, `LESSON_LIMIT_REACHED`, `LESSON_HORIZON_EXCEEDED`, `LESSON_DURATION_INVALID`, `DST_CHOICE_REQUIRED`, `PREVIEW_STALE`, `LESSON_STATE_INVALID`, `LESSON_HAS_DEPENDENTS`, `MAKEUP_EXISTS`, `PAST_REASON_REQUIRED`, `SHORT_NOTICE_REASON_REQUIRED`, `JOIN_NOT_OPEN`, `JOIN_CLOSED`, `JOIN_NOT_ALLOWED`, `NO_MEETING_LINK`, `ATTENDANCE_NOT_OPEN`, `ATTENDANCE_STALE`, `ATTENDANCE_DRAFT_STALE`, `ROSTER_MISMATCH`, `CORRECTION_REASON_REQUIRED`, `ABSENCE_EXISTS`, `ABSENCE_WINDOW_CLOSED`, `ABSENCE_LIMIT`, `DISPUTE_WINDOW_CLOSED`, `DISPUTE_OPEN_EXISTS`, `MEMBERSHIP_STATE_INVALID`, `MEMBERSHIP_REQUEST_PENDING`, `TAG_LIMIT`. `CLASS_FULL`, `WORKSPACE_LOCKED` dùng lại của M02.

## 12. UI và user flow

Mọi màn có `vi`, `en`, `zh-CN`; Sáng/Tối/Theo thiết bị; mobile/desktop; trạng thái tải/rỗng/lỗi; mỗi `page.tsx` export metadata tiêu đề tab đã dịch. Thời gian hiển thị theo `UserProfile.timezone`; khi khác TZ lớp, hiện thêm giờ lớp (ví dụ “21:00 (19:00 giờ lớp, Asia/Ho_Chi_Minh)” — `SCHEDULE-018`). Trang chi tiết theo mẫu chuẩn của trang chi tiết lớp (hero, Tổng quan “việc cần làm”, tab một mục đích, Cài đặt chia mục).

### 12.1 Giáo viên

- Menu **Lịch dạy**, Đào tạo › **Điểm danh**, **Học viên** chuyển từ “Sắp có” sang mở (`navigation/teacher.ts`).
- **Lịch dạy** (`SCHEDULE-053`): chế độ ngày/tuần/tháng/danh sách, lọc lớp/trạng thái/hình thức; buổi nháp viền nét đứt; kéo thả mở dialog xác nhận + kiểm tra trùng; mobile mặc định danh sách. Buổi online hiện link đầy đủ và nút sao chép (Q13).
- **Chi tiết lớp** mở tab **Lịch học** (danh sách buổi, nút “Tạo lịch” → dialog preview, công bố hàng loạt, hủy/bù/khôi phục/hoàn thành, thống kê số buổi mục 8.11) và **Điểm danh** (ma trận học viên × buổi, lọc, thống kê lớp, xuất CSV — `ATTENDANCE-053`). Tổng quan lớp thêm “việc cần làm”: buổi đã qua chưa điểm danh/chưa hoàn thành, báo vắng chờ, yêu cầu nghỉ/quay lại.
- **Màn điểm danh một buổi**: danh sách roster (người không đủ điều kiện hiện mờ kèm lý do), chọn nhanh bốn trạng thái, phút muộn/về sớm, ghi chú cho học viên/ghi chú nội bộ, báo vắng liên quan, thanh “Lưu điểm danh” dính dưới với preview số lượng; dialog rời trang.
- **Điểm danh** (menu): việc cần làm toàn workspace (buổi cần điểm danh, báo vắng chờ, đối soát mở).
- **Học viên**: danh sách một dòng/người (mã HV, tên, tên Trung, lớp đang học, trạng thái, nhãn, ngày vào, chuyên cần), tìm/lọc (`STUDENT-036`), thống kê người duy nhất vs membership (`STUDENT-037`), bulk nhãn/xuất. Chi tiết 8 tab (`STUDENT-044`): Tổng quan; Lớp hiện tại; Lịch sử; Điểm danh; Bài tập/kết quả (“Sắp có”); Học phí (phí snapshot, “Chưa có sổ cái”); Ghi chú riêng; Lịch sử thay đổi.
- Dialog tạm nghỉ/thôi học ghi rõ hậu quả (giữ/trả chỗ, báo vắng bị hủy, học viên được thông báo) và nút mang tên hành động.
- Nhập CSV email (`STUDENT-039`): đọc file ở trình duyệt (không dependency), hiện bảng xem trước, gửi theo lô ≤20 qua API mời của M02.

### 12.2 Học viên

- Menu **Lịch học** mở: buổi kế tiếp nổi bật (đếm ngược, nút “Vào lớp” chỉ bật trong cửa sổ, địa điểm cho buổi trực tiếp), lịch tuần/tháng/danh sách, lọc lớp, cảnh báo xung đột lịch của chính mình giữa các workspace (`SCHEDULE-022/054`), tải `.ics`.
- **Lớp của tôi › chi tiết lớp** thêm: lịch của lớp, chuyên cần (tỷ lệ, bốn trạng thái, lịch sử, ghi chú cho mình — `ATTENDANCE-054`), báo vắng (chọn nhiều buổi, theo dõi trạng thái, cần xác nhận lại), đối soát, yêu cầu tạm nghỉ/quay lại/thôi học và trạng thái yêu cầu (`STUDENT-045`).
- `PAUSED`: banner giải thích quyền hiện có, nút “Xin quay lại”.

### 12.3 Email và thông báo web (ba locale, theo N22)

| Sự kiện                                        | Web                      | Email                                           |
| ---------------------------------------------- | ------------------------ | ----------------------------------------------- |
| Công bố lịch (gộp theo lô)                     | Học viên `ACTIVE`        | Học viên `ACTIVE` (một email/lô)                |
| Đổi giờ/hủy/khôi phục buổi                     | Học viên `ACTIVE/PAUSED` | Có (giờ cũ/mới, lý do)                          |
| Nhắc 24 giờ / 15 phút                          | `ACTIVE`                 | 24 giờ                                          |
| Thiếu link (60 phút) / thiếu địa điểm (24 giờ) | Giáo viên                | Không                                           |
| Nhắc điểm danh 30 phút / 24 giờ                | Giáo viên                | Không                                           |
| Báo vắng mới / cần xác nhận lại                | Giáo viên                | Không                                           |
| Xử lý báo vắng                                 | Học viên                 | Chỉ khi từ chối hoặc phản hồi quan trọng (R-14) |
| Lưu điểm danh lần đầu / sửa                    | Học viên                 | Khi sửa kết quả đã công bố                      |
| Tạm nghỉ/quay lại/thôi học, xử lý yêu cầu      | Học viên + giáo viên     | Học viên                                        |
| Nhắc nghỉ dài 30 ngày, cảnh báo chuyên cần     | Giáo viên                | Không                                           |

Email không chứa link họp, ghi chú nội bộ hay token (`NOTIFY-011`); chỉ có link tới trang trong QLLH (phải đăng nhập).

Giai đoạn đầu (ADR 0010, `EMAIL_POLICY=essential` mặc định): M03 chỉ gửi email **hủy buổi** và **đổi giờ buổi**; các dòng email khác trong bảng trên chỉ gửi khi `EMAIL_POLICY=all`. Thông báo web không đổi.

## 13. Bảo mật và riêng tư

- Link họp: mã hóa AES-256-GCM (`DATA_ENCRYPTION_KEY`, `keyVersion`) như M02; chỉ giải mã trong `join` của học viên và trong DTO của giáo viên chủ workspace (Q13: lịch dạy, danh sách/chi tiết/form sửa buổi, kèm nút sao chép; giải mã ở server cho từng buổi trả về, không cache ở client ngoài phiên); không log, không vào revision/audit/outbox/notification/CSV/`.ics`; validate `https:` và độ dài ≤2.048 (`SCHEDULE-039/044/056`).
- Học viên không đọc bảng `Lesson`; mọi DTO học viên whitelist cột (M03-D08); không bao giờ trả danh sách bạn học, ghi chú nội bộ (`LessonPrivateNote`, `AttendancePrivateNote`, `StudentNote`), lý do nội bộ.
- Xung đột lịch xuyên workspace chỉ tính trên membership của chính học viên; giáo viên chỉ thấy số học viên **trong workspace mình** bị trùng, không thấy lớp/giáo viên khác (`SCHEDULE-022`).
- Văn bản tự do (lý do, ghi chú, tiêu đề, nội dung dự kiến) lưu dạng text thuần, render escape; không HTML (`AT-036`).
- CSV: escape chống CSV injection, UTF-8 BOM, ghi chú nội bộ chỉ khi giáo viên chọn, audit (`ATTENDANCE-055`, `STUDENT-040`).
- `LessonJoinEvent`, `ReminderDispatch` không lưu IP/user agent thô.
- Bảo vệ trẻ em (`AT-035`): không thêm dữ liệu cá nhân mới; email nhắc lịch theo chính sách liên lạc đã có; dữ liệu thật vẫn bị chặn bởi `REAL_DATA_ENABLED=false` khi chưa có chính sách tuổi.

## 14. Jobs và observability

| Job                             | Lịch       | Dedupe/idempotency                                   | Kết quả                                                                                                                                                                                                                                                                     |
| ------------------------------- | ---------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email/thông báo lịch, điểm danh | outbox     | `event + recipient + template`                       | Gộp theo lô/lớp; recheck trạng thái khi gửi; retry ≤5                                                                                                                                                                                                                       |
| Sweeper nhắc học viên           | mỗi 5 phút | `ReminderDispatch (lessonId, kind, version, userId)` | Buổi `SCHEDULED` có `startsAt` trong cửa sổ 24 giờ/15 phút; chỉ membership `ACTIVE`; bỏ buổi quá khứ                                                                                                                                                                        |
| Sweeper nhắc giáo viên          | mỗi 5 phút | như trên                                             | Thiếu link (60 phút), thiếu địa điểm (24 giờ), chưa điểm danh đủ sau 30 phút/24 giờ                                                                                                                                                                                         |
| Nhắc tạm nghỉ dài               | hằng ngày  | `pause-reminder:{membershipId}:{bucket 30 ngày}`     | Thông báo web cho giáo viên; cập nhật `lastPauseReminderAt`                                                                                                                                                                                                                 |
| Cảnh báo chuyên cần             | hằng ngày  | `attendance-warning:{membershipId}:{date}`           | Chỉ khi vừa vượt ngưỡng (chuyển từ không cảnh báo sang cảnh báo)                                                                                                                                                                                                            |
| Dọn `AttendanceDraft` mồ côi    | hằng ngày  | `lessonId`                                           | Xóa nháp của buổi đã `CANCELLED` > 30 ngày                                                                                                                                                                                                                                  |
| Dọn `LessonJoinEvent`           | hằng ngày  | theo ngày                                            | Xóa bản ghi > 180 ngày                                                                                                                                                                                                                                                      |
| Sinh tiếp lớp chạy liên tục     | hằng ngày  | ngày địa phương của buổi (không tạo trùng giờ)       | `extendOpenRecurrences` (M02 Q16): chuỗi `open` của lớp `ACTIVE` (tối đa 200/workspace/lượt) được sinh tới hết 8 tuần tới; công bố ngay nếu buổi gần nhất đã công bố, buổi trùng giờ/cần chọn DST để nháp, không vượt `schedule.max_lessons_per_class`; không gửi thông báo |

Sweeper quét theo cửa sổ thời gian (`startsAt BETWEEN now + offset − 5 phút AND now + offset`), lấy tối đa 500 buổi/lượt, xử lý theo workspace trong transaction riêng, chạy lại an toàn; khi khôi phục từ backup, lượt quét kế tiếp tự sinh nhắc từ dữ liệu thật và `ReminderDispatch` chặn trùng. Các job hằng ngày gắn vào lịch `m02-daily` hiện có hoặc lịch `m03-daily` cùng múi giờ `Asia/Ho_Chi_Minh`.

Metrics không PII: số buổi theo trạng thái, xung đột `LESSON_OVERLAP`, `ATTENDANCE_STALE`, join theo outcome, độ trễ sweeper, số nhắc gửi/bỏ qua, backlog outbox. Mọi log có `requestId`.

## 15. Kế hoạch kiểm thử

### 15.1 Nghiệm thu SRS

| Test     | Phạm vi thực thi M03                                                                                                                                                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AT-014` | Tạm nghỉ giữ chỗ/trả chỗ (sĩ số đổi đúng, hạn mức người không đổi); quá ngày dự kiến vẫn `PAUSED`; quay lại khi lớp đầy → `CLASS_FULL`, vẫn `PAUSED`; thôi học → trả chỗ, mất quyền join/báo vắng, giữ lịch sử; tái gia nhập qua lời mời → membership mới, mã HV cũ; quyền theo bảng 8.1.     |
| `AT-015` | Lặp tuần theo IANA đúng instant; bỏ ngày nghỉ và kéo dài khi tạo theo số buổi; DST giờ thiếu/trùng bắt buộc chọn; hai lớp trùng giờ → không công bố được; tiếp giáp được; cách <15 phút chỉ cảnh báo; preview stale bị từ chối.                                                               |
| `AT-016` | Buổi 19:00 Asia/Ho_Chi_Minh hiển thị 21:00 cho tài khoản Asia/Tokyo, đổi TZ hồ sơ không đổi instant; sửa `THIS` chỉ buổi chọn; join lúc −16 phút bị từ chối, −15 phút được, sau `endsAt + 30` bị từ chối; buổi hủy/hoàn thành chặn join; email và `.ics` không có link thô; hủy/bù/khôi phục. |
| `AT-017` | Mở màn điểm danh không tạo hàng; duyệt báo vắng không tạo điểm danh; học viên đã báo vắng vẫn đi học → `PRESENT`; `PAUSED` giữa kỳ bị loại khỏi roster và mẫu số; sửa sau 7 ngày cần lý do + xác nhận; buổi hủy loại khỏi thống kê; ví dụ 7/9 = 77,78%.                                       |
| `AT-018` | Gửi báo vắng hai lần → một yêu cầu hiện hành; đổi giờ → `needsReconfirm`; hủy → `CANCELLED`, khôi phục không hồi sinh; đối soát trong/ngoài hạn; hai tab lưu → một `ATTENDANCE_STALE`; học viên chỉ thấy ghi chú của mình; nhắc giáo viên đúng 30 phút/24 giờ.                                |

Phần M03 của `AT-004` (giáo viên B mở buổi/điểm danh/học viên của A → 404; học viên gọi `member_lesson_join` với buổi lớp khác → `JOIN_NOT_ALLOWED`, không lộ thông tin), `AT-005` (khóa workspace → giữ lịch, chặn join và lệnh ghi, dừng nhắc), `AT-035` (không thêm PII; guard dữ liệu thật), `AT-036` (XSS trong lý do/ghi chú/tiêu đề, CSV injection, runtime role không đọc được `Lesson` trong ngữ cảnh `STUDENT`, `MEMBER` không ghi được membership khác).

### 15.2 Race và failure bắt buộc (integration với PostgreSQL thật)

1. Hai `publish` song song trùng giờ → một thành công, một `LESSON_OVERLAP`.
2. Ghi trực tiếp vượt service (test repository) → exclusion `lesson_no_overlap` chặn (`23P01`).
3. `return` song song với phát hành lời mời cho chỗ cuối → không vượt sức chứa.
4. Hai `save` điểm danh song song cùng version → một thành công, một `ATTENDANCE_STALE`.
5. Hai `submit` báo vắng song song cùng buổi → một yêu cầu (partial unique).
6. `cancel` song song với `save` điểm danh → kết quả nhất quán (điểm danh lưu trước được giữ nhưng loại thống kê, hoặc lưu bị từ chối sau hủy).
7. `reschedule` song song với sweeper nhắc → nhắc của version cũ không gửi (recheck version khi gửi).
8. Kết thúc lớp song song với `publish` → không còn buổi `SCHEDULED` tương lai sau khi lớp `COMPLETED`.
9. Hai lệnh tạo lịch song song cùng lớp → mã `B` liên tiếp, không trùng, không vượt 500 buổi/lớp.
10. Mất phản hồi sau commit → retry cùng idempotency key không tạo buổi/yêu cầu thứ hai.

### 15.3 Kim tự tháp test

- Unit: `localToInstants` (4 múi giờ, giờ thiếu/trùng, qua nửa đêm), `expand` (interval 1–4, count/until, ngày nghỉ, exclusions, giới hạn), `statusAt`/`episodeWindow`, `rosterFor`, công thức chuyên cần và cảnh báo, chuyển trạng thái, sinh `.ics`, escape CSV.
- Integration: constraint/exclusion/trigger, RLS từng ngữ cảnh (teacher/student/member/system/admin), hàm `member_lessons`/`member_lesson_join` (bảng ca chung với hàm TS), các ca 15.2, outbox/sweeper với Mailpit, completion effects.
- E2E: giáo viên tạo lịch lặp → công bố → học viên thấy lịch và vào lớp trong cửa sổ; học viên báo vắng → giáo viên duyệt → điểm danh; tạm nghỉ/quay lại; ba locale, hai theme, mobile cho cổng học viên và màn điểm danh.
- A11y: lịch (bàn phím điều hướng ngày/tuần, không phụ thuộc kéo thả — có nút “Đổi giờ”), bảng điểm danh (radio group có nhãn), dialog xác nhận, tương phản badge trạng thái.

Đồng hồ trong test: service nhận `now` từ database; test integration đặt giờ bằng dữ liệu tương đối (`now() + interval`), không giả giờ hệ thống. Không dùng dữ liệu thật; fixture ngẫu nhiên tự dọn, không seed.

## 16. Backlog triển khai đề xuất

| Thứ tự | Epic                       | Đầu ra/cổng                                                                                                                                                       |
| ------ | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M03-00 | Quyết định và spike        | Duyệt mục 18, ADR 0006; spike `localToInstants` + `btree_gist` trên Postgres 18 local/CI; spike hàm `member_lessons` + ngữ cảnh `MEMBER`.                         |
| M03-01 | Database                   | Model + migration SQL (`m03_students`, `m03_schedule`, `m03_attendance`): exclusion, partial unique, trigger, RLS, hàm projection; race test 15.2 mức repository. |
| M03-02 | Học viên và membership     | Danh sách/hồ sơ 8 tab, ghi chú, nhãn, tạm nghỉ/quay lại/thôi học, yêu cầu, sửa lịch sử, CSV, nhập email.                                                          |
| M03-03 | Lịch: tạo và công bố       | Recurrence/preview/DST/ngày nghỉ, buổi lẻ, công bố, Q13 trong popup tạo lớp, lịch giáo viên.                                                                      |
| M03-04 | Lịch: thay đổi và tham gia | Sửa theo phạm vi, hủy/bù/khôi phục/hoàn thành/mở lại, join + lobby, `.ics`, lịch học viên.                                                                        |
| M03-05 | Điểm danh                  | Roster, nháp, lưu, sửa/vô hiệu, ma trận, thống kê/cảnh báo, xuất CSV.                                                                                             |
| M03-06 | Báo vắng và đối soát       | Gửi/sửa/rút, duyệt/từ chối/đổi quyết định, ghi thay, reconfirm, đối soát.                                                                                         |
| M03-07 | Worker và thông báo        | Sweeper nhắc, email ba locale, completion effects, job hằng ngày.                                                                                                 |
| M03-08 | Hardening và nghiệm thu    | AT-014–018 + phần M03 của AT-004/005/035/036, E2E/a11y, cập nhật docs và trạng thái triển khai.                                                                   |

Thứ tự phụ thuộc: 00 → 01 → (02 ∥ 03) → 04 → (05 ∥ 06) → 07 → 08. Mỗi story là vertical slice và trỏ mã SRS.

## 17. Definition of Ready và Done

Giữ tiêu chí của [thiết kế M01](m01-thiet-ke-chi-tiet.md) và [M02](m02-thiet-ke-chi-tiet.md), bổ sung:

- Ready: thao tác chạm lịch đã chỉ rõ khóa `Workspace`; thao tác chạm membership đi qua `withCapacityLock`; mọi so sánh thời gian dùng giờ database; quyết định mục 18 liên quan đã được duyệt.
- Done: test race 15.2 tương ứng với PostgreSQL thật; không có đường đọc `Lesson` của học viên ngoài hàm projection; không có link họp trong email/`.ics`/CSV/log (test quét payload outbox); `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` PASS và ghi rõ test chưa chạy.

## 18. Quyết định của chủ dự án

Chủ dự án trả lời ngày 10/12/2026: Q01–Q12 chấp nhận phương án đề xuất; Q13 chọn phương án khác (giáo viên xem link ở mọi nơi trong cổng giáo viên). Cột “Quyết định” là quyết định hiện hành.

| Mã  | Câu hỏi                                 | Quyết định                                                                                                                                                                                                                                       |
| --- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q01 | R-05: buổi nháp trùng giờ               | Nháp được trùng với nháp và với buổi đã công bố; preview/lịch hiện cảnh báo `DRAFT_CONFLICT`. Chỉ chặn ở bước công bố/đổi lịch buổi đã công bố. Buổi `CANCELLED` không tính trùng.                                                               |
| Q02 | Một “yêu cầu báo vắng hiện hành”        | Hiện hành = `PENDING` hoặc `APPROVED`. Sau `REJECTED`/`WITHDRAWN`, học viên được gửi yêu cầu **mới** (mã `BV` mới) nếu còn trước giờ học; lịch sử giữ đủ.                                                                                        |
| Q03 | Mốc 7 ngày sửa điểm danh và đối soát    | Tính từ `firstRecordedAt` (lần lưu đầu) cho sửa thường; đối soát tính từ lần lưu/sửa gần nhất của chính kết quả đó.                                                                                                                              |
| Q04 | Tự đánh dấu buổi hoàn thành?            | Không tự động (SCHEDULE-036 nói giáo viên đánh dấu). Buổi đã qua chưa hoàn thành hiện trong “việc cần làm”; thống kê “đã hoàn thành” chỉ đếm buổi đã đánh dấu. Lưu điểm danh **không** tự hoàn thành buổi.                                       |
| Q05 | Ngày hiệu lực tạm nghỉ/thôi học         | Chọn theo **ngày** trong múi giờ lớp, hiệu lực 00:00 ngày đó; buổi bắt đầu từ thời điểm này bị loại khỏi roster. Ngày trong quá khứ quá 7 ngày phải đi qua “sửa lịch sử” có preview.                                                             |
| Q06 | Học viên PAUSED có thấy link/được nhắc? | Không join, không nhắc; vẫn thấy lịch và nhận thông báo đổi/hủy (STUDENT-003/020).                                                                                                                                                               |
| Q07 | Nhập CSV email (STUDENT-039) ở M03      | Có, đọc file ở trình duyệt, gửi theo lô ≤20 qua API mời M02, không dependency, không lưu file. Không nhập `.xlsx`.                                                                                                                               |
| Q08 | Ngày nghỉ hệ thống                      | Admin nhập tay danh sách ngày nghỉ (không lấy từ dịch vụ ngoài, không dependency). Workspace thêm ngày nghỉ riêng. Chỉ dùng khi tạo/xem trước lịch.                                                                                              |
| Q09 | Extension `btree_gist`                  | Dùng (contrib có sẵn trong `postgres:18-bookworm`; managed Postgres phổ biến đều hỗ trợ). Migration role tạo extension; nếu môi trường không cho, fallback chỉ dùng kiểm tra dưới khóa `Workspace` và ghi ngoại lệ trong trạng thái triển khai.  |
| Q10 | Q13 của M02 — nút “Lưu và tạo lịch học” | Sinh buổi **nháp** (không công bố) khi tạo lớp; lỗi DST/giới hạn không chặn tạo lớp mà chuyển sang tab Lịch học để xử lý.                                                                                                                        |
| Q11 | Biên an toàn cấu hình mục 5.4 (R-21)    | Duyệt các biên đề xuất; các biên là số mới chưa có trong SRS.                                                                                                                                                                                    |
| Q12 | Ngưỡng đi muộn                          | Admin đặt mặc định (10 phút); giáo viên ghi đè theo lớp trong biên 1–60. Chỉ dùng để gợi ý, không tự đổi trạng thái (ATTENDANCE-014).                                                                                                            |
| Q13 | Giáo viên xem link họp ở đâu            | **Chọn khác đề xuất:** giáo viên thấy link đầy đủ và nút sao chép ở mọi nơi trong cổng giáo viên (lịch dạy, danh sách buổi, chi tiết buổi, form sửa) của workspace mình. Học viên vẫn chỉ vào qua join; link vẫn không vào email/`.ics`/CSV/log. |

## 19. Phát hiện lệch từ M02 cần xử lý trong M03

Đối chiếu mã `dev` (commit `77a48fa`):

- **F-03** — `MembershipChange.source` là chuỗi tự do (`VARCHAR(50)`), không có `CHECK`. M03 thêm allowlist trong domain (`m03.ts`) và `CHECK` liệt kê giá trị (migration `NOT VALID` → `VALIDATE`), gồm các giá trị M02 đang dùng (`INVITATION_ACCEPTED`, `TEACHER_ADDED`, `CLASS_COMPLETION`, `CLASS_REOPEN`) và giá trị M03 ở mục 5.1.
- Đã kiểm tra, **không lệch**: `CHECK membership_keep_seat_paused` đã có từ migration M02; mở lại lớp đặt lại `Membership.endedAt = null` (`lifecycle.ts`), nên `episodeWindow` dựa trên `MembershipChange` vẫn đúng.

## 20. Truy xuất yêu cầu

| Dải yêu cầu            | Thành phần thiết kế                                                     | Test chính     |
| ---------------------- | ----------------------------------------------------------------------- | -------------- |
| `STUDENT-001`–`008`    | WorkspaceStudent/Membership (M02), hồ sơ, 8.1                           | AT-014         |
| `STUDENT-009`–`032`    | MembershipRequest, 8.2, 7.1, completion (M02)                           | AT-014         |
| `STUDENT-033`–`045`    | StudentNote, StudentTag, danh sách/tìm/lọc/bulk/CSV, sửa lịch sử, 8 tab | AT-014, AT-036 |
| `SCHEDULE-001`–`023`   | Recurrence, Lesson, Holiday, 8.3, 8.4, tz, exclusion                    | AT-015         |
| `SCHEDULE-024`–`041`   | State machine 7.2, 8.4, 8.5                                             | AT-016         |
| `SCHEDULE-042`–`056`   | Join, ReminderDispatch, `.ics`, completion effect, UI lịch, audit       | AT-016         |
| `ATTENDANCE-001`–`024` | AttendanceRoster, Attendance, Draft, Revision, 8.6, 8.7                 | AT-017         |
| `ATTENDANCE-025`–`045` | AbsenceRequest/Revision, AttendanceDispute, 8.8, 8.9                    | AT-018         |
| `ATTENDANCE-046`–`057` | 8.10, thông báo N22, UI, CSV, optimistic concurrency, audit             | AT-017, AT-018 |

Mỗi task/PR sau này phải trỏ đến mã yêu cầu, test và mục thiết kế bị tác động. Nếu thay state, quyền, thời gian/múi giờ hoặc ranh giới module, cập nhật tài liệu và ADR trước hoặc cùng thay đổi code.
