# Thiết kế chi tiết — Điểm danh nhập trực tiếp, Nhận xét, Chương trình, Tiến độ (thay nhật ký buổi học)

Trạng thái: **Accepted**, 11/12/2026, cùng [ADR 0013](../adr/0013-thay-nhat-ky-bang-nhan-xet.md). Chủ dự án duyệt toàn bộ Q01–Q11 ở mục 9.

Tài liệu này **thay thế phần nhật ký buổi học** của [thiết kế M04](m04-thiet-ke-chi-tiet.md), cụ thể:

- §2.1 phần nhật ký;
- §5.3 các bảng `Journal*`;
- §7.3, §8.10–8.12 phần journal;
- §11 các route `journals`;
- §12.3–12.4.

Phần điểm danh mở rộng giao diện M03 nhưng giữ đúng quy tắc của [thiết kế M03](m03-thiet-ke-chi-tiet.md).

## 0. Luồng chuẩn — mỗi việc một nơi (chủ dự án chốt 11/12/2026)

Mục tiêu: luồng đúng, không rải rác nhiều nơi, chạy ổn định. Mỗi việc có **một màn hình chính**, **một bộ xử lý** và **một nguồn dữ liệu**. Màn hình nào khác cho thao tác cùng việc thì phải dùng lại đúng bộ xử lý và thành phần đó, không viết logic thứ hai.

| Việc                      | Nơi duy nhất để làm                                                                                                                                             | Lối vào khác (chỉ dẫn tới)                                                                                                                                                                                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Soạn giáo án buổi         | Tab **Chương trình** của lớp                                                                                                                                    | Popup buổi học (nút “Soạn giáo án”), thẻ Giáo án ở tab Nhận xét                                                                                                                                                                                                                                   |
| Điểm danh                 | Tab **Điểm danh** của lớp, gồm 2 chế độ xem: **Bảng** (`?tab=diem-danh`, nhiều buổi, gõ phím nhanh) và **Buổi** (`?tab=diem-danh&buoi=<id>`, chi tiết một buổi) | Đổi nhanh trạng thái ngay trong tab **Nhận xét** (như trang mẫu), dùng chung `useAttendanceEditing` và `AttendanceCellEditor`. Chỉ dẫn tới: popup buổi học, nhắc vào học, trang chủ giáo viên, trang Điểm danh tổng hợp `/giaovien/diem-danh`. URL cũ `/giaovien/diem-danh/<id>` chỉ chuyển hướng |
| Duyệt báo vắng / đối soát | Khối “Đơn báo vắng” trong tab Điểm danh của lớp, và trang Điểm danh tổng hợp (khi xem mọi lớp)                                                                  | Huy hiệu đơn chờ duyệt trên bảng                                                                                                                                                                                                                                                                  |
| Nhận xét và gửi           | Tab **Nhận xét** của lớp                                                                                                                                        | Trang “Cần nhận xét” `/giaovien/nhan-xet`, popup buổi học, trang chủ                                                                                                                                                                                                                              |
| Theo dõi tiến bộ          | Tab **Tiến độ** (chỉ đọc)                                                                                                                                       | Hồ sơ học viên                                                                                                                                                                                                                                                                                    |

**Trang buổi học** `/giaovien/buoi-hoc/[lessonId]` ([ADR 0014](../adr/0014-che-do-giang-day.md), 12/12/2026) cho làm điểm danh, nhận xét, soạn giáo án của một buổi ngay tại chỗ. Trang chỉ ghép lại đúng bộ xử lý và thành phần của các tab trong bảng trên, không có logic ghi riêng. Popup buổi học nhắc trong bảng đã được thay bằng trang này.

**Quy tắc điểm danh duy nhất** (giữ đúng M03 mục 9 bước 2, chủ dự án chốt lại 11/12/2026):

