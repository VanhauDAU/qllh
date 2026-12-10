# M02 — Thiết kế chi tiết khóa học, lớp học và tuyển sinh

Trạng thái: **Accepted**, ngày 09/12/2026. Chủ dự án giao triển khai M02 theo thiết kế này; các phương án đề xuất Q01–Q12 ở mục 18 được áp dụng như quyết định hiện hành và có thể được chủ dự án điều chỉnh sau (khi đó cập nhật tài liệu, ADR và test cùng lúc). Tài liệu này chuyển các yêu cầu `COURSE-001`–`008`, `CLASS-001`–`033`, `ADMISSION-001`–`045`, `INVITATION-001`–`047` và nghiệm thu `AT-009`–`AT-013` của SRS V1 thành thiết kế có thể triển khai. Đây chưa phải bằng chứng chức năng đã được code hoặc kiểm thử. Phân công triển khai song song: [M02 — Phân công và quy ước chung](m02-phan-cong.md).

Nguồn quyết định:

- `QLLH-SRS-V1.docx`, phiên bản 1.0 ngày 08/12/2026: chương 07–09, Phụ lục A (N22, D24), B, C03/C04/C19/C20, D, R-03/R-04/R-12/R-21/R-24.
- `QLLH-Thiet-Ke-Database-Kien-Truc-V1.docx`: mục 4.3–4.4, 5, 7, 8.1–8.2, 9.2, 10.
- [Thiết kế chi tiết M01](m01-thiet-ke-chi-tiet.md), [ADR 0003](../adr/0003-m01-identity-tenancy.md), [Quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md) (ảnh lớp) và [Hướng dẫn AI](../HUONG-DAN-AI.md).

## 1. Mục tiêu và cổng hoàn thành

Cổng M02 theo ma trận SRS: **đơn → lời mời → nhận lớp, giữ chỗ chịu được tranh chấp**. Khi hoàn thành M02, hệ thống phải chứng minh được:

1. Giáo viên quản lý khóa học và lớp học trong đúng workspace, mã `KH`/`L` tuần tự không tái dùng, tên không trùng theo phạm vi.
2. Vòng đời lớp `DRAFT → ACTIVE → COMPLETED → ARCHIVED` và trạng thái tuyển sinh độc lập hoạt động đúng điều kiện.
3. Khách và học viên gửi đơn; đơn chưa xác minh không được xét hoặc giữ chỗ; không tự tạo tài khoản từ đơn.
4. Lời mời giữ chỗ 48 giờ; hai yêu cầu tranh chỗ cuối cùng chỉ một thành công; hết hạn được xác định bằng giờ server kể cả khi worker ngừng.
5. Nhận lời là một transaction idempotent: một `Membership`, mã `HV` khi lần đầu, một khoản phải thu, giữ chỗ chuyển thành chỗ chiếm không đếm đôi.
6. Danh sách chờ FIFO, đổi thứ tự có lý do/audit, không tự mời; học viên chỉ thấy vị trí của mình.
7. `AT-009`–`AT-013` và phần M02 của `AT-004`, `AT-005`, `AT-035`, `AT-036` có bằng chứng PASS.

Không mở production hoặc nhận dữ liệu thật của học viên chưa thành niên chỉ vì M02 đạt; cổng production vẫn là E5 và `M01-A06`.

## 2. Phạm vi

### 2.1 Trong M02

- Khóa học: tạo, sửa, tìm, lưu trữ/khôi phục, xóa khi chưa từng có lớp.
- Lớp học: tạo, sửa, kích hoạt, nhân bản, đổi khóa khi đủ điều kiện, sức chứa, học phí mặc định, ảnh lớp, ghi chú riêng, tìm/lọc/sắp xếp, thống kê phần đã có dữ liệu, kết thúc/mở lại/lưu trữ/khôi phục, xóa lớp nháp.
- Tuyển sinh: cấu hình form theo phiên bản, mở/đóng thủ công hoặc theo lịch, trang tuyển sinh công khai tối thiểu, đơn của khách/học viên, xác minh, xem/sửa/rút đơn, duyệt/từ chối/chuyển danh sách chờ, bulk, ghi chú, thống kê, xuất CSV.
- Lời mời và danh sách chờ: mời từ đơn/trực tiếp/hàng loạt/từ danh sách chờ, giữ chỗ, gửi lại/xoay token, thu hồi, từ chối, hết hạn, nhắc trước 12 giờ, nhận lời, FIFO/đổi thứ tự.
- Kích hoạt tài khoản Student qua lời mời (INVITATION-006) — luồng tạo Student đầu tiên của hệ thống.
- Thông báo web tối thiểu và email ba locale cho sự kiện tuyển sinh theo bảng N22.

### 2.2 Lát cắt hẹp của milestone sau, bắt buộc để M02 đóng được

| Lát cắt                                | Có trong M02                                                                                          | Để lại                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `WorkspaceStudent`, `Membership` (M03) | Tạo khi nhận lời; mã `HV` lần đầu; `ACTIVE`; lịch sử `MembershipChange`; `COMPLETED` khi kết thúc lớp | Tạm nghỉ, quay lại, thôi học, nhãn, ghi chú học viên, 8 tab chi tiết — M03 |
| `Receivable` (M06)                     | Một khoản phải thu/episode với `originalFee` = phí snapshot                                           | Lịch đợt, sổ cái, giảm/hoàn/chuyển, công nợ — M06                          |
| `CompletionSnapshot` (M03–M05)         | Ghi chế độ xem lại `RESULTS_ONLY`/`MATERIALS_AND_RESULTS` lúc kết thúc                                | Snapshot tài liệu/nhật ký — M04                                            |
| Bảo vệ trẻ em (`SEC-001/002`, AT-035)  | Đánh giá nhóm tuổi theo phiên bản chính sách + chặn nhận lời khi thiếu đồng ý cần thiết (Q06)         | Ngưỡng pháp lý, xác minh người giám hộ chính thức — trước go-live          |
| Thông báo web (`NOTIFY-004`, M08)      | Hộp thông báo tối thiểu: danh sách, chưa đọc/đã đọc, điều hướng recheck quyền (Q07)                   | Trung tâm thông báo đầy đủ, tùy chọn kênh, digest — M08                    |

### 2.3 Ngoài M02

- Lịch/buổi học, link tham gia online và cửa sổ join (`CLASS-013`–`016`, SCHEDULE) — M03. M02 chỉ lưu địa điểm/link mặc định của lớp (link mã hóa).
- Điểm danh, tài liệu, nhật ký, bài tập, điểm — M03–M05; tab tương ứng trong lớp ghi “Sắp có”.
- Chuyển lớp, giữ chỗ chuyển lớp, tạm nghỉ giữ chỗ — M03/M06; công thức sức chứa đã tính sẵn các nguồn này.
- Website giới thiệu, site builder, hồ sơ giáo viên công khai — M07.
- Xuất `.xlsx` (Q09), nhập danh sách email từ Excel/CSV (`STUDENT-039`), seed tài khoản/dữ liệu, thanh toán online.

## 3. Các quyết định thiết kế M02

| Mã      | Quyết định                                                                                                                                                                                                                                               |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M02-D01 | Hai module backend mới theo thiết kế DB: `classrooms` (Course, Classroom, WorkspaceStudent, Membership, completion) và `admissions` (form, Application, Waitlist, Invitation, SeatHold). Use case chéo miền đi qua coordinator chung transaction.        |
| M02-D02 | Mọi lệnh thay đổi sức chứa, giữ chỗ, membership hoặc hạn mức người dùng **một** coordinator: khóa hàng `Workspace` (`FOR UPDATE`) trước, rồi `Classroom` theo id tăng dần, đọc giờ từ database, recheck sau khóa. Không dùng bộ đếm cache để quyết định. |
| M02-D03 | Giữ chỗ là thực thể `SeatHold` riêng; đơn đăng ký và danh sách chờ không bao giờ chiếm chỗ.                                                                                                                                                              |
| M02-D04 | Hết hạn lời mời/giữ chỗ được tính tại thời điểm đọc (`expiresAt > now()` của database). Worker chỉ dọn trạng thái và gửi thông báo, không quyết định quyền.                                                                                              |
| M02-D05 | Mã hiển thị dùng `CodeCounter(workspaceId, series)` tăng trong cùng transaction; không `MAX()+1`, không tái dùng, không công bố mã chưa commit.                                                                                                          |
| M02-D06 | Token lời mời/xác minh đơn chỉ lưu hash; **token thô không nằm trong outbox**: worker sinh token ngay khi gửi email và xoay `tokenVersion` (xem mục 19, F-01).                                                                                           |
| M02-D07 | Mọi chuyển trạng thái là command tường minh (`activate`, `complete`, `approve`, `issue`, `accept`…), không có PATCH `status` tùy ý; mỗi command ghi actor, lý do khi bắt buộc, `AuditEvent` và outbox trong cùng transaction.                            |
| M02-D08 | Truy cập công khai (khách xem lớp tuyển sinh, gửi đơn, xem đơn) dùng projection và ngữ cảnh RLS hẹp riêng; không mở bảng tenant cho vai trò chưa xác thực.                                                                                               |
| M02-D09 | Học viên nhận lời trong ngữ cảnh RLS `INVITATION_ACCEPT` chỉ ghi được hàng gắn với đúng lời mời đã được service xác minh; không cấp cho Student quyền ghi chung vào workspace của giáo viên.                                                             |
| M02-D10 | Ảnh lớp dùng pipeline media của M01 với `purpose = CLASS_IMAGE`, 5 MB thập phân, JPG/JPEG/PNG/WebP, tính vào quota workspace; chỉ gắn khi `READY`.                                                                                                       |
| M02-D11 | Link họp mặc định của lớp lưu mã hóa AES-256-GCM bằng `node:crypto` (không thêm dependency), khóa ở `backend/.env`; không trả link trong DTO công khai/danh sách.                                                                                        |
| M02-D12 | Kết thúc lớp dùng **completion effect registry**: M02 đăng ký hiệu ứng tuyển sinh/membership; M03–M06 đăng ký thêm (hủy buổi tương lai, dừng bài mới…) thay vì sửa service lõi.                                                                          |

M02-D01, D02, D08 và D09 ảnh hưởng kiến trúc; sau khi duyệt sẽ ghi nhận tại ADR 0004.

## 4. Kiến trúc module

```mermaid
flowchart LR
  UI[Next.js UI: giáo viên / học viên / công khai] --> ADAPTER[Route Handler / Server Action]
  ADAPTER --> CLS[classrooms]
  ADAPTER --> ADM[admissions]
  ADAPTER --> COORD[coordinator: issue / accept / complete]
  COORD --> CLS
  COORD --> ADM
  COORD --> TUI[tuition: tạo Receivable]
  CLS --> POLICY[policy + workspace guard M01]
  ADM --> POLICY
  ADM --> ID[identity M01: tạo Student qua lời mời]
  CLS --> MEDIA[media pipeline M01: CLASS_IMAGE]
  CLS --> DB[(PostgreSQL + RLS)]
  ADM --> DB
  COORD --> OUTBOX[transactional outbox]
  OUTBOX --> WORKER[pg-boss worker]
  WORKER --> SMTP[SMTP / Mailpit]
  WORKER --> NOTI[Notification web]
  SWEEP[sweeper hết hạn / nhắc] --> COORD
```

### 4.1 Thư mục dự kiến

```text
backend/
  domain/src/m02.ts               enums, Zod schemas, giới hạn, error codes, DTO dùng chung
  services/src/m02/
    classrooms/                   course, class lifecycle, clone, capacity, completion registry
    admissions/                   form version, application, verification, review, waitlist
    invitations/                  issue, resend, revoke, decline, accept, student activation
    shared/                       coordinator (lock order, db clock), counters, occupancy
  database/prisma/                model + migration SQL đã review (partial index, RLS, GRANT)
  src/modules/m02/                composition, worker handlers (email, sweeper, reminders)
frontend/src/
  app/(portals)/giaovien/...      khóa học, lớp học, tuyển sinh, lời mời
  app/(portals)/hocvien/...       lớp của tôi, đơn và lời mời của tôi
  app/(public)/[slug]/lop/[code]  trang tuyển sinh + form đăng ký (Q05)
  app/don-dang-ky/...             xác minh đơn, xem đơn bằng liên kết email
  app/loi-moi/...                 mở lời mời, tạo tài khoản Student, nhận/từ chối
  features/m02/                   form, bảng, view model, khóa dịch
```

`frontend/src` chỉ nhận DTO đã lọc; không import `backend/database`.

## 5. Mô hình dữ liệu

Kiểu dữ liệu theo thiết kế DB mục 3.1: ID `cuid`, instant `timestamptz`, ngày lịch `date`, tiền `BigInt` VND (JSON là chuỗi), mọi bảng tenant có `workspaceId NOT NULL`, unique `(workspaceId, id)` và FK tenant-tenant dạng composite. FK mặc định `RESTRICT`.

