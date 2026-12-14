# M05 — Thiết kế chi tiết bài tập, bài nộp và chấm điểm

Trạng thái: **Accepted**, 12/12/2026. Chủ dự án duyệt thiết kế cùng [ADR 0011](../adr/0011-m05-assignments-grading.md), chấp nhận toàn bộ phương án Q01–Q14 và trả lời thêm Q15 (mục 18). Phân công: [m05-phan-cong.md](m05-phan-cong.md). Tài liệu chuyển các yêu cầu `ASSIGNMENT-001`–`029`, `GRADING-001`–`022`, phần M05 của `STORAGE-006/040/041`, `JOURNAL-026–028`, `DOCUMENT-045`, `STUDENT-019` và nghiệm thu `AT-024`–`AT-026` của SRS V1 thành thiết kế có thể triển khai.

**Cập nhật khi duyệt (12/12/2026)** theo ADR 0012, ADR 0013 và mã `dev` tại `b96ef13`:

- Nhật ký buổi học đã bị xóa. "Bài tập buổi" (Q03) hiện ở mục **Tài liệu & bài tập** của buổi trong tab **Chương trình**. Các yêu cầu `JOURNAL-026–028` và câu "trong nhật ký" của AT-024 được hiểu theo nơi mới này.
- Trình soạn có định dạng (Tiptap) đã bị gỡ. Đề bài và nhận xét bài tập là **văn bản thuần** (Q15), giống giáo án và nhận xét buổi học.
- Tab "Bảng điểm" của lớp đã đổi thành **Tiến độ** (ADR 0013). Bảng điểm bài tập là một **chế độ xem trong tab Bài tập**, không thêm tab lớp mới.
- Tự lưu dùng cơ chế chung `frontend/src/lib/autosave`; thông báo và tự làm mới đi qua realtime (mục 12.7, 12.8).

Nguồn quyết định:

- `QLLH-SRS-V1.docx` phiên bản 1.0 ngày 08/12/2026: chương 16–17; Phụ lục A (S13-C, N22); Phụ lục C (C11 Giao, nộp, sửa và nộp lại; C12 Chấm và trả; C15 Kết thúc lớp; ma trận milestone "M05 Bài/điểm — 16–17; AT-024–026 — Bài nộp, revision, trả và đối soát"); Phụ lục D (AT-024–026); Phụ lục R (R-07, R-09, R-10, R-21).
- `QLLH-Thiet-Ke-Database-Kien-Truc-V1.docx`: mục 4.7 (Assignment, AssignmentRevision, AssignmentAttachment, JournalAssignment, AssignmentTarget, Submission, SubmissionAttempt, SubmissionFile, ResubmitRequest, GradeRevision, GradePrivateNote, GradeAttachment, GradeDispute, FinalEvaluation), enum, DB-15/DB-16, state machine, API đích, job, kế hoạch migration M05.
- [Quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md) mục 4 (tệp bài tập/bài nộp) và mục 7 (không máy quét, áp dụng cho M05).
- [Thiết kế M04](m04-thiet-ke-chi-tiet.md) và [ADR 0007](../adr/0007-m04-storage-library-journal.md): pipeline tệp, dự trữ quota, phục vụ tệp kiểm quyền, chia sẻ theo phiên bản, Q13 (Tài liệu buổi).
- [ADR 0012](../adr/0012-realtime-sse-notifications.md) và [thiết kế realtime](realtime-thiet-ke-chi-tiet.md); [ADR 0013](../adr/0013-thay-nhat-ky-bang-nhan-xet.md) và [thiết kế Nhận xét · Chương trình · Tiến độ](m04-nhan-xet-chuong-trinh-thiet-ke.md), gồm nguyên tắc "mỗi việc một nơi" (mục 0), tự lưu và bảo vệ bản nháp (mục 4.1), quyền theo trạng thái lớp (mục 7.1).
- [ADR 0015](../adr/0015-cong-bo-chuong-trinh-snapshot.md) và [thiết kế công bố chương trình](m04-cong-bo-chuong-trinh-thiet-ke.md): nội dung buổi và bài tập mở độc lập. Bài tập buổi hiện cho học viên theo quyền giao bài của M05, kể cả khi nội dung buổi chưa công bố hoặc đang ẩn; công bố nội dung không giao bài.
- [Thiết kế M02](m02-thiet-ke-chi-tiet.md) (completion registry, `CompletionMode`, `CompletionSnapshot`), [thiết kế M03](m03-thiet-ke-chi-tiet.md) (trạng thái membership, `STUDENT-019`, ngữ cảnh `MEMBER`, lesson hooks), [ADR 0009](../adr/0009-student-account-provisioning.md) (giáo viên cấp tài khoản, duyệt đơn là vào lớp).
- Mã nguồn `dev` tại commit `b96ef13`: `MediaPurpose` đã khai báo `ASSIGNMENT_FILE`/`SUBMISSION_FILE`, `WorkspaceUsage.submissionBytes`, `usageBucket`, `registerCompletionEffect`, `registerLessonHook`, `registerPurposeGuard`, `member-access.ts`, `class-access-rules.ts`, `useVersionedAutosave`, `signalSync`, tab "Sắp có" Bài tập của lớp, ô "Bài tập" chừa sẵn trong tab Chương trình và Nhận xét, mục menu chưa có trang `navAssignments`/`navGrading`/`navResults`.

## 1. Mục tiêu và cổng hoàn thành

Cổng M05 theo ma trận SRS: **bài nộp, revision, trả và đối soát**. Khi hoàn thành M05, hệ thống phải chứng minh được:

1. Giáo viên soạn đề (nháp → công bố ngay/hẹn giờ), giao cả lớp hoặc từng học viên. Học viên chỉ thấy bài mình được giao; bài riêng không lộ tên hay số người được giao (AT-024).
2. Hạn nộp do máy chủ quyết định theo giờ database. Không hạn thì không bao giờ "quá hạn"; người mới vào lớp không tự nhận bài đã hết hạn; nộp muộn chỉ lần đầu khi được phép; thay bài trước hạn giữ bản mới nhất; tệp lỗi không làm mất bản đang hiệu lực; đổi yêu cầu đề tạo bản đề mới và bài nộp cũ giữ đúng bản đề lúc nộp (AT-025).
3. Chấm thủ công theo thang/chế độ của từng bài; chặn vượt thang; nháp chấm không tới học viên; điểm chính thức là kết quả đã trả mới nhất của lần nộp còn hiệu lực; lịch sử giữ đủ; không tự tính trung bình, không coi chưa nộp/chưa chấm là 0 (AT-026).
4. Tệp đề bài và bài nộp đi qua pipeline M04 (dự trữ quota → xác minh → `READY`), theo giới hạn S13-C; phục vụ qua route kiểm quyền mỗi yêu cầu.
5. Phần M05 của `AT-004` (cô lập), `AT-005` (workspace khóa), `AT-035`/`AT-036` (riêng tư, nội dung an toàn) có bằng chứng PASS.

Không mở production hay dữ liệu thật của học viên chưa thành niên chỉ vì M05 đạt; cổng production vẫn là E5 và `M01-A06`.

## 2. Phạm vi

### 2.1 Trong M05

- **Bài tập (ASSIGNMENT):**
  - bài tự luận; nộp văn bản, tệp, ghi âm/video ngắn, liên kết HTTPS, kết hợp các hình thức giáo viên cho phép; chấm thủ công;
  - mã `BT`/`BN`, loại bài, giao cả lớp hoặc từng học viên, liên kết buổi cùng lớp;
  - đề bài văn bản thuần (Q15), tệp đề bài là phiên bản tài liệu kho (ghim phiên bản), liên kết;
  - nháp, công bố ngay/hẹn giờ, hạn tùy chọn, nộp muộn, gia hạn cá nhân, đóng, thu hồi, nhân bản, sửa đề có lịch sử;
  - học viên soạn nháp tự lưu, nộp, thay trước hạn, nộp muộn, nộp lại theo yêu cầu;
  - nhắc hạn 24 giờ/1 giờ, thống kê, xuất CSV, audit, cấu hình Admin trong biên an toàn.
- **Chấm điểm (GRADING):**
  - chế độ Điểm số / Chỉ nhận xét / Đạt–Chưa đạt; thang mặc định 10, đổi theo bài;
  - chấm nháp, trả từng bài hoặc hàng loạt, nhận xét văn bản thuần, tệp chữa, ghi chú riêng;
  - sửa kết quả đã trả có lý do và lịch sử, học viên đề nghị xem lại (đối soát);
  - bảng điểm học viên × bài (không trọng số, không trung bình, không xếp hạng), đánh giá tổng kết thủ công, thống kê, xuất CSV.
- **Tích hợp:** tab **Bài tập** của lớp (hai chế độ Danh sách và Bảng điểm); ô "Bài tập" của buổi trong tab Chương trình và tab Nhận xét; tab "Bài tập/kết quả" ở hồ sơ học viên (M03); menu giáo viên **Bài tập**, **Chấm bài**; menu học viên **Bài tập**, **Kết quả**; tab **Bài tập**, **Kết quả** ở chi tiết lớp của học viên; hiệu ứng kết thúc lớp; thông báo web theo N22.

### 2.2 Lát cắt hẹp của milestone khác

| Lát cắt                                             | Có trong M05                                                                                 | Để lại                               |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------ |
| Chuyển lớp (`TRANSFER-007/008`)                     | Quy tắc quyền cho membership `TRANSFERRED` (giữ kết quả cũ, không nhận/nộp bài mới) sẵn sàng | Luồng chuyển — M06                   |
| Kết thúc lớp (`TRANSFER-013/015/016`)               | Hiệu ứng `m05.assignments`: đóng bài, hủy hẹn đăng; vẫn chấm/trả bài đã nộp; phạm vi xem lại | —                                    |
| Tùy chọn kênh thông báo (`NOTIFY-010`)              | Gửi web theo mặc định N22 (bài tập không có email)                                           | M08                                  |
| Xuất Excel (`ASSIGNMENT-026`, `GRADING-019`)        | CSV UTF-8 có BOM (mở được bằng Excel), không thêm thư viện (Q09)                             | Tệp `.xlsx` — khi có quyết định      |
| Bài tập của buổi (`JOURNAL-026–028`, AT-024 từ M04) | Bài tập buổi hiện trong tab Chương trình (Q03)                                               | Tab Tiến độ của lớp — ADR 0013 đợt 4 |

### 2.3 Ngoài M05

- Trắc nghiệm tự chấm, ngân hàng đề, chấm bằng AI, đánh giá phát âm tự động, chống đạo văn, chứng chỉ tự động (`ASSIGNMENT-001`, `GRADING-001`).
- Trọng số, điểm trung bình tự động, xếp hạng (`GRADING-013/015`).
- Bình luận qua lại giữa học viên và giáo viên ngoài đối soát; bài nhóm; học viên chấm chéo.
- Quét virus (giữ quyết định ADR 0007, áp dụng cho bài nộp — quy tắc lưu trữ mục 7).
- Seed tài khoản/dữ liệu.

## 3. Các quyết định thiết kế M05