- Ô của buổi đã diễn ra luôn có dấu. **Mặc định là Có mặt**; học viên có đơn báo vắng đã duyệt (không cần xác nhận lại) thì mặc định Vắng có phép. Không có trạng thái “học viên chưa điểm danh”.
- Giáo viên chỉ đổi những học viên khác mặc định (đi muộn, vắng…). Chỉ các ô đã đổi mới vào `AttendanceDraft`.
- Một buổi chỉ có hai trạng thái: **Chưa lưu** và **Đã lưu**. Bấm **Lưu** là ghi chính thức đủ roster (ô chưa đổi lấy mặc định) và gửi thông báo. Buổi đã diễn ra lúc nào cũng lưu được.
- Đã lưu thì sửa một ô phải có lý do (quá 7 ngày phải xác nhận sửa lịch sử).

**Thứ tự một buổi:** Soạn giáo án → Điểm danh → Nhận xét → Gửi.

- Điểm danh làm ở tab Điểm danh, **hoặc ngay trong tab Nhận xét** khi đang nhận xét từng học viên. Cả hai dùng cùng bộ xử lý, cùng nháp và cùng quy tắc:
  - buổi chưa lưu: chọn trạng thái là ghi vào `AttendanceDraft` chung;
  - buổi đã lưu: đổi trạng thái phải nhập lý do.
- **Gửi nhận xét** cần điểm danh chính thức của buổi:
  - buổi chưa lưu: hộp xác nhận Gửi ghi rõ “Điểm danh buổi này sẽ được lưu (học viên chưa đổi là Có mặt)”. Nút Gửi lưu điểm danh trước, rồi mới gửi nhận xét;
  - không có trường hợp khóa vì “chưa điểm danh”, vì mọi học viên đã có dấu mặc định.
- Học viên vắng không bắt buộc có nhận xét.
- Trang `/giaovien/diem-danh` là danh sách việc cần làm qua mọi lớp (buổi chưa lưu điểm danh, trễ hạn, đơn báo vắng, đối soát). Ở đó **không nhập** điểm danh.
- Mọi đường dẫn tới điểm danh dùng một hàm `attendanceHref(classId, lessonId?)` (`frontend/src/features/m03/attendance/links.ts`). Không tự ghép URL.

**Ổn định:**

- Quy tắc ghi chỉ nằm ở service M03; hai chế độ xem chỉ gọi 4 API điểm danh có sẵn cộng API sửa một ô.
- Mọi thao tác ghi dùng `attendanceVersion`, nên hai tab/hai người cùng sửa sẽ nhận `ATTENDANCE_STALE` thay vì ghi đè.
- Bảng không tự làm mới khi còn dấu nháp chưa gửi lên server.

## 1. Phạm vi và thứ tự triển khai

| Đợt | Nội dung                                                                   | Nhánh                      |
| --- | -------------------------------------------------------------------------- | -------------------------- |
| 1   | Tab Điểm danh dạng bảng nhập trực tiếp; sửa một ô có lý do                 | `feat/m03-attendance-grid` |
| 2   | Xóa nhật ký; tab Nhận xét; trang “Cần nhận xét”; tab Nhận xét của học viên | `feat/m04-lesson-feedback` |
| 3   | Tab Chương trình (giáo án, mẫu, tổng quát lớp, tài liệu); gộp tab Tài liệu | `feat/m04-lesson-program`  |
| 4   | Tab Tiến độ (bảng xếp hạng, biểu đồ theo buổi)                             | `feat/m04-class-progress`  |

**Ngoài phạm vi:**

- Bài tập và ma trận nộp bài: thuộc M05, ô hiển thị “Sắp có”.
- Gợi ý nhận xét bằng AI.
- Vai trò phụ huynh.
- Kênh Zalo.

## 2. Tab Điểm danh (đợt 1)

### 2.1 Dữ liệu

Không thêm bảng. API ma trận (`GET /api/m03/classes/[classId]/attendance/matrix`) trả thêm:

**Mỗi buổi:**

- `attendanceVersion`;
- `draft`: các dấu nháp theo `membershipId`, kèm `basedOnVersion` (phiên bản điểm danh lúc bắt đầu) và `version` (phiên bản của chính bản nháp);
- `pendingAbsences`: số đơn báo vắng `PENDING`;
- `state`: `upcoming` | `open` | `cancelled` | `draft`, suy ra từ `status`, `startsAt` và giờ database.