### 5.1 Bộ đếm mã

| Thực thể      | Trường chính                                                        | Bất biến                                                                                                                                          |
| ------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CodeCounter` | `workspaceId`, `series` (`KH`,`L`,`DK`,`LM`,`HV`,`HP`), `nextValue` | PK `(workspaceId, series)`; `UPDATE … RETURNING` trong transaction nghiệp vụ; định dạng tiền tố + đệm 0 tối thiểu 3 chữ số, tự mở rộng khi > 999. |

### 5.2 Khóa học và lớp học

| Thực thể           | Trường chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Bất biến                                                                                                                                                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Course`           | `code`, `name` (2–150), `normalizedName`, `description?` (≤5.000), `status` (`ACTIVE`/`ARCHIVED`), `createdById`, `archivedAt`, `version`, timestamps                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Unique `(workspaceId, code)`; partial unique `(workspaceId, normalizedName) WHERE status='ACTIVE'`; xóa chỉ khi chưa từng có lớp.                                                                                                          |
| `Classroom`        | `courseId`, `code`, `name` (2–150), `normalizedName`, `description?`, `imageAssetId?`, `capacity`, `mode` (`ONLINE`/`IN_PERSON`), `location?` (≤300), `meetingUrlCipher?`, `expectedStart?`/`expectedEnd?` (date), `plannedWeekdays` (0–6, ≤7 phần tử), `plannedStartTime?`/`plannedEndTime?` (`HH:MM` theo `timezone`, đi theo cặp, kết thúc sau bắt đầu), `plannedSessions?` (1–500), `baseFee` (≥0), `timezone` (IANA), `status`, `admissionStatus`, `admissionOpensAt?`, `admissionClosesAt?`, `publicEnabled`, `seatDisplay` (`EXACT`/`STATUS_ONLY`), `showFee`, `completionMode?`, `completedAt?`, `archivedAt?`, `version` | Unique `(workspaceId, code)`; partial unique `(workspaceId, courseId, normalizedName) WHERE status IN ('DRAFT','ACTIVE')`; `capacity` 1–giới hạn lớp; `expectedEnd ≥ expectedStart`; `admissionClosesAt > admissionOpensAt` khi cả hai có. |
| `ClassPrivateNote` | `classId`, `body` (≤5.000), `updatedById`, `version`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Một bản/lớp; không bao giờ join vào DTO học viên hoặc công khai.                                                                                                                                                                           |

**Lịch dự kiến của lớp (M02, migration `202612100401_m02_class_planned_schedule`).** Bốn trường `planned*` là **kế hoạch** giáo viên khai khi tạo/sửa lớp để tuyển sinh và để các milestone sau đối chiếu; chúng không tạo buổi học. `plannedSessions` là **tổng số buổi dự kiến** và luôn được lưu (kể cả khi chưa chốt thứ học/ngày khai giảng). Khi có số buổi + thứ học + ngày bắt đầu, UI tự tính `expectedEnd`; giáo viên sửa tay ngày kết thúc thì giữ nguyên số buổi và có nút “Tự tính lại”. Nhân bản lớp sao chép lịch dự kiến.

Phân biệt các loại số buổi (thống nhất cho M03 trở đi, không cộng gộp lẫn nhau):

| Chỉ số              | Nguồn                                                           | Milestone   |
| ------------------- | --------------------------------------------------------------- | ----------- |
| Số buổi dự kiến     | `Classroom.plannedSessions` (kế hoạch giảng dạy)                | M02 — đã có |
| Số buổi đã xếp lịch | Đếm bản ghi buổi học của lớp (không tính buổi đã hủy)           | M03         |
| Số buổi hoàn thành  | Buổi học trạng thái hoàn thành                                  | M03         |
| Số buổi bị hủy      | Buổi học trạng thái hủy (có lý do)                              | M03         |
| Số buổi học bù      | Buổi học đánh dấu là bù, liên kết tới buổi bị hủy/vắng mà nó bù | M03         |

Tiến độ lớp = hoàn thành / dự kiến; chênh lệch “đã xếp lịch − dự kiến” báo thiếu/thừa buổi so với kế hoạch. Thiết kế bảng buổi học thuộc M03 và cần ADR riêng trước khi code.

`normalizedName` = NFC → trim → gộp khoảng trắng → `toLocaleLowerCase`; giữ dấu tiếng Việt và chữ Hán (so trùng chính xác). Trường tìm kiếm riêng `searchText` bỏ dấu để tìm có/không dấu (LOCALE-003); không thêm extension `unaccent`/`pg_trgm` ở M02.

### 5.3 Form tuyển sinh và đơn đăng ký

| Thực thể               | Trường chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Bất biến                                                                                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AdmissionFormVersion` | `classId`, `version`, `config` (JSON có `schemaVersion`: bật/tắt trường tùy chọn, ≤5 câu hỏi văn bản ≤200 ký tự + cờ bắt buộc), `createdById`                                                                                                                                                                                                                                                                                                                                              | Unique `(workspaceId, classId, version)`; bất biến sau khi tạo; sửa form = tạo phiên bản mới. Không có trường nhạy cảm ngoài danh mục ADMISSION-002.                                                                                       |
| `Application`          | `classId`, `formVersionId`, `code` (`DK`), `userId?`, `emailNormalized`, `name` (2–100), `phoneE164`, `chineseName?` (≤50), `birthDate?`, `level?` (allowlist), `goals?`/`experience?`/`questions?` (≤1.000), `availability?` (≤500), `customAnswers?`, `privacyVersion`, `termsAcceptedAt`, `marketingConsent` (mặc định false), `locale`, `status`, `verifiedAt?`, `submittedAt`, `reviewedAt?`, `reviewedById?`, `publicReason?`, `internalReason?`, `privateNote?` (≤2.000), `version` | Partial unique hiệu lực `(workspaceId, classId, emailNormalized) WHERE status IN ('UNVERIFIED','PENDING','WAITLISTED','INVITED')` và tương tự theo `userId`; `REJECTED` cần `internalReason`; mã `DK` chỉ cấp khi đơn được xác minh (Q10). |
| `ApplicationRevision`  | `applicationId`, `revision`, `kind` (`SUBMITTED`/`EDITED`/`DECISION`), `payload` (snapshot tối thiểu), `actorId?`                                                                                                                                                                                                                                                                                                                                                                          | Append-only; giữ câu trả lời cũ khi sửa (ADMISSION-026/028).                                                                                                                                                                               |
| `ApplicationToken`     | `applicationId`, `purpose` (`VERIFY`/`ACCESS`), `tokenHash`, `tokenVersion`, `expiresAt`, `usedAt?`                                                                                                                                                                                                                                                                                                                                                                                        | Một token hiệu lực/purpose/đơn; token mới vô hiệu token cũ; xác minh 24 giờ; liên kết xem đơn 60 phút (Q08).                                                                                                                               |

`level` allowlist: `BEGINNER`, `BASIC`, `HSK1`–`HSK6`, `ADVANCED`, `HSK7_9`, `UNKNOWN`, `OTHER`. Không có trường upload (ADMISSION-019).

### 5.4 Danh sách chờ, lời mời và giữ chỗ

| Thực thể        | Trường chính                                                                                                                                                                                                                                                                                                                                                                                                                                       | Bất biến                                                                                                                                                                                                                                     |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WaitlistEntry` | `classId`, `applicationId`, `positionKey` (BigInt), `status` (`WAITING`/`INVITED`/`WITHDRAWN`/`CANCELLED`), `joinedAt`, `endedAt?`                                                                                                                                                                                                                                                                                                                 | Unique `(workspaceId, applicationId)`; tối đa `admission.waitlist_max` mục `WAITING`/lớp (kiểm tra dưới khóa lớp); đổi thứ tự ghi `AuditEvent` có lý do.                                                                                     |
| `Invitation`    | `classId`, `applicationId?`, `waitlistEntryId?`, `code` (`LM`), `source` (`APPLICATION`/`DIRECT`/`WAITLIST`/`EXISTING_STUDENT`/`REJOIN`), `emailNormalized`, `recipientName?`, `userId?`, `message?` (≤1.000), `feeSnapshot`, `feeReason?`, `status`, `issuedAt`, `expiresAt`, `tokenHash?`, `tokenVersion`, `manualResendCount`, `lastSentAt?`, `deliveryStatus`, `acceptedAt?`, `endedAt?`, `endReason?`, `replacesId?`, `issuedById`, `version` | Partial unique `(workspaceId, classId, emailNormalized) WHERE status='PENDING'` và `(workspaceId, classId, userId) WHERE status='PENDING' AND userId IS NOT NULL`; `expiresAt` không bao giờ đổi sau khi phát hành; `manualResendCount ≤ 3`. |
| `SeatHold`      | `classId`, `invitationId?`, `transferId?` (M06), `personKey`, `emailNormalized`, `userId?`, `status` (`HELD`/`CONSUMED`/`RELEASED`/`EXPIRED`), `expiresAt`, `endedAt?`                                                                                                                                                                                                                                                                             | `CHECK num_nonnulls(invitationId, transferId) = 1`; unique `invitationId`; partial unique `(workspaceId, classId, personKey) WHERE status='HELD'`; chuyển khỏi `HELD` đúng một lần.                                                          |

`source` do server suy ra, client không gửi. `userId` của lời mời chỉ được điền khi server tìm thấy tài khoản Student có email trùng; giá trị này **không** xuất hiện trong DTO giáo viên (không lộ tài khoản tồn tại — ADMISSION-012, INVITATION-008).

### 5.5 Học viên workspace, membership và khoản phải thu (lát cắt)