| Mã      | Quyết định                                                                                                                                                                                                                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M05-D01 | Hai module backend mới: `assignments` (đề, đối tượng giao, hạn, bài nộp, nộp lại) và `grading` (chấm, trả, sửa, đối soát, bảng điểm, tổng kết), cùng `m05/shared`. Gọi nhau và gọi M04 qua hàm service trong cùng transaction, không HTTP nội bộ. Route dưới `/api/m05`.                                |
| M05-D02 | Mô hình dữ liệu theo thiết kế DB 4.7, đổi hai chỗ: **không tạo `JournalAssignment`** (bài tập hiện trong tab Chương trình theo buổi — Q03) và **ghi chú riêng gắn với lần nộp** thay vì từng bản chấm (mục 5.4). Thêm `AssignmentDueChange` để có lịch sử đổi hạn (`ASSIGNMENT-013`).                   |
| M05-D03 | **Đề có bản (revision) bất biến**: `Assignment` giữ `draftRevisionId`/`currentRevisionId`; bản đã công bố không sửa được (trigger). Sửa đề sau khi công bố tạo bản mới, giáo viên chọn **Sửa lỗi nhỏ** hay **Đổi yêu cầu** (`ASSIGNMENT-020`). Lần nộp ghim bản đề lúc nộp.                             |
| M05-D04 | **Đối tượng giao được ghi thành hàng** (`AssignmentTarget` theo membership). Công bố bài cả lớp tạo target cho mọi membership `ACTIVE`; người vào lớp hoặc quay lại sau đó nhận bài qua **membership hook** mới (F-01), chỉ khi bài còn mở và chưa hết hạn (`ASSIGNMENT-014/015`, `STUDENT-019`, R-10). |
| M05-D05 | **Hạn hiệu lực** = hạn của yêu cầu nộp lại đang mở ?? hạn cá nhân ?? hạn chung; `null` = không hạn. Mọi so sánh dùng `dbNow(tx)`. Không lưu cờ "quá hạn"; trạng thái tính lúc đọc.                                                                                                                      |
| M05-D06 | **Bài nộp có nhiều lần nộp** (`SubmissionAttempt`): `DRAFT → SUBMITTED`; thay trước hạn → bản cũ `SUPERSEDED`; yêu cầu nộp lại → bản cũ `RETAINED` (giữ cùng kết quả). Nộp = một transaction khóa `Submission FOR UPDATE`, chỉ đổi con trỏ khi mọi tệp `READY` (R-09).                                  |
| M05-D07 | **Học viên tải tệp bài nộp qua pipeline M04** (mục đích `SUBMISSION_FILE`): mở thêm đường tải lên trong ngữ cảnh học viên, quota tính vào workspace của giáo viên (nhóm `submissionBytes`). Tệp dùng chung giữa các lần nộp bằng tham chiếu, không sao chép.                                            |
| M05-D08 | **Tệp đề bài là phiên bản tài liệu kho** (`AssignmentAttachment.versionId`, ghim phiên bản). Tải lên trong trình soạn đề sẽ lưu vào thư mục kho tự tạo "Tệp bài tập" (Q02). Quyền đọc của học viên đi qua **grant đề bài**, độc lập với chia sẻ lớp (`DOCUMENT-045`, R-07).                             |
| M05-D09 | **Kết quả là các bản chấm** (`GradeRevision`) gắn với lần nộp: `DRAFT → RETURNED`, bản đã trả bất biến; sửa kết quả = bản mới có lý do. **Điểm chính thức** = bản `RETURNED` mới nhất của lần nộp còn hiệu lực hoặc được giữ, theo thứ tự lần nộp rồi số bản; không bao giờ là nháp.                    |
| M05-D10 | Điểm lưu `Decimal(7,2)`, `0 ≤ score ≤ maxScore`, `0 < maxScore ≤ 1.000`. Chế độ và thang ghim trong bản đề; chỉ đổi được khi bài chưa có bản chấm nào (`GRADE_CONFIG_LOCKED`).                                                                                                                          |
| M05-D11 | Học viên **không đọc bảng M05**; mọi đọc qua hàm projection SQL (`member_assignments`, `member_assignment_detail`, `member_submission`, `member_results`) và `member_can_read_object` mở rộng. Ghi chú riêng không bao giờ vào DTO học viên.                                                            |
| M05-D12 | Đề bài, nhận xét và bài làm văn bản đều là **văn bản thuần** (giữ xuống dòng, đủ chữ Trung), không HTML, không rich text, không ảnh chèn (Q06, Q07, Q15). Khác `ASSIGNMENT-005`/`GRADING-006` của SRS về định dạng: đề cần trình bày đẹp thì đính kèm Word, PDF hoặc ảnh.                               |
| M05-D13 | Không thêm dependency. Ghi âm trên trình duyệt (Q05) dùng `MediaRecorder` có sẵn; xuất bảng dùng CSV.                                                                                                                                                                                                   |
| M05-D14 | **Mỗi việc một nơi** (theo ADR 0013): soạn đề chỉ ở trình soạn đề; chấm chỉ ở màn chấm; bảng điểm chỉ ở chế độ Bảng điểm của tab Bài tập. Nơi khác (Chương trình, Nhận xét, Lịch dạy, hồ sơ học viên, trang chủ) chỉ liệt kê và dẫn tới, qua hàm link chung `features/m05/shared/links.ts`.             |
| M05-D15 | Quyền ghi theo trạng thái lớp lấy từ `backend/domain/src/class-access-rules.ts`: thêm `assignments` (`ACTIVE`) và `grading` (`ACTIVE`, `COMPLETED`). Service và giao diện hỏi cùng hàm `classAllows`.                                                                                                   |

## 4. Kiến trúc module

```mermaid
flowchart LR
  UI[UI giáo viên / học viên] --> API[Route handler /api/m05]
  API --> AS[assignments]
  API --> GR[grading]
  GR --> AS
  AS --> ST[m04 storage]
  AS --> LIB[m04 library: grant đề bài]
  GR --> ST
  AS --> M03[m03: Lesson, membership]
  AS --> M02[m02: Classroom, completion, membership hook]
  AS --> DB[(PostgreSQL + RLS)]
  GR --> DB
  AS --> OUT[outbox]
  GR --> OUT
  OUT --> W[worker pg-boss]
  W --> AS
  W --> NOTI[Notification web]
```

### 4.1 Thư mục dự kiến

```text
backend/domain/src/m05.ts                   # enum, giới hạn S13-C, Zod lệnh, mã lỗi, M05_EVENTS, cấu hình
backend/domain/src/m05-deadline.ts          # hàm thuần: hạn hiệu lực, được nộp không, muộn không (dùng chung UI/test)
backend/domain/src/m05-grade.ts             # kiểm điểm theo chế độ/thang, chọn điểm chính thức
backend/services/src/m05/shared/            # context, errors, events, settings, codes, projection, membership hook
backend/services/src/m05/assignments/       # drafts, publish, targets, deadlines, submissions, resubmit, lifecycle, stats, export
backend/services/src/m05/grading/           # grades, return, corrections, disputes, gradebook, final-evaluation, export
backend/services/src/m05/worker/            # jobs (hẹn đăng, nhắc hạn), dispatch thông báo
frontend/src/app/api/m05/**                 # route mỏng
frontend/src/features/m05/{assignments,submissions,grading,student,shared}/
```

## 5. Mô hình dữ liệu

Mọi bảng mới có `workspaceId` + khóa ghép `(workspaceId, id)`, FK cùng tenant, `createdAt`/`updatedAt` do server ghi, `version` cho bảng sửa được. Quan hệ chéo cùng tenant nhưng phải cùng lớp (target–membership, attempt–revision, bài–buổi) kiểm thêm bằng trigger (DB-15).

### 5.1 Enum mới

| Enum                   | Giá trị                                                                                                     |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| `AssignmentKind`       | `VOCABULARY`, `GRAMMAR`, `LISTENING`, `SPEAKING`, `READING`, `WRITING`, `MIXED`, `OTHER` (`ASSIGNMENT-003`) |
| `AssignmentScope`      | `CLASS`, `INDIVIDUAL`                                                                                       |
| `AssignmentStatus`     | `DRAFT`, `PUBLISHED`, `CLOSED`, `WITHDRAWN` (`ASSIGNMENT-029`)                                              |
| `AssignmentChangeKind` | `INITIAL`, `MINOR`, `MAJOR`                                                                                 |
| `SubmissionForm`       | `TEXT`, `FILE`, `LINK` (ghi âm/video là `FILE` thuộc nhóm audio/video)                                      |
| `TargetSource`         | `PUBLISH`, `INDIVIDUAL`, `JOINED`, `RETURNED`                                                               |
| `AttemptStatus`        | `DRAFT`, `SUBMITTED`, `SUPERSEDED`, `RETAINED`                                                              |
| `ResubmitStatus`       | `OPEN`, `FULFILLED`, `CANCELLED`                                                                            |
| `GradeMode`            | `NUMERIC`, `FEEDBACK_ONLY`, `PASS_FAIL` (`GRADING-003`)                                                     |
| `GradeStatus`          | `DRAFT`, `RETURNED`                                                                                         |
| `GradeDisputeStatus`   | `PENDING`, `KEPT`, `CORRECTED`, `WITHDRAWN`                                                                 |
| `MediaPurpose` thêm    | `GRADE_FILE` (tệp chữa của giáo viên). `SUBMISSION_FILE` đã có, nay mở API.                                 |

`GradeDisputeStatus` đặt tên riêng vì M03 đã có enum `DisputeStatus` với giá trị khác.

`ASSIGNMENT_FILE` đã khai báo ở M04 **không dùng** (tệp đề bài là phiên bản kho, M05-D08); giữ giá trị enum để không phá migration.

### 5.2 Đề bài

| Thực thể               | Trường chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Bất biến                                                                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Assignment`           | `classId`, `lessonId?`, `code` (`BT001`, series workspace), `kind`, `scope`, `status`, `draftRevisionId?`, `currentRevisionId?`, `allowedForms` (mảng `SubmissionForm`, ≥1), `dueAt?`, `allowLate`, `draftMembershipIds` (học viên đã chọn khi soạn bài riêng), `searchText`, `scheduledPublishAt?`, `scheduledById?`, `notifyOnPublish`, `publishedAt?`, `closedAt?`, `closeReason?` (`MANUAL`/`CLASS_COMPLETED`), `withdrawnAt?`, `withdrawReason?` (≤1.000), `createdById`, `version` | Unique `(workspaceId, code)`; `lessonId` thuộc cùng lớp (trigger); con trỏ thuộc chính bài (trigger); `dueAt > publishedAt` khi công bố.               |
| `AssignmentRevision`   | `assignmentId`, `number`, `title` (≤150), `body` (văn bản thuần, ≤30.000 ký tự, `ASSIGNMENT-005`), `links` (JSON ≤10 mục `{url https, label ≤200}`), `gradeMode`, `maxScore Decimal?`, `changeKind`, `changeNote?` (≤1.000), `publishedAt?`, `publishedById?`, `createdById`, `version`                                                                                                                                                                                                  | Unique `(assignmentId, number)`; `NUMERIC` ⇒ `maxScore` có, khác thì `maxScore` rỗng; khi `publishedAt` khác null mọi cột nội dung bất biến (trigger). |
| `AssignmentAttachment` | `revisionId`, `versionId` (`DocumentVersion`), `caption?` (≤200), `position`                                                                                                                                                                                                                                                                                                                                                                                                             | Unique `(revisionId, versionId)`; ≤10 tệp/bản, mỗi tệp ≤100 MB, tổng ≤300 MB (S13-C, kiểm lúc gắn và lúc công bố).                                     |
| `AssignmentDueChange`  | `assignmentId`, `targetId?`, `resubmitRequestId?`, `kind` (`CLASS`/`INDIVIDUAL`/`RESUBMIT`), `fromDueAt?`, `toDueAt?`, `reason?` (≤1.000), `actorId`, `createdAt`                                                                                                                                                                                                                                                                                                                        | Chỉ ghi thêm.                                                                                                                                          |

### 5.3 Đối tượng giao và bài nộp

| Thực thể            | Trường chính                                                                                                                                                                 | Bất biến                                                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AssignmentTarget`  | `assignmentId`, `membershipId`, `source`, `assignedAt`, `individualDueAt?`, `revokedAt?`, `revokeReason?`, `version`                                                         | Unique `(assignmentId, membershipId)`; membership cùng lớp với bài (trigger). Bài `INDIVIDUAL` chỉ có target `INDIVIDUAL`.                              |
| `Submission`        | `targetId` (unique), `code` (`BN001`, series workspace), `draftAttemptId?`, `currentAttemptId?`, `replacementCount`, `version`                                               | Unique `(workspaceId, code)`; con trỏ thuộc chính bài nộp; `currentAttemptId` trỏ lần `SUBMITTED`, hoặc lần `RETAINED` trong lúc chờ nộp lại (mục 8.6). |
| `SubmissionAttempt` | `submissionId`, `number`, `revisionId` (bản đề), `state`, `text?` (≤20.000 ký tự, văn bản thuần), `links` (JSON ≤5), `submittedAt?`, `late`, `resubmitRequestId?`, `version` | Unique `(submissionId, number)`; `revisionId` thuộc đúng bài (trigger); khi rời `DRAFT` nội dung bất biến (trigger).                                    |
| `SubmissionFile`    | `attemptId`, `assetId` (`MediaAsset` `SUBMISSION_FILE`), `position`                                                                                                          | Unique `(attemptId, assetId)`; ≤5 tệp/lần, ≤50 MB/tệp, tổng ≤150 MB (S13-C). Một tệp có thể thuộc nhiều lần nộp của cùng bài nộp.                       |
| `ResubmitRequest`   | `targetId`, `previousAttemptId`, `dueAt?`, `reason` (≤1.000), `status`, `createdById`, `resolvedAt?` (lần nộp trả lời trỏ ngược bằng `SubmissionAttempt.resubmitRequestId`)  | Tối đa một yêu cầu `OPEN` mỗi target (partial unique).                                                                                                  |

### 5.4 Kết quả