**Mỗi ô:**

- `attendanceId`, `lateMinutes`, `studentNote`;
- `historical`: kết quả đã quá `attendance.edit_window_days` tính từ `firstRecordedAt`;
- `pendingAbsence`.

**Mỗi học viên:** `streak`, số buổi có mặt hoặc đi muộn liên tiếp tính từ buổi gần nhất đã điểm danh.

### 2.2 Ghi

| Thao tác                                  | Đường đi                                                                                                                    | Quy tắc M03 giữ nguyên                                                                                                                                                    |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đổi ô của buổi **chưa lưu** khác mặc định | `PUT /api/m03/lessons/[id]/attendance/draft` (nháp, tự lưu 600 ms)                                                          | Nháp không gửi thông báo                                                                                                                                                  |
| Lưu buổi                                  | `POST /api/m03/lessons/[id]/attendance`, gửi **đủ roster** (ô chưa đổi lấy mặc định)                                        | `ROSTER_MISMATCH`, `ATTENDANCE_STALE`, `ATTENDANCE_NOT_OPEN`                                                                                                              |
| Sửa ô **đã lưu**                          | `POST /api/m03/attendance/[attendanceId]/correct` gồm `{status, lateMinutes?, studentNote?, reason, historicalAdjustment?}` | Bắt buộc lý do; quá hạn sửa thì phải bật `historicalAdjustment`; tăng `attendanceVersion`; revision `CORRECTED` hoặc `HISTORY_ADJUSTED`; thông báo `attendance_corrected` |
| Hủy kết quả                               | route `void` sẵn có                                                                                                         | Như M03                                                                                                                                                                   |
| Xem lịch sử một ô (12/12/2026)            | `GET /api/m03/attendance/[attendanceId]/revisions`                                                                          | Chỉ giáo viên; đọc `AttendanceRevision` (mới nhất trước, tối đa 50): loại, trạng thái trước/sau, lý do, của mình hay người khác                                           |

Service mới là `correctAttendance(actor, attendanceId, raw)`. Nó mở `teacherTransaction` (ghi) rồi gọi `correctAttendanceRow` sẵn có. Nếu kết quả ngoài hạn sửa mà thiếu `historicalAdjustment`, service trả `CORRECTION_REASON_REQUIRED` với `details.historical = true`.

### 2.3 Giao diện

**Thanh trên:**

- cửa sổ buổi “Buổi a–b / n” với nút ‹ ›; mỗi lần hiện tối đa 12 buổi, mặc định chứa buổi gần nhất đã bắt đầu;
- chip lọc Tất cả / Chưa điểm danh / Đã điểm danh;
- nút “Chú thích & phím tắt”;
- menu ⋯ có “Xuất CSV”;
- dòng số liệu gọn: tỉ lệ chuyên cần, có mặt, vắng, số buổi chưa lưu.

**Bảng:**

- _Cột đầu_ (dính trái): avatar chữ cái, tên (liên kết hồ sơ), mã, huy hiệu chuỗi có mặt (≥ 3), cảnh báo chuyên cần.
- _Đầu cột buổi:_ mã (bấm vào mở chế độ Buổi), thứ + ngày, huy hiệu đơn báo vắng, tô nổi buổi hôm nay. Không có “Có mặt tất cả” vì Có mặt đã là mặc định.
- _Ô:_

  | Trạng thái ô               | Hiển thị                          |
  | -------------------------- | --------------------------------- |
  | Đã lưu                     | nền đặc, có biểu tượng            |
  | Chưa lưu, đã đổi           | màu trạng thái, viền nét đứt      |
  | Chưa lưu, đang là mặc định | màu trạng thái nhạt, viền nét đứt |
  | Buổi sắp tới               | “·”, không bấm được               |
  | Ngoài roster               | “—”                               |
  | Buổi hủy                   | cột mờ                            |
  | Có đơn báo vắng chờ duyệt  | chấm cam                          |