| Thực thể             | Trường chính                                                                                                                                                                            | Bất biến                                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WorkspaceStudent`   | `userId?`, `code` (`HV`), `joinedAt`, `anonymizedAt?`                                                                                                                                   | Unique `(workspaceId, userId)`, `(workspaceId, code)`; tạo ở lần nhận lời đầu tiên; mã không đổi khi tái gia nhập.                                               |
| `Membership`         | `classId`, `studentId`, `invitationId?`, `status` (`ACTIVE`/`PAUSED`/`TRANSFERRED`/`WITHDRAWN`/`COMPLETED`), `keepSeat`, `alias?`, `joinedAt`, `endedAt?`, `completionMode?`, `version` | Partial unique `(workspaceId, classId, studentId) WHERE status IN ('ACTIVE','PAUSED')`; M02 chỉ tạo `ACTIVE` và chuyển `COMPLETED`/`ACTIVE` khi kết thúc/mở lại. |
| `MembershipChange`   | `membershipId`, `fromStatus?`, `toStatus`, `keepSeat`, `reason?`, `effectiveAt`, `recordedAt`, `actorId?`, `source`                                                                     | Append-only; dùng cho eligibility lịch sử ở M03.                                                                                                                 |
| `CompletionSnapshot` | `membershipId`, `completedAt`, `mode`                                                                                                                                                   | Một bản/lần kết thúc; mở lại không mở rộng quyền đã chụp.                                                                                                        |
| `Receivable`         | `membershipId`, `code` (`HP`), `originalFee`, `currency` = `VND`, `feeReason?`, `createdAt`                                                                                             | Unique `(workspaceId, membershipId)`; `originalFee ≥ 0`; không hard-delete; mọi bút toán/điều chỉnh thuộc M06 (Q03).                                             |

### 5.6 Độ tuổi và đồng ý (lát cắt bảo vệ trẻ em)

| Thực thể        | Trường chính                                                                                                                                                                                                                                                                       | Bất biến                                                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `AgeAssessment` | `userId?`, `applicationId?`, `band` (`SELF_CONSENT_ELIGIBLE`/`GUARDIAN_REQUIRED`/`UNKNOWN`), `policyVersion`, `method` (`SELF_DECLARED`), `assessedAt`                                                                                                                             | Ít nhất một chủ thể; không bắt buộc ngày sinh; `band` suy ra từ câu hỏi của chính sách đã duyệt, không từ ngưỡng tự đặt trong code. |
| `ConsentRecord` | `userId?`, `applicationId?`, `invitationId?`, `purpose` (`ADMISSION_TERMS`/`PRIVACY`/`MARKETING`/`CLASS_ENROLMENT`/`GUARDIAN_ENROLMENT`), `policyVersion`, `status` (`GRANTED`/`REVOKED`/`DENIED`), `guardianName?`, `guardianContactCipher?`, `guardianRelationship?`, timestamps | Append-only theo lần đồng ý; liên hệ người giám hộ mã hóa; không tạo tài khoản phụ huynh.                                           |

Khi chính sách tuổi chưa được duyệt (`protection.minor_policy_version` trống), hệ thống chỉ chạy ở môi trường local/test với dữ liệu giả; cờ `REAL_DATA_ENABLED` ở `backend/.env` mặc định `false` chặn nhận lời của `GUARDIAN_REQUIRED`/`UNKNOWN` khi bật dữ liệu thật mà thiếu chính sách. Chi tiết ở Q06.

### 5.7 Thông báo web tối thiểu

| Thực thể       | Trường chính                                                                                                                                               | Bất biến                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `Notification` | `userId`, `workspaceId?`, `category`, `kind`, `targetType`, `targetId`, `params` (JSON tối thiểu, không PII thừa), `readAt?`, `createdAt`, `outboxEventId` | Unique `(outboxEventId, userId, kind)`; chỉ chủ sở hữu đọc/đánh dấu; mở thông báo luôn recheck quyền đối tượng (NOTIFY-005); giữ 180 ngày. |

### 5.8 Cấu hình mới trong registry Admin

Bổ sung vào `settingRegistry` (M01-D07), có schema và safe bounds; giá trị mặc định theo SRS, biên an toàn chọn theo R-21 và cần duyệt ở Q11.

| Khóa                                       | Mặc định | Biên                   | Nguồn                        |
| ------------------------------------------ | -------- | ---------------------- | ---------------------------- |
| `admission.invitation_hold_hours`          | 48       | 24–168                 | INVITATION-012 (lời mời mới) |
| `admission.waitlist_max`                   | 200      | 1–500                  | INVITATION-040, R-03         |
| `admission.applications_per_email_24h`     | 10       | 1–50                   | ADMISSION-018                |
| `admission.applications_per_ip_hour`       | 20       | 5–200                  | ADMISSION-018                |
| `admission.applications_per_workspace_24h` | 300      | 50–5.000               | ADMISSION-018                |
| `admission.reject_reapply_days`            | 7        | 0–90                   | ADMISSION-015                |
| `protection.minor_policy_version`          | rỗng     | chuỗi version đã duyệt | SEC-001/002, Q06             |

Giới hạn sức chứa lớp và học viên duy nhất dùng `WorkspaceLimit.studentsPerClass` (100) và `activeStudentLimit` (500) sẵn có của M01.

## 6. Ràng buộc database và RLS

### 6.1 Constraint/index bắt buộc trong migration SQL

- Các partial unique ở mục 5 (`course_name_live`, `class_name_live`, `application_email_open`, `application_user_open`, `invitation_email_pending`, `invitation_user_pending`, `seat_hold_person_live`, `membership_live`).
- `CHECK`: `capacity >= 1`; `baseFee >= 0`; `originalFee >= 0`; `feeSnapshot >= 0`; `expectedEnd >= expectedStart`; độ dài chuỗi theo mục 5; `mode='ONLINE'` mới có `meetingUrlCipher`; `status='REJECTED'` phải có `internalReason`; `SeatHold` XOR nguồn.
- Composite FK cùng `workspaceId` cho mọi quan hệ tenant; constraint trigger hoãn kiểm tra `Invitation.classId = SeatHold.classId`, `Application.classId = Invitation.classId`, `Membership.classId = Invitation.classId` khi có liên kết.
- Trigger chặn `UPDATE` cột bất biến: `Invitation.expiresAt`, `issuedAt`, `feeSnapshot`, `emailNormalized`; `AdmissionFormVersion.config`; mọi bảng `*Revision`, `MembershipChange`, `ConsentRecord`.
- Không dùng `now()` trong predicate của partial index; hết hạn xử lý dưới khóa trong service (DB-06).
- Không `CHECK` tổng sĩ số/hạn mức bằng truy vấn bảng khác; bất biến này thuộc coordinator (DB-03/DB-05).

### 6.2 Ngữ cảnh truy cập mới

Mở rộng transaction-local context của M01:

```text
app.actor_role       TEACHER | STUDENT | SYSTEM | PUBLIC_ADMISSION | APPLICANT | INVITATION_ACCEPT
app.workspace_id     do server resolve (từ owner, slug công khai hoặc token đã xác minh)
app.application_id   chỉ với APPLICANT (đơn đã xác thực bằng token/phiên khách)
app.invitation_id    chỉ với INVITATION_ACCEPT
```

### 6.3 Chính sách RLS

| Bảng                                                                                     | Teacher (owner)                | Student                                                                | Ngữ cảnh hẹp                                                                                                                      | Admin    |
| ---------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `Course`, `Classroom`, `ClassPrivateNote`, `AdmissionFormVersion`                        | Đọc/ghi workspace mình         | Không đọc bảng (đọc qua DTO lớp của membership mình)                   | `PUBLIC_ADMISSION`: chỉ qua hàm projection `public_class_admission(slug, code)` SECURITY DEFINER, `search_path` cố định           | Không    |
| `Application`, `ApplicationRevision`                                                     | Đọc/ghi workspace mình         | Đọc đơn có `userId = app.user_id`; sửa/rút qua command                 | `PUBLIC_ADMISSION`: chỉ `INSERT` trạng thái `UNVERIFIED` vào workspace đã resolve; `APPLICANT`: đọc/sửa đúng `app.application_id` | Không    |
| `WaitlistEntry`                                                                          | Đọc/ghi                        | Không đọc bảng; vị trí của mình trả qua command tính sẵn               | —                                                                                                                                 | Không    |
| `Invitation`, `SeatHold`                                                                 | Đọc/ghi                        | Đọc lời mời có `userId = app.user_id` hoặc email trùng email tài khoản | `INVITATION_ACCEPT`: đọc/cập nhật đúng `app.invitation_id` và hold của nó                                                         | Không    |
| `WorkspaceStudent`, `Membership`, `MembershipChange`, `Receivable`, `CompletionSnapshot` | Đọc/ghi                        | Đọc hàng của chính mình (`WorkspaceStudent.userId`)                    | `INVITATION_ACCEPT`: `INSERT` gắn với `app.invitation_id`, đúng class/workspace của lời mời                                       | Không    |
| `CodeCounter`                                                                            | Cập nhật series workspace mình | Không                                                                  | `INVITATION_ACCEPT`: chỉ series `HV`, `HP` của workspace lời mời                                                                  | Không    |
| `Notification`                                                                           | Của mình                       | Của mình                                                               | `SYSTEM` (worker): `INSERT`                                                                                                       | Của mình |

Admin chỉ thấy số lượng tổng hợp qua `WorkspaceUsage`/`AdminWorkspaceSummary` (courseCount, classCount, studentCount); không có policy đọc bảng M02. Worker dùng `SYSTEM` với quyền tối thiểu theo từng job (giống tác vụ dọn media M01).

## 7. State machine

### 7.1 Khóa học và lớp học

```mermaid
stateDiagram-v2
  state "Course" as C {
    [*] --> C_ACTIVE
    C_ACTIVE --> C_ARCHIVED: không còn lớp DRAFT/ACTIVE
    C_ARCHIVED --> C_ACTIVE: khôi phục, tên không trùng, còn hạn mức
  }
  state "Classroom" as L {
    [*] --> DRAFT
    DRAFT --> ACTIVE: kích hoạt thủ công, đủ trường bắt buộc
    ACTIVE --> COMPLETED: preview + xác nhận + chọn quyền xem lại
    COMPLETED --> ACTIVE: mở lại, kiểm tra hạn mức, chọn từng học viên
    COMPLETED --> ARCHIVED: lưu trữ
    ARCHIVED --> COMPLETED: khôi phục
  }
```

Xóa: `Course` chỉ khi chưa từng có lớp; `Classroom` chỉ khi `DRAFT` và chưa có form đã dùng, đơn, lời mời, membership hay ảnh đã gắn. Trạng thái tuyển sinh `NOT_OPEN | OPEN | CLOSED` độc lập; **tuyển sinh hiệu lực** = lớp `ACTIVE` ∧ workspace `ACTIVE` ∧ `admissionStatus = OPEN` ∧ `now` trong cửa sổ `[admissionOpensAt, admissionClosesAt)` nếu có. Lớp `DRAFT` có thể cấu hình tuyển sinh nhưng không nhận đơn. Hết `admissionClosesAt` không cần worker đổi cột; trạng thái hiển thị “đã đóng” tính tại thời điểm đọc.

### 7.2 Đơn đăng ký

```mermaid
stateDiagram-v2
  [*] --> UNVERIFIED: khách gửi form
  [*] --> PENDING: học viên đăng nhập gửi
  UNVERIFIED --> PENDING: xác minh, lớp còn chỗ
  UNVERIFIED --> WAITLISTED: xác minh, lớp đầy, waitlist còn chỗ
  UNVERIFIED --> CANCELLED: xác minh lúc tuyển đã đóng / waitlist đầy (Q02)
  UNVERIFIED --> [*]: dọn sau 7 ngày
  PENDING --> WAITLISTED: giáo viên chuyển chờ
  PENDING --> INVITED: duyệt → lời mời + giữ chỗ
  PENDING --> REJECTED: từ chối có lý do
  WAITLISTED --> INVITED: giáo viên mời
  WAITLISTED --> REJECTED: từ chối có lý do
  PENDING --> WITHDRAWN: người nộp rút
  WAITLISTED --> WITHDRAWN: người nộp rút
  REJECTED --> PENDING: khôi phục khi còn tuyển / tuyển bổ sung
  INVITED --> ENROLLED: nhận lời
  INVITED --> WITHDRAWN: từ chối lời mời (Q01)
  INVITED --> EXPIRED: lời mời hết hạn (Q01)
  INVITED --> CANCELLED: thu hồi không phát hành lại (Q01)
  PENDING --> CANCELLED: kết thúc lớp
  WAITLISTED --> CANCELLED: kết thúc lớp
```

Thu hồi để phát hành lại (sai email, INVITATION-022; mời lại có đồng ý, INVITATION-028) giữ đơn ở `INVITED` và trỏ sang lời mời mới trong cùng transaction. Không tự đưa đơn trở lại danh sách chờ (INVITATION-027).

### 7.3 Lời mời, giữ chỗ, danh sách chờ

```text
Invitation: PENDING → ACCEPTED | DECLINED | EXPIRED | REVOKED     (terminal; phát hành lại = bản ghi mới, mã LM mới)
SeatHold:   HELD → CONSUMED (nhận lời) | RELEASED (từ chối/thu hồi/kết thúc) | EXPIRED (hết hạn)
Waitlist:   WAITING → INVITED | WITHDRAWN | CANCELLED
Delivery:   QUEUED → SENT | RETRYING | FAILED      (độc lập trạng thái lời mời; không gia hạn khi email lỗi)
```

Một lời mời `PENDING` có `expiresAt ≤ now` được mọi command coi là `EXPIRED` ngay cả khi sweeper chưa chạy.

## 8. Thuật toán và giao dịch chính

### 8.1 Coordinator và thứ tự khóa

```text
withIdempotency(actor, operation, key, requestHash, tx =>
  lock Workspace FOR UPDATE                       -- một hàng/tenant, đủ cho tải V1
  now := select now()                             -- giờ database, không dùng giờ client
  lock Classroom ids tăng dần FOR UPDATE
  expireStale(tx, classIds, now)                  -- chuyển hold/lời mời quá hạn dưới khóa
  policy.recheck(actor, resource, now)
  service.checkInvariants(tx, now)
  service.write(tx); audit.append(tx); outbox.append(tx)
)
```

READ COMMITTED + khóa hàng + recheck sau khóa. Retry giới hạn cho `40001/40P01` có jitter. Không giữ khóa trong lúc gọi SMTP/storage. Lệnh chỉ đọc không khóa.

### 8.2 Công thức sức chứa và hạn mức người

```text
occupied(class)  = count(Membership ACTIVE)
                 + count(Membership PAUSED ∧ keepSeat)
                 + count(SeatHold HELD ∧ expiresAt > now)
available(class) = capacity − occupied            -- không tính đơn, waitlist, TRANSFERRED/WITHDRAWN

personKey(hold)  = 'u:' || userId     nếu lời mời có userId
                 = 'e:' || emailNormalized   nếu chưa có tài khoản
persons(ws)      = distinct( 'u:'||WorkspaceStudent.userId của Membership ACTIVE/PAUSED mọi lớp
                           ∪ personKey của SeatHold HELD còn hạn mọi lớp )