| Thực thể           | Trường chính                                                                                                                                                                                      | Bất biến                                                                                                                                                                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GradeRevision`    | `attemptId`, `number`, `state`, `mode`, `score Decimal(7,2)?`, `maxScore?`, `passed?`, `feedback` (văn bản thuần, ≤10.000 ký tự)?, `changeReason?` (≤1.000), `graderId`, `returnedAt?`, `version` | DB-16: `NUMERIC` ⇒ `0 ≤ score ≤ maxScore`, `passed` rỗng; `PASS_FAIL` ⇒ `passed` có, `score` rỗng; `FEEDBACK_ONLY` ⇒ cả hai rỗng, `feedback` bắt buộc; `RETURNED` ⇒ `returnedAt` có và bất biến (trigger); tối đa một `DRAFT` mỗi lần nộp (partial unique); bản sửa (`number > 1`) bắt buộc `changeReason`. |
| `GradeAttachment`  | `gradeRevisionId`, `assetId` (`GRADE_FILE`), `position`                                                                                                                                           | ≤5 tệp/bản, ≤50 MB/tệp (Q08); sao chép tham chiếu sang bản sửa.                                                                                                                                                                                                                                             |
| `GradePrivateNote` | `attemptId` (unique), `body` (≤5.000), `version`                                                                                                                                                  | Bảng riêng, policy chỉ giáo viên.                                                                                                                                                                                                                                                                           |
| `GradeDispute`     | `gradeRevisionId`, `requestedById`, `body` (≤2.000), `status`, `response?` (≤2.000), `resolvedById?`, `resolvedAt?`, `resultingRevisionId?`                                                       | Tối đa một `PENDING` mỗi bản chấm; chỉ tạo trong thời hạn đối soát (Q10).                                                                                                                                                                                                                                   |
| `FinalEvaluation`  | `membershipId`, `number`, `state`, `score?`, `maxScore?`, `passed?`, `comment?` (≤5.000), `changeReason?`, `graderId`, `returnedAt?`, `version`                                                   | Như `GradeRevision` (không bắt buộc chế độ; mọi trường tùy chọn nhưng phải có ít nhất một); không tự tính từ điểm bài (`GRADING-014`).                                                                                                                                                                      |

### 5.5 Cấu hình mới trong registry Admin

Giới hạn tệp/nội dung lấy S13-C làm **trần**; Admin chỉ hạ (`ASSIGNMENT-028`, `GRADING-022`). Giá trị đánh dấu † là số an toàn do thiết kế đề xuất theo R-21 (SRS chưa chốt), đã được chủ dự án duyệt ngày 12/12/2026 (Q08, Q10, Q11 và cả bảng). Nhịp tự lưu không phải cấu hình: dùng hằng số chung ở `frontend/src/lib/autosave/timing.ts`.

| Khóa                             | Mặc định    | Biên           |
| -------------------------------- | ----------- | -------------- |
| `assignment.max_files`           | 10          | 1–10           |
| `assignment.max_file_bytes`      | 100.000.000 | 1 MB–100 MB    |
| `assignment.max_total_bytes`     | 300.000.000 | 10 MB–300 MB   |
| `assignment.max_links`           | 10          | 0–10           |
| `assignment.max_body_chars`      | 30.000      | 1.000–30.000   |
| `submission.max_files`           | 5           | 1–5            |
| `submission.max_file_bytes`      | 50.000.000  | 1 MB–50 MB     |
| `submission.max_total_bytes`     | 150.000.000 | 10 MB–150 MB   |
| `submission.max_links`           | 5           | 0–5            |
| `submission.max_text_chars`      | 20.000      | 1.000–20.000   |
| `submission.max_replacements` †  | 20          | 5–50           |
| `assignment.reminders_enabled`   | true        | true/false     |
| `grading.max_score_limit` †      | 1.000       | 10–1.000       |
| `grading.feedback_max_chars` †   | 10.000      | 1.000–10.000   |
| `grading.attachment_max_files` † | 5           | 0–5            |
| `grading.attachment_max_bytes` † | 50.000.000  | 1 MB–50 MB     |
| `grading.dispute_window_days` †  | 7           | 0–30 (0 = tắt) |

## 6. Ràng buộc database và RLS

### 6.1 Constraint/index bắt buộc trong migration SQL

- `Assignment`: index `(workspaceId, classId, status, dueAt)`, `(workspaceId, lessonId)`, `(status, scheduledPublishAt)`; trigger con trỏ bản đề thuộc chính bài, `lessonId` cùng lớp; trigger chặn đổi `classId`.
- `AssignmentRevision`: CHECK chế độ/thang; trigger bất biến khi đã công bố.
- `AssignmentTarget`: unique `(assignmentId, membershipId)`; index `(workspaceId, membershipId, revokedAt)`; trigger membership cùng lớp.
- `Submission`: unique `targetId`; trigger con trỏ thuộc chính bài nộp, `currentAttemptId` ở trạng thái `SUBMITTED` hoặc `RETAINED`.
- `SubmissionAttempt`: trigger `revisionId` thuộc bài của target, bất biến khi rời `DRAFT`; chuyển trạng thái chỉ theo `DRAFT→SUBMITTED→{SUPERSEDED|RETAINED}`.
- `ResubmitRequest`: partial unique `(targetId) WHERE status = 'OPEN'`.
- `GradeRevision`: CHECK DB-16; partial unique `(attemptId) WHERE state = 'DRAFT'`; trigger bất biến khi `RETURNED`.
- `GradeDispute`: partial unique `(gradeRevisionId) WHERE status = 'PENDING'`.
- `MediaAsset`: `SUBMISSION_FILE`/`GRADE_FILE` thêm vào CHECK mục đích được mở của M04.

### 6.2 Ngữ cảnh truy cập

Dùng lại `teacherTransaction`, `studentTransaction`/`memberTransaction`, `systemTransaction`. Không thêm role. Lệnh ghi của học viên (lưu nháp, nộp, tải tệp, đối soát) chạy trong `studentTransaction` qua hàm `SECURITY DEFINER` có kiểm membership từ `app.membership_id` (như báo vắng M03), không mở quyền ghi bảng cho role học viên.

### 6.3 Chính sách RLS

| Bảng                                                                                                  | Teacher (owner)                                         | Student/MEMBER                             | SYSTEM (worker)                             | Admin |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------ | ------------------------------------------- | ----- |
| `Assignment`, `AssignmentRevision`, `AssignmentAttachment`, `AssignmentDueChange`, `AssignmentTarget` | Đọc/ghi                                                 | Không (projection)                         | Đọc; `Assignment` cập nhật khi đăng hẹn giờ | Không |
| `Submission`, `SubmissionAttempt`, `SubmissionFile`, `ResubmitRequest`                                | Đọc (không ghi nội dung bài làm); ghi `ResubmitRequest` | Không đọc bảng; ghi qua hàm `m05_member_*` | Đọc (nhắc hạn)                              | Không |
| `GradeRevision`, `GradeAttachment`, `FinalEvaluation`                                                 | Đọc/ghi                                                 | Không (projection, chỉ `RETURNED`)         | Không                                       | Không |
| `GradePrivateNote`                                                                                    | Đọc/ghi (policy `_teacher`)                             | Không bao giờ                              | Không                                       | Không |
| `GradeDispute`                                                                                        | Đọc; ghi phần trả lời                                   | Tạo/rút qua hàm `m05_member_dispute`       | Không                                       | Không |

Hàm projection (`SECURITY DEFINER`, `search_path` cố định, EXECUTE chỉ cho role ứng dụng; nhận `membershipId` từ ngữ cảnh, không nhận ID người dùng từ client):

- `member_assignments(membershipId)`: bài có target chưa thu hồi của membership, đọc được theo mục 8.14; cột whitelist (mã, tiêu đề bản hiện hành, loại, hạn hiệu lực, cho nộp muộn, trạng thái của mình). Không trả số người được giao.
- `member_assignment_detail(membershipId, assignmentId)`: bản đề hiện hành (hoặc bản ghim của các lần nộp), liên kết, tệp đề bài.
- `member_submission(membershipId, assignmentId)`: bài nộp của chính mình (nháp, các lần nộp, yêu cầu nộp lại).
- `member_results(membershipId)`: bản chấm `RETURNED` và điểm chính thức theo bài, đánh giá tổng kết `RETURNED`.
- `member_can_read_object(assetId, membershipId)` (mở rộng hàm M04): thêm tệp đề bài qua grant đề bài, tệp bài nộp của chính mình, tệp chữa của bản chấm `RETURNED` của chính mình.

## 7. State machine

### 7.1 Bài tập

```text
(tạo) ──► DRAFT ──công bố──► PUBLISHED ──đóng──► CLOSED ──mở lại (lớp ACTIVE)──► PUBLISHED
            │  ▲                 │ sửa đề → bản mới (MINOR/MAJOR)
            │  └─hủy hẹn─────── │ thu hồi (lý do) ──► WITHDRAWN (kết thúc)
            └─hẹn giờ ──job──► PUBLISHED | giữ DRAFT + báo lỗi
DRAFT / PUBLISHED / CLOSED / WITHDRAWN ──chuyển vào Thùng rác──► ẩn ──xóa vĩnh viễn──► đã xóa
Kết thúc lớp: PUBLISHED ──► CLOSED (CLASS_COMPLETED); DRAFT hẹn giờ ──► hủy hẹn
```

"Hẹn giờ" chỉ là kế hoạch, không cấp quyền trước lúc đăng (`ASSIGNMENT-029`). "Không hạn" khác "đã đóng" (R-10).

### 7.2 Lần nộp

```text
DRAFT ──nộp──► SUBMITTED ──thay trước hạn──► SUPERSEDED
                   │
                   └──giáo viên yêu cầu nộp lại──► RETAINED (giữ cùng kết quả)
```

Mỗi `Submission` có tối đa một `DRAFT` và một `currentAttemptId`. Lần nộp đầu muộn: `late = true`.

### 7.3 Kết quả

```text
(chấm) ──► DRAFT ──trả──► RETURNED (bất biến)
                              └─sửa (lý do) ──► DRAFT mới ──trả──► RETURNED (bản sau thay bản trước)
```

## 8. Thuật toán và giao dịch chính

### 8.1 Soạn đề (`ASSIGNMENT-002–008`, `021`)

- **Tạo:** từ tab Bài tập của lớp, từ buổi (đặt sẵn `lessonId`) hoặc menu Bài tập. Lớp `ACTIVE`, workspace `ACTIVE`. Mã `BT` theo workspace, không tái dùng. Tạo `Assignment(DRAFT)` + `AssignmentRevision #1 (INITIAL)`.
- **Tự lưu nháp đề:** `useVersionedAutosave` (nhịp chung, bản sao trên máy theo tài khoản, hộp chọn bản khi xung đột) + `expectedVersion`; lệch phiên bản trả `409 ASSIGNMENT_DRAFT_STALE`. Bản sửa của bài đã công bố gửi kèm `draftToken` (máy chủ sinh từ bản hiện hành và bản sửa) vì số phiên bản bắt đầu lại với mỗi bản sửa; chuyển bài nháp vào Thùng rác cũng kiểm `expectedVersion` (Audit 06). Nội dung là văn bản thuần, kiểm độ dài bằng Zod. Liên kết chỉ `https://`, ≤2.048 ký tự.
- **Tệp đề bài:** chọn từ kho (`DocumentPicker`) hoặc tải lên (lưu vào thư mục kho "Tệp bài tập", Q02). Gắn phiên bản (ghim). Kiểm ≤10 tệp, ≤100 MB/tệp (giới hạn thấp nhất giữa nhóm định dạng và S13-C, ví dụ video đề bài ≤100 MB), tổng ≤300 MB → `ASSIGNMENT_FILE_LIMIT` kèm giới hạn đang áp.
- **Đối tượng:** `CLASS` hoặc `INDIVIDUAL` (chọn từ học viên `ACTIVE` của lớp; `PAUSED` hiện mờ kèm lý do "Đang tạm nghỉ — không nhận bài mới", `ASSIGNMENT-015`).
- **Hình thức nộp** (`allowedForms`), **hạn** (tùy chọn, theo múi giờ lớp), **cho nộp muộn**, **chế độ chấm và thang** (mặc định `NUMERIC`/10).
- **Nhân bản** (`ASSIGNMENT-021`): tạo bài mới `DRAFT` mã mới, sao chép bản đề hiện hành (nội dung, liên kết, tham chiếu phiên bản tệp còn `READY` và chưa vào thùng rác), cấu hình chấm; **không** sao chép đối tượng, hạn cá nhân, bài nộp, điểm. Có thể nhân bản sang lớp khác cùng workspace; quyền tệp kiểm lại khi công bố.

### 8.2 Công bố và hẹn giờ (`ASSIGNMENT-008/010`)

**Công bố** (một transaction, khóa Workspace → `Classroom FOR SHARE` → `Assignment FOR UPDATE`):

1. Điều kiện (lỗi `ASSIGNMENT_NOT_PUBLISHABLE` kèm danh sách lý do): workspace và lớp `ACTIVE`; có tiêu đề và nội dung hoặc tệp; ≥1 hình thức nộp; tệp đề bài `READY` (`OBJECT_NOT_READY`) và trong giới hạn; `dueAt` (nếu có) > `dbNow`; `INDIVIDUAL` có ≥1 học viên `ACTIVE`; `NUMERIC` có thang hợp lệ.
2. Ghi bản đề được chọn vào `currentRevisionId`, đặt `publishedAt` và chuyển sang `PUBLISHED`. Nếu giao bản đã hẹn và bản đang soạn đã đổi đề, giữ bản đang soạn trong `draftRevisionId`.
3. Tạo target: `CLASS` → mọi membership `ACTIVE` của lớp (`source = PUBLISH`); `INDIVIDUAL` → danh sách đã chọn, kiểm lại `ACTIVE`.
4. Outbox `m05.assignment.published` (ID + danh sách target, không nội dung), audit.

**Hẹn giờ ([ADR 0016](../adr/0016-m05-hen-giao-ban-da-chot.md)):** giờ giao phải sau giờ database. Xác nhận chốt nội dung, cấu hình, phiên bản tệp và danh sách đã chọn của bài riêng. Lưu nháp sau đó không đổi lịch. Cập nhật lịch thay bản cũ trong cùng transaction. Công bố ngay hỏi giao bản đã hẹn hay bản đang soạn. Giao bản đã hẹn thì giữ phần đề mới thành nháp sửa đề và giữ cấu hình mới để xử lý riêng.

**Worker:** quét lịch chờ từng trang theo giờ và ID. Mỗi lịch có một transaction với `SYSTEM` gắn workspace, kiểm đúng lịch, lớp, hạn, đối tượng, buổi và tệp trước khi gọi đường công bố chung. Bài cả lớp lấy người đang học lúc giao; bài riêng lọc danh sách đã chốt. Lỗi nghiệp vụ dừng lịch, giữ nháp và báo giáo viên. Lỗi tạm thời thử lại hữu hạn theo chính sách ADR 0015. Workspace `LOCKED` giữ lịch và bỏ qua lượt. Học viên chỉ đọc được bài sau khi có quyền từ lượt giao.