- _Hàng chân “Lưu điểm danh”:_ buổi đã lưu hiện “x/x” màu xanh; buổi chưa lưu hiện nút **Lưu** (nổi bật khi có ô đã đổi); buổi sắp tới hiện “n dự kiến”; buổi hủy hiện “Đã hủy”.
- _Thanh dính đáy:_ chỉ hiện khi có buổi **đã đổi ô** mà chưa lưu: “n buổi có thay đổi chưa lưu — Lưu tất cả”. Không lưu hàng loạt các buổi cũ chưa ai đụng tới. Hộp xác nhận ghi rõ học viên sẽ nhận thông báo.

**Bàn phím và chuột:**

- phím mũi tên chuyển ô (roving tabindex);
- trỏ chuột hoặc focus vào ô rồi gõ: Z có mặt, X đi muộn, V vắng không phép, C vắng có phép, Space về mặc định (chỉ với ô chưa lưu);
- Enter hoặc bấm ô mở popover.

**Popover:**

- 4 trạng thái, ô “phút muộn” khi chọn Đi muộn, “Ghi chú cho học viên”;
- với ô đã lưu: thêm ô **lý do** bắt buộc (chip gợi ý) và ô “Sửa lịch sử” khi `historical`.

**Khác:**

- _Mobile_ (< 768 px): danh sách buổi, chạm vào một buổi để mở chế độ “Buổi” (màn chi tiết vốn đã tối ưu cho điện thoại).
- _Realtime:_ tự làm mới khi có sự kiện nhóm `attendance` hoặc `absences`.
- _Duyệt đơn báo vắng:_ giữ `AbsenceReviewPanel` dưới bảng.

## 3. Nhận xét theo buổi (đợt 2)

### 3.1 Dữ liệu

```prisma
enum FeedbackRating { NEEDS_EFFORT OK GREAT EXCELLENT }

model LessonFeedback {
  id             String          @id @default(cuid())
  workspaceId    String
  lessonId       String
  membershipId   String
  rating         FeedbackRating?
  tags           String[]        // mã thẻ nhanh (FEEDBACK_TAGS)
  customTags     String[]        // ≤ 5, mỗi thẻ ≤ 40 ký tự
  message        String          @default("") @db.VarChar(2000)
  sentRating     FeedbackRating?
  sentTags       String[]
  sentCustomTags String[]
  sentMessage    String?         @db.VarChar(2000)
  sentAt         DateTime?       @db.Timestamptz
  sentById       String?
  sendCount      Int             @default(0)
  hiddenAt       DateTime?       @db.Timestamptz
  version        Int             @default(0)
  createdAt      DateTime        @default(now()) @db.Timestamptz
  updatedAt      DateTime        @updatedAt @db.Timestamptz
  @@unique([lessonId, membershipId])
}
```

**Trạng thái suy ra:**

| Trạng thái      | Điều kiện                          |
| --------------- | ---------------------------------- |
| Chưa nhận xét   | không có dòng, hoặc nháp rỗng      |
| Nháp            | có nội dung nhưng chưa có `rating` |
| Sẵn sàng        | có `rating`, chưa gửi              |
| Đã gửi          | nháp trùng bản đã gửi              |
| Có sửa chưa gửi | nháp khác bản đã gửi               |

**RLS:** giáo viên theo `workspaceId`. Học viên không đọc bảng trực tiếp, chỉ đọc qua `member_lesson_feedback()` (SECURITY DEFINER): các cột `sent*`, membership của chính mình, `sentAt IS NOT NULL AND hiddenAt IS NULL`.

### 3.2 Quy tắc