```

Phát hành giữ chỗ khi `available ≥ 1` **và** `|persons ∪ {personKey mới}| ≤ activeStudentLimit`. Một người đã đếm (đang học lớp khác hoặc đang được giữ chỗ lớp khác) không làm tăng `persons`. Khi Admin giảm hạn mức dưới mức đang dùng: giữ nguyên chỗ/hold đã cấp, chỉ chặn cấp mới (INVITATION-015). Ví dụ bắt buộc C20: lớp 20 chỗ, 19 `ACTIVE`, 1 hold còn hạn → không cấp hold tiếp; nhận lời → 20 `ACTIVE`, 0 hold.

Khi lời mời gắn email chưa có tài khoản rồi người nhận tạo tài khoản, `SeatHold.userId`/`personKey` được cập nhật sang `u:` trong cùng transaction tạo tài khoản (mục 8.6), để không đếm một người hai lần.

### 8.3 Gửi đơn và xác minh

1. Adapter công khai: Zod validate, honeypot, giới hạn theo email/IP/workspace (mục 5.8), Turnstile chỉ khi bật cấu hình (Q08). Resolve workspace từ slug, lớp từ mã trong hàm projection.
2. Transaction (`PUBLIC_ADMISSION`): kiểm tra tuyển sinh hiệu lực, form version hiện hành, `ADMISSION-014/015/016` (thành viên `ACTIVE/PAUSED` không gửi; bị từ chối chờ 7 ngày; đã rút gửi lại ngay).
3. Nếu đã có đơn hiệu lực cùng lớp/email: **không tạo mới**, không báo khác biệt trên màn hình; gửi email đến địa chỉ đó kèm liên kết xem đơn hiện hành (idempotent, ADMISSION-013, không lộ tồn tại).
4. Nếu chưa có: tạo `Application UNVERIFIED`, `ApplicationRevision SUBMITTED`, `ConsentRecord` điều khoản/riêng tư (và marketing nếu chọn), `AgeAssessment` nếu chính sách yêu cầu, outbox `application.verification.requested`. Phản hồi luôn: “Hãy kiểm tra email để xác minh”.
5. Xác minh (token 24 giờ, một lần): transaction khóa workspace + lớp, kiểm tra lại điều kiện ADMISSION-020; cấp mã `DK`; nếu `available ≥ 1` → `PENDING`, nếu đầy và waitlist còn chỗ → `WAITLISTED` + `WaitlistEntry` cuối hàng, nếu tuyển đã đóng hoặc waitlist đầy → `CANCELLED` với `publicReason` (Q02). Nếu email trùng một tài khoản Student, gắn `userId` (ADMISSION-012) mà không thông báo cho giáo viên. Outbox: email xác nhận cho người nộp, thông báo web cho giáo viên.
6. Học viên đã đăng nhập: bỏ bước 4–5 xác minh, email lấy từ tài khoản, dữ liệu bổ sung không ghi đè hồ sơ (ADMISSION-011); Admin/Teacher bị chặn ở policy (ADMISSION-001).
7. Đơn `UNVERIFIED` quá 7 ngày bị xóa cứng bởi job (dữ liệu tối thiểu, D24); bộ đếm không bị ảnh hưởng vì `DK` chỉ cấp khi xác minh.

### 8.4 Xét duyệt, danh sách chờ và bulk

- Duyệt (`approve`) = phát hành lời mời từ đơn (mục 8.5) **rồi ghi danh ngay** (Q18, ADR 0009): ứng viên đã có tài khoản Student vào lớp luôn; chưa có thì được cấp tài khoản với mật khẩu tạm như 8.11. Ghi danh bị chặn (cần đồng ý người giám hộ, tài khoản khóa) thì lời mời vẫn `PENDING` như trước. Nếu hết chỗ hoặc hết hạn mức người: lỗi `CLASS_FULL`/`WORKSPACE_STUDENT_LIMIT`, gợi ý chuyển danh sách chờ; không giữ chỗ (ADMISSION-030).
- Từ chối bắt buộc `internalReason`; `publicReason` tùy chọn và là phần duy nhất gửi người nộp (ADMISSION-031). Khôi phục đơn từ chối về `PENDING` khi còn tuyển hoặc đủ điều kiện tuyển bổ sung, có audit và thông báo (ADMISSION-032).
- Chuyển chờ: `PENDING → WAITLISTED`, thêm `WaitlistEntry` cuối hàng nếu chưa vượt `waitlist_max`.
- Đổi thứ tự: client gửi id mục và id mục đứng trước/sau + lý do bắt buộc; server tính `positionKey` mới (khoảng cách 1.024, tái đánh số trong transaction khi hết khoảng), ghi audit (INVITATION-036).
- Vị trí học viên = số mục `WAITING` có `positionKey` nhỏ hơn + 1, chỉ trả cho chủ đơn (INVITATION-039).
- Bulk chờ/từ chối: preview danh sách + xác nhận + idempotency key; bulk duyệt xử lý **từng đơn** theo thứ tự hàng chờ, mỗi đơn một kết quả (`ISSUED`/`CLASS_FULL`/`STATE_CHANGED`…), không coi cả lô thành công khi có mục lỗi (ADMISSION-038).
- Có chỗ trống mới (hold được trả, tăng sức chứa) khi lớp có waitlist: tạo thông báo web cho giáo viên, **không tự mời** (INVITATION-037).

### 8.5 Phát hành lời mời

1. Policy: Teacher owner, workspace `ACTIVE`, lớp `ACTIVE` (lời mời trực tiếp được phép khi tuyển đã đóng — INVITATION-005; không cho lớp `DRAFT/COMPLETED/ARCHIVED`).
2. Coordinator khóa workspace + lớp, `expireStale`.
3. Kiểm tra từng người nhận: email chuẩn hóa; chưa có lời mời `PENDING` cùng lớp; không phải thành viên `ACTIVE/PAUSED` của lớp; liên kết đơn hiệu lực sẵn có (INVITATION-011); nếu lớp có waitlist `WAITING` mà nguồn là trực tiếp → bắt buộc `waitlistBypassReason` (INVITATION-038). Vai trò của email **không** được kiểm tra ở bước này để không lộ tài khoản; người dùng Teacher/Admin sẽ bị chặn khi nhận lời.
4. Kiểm tra `available` và hạn mức người (mục 8.2).
5. `feeSnapshot` = `baseFee` của lớp hoặc phí riêng do giáo viên nhập kèm `feeReason` (INVITATION-032, R-12).
6. Cấp mã `LM`; tạo `Invitation PENDING` (`expiresAt = now + invitation_hold_hours`), `SeatHold HELD` cùng hạn; đơn → `INVITED`, mục waitlist → `INVITED`; audit; outbox `invitation.issued` (`dedupeKey = invitation:{id}:v{tokenVersion}`).
7. Mời hàng loạt ≤20 email/lần: một transaction cho cả lô dưới cùng khóa, kết quả từng dòng; dòng lỗi không làm hỏng dòng hợp lệ (savepoint theo dòng). Kết quả không phân biệt “email có tài khoản” và “email mới”.

Gửi lại: chỉ khi `PENDING` còn hạn, cách lần gửi trước ≥60 giây, `manualResendCount < 3` và trong giới hạn chung; tăng `tokenVersion` (vô hiệu link cũ), **không đổi `expiresAt`** (INVITATION-019/020). Sai email: thu hồi + phát hành lời mời mới cho email đúng trong một transaction, kiểm tra lại sức chứa (INVITATION-022).

### 8.6 Mở lời mời và kích hoạt Student

Trang `/loi-moi/[token]` xác minh token (hash, purpose, `tokenVersion`, còn hạn, lời mời `PENDING`):

- **Email chưa có tài khoản**: form tạo tài khoản Student (tên, điện thoại E.164, mật khẩu theo chính sách M01, locale/timezone, câu hỏi nhóm tuổi nếu chính sách yêu cầu); email cố định là email lời mời và được coi là đã xác minh do sở hữu token. Transaction khóa theo email chuẩn hóa: tạo `User(STUDENT, ACTIVE, emailVerified)` + `UserProfile` + credential qua adapter Better Auth, cập nhật `Invitation.userId` và `SeatHold.personKey`, đánh dấu token đã dùng, audit, cảnh báo bảo mật. Ngay sau đó server cho vào lớp luôn (chạy bước 8.7 với tài khoản vừa tạo) và trình duyệt tự đăng nhập, mở “Lớp của tôi” (Q04, sửa 09/12/2026). Vào lớp lỗi (đủ chỗ, cần đồng ý người giám hộ…) thì tài khoản vẫn còn và lời mời vẫn chờ ở “Lớp của tôi”.
- **Email thuộc tài khoản Student**: yêu cầu đăng nhập; sau đăng nhập lời mời hiện ở đầu trang “Lớp của tôi” với nút “Vào lớp” một chạm (không cần token nữa).
- **Email thuộc tài khoản Teacher/Admin**: thông báo chỉ cho người mở link rằng tài khoản này không nhận được lời mời học viên; không tự đổi vai trò, không tạo tài khoản trùng (INVITATION-008). Giáo viên chỉ thấy lời mời vẫn `PENDING` cho đến khi hết hạn hoặc thu hồi.
- **Đang đăng nhập bằng email khác**: yêu cầu đổi sang đúng tài khoản; không cho chuyển tiếp lời mời (INVITATION-017/018).
- Token hỏng/đã xoay: trang giải thích và cho “gửi lại liên kết tới email được mời” (đếm vào giới hạn chung, gửi đúng địa chỉ trong lời mời, không lộ thông tin).

### 8.7 Nhận lời

1. Policy ngoài transaction: phiên `STUDENT` `ACTIVE`, email tài khoản = `Invitation.emailNormalized`, hồ sơ đủ tên/điện thoại, idempotency key. Không còn ô xác nhận học phí/điều khoản riêng (quyết định chủ dự án 09/12/2026): bấm “Vào lớp” — với học phí snapshot hiện ngay trên thẻ lời mời — là đồng ý vào lớp, vẫn ghi `ConsentRecord CLASS_ENROLMENT`.
2. Coordinator (`INVITATION_ACCEPT`) khóa workspace + lớp, đọc lại lời mời và hold: `PENDING`, `expiresAt > now`, hold `HELD`, lớp `ACTIVE`, workspace `ACTIVE`, tài khoản không `LOCKED` (INVITATION-029/030/031).
3. Guard bảo vệ trẻ em: `AgeAssessment` theo chính sách hiện hành; `GUARDIAN_REQUIRED` cần `ConsentRecord GUARDIAN_ENROLMENT` hợp lệ; thiếu thì trả `CONSENT_REQUIRED`, lời mời vẫn `PENDING` và hạn vẫn chạy.
4. Ghi: lấy hoặc tạo `WorkspaceStudent` (cấp `HV` nếu mới; tái gia nhập dùng mã cũ — STUDENT-025); `Membership ACTIVE` + `MembershipChange(null → ACTIVE)`; `Receivable(originalFee = feeSnapshot)` với mã `HP`; `ConsentRecord CLASS_ENROLMENT`; hold → `CONSUMED`; lời mời → `ACCEPTED`; đơn → `ENROLLED`; cập nhật `WorkspaceUsage.studentCount` theo `persons`; audit; outbox `invitation.accepted`.
5. Lặp lại cùng lời mời bởi cùng người: trả membership đã có (idempotent, AT-011); bởi người khác: `INVITATION_NOT_FOR_ACCOUNT`. Bất kỳ lỗi nào rollback toàn bộ.

### 8.7b Giáo viên thêm thẳng học viên đã có

Quyết định chủ dự án 09/12/2026. Giáo viên chọn tối đa 20 `WorkspaceStudent` (tài khoản Student `ACTIVE`) chưa ở lớp (`ACTIVE/PAUSED`) từ hộp thoại “Thêm học viên” (trang lời mời hoặc tab Học viên của lớp). Trong một transaction giáo viên (`TEACHER`) dưới khóa sức chứa, mỗi người chạy trong savepoint: phát hành lời mời như 8.5 (nguồn `EXISTING_STUDENT`/`REJOIN`, kiểm tra sức chứa, hàng chờ, học phí riêng) rồi ghi vào lớp như 8.7 bước 2–4 ngay lập tức, `MembershipChange.source = TEACHER_ADDED`, **không** ghi `ConsentRecord` thay học viên. Học viên nhận email “Đã vào lớp”; email lời mời không gửi (lời mời đã `ACCEPTED` khi worker xử lý); giáo viên không nhận thông báo “đã nhận lời” cho thao tác của chính mình. Guard bảo vệ trẻ em vẫn chạy: khi đã có chính sách tuổi, ngữ cảnh giáo viên không đọc được `AgeAssessment` nên kết quả là `CONSENT_REQUIRED` và giáo viên phải mời qua email. Không thêm chính sách RLS: giáo viên vốn ghi được các bảng tenant của workspace mình.

### 8.8 Từ chối, thu hồi, hết hạn

| Sự kiện                 | Lời mời               | Giữ chỗ             | Đơn (Q01)                    | Waitlist    | Thông báo                                    |
| ----------------------- | --------------------- | ------------------- | ---------------------------- | ----------- | -------------------------------------------- |
| Học viên từ chối        | DECLINED              | RELEASED            | WITHDRAWN                    | giữ INVITED | Giáo viên (web + email); lý do tùy chọn ≤500 |
| Giáo viên thu hồi       | REVOKED               | RELEASED            | CANCELLED                    | giữ INVITED | Người nhận (email); lý do bắt buộc           |
| Thu hồi + phát hành lại | REVOKED → lời mời mới | RELEASED → HELD mới | giữ INVITED, trỏ lời mời mới | —           | Người nhận mới                               |
| Hết hạn                 | EXPIRED               | EXPIRED             | EXPIRED                      | giữ INVITED | Hai bên (web + email)                        |
| Kết thúc lớp            | REVOKED               | RELEASED            | CANCELLED                    | CANCELLED   | Người nhận + học viên của lớp                |

Sweeper mỗi phút chọn tối đa 100 lời mời `PENDING` quá hạn, xử lý từng lời mời trong transaction riêng qua coordinator; chạy lại an toàn. Nhắc trước 12 giờ (INVITATION-024) là job theo lịch, dedupe theo `invitationId`, recheck trạng thái khi gửi.

### 8.9 Vòng đời lớp

- **Kích hoạt** (CLASS-006): đủ tên, khóa, sức chứa, hình thức, múi giờ, học phí; không cần học viên/lịch; kiểm tra hạn mức lớp chưa kết thúc (WS-008).
- **Sửa sức chứa** (CLASS-009/010): dưới khóa, `capacity ≥ occupied` và `≤ studentsPerClass`; audit.
- **Sửa học phí** (CLASS-019): chỉ áp dụng lời mời phát hành sau; lời mời/membership đã có giữ snapshot. Snapshot gồm số tiền, hình thức (`feeUnit`), chính sách thu (`feePolicy`) và lựa chọn của học viên (`feeChoice`) — xem 8.10; học phí riêng trên lời mời chỉ đổi số tiền, giữ chính sách của lớp; phát hành lại giữ chính sách và lựa chọn của lời mời cũ.
- **Đổi khóa** (COURSE-005): chỉ lớp `DRAFT` không có đơn/lời mời/membership.
- **Nhân bản** (CLASS-021): tạo `DRAFT` với tên gợi ý “… (bản sao)”, sao chép khóa, mô tả, hình thức, địa điểm, phí và chính sách thu, số học viên tối đa, múi giờ, lịch dự kiến (kể cả giờ riêng từng thứ); không sao chép link online, ảnh (Q12), học viên, đơn, form, chia sẻ, lịch.
- **Kết thúc** (CLASS-023, STUDENT-027): `completion-preview` trả số đơn/lời mời/hold/membership bị ảnh hưởng và cảnh báo từ registry; `complete` với `completionMode` + xác nhận: đóng tuyển, đơn chưa hoàn tất → `CANCELLED`, lời mời → `REVOKED`, hold → `RELEASED`, waitlist → `CANCELLED`, `ACTIVE/PAUSED → COMPLETED` + `CompletionSnapshot`, gọi hiệu ứng đã đăng ký, outbox thông báo. Không bắt buộc chấm/điểm danh xong.
- **Mở lại** (CLASS-024, STUDENT-030): kiểm tra hạn mức lớp; giáo viên chọn từng membership `COMPLETED` để tiếp tục, mỗi người kiểm tra tài khoản, chỗ và hạn mức người; không tự mở tuyển, không khôi phục lời mời cũ; audit.
- **Lưu trữ/khôi phục** (CLASS-026): `COMPLETED ↔ ARCHIVED`, ẩn mặc định trong danh sách, giữ quyền đã chụp.
- **Khóa học** (COURSE-006/007/008): đổi tên chỉ cập nhật hiển thị; lưu trữ khi không còn lớp `DRAFT/ACTIVE`; xóa khi chưa từng có lớp.

`WorkspaceUsage.courseCount/classCount` được cập nhật trong cùng transaction với mọi lệnh tạo/lưu trữ/khôi phục/xóa/kết thúc/mở lại; job đối soát hằng ngày so với dữ liệu nguồn.

### 8.10 Chính sách thu học phí (Q15)

Lớp khai báo **hình thức** (`Classroom.feeUnit`), **số tiền cho một đơn vị** (`baseFee`) và **chính sách thu** (`Classroom.feePolicy`, JSON có `unit` trùng `feeUnit` — CHECK của database). Server luôn suy `feeUnit` từ `feePolicy.unit`, chuẩn hóa bằng `checkFeePolicy` của `@qllh/domain` (bỏ khóa không thuộc hình thức, điền mặc định) và báo lỗi theo đường dẫn (`packages.0.sessions`, `installment.lessons.1`…). Lớp không gửi chính sách là trọn khóa, trả góp mỗi tháng. M02 chỉ lưu, kiểm tra, hiển thị và chụp lại; **không** sinh hóa đơn, đợt thu, nhắc hạn hay trừ buổi — các việc đó thuộc M06 và phải đọc đúng các quy tắc dưới đây.

| Hình thức             | Ô cấu hình                                                                                                                                                                                                                                                                                                                                                                                     | Quy tắc cho M06                                                                                                                                                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COURSE` — trọn khóa  | `installment.mode`: `MONTHLY` (học viên chọn 2–12 đợt, mỗi tháng một đợt) hoặc `BY_LESSON` (`lessons` là các buổi phải đóng, tăng dần, buổi đầu = 1, tối đa 500, ít nhất 2 mốc).                                                                                                                                                                                                               | Đóng một lần: một hóa đơn khi ghi danh. Trả góp: chia `baseFee` theo số đợt (cách làm tròn do M06 quyết định); `BY_LESSON` thì đợt _k_ đến hạn ở buổi thứ `lessons[k]`.                                                                                                      |
| `SESSION` — theo buổi | `timing` (`POSTPAID`/`PREPAID`, mặc định cho học viên mới); `cycle` cho người đóng sau: `EVERY_N_SESSIONS` (kèm `cycleSessions` 1–100), `END_OF_MONTH`, `UNTIL_PAID`; `packages` (tối đa 10 gói, mỗi gói 1–200 buổi, giảm 0–99 %, tên ≤60 ký tự, bắt buộc ít nhất một gói khi `PREPAID`); `renewAtRemaining` (0–50, mặc định 2); `absence`: `NOT_CHARGED`, `UNEXCUSED_CHARGED`, `ALL_CHARGED`. | Giá gói = `baseFee × sessions × (100 − discount) / 100`, làm tròn tới đồng (`packagePrice`). Đóng sau: hóa đơn theo kỳ, tính các buổi đã diễn ra theo `absence`; buổi lớp hủy không bao giờ tính. Đóng trước: trừ buổi từ gói, nhắc gia hạn khi còn `renewAtRemaining` buổi. |
| `HOUR` — theo giờ     | `cycle`, `cycleSessions` như trên.                                                                                                                                                                                                                                                                                                                                                             | Đóng sau theo kỳ; số giờ = thời lượng thực của các buổi đã diễn ra.                                                                                                                                                                                                          |
| `WEEK` — theo tuần    | `timing`.                                                                                                                                                                                                                                                                                                                                                                                      | Mỗi tuần một khoản; chỉ tính tuần có buổi đã diễn ra.                                                                                                                                                                                                                        |
| `MONTH` — theo tháng  | `timing`; `period`: `CLASS_START` (kỳ tính từ ngày lớp bắt đầu), `CALENDAR` (ngày 1 hằng tháng), `STUDENT_START` (từ ngày học viên vào lớp).                                                                                                                                                                                                                                                   | Mỗi kỳ một khoản; tháng không có buổi nào đã diễn ra thì không tính.                                                                                                                                                                                                         |