### 8.3 Người vào lớp sau, tạm nghỉ, quay lại (`ASSIGNMENT-014–016`, `STUDENT-019`, R-10)

Nền thêm **membership hook** (F-01): `registerMembershipHook({ key, onActivated(ctx) })`, được gọi trong transaction ở mọi nơi membership chuyển sang `ACTIVE`: nhận lời mời/duyệt đơn (M02 `acceptance`), giáo viên cấp tài khoản/thêm thẳng (ADR 0009), quay lại sau tạm nghỉ (M03 `RETURN`), mở lại lớp (M02 `reopen`, chỉ người được chọn). M05 đăng ký `m05.targets`:

- Với mọi bài `CLASS` của lớp đang `PUBLISHED`, chưa có target cho membership này: tạo target (`JOINED` hoặc `RETURNED`) **chỉ khi** `dueAt IS NULL OR dueAt > dbNow`. Bài đã hết hạn không tự giao, kể cả khi cho nộp muộn; giáo viên giao riêng nếu cần làm bù.
- Target đã có từ trước (bài cá nhân hoặc bài cả lớp trước khi nghỉ) giữ nguyên; **không tự gia hạn**.
- `PAUSED`: không tạo target mới; target hiện có vẫn đọc được nhưng không nộp được (`MEMBER_NOT_ACTIVE`).
- `TRANSFERRED`/`WITHDRAWN`: không nhận, không nộp; vẫn đọc bài nộp và kết quả đã trả của mình (`ASSIGNMENT-016`, `GRADING-017`).
- Sửa lịch sử membership của M03 (`applyMembershipHistory`) **không** chạy hook (không tự giao/thu hồi bài khi sửa sai lịch sử); giáo viên thấy cảnh báo trong bước xem trước.

### 8.4 Hạn, nộp muộn, gia hạn (`ASSIGNMENT-011–013`, `027`)

Hàm thuần `m05-deadline.ts` (dùng chung service, projection SQL tương đương và UI):

```text
openResubmit   = ResubmitRequest OPEN của target (nếu có)
effectiveDue   = openResubmit ? openResubmit.dueAt : (target.individualDueAt ?? assignment.dueAt)
canSubmit(now) khi đủ:
  workspace ACTIVE, lớp ACTIVE, assignment PUBLISHED, membership ACTIVE, target chưa thu hồi, và
  (effectiveDue IS NULL OR now ≤ effectiveDue                           → nộp/thay, late = false
   OR (assignment.allowLate AND chưa từng có lần SUBMITTED trong lượt này) → nộp lần đầu, late = true)
  "lượt" = cả bài khi không có yêu cầu nộp lại; = yêu cầu nộp lại khi đang mở.
isOverdue(now) = effectiveDue IS NOT NULL AND now > effectiveDue AND chưa có lần SUBMITTED trong lượt
```

- **Đổi hạn chung:** ghi `AssignmentDueChange(CLASS)`, outbox `m05.assignment.due-changed` (thông báo target chưa nộp), cập nhật lịch nhắc (mục 8.13). Rút ngắn hạn xuống trước `dbNow` bị chặn; muốn dừng nhận bài thì dùng **Đóng**.
- **Gia hạn cá nhân** (`ASSIGNMENT-013`): đặt `individualDueAt` (có thể sớm hoặc muộn hơn hạn chung), lý do tùy chọn, ghi `AssignmentDueChange(INDIVIDUAL)`, thông báo riêng người đó. Không đổi hạn chung hay người khác. Gia hạn cho người đã nộp cho phép họ thay bài tới hạn mới (`ASSIGNMENT-018`).

### 8.5 Học viên soạn và nộp (`ASSIGNMENT-007/009/017/027`, `STORAGE-006`)

- **Nháp:** lần đầu mở bài tạo `Submission` (mã `BN`) + `SubmissionAttempt(DRAFT)` ghim bản đề hiện hành. Tự lưu văn bản/liên kết bằng `useVersionedAutosave` (`expectedVersion`, `409 SUBMISSION_DRAFT_STALE`). Nháp không phải lần nộp; giáo viên **không** thấy nháp (`ASSIGNMENT-009`).
- **Tải tệp:** `POST /api/m05/me/uploads` (mục đích `SUBMISSION_FILE`) chạy pipeline M04 với ngữ cảnh học viên: guard kiểm `canSubmit` (không tính nhánh muộn khi chỉ tải nháp), số tệp ≤5 trên nháp, byte ≤ min(nhóm định dạng, 50 MB, cấu hình), tổng ≤150 MB, dự trữ quota workspace. Hết quota → `QUOTA_EXCEEDED` với câu cho học viên "Lớp tạm hết chỗ lưu tệp, hãy báo giáo viên"; giáo viên nhận cảnh báo quota như M04. Tệp bị từ chối hiện lý do dễ hiểu ngay trên khay tải lên.
- **Nộp** (một transaction, khóa `Submission FOR UPDATE`):
  1. Kiểm `canSubmit(dbNow)` → nếu không: `SUBMISSION_CLOSED` (kèm lý do: hết hạn, đã đóng, đang tạm nghỉ…).
  2. Nội dung theo `allowedForms`, có ít nhất một thứ; văn bản ≤20.000; liên kết ≤5 `https`; tệp ≤5, tổng ≤150 MB; mọi tệp `READY` (`OBJECT_NOT_READY` — tệp đang kiểm tra thì nút Nộp chờ).
  3. Nếu đã có `currentAttemptId` (thay bài): chỉ được khi không phải nhánh muộn, `replacementCount < submission.max_replacements`, và **lần hiện hành chưa có bản chấm `RETURNED`** (Q04; đã có kết quả thì cần yêu cầu nộp lại). Bản cũ → `SUPERSEDED`.
  4. Nháp → `SUBMITTED`, `submittedAt = dbNow`, `late`, `revisionId` = bản đề hiện hành lúc nộp, gắn `resubmitRequestId` nếu đang có yêu cầu (yêu cầu → `FULFILLED`). Đổi `currentAttemptId`, xóa `draftAttemptId`.
  5. Outbox `m05.submission.submitted` (gộp thông báo cho giáo viên theo bài + 10 phút), audit.
- **Tệp bị bỏ** (R-09, `STORAGE-040`): tệp chỉ thuộc lần `SUPERSEDED` hoặc nháp bị bỏ, không thuộc lần nào khác và không có bản chấm tham chiếu → `ORPHANED` sau khi transaction nộp commit, xóa sau 7 ngày theo dọn M04. Không xóa trước khi bản mới đã `SUBMITTED`.
- **Idempotency:** `Idempotency-Key` cho lệnh nộp; gửi lại trả kết quả cũ.

### 8.6 Yêu cầu nộp lại (`ASSIGNMENT-019`, `STORAGE-041`, `GRADING-010`)

- Giáo viên chọn bài nộp hiện hành của một học viên → **Yêu cầu nộp lại**: lý do bắt buộc, hạn riêng tùy chọn (`dueAt > dbNow`). Transaction: lần hiện hành → `RETAINED`, `currentAttemptId` giữ trỏ lần đó cho tới khi có lần mới (để điểm chính thức không mất), tạo `ResubmitRequest(OPEN)`, `AssignmentDueChange(RESUBMIT)`, outbox `m05.submission.resubmit-requested`.
- Học viên nộp lần mới theo mục 8.5; lần mới quota tính riêng (tệp mới), tệp dùng lại tính một lần.
- Hủy yêu cầu (chưa nộp): `CANCELLED`, lần `RETAINED` vẫn là lần hiện hành.
- Không ảnh hưởng hạn chung hay người khác.

### 8.7 Sửa đề sau khi công bố (`ASSIGNMENT-020`)

- Lần sửa đầu tạo bản nháp mới từ bản hiện hành. Khi lưu bản sửa, giáo viên chọn:
  - **Sửa lỗi nhỏ** (`MINOR`, ví dụ chính tả): không đổi yêu cầu; không thông báo; học viên đã nộp không bị đánh dấu.
  - **Đổi yêu cầu** (`MAJOR`): bắt buộc ghi chú thay đổi; bước xem trước hiện số học viên đã nộp theo bản cũ và hỏi hạn (giữ hạn / đặt hạn mới cho cả lớp / gia hạn riêng người đã nộp). Thông báo mọi target; bài nộp cũ giữ nguyên và vẫn ghim bản đề cũ; học viên đã nộp thấy "Đề đã đổi sau khi bạn nộp" kèm so sánh, tự quyết thay bài nếu còn hạn.
- Đổi chế độ/thang chỉ khi chưa có bản chấm nào (`GRADE_CONFIG_LOCKED`).
- Cả hai loại đều tạo bản mới bất biến và audit; lịch sử bản đề xem được ở trang bài.

### 8.8 Đóng, mở lại, thu hồi, xóa (`ASSIGNMENT-022/023`)

- **Đóng:** dừng mọi lần nộp mới (kể cả muộn, gia hạn, yêu cầu nộp lại đang mở → giữ `OPEN` nhưng không nộp được). Vẫn chấm/trả. Nháp của học viên giữ nguyên.
- **Mở lại** (lớp `ACTIVE`): `CLOSED → PUBLISHED`, bắt buộc hạn mới hoặc không hạn; không tạo target cho người vào lớp trong lúc đóng (giáo viên giao riêng nếu cần). Không mở lại bài đóng do kết thúc lớp khi lớp chưa mở lại.
- **Thu hồi:** lý do bắt buộc + hộp xác nhận ghi rõ hậu quả. `WITHDRAWN`: chặn nộp mới; học viên chưa nộp không còn thấy bài; người đã nộp vẫn thấy tiêu đề, bài nộp và kết quả đã trả của mình. Hủy nhắc hạn. Không xóa dữ liệu.
- **Chuyển vào Thùng rác:** giáo viên đưa bài ở bất kỳ trạng thái nào của lớp đang hoạt động hoặc đã lưu trữ vào Thùng rác. Thao tác này giữ trạng thái lớp. Hủy lịch giao đang chờ, ẩn bài khỏi danh sách, bảng điểm và màn hình học viên. Dữ liệu bài nộp và kết quả vẫn được lưu cho đến bước xóa vĩnh viễn.
- **Xóa vĩnh viễn:** chỉ thực hiện trong Thùng rác sau xác nhận. Xóa bài, các lần nộp, điểm, nhận xét và lịch sử liên quan trong cùng transaction. Nhật ký thao tác và tài liệu trong kho được giữ. Tệp bài nộp và tệp chữa không còn tham chiếu được dọn theo vòng đời M04/M05.
- **Gỡ bài khỏi buổi** (`ASSIGNMENT-022`, `JOURNAL-028`): xóa `lessonId`, không đổi gì khác.

### 8.9 Tệp đề bài và grant đề bài (`DOCUMENT-045`, R-07)

- Grant đề bài = (bản đề hiện hành hoặc bản được ghim bởi lần nộp của học viên) × target chưa thu hồi × điều kiện đọc bài (mục 8.14). Không tạo `DocumentShare`; tệp đề bài không hiện ở tab Tài liệu của lớp.
- **Thu hồi chia sẻ lớp** (M04): hộp xác nhận điền phần đã chừa sẵn: "Tài liệu vẫn mở được qua bài tập BT003, BT007 cho học viên được giao". Không tự sửa bài (`DOCUMENT-045`).
- **Kho:** phiên bản đang dùng trong bài `PUBLISHED`/`CLOSED` hoặc được ghim bởi lần nộp → không xóa vĩnh viễn được (`VERSION_IN_USE`), vào thùng rác bị chặn với danh sách "nơi dùng" thêm mục Bài tập. "Nơi dùng" của tài liệu liệt kê bài tập.
- Phiên bản mới của tài liệu **không** tự thay phiên bản trong đề; giáo viên đổi trong bản sửa đề (`MINOR` hoặc `MAJOR`).

### 8.10 Chấm và trả (`GRADING-002–010`)