- Chỉ nhận xét buổi `SCHEDULED` đã bắt đầu hoặc buổi `COMPLETED`; học viên phải thuộc roster đủ điều kiện. Vi phạm trả `FEEDBACK_LESSON_NOT_OPEN` hoặc `FEEDBACK_NOT_ELIGIBLE`.
- Tự lưu bằng `expectedVersion`; lệch thì trả `FEEDBACK_STALE` (409).
- Gửi cần `rating` (không thì `FEEDBACK_EMPTY`). Gửi chép bản nháp vào các cột `sent*`, tăng `sendCount`, ghi outbox:
  - `m04.feedback.sent` ở lần đầu;
  - `m04.feedback.updated` ở các lần sau.
- “Gửi tất cả” chỉ gửi những bản **Sẵn sàng** và **Có sửa chưa gửi**.
- Chỉ gửi đúng nội dung đã xác nhận (Audit 06, D13): `POST …/feedback/send` nhận `{ items: [{ membershipId, expectedVersion }] }`. Một bản lệch phiên bản hoặc học viên đã rời danh sách thì cả lô dừng với `FEEDBACK_PREVIEW_CHANGED` (409, `details.membershipIds`). Không còn lệnh gửi gộp `{ all: true }`.
- Lesson hook `m04.feedback`: khi hủy buổi thì đặt `hiddenAt`; khôi phục buổi thì bỏ `hiddenAt`. Buổi nháp có nhận xét không xóa được (phụ thuộc).
- Workspace bị khóa: chỉ đọc.

### 3.3 Thông báo

`lesson_feedback_sent` và `lesson_feedback_updated` gửi tới học viên, đích là `?tab=nhan-xet` của lớp. Có trong `realtime/catalog.ts`. Email chỉ gửi khi `EMAIL_POLICY=all` (ADR 0010).

### 3.4 Giao diện

Mô tả đầy đủ ở kế hoạch đợt 2. Tóm tắt:

- bộ chọn buổi có chấm trạng thái;
- thanh “Sẵn sàng gửi x/y”;
- cột học viên;
- màn “Cả lớp”;
- màn một học viên: điểm danh, 4 mức, thẻ nhanh, lời nhắn, xem trước, ba buổi gần nhất.

## 4. Chương trình (đợt 3)

- `LessonPlan`:
  - `lessonId` unique;
  - `title` ≤ 150, `objectives` ≤ 2.000;
  - `steps` JSON ≤ 20 bước `{title ≤ 150, minutes 0–600, note ≤ 1.000}`;
  - `content` ≤ 10.000, `preparation` ≤ 2.000, `studentNotes` ≤ 5.000, `teacherNote` ≤ 5.000;
  - `version`.
- `LessonPlanTemplate`: tối đa 30 mẫu mỗi workspace.
- `ClassSyllabus`: `overview` ≤ 10.000.
- Migration chép `Lesson.plan` vào `LessonPlan.content`.
- Từ 12/12/2026 ([ADR 0015](../adr/0015-cong-bo-chuong-trinh-snapshot.md)) các bảng trên chỉ là **bản soạn**. Học viên đọc bản chốt đã công bố qua `member_program()`/`member_program_lesson()`; `member_lesson_plans()` còn lại vì tương thích, cũng chỉ đọc bản chốt và luôn trả `steps` rỗng. Xem [thiết kế công bố chương trình](m04-cong-bo-chuong-trinh-thiet-ke.md).

### 4.1 Tự lưu và bảo vệ bản nháp (12/12/2026)

Cơ chế dùng chung ở `frontend/src/lib/autosave/`: nhịp lưu (`timing.ts`), bản sao trên máy (`draft-backup.ts`), hook `useVersionedAutosave` (giáo án, tổng quan lớp). Nhận xét (`use-feedback-drafts.ts`) và nháp điểm danh (`use-attendance-editing.ts`) dùng cùng nhịp và cùng bản sao trên máy.