`dueDays` (0–60, chỉ dùng cho người đóng sau; để trống = mặc định của trung tâm, hiện 5 ngày — `effectiveDueDays`) là số ngày từ khi gửi hóa đơn tới hạn đóng.

**Lựa chọn của học viên** (`FeeChoice`): `FULL` / `INSTALLMENTS` (`count`) cho trọn khóa; `POSTPAID` / `PACKAGE` (`packageIndex`) cho theo buổi; các hình thức khác không có lựa chọn (`null`). Giáo viên chọn khi mời, thêm thẳng hoặc duyệt đơn (`feeChoice` trong body; không gửi thì lấy mặc định — đóng một lần, hoặc gói đầu tiên khi lớp đóng trước). Lựa chọn sai với chính sách → `400 FEE_CHOICE_INVALID`. `Invitation` và `Receivable` chụp `feeSnapshot/originalFee`, `feeUnit`, `feePolicy`, `feeChoice`; các cột này bất biến trên lời mời (trigger `invitation_immutable`). Dữ liệu chính sách hỏng khi đọc được thay bằng mặc định của hình thức (`storedFeePolicy`), không làm lỗi trang.

### 8.11 Cấp tài khoản học viên (Q17/Q18)

Quyết định chủ dự án 10/12/2026, ADR 0009.

1. Giáo viên nhập ≤20 email (tên tùy chọn; thiếu tên thì lấy phần trước `@`) cho lớp `ACTIVE`, chọn học phí như 8.5 và có/không gửi email. Mật khẩu tạm (12 ký tự dạng `Abc-2345-xyz`, bỏ `0/O/1/l/I`, qua chính sách M01) được sinh và băm ở adapter trước transaction.
2. Một transaction giáo viên dưới khóa sức chứa, mỗi dòng một savepoint: email thuộc Teacher/Admin → `ROLE_NOT_ELIGIBLE`; email là Student → 8.7b (`ADDED`); email mới → tạo `User(STUDENT, ACTIVE, emailVerified, mustChangePassword)` + credential + `UserProfile` (locale/timezone của giáo viên) + `StudentCredentialIssue` (mật khẩu mã hóa, hạn 7 ngày), phát hành lời mời rồi ghi danh như 8.7b (`CREATED`). Ghi danh lỗi sau khi đã tạo tài khoản thì giữ tài khoản và lời mời `PENDING` (`CREATED_PENDING`).
3. Outbox `m02.student.credential_issued` (payload chỉ `issueId`) gửi email riêng: email đăng nhập, mật khẩu tạm, link `/login`, hạn. Job email chỉ mang `secretRef`; worker giải mã lúc gửi và bỏ qua nếu bản ghi đã dùng/thu hồi/hết hạn. Email "Đã vào lớp" không gửi thêm cho tài khoản vừa cấp.
4. Giáo viên xem danh sách tài khoản của lớp (Chưa đăng nhập / Đã đổi mật khẩu / Hết hạn), xuất CSV, in phiếu, cấp lại mật khẩu (chỉ khi học viên chưa đổi; thu hồi bản cũ, tăng `credentialVersion`). Mỗi lần xem mật khẩu/xuất có audit; route trả `Cache-Control: no-store`.
5. Đăng nhập lần đầu: `mustChangePassword` chặn mọi API trừ màn `/hocvien/bat-dau` (mật khẩu mới, xác nhận mật khẩu, số điện thoại; hồ sơ khác bổ sung sau ở trang hồ sơ). Hoàn tất → tắt cờ, `consumedAt`, xóa bản mã, thu hồi phiên khác. Đặt lại mật khẩu qua email cũng tắt cờ và xóa bản mã.

## 9. Sơ đồ tuần tự chính

### SQ-M02-01 — Hai lời mời tranh chỗ cuối cùng

Áp dụng: `CLASS-010/011`, `INVITATION-013/014`, `AT-011`.

```mermaid
sequenceDiagram
  autonumber
  participant T1 as Giáo viên (tab 1)
  participant T2 as Giáo viên (tab 2)
  participant Svc as Coordinator
  participant DB as PostgreSQL

  par
    T1->>Svc: issue(class L001, email A, key k1)
  and
    T2->>Svc: issue(class L001, email B, key k2)
  end
  Svc->>DB: BEGIN; lock Workspace; lock Classroom (tx1)
  Note over Svc,DB: tx2 chờ khóa Workspace
  Svc->>DB: expireStale; occupied = 19 + 0 hold < 20
  Svc->>DB: INSERT Invitation + SeatHold(HELD, +48h); COMMIT (tx1)
  Svc-->>T1: 201 LM007, hết hạn lúc …
  Svc->>DB: tx2 nhận khóa; occupied = 19 + 1 hold = 20
  Svc->>DB: ROLLBACK (tx2)
  Svc-->>T2: 409 CLASS_FULL (gợi ý danh sách chờ)
```

### SQ-M02-02 — Nhận lời idempotent

Áp dụng: `INVITATION-031/033`, `STUDENT-004/005`, `AT-011`.

```mermaid
sequenceDiagram
  autonumber
  actor S as Học viên
  participant UI
  participant Adapter
  participant Svc as Coordinator
  participant DB as PostgreSQL
  participant W as Worker

  S->>UI: Xác nhận phí + điều khoản
  UI->>Adapter: POST accept (Idempotency-Key)
  Adapter->>Svc: accept(actor, invitationId)
  Svc->>DB: BEGIN; set INVITATION_ACCEPT; lock Workspace, Classroom
  Svc->>DB: recheck PENDING, expiresAt > now(), hold HELD, email, role, lock, consent
  alt Hợp lệ
    Svc->>DB: get/create WorkspaceStudent (+HV); Membership ACTIVE; MembershipChange
    Svc->>DB: Receivable(feeSnapshot); hold CONSUMED; Invitation ACCEPTED; Application ENROLLED
    Svc->>DB: AuditEvent + OutboxEvent; COMMIT
    Svc-->>UI: 200 membership
    W->>DB: lấy outbox → Notification giáo viên + email
  else Lặp lại sau khi đã nhận
    Svc-->>UI: 200 membership đã có
  else Quá hạn / bị thu hồi / sai tài khoản
    Svc->>DB: ROLLBACK
    Svc-->>UI: 409/403, không ghi gì
  end
```