- **Chấm nháp:** chọn lần nộp hiện hành (hoặc lần `RETAINED`/`SUPERSEDED` để xem lại). Lần nộp đã bị thay chỉ sửa được bản chấm đã có, không mở bản chấm đầu tiên. Tạo/sửa `GradeRevision(DRAFT)` (tự lưu `expectedVersion`). Kiểm theo chế độ của **bản đề mà lần nộp ghim**: `NUMERIC` 0 ≤ điểm ≤ thang, tối đa 2 chữ số thập phân (`SCORE_OUT_OF_RANGE`, AT-026 chấm 11/10); `PASS_FAIL` bắt buộc Đạt/Chưa đạt; `FEEDBACK_ONLY` bắt buộc nhận xét. Nhận xét tùy chọn ở mọi chế độ. Tệp chữa (`GRADE_FILE`) tải qua pipeline M04 như giáo viên tải tệp.
- **Ghi chú riêng** theo lần nộp, khung khác màu + khóa "Học viên không bao giờ thấy phần này" (`GRADING-007`).
- **Trả** (từng bài hoặc hàng loạt — `GRADING-005`): transaction mỗi mục: bản `DRAFT` hợp lệ theo chế độ, tệp chữa `READY` → `RETURNED`, `returnedAt = dbNow`; outbox `m05.grade.returned`. Hàng loạt: danh sách và phiên bản chốt lúc mở hộp, gửi theo lô 25 bài với cùng một `Idempotency-Key`; mỗi mục có kết quả riêng (đã trả / lý do không trả / `RETURN_UNCONFIRMED` khi lỗi hạ tầng làm chưa rõ đã ghi hay chưa). Gửi lại chỉ gồm mục chưa có kết quả. Bản sửa cần lý do không trả hàng loạt.
- **Nộp muộn** chỉ là nhãn, không tự trừ điểm (`GRADING-009`).
- **Chưa nộp**/**chưa chấm** hiển thị đúng chữ, không bao giờ là 0 (`GRADING-008`).
- **Điểm chính thức** (`m05-grade.ts`, dùng chung SQL):

  ```text
  với target T: xét các lần nộp của T ở trạng thái SUBMITTED hoặc RETAINED, theo number giảm dần;
  official = bản RETURNED có number lớn nhất của lần nộp đầu tiên (mới nhất) có bản RETURNED.
  Bản DRAFT không bao giờ được chọn. Lần SUPERSEDED không được chọn.
  ```

  Ví dụ AT-026: lần 1 trả 6 → official 6; yêu cầu nộp lại, lần 2 chấm nháp 9 → official vẫn 6; trả 9 → official 9; lịch sử giữ cả hai.

### 8.11 Sửa kết quả và đối soát (`GRADING-011/012`)

- **Sửa kết quả đã trả:** "Sửa kết quả" tạo `DRAFT` mới sao chép bản trả gần nhất; khi trả bắt buộc lý do (`changeReason`) và `expectedVersion`. Học viên vẫn thấy bản cũ tới khi bản mới được trả; nhận thông báo "Kết quả đã được cập nhật" kèm lý do. Lịch sử hiện mọi bản đã trả.
- **Đối soát:** học viên bấm "Đề nghị xem lại" trên kết quả đã trả trong `grading.dispute_window_days` kể từ `returnedAt` (Q10), nội dung ≤2.000 ký tự, một đề nghị đang chờ mỗi bản. Giáo viên trả lời: **Giữ kết quả** (bắt buộc phản hồi) hoặc **Sửa kết quả** (mở luồng sửa, `resultingRevisionId`). Giáo viên phải chọn rõ đề nghị nào và giữ hay sửa; sửa điểm thường không trả lời đề nghị đang chờ. Máy chủ kiểm đề nghị còn `PENDING` trước khi công bố điểm (`DISPUTE_NOT_PENDING`), giữ kết quả phải kèm bản đã trả mới nhất giáo viên đang thấy (`currentGradeId`), cả hai lệnh nhận `Idempotency-Key`. Học viên rút được khi đang chờ. Học viên không bao giờ tự sửa điểm.

### 8.12 Bảng điểm và đánh giá tổng kết (`GRADING-013/014/016`)

- **Bảng điểm lớp:** hàng là học viên (mọi membership từng có target, lọc trạng thái), cột là bài đã công bố. Ô hiện điểm chính thức theo đúng thang/chế độ ("8/10", "15/20", "Đạt", "Đã nhận xét") hoặc trạng thái ("Chưa giao", "Chưa nộp", "Quá hạn", "Đã nộp — chưa chấm", "Muộn", "Cần nộp lại"). **Không** cột trung bình, tổng, xếp hạng; không so sánh điểm thô khác thang.
- **Đánh giá tổng kết:** mỗi membership, nhập tay nhận xét, điểm tổng kết tùy chọn (thang tự chọn), Đạt/Chưa đạt tùy chọn; nháp → trả (kèm `Idempotency-Key`); sửa có lý do. Hoàn thành lớp không đồng nghĩa Đạt.
- **Thống kê** (`ASSIGNMENT-025`, `GRADING-016`) theo bài: số được giao (mẫu số = target chưa thu hồi), đã nộp, chưa nộp, muộn, quá hạn, chưa chấm, đã trả, cần nộp lại. Không coi chưa nộp là 0.

### 8.13 Nhắc hạn và thông báo (`ASSIGNMENT-024`, `GRADING-020`, N22)

- Job `m05-reminders` mỗi 5 phút: chọn target có `effectiveDue` trong khoảng (now+24h−5ph, now+24h] hoặc (now+1h−5ph, now+1h], chưa có lần `SUBMITTED` trong lượt hiện tại, membership `ACTIVE`, bài `PUBLISHED`, workspace `ACTIVE`. Dedupe khóa `(targetId, kind, effectiveDue)` nên đổi hạn tự sinh lịch mới, hạn cũ không bắn.
- Mọi thông báo M05 chỉ web (N22: giao bài, nhắc hạn, trả bài, nộp lại). Nội dung không chứa điểm, nhận xét hay tên người khác; dẫn tới trang trong QLLH và kiểm lại quyền khi mở. Email: không (`GRADING-020`: không gửi điểm chi tiết qua email).

### 8.14 Vòng đời lớp, membership, workspace

| Tình huống                            | Học viên đọc                                                                                 | Học viên nộp                | Giáo viên                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------- |
| Membership `ACTIVE`                   | Bài được giao, bài nộp, kết quả đã trả                                                       | Theo `canSubmit`            | Đầy đủ                                                               |
| `PAUSED`                              | Như `ACTIVE`                                                                                 | Không (`MEMBER_NOT_ACTIVE`) | Đầy đủ                                                               |
| `TRANSFERRED`/`WITHDRAWN`             | Bài nộp và kết quả đã trả của mình (tiêu đề bài)                                             | Không                       | Chấm/trả bài đã nộp                                                  |
| `COMPLETED` + `RESULTS_ONLY`          | Tiêu đề bài, bài nộp, kết quả đã trả, đánh giá tổng kết; **không** nội dung/tệp đề bài (Q12) | Không                       | Chấm/trả/sửa có lý do (`GRADING-018`)                                |
| `COMPLETED` + `MATERIALS_AND_RESULTS` | Như trên + nội dung và tệp đề bài của bài được giao                                          | Không                       | Như trên                                                             |
| Workspace `LOCKED`                    | Không                                                                                        | Không                       | Chỉ đọc (như M04 Q12); mọi lệnh ghi → `WORKSPACE_LOCKED`; job bỏ qua |

- **Hiệu ứng kết thúc lớp** `m05.assignments` (trong transaction M02): mọi bài `PUBLISHED` → `CLOSED (CLASS_COMPLETED)`; hủy hẹn công bố; yêu cầu nộp lại đang mở giữ nguyên nhưng không nộp được; preview kết thúc lớp hiện số bài đang mở, bài nộp chưa chấm, kết quả nháp chưa trả (cảnh báo, không chặn — `TRANSFER-015`).
- **Mở lại lớp:** bài không tự mở lại; giáo viên mở lại từng bài (mục 8.8).
- **Lesson hooks:** hủy buổi giữ nguyên bài đã giao. Lịch chờ gắn với buổi bị hủy, nháp được giữ và giáo viên được báo. Khôi phục buổi không hồi sinh lịch. `deleteDraftLesson` coi bài có `lessonId` là phụ thuộc (`LESSON_HAS_DEPENDENTS`, F-04).

### 8.15 Xuất CSV (`ASSIGNMENT-026`, `GRADING-019`)

- Theo bài (danh sách target: mã HV, tên hiển thị trong lớp, trạng thái, thời điểm nộp, muộn, kết quả chính thức) và theo lớp/khoảng thời gian (bảng điểm). Chỉ giáo viên chủ workspace.
- CSV UTF-8 có BOM, dấu phẩy; ô bắt đầu bằng `=`, `+`, `-`, `@`, tab hoặc CR được thêm `'` (chống chèn công thức); không URL ký, không nội dung bài làm, không ghi chú riêng. Audit `m05.export`.

## 9. Sơ đồ tuần tự chính

### SQ-M05-01 — Thay bài trước hạn khi tệp mới bị từ chối

```mermaid
sequenceDiagram
  participant S as Học viên
  participant API
  participant W as worker
  participant DB
  S->>API: tải tệp mới vào nháp (SUBMISSION_FILE)
  W->>DB: xác minh → REJECTED (TYPE_MISMATCH)
  S->>API: POST submit
  API->>DB: khóa Submission; tệp chưa READY/bị từ chối
  API-->>S: 409 OBJECT_NOT_READY — lần nộp hiện hành giữ nguyên
  S->>API: bỏ tệp lỗi, tải lại, POST submit
  API->>DB: lần cũ SUPERSEDED, lần mới SUBMITTED, đổi con trỏ (1 transaction)
  API->>DB: tệp chỉ thuộc lần cũ → ORPHANED (sau commit)
```

### SQ-M05-02 — Nộp lại và điểm chính thức

```mermaid
sequenceDiagram
  participant T as Giáo viên
  participant S as Học viên
  participant DB
  T->>DB: trả lần 1 = 6 (RETURNED) → official 6
  T->>DB: yêu cầu nộp lại (lần 1 RETAINED, hạn riêng)
  S->>DB: nộp lần 2 (SUBMITTED)
  T->>DB: chấm nháp lần 2 = 9 → official vẫn 6
  T->>DB: trả lần 2 = 9 → official 9; lịch sử 6 và 9
```

### SQ-M05-03 — Công bố bài đồng thời với học viên vào lớp

```mermaid
sequenceDiagram
  participant T as Giáo viên (công bố)
  participant A as Duyệt đơn (vào lớp)
  participant DB
  T->>DB: khóa Assignment, Classroom FOR SHARE; tạo target cho ACTIVE hiện có
  A->>DB: membership ACTIVE (khóa Classroom) → hook m05.targets
  Note over DB: hook đọc bài PUBLISHED sau khi giao dịch công bố commit:<br/>unique (assignmentId, membershipId) + ON CONFLICT DO NOTHING<br/>→ học viên có đúng một target
```

### SQ-M05-04 — Nộp sát hạn

```mermaid
sequenceDiagram
  participant S as Học viên
  participant API
  participant DB
  S->>API: POST submit lúc 23:59:59 (giờ máy học viên)
  API->>DB: dbNow = 00:00:01 > dueAt; allowLate = false
  API-->>S: 409 SUBMISSION_CLOSED {reason: DEADLINE_PASSED, dueAt}
  Note over S: giao diện hiện "Đã hết hạn lúc 00:00 — hãy liên hệ giáo viên"
```

## 10. Authorization matrix M05

| Hành động                                                 | Admin                                 | Teacher (owner)              | Student                        |
| --------------------------------------------------------- | ------------------------------------- | ---------------------------- | ------------------------------ |
| Soạn/công bố/hẹn/sửa/đóng/mở lại/thu hồi/nhân bản/xóa bài | Không                                 | Có                           | Không                          |
| Giao riêng, gia hạn cá nhân, yêu cầu nộp lại              | Không                                 | Có                           | Không                          |
| Xem bài được giao                                         | Không (`GRADING-021`)                 | Mọi bài                      | Bài có target, theo 8.14       |
| Soạn nháp, tải tệp, nộp, thay bài                         | Không                                 | **Không** (không nộp thay)   | Bài của mình, theo `canSubmit` |
| Xem bài nộp                                               | Không                                 | Lần đã nộp (không thấy nháp) | Của mình                       |
| Chấm, trả, sửa kết quả, ghi chú riêng                     | Không                                 | Có                           | Không                          |
| Xem kết quả                                               | Không                                 | Mọi bản                      | Bản `RETURNED` của mình        |
| Đề nghị xem lại                                           | Không                                 | Trả lời                      | Tạo/rút cho kết quả của mình   |
| Bảng điểm, thống kê, xuất CSV                             | Không                                 | Lớp của mình                 | Không (chỉ kết quả của mình)   |
| Đánh giá tổng kết                                         | Không                                 | Có                           | Xem bản đã trả của mình        |
| Cấu hình giới hạn M05                                     | Có, trong biên an toàn, lý do + audit | Không                        | Không                          |
| Thống kê dung lượng bài nộp                               | Có (tổng hợp, không nội dung)         | Workspace mình               | Không                          |

Thứ tự kiểm tra: phiên/tài khoản → vai trò → workspace → ownership hoặc membership → trạng thái membership/lớp/bài/target và giờ server. Đối tượng ngoài phạm vi trả 404, không lộ tồn tại; học viên Y gọi ID bài riêng của X nhận 404 (AT-024).

## 11. Hợp đồng HTTP và lỗi

Theo quy ước M01–M04: route mỏng, workspace suy từ phiên, `Idempotency-Key` cho lệnh tạo/công bố/nộp/trả/xuất, `expectedVersion` cho lệnh sửa, lý do cho lệnh cần audit.

| Nhóm                | Route chính                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bài tập             | `GET /api/m05/assignments?classId&lessonId&status&kind&q&due&cursor`<br>`POST /api/m05/assignments` (trống hoặc `copyFrom`)<br>`GET …/{id}`<br>`PUT …/{id}/draft`<br>`POST …/{id}/publish`, `/schedule`, `/unschedule`, `/close`, `/reopen`, `/withdraw`, `/copy`<br>`PATCH …/{id}/due`<br>`DELETE …/{id}` (chuyển vào Thùng rác)<br>`DELETE …/{id}/trash` (xóa vĩnh viễn)<br>`GET …/{id}/revisions`<br>`GET …/{id}/stats`<br>`GET …/{id}/export.csv` |
| Đối tượng           | `GET /api/m05/assignments/{id}/targets?status&cursor`<br>`POST …/{id}/targets` (giao riêng thêm)<br>`POST /api/m05/targets/{id}/extend`, `/revoke`, `/resubmit`, `/resubmit/cancel`                                                                                                                                                                                                                                                                   |
| Bài nộp (giáo viên) | `GET /api/m05/targets/{id}/submission` (các lần nộp, không nháp)<br>`GET /api/m05/attempts/{id}/files/{fileId}`                                                                                                                                                                                                                                                                                                                                       |
| Chấm                | `PUT /api/m05/attempts/{id}/grade/draft`<br>`PUT …/{id}/private-note`<br>`POST /api/m05/grades/{id}/return`<br>`POST /api/m05/grades/return-bulk`<br>`POST /api/m05/grades/{id}/correct`<br>`GET /api/m05/disputes?classId&status`<br>`POST /api/m05/disputes/{id}/keep`, `/correct`                                                                                                                                                                  |
| Bảng điểm           | `GET /api/m05/classes/{classId}/gradebook`<br>`GET …/gradebook/export.csv?from&to`<br>`GET/PUT /api/m05/memberships/{id}/final-evaluation`, `POST …/final-evaluation/return`                                                                                                                                                                                                                                                                          |
| Học viên            | `GET /api/m05/me/assignments?membershipId&state&cursor`<br>`GET /api/m05/me/assignments/{id}`<br>`PUT /api/m05/me/assignments/{id}/draft`<br>`POST /api/m05/me/assignments/{id}/submit`<br>`POST /api/m05/me/uploads` (+ `/parts`, `/complete`, `DELETE`)<br>`GET /api/m05/me/files/{assetId}` (đề, bài của mình, tệp chữa)<br>`GET /api/m05/me/results?membershipId`<br>`POST /api/m05/me/grades/{id}/disputes`, `DELETE /api/m05/me/disputes/{id}`  |

**Mã lỗi mới** (envelope M01; văn bản `err_*` ba locale, câu đời thường):

- Bài tập: `ASSIGNMENT_NOT_PUBLISHABLE` (chi tiết: danh sách lý do), `ASSIGNMENT_DRAFT_STALE`, `ASSIGNMENT_FILE_LIMIT`, `ASSIGNMENT_ALREADY_PUBLISHED`, `ASSIGNMENT_NOT_OPEN`, `DUE_IN_PAST`, `GRADE_CONFIG_LOCKED`, `TARGET_NOT_ELIGIBLE`.
- Bài nộp: `SUBMISSION_CLOSED` (chi tiết: `DEADLINE_PASSED`/`ASSIGNMENT_CLOSED`/`ALREADY_SUBMITTED_LATE`/`RETURNED_NEEDS_RESUBMIT`/`REPLACEMENT_LIMIT`), `SUBMISSION_DRAFT_STALE`, `SUBMISSION_EMPTY`, `SUBMISSION_FORM_NOT_ALLOWED`, `SUBMISSION_LIMIT`, `MEMBER_NOT_ACTIVE`, `RESUBMIT_EXISTS`.
- Chấm: `SCORE_OUT_OF_RANGE`, `GRADE_INCOMPLETE`, `GRADE_DRAFT_STALE`, `GRADE_ALREADY_RETURNED`, `CHANGE_REASON_REQUIRED`, `DISPUTE_WINDOW_CLOSED` (đã có ở M03, dùng lại), `DISPUTE_EXISTS`.

## 12. UI và user flow

Mọi màn có `vi`, `en`, `zh-CN`; Sáng/Tối/Theo thiết bị; mobile 390 px/desktop; đủ trạng thái tải/rỗng/lỗi; mỗi `page.tsx` export metadata tiêu đề đã dịch. Theo [mẫu trang chi tiết](../08-frontend/README.md) và mục 5.1 của [phân công M04](m04-phan-cong.md#51-giao-diện-và-trải-nghiệm-bắt-buộc-cả-hai-bên): component sẵn có, thao tác tại chỗ, nút mang tên hành động, hộp thoại nguy hiểm ghi rõ hậu quả, không lộ thuật ngữ kỹ thuật ("revision", "attempt", "target" không xuất hiện trên giao diện — dùng "bản đề", "lần nộp", "học viên được giao").

### 12.1 Giáo viên — danh sách Bài tập (menu **Bài tập**, `/giaovien/bai-tap`)

- **Đầu trang:** tiêu đề, nút chính **Tạo bài tập** (chọn lớp trong hộp thoại).
- **"Việc cần làm"** trên cùng (ẩn khi trống): bài nộp chưa chấm (theo bài), đề nghị xem lại đang chờ, hẹn đăng thất bại, kết quả nháp chưa trả.
- **Một danh sách, một `FilterBar`:** lọc lớp, trạng thái (chip: Nháp / Đã hẹn / Đang mở / Đã đóng / Đã thu hồi), loại, hạn (sắp đến hạn / quá hạn / không hạn), tìm theo mã/tiêu đề. Mỗi dòng: mã BT, tiêu đề, lớp, buổi (nếu có), hạn (kèm "còn 2 ngày"/"đã hết hạn"), thanh tiến độ "18/20 đã nộp", chip "5 chưa chấm". Mobile: thẻ.

### 12.2 Giáo viên — trang chi tiết bài (`/giaovien/bai-tap/[assignmentId]`)

- **Hero:** tiêu đề, mã, loại, lớp, trạng thái, hạn, đối tượng ("Cả lớp" hoặc "3 học viên"). **Một** nút chính theo tình huống: **Công bố** (nháp) / **Chấm bài** (có bài chưa chấm) / **Trả kết quả** (có kết quả nháp) / **Mở lại nhận bài** (đã đóng). Menu ⋯: Sửa đề, Đổi hạn, Đóng nhận bài, Nhân bản, Xuất CSV, Thu hồi, Chuyển vào thùng rác. Mở Thùng rác từ trang Bài tập để xóa vĩnh viễn.
- **Tab Tổng quan:** thống kê (mục 8.12) dạng thanh, mỗi số bấm được để mở tab Bài nộp đã lọc; việc cần làm.
- **Tab Bài nộp:** bảng học viên được giao: tên, trạng thái (chip), thời điểm nộp, nhãn Muộn, kết quả. Thao tác tại chỗ trên dòng: Chấm, Gia hạn, Yêu cầu nộp lại, Thu hồi bài khỏi học viên này. Chọn nhiều → **Trả kết quả** hàng loạt, Gia hạn hàng loạt.
- **Tab Đề bài:** xem như học viên (bản hiện hành), lịch sử bản đề (Sửa lỗi nhỏ / Đổi yêu cầu, ghi chú, thời gian), lịch sử đổi hạn.
- **Tab Cài đặt** (menu mục bên trái có nền, chỉ hiện mục đang chọn): Đối tượng, Hạn và nộp muộn, Hình thức nộp, Chấm điểm (khóa khi đã có kết quả, kèm câu giải thích).
- **Trình soạn đề** (`/giaovien/bai-tap/[assignmentId]/soan`, trang riêng, rộng): thanh trên cố định có chỉ báo tự lưu, **Xem trước** (như học viên, desktop/mobile), nút chính **Công bố** hoặc **Hẹn giờ công bố**; thân: tiêu đề, loại, nội dung (ô văn bản tự giãn, đếm ký tự), tệp đề bài (chọn từ kho / tải lên, hiện giới hạn "3/10 tệp · 120/300 MB"), liên kết; khung bên phải (mobile: mục dưới) Đối tượng, Hạn, Hình thức nộp, Chấm điểm. Khi sửa bài đã công bố, hộp thoại lưu hỏi **Sửa lỗi nhỏ** hay **Đổi yêu cầu** với giải thích hậu quả từng lựa chọn.
- **Hộp thoại Công bố:** tóm tắt "20 học viên lớp HSK2-A sẽ thấy bài và nhận thông báo", hạn, cho nộp muộn; nút "Công bố bài tập".
- **Hộp thoại Thu hồi:** "12 học viên chưa nộp sẽ không còn thấy bài. 8 học viên đã nộp vẫn xem được bài nộp và kết quả của mình. Không hoàn tác được." Lý do bắt buộc; nút "Thu hồi bài tập".

### 12.3 Giáo viên — chấm bài (menu **Chấm bài**, `/giaovien/cham-bai`, và từ trang bài)

- **Danh sách chờ chấm:** gom theo bài; lọc lớp, bài, trạng thái (Chưa chấm / Nháp chưa trả / Đề nghị xem lại).
- **Màn chấm** (`/giaovien/cham-bai/[attemptId]`): hai cột trên desktop — trái là bài làm (bản đề đã ghim thu gọn, văn bản, tệp xem bằng `FilePreview`, audio/video phát tại chỗ, liên kết; chọn lần nộp khác để so), phải là khung chấm (ô điểm với "/10" cố định, hoặc nút Đạt/Chưa đạt, nhận xét (ô văn bản), tệp chữa, ghi chú riêng nền khác màu + khóa). Mobile: hai tab "Bài làm" / "Chấm". Thanh dưới dính: chỉ báo tự lưu, **Trả kết quả**, nút **Học viên tiếp theo** (giữ bộ lọc, không quay lại danh sách). Phím tắt desktop: `J`/`K` chuyển học viên.
- **Trả kết quả hàng loạt:** hộp thoại liệt kê tên và kết quả từng học viên sẽ trả, phần không trả kèm lý do (chưa đủ điểm, tệp đang kiểm tra). Bài chấm xong sau khi mở hộp không tự vào lô. Xong thì hộp giữ lại những học viên chưa trả được hoặc chưa rõ, có nút Thử lại.
- **Đề nghị xem lại:** khung nổi trên màn chấm, ghi rõ lần nộp và bản kết quả, hai lựa chọn **Giữ kết quả** và **Sửa theo đề nghị** (đều bắt buộc phản hồi). Nhiều đề nghị thì phải chọn một. Hàng chờ liệt kê từng đề nghị và mở đúng lần nộp của nó, kể cả khi đã có lần nộp mới hơn.

### 12.4 Giáo viên — tab lớp, Chương trình, hồ sơ học viên

- **Tab Bài tập của lớp** (`?tab=bai-tap`): nút chuyển hai chế độ xem **Danh sách** (mặc định, như 12.1 đã lọc theo lớp, nút **Tạo bài tập**) và **Bảng điểm** (`&xem=bang-diem`), cùng kiểu nút Bảng/Buổi của tab Điểm danh.
- **Chế độ Bảng điểm:** ma trận học viên × bài (mục 8.12), cột đầu cố định khi cuộn ngang; bấm ô mở màn chấm hoặc chi tiết; cột cuối **Tổng kết** (mở khung đánh giá tổng kết). Chú giải thang/chế độ ở đầu cột. Nút Xuất CSV. Mobile: chọn một học viên → danh sách bài của học viên đó.
- **Tab Chương trình, mục "Tài liệu & bài tập" của buổi** (thay ô "Bài tập" đang ghi "Sắp có"): danh sách bài tập của buổi (Q03) gồm tên, hạn, số đã nộp; nút **Tạo bài tập cho buổi này** và **Gắn bài có sẵn** (bài cùng lớp chưa gắn buổi), **Gỡ khỏi buổi** (không hủy bài). Tối đa 20 bài/buổi.
- **Tab Nhận xét, ô "Bài tập":** khi nhận xét một học viên của buổi, hiện trạng thái nộp và kết quả của học viên đó với các bài của buổi; chỉ đọc, bấm thì mở màn chấm.
- **Tab Tiến độ** (ADR 0013 đợt 4) không dùng điểm bài tập ở M05: chỉ tính nhận xét buổi học, nên không tạo điểm trung bình bài tập (`GRADING-013/015`).
- **Lịch dạy (M03):** thẻ buổi thêm thao tác nhanh "Bài tập buổi".
- **Hồ sơ học viên (M03), tab "Bài tập/kết quả":** theo lớp, danh sách bài được giao + kết quả chính thức + đánh giá tổng kết.

### 12.5 Học viên

- **Menu Bài tập** (`/hocvien/bai-tap`): ba nhóm bằng chip lọc — **Cần làm** (sắp xếp theo hạn gần nhất, "Quá hạn" đỏ nhạt, "Cần nộp lại" nổi bật), **Đã nộp**, **Đã có kết quả**; lọc lớp. Bài không hạn ghi "Không giới hạn thời gian", không bao giờ ghi quá hạn.
- **Trang bài** (`/hocvien/bai-tap/[assignmentId]`):
  - đầu trang: tiêu đề, lớp, hạn theo múi giờ của học viên kèm đếm ngược, nhãn trạng thái của mình, "Cho nộp muộn" nếu có;
  - đề bài (văn bản giữ xuống dòng, tệp, liên kết); nếu đề đổi sau khi nộp: thông báo "Đề đã đổi lúc …" + nút xem thay đổi;
  - **Bài làm của tôi:** ô văn bản lớn (đếm ký tự /20.000), khu tải tệp (`FileUploader` kéo thả, hiện "2/5 tệp · 30/150 MB"), nút **Ghi âm** (Q05), liên kết; chỉ báo tự lưu "Đã lưu nháp 10:42 — giáo viên chưa thấy bản nháp";
  - thanh dưới dính: **Nộp bài** (hộp xác nhận: "Nộp bài lúc 21:05. Bạn còn thay được bài tới 23:59 ngày 15/12." hoặc "Bài nộp muộn — sau khi nộp sẽ không thay được nữa."); sau khi nộp: **Thay bài nộp** khi còn được phép, nếu không thì câu giải thích vì sao;
  - **Kết quả** (khi đã trả): điểm/Đạt/nhận xét, tệp chữa, lịch sử các lần nộp và kết quả, nút **Đề nghị xem lại** (hiện hạn còn lại).
- **Menu Kết quả** (`/hocvien/ket-qua`): theo lớp, danh sách bài với kết quả chính thức theo đúng thang, đánh giá tổng kết; không điểm trung bình, không thứ hạng.
- **Chi tiết lớp** thêm tab **Bài tập** và **Kết quả** (lọc theo lớp đó). Tab Chương trình của học viên hiện mục "Bài tập của buổi", chỉ gồm bài học viên được giao.
- `PAUSED`: banner "Bạn đang tạm nghỉ — xem được bài nhưng chưa nộp được". `COMPLETED`: banner theo chế độ xem lại.

### 12.6 Admin

Trang **Cấu hình** thêm mục "Bài tập và chấm điểm" (khóa ở 5.5, trong biên, lý do + audit). Trang **Lưu trữ** đã có cột dung lượng bài nộp; thêm tệp chữa vào cùng nhóm. Không xem nội dung bài, điểm, nhận xét (`GRADING-021`).

### 12.7 Thông báo (theo N22, chỉ web)

| Sự kiện                                              | Người nhận                  |
| ---------------------------------------------------- | --------------------------- |
| Giao bài (công bố, giao riêng, nhận bài khi vào lớp) | Học viên được giao          |
| Đổi hạn chung, gia hạn cá nhân, đổi yêu cầu đề       | Học viên liên quan          |
| Nhắc hạn 24 giờ / 1 giờ                              | Học viên chưa nộp, `ACTIVE` |
| Yêu cầu nộp lại                                      | Học viên đó                 |
| Trả kết quả, sửa kết quả, trả lời đề nghị xem lại    | Học viên đó                 |
| Thu hồi bài                                          | Học viên được giao chưa nộp |
| Học viên nộp bài (gộp theo bài, 10 phút)             | Giáo viên                   |
| Đề nghị xem lại mới                                  | Giáo viên                   |
| Hẹn công bố thất bại                                 | Giáo viên                   |

Mỗi loại phải có trong `frontend/src/features/realtime/catalog.ts` (chữ ba ngôn ngữ, mức âm, chủ đề) và `resolveTarget` (kiểm lại quyền khi mở). Nhóm khóa chữ mới `m05Notify_*`.

| `kind`                                         | Mức âm    | Chủ đề               |
| ---------------------------------------------- | --------- | -------------------- |
| `assignment_published`                         | important | assignments          |
| `assignment_due_changed`, `assignment_changed` | important | assignments          |
| `assignment_withdrawn`                         | info      | assignments          |
| `assignment_due_24h`                           | info      | assignments          |
| `assignment_due_1h`                            | important | assignments          |
| `submission_resubmit_requested`                | important | assignments, grading |
| `submission_received` (giáo viên)              | info      | assignments, grading |
| `grade_returned`                               | positive  | grading, assignments |
| `grade_corrected`                              | info      | grading, assignments |
| `grade_dispute_opened` (giáo viên)             | important | grading              |
| `grade_dispute_resolved`                       | info      | grading              |
| `assignment_publish_failed` (giáo viên)        | negative  | assignments          |

### 12.8 Realtime và màn hình đang soạn

- Thêm hai chủ đề `assignments`, `grading` vào `RealtimeTopic`, và hai tín hiệu đồng bộ không thông báo `assignments_changed` → `assignments`, `grading_changed` → `grading` (`SyncKind`, `SYNC_KINDS`).
- **Không lộ bài riêng qua tín hiệu:** tín hiệu của một bài chỉ gửi tới giáo viên và học viên có target chưa thu hồi của bài đó, không dùng `signalClassChanged` (gửi cả lớp). `targetId` trong tín hiệu là `classId`, không phải ID bài. Nháp đề, nháp chấm và ghi chú riêng chỉ báo cho giáo viên.
- Màn nghe chủ đề: danh sách/tab Bài tập, trang bài, Chấm bài, Bảng điểm, ô Bài tập trong Chương trình và Nhận xét, trang chủ hai cổng.
- Màn đang soạn (soạn đề, bài làm, khung chấm) chỉ nhận bản server mới khi không còn gì chưa lưu, qua tham số `remote` của `useVersionedAutosave`.
- Bản sao trên máy của bài làm dùng khóa theo tài khoản và workspace như M04; đăng xuất thì xóa. Bản ghi âm chưa tải lên xong chỉ ở bộ nhớ trang: rời trang phải cảnh báo.

## 13. Bảo mật và riêng tư

- **Không máy quét** (ADR 0007, quy tắc lưu trữ mục 7): bài nộp theo cùng các lớp kiểm tra M04 (allowlist, chữ ký, cấu trúc, chặn macro, ảnh xử lý lại bỏ EXIF/GPS, phục vụ `nosniff` + `CSP: sandbox`, Office/CSV vẽ lại bằng giao diện). Rủi ro mới: **học viên** (không chỉ giáo viên) có thể tải tệp lên; tệp chỉ tới giáo viên của lớp. Tải xuống kèm cảnh báo "Mở bằng phần mềm đã cập nhật".
- **Cô lập bài riêng** (AT-024): projection chỉ trả bài có target của chính membership; không trả số người được giao, không trả tên người khác; thông báo gửi đích danh.
- **Ghi chú riêng** (`GradePrivateNote`) bảng riêng, policy teacher-only; test DTO học viên bằng whitelist khóa; nháp chấm không tới học viên.
- **Nội dung an toàn** (AT-036): đề bài, nhận xét và bài làm là văn bản thuần, render như chữ; tên tệp/CSV escape; không `dangerouslySetInnerHTML` trong `features/m05`.
- **Giờ server** (`ASSIGNMENT-027`): mọi quyết định hạn/muộn dùng `dbNow(tx)`; client chỉ hiển thị.
- **Audit** (`ASSIGNMENT-028`): tạo/sửa đề (loại sửa), công bố/hẹn, đổi hạn, gia hạn, giao riêng/thu hồi target, nộp/thay, yêu cầu nộp lại, đóng/mở lại/thu hồi, trả/sửa kết quả (điểm cũ/mới), đối soát, xuất CSV, đổi cấu hình. Không ghi nội dung bài làm, nhận xét, ghi chú riêng, URL ký.
- **Bảo vệ trẻ em** (AT-035): M05 không thu thêm dữ liệu cá nhân; ghi âm/video của học viên là dữ liệu nhạy cảm — chỉ giáo viên của lớp và chính học viên mở được, không công khai, không chia sẻ sang lớp khác. Dữ liệu thật vẫn bị chặn bởi `REAL_DATA_ENABLED`.

## 14. Jobs và observability

| Job                                     | Lịch       | Dedupe/idempotency                           | Kết quả                                                                               |
| --------------------------------------- | ---------- | -------------------------------------------- | ------------------------------------------------------------------------------------- |
| `m05-assignment-publish`                | mỗi phút   | khóa `Assignment`, kiểm `scheduledPublishAt` | Công bố bài hẹn giờ hoặc giữ nháp + báo giáo viên                                     |
| `m05-reminders`                         | mỗi 5 phút | `(targetId, kind, effectiveDue)`             | Nhắc hạn 24 giờ / 1 giờ                                                               |
| `m05-cleanup` (đăng ký vào `m04-daily`) | hằng ngày  | theo workspace                               | Nháp bài làm của bài đã đóng/thu hồi > 30 ngày → xóa, tệp chỉ thuộc nháp → `ORPHANED` |
| Thông báo M05                           | outbox     | `event + recipient + kind`                   | Gộp "học viên nộp bài" theo bài; kiểm lại quyền lúc gửi                               |

Metrics không PII: số bài công bố/hẹn lỗi, số lần nộp theo kết quả và mã từ chối, thời gian từ nộp tới trả, số nhắc hạn gửi, dung lượng bài nộp theo workspace.

## 15. Kế hoạch kiểm thử

### 15.1 Nghiệm thu SRS

| Mã               | Bằng chứng cần có                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AT-024           | Bài riêng cho X gắn buổi: X thấy ở tab Bài tập và ở buổi đó trong tab Chương trình; Y (cùng lớp) không thấy trong danh sách, Chương trình, thông báo, tín hiệu realtime; Y gọi ID bài/tệp đề/bài nộp → 404 không metadata; chỉ có **một** thực thể bài (không bản sao theo buổi); gỡ khỏi buổi không hủy bài                                                                                                                                              |
| AT-025           | Bài không hạn không bao giờ quá hạn; người vào lớp sau nhận bài còn hạn/không hạn, không nhận bài hết hạn dù cho nộp muộn; quá hạn có `allowLate` → nộp lần đầu được, gắn nhãn muộn, lần hai bị chặn; thay trước hạn → bản mới hiệu lực, bản cũ `SUPERSEDED`; tệp mới bị từ chối → bản cũ giữ nguyên; sau khi có bài nộp, đổi yêu cầu → bản đề mới, lần nộp cũ ghim bản cũ; gia hạn cá nhân không đổi hạn chung; yêu cầu nộp lại giữ lần cũ và kết quả cũ |
| AT-026           | Chấm 11/10 → `SCORE_OUT_OF_RANGE`; chế độ chỉ nhận xét không nhận điểm; nháp chưa trả không tới học viên (API + DTO); 6 cũ → nộp lại nháp 9 → official 6 → trả 9 → official 9, lịch sử giữ; bảng điểm không có trung bình; chưa nộp/chưa chấm không hiện 0                                                                                                                                                                                                |
| AT-004 (M05)     | Học viên lớp khác / workspace khác gọi ID bài, target, lần nộp, tệp, kết quả, đề nghị → 404; giáo viên B gọi dữ liệu của A → 404                                                                                                                                                                                                                                                                                                                          |
| AT-005 (M05)     | Workspace khóa: học viên không đọc/nộp; giáo viên chỉ đọc; mọi lệnh ghi M05 → `WORKSPACE_LOCKED` (test tự quét route); job hẹn đăng và nhắc hạn bỏ qua                                                                                                                                                                                                                                                                                                    |
| AT-035/036 (M05) | Ảnh bài nộp không còn EXIF/GPS; XSS trong đề, nhận xét, bài làm, tên tệp, CSV bị vô hiệu; không `dangerouslySetInnerHTML` trong `features/m05`; ghi chú riêng không có trong mọi payload học viên                                                                                                                                                                                                                                                         |

### 15.2 Race và failure bắt buộc (integration với PostgreSQL thật, lặp ≥20 lần)

1. Hai tab cùng nộp: một lần `SUBMITTED` mới, một bị từ chối hoặc trả kết quả cũ (idempotency).
2. Nộp đúng lúc hết hạn (đặt `dueAt` sát `dbNow`): hoặc đúng hạn, hoặc bị chặn/muộn; không có lần đúng hạn sau hạn.
3. Nộp ∥ đóng bài: không có lần `SUBMITTED` sau `closedAt`.
4. Công bố ∥ học viên vào lớp: đúng một target.
5. Học viên quay lại ∥ bài hết hạn: không tạo target cho bài đã hết hạn.
6. Thay bài ∥ giáo viên trả kết quả lần hiện hành: hoặc thay thành công (kết quả ở lần `SUPERSEDED`, không phải official), hoặc thay bị chặn `RETURNED_NEEDS_RESUBMIT`.
7. Hai tab chấm cùng lần nộp: một `GRADE_DRAFT_STALE`; không có hai nháp.
8. Trả hàng loạt ∥ sửa nháp một mục: mục đó hoặc trả bản trước, hoặc stale; không trả nửa chừng.
9. Yêu cầu nộp lại ∥ học viên thay bài trước hạn: trạng thái cuối nhất quán (một lần hiện hành, đúng `RETAINED`/`SUPERSEDED`).
10. Kết thúc lớp ∥ hẹn công bố: không có bài công bố sau khi lớp kết thúc.
11. Tệp bài nộp bị dọn ∥ nộp: không lần `SUBMITTED` nào trỏ tệp `DELETED`; quota trừ đúng một lần.

### 15.3 Kim tự tháp test

- **Unit:** `m05-deadline.ts` (bảng ca hạn/muộn/nộp lại/không hạn, múi giờ), `m05-grade.ts` (kiểm điểm, chọn official), giới hạn S13-C, schema lệnh, chống chèn công thức CSV.
- **Integration:** service + RLS + projection + hàm ghi của học viên với PostgreSQL và RustFS thật; mục 15.2; hook membership từ mọi đường vào `ACTIVE`.
- **E2E** (Playwright): giáo viên soạn → công bố → học viên làm nháp, tải tệp, nộp, thay → giáo viên chấm, trả → học viên xem, đề nghị xem lại → giáo viên sửa; bảng điểm; axe WCAG 2.1 AA, 390 px, ba locale, Sáng/Tối.

## 16. Backlog triển khai

| Mã     | Hạng mục           | Nội dung                                                                                                                                                                                                                                                    | Người làm        |
| ------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| M05-00 | Spike              | Tải lên trong ngữ cảnh học viên qua pipeline M04 (RLS, quota workspace, guard); `MediaRecorder` trên Chrome/Safari/iOS cho ghi âm (định dạng ra, kích thước; Q05)                                                                                           | Claude           |
| M05-01 | Nền                | Schema + migration, `domain/m05*.ts`, `services/m05/shared`, membership hook (F-01) nối vào M02/M03, hàm projection + hàm ghi học viên, fixture test, i18n dùng chung, khung UI (menu, tab lớp, tab học viên thay "Sắp có"), cấu hình Admin                 | Claude           |
| M05-02 | Đề bài             | Soạn/tự lưu/tệp đề (kho)/liên kết/đối tượng/hạn/công bố/hẹn giờ/sửa đề/đóng/mở lại/thu hồi/nhân bản/xóa; grant đề bài + cảnh báo thu hồi chia sẻ (F-02, F-03); trang Bài tập, trang chi tiết, trình soạn; tab Bài tập của lớp, ô Bài tập trong Chương trình | Claude           |
| M05-03 | Bài nộp            | Nháp học viên, tải tệp, nộp, thay, muộn, gia hạn, yêu cầu nộp lại, hook vào lớp/quay lại; phần học viên (menu Bài tập, trang bài, tab lớp)                                                                                                                  | Codex            |
| M05-04 | Chấm điểm          | Chấm nháp/trả/hàng loạt/sửa/đối soát, ghi chú riêng, tệp chữa, bảng điểm, tổng kết; menu Chấm bài, màn chấm, chế độ Bảng điểm, ô Bài tập trong tab Nhận xét; phần Kết quả của học viên                                                                      | Codex            |
| M05-05 | Worker + thông báo | `m05-assignment-publish`, `m05-reminders`, `m05-cleanup`; thông báo 12.7                                                                                                                                                                                    | Claude           |
| M05-06 | Vòng đời           | Completion effect `m05.assignments`, lesson hook, `deleteDraftLesson` (F-04), quyền `TRANSFERRED`/`WITHDRAWN`/`COMPLETED`, workspace khóa                                                                                                                   | Claude           |
| M05-07 | Xuất và thống kê   | Thống kê theo bài, CSV theo bài/lớp                                                                                                                                                                                                                         | Codex            |
| M05-08 | Nghiệm thu         | AT-024–026 + phần M05 của AT-004/005/035/036, race 15.2, E2E/a11y, trạng thái triển khai                                                                                                                                                                    | Hai bên, như M04 |

Phân công chi tiết (quyền sở hữu file, hợp đồng giữa hai phần, brief Codex): [m05-phan-cong.md](m05-phan-cong.md).

## 17. Definition of Ready và Done

- **Ready:** thiết kế + ADR 0011 Accepted (12/12/2026); Q01–Q15 có câu trả lời; M04 được chủ dự án đánh dấu hoàn thành (11/12/2026); spike M05-00 xong trước khi chốt nền M05-01.
- **Done:**
  - mọi mã SRS trong phạm vi có service + API + UI + test, hoặc ghi "chưa làm, lý do";
  - không có đường đọc M05 của học viên ngoài projection; không có quyết định hạn dựa trên giờ client; không có điểm 0 giả;
  - `pnpm lint`, `typecheck`, `format:check`, `test`, `build`, `test:integration`, E2E/a11y PASS; ghi rõ test chưa chạy.

## 18. Quyết định của chủ dự án (12/12/2026)

Chủ dự án đồng ý toàn bộ phương án đề xuất Q01–Q14 và chọn phương án của Q15. Phần "Phương án khác" giữ lại để biết đã cân nhắc gì, **không** triển khai.

| Mã  | Nội dung                                                                                              | Quyết định                                                                                                                                                                                                                                                                                                                         |
| --- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q01 | Làm M05 khi nào?                                                                                      | Làm nền M05-00/M05-01 trước; phần nghiệp vụ (M05-02 trở đi) sau khi M04 xong. Chủ dự án đã đánh dấu M04 hoàn thành ngày 11/12/2026 nên điều kiện này **đã đạt**; chỉ còn chờ nền M05 vào `dev`.                                                                                                                                    |
| Q02 | Tệp đề bài lưu ở đâu?                                                                                 | Là **phiên bản tài liệu kho** (giáo viên chọn từ kho; tải lên trong trình soạn đề sẽ tự lưu vào thư mục "Tệp bài tập" của kho). Lợi: xem trước, phiên bản, tính quota một lần, một nơi quản lý tệp. Phương án khác: tệp riêng của bài (không vào kho, dùng mục đích `ASSIGNMENT_FILE`), đơn giản hơn nhưng trùng tệp nếu dùng lại. |
| Q03 | Bài tập của buổi hiện ở đâu? (câu hỏi gốc: "Bài tập trong nhật ký"; nhật ký đã bỏ theo ADR 0013)      | **"Bài tập buổi"**: bài có liên kết buổi tự hiện ở mục "Tài liệu & bài tập" của buổi đó trong tab **Chương trình** (giáo viên và học viên được giao); gỡ = bỏ liên kết buổi. Không tạo bảng `JournalAssignment` của thiết kế DB.                                                                                                   |
| Q04 | Học viên tự thay bài khi giáo viên **đã trả kết quả** cho bài đó (vẫn trước hạn)                      | **Không cho tự thay**; muốn làm lại thì giáo viên "Yêu cầu nộp lại" (giữ bài và điểm cũ). Tránh kết quả đã trả bị gắn vào bài cũ bị thay. Phương án khác: cho thay, kết quả cũ chuyển thành lịch sử và bài mới chờ chấm.                                                                                                           |
| Q05 | Ghi âm trực tiếp trên trình duyệt                                                                     | **Có, chỉ ghi âm** (không quay video), tối đa 10 phút/bản, dùng `MediaRecorder` có sẵn, lưu như tệp âm thanh trong giới hạn 50 MB. Video vẫn nộp bằng cách tải tệp lên. Phương án khác: không ghi trực tiếp, học viên tự ghi bằng điện thoại rồi tải lên.                                                                          |
| Q06 | Bài làm dạng văn bản của học viên                                                                     | **Văn bản thuần** (giữ xuống dòng, gõ được tiếng Trung), không in đậm/màu. An toàn và đơn giản cho học viên nhỏ tuổi. Phương án khác: trình soạn giàu định dạng.                                                                                                                                                                   |
| Q07 | Ảnh chèn trong nội dung đề bài/nhận xét                                                               | **Chưa cho chèn ảnh trong nội dung** ở M05; ảnh đưa vào dạng tệp đề bài/tệp chữa (xem được ngay). Phương án khác: chèn ảnh trong nội dung (thêm mục đích tệp và dọn ảnh mồ côi).                                                                                                                                                   |
| Q08 | Tệp chữa của giáo viên khi trả bài (SRS chưa có số)                                                   | Tối đa **5 tệp, 50 MB/tệp**, cùng định dạng tài liệu; tính quota workspace.                                                                                                                                                                                                                                                        |
| Q09 | Xuất "Excel/CSV"                                                                                      | **CSV** mở được bằng Excel (không thêm thư viện). Phương án khác: thêm thư viện tạo `.xlsx` (dependency mới).                                                                                                                                                                                                                      |
| Q10 | Thời hạn học viên đề nghị xem lại kết quả (SRS để ngỏ, R-21)                                          | **7 ngày** từ lúc trả, Admin chỉnh 0–30 (0 = tắt).                                                                                                                                                                                                                                                                                 |
| Q11 | Giới hạn số lần tự thay bài trước hạn (SRS không có; chống lạm dụng dung lượng)                       | **20 lần/bài**, Admin chỉnh 5–50.                                                                                                                                                                                                                                                                                                  |
| Q12 | Lớp kết thúc với chế độ "Chỉ xem kết quả": học viên xem được gì của bài tập?                          | Tiêu đề bài, bài nộp của mình, kết quả đã trả, đánh giá tổng kết; **không** xem nội dung và tệp đề bài. Chế độ "Tài liệu và kết quả" xem được thêm đề bài.                                                                                                                                                                         |
| Q13 | Giáo viên có được nộp hộ học viên (ví dụ học viên nộp giấy, gửi qua Zalo)?                            | **Không** ở M05 (SRS không có). Giáo viên chấm dạng "Chỉ nhận xét"/ghi chú. Phương án khác: thêm "nộp hộ" có ghi rõ người nộp và audit.                                                                                                                                                                                            |
| Q14 | Bài cả lớp có tự giao cho người **quay lại sau tạm nghỉ** những bài được công bố trong lúc họ nghỉ?   | **Có**, nếu bài còn mở và chưa hết hạn (`STUDENT-019`, `ASSIGNMENT-015`); bài đã hết hạn thì giáo viên giao riêng nếu cần.                                                                                                                                                                                                         |
| Q15 | Đề bài và nhận xét bài tập soạn chữ thường hay có định dạng? (hỏi thêm khi duyệt, vì Tiptap đã bị gỡ) | **Chữ thường**, như giáo án và nhận xét buổi học. Phương án khác: thêm lại Tiptap để in đậm, tô màu, làm bảng như SRS.                                                                                                                                                                                                             |

## 19. Phát hiện lệch từ M01–M04 cần xử lý trong M05

- **F-01:** Chưa có điểm móc khi membership chuyển sang `ACTIVE`. M05 thêm `registerMembershipHook` ở `m02/shared` và gọi ở `acceptance` (M02, gồm luồng cấp tài khoản ADR 0009), `RETURN` (M03 `students/membership.ts`), `reopen` (M02 `classrooms/lifecycle.ts`).
- **F-02:** Hộp thu hồi chia sẻ M04 có chỗ chừa cho cảnh báo grant bài tập (luôn trống). M05 điền.
- **F-03:** "Nơi dùng", chặn vào thùng rác và xóa vĩnh viễn phiên bản ở M04 chưa tính bài tập. M05 thêm vào kiểm tra tham chiếu.
- **F-04:** `deleteDraftLesson` cần coi bài có `lessonId` là phụ thuộc.
- **F-05:** Pipeline M04 chỉ cho giáo viên tải lên (`teacherTransaction`). M05 mở đường cho học viên với mục đích `SUBMISSION_FILE`, giữ quota workspace và RLS.
- **F-06:** `readUsage` của M04 chưa trả `submissionBytes`; `QuotaMeter` và cảnh báo quota cần thêm nhóm "Bài nộp".
- **F-07:** Chỗ chừa sẵn cần thay: tab Bài tập của lớp (`class-detail/types.ts`, cờ `coming`), ô "Bài tập" trong Chương trình (`m04ProgramHomework`) và Nhận xét (`m04FbHomework`), tab "Bài tập/kết quả" ở hồ sơ học viên M03; thêm tab Bài tập, Kết quả cho học viên (`student-class-tabs.tsx`); mục menu `navAssignments`, `navGrading`, `navResults` chưa có `href`. Link cũ `?tab=bang-diem` vẫn sang `tien-do`.
- **F-08:** Danh mục realtime (`catalog.ts`: loại, chủ đề, tín hiệu đồng bộ), `SyncKind` ở `live-sync.ts` và `resolveTarget` cần thêm phần M05.
- **F-09:** Completion preview của M02 cần thêm số bài đang mở/chưa chấm (hiệu ứng `m05.assignments`).
- **F-10:** Hàm SQL `member_can_read_object` và `m04_check_links` đã được viết lại ở migration `202612200001_m04_lesson_feedback`; migration M05 phải mở rộng từ **bản mới nhất đó**, không từ bản gốc của `202612140002`. **Khi làm nền:** không mở rộng `member_can_read_object`; quyền mở tệp qua bài tập nằm ở hàm riêng `m05_member_can_read_file` để không lẫn với quyền tải xuống của chia sẻ M04.
- **F-11:** Mọi migration M05 có câu lệnh rủi ro phải khai báo `-- @rollback safe|unsafe: …` (`tests/unit/migration-safety.test.ts`). Giá trị enum mới nằm ở migration riêng, trước migration dùng nó.
- **F-12:** Hiện không có header `Permissions-Policy`. Nếu sau này thêm thì phải cho `microphone=(self)`, nếu không nút Ghi âm ngừng chạy.

## 20. Truy xuất yêu cầu

| Nhóm SRS                                      | Mục thiết kế              |
| --------------------------------------------- | ------------------------- |
| `ASSIGNMENT-001–008`                          | 2.1, 3, 5.2, 8.1, 8.2     |
| `ASSIGNMENT-009–013`                          | 8.2, 8.4, 8.5             |
| `ASSIGNMENT-014–016`, `STUDENT-019`           | 3 (D04), 8.3, 8.14        |
| `ASSIGNMENT-017–020`, `STORAGE-040/041`, R-09 | 7.2, 8.5, 8.6, 8.7        |
| `ASSIGNMENT-021–023`                          | 8.1, 8.8                  |
| `ASSIGNMENT-024–029`                          | 5.5, 8.12, 8.13, 8.15, 13 |
| `STORAGE-006`                                 | 5.3, 5.5, 8.5             |
| `DOCUMENT-045`, R-07                          | 3 (D08), 8.9              |
| `JOURNAL-026–028`                             | 8.8, 12.4, Q03            |
| `GRADING-001–010`                             | 3 (D09, D10), 5.4, 8.10   |
| `GRADING-011–016`                             | 8.11, 8.12                |
| `GRADING-017–022`                             | 8.14, 8.15, 10, 12.6, 13  |
| AT-024–026                                    | 15.1                      |