- **Xung đột phiên bản** (`*_STALE`): giữ bản đang soạn, trạng thái “Chưa lưu — có bản mới hơn”, hộp chọn “Giữ bản của tôi” (ghi lên phiên bản mới nhất) / “Dùng bản đã lưu”. Không còn tải lại đè mất phần đang gõ.
- **`flush()`** chỉ trả `true` khi mọi thay đổi đã trên server; còn lỗi hoặc xung đột thì `false` (dùng mẫu, sao chép, gửi nhận xét dừng lại).
- **Mất mạng rồi chuyển trang**: thay đổi chưa lên server được sao vào `localStorage` (hết hạn sau 7 ngày). Mở lại: cùng phiên bản gốc thì lưu tiếp; server đã đổi thì vào trạng thái xung đột. Lỗi không gửi lại được (hết quyền, đã khóa) thì bỏ bản sao.
- **Bản sao trên máy gắn với tài khoản và workspace**: khóa `qllh:draft:<workspaceId>:<userId>:<loại>:<id>`, phạm vi lấy từ phiên server (`DraftScope` trong khung cổng); chưa có phạm vi thì không đọc/ghi. Đăng nhập tài khoản khác trên cùng máy thì xóa bản sao của tài khoản trước. Phiên hết hạn: giữ bản sao để đăng nhập lại soạn tiếp. Tài khoản bị khóa (`ACCOUNT_NOT_ACTIVE`): xóa. Đăng xuất: xóa tất cả. Bản sao chỉ được áp lên buổi/lớp mà server vừa trả về cho tài khoản này, nên không còn quyền thì không hiện lại.
- **Điểm danh — hai thiết bị cùng một buổi**:
  - `AttendanceDraft.version` tăng mỗi lượt lưu. Client gửi `expectedDraftVersion` (0 = chưa có nháp); lệch thì `409 ATTENDANCE_DRAFT_STALE` kèm nháp hiện tại. Lưu buổi chính thức cũng gửi phiên bản nháp, nên không nuốt nháp mới hơn của thiết bị khác.
  - Mỗi buổi chỉ có một request đang bay; lượt tới muộn sau khi buổi đã lưu bị từ chối, không dựng lại nháp cũ.
  - Nháp lệch phiên bản: gộp theo từng học viên. Hai bên sửa học viên khác nhau thì gộp tự động; cùng một học viên thì hiện hai giá trị để chọn.
  - Buổi đã được lưu chính thức ở nơi khác (`ATTENDANCE_STALE`): các ô chưa lưu được giữ lại và hiện cạnh kết quả mới, giáo viên chọn bỏ hoặc áp lại (áp lại đi qua API sửa ô đã lưu: lý do tự ghi “từ → thành”, quá hạn sửa thì phải xác nhận sửa lịch sử).
  - Lưu buổi lỗi vẫn giữ cờ “đang dở” và gửi lại nháp; realtime không ghi đè.
- **Cài đặt lớp**: phần chưa lưu được giữ khi rời tab hoặc lưu lỗi; khi mở lại chỉ áp các trường giáo viên đã sửa lên bản server mới nhất, mục cả hai bên cùng sửa thì hiện giá trị lúc bắt đầu sửa, giá trị đang lưu và giá trị đang soạn; phải chọn từng mục mới lưu được. Lịch học, học phí, hình thức học được chọn theo cả nhóm. Bản nháp sao trên máy như trên nên còn nguyên sau khi tải lại trình duyệt. Lưu vẫn là nhiều lệnh tuần tự (đổi khóa, thông tin, sĩ số, ghi chú); lỗi giữa chừng thì phần chưa lưu còn trong form.

## 5. Tiến độ (đợt 4)

Chỉ tính nhận xét đã gửi.

- Điểm TB = trung bình `ratingScore(sentRating)` (1–4).
- Hạng xếp theo điểm TB giảm dần, rồi theo chuyên cần.
- Phạm vi: 4 tuần, 12 tuần hoặc toàn khóa.

## 6. Xóa nhật ký (đợt 2)

Migration `202612200001_m04_lesson_feedback` (một migration cho cả xóa nhật ký và thêm nhận xét):