### SQ-M02-03 — Hết hạn khi worker ngừng

Áp dụng: `INVITATION-027/046`, `AT-012`.

```mermaid
sequenceDiagram
  autonumber
  actor T as Giáo viên
  actor S as Học viên
  participant Svc as Coordinator
  participant DB as PostgreSQL
  participant W as Sweeper

  Note over W: worker dừng, lời mời quá hạn vẫn PENDING trong bảng
  S->>Svc: accept(lời mời quá hạn)
  Svc->>DB: lock; expiresAt <= now()
  Svc-->>S: 409 INVITATION_EXPIRED
  T->>Svc: issue(cùng lớp, email khác)
  Svc->>DB: lock; expireStale chuyển hold cũ EXPIRED dưới khóa
  Svc->>DB: occupied không còn tính hold cũ → cấp hold mới; COMMIT
  W->>DB: khi chạy lại: lời mời đã EXPIRED → chỉ gửi thông báo một lần (dedupe)
```

### SQ-M02-04 — Đơn của khách

Áp dụng: `ADMISSION-008/010/013/020`, `AT-010`.

```mermaid
sequenceDiagram
  autonumber
  actor G as Khách
  participant Pub as Trang công khai
  participant Svc as admissions
  participant DB as PostgreSQL
  participant W as Worker

  G->>Pub: Gửi form lớp L001
  Pub->>Svc: submit(slug, code, form, honeypot)
  Svc->>Svc: rate limit email/IP/workspace
  Svc->>DB: PUBLIC_ADMISSION: tuyển sinh hiệu lực? đơn hiệu lực cùng email?
  alt Chưa có
    Svc->>DB: INSERT Application UNVERIFIED + Revision + Consent + outbox
  else Đã có
    Svc->>DB: outbox "liên kết xem đơn hiện hành"
  end
  Svc-->>Pub: 202 "Kiểm tra email" (giống nhau mọi trường hợp)
  W->>G: Email xác minh (token sinh khi gửi)
  G->>Svc: verify(token)
  Svc->>DB: lock Workspace, Classroom; recheck; cấp DK
  Svc->>DB: PENDING hoặc WAITLISTED hoặc CANCELLED (Q02); COMMIT
```

## 10. Authorization matrix M02

| Hành động                         | Admin               | Teacher (owner)        | Student                                 | Khách                                 |
| --------------------------------- | ------------------- | ---------------------- | --------------------------------------- | ------------------------------------- |
| Tạo/sửa/lưu trữ khóa, lớp         | Không (chỉ số tổng) | Có                     | Không                                   | Không                                 |
| Xem lớp                           | Không               | Có                     | Lớp có membership của mình, DTO hạn chế | Projection tuyển sinh công khai       |
| Cấu hình form, mở/đóng tuyển      | Không               | Có                     | Không                                   | Không                                 |
| Gửi đơn                           | Không               | Không                  | Có (không xác minh lại)                 | Có (phải xác minh email)              |
| Xem/sửa/rút đơn                   | Không               | Xem/ghi chú            | Đơn của mình                            | Đơn của mình qua liên kết email (Q08) |
| Duyệt/từ chối/chờ/đổi thứ tự      | Không               | Có, lý do khi bắt buộc | Không                                   | Không                                 |
| Phát hành/gửi lại/thu hồi lời mời | Không               | Có                     | Không                                   | Không                                 |
| Nhận/từ chối lời mời              | Không               | Không                  | Lời mời đúng email tài khoản            | Tạo tài khoản Student qua token       |
| Xem vị trí waitlist               | Không               | Toàn bộ lớp mình       | Chỉ vị trí của mình                     | Chỉ vị trí của mình qua liên kết      |
| Xuất CSV đơn/học viên lớp         | Không               | Có, audit              | Không                                   | Không                                 |

Thứ tự kiểm tra theo B3: phiên/tài khoản → vai trò → workspace → ownership hoặc membership/đơn/lời mời → trạng thái và thời hạn → chính sách tuổi. Đối tượng ngoài phạm vi trả 404. Workspace `LOCKED` chặn mọi lệnh ghi M02 của giáo viên, chặn nhận lời và ẩn trang tuyển sinh (ADMISSION-035, INVITATION-029); hạn lời mời vẫn chạy.

## 11. Hợp đồng HTTP và lỗi

Theo quy ước M01: Route Handler/Server Action chỉ parse Zod → resolve actor/context → gọi service → map kết quả; không chứa transaction/policy. Workspace của giáo viên suy ra từ phiên, **không** nhận `workspaceId` từ client. Mutation rủi ro lặp có `Idempotency-Key`; lệnh sửa có `expectedVersion`; BigInt trả chuỗi.

| Nhóm                 | Route/command chính                                                                                                                                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Khóa học             | `GET/POST /api/m02/courses`; `PATCH /api/m02/courses/{id}`; `POST …/{id}/archive`, `/restore`; `DELETE …/{id}`                                                                                                                                                      |
| Lớp học              | `GET/POST /api/m02/classes`; `PATCH /api/m02/classes/{id}`; `POST …/{id}/activate`, `/clone`, `/change-course`, `/capacity`, `/completion-preview`, `/complete`, `/reopen`, `/archive`, `/restore`; `DELETE …/{id}`; `PUT …/{id}/note`; `POST …/{id}/image-uploads` |
| Tuyển sinh lớp       | `GET/PUT /api/m02/classes/{id}/admission` (trạng thái, cửa sổ, công khai, hiển thị chỗ); `GET/POST …/{id}/form-versions`                                                                                                                                            |
| Đơn (giáo viên)      | `GET /api/m02/applications` (tìm/lọc/cursor); `GET …/{id}`; `POST …/{id}/approve`, `/reject`, `/waitlist`, `/restore`, `/note`; `POST /api/m02/applications/bulk`; `GET …/export.csv`                                                                               |
| Danh sách chờ        | `GET /api/m02/classes/{id}/waitlist`; `POST …/waitlist/reorder`                                                                                                                                                                                                     |
| Lời mời (giáo viên)  | `GET /api/m02/invitations`; `POST /api/m02/classes/{id}/invitations` (≤20); `POST /api/m02/invitations/{id}/resend`, `/revoke`, `/reissue`                                                                                                                          |
| Công khai            | `GET /api/m02/public/{slug}/classes/{code}`; `POST …/applications`; `POST /api/m02/public/applications/verify`; `POST …/access-link`; `GET/PATCH /api/m02/public/applications/current`; `POST …/current/withdraw`                                                   |
| Lời mời (người nhận) | `GET /api/m02/invitation-links/{token}`; `POST …/{token}/activate-student`; `POST …/{token}/resend-link`                                                                                                                                                            |
| Học viên             | `GET /api/m02/me/classes`; `GET /api/m02/me/applications`; `PATCH …/{id}`; `POST …/{id}/withdraw`; `GET /api/m02/me/invitations`; `POST …/{id}/accept`, `/decline`                                                                                                  |
| Thông báo            | `GET /api/m02/notifications`; `POST /api/m02/notifications/read`                                                                                                                                                                                                    |

Mã lỗi mới (envelope M01): `COURSE_NAME_TAKEN`, `CLASS_NAME_TAKEN`, `COURSE_HAS_OPEN_CLASSES`, `COURSE_HAS_CLASSES`, `CLASS_STATE_INVALID`, `CLASS_HAS_BUSINESS_DATA`, `CLASS_FIELDS_INCOMPLETE`, `CAPACITY_BELOW_OCCUPIED`, `CLASS_LIMIT_REACHED`, `COURSE_LIMIT_REACHED`, `CLASS_FULL`, `WORKSPACE_STUDENT_LIMIT`, `WAITLIST_FULL`, `ADMISSION_CLOSED`, `APPLICATION_COOLDOWN`, `ALREADY_MEMBER`, `INVITATION_PENDING_EXISTS`, `INVITATION_EXPIRED`, `INVITATION_NOT_PENDING`, `INVITATION_NOT_FOR_ACCOUNT`, `ROLE_NOT_ELIGIBLE`, `PROFILE_INCOMPLETE`, `CONSENT_REQUIRED`, `RESEND_LIMIT`, `WAITLIST_BYPASS_REASON_REQUIRED`. Thông báo cho khách luôn trung tính, không lộ trạng thái tài khoản.

## 12. UI và user flow

Mọi màn có `vi`, `en`, `zh-CN`; Sáng/Tối/Theo thiết bị; mobile/desktop; trạng thái tải/rỗng/lỗi; toast theo quy ước M01; không hiển thị mã kỹ thuật (mã `KH/L/DK/LM/HV` là mã nghiệp vụ, được hiển thị). Thời điểm hết hạn hiển thị theo múi giờ tài khoản, kèm đếm ngược tính từ giờ server.

### 12.1 Giáo viên

- Menu Đào tạo › **Khóa học**, **Lớp học** và Tuyển sinh › **Đơn đăng ký**, **Lời mời và danh sách chờ** chuyển từ “Sắp có” sang mở.
- Khóa học: bảng tìm/lọc trạng thái, tạo/sửa trong dialog, lưu trữ/khôi phục/xóa có xác nhận và lý do lỗi rõ.
- Tạo lớp (chủ dự án duyệt 10/12/2026, sửa theo Q15/Q16): trang riêng `/giaovien/lop-hoc/moi` dạng wizard **6 bước**, cột bước bên trái (tên lớp hiện trực tiếp, thanh tiến độ “Bước x/6”; điện thoại chỉ hiện thanh tiến độ). Không có danh mục, cấp độ, giáo viên, “Dùng mẫu”, bước “Tiện ích” hay nút “Lưu nháp”.
  1. **Nguồn** — tạo mới hoặc chép từ một lớp có sẵn (chép cả lịch tuần và chính sách học phí; không chép link, ngày bắt đầu, học viên).
  2. **Thông tin chung** — khóa, tên lớp, mô tả.
  3. **Lịch học** — các ngày học (chip Chủ nhật → Thứ bảy, không bắt buộc), công tắc “Giờ khác nhau cho mỗi ngày” (giờ bắt đầu riêng từng thứ, thời lượng dùng chung), thời gian bắt đầu + thời lượng (gõ `90`, `1h30` hoặc `1:30`; 15–720 phút, không qua nửa đêm), ngày bắt đầu (bắt buộc, mặc định hôm nay), tổng số buổi (để trống = **lớp chạy liên tục**), múi giờ (thu gọn), hình thức trực tuyến/trực tiếp kèm link hoặc địa điểm. **Không có ô ngày kết thúc**: dải cuối bước hiện ngày kết thúc tự tính, “lớp chạy liên tục” hoặc điều còn thiếu.
  4. **Học phí** — 5 hình thức và chính sách thu theo 8.10, ví dụ tính sẵn bằng ngày thật của lớp; **Số học viên tối đa** (bắt buộc, 1–100, mặc định 20; trước đây gọi là “Sức chứa”).
  5. **Học viên** — tùy chọn: tìm và chọn học viên có sẵn (tối đa `min(20, số học viên tối đa)`), mỗi người chọn cách đóng (`FeeChoice`).
  6. **Xem lại** — thẻ từng phần có nút Sửa; nếu thiếu ngày học, giờ, thời lượng hoặc ngày bắt đầu thì hiện danh sách còn thiếu và khóa nút.

  Kiểm tra từng bước trước khi đi tiếp. “Tạo và mở lớp” tạo lớp, kích hoạt, sinh buổi học nháp từ lịch dự kiến (Q13, Q16) và ghi danh học viên đã chọn như 8.7b, gom theo lựa chọn học phí; bước nào lỗi thì lớp vẫn còn và trang chuyển tới tab cần xử lý. Trang tạo lớp được bỏ khỏi lịch sử “Quay lại” sau khi tạo xong.