1. Đặt các `MediaAsset` có `purpose = JOURNAL_IMAGE` sang `ORPHANED` với `updatedAt` đã quá hạn. Job dọn ảnh mồ côi hằng ngày (`sweepOrphans`) có sẵn sẽ đánh dấu xóa, xóa object trên bucket và trả quota như mọi ảnh mồ côi khác. Không dùng `TRASHED` vì thùng rác chỉ dành cho tài liệu người dùng tự xóa và có hạn khôi phục.
2. Cộng `WorkspaceUsage.journalBytes` vào `mediaBytes` rồi bỏ cột; tổng dung lượng đã dùng không đổi.
3. Xóa `CompletionMaterial` loại JOURNAL; bỏ cột `journalId`/`revisionId` và viết lại ràng buộc hình dạng.
4. Drop các bảng `Journal*`, hàm `member_journals`, các trigger journal, các policy.
5. Viết lại `m04_check_links` và `member_can_read_object` không còn nhánh journal (học viên không còn đọc được ảnh nhật ký cũ).
6. Bỏ cột `Classroom.nextJournalSeq`.
7. Giữ giá trị enum `JOURNAL_IMAGE` (ngừng dùng): không tạo upload mới với mục đích này.

Worker: bỏ hàng đợi `m04-journal-publish`; lượt mỗi phút đổi tên thành `m04-share-starts` (chỉ còn báo chia sẻ hẹn giờ tới giờ bắt đầu).

## 7. Quyền

### 7.1 Theo trạng thái lớp và buổi (12/12/2026)

Một nguồn cho service và giao diện: `backend/domain/src/class-access-rules.ts` (`classAllows`, `lessonOpenForRecords`, `lessonPlanWritable`, `attendanceNeedsReason`). Tab nào cũng hỏi cùng hàm, không tự viết điều kiện.

| Việc                                 | Lớp được ghi      | Buổi được ghi                        |
| ------------------------------------ | ----------------- | ------------------------------------ |
| Soạn giáo án, tổng quan lớp          | DRAFT, ACTIVE     | khác CANCELLED (soạn trước được)     |
| Công bố nội dung (ADR 0015)          | ACTIVE            | đã công bố lịch, khác CANCELLED      |
| Điểm danh (lưu, nháp, sửa), nhận xét | ACTIVE, COMPLETED | COMPLETED, hoặc SCHEDULED đã tới giờ |

- Lớp COMPLETED: server bắt buộc lý do cho mọi lần ghi điểm danh (M03 mục 8.7). Giữ quyết định không hỏi lý do ở lưới: app gửi lý do chuẩn “Giáo viên ghi điểm danh sau khi lớp kết thúc”; sửa ô gửi lý do tự sinh mô tả thay đổi (“Có mặt → Muộn (10 phút)”).
- Tab Điểm danh nay mở cho lớp COMPLETED giống tab Nhận xét (trước đây chỉ ACTIVE, gây lệch). Nháp điểm danh từ chối lớp không ghi được (trước đây không kiểm lớp).
- Gửi nhận xét khi buổi chưa lưu điểm danh: hộp xác nhận liệt kê số học viên theo từng trạng thái sẽ được lưu, có liên kết xem lại, nút ghi rõ “Lưu điểm danh và gửi”. Điểm danh đã lưu mà gửi lỗi thì báo rõ chỉ cần gửi lại.

| Vai trò                   | Điểm danh          | Nhận xét                | Chương trình                                          | Tiến độ                           |
| ------------------------- | ------------------ | ----------------------- | ----------------------------------------------------- | --------------------------------- |
| Giáo viên (chủ workspace) | ghi theo M03       | đọc/ghi/gửi             | đọc/ghi                                               | đọc                               |
| Học viên                  | xem của mình (M03) | xem bản đã gửi của mình | xem bản đã công bố (không có bước dạy, ghi chú riêng) | xem của mình (trong tab Nhận xét) |
| Admin                     | không              | không                   | không                                                 | không                             |

## 8. Kiểm thử

Xem mục Kiểm thử của kế hoạch. Mỗi đợt có integration test về RLS và quy tắc, và một e2e cho luồng chính.

## 9. Quyết định đã duyệt (11/12/2026)