- Lớp học: bảng tìm tên/mã/khóa, lọc vòng đời/tuyển/hình thức/ngày, sắp xếp tạo/tên/bắt đầu/cập nhật (CLASS-029); lớp lưu trữ ẩn mặc định.
- Chi tiết lớp: 11 tab theo `?tab=` (CLASS-033). M02 mở **Tổng quan** (sĩ số chiếm/còn, đơn chờ, giữ chỗ, các mục chưa có dữ liệu ghi “Chưa có dữ liệu”), **Tuyển sinh** (trạng thái/cửa sổ/công khai/hiển thị chỗ, form, đơn, waitlist, lời mời của lớp), **Học viên** (danh sách membership đọc, mã HV, ngày vào, xuất CSV), **Cài đặt lớp** (mục Thông tin chung, Lịch dự kiến, Học phí — gồm số học viên tối đa —, Ảnh lớp, Ghi chú riêng; nhân bản, kết thúc/mở lại/lưu trữ/xóa). Các tab Lịch học, Điểm danh, Nhật ký, Tài liệu, Bài tập, Bảng điểm, Học phí ghi “Sắp có”.
- Tuyển sinh: 7 tab ADMISSION-045 (Tổng quan; Tất cả đơn; Chờ duyệt; Danh sách chờ; Lời mời; Lịch sử xử lý; Cài đặt form). Thống kê ADMISSION-041 tính theo đơn duy nhất, không đếm trùng.
- Lời mời: cột mã, người nhận, lớp, nguồn, trạng thái, thời gian còn lại, trạng thái gửi, phí, thao tác (INVITATION-047); mời hàng loạt dán tối đa 20 email, kết quả từng dòng. Hộp thoại mời/thêm và hộp duyệt đơn có ô “Cách đóng học phí” khi lớp trọn khóa hoặc theo buổi; thẻ lời mời, “Lớp của tôi” và tab Học phí của học viên hiện hình thức kèm lựa chọn đã chụp.
- Thao tác nguy hiểm (kết thúc lớp, thu hồi, bulk) dùng dialog preview + xác nhận, không dựa vào hover.

### 12.2 Học viên

- Menu **Lớp của tôi** mở: danh sách lớp theo membership (tên lớp/khóa, mã HV, trạng thái, phí snapshot); chi tiết lớp chỉ trường được phép, không link họp ở M02, không danh sách bạn học.
- Mục mới **Đơn và lời mời**: đơn của mình (trạng thái, vị trí waitlist của mình, sửa trường bổ sung, rút), lời mời đang chờ (phí, hạn, nhận/từ chối). Màn nhận lời hiển thị phí, điều khoản, xác nhận đồng ý; mobile-first.

### 12.3 Công khai và người nhận

- Trang tuyển sinh lớp: tên lớp/khóa, mô tả, học phí (nếu bật), hình thức, ngày dự kiến/“lịch đang cập nhật”, trạng thái tuyển, số chỗ theo lựa chọn hiển thị, tên workspace; không link online, không danh sách học viên (ADMISSION-023/024, CLASS-007/027).
- Form đăng ký: trường theo form version, câu hỏi tùy chỉnh, đồng ý điều khoản/riêng tư bắt buộc, marketing không chọn sẵn, honeypot ẩn; chọn ngôn ngữ độc lập; bộ gõ Trung và tên dài không vỡ bố cục.
- Lời nhắn của giáo viên (`teacherNote`, tùy chọn, tối đa 500 ký tự, văn bản thuần) lưu trong cấu hình form version, hiện ở đầu form đăng ký (ví dụ kênh liên hệ thêm). Form version cũ không có trường này vẫn hợp lệ.
- Trang xác minh đơn, xem đơn bằng liên kết email, mở lời mời/tạo tài khoản Student.

### 12.4 Email (ba locale, theo locale người nhận chọn)

Xác minh đơn; đã nhận đơn hợp lệ; chuyển danh sách chờ; từ chối (chỉ `publicReason`); lời mời lớp (phí, hạn theo múi giờ người nhận, link); nhắc 12 giờ; lời mời hết hạn; lời mời bị thu hồi; hủy do kết thúc lớp; giáo viên: học viên nhận/từ chối lời mời, lời mời hết hạn. Email không chứa ghi chú nội bộ, link họp hay token khác ngoài link một lần tương ứng (NOTIFY-011).

## 13. Bảo mật và riêng tư

- Không lộ tài khoản tồn tại ở form công khai, kết quả mời hàng loạt hay DTO giáo viên; thông điệp khách giống nhau mọi nhánh.
- Rate limit theo email/IP/workspace dùng bảng `RateLimit` của M01 với khóa HMAC, không log IP thô; honeypot; adapter Turnstile tắt mặc định (Q08).
- Token: ngẫu nhiên 256 bit, chỉ lưu SHA-256, gắn purpose/email/đối tượng/`tokenVersion`, so sánh constant-time, không vào log/outbox/analytics (M02-D06).
- `privateNote`, `internalReason`, `ClassPrivateNote`, `feeReason` không đi vào DTO học viên/khách hay email.
- Link họp mã hóa; khóa `DATA_ENCRYPTION_KEY` chỉ ở `backend/.env`, có `keyVersion` để xoay khóa.
- Ảnh lớp theo quy tắc lưu trữ V1: allowlist, kiểm tra byte/MIME/chữ ký, quét mã độc (theo công tắc Admin), bỏ metadata, private; trang công khai chỉ dùng bản dẫn xuất khi lớp được công khai, phục vụ qua backend có kiểm tra trạng thái lớp (CDN/public bucket thuộc M07).
- Hiển thị ảnh lớp phía giáo viên (đã triển khai): xem trước ngay ảnh vừa chọn (chỉ trong trình duyệt) trong lúc kiểm tra; sau khi `READY` hiện ở đầu trang chi tiết lớp và trên thẻ/bảng danh sách lớp, qua signed URL ngắn hạn của chủ ảnh, chỉ xin URL khi ảnh sắp vào màn hình (lazy) kèm khung chờ. Hiển thị trên trang tuyển sinh công khai chưa triển khai: cần chính sách RLS cho ngữ cảnh `PUBLIC_ADMISSION` đọc đúng ảnh `READY` của lớp đang công khai.
- Xuất CSV: escape chống CSV injection (tiền tố `'` cho ô bắt đầu bằng `= + - @`), UTF-8 BOM, chỉ cột được phép, không token/ID kỹ thuật nhạy cảm, audit (ADMISSION-042).
- Dữ liệu tối thiểu: ngày sinh tùy chọn và có thể tắt ở form; không dùng tuổi để phân biệt phí hay chặn mọi người chưa thành niên.

## 14. Jobs và observability

| Job                       | Lịch        | Dedupe/idempotency                     | Kết quả                                                                                                            |
| ------------------------- | ----------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Email tuyển sinh/lời mời  | outbox      | `event + recipient + template`         | Sinh token khi gửi nếu cần, retry ≤5 backoff, không gửi nếu đối tượng đã đổi trạng thái                            |
| Sweeper lời mời hết hạn   | mỗi phút    | `invitationId` + trạng thái dưới khóa  | EXPIRED + hold EXPIRED + đơn EXPIRED + thông báo hai bên                                                           |
| Nhắc lời mời trước 12 giờ | mỗi 15 phút | `invitation-reminder:{id}`             | Chỉ khi còn `PENDING`                                                                                              |
| Nhắc đơn chờ > 48 giờ     | hằng ngày   | `application-stale:{workspace}:{date}` | Một thông báo web tổng hợp cho giáo viên (ADMISSION-036)                                                           |
| Nhắc waitlist > 30 ngày   | hằng ngày   | `waitlist-stale:{workspace}:{date}`    | Thông báo web tổng hợp (INVITATION-041)                                                                            |
| Dọn đơn chưa xác minh     | hằng giờ    | `applicationId`                        | Xóa đơn `UNVERIFIED` > 7 ngày cùng token/consent liên quan                                                         |
| Đối soát usage            | hằng ngày   | `workspace + snapshot`                 | So `courseCount/classCount/studentCount` với nguồn; lệch thì tự sửa dưới khóa coordinator + audit (Y1, 09/12/2026) |
| Thông báo web             | outbox      | `(outboxEventId, userId, kind)`        | Ghi `Notification`                                                                                                 |

Metrics không PII: số đơn theo trạng thái, tỷ lệ xác minh, lời mời phát hành/nhận/hết hạn, xung đột `CLASS_FULL`, độ trễ sweeper, retry `40001`, backlog outbox. Mọi log có `requestId`.

## 15. Kế hoạch kiểm thử

### 15.1 Nghiệm thu SRS

| Test     | Phạm vi thực thi M02                                                                                                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AT-009` | Trùng tên khóa/lớp theo phạm vi; đổi khóa lớp có đơn bị chặn; xóa lớp có membership bị chặn; clone không mang dữ liệu; kết thúc → không học mới; mở lại chọn từng người; archived khôi phục về completed.         |
| `AT-010` | Khách chưa xác minh không được xét/giữ chỗ; mở/đóng tuyển thủ công và theo lịch; sửa form → đơn cũ giữ snapshot; email trùng trả đơn hiện hành; rút đơn; không tạo tài khoản từ đơn; đóng tuyển vẫn xử lý đơn cũ. |
| `AT-011` | Lớp 20, 19 ACTIVE, hai request mời song song → đúng 1 hold; không vượt 20; nhận lời lặp → 1 membership + 1 receivable; hold chuyển chỗ không đếm đôi.                                                             |
| `AT-012` | Gửi lại phút cuối không gia hạn; token cũ vô hiệu; đăng nhập email khác bị từ chối; hết 48 giờ khi worker dừng → không nhận được và chỗ được trả về logic.                                                        |
| `AT-013` | Waitlist FIFO; đổi thứ tự cần lý do + audit; mời trực tiếp khi có waitlist cần lý do; lớp đầy rồi có chỗ → chỉ thông báo, không tự mời; học viên chỉ thấy vị trí mình.                                            |

Phần M02 của `AT-004` (giáo viên B mở ID lớp/đơn/lời mời của A → 404 không payload; Student mở lớp không có membership → 404), `AT-005` (khóa giáo viên → trang tuyển sinh ẩn, không nhận lời, hạn vẫn chạy, dữ liệu giữ), `AT-035` (thiếu đồng ý cần thiết → chặn nhận lời), `AT-036` (XSS trong tên/mô tả/câu trả lời, CSV injection, runtime role không bypass RLS, worker không cross-tenant).

### 15.2 Race và failure bắt buộc (integration với PostgreSQL thật)

1. Hai `issue` song song cho chỗ cuối → 1 thành công, 1 `CLASS_FULL`.
2. Hai `accept` song song cùng lời mời → 1 membership, 1 receivable, cùng kết quả.
3. `accept` song song `revoke`/sweeper/`complete` → chỉ một kết thúc hợp lệ, không membership mồ côi.
4. Bulk 20 email khi còn 3 chỗ → 3 `ISSUED`, 17 `CLASS_FULL`, không vượt sức chứa.
5. Một người được mời 2 lớp → hạn mức người tăng 1; Admin giảm hạn mức → hold đã cấp còn, cấp mới bị chặn.
6. Hai lần gửi đơn song song cùng email/lớp → 1 đơn.
7. Giảm sức chứa song song với `issue` → không bao giờ `capacity < occupied`.
8. Hai lệnh tạo lớp song song → mã `L` liên tiếp, không trùng; rollback không làm lộ mã.
9. Mất phản hồi sau commit → retry cùng idempotency key trả cùng kết quả, không hold/receivable thứ hai.
10. SMTP lỗi → lời mời vẫn `PENDING`, hạn không đổi, delivery `RETRYING/FAILED`.

### 15.3 Kim tự tháp test

- Unit: validators, chuẩn hóa tên, state transition, tính `occupied`/`persons`, `positionKey`, policy, CSV escape, mã hóa link.
- Integration: constraint/partial index/trigger, RLS từng ngữ cảnh (teacher/student/public/applicant/accept/system/admin), các ca 15.2, outbox/worker với Mailpit, media `CLASS_IMAGE` qua RustFS.
- E2E: giáo viên tạo khóa → lớp → kích hoạt → mở tuyển; khách gửi đơn → xác minh (Mailpit) → giáo viên duyệt → email mời → tạo tài khoản Student → nhận lời → lớp xuất hiện ở “Lớp của tôi”; waitlist; kết thúc lớp. Ba locale, hai theme, mobile cho cổng học viên và trang công khai.
- A11y: bàn phím, focus, nhãn/lỗi, tương phản, reduced motion cho form công khai và màn nhận lời.

Không dùng dữ liệu thật; fixture ngẫu nhiên tự dọn, không seed.

## 16. Backlog triển khai đề xuất

| Thứ tự | Epic                     | Đầu ra/cổng                                                                                                     |
| ------ | ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| M02-00 | Quyết định và spike      | Duyệt mục 18; ADR 0004; spike RLS ngữ cảnh `PUBLIC_ADMISSION`/`INVITATION_ACCEPT`, token sinh khi gửi.          |
| M02-01 | Database                 | Model + migration SQL (counter, partial index, trigger, RLS, GRANT), race tests 15.2 mức repository.            |
| M02-02 | Khóa học và lớp học      | CRUD, kích hoạt, nhân bản, sức chứa, đổi khóa, xóa, ảnh lớp, ghi chú, tìm/lọc, UI giáo viên.                    |
| M02-03 | Form và đơn              | Form version, trang công khai, gửi/xác minh/xem/sửa/rút đơn, rate limit, đơn của Student.                       |
| M02-04 | Duyệt, waitlist, lời mời | Duyệt/từ chối/chờ/khôi phục/bulk, đổi thứ tự, phát hành/gửi lại/thu hồi/phát hành lại, mời hàng loạt.           |
| M02-05 | Nhận lời và Student      | Mở lời mời, kích hoạt Student, nhận/từ chối, WorkspaceStudent/Membership/Receivable, cổng học viên, guard tuổi. |
| M02-06 | Worker và thông báo      | Email ba locale, sweeper, nhắc, dọn đơn, `Notification` + chuông thông báo, đối soát usage.                     |
| M02-07 | Vòng đời lớp và báo cáo  | Kết thúc/mở lại/lưu trữ/khôi phục + registry, thống kê lớp/tuyển sinh, xuất CSV.                                |
| M02-08 | Hardening và nghiệm thu  | AT-009–013 + phần M02 của AT-004/005/035/036, E2E/a11y, cập nhật docs/trạng thái triển khai.                    |

Mỗi story là vertical slice (migration/policy/service/adapter/UI/test) và trỏ mã SRS.

## 17. Definition of Ready và Done

Giữ nguyên tiêu chí mục 16 của [thiết kế M01](m01-thiet-ke-chi-tiet.md), bổ sung:

- Ready: thao tác chạm sức chứa/hạn mức/hold đã chỉ rõ đi qua coordinator; quyết định mục 18 liên quan đã được duyệt.
- Done: có test race tương ứng mục 15.2 với PostgreSQL thật; không có đường ghi `SeatHold`/`Membership`/`Receivable` nào ngoài coordinator; `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` PASS và ghi rõ test chưa chạy.

## 18. Quyết định cần chủ dự án phê duyệt

Mỗi mục có phương án đề xuất. Mục nào không được duyệt thì phần thiết kế liên quan sẽ được sửa trước khi code.

| Mã  | Câu hỏi                                                           | Đề xuất                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q01 | R-04: đơn `INVITED` khi lời mời kết thúc không thành công         | Từ chối → `WITHDRAWN`; hết hạn → `EXPIRED`; thu hồi không phát hành lại → `CANCELLED`; thu hồi để phát hành lại → giữ `INVITED`. Không tự quay lại waitlist; muốn tiếp tục thì người nộp gửi đơn mới hoặc giáo viên mời lại.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Q02 | R-03: xác minh đơn khi tuyển đã đóng hoặc lớp đầy và waitlist đầy | Trang công khai chặn gửi đơn khi lớp đầy và waitlist đầy (hiển thị “danh sách chờ đã đầy”). Nếu điều kiện đổi giữa lúc gửi và lúc xác minh: đơn → `CANCELLED` với lý do công khai, email báo người nộp; không nới hạn mức.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Q03 | Tạo `Receivable` ở M02                                            | Có: bảng tối thiểu `originalFee` snapshot, mã `HP`, không sổ cái; M06 mở rộng. Đáp ứng INVITATION-033/AT-011 mà không làm sớm nghiệp vụ học phí.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Q04 | Kích hoạt Student từ lời mời                                      | Một bước (sửa 09/12/2026): token → tạo tài khoản Student `ACTIVE` (token dùng một lần) → vào lớp ngay và tự đăng nhập. Student đã có tài khoản bấm “Vào lớp” một chạm ở “Lớp của tôi”. Nếu vào lớp lỗi, tài khoản vẫn còn và lời mời vẫn chờ.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Q05 | Trang tuyển sinh công khai trước M07                              | Mở trang tối thiểu `/{slug}/lop/{mã lớp}` dùng projection; không site builder, không hồ sơ giáo viên công khai. M07 thay giao diện nhưng giữ API.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Q06 | Bảo vệ trẻ em ở M02                                               | Xây `AgeAssessment` + `ConsentRecord` + guard nhận lời theo `policyVersion`; câu hỏi nhóm tuổi và ngưỡng lấy từ chính sách được duyệt, không mã hóa ngưỡng trong code. Chưa có chính sách thì chỉ chạy dữ liệu giả; `REAL_DATA_ENABLED=false`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Q07 | Thông báo web ở M02                                               | Bảng `Notification` + chuông/danh sách tối thiểu; trung tâm thông báo đầy đủ (tùy chọn kênh, digest) để M08.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Q08 | Khách xem đơn và chống spam                                       | Khách nhập email + mã `DK` → hệ thống gửi liên kết 60 phút, dùng một lần, mở phiên khách 30 phút chỉ cho đơn đó. Chống spam: honeypot + rate limit; Turnstile có adapter, tắt mặc định, bật bằng cấu hình khi bị spam.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Q09 | Xuất Excel                                                        | M02 xuất CSV UTF-8 (mở được bằng Excel), không thêm dependency. `.xlsx` thêm sau nếu chủ dự án duyệt thư viện.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Q10 | Thời điểm cấp mã `DK`                                             | Cấp khi đơn được xác minh (đơn rác chưa xác minh không tiêu mã). Học viên đăng nhập được cấp ngay khi gửi.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Q11 | Biên an toàn cấu hình mục 5.8 (R-21)                              | Duyệt các biên đề xuất; riêng giới hạn IP (20 đơn/giờ) và workspace (300 đơn/ngày) là số mới chưa có trong SRS.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Q12 | Nhân bản lớp có sao chép ảnh?                                     | Không sao chép ảnh (CLASS-021 không liệt kê ảnh); giáo viên tải lại nếu cần, tránh nhân đôi byte quota.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Q13 | Có tạo buổi học ngay khi tạo lớp?                                 | Chủ dự án đề xuất hai lựa chọn khi lưu: (1) **Lưu lớp, chưa xếp lịch** — khi đang tuyển sinh, chưa chắc ngày khai giảng; chỉ lưu lịch dự kiến (đã làm ở M02). (2) **Lưu và tạo lịch học** — khi đã chốt lịch; sinh các buổi học từ lịch dự kiến. Lựa chọn (2) cần bảng buổi học của M03 (thiết kế + ADR chưa duyệt) nên chưa hiện trong popup; khi M03 được duyệt sẽ thêm nút thứ hai ở bước Xem lại và dùng chung lịch dự kiến.                                                                                                                                                                                                                                                                                                                      |
| Q14 | Hình thức tính học phí của lớp                                    | Chủ dự án duyệt 10/12/2026 (**danh sách hình thức được Q15 thay**): `Classroom.feeUnit` là hình thức tính; `baseFee` là số tiền cho một đơn vị đó. `Invitation` và `Receivable` chụp lại cùng số tiền (bất biến). Dữ liệu cũ mặc định `COURSE`. Chỉ ghi nhận và hiển thị cách tính (ví dụ “1.200.000 ₫ / tháng”); không sinh đợt thu/công nợ — thuộc M06.                                                                                                                                                                                                                                                                                                                                                                                             |
| Q15 | Chính sách thu học phí chi tiết                                   | Chủ dự án duyệt 10/12/2026: đúng **5 hình thức** `COURSE` / `SESSION` / `HOUR` / `WEEK` / `MONTH`; “theo gói” cũ trở thành các gói đóng trước của hình thức theo buổi (migration chuyển lớp/lời mời/khoản phải thu `PACKAGE` thành `SESSION` đóng trước với một gói đúng số buổi cũ, giá mỗi buổi = giá gói cũ ÷ số buổi; lựa chọn đã chụp là gói đó). Cấu hình đầy đủ trong `feePolicy` (trả góp, đóng trước/sau, kỳ gửi hóa đơn, gói giảm giá, gia hạn, buổi vắng, kỳ tháng, hạn đóng — mục 8.10). Giáo viên chọn cách đóng của từng học viên khi mời/thêm/duyệt; lời mời và khoản phải thu chụp lại. M02 chỉ cấu hình; thu tiền thuộc M06.                                                                                                         |
| Q16 | Lịch học khi tạo lớp                                              | Chủ dự án duyệt 10/12/2026: bỏ ô ngày kết thúc (tự tính từ ngày bắt đầu, các thứ và tổng số buổi); nhập giờ bắt đầu + thời lượng; cho phép giờ riêng từng thứ (`Classroom.plannedDayTimes`, thứ → `HH:MM`, chỉ lưu thứ khác giờ chung). Tổng số buổi để trống = **lớp chạy liên tục**: `createScheduleFromPlan` tạo chuỗi `end: { open: true }` và chỉ sinh buổi trong 8 tuần tới (`M03_LIMITS.rollingWeeks`); job hằng ngày M03 (`extendOpenRecurrences`) sinh tiếp phần còn thiếu, công bố ngay nếu buổi gần nhất đã công bố, không vượt giới hạn buổi/lớp, dừng khi chuỗi kết thúc hoặc lớp không còn `ACTIVE`. Hình thức học và link/địa điểm nằm trong bước Lịch học; “Sức chứa” đổi tên thành “Số học viên tối đa” và chuyển sang bước Học phí. |
| Q17 | Giáo viên cấp tài khoản học viên                                  | Chủ dự án duyệt 10/12/2026 (ADR 0009): nhập email → tạo tài khoản với mật khẩu tạm tự sinh và vào lớp ngay; gửi email riêng và/hoặc xuất CSV/phiếu in; mật khẩu tạm xem lại được tới khi học viên đổi (tối đa 7 ngày); lần đăng nhập đầu bắt buộc đổi mật khẩu và bổ sung hồ sơ. Mục 8.11.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Q18 | Duyệt đơn có cần học viên xác nhận?                               | Chủ dự án duyệt 10/12/2026 (ADR 0009): không. Duyệt = phát hành lời mời + ghi danh ngay; ứng viên chưa có tài khoản được cấp như Q17. Ghi danh bị chặn thì lời mời vẫn chờ như cũ. Thay một phần Q04 và ADMISSION-030.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## 19. Phát hiện lệch từ M01 cần xử lý riêng

Ghi nhận khi đối chiếu mã `dev` (commit `89efeec`); không sửa trong tài liệu này:

- **F-01** — `backend/services/src/m01/identity.ts` đưa token kích hoạt thô vào payload `OutboxEvent` (`identity.teacher.activation.requested`). Thiết kế DB mục 6.6 và NOTIFY-011 yêu cầu không ghi token thô vào outbox/log. M02 không lặp lại (M02-D06); đề xuất sửa M01 bằng cơ chế sinh token khi gửi trong một PR `fix/m01-…` riêng.
- **F-02** — `M01_LIMITS` dùng đơn vị nhị phân (`5 × 1024³` byte quota, `5 × 1024²` byte avatar/ảnh hỗ trợ), trong khi `STORAGE-012` quy định MB = 1.000.000 byte, GB = 1.000.000.000 byte. Ảnh lớp ở M02 dùng đơn vị thập phân; cần chủ dự án xác nhận để đồng bộ lại M01 (dữ liệu quota hiện có sẽ giảm nhẹ giới hạn).

## 20. Truy xuất yêu cầu

| Dải yêu cầu                                             | Thành phần thiết kế                                                     | Test chính           |
| ------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------- |
| `COURSE-001`–`008`                                      | Course, CodeCounter, 8.9                                                | AT-009               |
| `CLASS-001`–`012`                                       | Classroom, tuyển sinh hiệu lực, 8.2, 8.9                                | AT-009, AT-011       |
| `CLASS-013`–`016`                                       | Lưu mặc định hình thức/địa điểm/link mã hóa; phần buổi học thuộc M03    | M03                  |
| `CLASS-017`–`026`                                       | Ngày dự kiến, phí snapshot, ảnh, clone, xóa, kết thúc/mở lại/lưu trữ    | AT-009               |
| `CLASS-027`–`033`                                       | Projection công khai, ghi chú, tìm/lọc, thống kê, CSV, audit, 11 tab    | AT-009, AT-030 (M07) |
| `ADMISSION-001`–`020`                                   | Form version, Application, xác minh, rate limit, guard tuổi             | AT-010, AT-035       |
| `ADMISSION-021`–`045`                                   | Mở/đóng, công khai, xem/sửa/rút, xét duyệt, bulk, thống kê, xuất, 7 tab | AT-010, AT-013       |
| `INVITATION-001`–`033`                                  | Invitation, SeatHold, token, kích hoạt Student, nhận lời, coordinator   | AT-011, AT-012       |
| `INVITATION-034`–`047`                                  | WaitlistEntry, FIFO/reorder, thông báo chỗ trống, kết thúc lớp, UI      | AT-013               |
| `STUDENT-001/002/004/005/007/008/025/027/030` (lát cắt) | WorkspaceStudent, Membership, MembershipChange, CompletionSnapshot      | AT-011, AT-009       |
| `SEC-001/002`                                           | AgeAssessment, ConsentRecord, guard nhận lời                            | AT-035               |

Mỗi task/PR sau này phải trỏ đến mã yêu cầu, test và mục thiết kế bị tác động. Nếu thay state, quyền, storage hoặc ranh giới module, cập nhật tài liệu và ADR trước hoặc cùng thay đổi code.