| Mã  | Quyết định                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q01 | Một nhận xét mỗi (buổi, học viên); học viên chỉ thấy bản đã gửi; sửa sau khi gửi phải gửi lại.                                                                                                                                                                                                                                                                                  |
| Q02 | Thang 4 mức (1–4), thẻ nhanh theo mức, ≤ 5 thẻ tự do ≤ 40 ký tự, lời nhắn ≤ 2.000.                                                                                                                                                                                                                                                                                              |
| Q03 | Điểm danh có một bộ xử lý dùng chung (`useAttendanceEditing` + `AttendanceCellEditor`) cho tab Điểm danh và tab Nhận xét (đổi trạng thái được như trang mẫu). Mặc định Có mặt (đơn đã duyệt là Vắng có phép); chỉ ô đã đổi vào nháp chung; Lưu ghi đủ roster; đã lưu thì sửa có lý do. Gửi nhận xét lưu điểm danh trước nếu buổi chưa lưu (luồng chuẩn mục 0, chốt 11/12/2026). |
| Q04 | Nhận xét buổi đã bắt đầu, theo roster; hủy buổi thì ẩn.                                                                                                                                                                                                                                                                                                                         |
| Q05 | Email nhận xét là không thiết yếu (chỉ khi `EMAIL_POLICY=all`); thông báo trong app luôn có.                                                                                                                                                                                                                                                                                    |
| Q06 | Giáo án là văn bản có cấu trúc, không rich text; ~~học viên đọc trừ ghi chú riêng~~ — từ 12/12/2026 học viên chỉ đọc bản đã công bố, các bước dạy là nội bộ ([ADR 0015](../adr/0015-cong-bo-chuong-trinh-snapshot.md)).                                                                                                                                                         |
| Q07 | `Lesson.plan` chuyển vào `LessonPlan.content`; hộp thoại buổi học dẫn sang Chương trình.                                                                                                                                                                                                                                                                                        |
| Q08 | Mẫu giáo án theo workspace (≤ 30); sao chép từ buổi khác.                                                                                                                                                                                                                                                                                                                       |
| Q09 | Gộp tab Tài liệu vào Chương trình; Bảng điểm thành Tiến độ; link cũ chuyển hướng.                                                                                                                                                                                                                                                                                               |
| Q10 | Xóa hẳn nhật ký và Tiptap; ảnh nhật ký vào thùng rác; giữ giá trị enum.                                                                                                                                                                                                                                                                                                         |
| Q11 | Tab Điểm danh là bảng nhập trực tiếp, có phím tắt Z/X/V/C/Space. Chi tiết một buổi là chế độ “Buổi” của cùng tab; URL `/giaovien/diem-danh/<id>` chỉ chuyển hướng.                                                                                                                                                                                                              |

## 10. Trạng thái triển khai

| Đợt | Trạng thái                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Xong, chờ review — PR #130 (11/12/2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2   | Xong, chờ review (11/12/2026): đã xóa nhật ký và Tiptap; tab Nhận xét cho giáo viên và học viên; trang “Cần nhận xét” `/giaovien/nhan-xet`; thông báo `lesson_feedback_sent/updated`; test `m04-feedback.test.ts`                                                                                                                                                                                                                                                                                                                              |
| 3   | Xong, chờ review (12/12/2026), nhánh `feat/m04-lesson-program`: bảng `LessonPlan`/`LessonPlanTemplate`/`ClassSyllabus` (RLS FORCE), migration chuyển `Lesson.plan` và bỏ cột; tab Chương trình thay tab Tài liệu (giáo viên soạn tự lưu, mẫu, sao chép, in; học viên chỉ đọc qua `member_lesson_plans()` không có ghi chú riêng); nút “Soạn giáo án” ở chi tiết buổi; thẻ Giáo án ở tab Nhận xét; test `m04-lesson-plan.test.ts` (tích hợp + unit), E2E `m04-lesson-program.spec.ts` (chưa chạy được trên máy vì thiếu trình duyệt Playwright) |
| 4   | Chưa bắt đầu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
