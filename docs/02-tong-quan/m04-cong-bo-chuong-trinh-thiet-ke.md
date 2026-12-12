# Công bố chương trình và nội dung học tập — thiết kế chi tiết

Trạng thái: **Accepted**, 12/12/2026. Chủ dự án giao triển khai theo đúng quy trình của đặc tả này (phiên bản 1.0) bằng yêu cầu trực tiếp ngày 12/12/2026. Kiến trúc ghi tại [ADR 0015](../adr/0015-cong-bo-chuong-trinh-snapshot.md); ADR đó thay Q06 của [thiết kế Nhận xét · Chương trình](m04-nhan-xet-chuong-trinh-thiet-ke.md).

Phạm vi: M04 mở rộng. Đặc tả được soạn trên `main` tại `ec061426`; mã triển khai từ `dev` mới nhất (`0762ce4`). Không tự mở rộng phạm vi, đổi nghiệp vụ hoặc ghi PASS khi chưa chạy kiểm thử. Bằng chứng nghiệm thu ở [trạng thái triển khai](m04-cong-bo-chuong-trinh-trang-thai.md).

---

## 0. Quyết định kiến trúc và nghiệp vụ tóm tắt

**Một màn hình Chương trình, hai đối tượng nội dung: giáo án nội bộ và nội dung học viên; bản đang soạn và bản đã công bố độc lập.**

- Giáo viên có thể soạn trước cả khóa, áp mẫu, sao chép, tự lưu như hiện tại; không tự mở nội dung cho học viên.
- Học viên thấy lộ trình các buổi đã công bố lịch (mã, tên buổi công khai, ngày giờ, trạng thái); nội dung chi tiết chỉ thấy bản đã công bố và còn quyền.
- Tổng quan lớp có bản soạn và bản công bố riêng, công bố thủ công; không cần hẹn giờ tổng quan.
- Nội dung mỗi buổi hỗ trợ công bố ngay, thủ công, tự động theo mốc giờ bắt đầu/hoàn thành, hoặc ngày giờ riêng. Tất cả tự động chỉ dùng bản đã được giáo viên xác nhận sẵn sàng, không đọc bản autosave tại lúc chạy.
- Bản đã công bố tiếp tục hiển thị khi giáo viên soạn bản mới. Không có trạng thái duy nhất buộc nội dung đang hiển thị phải biến thành nháp chỉ vì có sửa đổi.
- Các bước dạy, thời lượng từng hoạt động, ghi chú riêng và đáp án thuộc giáo án nội bộ; không có trong DTO, HTML, cache, SQL projection dành cho học viên.
- Quyền xem tài liệu đã chia sẻ vẫn độc lập. Không dùng công bố chương trình để ngầm cấp hoặc thu hồi tài liệu.
- Dùng modular monolith, PostgreSQL/RLS, version, worker/outbox, SSE SYNC, autosave hiện có. Không thêm hệ thống phân tán, không làm lại M04, không hồi sinh Nhật ký buổi học.

**Luồng chuẩn:**

```mermaid
flowchart TD
  A[Soạn giáo án và nội dung học tập] --> B[Tự lưu bản soạn]
  B --> C[Xem trước nội dung học viên]
  C --> D{Chọn cách công bố}
  D -->|Ngay| E[Tạo snapshot và công bố]
  D -->|Theo lịch hoặc hoàn thành| F[Chốt snapshot và đặt lịch]
  F --> G{Đủ điều kiện?}
  G -->|Có| E
  G -->|Chưa| F
  G -->|Không còn hợp lệ| H[Hủy lịch và giữ bản soạn]
  E --> I[Học viên chỉ đọc bản công bố]
  I --> J[Giáo viên sửa tiếp]
  J --> B
```

## 1. Hiện trạng đã kiểm tra và phạm vi thay đổi

| Thành phần                | Hiện tại                                                                         | Yêu cầu mới                                                           |
| ------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `LessonPlan`              | Một dòng mỗi buổi, version, nội dung văn bản/steps, `teacherNote`                | Giữ làm bản soạn; không dùng trực tiếp để trả học viên                |
| `ClassSyllabus`           | Tổng quan một dòng, tự lưu                                                       | Giữ làm bản soạn; thêm snapshot công bố                               |
| `LessonPlanTemplate`      | Mẫu workspace, tối đa 30                                                         | Chỉ sao chép nội dung soạn, không mang quyền/lịch công bố             |
| `member_lesson_plans()`   | Buổi SCHEDULED/COMPLETED có `publishedAt`; trả trường công khai từ bản đang soạn | Chỉ đọc snapshot hợp lệ; lọc membership như cũ                        |
| `member_class_syllabus()` | Trả overview đang soạn                                                           | Chỉ trả overview đã công bố; vẫn trả thông tin lớp nếu có quyền       |
| `getMyProgram()`          | Trả toàn bộ chương trình và nội dung                                             | Trả trạng thái an toàn và nội dung công bố; không tiết lộ nội dung ẩn |
| `useVersionedAutosave`    | Version, backup, conflict, flush                                                 | Tái sử dụng; flush bắt buộc trước chốt bản                            |
| `program_changed`         | Gửi cả GV/HV khi soạn                                                            | Tách sự kiện bản soạn chỉ GV và sự kiện bản công bố GV/HV             |
| Chia sẻ tài liệu M04      | Theo phiên bản, grant độc lập                                                    | Không thay đổi grant                                                  |
| `class-access-rules.ts`   | Soạn DRAFT/ACTIVE, buổi khác CANCELLED                                           | Giữ quy tắc soạn; thêm quyền công bố chặt hơn                         |

**Không trong phạm vi V1:** bài tập M05, flashcard, điểm, video, theo dõi đã đọc chi tiết, công bố từng đoạn, drip theo mức hoàn thành của từng học viên, lịch riêng cho từng học viên, phụ huynh, email công bố, editor rich text, thêm vai trò, cho phép sửa chương trình lớp đã kết thúc. Các phần đó có thể kế thừa hợp đồng này về sau; không xây placeholder hoặc bảng không dùng.

## 2. Bộ quyết định nghiệp vụ D01–D24 (đã duyệt 12/12/2026)

| ID  | Quyết định cố định                                                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D01 | Công bố lịch và công bố nội dung độc lập; lịch vẫn do M03 quản lý.                                                                                                                                                    |
| D02 | Mặc định lớp mới là MANUAL (thủ công); không công bố chỉ vì tự lưu, tạo lịch hoặc áp mẫu.                                                                                                                             |
| D03 | Lộ trình là các buổi đã công bố lịch, không hủy; tên công khai lấy `Lesson.title`/mã buổi, không lấy tiêu đề giáo án nháp.                                                                                            |
| D04 | `title`, `objectives`, `content`, `preparation`, `studentNotes` là trường có thể công bố; `steps`, `teacherNote` luôn riêng. Đáp án nhập vào phần riêng, không tự suy đoán/lọc bí mật trong văn bản công khai.        |
| D05 | Bản công bố là snapshot bất biến; sửa nháp không thay đổi bản đang xem và bản đang hẹn.                                                                                                                               |
| D06 | Một bản đang hiển thị và tối đa một yêu cầu công bố đang chờ mỗi buổi; có thể tồn tại đồng thời.                                                                                                                      |
| D07 | Hỗ trợ MANUAL, IMMEDIATE (hành động), BEFORE_START, AT_START, ON_COMPLETION, FIXED_TIME. Không có chế độ auto-publish từ autosave.                                                                                    |
| D08 | Chính sách mặc định lớp chỉ là giá trị gợi ý khi tạo yêu cầu; thay đổi không ngầm sửa các lịch đã chốt. Ghi đè từng buổi lúc xác nhận.                                                                                |
| D09 | Chốt tự động = giáo viên xác nhận snapshot đã lưu; không chốt dữ liệu còn dirty/error/conflict.                                                                                                                       |
| D10 | Chỉ lớp ACTIVE và buổi SCHEDULED/COMPLETED đã công bố lịch mới được công bố/hẹn. DRAFT chỉ soạn, không tạo lịch tự động.                                                                                              |
| D11 | Buổi hoàn thành trong lớp ACTIVE vẫn được công bố hoặc cập nhật; lớp COMPLETED/ARCHIVED chỉ đọc; không thêm ngoại lệ mới cho quyền ghi.                                                                               |
| D12 | Đổi lịch: mốc tương đối tính lại theo giờ mới nếu còn chờ; FIXED_TIME giữ nguyên instant UTC; ON_COMPLETION chờ sự kiện hoàn thành thật. Bản đã công bố không tự khóa lại.                                            |
| D13 | Hủy buổi: hủy yêu cầu đang chờ, ẩn nội dung đang công bố theo quyền đọc; giữ snapshot. Khôi phục buổi: bản trước từng hiển thị được hiện lại nếu đủ quyền; không hồi sinh lịch đã hủy.                                |
| D14 | Ẩn nội dung là hành động có xác nhận, giữ snapshot và lịch sử, hủy cả yêu cầu đang chờ; hiện lại bằng hành động rõ ràng, không tự hồi sinh.                                                                           |
| D15 | Hủy hẹn chỉ hủy yêu cầu chờ; bản công bố đang xem không bị ảnh hưởng. Thay lịch hoặc thay snapshot chờ phải xác nhận lại.                                                                                             |
| D16 | Tổng quan lớp công bố thủ công theo snapshot, giữ bản cũ khi sửa; không trộn với lịch buổi.                                                                                                                           |
| D17 | Membership/tenant/workspace lock kế thừa quyền M04/M03; thu hồi quyền phải áp ở SQL/API, không chỉ UI. Không thêm quyền cho admin hoặc học viên.                                                                      |
| D18 | Tài liệu cấp quyền độc lập; khi nội dung khóa vẫn có thể thấy tài liệu đã chia sẻ hợp lệ; UI nói rõ và không tự mở/thu hồi tài liệu.                                                                                  |
| D19 | Hàng loạt tối đa 50 buổi/lệnh, atomic trong một lớp; mọi lỗi version/quyền khiến cả lô không ghi; không âm thầm bỏ qua.                                                                                               |
| D20 | Công bố V1 chỉ SYNC (không email, không chuông/âm báo); không phát sự kiện học viên khi tự lưu nháp.                                                                                                                  |
| D21 | Migration bảo toàn các nội dung công khai hiện có của buổi đã công bố lịch, kể cả buổi đang hủy từng có publishedAt; không tự mở buổi nháp. Riêng `steps` chuyển thành nội bộ, không sao chép sang snapshot học viên. |
| D22 | Không thêm giới hạn nội dung ngoài giới hạn M04 hiện có; không cho tạo snapshot công khai rỗng (chỉ có trường riêng cũng là rỗng).                                                                                    |
| D23 | Workspace khóa: không tự công bố; lịch đến hạn được đánh dấu hủy có lý do khi worker xử lý hoặc khi khóa qua hook, không tự chạy lại sau mở khóa; bản đã công bố đọc theo chính sách hiện hành.                       |
| D24 | Không có xóa cứng snapshot thông qua UI; tuân thủ retention/xóa dữ liệu workspace hiện có; không lưu file/URL ký trong snapshot.                                                                                      |

## 3. Từ điển và mô hình trạng thái

### 3.1. Không trộn 4 chiều trạng thái

| Chiều                 | Giá trị/ý nghĩa                                                   | Ví dụ                             |
| --------------------- | ----------------------------------------------------------------- | --------------------------------- |
| Trạng thái lớp        | DRAFT/ACTIVE/COMPLETED/ARCHIVED                                   | Lớp đang hoạt động                |
| Trạng thái buổi (M03) | DRAFT/SCHEDULED/COMPLETED/CANCELLED                               | Buổi đã công bố lịch              |
| Trạng thái soạn       | EMPTY / SAVED / PENDING / SAVING / ERROR / CONFLICT (UI dẫn xuất) | Bản soạn đã lưu nhưng có thay đổi |
| Trạng thái công bố    | `currentRevision` + `visibility` + `pendingRelease`               | Đang hiển thị V2, hẹn cập nhật V3 |

`version` của bản soạn khác với `publicationVersion` (CAS của con trỏ công bố) và `revisionNo` (số snapshot bất biến). Không dùng `Lesson.version` làm phiên bản giáo án. Không dùng attendanceVersion để kiểm soát công bố.

### 3.2. Công thức trạng thái hiển thị

- `visibility = NEVER | VISIBLE | HIDDEN` là trạng thái chủ động do giáo viên/transaction quyết định; `NEVER` khi chưa từng công bố, `HIDDEN` khi từng công bố và giáo viên chủ động ẩn.
- `effectiveVisible = visibility == VISIBLE && lesson.status in [SCHEDULED, COMPLETED] && lesson.publishedAt != null && memberAccessAllows(...)`.
- Lớp COMPLETED/ARCHIVED không tự làm biến mất dữ liệu nếu chính sách membership hiện hành vẫn cho đọc; quyền `LIVE/SNAPSHOT` và cutoff giữ nguyên. Không dùng `classAllows('program', ...)` để quyết định quyền đọc.
- `pendingRelease != null` độc lập visibility; có thể là hẹn lần đầu hoặc hẹn cập nhật.
- `hasUnpublishedChanges`: so sánh **nội dung công khai chuẩn hóa** của bản soạn với snapshot hiện hành, không chỉ so `draftVersion`. Sửa `steps` hoặc `teacherNote` không hiện cảnh báo học viên chưa thấy nội dung mới.
- `pendingDiffersFromDraft`: so công khai bản soạn với snapshot đang hẹn. Hiển thị cảnh báo nếu bản hẹn chưa chứa sửa đổi mới.
- Cùng nội dung công khai với bản hiện hành, đang VISIBLE và không có lịch chờ: công bố lại là no-op (không tạo revision/notification). Nếu đang có lịch chờ khác, thao tác phải chọn rõ hủy lịch hoặc giữ; V1 nút công bố ngay luôn thay thế lịch chờ và cần xác nhận.
- Nếu hiện đang HIDDEN, có thể hiện lại snapshot cũ mà không tạo revision nội dung mới; tăng publicationVersion và audit. Không thay bằng nháp chưa xác nhận.

### 3.3. Bảng nhãn thống nhất

| Trạng thái                        | Giáo viên                             | Học viên                                               |
| --------------------------------- | ------------------------------------- | ------------------------------------------------------ |
| Không có snapshot, không chờ      | Chưa công bố                          | Nội dung chưa mở                                       |
| Không có snapshot, có chờ hợp lệ  | Đã hẹn công bố                        | Dự kiến mở ... / Sau buổi học                          |
| Có snapshot đang xem              | Đã công bố                            | Có thể xem                                             |
| Có snapshot và nháp công khai mới | Đã công bố · Có sửa đổi chưa công bố  | Có thể xem (bản cũ)                                    |
| Có snapshot và lịch cập nhật      | Đã công bố · Hẹn cập nhật             | Có thể xem (không cần tiết lộ lịch cập nhật)           |
| Ẩn chủ động                       | Đã ẩn                                 | Nội dung chưa mở                                       |
| Buổi hủy                          | Buổi đã hủy · Nội dung không hiển thị | Buổi không có trong Chương trình theo quy tắc hiện tại |
| Lịch bị hủy/lỗi cuối              | Lịch công bố đã hủy · Xem lý do       | Nội dung chưa mở (hoặc bản cũ nếu đang xem)            |

### 3.4. State machine yêu cầu chờ

```mermaid
stateDiagram-v2
  [*] --> PENDING: xác nhận snapshot
  PENDING --> PUBLISHED: đến mốc và đủ điều kiện
  PENDING --> CANCELLED: hủy/ẩn/buổi hủy/lớp kết thúc/workspace khóa
  PENDING --> SUPERSEDED: xác nhận lịch hoặc bản khác
  PENDING --> PENDING: đổi giờ tương đối/lỗi tạm thời
  PENDING --> FAILED: lỗi vĩnh viễn hoặc quá giới hạn retry
  PUBLISHED --> [*]
  CANCELLED --> [*]
  SUPERSEDED --> [*]
  FAILED --> [*]
```

PENDING là yêu cầu đã chốt snapshot, không đồng nghĩa nội dung hiện đã công bố. Các trạng thái kết thúc không được chuyển ngược; tạo request mới nếu muốn hẹn lại.

## 4. Nội dung, giới hạn và phân quyền

### 4.1. Phân trường và form

| Trường hiện hữu        |                              Giới hạn hiện hành | Bên soạn                         | Snapshot học viên |
| ---------------------- | ----------------------------------------------: | -------------------------------- | ----------------- |
| title                  |                                             150 | Tiêu đề nội dung                 | Có                |
| objectives             |                                           2.000 | Mục tiêu học tập                 | Có                |
| preparation            |                                           2.000 | Chuẩn bị trước buổi              | Có                |
| content                |                                          10.000 | Nội dung bài học                 | Có                |
| studentNotes           |                                           5.000 | Tổng kết/lưu ý cho học viên      | Có                |
| steps                  | 20 bước, tiêu đề 150, phút 0–600, ghi chú 1.000 | Kịch bản dạy, đáp án, thời lượng | Không             |
| teacherNote            |                                           5.000 | Ghi chú riêng/đáp án             | Không             |
| ClassSyllabus.overview |                                          10.000 | Lộ trình tổng quan               | Snapshot riêng    |

Các giới hạn tính theo schema/validator đang dùng; không tự đổi sang rich text. Chuẩn hóa theo domain schema hiện có; hàm xác định nội dung rỗng và so sánh snapshot dùng cùng quy tắc (trim các trường công khai theo chính sách chuẩn hóa, giữ xuống dòng nội dung có nghĩa). Dùng whitelist từ schema, không spread object chứa trường riêng sang DTO. UI không cam kết lọc tự động nếu giáo viên nhập đáp án vào trường công khai: cảnh báo tại nhãn trường và ở xem trước.

### 4.2. Ma trận quyền ghi giáo viên (phải có workspace đúng, không khóa)

| Lớp            | Buổi                      | Soạn/copy/mẫu | Công bố ngay/hẹn/cập nhật      | Hủy hẹn/ẩn/hiện                                                    |
| -------------- | ------------------------- | ------------- | ------------------------------ | ------------------------------------------------------------------ |
| DRAFT          | DRAFT hoặc khác CANCELLED | Có            | Không                          | Không có yêu cầu mới; chỉ đọc lịch sử                              |
| ACTIVE         | DRAFT                     | Có            | Không, phải công bố lịch trước | Không công bố/hiện; yêu cầu tồn tại bất thường xử lý qua lifecycle |
| ACTIVE         | SCHEDULED + publishedAt   | Có            | Có                             | Có                                                                 |
| ACTIVE         | COMPLETED + publishedAt   | Có            | Có                             | Có                                                                 |
| ACTIVE         | CANCELLED                 | Không         | Không                          | Không; lifecycle đã hủy lịch chờ                                   |
| COMPLETED      | Mọi buổi                  | Không         | Không                          | Không                                                              |
| ARCHIVED       | Mọi buổi                  | Không         | Không                          | Không                                                              |
| Workspace khóa | Mọi                       | Không         | Không                          | Không                                                              |

Tổng quan: lớp DRAFT/ACTIVE được soạn; chỉ ACTIVE được công bố/cập nhật/ẩn/hiện. Hành động quản trị khóa không cấp quyền ghi chương trình. ADMIN vẫn theo quyền hiện hữu của M04, không tự cấp API giáo viên mới. Mọi ID khác workspace trả 404 theo convention; không tiết lộ payload xung đột.

### 4.3. Ma trận quyền đọc học viên

| Trường hợp                              | Lộ trình                                                      | Nội dung đã công bố                        | Nội dung nháp/riêng |
| --------------------------------------- | ------------------------------------------------------------- | ------------------------------------------ | ------------------- |
| ACTIVE có quyền LIVE                    | Buổi đã công bố lịch                                          | Có khi effectiveVisible                    | Không               |
| PAUSED có quyền LIVE                    | Như hiện tại                                                  | Có                                         | Không               |
| COMPLETED có quyền SNAPSHOT             | Chỉ buổi trước cutoff hiện hành                               | Có nếu thuộc tập quyền và effectiveVisible | Không               |
| Đã rời/chuyển lớp                       | Dựa trên `m04_member_access` hiện hành, không tự mở quyền mới | Như quyền hiện hành                        | Không               |
| Workspace khóa nhưng chính sách giữ đọc | Giữ theo projection hiện có                                   | Bản đã công bố còn hợp lệ                  | Không               |
| Membership người khác / không quyền     | 404                                                           | 404                                        | Không               |
| Chưa đăng nhập                          | 401/redirect theo convention                                  | Không                                      | Không               |

**Lưu ý SNAPSHOT:** thuật ngữ này trong `m04_member_access` là quyền đọc theo thời điểm kết thúc lớp, không phải snapshot nội dung mới. V1 giữ nguyên chính sách cutoff buổi. Không tự thêm đóng băng revision theo từng học viên. Nếu sau này muốn khóa vĩnh viễn đúng revision từng người đã học, cần ADR riêng.

### 4.4. Tài liệu và đường dẫn trực tiếp

- Giữ `DocumentShare`, `DocumentVersion`, `LessonDocument` và quyền truy cập file hiện tại.
- Giáo án công bố không tự chia sẻ tài liệu; giáo án ẩn không tự thu hồi tài liệu. Tab Chương trình giải thích điều này ngay trong hộp công bố/ẩn.
- Khi buổi chưa mở nội dung, vẫn hiện khu vực “Tài liệu giáo viên đã chia sẻ” nếu grant hợp lệ; không hiện tài liệu chưa được chia sẻ. Không dùng snapshot để cấp file grant.
- Nếu giáo viên muốn giữ slide chưa công bố, phải chưa chia sẻ tài liệu; UI nhắc rõ. Không hứa khóa nội dung sẽ thu hồi file đã tải trước đó.
- Mọi endpoint tải/preview file tiếp tục xác thực quyền; không lưu signed URL, private asset ID hoặc `teacherNote` trong snapshot công khai.
- Bản in giáo viên có lựa chọn “Giáo án nội bộ” (nhãn riêng) / “Bản học viên” (chỉ projection). Học viên chỉ in bản công bố, không dùng renderer đọc dữ liệu draft.

## 5. Chính sách công bố và thời gian

### 5.1. Chế độ

| Mode          | Cách kích hoạt                                      | Điều kiện tại server                                                           |
| ------------- | --------------------------------------------------- | ------------------------------------------------------------------------------ |
| MANUAL        | Không hẹn, giáo viên chọn Công bố ngay khi sẵn sàng | Không tự tạo request                                                           |
| IMMEDIATE     | Hành động công bố ngay                              | Lớp ACTIVE, buổi SCHEDULED/COMPLETED đã công bố lịch, nội dung không rỗng      |
| BEFORE_START  | Mốc bắt đầu trừ offset                              | Offset chọn 1h/12h/24h/48h/7d hoặc số phút nguyên 1–10.080; mặc định gợi ý 24h |
| AT_START      | Đúng giờ bắt đầu                                    | Mốc `startsAt`                                                                 |
| ON_COMPLETION | Khi buổi thật sự chuyển COMPLETED                   | Không dùng `endsAt` thay trạng thái                                            |
| FIXED_TIME    | Ngày/giờ tùy chỉnh                                  | UTC instant được xác thực từ giờ lớp; tương lai khi tạo hẹn                    |

MANUAL là mặc định cấu hình, IMMEDIATE là hành động chứ không phải chế độ tự công bố mỗi lần lưu; UI cấu hình chỉ cho MANUAL/BEFORE_START/AT_START/ON_COMPLETION. FIXED_TIME chỉ tại từng buổi hoặc một lô dùng chung thời điểm, không là mặc định cấp lớp.

### 5.2. Mốc đã qua và timezone

- Server lấy `dbNow(tx)`, không lấy giờ trình duyệt quyết định. Dùng UTC để lưu; hiển thị múi giờ lớp IANA và nếu khác, thêm giờ thiết bị. Dùng helper timezone/DST hiện có của M03; khi giờ địa phương không tồn tại hoặc lặp lại, yêu cầu chọn mốc hợp lệ/offset, không tự đoán.
- Khi tạo yêu cầu có mốc đã đến hoặc qua (trừ trường hợp ON_COMPLETION chưa hoàn thành): trả `PROGRAM_RELEASE_TIME_PASSED` với mốc tính được, UI đề nghị “Công bố ngay” hoặc chọn lại; không tự biến thành công bố tức thì.
- ON_COMPLETION trên buổi đã COMPLETED cũng trả mốc đã qua và đề nghị công bố ngay.
- FIXED_TIME có thể sau khi buổi kết thúc nếu lớp vẫn ACTIVE; UI cảnh báo nếu sau ngày kết thúc dự kiến, không bảo đảm nếu lớp kết thúc trước giờ hẹn.
- Khi sửa giờ của buổi còn chờ tương đối: recompute trong cùng transaction/hook; nếu mốc mới <= now, chuyển thành đến hạn, worker công bố ở lượt tiếp theo nếu đủ điều kiện. Preview đổi lịch báo số buổi sẽ đến hạn ngay; giáo viên có thể hủy hẹn trước khi đổi.
- FIXED_TIME không đổi khi đổi giờ buổi, thay múi giờ lớp hoặc DST; hiển thị giờ mới tương ứng. ON_COMPLETION chờ trạng thái, không tính giờ dự kiến.
- Worker tick đề xuất 60 giây (dùng scheduler hiện có); mục tiêu bình thường trong 2 phút sau mốc, không cam kết tuyệt đối. UI “Dự kiến mở lúc ...”, không tự hiển thị nội dung chỉ vì đồng hồ đã qua mốc. Nếu chưa xử lý, hiện “Đang chờ hệ thống mở nội dung” và thử tải lại.
- Nếu máy chủ nghỉ: worker bắt kịp yêu cầu quá hạn còn hợp lệ, không bỏ lỡ; nếu lớp đã kết thúc/khóa/buổi hủy, hủy có lý do.

### 5.3. Chính sách mặc định và override

Cài đặt Chương trình của lớp: mặc định MANUAL, có nút “Áp dụng cho yêu cầu mới”. Giáo viên vẫn phải xác nhận từng bản hoặc chọn nhiều để hẹn. Không có chế độ tự đánh dấu sẵn sàng khi save.

Thay mặc định chỉ tác động tới lần mở hộp chốt mới, không tự đổi lịch hiện hữu, không tự xuất bản các bản đang soạn, không tăng version giáo án. Có tác vụ riêng “Đổi lịch công bố đã hẹn” qua batch (mỗi item có version và snapshot giữ nguyên nếu chỉ đổi mốc). Không đổi lớp khác.

## 6. UI/UX — thiết kế màn hình và hành vi chuẩn

### 6.1. Nguyên tắc giao diện

- Giữ menu **Chương trình** hiện tại, không thêm menu “Công bố” cấp portal. Giữ deep link `?tab=chuong-trinh&buoi=...` theo helper hiện có; không tạo route trùng nghiệp vụ.
- Ưu tiên thao tác một buổi và hàng loạt, hạn chế modal lồng nhau. Không biến quy trình soạn thành wizard nhiều bước bắt buộc.
- Hai nhóm thông tin luôn phân biệt bằng chữ + icon: **Bản đang soạn** (trạng thái lưu) và **Nội dung học viên** (trạng thái công bố). Không chỉ dùng màu. Không gọi bản nháp “đã công bố” khi mới lưu.
- Nút chính theo ngữ cảnh: chưa công bố → “Công bố nội dung”; đang công bố có sửa → “Cập nhật bản công bố”; đã hẹn → “Xem lịch công bố”; đã ẩn → “Hiện lại nội dung”. Hành động “Công bố ngay”, “Hẹn công bố” ở cùng một panel; không hai CTA chính cạnh tranh.
- Không sử dụng thuật ngữ kỹ thuật `snapshot`, `version`, `dirty`, `stale` trong UI bình thường. Có thể hiện “Bản 2”, “Lần cập nhật ...” khi xem lịch sử.
- Text công khai và nội bộ có nhãn ngay cạnh trường, không chỉ ở tooltip. Trường riêng không đưa vào tab xem trước.
- Dùng component/design token, MascotNotice, dialog, toast, focus/aria, i18n hiện có; không tạo bộ UI mới, không dùng màu hardcode, không đưa ảnh mascot trang trí làm giảm không gian thao tác.
- Desktop dùng hai cột như ProgramNav hiện hữu; mobile một cột, bộ chọn buổi dạng sheet/combobox, thanh CTA dính đáy không che menu cổng. Mục tiêu 360px không tràn ngang, vùng chạm >= 44px, keyboard navigation, WCAG 2.1 AA, sáng/tối, VI/zh-CN/EN.

### 6.2. Màn hình giáo viên — danh sách chương trình

```text
CHƯƠNG TRÌNH                         [Cài đặt công bố] [Chọn nhiều]
HSK 1 · 20 buổi
[Đã soạn 18/20] [Đang công bố 5] [Đã hẹn 3] [Còn chưa mở 12]
[ Tìm tên/mã buổi ... ] [Tất cả trạng thái v] [Lọc lịch v]
----------------------------------------------------------------
Tổng quan lớp       Đã công bố · Có sửa đổi chưa công bố       >
Buổi 01  你好       10/12   Đã soạn     Đã công bố              >
Buổi 02  ...        12/12   Đã soạn     Có sửa đổi chưa công bố >
Buổi 03  ...        14/12   Đã soạn     Hẹn 13/12 19:00        >
Buổi 04  ...        16/12   Đã soạn     Chưa công bố            >
Buổi 05  ...        18/12   Chưa soạn   Chưa công bố            >
Buổi 06  ...        Nháp lịch          Chưa thể công bố        >
```

- Không cộng trùng số liệu gây hiểu nhầm: “Đã soạn” tính buổi có ít nhất một trường (kể cả riêng); “Đang công bố” tính effectiveVisible cấp lớp; “Đã hẹn” tính pending, có thể bao gồm buổi đang hiển thị; “Còn chưa mở” tính buổi đã công bố lịch không hủy và không effectiveVisible. Thêm tooltip cho biết các nhóm có thể giao nhau; không cộng các thẻ thành tổng.
- Filter: Tất cả, Chưa soạn, Chưa công bố, Đã hẹn, Đã công bố, Có sửa đổi chưa công bố, Đã ẩn, Lịch công bố lỗi/hủy. Tìm mã/tên buổi/tiêu đề giáo án chỉ ở cổng giáo viên. Sắp theo ngày giờ rồi ID như hiện tại.
- Danh sách trái trên desktop vẫn giữ khi chọn chi tiết. Thêm nhãn trạng thái ngắn, icon khóa/đồng hồ/mắt; hạn chế nhãn dài; hover/tooltip chỉ bổ sung, không là cách duy nhất đọc.
- Lô thao tác: khi chọn nhiều, hiện số chọn, bỏ chọn tất cả, “Công bố ngay”, “Hẹn công bố”, “Hủy hẹn”, “Ẩn nội dung”. Không làm thay đổi khi chỉ chọn checkbox.

### 6.3. Màn hình soạn một buổi

```text
< Buổi trước      BUỔI 12 · 19:00 14/12       Buổi sau >
Đã lưu lúc 11:35     |     Học viên: Đã công bố lúc 10:20
! Có thay đổi chưa công bố. Học viên vẫn xem bản trước.
[Soạn bài] [Xem nội dung học viên] [Lịch sử công bố]

NỘI DUNG HỌC VIÊN                      [Biểu tượng mắt]
  Tiêu đề bài
  Mục tiêu
  Chuẩn bị trước buổi
  Nội dung bài học
  Tổng kết / lưu ý
  Các trường này sẽ xuất hiện trong bản công bố.

GIÁO ÁN NỘI BỘ                         [Biểu tượng khóa]
  Các bước dạy · thời lượng · ghi chú từng bước
  Đáp án / ghi chú riêng giáo viên
  Không hiển thị cho học viên.

TÀI LIỆU CỦA BUỔI                      [Quản lý chia sẻ]
  Slide 12.pdf   Đã chia sẻ V2
  Đáp án.pdf     Chưa chia sẻ
  Quyền tài liệu được quản lý riêng với nội dung công bố.

[Thêm mẫu / Sao chép / In]          [Cập nhật bản công bố]
```

- Giữ layout form soạn hiện hữu, chỉ regroup trường; không lưu riêng từng tab nếu làm phức tạp autosave. Một nguồn state và một hook soạn.
- Tab xem nội dung học viên mặc định hiện **bản đang công bố** (nếu có). Toggle “Bản đã công bố” / “Xem trước bản soạn”. Bản xem trước có watermark/nhãn “Chỉ giáo viên thấy”; không gửi request giả mạo học viên, render từ whitelist bản soạn. Khi chưa có bản công bố, mở mặc định preview draft và nhãn chưa công bố.
- Nếu có lịch chờ: hiển thị mốc, bản đã chốt, nút “Xem bản đã hẹn”, “Đổi lịch”, “Thay nội dung đã hẹn”, “Hủy hẹn”. Nếu sửa công khai sau khi hẹn, cảnh báo “Lịch hiện tại vẫn dùng nội dung đã chốt lúc …”. Không tự thay snapshot pending.
- Nếu chỉ sửa trường riêng, không xuất hiện nhãn “Có sửa đổi chưa công bố”.
- Khi autosave error/conflict, CTA công bố vẫn có thể mở giải thích nhưng không gửi mutation; nút xác nhận disabled cho đến flush thành công. Đề nghị xử lý lỗi ngay tại form, không chỉ toast.
- Khi không đủ quyền, CTA disabled kèm lý do cụ thể: “Công bố lịch buổi trước”, “Lớp đã kết thúc”, “Buổi đã hủy”, “Nội dung học viên đang trống”. Không mở dialog rồi mới báo lỗi nếu điều kiện đã biết.

### 6.4. Hộp công bố — một lần xác nhận rõ ràng

```text
CÔNG BỐ NỘI DUNG · BUỔI 12
Học viên sẽ xem nội dung dưới đây. Giáo án nội bộ không được chia sẻ.
[ Xem trước bản học viên ]

Khi nào mở nội dung?
(●) Ngay bây giờ
( ) Trước buổi học [24 giờ v]
( ) Khi buổi học bắt đầu
( ) Khi buổi học hoàn thành
( ) Chọn ngày giờ ...

Dự kiến: 19:00 13/12/2026 (Asia/Ho_Chi_Minh)
Bản được chốt: nội dung đã lưu lúc 11:35
Tài liệu: 1 đã chia sẻ; 1 chưa chia sẻ. Không thay đổi quyền tài liệu.
Nếu sửa sau khi xác nhận, bản đã chốt không tự cập nhật.
[Quay lại]                                  [Xác nhận công bố/hẹn]
```

- MANUAL mặc định → khi nhấn Công bố, chọn ngay làm default. Nếu lớp mặc định BEFORE_START/AT_START/ON_COMPLETION, chọn sẵn phương án đó và cho đổi. Không tự hẹn khi mở editor.
- Nếu đang có bản công bố: hộp ghi “Học viên đang xem bản đã công bố lúc ...; bản cũ vẫn hiển thị cho đến khi cập nhật”.
- Nếu đang có lịch chờ: công bố ngay/thay snapshot chờ sẽ thay thế lịch chờ, ghi rõ giờ cũ và giờ mới. Hủy phải được xác nhận; không có checkbox mơ hồ.
- Khi nhấn xác nhận: chờ flush, tạo/kiểm tra preview token từ server (mỗi lần draft thay đổi phải cập nhật preview); khóa nút, hiển thị tiến trình, gửi request đúng expected versions. Không cho đóng/hủy làm người dùng tưởng chưa thực hiện khi request đang gửi; nếu mạng mất, hiển thị “Chưa xác định kết quả” và GET lại trước retry.
- Nếu version đổi hoặc preview hết hạn, mở lại dữ liệu mới, thông báo và yêu cầu xác nhận lần nữa; không tự dùng bản mới mà GV chưa xem.
- Thành công: toast nhẹ, cập nhật chip, giữ vị trí cuộn, không nhảy sang buổi khác. Lỗi: giữ lựa chọn giờ và bản nháp, hiển thị lỗi ngay trong dialog, focus vùng lỗi.

### 6.5. Chọn nhiều / công bố hàng loạt

1. Chọn buổi bằng checkbox trong danh sách, hoặc chọn các buổi đủ điều kiện trong bộ lọc hiện tại. Hiển thị “Đã chọn X/Y”, phân biệt chọn trang hiện tại và chọn toàn bộ kết quả (nếu có phân trang); không mặc định chọn toàn bộ khóa.
2. Chọn thao tác. Server preview trả danh sách eligible/ineligible, lý do, thời điểm dự kiến từng buổi, bản đang hiển thị và lịch chờ bị thay thế nếu có.
3. UI hiển thị bảng xác nhận. Không chọn ngầm buổi không đủ điều kiện. Có nút rõ “Loại 2 buổi không đủ điều kiện” để người dùng xác nhận lại selection; sau đó tạo preview mới.
4. Chỉ khi tất cả item được chọn đủ điều kiện mới bật xác nhận. Với lịch tương đối, mỗi buổi có mốc riêng; FIXED_TIME là cùng instant, ghi rõ. Nếu có thay đổi chưa lưu tại editor hiện tại, flush trước preview. Bản nháp local từ buổi khác chưa lên server không được coi là đã soạn; cảnh báo nếu phát hiện backup khác buổi, yêu cầu mở và lưu trước hoặc bỏ chọn buổi đó.
5. POST batch với preview token, danh sách expected versions và idempotency key. Tối đa 50, một lớp. Thành công tất cả hoặc không thay đổi gì. Không gửi 50 request độc lập từ frontend.
6. Hiển thị tổng kết X thành công; khi stale, chỉ rõ buổi xung đột, giữ selection, cho tải lại preview. Không tự retry lô nếu người dùng chưa xác nhận preview mới.

### 6.6. Tổng quan lớp

- Giữ mục Tổng quát. Editor autosave overview, có trạng thái bản soạn và bản công bố riêng; “Công bố tổng quan” hoặc “Cập nhật tổng quan”. Preview chỉ có overview, không tự đưa danh sách giáo án nháp ra học viên.
- Hộp công bố tổng quan giản lược: không chọn thời gian, chỉ xem trước và xác nhận. Có Ẩn/Hiện lại, lịch sử như buổi.
- Lộ trình buổi đã công bố lịch vẫn xuất hiện khi tổng quan chưa công bố/đã ẩn; không phụ thuộc vào việc có overview.

### 6.7. Học viên — lộ trình và chi tiết

```text
CHƯƠNG TRÌNH HSK 1
Tổng quan khóa học (nếu đã công bố)
Buổi tiếp theo: Buổi 04 · 19:00, 14/12
----------------------------------------------------------------
01 你好             Đã diễn ra · Có nội dung          [Xem]
02 ...              Đã diễn ra · Có nội dung          [Xem]
03 ...              Sắp học · Có nội dung             [Xem]
04 ...              Sắp học · Dự kiến mở 13/12 19:00   [Khóa]
05 ...              Sắp học · Nội dung chưa mở         [Khóa]
----------------------------------------------------------------
Tài liệu giáo viên đã chia sẻ (nếu có quyền)
```

- Mã/tên công khai lấy từ lịch. Nếu đã có snapshot, có thể dùng tiêu đề snapshot thay tên lịch trong chi tiết; không lấy draft title. Không hiện “Giáo viên chưa soạn”, số phiên bản nháp, trạng thái autosave hay tên người sửa.
- Buổi chưa mở vẫn chọn được để xem thông tin lịch, trạng thái mở, tài liệu được chia sẻ độc lập. Không cần route 403 khi chỉ chọn card lịch; API chi tiết nội dung chưa mở trả trạng thái an toàn, không payload nháp.
- Trạng thái “Đã diễn ra” dựa vào lịch, không coi có snapshot là đã học/đã tham dự. Không tự thêm phần trăm học tập nếu chưa có định nghĩa tiến độ; nếu hiện tiến độ, ghi rõ “Số buổi đã hoàn thành theo lịch”, không phải chuyên cần.
- Khi có nội dung, hiện đúng 5 trường công khai; trường trống ẩn cả heading; không xuất hiện section các bước dạy, ghi chú giáo viên.
- Khi đến giờ: nếu server chưa công bố, không mở giả từ timer client. SSE/refetch; khi tab mất kết nối, tải lại khi reconnect/focus; có nút “Tải lại”. Nếu bị ẩn/thu hồi khi đang xem, xóa dữ liệu cũ khỏi UI và cache, chuyển sang màn chưa mở/không quyền.
- Lỗi tải không được diễn giải là “chưa có nội dung”. Có loading skeleton, lỗi tải + thử lại, empty state, trạng thái không quyền riêng.
- Mobile ưu tiên buổi gần nhất; thanh trước/sau giữ hành vi hiện tại và không che nội dung. Nếu deep link buổi bị hủy/không quyền, thông báo “Buổi này không còn khả dụng” rồi về Tổng quan; không show draft.

### 6.8. Lịch sử công bố và microcopy

Lịch sử giáo viên theo thời gian giảm dần, phân trang 20 dòng, có xem snapshot công khai của từng revision, sự kiện hẹn/thay thế/hủy/ẩn/hiện, người thực hiện hoặc “Hệ thống”, thời điểm, lý do. Không có nội dung riêng trong audit event. Không có thao tác sửa/xóa lịch sử. Không cần so sánh diff phức tạp V1; hiển thị bản hiện hành và bản được chọn ở hai chế độ xem.

| Tình huống                | Nội dung VI đề xuất                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Autosave xong             | “Đã lưu bản soạn. Học viên chưa thấy thay đổi này.”                                                               |
| Đang xem bản cũ           | “Học viên đang xem bản công bố trước đó.”                                                                         |
| Lịch chờ và bản soạn khác | “Nội dung đã sửa chưa nằm trong bản đã hẹn. Thay bản đã hẹn nếu muốn công bố nội dung mới.”                       |
| Mốc quá khứ               | “Thời điểm này đã qua. Công bố ngay hoặc chọn giờ khác.”                                                          |
| Hủy lịch                  | “Hủy lịch công bố? Nội dung đang hiển thị (nếu có) không thay đổi.”                                               |
| Ẩn                        | “Học viên sẽ không còn xem nội dung này. Tài liệu đã chia sẻ không bị thu hồi. Bản công bố được giữ để hiện lại.” |
| Hiện lại                  | “Hiện lại bản đã công bố trước đó, không dùng bản đang soạn.”                                                     |
| Lịch chờ bị hủy           | “Lịch công bố đã bị hủy vì buổi học/lớp không còn đủ điều kiện.”                                                  |
| Xung đột                  | “Nội dung hoặc trạng thái công bố đã thay đổi ở thiết bị khác. Kiểm tra lại trước khi xác nhận.”                  |
| Học viên chưa mở          | “Nội dung buổi học chưa mở. Bạn vẫn có thể xem lịch và tài liệu đã được chia sẻ.”                                 |

Tất cả chuỗi đưa vào `frontend/i18n/src/...`, VI/EN/zh-CN đầy đủ; ngày giờ dùng format locale hiện hành. Không hardcode tiếng Việt ở component, không dùng toast duy nhất cho lỗi cần người dùng xử lý.

## 7. Thiết kế dữ liệu đề xuất

### 7.1. Sơ đồ quan hệ logic

```mermaid
erDiagram
  CLASSROOM ||--o| PROGRAM_POLICY : config
  CLASSROOM ||--o| CLASS_SYLLABUS : draft
  CLASSROOM ||--o| SYLLABUS_PUBLICATION : pointer
  SYLLABUS_PUBLICATION ||--o{ SYLLABUS_PUBLIC_REVISION : history
  LESSON ||--o| LESSON_PLAN : draft
  LESSON ||--o| LESSON_PLAN_PUBLICATION : pointer
  LESSON_PLAN_PUBLICATION ||--o{ LESSON_PLAN_PUBLIC_REVISION : history
  LESSON_PLAN_PUBLICATION ||--o{ LESSON_PLAN_RELEASE : requests
  LESSON_PLAN_PUBLIC_REVISION ||--o{ LESSON_PLAN_RELEASE : frozen_content
```

Tên logic đề xuất; có thể dùng tên Prisma PascalCase tương ứng. Không tạo bảng tổng quát kiểu polymorphic `targetType/targetId` mất foreign key. Hai loại nội dung có snapshot riêng, tái sử dụng domain helper và service pattern.

### 7.2. Các bảng và constraints

**`ClassProgramPolicy`** (tùy chọn một dòng mỗi lớp): `workspaceId`, `classId`, `defaultMode` (MANUAL/BEFORE_START/AT_START/ON_COMPLETION), `defaultOffsetMinutes` nullable chỉ với BEFORE_START, `version`, `updatedAt`, `updatedById`. Không dòng = MANUAL/version 0. Unique `(workspaceId,classId)`; FK composite đến Classroom. Version CAS cho cập nhật.

**`LessonPlanPublication`** (một con trỏ mỗi buổi): `workspaceId`, `lessonId`, `visibility` NEVER/VISIBLE/HIDDEN, `currentRevisionId` nullable, `version` bắt đầu 0, `lastRevisionNo` bắt đầu 0, `publishedAt` nullable (lần hiển thị gần nhất), `updatedAt`, `updatedById` nullable cho SYSTEM. Khóa theo `(workspaceId,lessonId)`; FK composite đến Lesson. Current revision phải cùng workspace và lesson; `NEVER` thì null, VISIBLE/HIDDEN thì non-null. Không dùng currentRevisionId từ client làm nguồn sự thật.

**`LessonPlanPublicRevision`**: `id`, `workspaceId`, `lessonId`, `revisionNo`, `sourceDraftVersion`, 5 trường công khai (cùng giới hạn hiện có), `contentHash` (sha256 chuẩn hóa, phục vụ so sánh/no-op; không dùng làm quyền), `createdAt`, `createdById` (nullable chỉ migration SYSTEM có provenance), `origin` MANUAL/SCHEDULED/MIGRATION. Unique `(workspaceId,lessonId,revisionNo)` và `(workspaceId,lessonId,id)` cho FK composite. Bất biến nội dung, không update; snapshot pending chưa được học viên truy cập nếu chưa là current. Không có columns steps/teacherNote. Không lưu toàn bộ JSON từ draft.

**`LessonPlanRelease`**: `id`, `workspaceId`, `lessonId`, `revisionId` (FK composite đến revision), `mode` BEFORE_START/AT_START/ON_COMPLETION/FIXED_TIME, `offsetMinutes` nullable, `fixedAt` nullable, `dueAt` nullable (ON_COMPLETION chưa hoàn thành = null), `status` PENDING/PUBLISHED/CANCELLED/SUPERSEDED/FAILED, `requestedById`, `createdAt`, `updatedAt`, `finishedAt`, `reasonCode`, `attemptCount`, `nextAttemptAt`, `lastErrorCode` (không raw payload). Unique partial index `(workspaceId,lessonId) WHERE status='PENDING'`. Index due worker `(nextAttemptAt,dueAt,id)` partial cho PENDING, và index `(workspaceId,lessonId,createdAt)`. Mode constraints: BEFORE_START offset đúng range; FIXED_TIME fixedAt; các mode khác null offset/fixedAt. PENDING non-completion phải có dueAt; ON_COMPLETION chỉ có dueAt sau sự kiện hoàn thành.

**`ClassSyllabusPublication`**: tương tự con trỏ bài, khóa `(workspaceId,classId)`, không có pending release. **`ClassSyllabusPublicRevision`**: revisionNo, sourceDraftVersion, overview, contentHash, origin, createdAt/byId. Immutable. Unique/FK composite tương tự.

**Audit:** dùng `AuditEvent` hiện có nếu đáp ứng lưu lịch sử bất biến, phân trang theo target và quyền; sự kiện `m04.program.publication.*`, `m04.program.syllabus.*`, policy change. Metadata chỉ gồm lessonId/classId, revisionNo/id, mode, dueAt, reason code, publication version, actor; không chứa nội dung nháp hay ghi chú. Nếu audit retention hiện hành ngắn hơn yêu cầu lịch sử, lưu event domain append-only riêng (chốt sau khi kiểm tra retention, không tạo song song không cần thiết). V1 phải có lịch sử xem được các lần thay đổi tối thiểu trong vòng đời lớp; giữ theo quy tắc retention đã duyệt của dự án.

### 7.3. Tính nhất quán và bảo mật schema

- Mọi bảng tenant mới có RLS ENABLE + FORCE, policy cho teacher workspace, system worker scope tương ứng, không grant direct SELECT cho student. FK composite theo workspace để ngăn gắn revision từ lớp khác.
- Dùng trigger/constraint bảo vệ revision bất biến và publication pointer hợp lệ; xem cách M04 hiện tại xử lý bất biến DocumentVersion. Worker không được ghi ngoài workspace đang xử lý.
- `LessonPlanRelease` là nguồn sự thật cho yêu cầu đang chờ, không thêm một pending pointer không cần thiết. Tính pending bằng query/index; status transition CAS trong transaction.
- Không xóa cứng revision khi ẩn, hủy hẹn hoặc superseded. Xóa dữ liệu cuối vòng đời theo quy trình xóa workspace/lesson hợp lệ đã có, không để FK orphan. Bổ sung test cascade/retention phù hợp quy tắc buổi nháp bị xóa; buổi nháp chưa bao giờ được tạo snapshot mới.
- Không tạo snapshot chỉ vì mở trang, preview, autosave hoặc đổi policy. Chỉ tạo khi confirm publish/schedule hoặc migration.
- Mỗi snapshot mang sourceDraftVersion để trace, nhưng so sánh public hash để tránh tạo revision khi chỉ sửa phần riêng.

## 8. API contracts và projection

Giữ các endpoint GET/PUT plan/syllabus, copy/template hiện có. Thêm endpoint theo cấu trúc `/api/m04`. Tên route dưới đây là đề xuất nhất quán, dùng auth/validation/error wrapper của repo. Không tạo route nghiệp vụ mới ngoài danh sách này.

| Method + path (tiền tố `/api/m04`)                          | Vai trò | Mục đích                                                                       |
| ----------------------------------------------------------- | ------- | ------------------------------------------------------------------------------ |
| GET `/classes/{classId}/program`                            | GV      | Danh sách buổi + summary công bố + policy, không trả snapshot đầy đủ từng buổi |
| GET `/lessons/{lessonId}/plan`                              | GV      | Draft, quyền ghi, publication summary, current/pending snapshot nếu cần        |
| GET `/classes/{classId}/syllabus`                           | GV      | Draft, version, trạng thái công bố và snapshot hiện hành                       |
| PUT `/classes/{classId}/program-policy`                     | GV      | Cập nhật mặc định, expectedVersion                                             |
| POST `/classes/{classId}/program-publication/preview`       | GV      | Preview một hoặc nhiều buổi, không ghi DB                                      |
| POST `/classes/{classId}/program-publication/actions`       | GV      | Mutation atomic 1–50 buổi; cùng service cho đơn và lô                          |
| GET `/lessons/{lessonId}/plan/publications`                 | GV      | Lịch sử phân trang; snapshot được chọn qua query revisionId                    |
| POST `/classes/{classId}/syllabus/publication/preview`      | GV      | Preview tổng quan, không ghi DB                                                |
| POST `/classes/{classId}/syllabus/publication/actions`      | GV      | Công bố/ẩn/hiện tổng quan, expected versions                                   |
| GET `/classes/{classId}/syllabus/publications`              | GV      | Lịch sử tổng quan                                                              |
| GET `/me/classes/{membershipId}/program`                    | HV      | Lộ trình, tổng quan và summary/chi tiết được phép                              |
| GET `/me/classes/{membershipId}/program/lessons/{lessonId}` | HV      | Chi tiết bản công bố theo membership; không trả draft                          |

V1 giữ route học viên hiện hữu, tối ưu DTO để không tải toàn bộ text 20–200 buổi khi chỉ cần lộ trình. Endpoint detail mới được dùng bởi tab học viên; triển khai contract migration tương thích hoặc release đồng bộ web/backend, test route cũ không bị lộ. Không thêm endpoint public không auth.

### 8.1. Preview và xác nhận

Ví dụ request preview (JSON):

```json
{
  "action": "SCHEDULE",
  "items": [
    {
      "lessonId": "lesson_12",
      "expectedDraftVersion": 7,
      "expectedPublicationVersion": 2,
      "expectedLessonVersion": 4
    }
  ],
  "release": { "mode": "BEFORE_START", "offsetMinutes": 1440 },
  "replacePending": false
}
```

Action enum: `PUBLISH_NOW`, `SCHEDULE`, `RESCHEDULE`, `REPLACE_PENDING_CONTENT`, `CANCEL_PENDING`, `HIDE`, `SHOW_EXISTING`. Với RESCHEDULE dùng revision pending cũ, chỉ thay mốc; REPLACE_PENDING_CONTENT chốt draft mới và giữ mốc/chế độ cũ nếu vẫn hợp lệ. PUBLISH_NOW/SCHEDULE có pending thì `replacePending=true` phải được xác nhận trong UI. HIDE hủy pending theo D14; SHOW_EXISTING không tạo bản mới, không cho nếu chưa từng công bố. Preview có thể ghi rõ action không cần draftVersion đối với ẩn/hiện/hủy/đổi mốc giữ bản chốt; vẫn bắt buộc publicationVersion và lessonVersion. Không vô hiệu hóa ẩn chỉ vì autosave đang lỗi; ẩn là hành động độc lập, không gửi draft.

Response preview minh họa:

```json
{
  "eligible": true,
  "previewToken": "opaque-signed-token",
  "expiresAt": "2026-12-12T05:05:00Z",
  "serverNow": "2026-12-12T05:00:00Z",
  "items": [
    {
      "lessonId": "lesson_12",
      "code": "B12",
      "eligible": true,
      "dueAt": "2026-12-13T12:00:00Z",
      "mode": "BEFORE_START",
      "expectedDraftVersion": 7,
      "expectedPublicationVersion": 2,
      "expectedLessonVersion": 4,
      "willReplacePending": false,
      "willKeepCurrentVisible": true,
      "publicPreview": {
        "title": "Bai 12",
        "objectives": "...",
        "preparation": "...",
        "content": "...",
        "studentNotes": "..."
      }
    }
  ]
}
```

- Token ký bằng cơ chế signing hiện có, TTL đề xuất 5 phút; bind actor/workspace/class/action/items sorted, expected versions, normalized params, content hashes, preview-time eligibility. Không cần lưu nội dung vào token, không log token. Server phải đọc lại tất cả quyền/versions/condition; token không là grant. Không lấy nội dung snapshot từ client request.
- Nếu preview không đủ điều kiện trả lý do từng item, không cấp token thực thi. Preview không tạo revision. Giới hạn batch và payload để tránh lạm dụng; preview response đầy đủ text chỉ cho đơn; batch trả title, excerpt ngắn và hash, xem chi tiết từng buổi bằng GET đã có. UI batch giải thích đang chốt đúng bản đã lưu.
- Execute gửi lại body preview + token và `Idempotency-Key` (UUID hợp lệ). Cùng key/cùng canonical request → trả kết quả cũ; khác request → conflict. Dedupe trong transaction hoặc cơ chế idempotency repo đang dùng; không tạo lại snapshot khi retry. TTL idempotency dùng convention hiện có, test mất response. GET trạng thái sau lỗi mạng trước khi đổi key.
- HTTP success trả summary/version/revisionNo/dueAt; không tự lấy kết quả client dự đoán để hiện đã công bố. GET sau mutation hoặc invalidate query tương ứng.
- API tổng quan tương tự với expectedSyllabusVersion/expectedPublicationVersion/expectedClassVersion; chỉ action PUBLISH_NOW/HIDE/SHOW_EXISTING. Preview/publish public overview không rỗng.

### 8.2. DTO học viên — whitelist bắt buộc

```json
{
  "class": { "id": "class_1", "name": "HSK 1" },
  "overview": {
    "visibility": "VISIBLE",
    "content": "...",
    "publishedAt": "2026-12-12T05:00:00Z"
  },
  "lessons": [
    {
      "id": "lesson_1",
      "code": "B01",
      "title": "Chao hoi",
      "startsAt": "...",
      "endsAt": "...",
      "timezone": "Asia/Ho_Chi_Minh",
      "status": "COMPLETED",
      "contentStatus": "OPEN",
      "publishedTitle": "..."
    },
    {
      "id": "lesson_2",
      "code": "B02",
      "title": "Gioi thieu",
      "startsAt": "...",
      "endsAt": "...",
      "timezone": "Asia/Ho_Chi_Minh",
      "status": "SCHEDULED",
      "contentStatus": "SCHEDULED",
      "releaseAt": "2026-12-13T12:00:00Z"
    }
  ]
}
```

Chi tiết: `contentStatus` OPEN/LOCKED/SCHEDULED/WAITING_COMPLETION/WAITING_PROCESSING; chỉ OPEN có `content` chứa 5 trường công khai + `publishedAt`. LOCKED không có body, hash, revision ID, draft metadata, bước dạy, lịch sử. Với pending lần đầu có thể lộ mốc công bố đã xác nhận; pending update không lộ mốc khi snapshot cũ OPEN. Khi không có quyền membership trả 404 chứ không lộ lịch. Với buổi đã hủy/không thuộc tập lộ trình trả 404. Tổng quan LOCKED không có `content`; class info vẫn trả theo quyền.

### 8.3. SQL projection và phòng chống rò rỉ

- Thay `member_lesson_plans()` hoặc thêm v2 cùng cập nhật function cũ để **mọi đường đọc** chỉ join con trỏ VISIBLE và public revision; không JOIN LessonPlan draft từ student projection. `member_class_syllabus()` tương tự. Nếu giữ shape cũ để rollback, trường `steps` luôn `[]`, public fields lấy snapshot và rỗng khi khóa; tuyệt đối không fallback draft khi chưa có snapshot.
- Dùng `m04_member_access` như hiện tại, cutoff SNAPSHOT, filter `l.publishedAt IS NOT NULL` và trạng thái hợp lệ. Security definer set search_path cố định, revoke PUBLIC, grant tối thiểu như migration hiện hữu; không cấp quyền bảng mới trực tiếp cho học viên.
- API list/detail/legacy/print/download/SSR/RSC phải kiểm quyền server; không chỉ ẩn CSS. Không truyền hidden data trong server component props, preload, cache hydration, error details hoặc telemetry. Cùng một helper projection cho preview giáo viên nhưng preview không tái sử dụng endpoint student để truy cập nháp.
- Student authenticated content dùng private/no-store hoặc quy ước cache có tenant+identity và invalidation chắc chắn. Không cache public/CDN; xóa stale UI khi revoke/hide và refetch lỗi 401/404. Query keys chứa membership + lesson, không dùng lessonId một mình.

### 8.4. Mã lỗi và xử lý UI

| Code đề xuất                                       |                    HTTP | Hành vi UI                                           |
| -------------------------------------------------- | ----------------------: | ---------------------------------------------------- |
| LESSON_PLAN_STALE (hiện có)                        |                     409 | Giữ draft, xử lý autosave conflict                   |
| PROGRAM_PUBLICATION_STALE                          |                     409 | Tải trạng thái mới, giữ form và chọn lại             |
| PROGRAM_LESSON_STALE                               |                     409 | Hiện lịch mới, tạo preview mới                       |
| PROGRAM_POLICY_STALE                               |                     409 | Reload policy, xác nhận lại                          |
| PROGRAM_EMPTY_PUBLIC_CONTENT                       | 422/400 theo convention | Focus nội dung học viên                              |
| PROGRAM_RELEASE_TIME_PASSED                        |                 422/400 | Đề nghị công bố ngay/chọn giờ                        |
| PROGRAM_NOT_PUBLISHABLE                            |                 409/400 | Hiện điều kiện lớp/buổi không hợp lệ                 |
| PROGRAM_PENDING_EXISTS                             |                     409 | Xác nhận thay lịch cũ                                |
| PROGRAM_NO_PENDING / PROGRAM_NO_PUBLICATION        |                     409 | Refetch trạng thái, không báo thành công giả         |
| PROGRAM_PREVIEW_EXPIRED / PROGRAM_PREVIEW_MISMATCH |                     409 | Preview lại, yêu cầu confirm                         |
| PROGRAM_BATCH_INVALID                              |                 422/400 | Danh sách item lỗi, cả lô không ghi                  |
| IDEMPOTENCY_CONFLICT (nếu convention hiện có)      |                     409 | Không tự gửi key cũ với body mới                     |
| WORKSPACE_LOCKED / UNAUTHENTICATED                 |               theo repo | Chặn ghi, giữ hoặc xóa backup đúng policy            |
| NOT_FOUND / MEMBERSHIP_NOT_FOUND                   |                     404 | Không lộ metadata                                    |
| NETWORK_ERROR / HTTP_5xx                           |               theo repo | Không mất draft; tải trạng thái trước retry mutation |

Không đổi schema lỗi toàn repo. Mã đã tồn tại phải tái sử dụng; các mã đề xuất cần đăng ký i18n/domain error catalog theo convention hiện có. Không trả error detail của workspace khác.

## 9. Luồng xử lý chuẩn — trình tự frontend/backend/database

### F01 — Soạn trước toàn khóa

1. GV mở Chương trình, chọn buổi hoặc áp mẫu. Server kiểm workspace và quyền soạn.
2. Editor tải draft/version; dùng `useVersionedAutosave`, backup scoped hiện có. Save PUT chỉ cập nhật LessonPlan; version tăng khi nội dung thực sự thay đổi theo convention.
3. Server phát SYNC draft tới giáo viên, không tới học viên. Không ghi publication, không tạo request hẹn, không đổi `Lesson.publishedAt`.
4. Học viên chỉ thấy metadata lịch nếu buổi đã công bố lịch. Nếu chưa có snapshot: LOCKED, bất kể draft đầy đủ hay rỗng.
5. Chuyển buổi, đổi tab, reload: dùng bảo vệ draft hiện có; không tự công bố trong cleanup. Mẫu/copy chỉ thay draft; cảnh báo nếu đích đã có nội dung hoặc đang hẹn; giữ bản công bố/pending không đổi.

### F02 — Công bố ngay lần đầu

```mermaid
sequenceDiagram
  participant T as Teacher UI
  participant A as Autosave API
  participant P as Publication API
  participant D as PostgreSQL
  participant S as Student UI
  T->>A: Flush draft
  A-->>T: Saved draftVersion
  T->>P: Preview with expected versions
  P->>D: Read authorized draft and states
  P-->>T: Public preview and token
  T->>P: Confirm PUBLISH_NOW and idempotency key
  P->>D: Transaction locks and revalidation
  D->>D: Insert immutable revision and set VISIBLE
  D->>D: Audit and pg_notify on commit
  P-->>T: Published summary
  D-->>S: SYNC program_changed
  S->>P: Refetch authorized content
  P-->>S: Public revision only
```

- Nếu flush thất bại, dừng trước preview; nếu preview stale, dừng trước mutation. Không gọi publish khi có unresolved conflict.
- Transaction: khóa workspace/class/lesson theo convention, đọc draft version và publication version, xác thực lesson version và điều kiện, chuẩn hóa whitelist, reject rỗng. Allocate revisionNo, tạo revision, set current pointer VISIBLE, tăng version, audit, signal trong transaction.
- Nếu cùng nội dung đã hiện và không pending thì no-op, trả unchanged=true; không phát signal trùng. Nếu có pending và đã xác nhận replace thì hủy/supersede pending trong cùng transaction, tăng version kể cả nội dung hiện hành không đổi.

### F03 — Hẹn công bố lần đầu / cập nhật

1. Flush và preview như F02, chọn mode/mốc. Hiển thị public preview và bản đang xem (nếu có).
2. Xác nhận → transaction chốt snapshot từ draft version đã xác nhận, tạo PENDING release, supersede pending cũ nếu đã đồng ý, tăng publicationVersion. **Không đổi current pointer/visibility**.
3. Nếu lần đầu, học viên thấy dự kiến mở; nếu đã có bản công bố, học viên vẫn đọc bản hiện hành. SYNC chỉ khi metadata học viên thay đổi (lần đầu hoặc trạng thái khóa/hẹn thay đổi).
4. GV sửa tiếp nội dung: pending vẫn ghim revision cũ. Nếu muốn dùng nội dung mới, chọn “Thay nội dung đã hẹn” → flush/preview/confirm, tạo revision và request thay thế. Nếu chỉ đổi giờ, dùng RESCHEDULE với revision cũ, không lấy nháp mới.
5. Worker đến hạn: F04. Nếu mốc đã qua khi tạo/thay, không tự công bố; trả lỗi chọn lại hoặc công bố ngay.

### F04 — Worker công bố đến hạn

1. Worker tìm PENDING có dueAt <= DB now và nextAttemptAt <= now, theo workspace scope; limit 50 mỗi lượt/batch scan, phân trang ổn định. ON_COMPLETION chưa có dueAt không nằm trong scan.
2. Mỗi request xử lý trong transaction riêng (không khóa cả lớp hàng loạt suốt vòng scan). Lock theo thứ tự chuẩn mục 10; re-read workspace/class/lesson/release/pointer.
3. Nếu status không còn PENDING → no-op. Nếu đã bị hủy/superseded → không publish. Nếu mốc tương đối đổi, tính lại từ lesson.startsAt, update dueAt; nếu chưa đến → no-op giữ PENDING. Nếu ON_COMPLETION nhưng lesson không còn COMPLETED → không publish, reset dueAt null nếu vẫn hợp lệ hoặc hủy theo lifecycle.
4. Nếu không đủ điều kiện (khóa, buổi hủy, class kết thúc, lịch không còn publish), chuyển CANCELLED với reason rõ, tăng publicationVersion, audit; giữ snapshot/current pointer. Nếu lỗi dữ liệu vĩnh viễn → FAILED. Không phát nội dung cho học viên.
5. Nếu đủ điều kiện: set currentRevisionId = release.revisionId, visibility VISIBLE, publishedAt = DB now, status release PUBLISHED, finishedAt, version++; audit actor SYSTEM kèm requestedById, SYNC sau commit. Không đọc draft để tạo snapshot lúc chạy.
6. Nếu lỗi transient/transaction rollback: không cập nhật pointer; ghi attemptCount/nextAttemptAt có kiểm tra status vẫn PENDING trong transaction riêng. Retry exponential 1, 2, 4, 8, 16, 30 phút (cap 30), tối đa 10 lần liên tiếp; outage toàn DB không ghi attempt nhưng scan bắt kịp khi hồi phục. Khi hết retry, FAILED + lý do an toàn; GV có thao tác hẹn/công bố lại, không sửa trực tiếp release cũ. Nếu convention retry hiện có chặt hơn thì dùng nó và ghi lại trong ADR trước code.
7. Chống trùng: status transition và pointer cùng transaction; 2 worker cạnh tranh chỉ một thành công. Không dựa vào dedupe SSE để đảm bảo dữ liệu.

### F05 — Khi hoàn thành buổi

- Với release ON_COMPLETION: hook chuyển lesson sang COMPLETED đặt dueAt = DB now trong cùng transaction, không cần polling đoán endsAt; worker chạy F04. Nếu lesson được mở lại trước khi worker xử lý, reset dueAt null trong transaction reopen; nếu đã publish, không khóa lại.
- Khi thao tác hoàn thành lớp đồng thời có buổi cuối đã hoàn thành nhưng pending ON_COMPLETION chưa chạy: UI completion preview liệt kê pending. Quy tắc V1: không ngầm công bố khi kết thúc lớp, mọi pending chưa publish bị hủy. GV có thể công bố ngay các buổi đủ điều kiện trước khi hoàn thành lớp. Không để worker ghi sau khi lớp đã COMPLETED. Đây là lựa chọn giữ nhất quán quyền M04 hiện tại.

### F06 — Sửa giáo án sau công bố

1. GV chỉnh draft; autosave lưu version mới, student vẫn đọc current revision cũ.
2. Nếu public hash khác, UI hiển thị “Có sửa đổi chưa công bố”. Nếu chỉ sửa nội bộ, không hiện nhãn đó.
3. GV chọn cập nhật ngay hoặc hẹn update; thực hiện F02/F03. Student API chỉ thay đổi sau khi pointer chuyển.
4. Không phát Notification hoặc SSE học viên từ việc gõ. Không lưu snapshot mỗi debounce.

### F07 — Ẩn, hiện lại, hủy hẹn

- Hủy hẹn: preview/confirm, PENDING → CANCELLED (USER_CANCELLED), giữ current/visibility. Nếu worker đã publish trước confirm, trả stale và nói rõ nội dung đã mở; không tự ẩn để bù.
- Ẩn: xác nhận tác động, current giữ nguyên, visibility HIDDEN, pending hủy cùng transaction. Nếu chưa từng công bố và chỉ có pending, dùng Hủy hẹn thay vì Ẩn; không tạo HIDDEN giả.
- Hiện lại: preview snapshot hiện hành đã ẩn; confirm set VISIBLE, tăng version, không tạo revision, không dùng draft mới. Nếu GV muốn nội dung mới thì chọn Công bố/cập nhật. Tài liệu giữ grant độc lập trong cả ba thao tác.
- Nếu mất mạng khi hide/cancel, UI giữ trạng thái “Chưa xác định” đến khi GET xác nhận; idempotent retry không làm ngược action.

### F08 — Hàng loạt

1. Preview và confirm theo 6.5; canonical sort ID, loại trùng trước validation hoặc reject duplicate rõ ràng (chốt reject duplicate).
2. Transaction khóa class và các Lesson theo thứ tự ID ổn định. Revalidate hết items trước khi thay đổi. Nếu bất kỳ item stale, trả danh sách ID lỗi và rollback toàn bộ.
3. Thực hiện action từng item trong transaction, ghi audit mỗi item, gộp một SYNC cho lớp (không gửi 50 tín hiệu mỗi học viên).
4. Một item no-op hợp lệ không làm cả lô fail; trả changed/unchanged count. Item không đủ quyền/trạng thái phải fail toàn lô.

### F09 — Học viên xem chương trình

1. GET program với membershipId của mình. Server projection xác thực và trả metadata an toàn.
2. Chọn buổi: GET detail; nếu OPEN render snapshot; nếu LOCKED/SCHEDULED/WAITING_* render trạng thái và lịch, tài liệu độc lập.
3. Nhận SYNC program/schedule/membership/documents → invalidate phù hợp và refetch; không lấy nội dung từ event payload. Hết phiên/thu hồi → xóa cache và chuyển hướng/hiện không quyền.
4. Học viên PAUSED/COMPLETED đọc theo `m04_member_access`, không thêm quyền ghi hoặc vào lớp. Không tự đánh dấu học viên đã học vì họ mở nội dung.

### F10 — Tổng quan lớp

- Autosave overview riêng; học viên không thấy bản nháp. Preview → chốt snapshot → công bố ngay; cập nhật/ẩn/hiện như F02/F06/F07, không có worker/hẹn giờ. Nếu overview rỗng, không cho publish; muốn gỡ thì dùng Ẩn. Lộ trình và tài liệu lớp vẫn theo quyền riêng.

## 10. Đồng thời, realtime, lifecycle và hiệu năng

### 10.1. Locking và version — bắt buộc

- Đọc kỹ transaction/lock order M02/M03 (`teacherTransaction`, `withCapacityLock`, lifecycle hooks) trước khi code. Dùng cùng thứ tự khóa hiện có: guard workspace → class lock theo cơ chế M02 → Lesson rows sắp ID → publication/release/draft rows. Không thêm một lock order ngược ở M04. Nếu workspace/class status được bảo vệ bằng lock khác trong repo, tích hợp helper hiện hữu và chứng minh race bằng test; không chỉ đọc status rồi ghi.
- Mọi mutation công bố và các đường ghi draft (save/copy/template) phải phối hợp cùng khóa Lesson hoặc optimistic CAS có bảo đảm draft không đổi giữa kiểm version và snapshot insert. Chọn serialize qua Lesson lock, không dùng mỗi `SELECT version` không khóa. Syllabus tương tự với class lock. Transaction chỉ lấy dữ liệu/ghi DB, không gọi mạng bên ngoài.
- Preview không khóa dài, execute revalidate actor, class/lesson status/version, publicationVersion, draftVersion nếu chốt mới. `publicationVersion` tăng cho mọi thay đổi pointer/pending/visibility (kể cả hủy do lifecycle). `Lesson.version` vẫn do M03 quản lý; không tăng chỉ vì autosave/publish.
- Đổi lịch, complete, reopen, cancel, restore, class complete/archive, workspace lock phải tham gia cùng lifecycle contract. Worker không được publish nếu transaction khác đã làm điều kiện không hợp lệ; thứ tự lock quyết định thắng hợp lệ. Nếu worker thắng trước cancel, bản được ghi nhưng projection ẩn sau cancel; nếu cancel thắng, worker no-op.
- Không lock nhiều lesson không theo thứ tự; không giữ lock khi gọi toast, SSE client, storage hoặc Google API. Test deadlock/transaction retry theo convention repo.
- Idempotency chống double-click, retry sau timeout. Không dùng client clock, UUID từ frontend chỉ là key chứ không là quyền.
- Phiên bản source cho snapshot chỉ để audit; hash dùng no-op; không cho client sửa revision cũ. Không tăng version vì đọc/preview/refetch.

### 10.2. Lifecycle matrix

| Sự kiện M02/M03          | Bản soạn                                  | Pending                                 | Current đã công bố          | Học viên                                       |
| ------------------------ | ----------------------------------------- | --------------------------------------- | --------------------------- | ---------------------------------------------- |
| Tạo buổi nháp            | Có thể soạn                               | Không                                   | Không                       | Không thấy buổi                                |
| Công bố lịch             | Giữ                                       | Không tự tạo                            | Giữ nếu legacy              | Thấy metadata                                  |
| Đổi tên lịch             | Giữ                                       | Giữ                                     | Không đổi nội dung          | Tên lịch cập nhật; snapshot title không tự đổi |
| Đổi giờ tương đối        | Giữ                                       | Recompute dueAt                         | Giữ                         | Mốc dự kiến cập nhật                           |
| Đổi giờ FIXED_TIME       | Giữ                                       | Giữ instant                             | Giữ                         | Hiển thị theo timezone                         |
| Hoàn thành buổi          | Giữ                                       | ON_COMPLETION → đến hạn                 | Giữ                         | Cập nhật lịch; mở khi worker commit            |
| Mở lại buổi              | Giữ                                       | ON_COMPLETION chưa publish → dueAt null | Giữ                         | Không tự khóa                                  |
| Hủy buổi                 | Giữ read-only                             | CANCELLED                               | Giữ pointer                 | Không hiện buổi                                |
| Khôi phục buổi           | Giữ                                       | Không phục hồi pending                  | Giữ VISIBLE/HIDDEN chủ động | Hiện lại bản cũ nếu đủ quyền                   |
| Kết thúc lớp             | Giữ read-only                             | CANCELLED tất cả chưa chạy              | Giữ                         | Theo quyền M04 snapshot                        |
| Mở lại lớp               | Cho soạn nếu ACTIVE                       | Không hồi sinh                          | Giữ                         | Theo quyền hiện hành                           |
| Archive lớp              | Read-only                                 | Hủy nếu còn                             | Giữ                         | Theo quyền hiện hành                           |
| Workspace khóa           | Read-only theo policy                     | Hủy khi hook/worker phát hiện           | Giữ                         | Theo quyền hiện hành                           |
| Workspace mở khóa        | Theo class status                         | Không hồi sinh                          | Giữ                         | Theo quyền hiện hành                           |
| Clone lớp/buổi, copy/mẫu | Nội dung soạn mới nếu luồng hiện hữu copy | Không copy                              | Không copy                  | Chỉ lộ trình khi lịch được công bố             |
| Xóa buổi nháp            | Theo M03, không orphan                    | Không có hợp lệ                         | Không có hợp lệ             | Không ảnh hưởng                                |

**Workspace lock:** tích hợp hook/lệnh khóa để hủy pending của workspace (theo lô nếu cần, nhưng phải bảo đảm không thể chạy trước khi hoàn thành kiểm quyền). Nếu hạ tầng khóa chưa có hook, worker kiểm trạng thái và version/epoch khóa; không để chu kỳ khóa rồi mở khóa ngắn giữa hai tick làm lịch cũ tự chạy. Phải có test khóa → mở trước tick. Giải pháp V1 ưu tiên hủy pending trong transaction khóa, cập nhật bằng query theo workspace, audit summary + trạng thái từng release.

**Class completion:** thêm số lượng/lý do pending vào completion-preview hiện có. Không chặn kết thúc lớp bắt buộc chỉ vì pending; xác nhận rõ các lịch sẽ bị hủy. Không tự gửi công bố để giải phóng việc chờ.

### 10.3. Realtime — phân biệt draft và publication

| Sự kiện                       | Người nhận                        | Topic                | Khi nào                                                                      |
| ----------------------------- | --------------------------------- | -------------------- | ---------------------------------------------------------------------------- |
| `program_draft_changed` (mới) | GV của workspace/lớp theo quyền   | program              | Save/copy/apply template/overview draft                                      |
| `program_changed` (giữ)       | GV + HV còn quyền theo projection | program              | Publish, update, hide/show, thay đổi trạng thái hẹn lần đầu có thể nhìn thấy |
| `schedule_changed` (giữ)      | GV/HV theo rule hiện có           | schedule             | M03 đổi lịch/trạng thái                                                      |
| membership/documents hiện hữu | Theo rule hiện tại                | membership/documents | Không thay nghiệp vụ                                                         |

- `signalSync` chỉ gửi ID và kind, sau commit thông qua pg_notify; không gửi text, revision body, teacherNote, hash. Thêm kind mới vào `realtime/catalog.ts`; giữ `program_changed` tương thích. Worker actor SYSTEM phải xác định đúng GV nhận tín hiệu, không dùng system ID làm user recipient.
- Save draft không gọi `signalClassChanged` tới học viên nữa; giữ multi-tab refresh GV. Khi hẹn update có bản OPEN, chỉ GV cần metadata pending; học viên không cần refetch trừ thay đổi visible state. Dùng một helper tính ảnh hưởng projection để tránh bắn nhầm đối tượng.
- SSE chỉ là invalidation hint, không là quyền hoặc hàng đợi đảm bảo. Refetch khi reconnect/focus theo hook hiện có; hẹn giờ dùng polling nhẹ tại màn LOCKED đã đến hạn (ví dụ mỗi 30–60 giây trong 5 phút rồi dừng/hiện tải lại), không polling mọi buổi cả ngày.
- `useVersionedAutosave` giữ bản đang soạn trước realtime; nếu public revision đổi từ thiết bị khác thì cập nhật summary/public preview độc lập, không remount làm mất draft. Khi confirm stale, không tự ghi đè.
- Không tạo Notification row, email hay âm Pinky cho mọi release V1. Nếu sau này bổ sung thông báo, dùng outbox + dedupe releaseId, opt-in riêng và không thay semantics SYNC.

### 10.4. Hiệu năng và quan sát

- List program dùng select metadata, trạng thái publication và hash, không tải toàn bộ snapshot text từng buổi; detail lazy load. Không N+1 trên mỗi buổi. Tính số liệu batch từ query join/group phù hợp.
- Worker dùng index PENDING/dueAt, batch giới hạn, không full scan toàn bộ lesson. Gộp SSE batch một lớp. Dùng existing scheduler, không tạo cron riêng theo từng buổi.
- Log structured: action, workspaceId/classId/lessonId/releaseId, outcome, elapsed, errorCode; không log nội dung/preview token. Metric đề xuất pending count, due lag, failed/cancelled count, conflict rate, số publish no-op, thời gian query. Không thêm hạ tầng monitoring mới bắt buộc chỉ để làm feature.
- Mục tiêu nghiệm thu đề xuất: 200 buổi/lớp, 50 buổi batch, không N+1; p95 detail API < 300ms và batch 50 < 2s trên môi trường tải đã ghi rõ; release bình thường <= 2 phút; không mất bản soạn trong regression. Đây là mục tiêu đo, không phải số đo hiện tại.

## 11. Migration và triển khai — không làm mất nội dung đang xem

### 11.1. Vì sao cần migration riêng

Q06 hiện tại cho học viên đọc draft trực tiếp (trừ teacherNote). Nếu chuyển sang snapshot mà không backfill, toàn bộ nội dung cũ có thể biến mất. Nếu backfill mọi LessonPlan, buổi nháp có thể bị lộ sau khi công bố lịch. Vì vậy migration chỉ chốt nội dung đã thuộc diện công khai cũ, không tạo lịch hẹn tự động.

### 11.2. Backfill deterministic

1. Kiểm tra backup DB/R2 theo quy trình repo, thống kê trước migrate: số lớp, plan, syllabus; số plan có public fields không rỗng, số có publishedAt, số buổi hủy, số chỉ có steps/teacherNote. Không xuất text riêng vào log.
2. Tạo bảng/index/FK/RLS/constraints theo hướng additive; tạo model Prisma và schema domain.
3. Với LessonPlan có lesson.publishedAt khác null và trạng thái SCHEDULED/COMPLETED/CANCELLED: nếu 5 trường công khai không rỗng, tạo revisionNo=1, sourceDraftVersion hiện hành, origin=MIGRATION, publication VISIBLE. Buổi CANCELLED vẫn bị projection ẩn; khi restore, hành vi tương ứng bản cũ từng có thể xem. Không khẳng định biết chính xác nội dung học viên từng đọc trước hủy; backfill lấy dữ liệu tại thời điểm migration, có provenance rõ. Buổi DRAFT hoặc chưa publishedAt không tạo snapshot. Nếu chỉ có steps/teacherNote thì không snapshot, GV vẫn giữ nguyên nội dung soạn.
4. Với ClassSyllabus có overview không rỗng: tạo snapshot MIGRATION, VISIBLE, vì projection cũ đã cho đọc overview theo quyền lớp. Không mở thêm quyền membership.
5. Không copy steps/teacherNote sang public revision. Đây là thay đổi có chủ đích: trước đây steps từng công khai, sau migration thuộc giáo án nội bộ. Báo GV trong release note, có thể chuyển phần thật sự dành học viên sang `content` rồi công bố lại; không tự ghép steps vì ghi chú bước có thể chứa đáp án. Không xóa steps khỏi draft.
6. Không thêm pending release cho dữ liệu cũ, default policy MANUAL. Không phát Notification/SSE hàng loạt lúc backfill. `publishedAt` snapshot migration là thời điểm chuyển đổi (không giả mạo ngày công bố lịch hoặc thời gian GV xác nhận); UI history ghi “Chuyển từ nội dung hiện có”.
7. Cập nhật SQL projection student ngay trong migration cutover, kể cả function cũ nếu còn caller. So sánh count/check invariants trước/ sau; test migration với fixture đa workspace, canceled/draft/paused/completed/locked, public-empty và steps riêng.
8. Chạy migration trong transaction SQL nếu các lệnh hỗ trợ; bảo đảm không có cửa sổ khi function cũ đọc draft sau cutover. Không chỉnh sửa migration cũ đã áp dụng. Thêm migration mới có tên theo quy ước repo.

### 11.3. Rollback và release plan

- Dù schema có thể additive, semantics quyền đọc đã thay đổi; đánh dấu migration cutover `-- @rollback unsafe: old program code cannot enforce publication lifecycle after cutover` theo quy tắc `migration-safety.test.ts`. Không tự quay về binary cũ nếu không chứng minh đầy đủ an toàn; dùng forward fix hoặc quy trình phục hồi snapshot được chủ dự án xác nhận.
- Giữ shape SQL function cũ nếu khả thi để old reader không lộ draft: chỉ snapshot, steps=[], không fallback. Đây là defense-in-depth, **không** coi old writer/scheduler tương thích nghiệp vụ. Kiểm thử trực tiếp old function và role học viên.
- Tránh rolling window có old worker/web ghi lifecycle không biết pending: deployment maintenance/quiesce writes và stop worker cũ theo quy trình hiện hành, backup, migrate, start web+worker mới, smoke test, rồi mở ghi. Không tự thay deploy production nếu chưa duyệt. Không cần feature flag cho quyền bảo mật (không cho bật lại đường đọc draft); nếu dùng flag UI, projection vẫn an toàn.
- CI green đúng SHA trước deploy, chạy integration/E2E và kiểm tra rollback/migration rehearsal phù hợp unsafe marker; test restore thật trên dữ liệu giả lập. Không dựa vào chỉ health endpoint.
- Smoke test sau deploy trên workspace test: tạo lớp/buổi, save draft không lộ, publish, sửa draft không lộ, hide, schedule, kiểm student API; xác minh worker tick và DB/R2 backup. Không dùng dữ liệu học viên thật để thử destructive flow.
- Nếu rollback cần restore DB: phải hiểu mất ghi sau snapshot; giữ DB cũ để đối chiếu, không phục hồi tự động không xác nhận. Tệp R2 không thay đổi bởi feature này nhưng restore tổng thể phải theo quy trình hiện có.
- Cập nhật tài liệu README/trạng thái, ADR 0013/Q06, design M04, realtime catalog, M05 tham chiếu công bố, release notes. Không cập nhật Accepted trước khi chủ dự án duyệt.

## 12. Ma trận luồng ngoại lệ — yêu cầu bắt buộc

| ID   | Tình huống                                 | Kết quả mong đợi                                                     |
| ---- | ------------------------------------------ | -------------------------------------------------------------------- |
| EX01 | Soạn 20 buổi, lịch đã công bố              | Không tự mở bất kỳ draft nào                                         |
| EX02 | Save error / mất mạng                      | Giữ backup theo cơ chế hiện có; không publish                        |
| EX03 | Conflict hai thiết bị khi save             | Giữ draft và lựa chọn xử lý; flush false, không publish              |
| EX04 | Preview V7, thiết bị khác save V8          | 409; yêu cầu preview lại; không công bố V8 ngoài ý muốn              |
| EX05 | Hai thiết bị cùng confirm publish          | Chỉ một mutation hợp lệ hoặc idempotent replay; không revision trùng |
| EX06 | Nhấn hai lần / response mất                | Cùng idempotency key trả cùng kết quả; GET đối chiếu                 |
| EX07 | Hẹn V1 rồi save V2                         | Worker chỉ publish V1; V2 còn chưa công bố                           |
| EX08 | Đã công bố V1, hẹn V2                      | HV tiếp tục đọc V1 tới lúc V2 commit                                 |
| EX09 | Đang hẹn V2, chỉ đổi giờ                   | Giữ revision V2, tạo request thay thế; không đọc draft V3            |
| EX10 | Thay snapshot đang hẹn                     | Yêu cầu chốt lại draft; pending cũ SUPERSEDED                        |
| EX11 | Hủy hẹn khi worker đang xử lý              | Lock quyết định; nếu đã mở trả stale, không tự ẩn                    |
| EX12 | Ẩn khi có pending update                   | HIDDEN và pending CANCELLED atomic; tài liệu không đổi               |
| EX13 | Hiện lại khi draft đã khác                 | Hiện đúng snapshot cũ; không tự publish draft                        |
| EX14 | Chỉ sửa ghi chú riêng/steps                | Không tăng revision công khai, không SSE HV                          |
| EX15 | Public fields toàn trắng                   | Chặn publish; không coi private note là content                      |
| EX16 | Xóa hết trường công khai khi V1 đang mở    | V1 còn xem; muốn gỡ phải Hide                                        |
| EX17 | Buổi chưa công bố lịch                     | Cho soạn nếu quyền hợp lệ; chặn hẹn/publish                          |
| EX18 | Lớp nháp                                   | Cho soạn; không công bố tổng quan/nội dung                           |
| EX19 | Buổi đổi giờ sớm hơn                       | Recompute mốc relative; nếu đã đến hạn thì worker xử lý              |
| EX20 | Buổi đổi giờ muộn hơn                      | Hoãn mốc relative; worker cũ không được mở sớm                       |
| EX21 | FIXED_TIME và đổi giờ buổi                 | Giữ UTC instant, UI hiển thị giờ lớp mới                             |
| EX22 | Giờ DST không tồn tại hoặc lặp             | Validation, yêu cầu lựa chọn hợp lệ; không tự đoán                   |
| EX23 | Tạo hẹn với mốc đã qua                     | Báo lỗi, cung cấp Công bố ngay                                       |
| EX24 | Buổi đã COMPLETED khi chọn ON_COMPLETION   | Báo mốc đã qua; không tạo pending vô hạn                             |
| EX25 | Buổi quá endsAt nhưng chưa hoàn thành      | ON_COMPLETION vẫn chờ                                                |
| EX26 | Hoàn thành rồi reopen trước tick           | Reset dueAt; không publish cho đến hoàn thành lại                    |
| EX27 | Reopen sau khi đã publish                  | Không tự khóa lại bản đã công bố                                     |
| EX28 | Hủy buổi trước tick                        | Hủy pending; không hiện nội dung                                     |
| EX29 | Restore buổi đã hủy                        | Snapshot VISIBLE cũ có thể xem; pending không hồi sinh               |
| EX30 | Hủy rồi restore khi từng HIDDEN            | Vẫn HIDDEN, không tự hiện                                            |
| EX31 | Hoàn thành lớp có pending                  | Preview cảnh báo, hủy pending; lớp read-only                         |
| EX32 | Mở lại lớp                                 | Không hồi sinh các lịch cũ                                           |
| EX33 | Workspace khóa, worker đến hạn             | Không publish; hủy và lưu lý do                                      |
| EX34 | Khóa rồi mở trước worker tick              | Pending cũ vẫn hủy, không chạy ngầm                                  |
| EX35 | Worker dừng qua mốc                        | Khi phục hồi, xử lý nếu còn hợp lệ, không chạy trùng                 |
| EX36 | Worker lỗi tạm thời sau insert chưa commit | Rollback, retry; học viên không thấy nửa trạng thái                  |
| EX37 | Lỗi vĩnh viễn / hết retry                  | FAILED, lý do cho GV; không tự mở                                    |
| EX38 | Membership PAUSED                          | Đọc theo quyền hiện có; không thêm quyền vào lớp                     |
| EX39 | Membership COMPLETED                       | Giữ cutoff buổi và quyền M04; không lộ buổi ngoài cutoff             |
| EX40 | Rời lớp/chuyển lớp/thu hồi                 | Refetch xóa UI dữ liệu không còn quyền                               |
| EX41 | Học viên sửa URL lessonId/membershipId     | 404 không lộ metadata workspace khác                                 |
| EX42 | GV workspace A dùng revisionId B           | 404/reject FK; không lộ content/error detail                         |
| EX43 | File đã chia sẻ khi nội dung chưa mở       | File vẫn xem nếu grant hợp lệ; UI nói rõ                             |
| EX44 | File chưa chia sẻ trong bài đã công bố     | Không tự cấp quyền; endpoint file vẫn từ chối                        |
| EX45 | Ẩn nội dung có file đã chia sẻ             | Không thu hồi file; UI cảnh báo                                      |
| EX46 | Copy/mẫu vào buổi đã công bố               | Chỉ thay draft, bản hiện hành và pending giữ nguyên                  |
| EX47 | Nhân bản lớp                               | Không copy publication/pending; policy lớp mới MANUAL                |
| EX48 | Lô có 1 buổi stale/không quyền             | Rollback cả lô; giữ selection và lý do                               |
| EX49 | Lô trùng ID / vượt 50                      | Reject rõ, không mutation                                            |
| EX50 | Preview token hết hạn hoặc bị sửa          | Reject, preview lại                                                  |
| EX51 | Thay policy lớp khi đã có lịch hẹn         | Không thay lịch cũ                                                   |
| EX52 | Hai tab sửa policy                         | CAS conflict; không ghi đè âm thầm                                   |
| EX53 | Học viên mở tab khi bị hide/revoke         | Refetch, clear cache; không giữ content đã ẩn trong app              |
| EX54 | SSE mất kết nối                            | Reconnect/focus refetch; không phụ thuộc event duy nhất              |
| EX55 | API lỗi 5xx khi đọc                        | Lỗi + retry, không giả LOCKED/rỗng                                   |
| EX56 | Student print/SSR/JSON cache               | Không có draft/private/steps/pending body                            |
| EX57 | Legacy plan có steps và content            | Content snapshot, steps còn trong draft; không lộ nội bộ             |
| EX58 | Legacy plan chưa công bố lịch              | Không backfill publication                                           |
| EX59 | Legacy overview công khai                  | Backfill giữ overview, không lộ workspace khác                       |
| EX60 | Thay đổi public title trong draft          | Student roadmap không lộ draft title                                 |
| EX61 | Buổi có pending update, bản cũ vẫn mở      | Không lộ nội dung/mốc cập nhật cho HV                                |
| EX62 | Chỉ sửa riêng rồi công bố lại              | No-op nếu public hash không đổi và không pending                     |
| EX63 | Mất quyền/khóa giữa preview và confirm     | Server reject, không tin token                                       |
| EX64 | Thay lịch đồng thời worker                 | Lock/re-read bảo đảm đúng mốc và trạng thái                          |
| EX65 | Xóa draft buổi không còn dependency        | Không orphan snapshot/release; buổi nháp chưa có publication         |
| EX66 | Hẹn batch có dueAt khác nhau               | Từng mốc theo startsAt; hiển thị đúng preview                        |
| EX67 | Giáo viên thao tác Hide khi draft lỗi      | Hide không cần flush vì không chốt nội dung; draft vẫn được giữ      |
| EX68 | Bản hẹn khác draft local chưa sync         | Không tự công bố local; UI cảnh báo và giữ bản đã chốt               |
| EX69 | Lớp bị kết thúc ngay sau worker publish    | Snapshot đã commit giữ theo quyền; mọi pending còn lại hủy           |
| EX70 | Student truy cập tổng quan chưa công bố    | Vẫn thấy class metadata/lộ trình hợp lệ, không lộ overview draft     |

## 13. Kế hoạch triển khai theo PR — không làm tất cả trong một PR

| PR    | Phạm vi                                                                | Đầu ra và điều kiện qua                                                             |
| ----- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| PR-00 | Duyệt đặc tả/ADR và Q06                                                | Quyết định D01–D24 Accepted; không code nghiệp vụ trước duyệt                       |
| PR-01 | Domain, schema, migration, backfill, RLS, projection tương thích       | Migration fixture, unit/domain, integration RLS; draft không lộ ngay cả function cũ |
| PR-02 | Service/API công bố ngay, preview, CAS, idempotency, history, syllabus | API integration, no-op, batch atomic, hide/show, audit                              |
| PR-03 | Release worker, policy, lifecycle hook, SYNC                           | Fake/DB clock tests, đổi lịch, complete/reopen/cancel/lock, worker race             |
| PR-04 | Teacher UI, mobile, preview, batch, history, i18n                      | UX, autosave regressions, quyền, accessibility                                      |
| PR-05 | Student UI list/detail, cache, tài liệu và print                       | Student projection, realtime, no-leak, mobile/locale                                |
| PR-06 | E2E, migration rehearsal, smoke, docs, nghiệm thu                      | Toàn bộ AC bắt buộc, CI xanh, release plan được duyệt                               |

**Điều kiện merge an toàn:** PR-01 làm thay đổi quyền đọc, vì vậy không tự deploy riêng lên production trước khi UI/worker hoàn chỉnh. Đưa chuỗi PR vào `dev` hoặc nhánh tích hợp theo quy ước AGENTS; chỉ merge main khi toàn bộ cutover đồng bộ. Nếu cần merge từng PR vào môi trường test, ghi rõ UI tạm thời không có action công bố và không đưa dữ liệu thật. Không tự seed account/data. Không thêm M05 hoặc tính năng ngoài phạm vi trong các PR này.

### 13.1. Bản đồ mã nguồn để AI coding kiểm tra

| Vị trí hiện hữu                                                                    | Công việc                                                                               |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `backend/domain/src/m04-lesson-plan.ts`                                            | Public content schema, release policy/actions, hash/empty helpers (tách module nếu lớn) |
| `backend/domain/src/class-access-rules.ts`                                         | Quyền publish riêng, giữ quyền soạn hiện có                                             |
| `backend/database/prisma/schema.prisma`                                            | Bảng/con trỏ/revision/release/policy mới                                                |
| `backend/database/prisma/migrations/202612210001_m04_lesson_program/migration.sql` | Đọc projection cũ, không sửa migration đã apply                                         |
| `backend/services/src/m04/lesson-plan/index.ts`                                    | Draft save, getProgram/getMyProgram; tách publication service, không phình index        |
| `backend/services/src/m04/shared/member-access.ts`                                 | Tái sử dụng quyền đọc, không tạo bypass                                                 |
| `backend/services/src/m04/shared/live-sync.ts`                                     | Tách GV draft SYNC và publication SYNC                                                  |
| `backend/services/src/m04/worker/`                                                 | Tích hợp release scan/dispatch theo scheduler hiện có                                   |
| `backend/services/src/m03/schedule/common.ts`, `lifecycle.ts`                      | Lifecycle contract, không tạo logic lịch riêng                                          |
| `frontend/src/app/api/m04/`                                                        | Route wrapper + contract theo mục 8                                                     |
| `frontend/src/features/m04/program/class-program-tab.tsx`                          | Summary/filter/bulk/policy                                                              |
| `frontend/src/features/m04/program/lesson-plan-editor.tsx`                         | Hai nhóm trường, preview, trạng thái, CTA                                               |
| `frontend/src/features/m04/program/student-program-tab.tsx`                        | Lộ trình, content status, lazy detail, cache clear                                      |
| `frontend/src/lib/autosave/`                                                       | Tái sử dụng, không rewrite; flush và scoped backup                                      |
| `frontend/src/features/realtime/catalog.ts`                                        | Kind mới và topic mapping                                                               |
| `frontend/i18n/src/`                                                               | VI/EN/zh-CN, status/error/microcopy                                                     |
| `tests/integration/m04-lesson-plan.test.ts`                                        | Regression hiện hữu, cập nhật kỳ vọng Q06 có chủ đích                                   |
| `tests/e2e/m04-lesson-program.spec.ts`                                             | Regression teacher/student, bổ sung release scenarios                                   |

Tên file mới đề xuất: `backend/services/src/m04/program-publication/` (`policy.ts`, `revisions.ts`, `actions.ts`, `releases.ts`, `projection.ts` tùy trách nhiệm), domain `m04-program-publication.ts`, frontend `program/publication/` (badge, dialog, history, batch, hooks). Không buộc file theo tên này nếu repo đã có cấu trúc tương đương; giữ một nguồn logic nghiệp vụ, không duplicate ở route/UI. Kiểm tra tên thực của scheduler, completion hook, auth/error wrappers trước code.

## 14. Kiểm thử và tiêu chí nghiệm thu

### 14.1. Unit

- Public whitelist, normalization/hash/empty, private-only không publish, giới hạn M04, no-op logic.
- State derivation 4 chiều, effectiveVisible, pending + visible, status labels, hide/show, policy mode validation.
- Mốc thời gian tương đối/fixed/ON_COMPLETION, timezone/DST, mốc quá khứ, đổi lịch, ngày nghỉ không tự tác động nếu startsAt không đổi.
- CAS/preview canonical input, token expiry, duplicate IDs, batch validation, idempotency request hash.
- UI state: CTA disabled reason, flush false, error/conflict, draft title không xuất hiện trong student nav, loading/error/locked khác nhau.
- Regression autosave hiện có: backup, conflict, retry, unmount, multi-device; không dùng publish để xóa bản nháp chưa sync.

### 14.2. Integration — DB thật/RLS/transaction

- Hai workspace A/B, 2 GV, 2+ HV, membership ACTIVE/PAUSED/COMPLETED/no access; SQL projection role qllh_app và service endpoints.
- Draft save/copy/template/overview không lộ kể cả qua GET cũ, SQL, student detail, lỗi API; snapshot whitelist không chứa steps/teacherNote; direct table access bị từ chối.
- Publish version đúng, revision immutable, update/hidden/show, no-op, audit, history chỉ GV; FK composite chống cross-workspace revision.
- Pending frozen; sửa draft sau hẹn; reschedule giữ revision; replace pending mới; current snapshot giữ; cancel/hide atomic; lô rollback khi một item stale.
- Worker 2 instance, retry, rollback, due past, completion/reopen, class completion, lock/unlock trước tick, cancel/restore, change startsAt; không duplicate publish.
- Race ít nhất 20 vòng mỗi nhóm trọng yếu: (1) save vs publish, (2) publish vs publish, (3) worker vs worker, (4) worker vs cancel/hide, (5) worker vs đổi lịch, (6) worker vs class complete/workspace lock, (7) batch vs single publish. Assert invariant sau từng vòng, không chỉ HTTP status.
- Migration fixture từ schema cũ: count backfill, public-empty, canceled, draft, overview, old SQL shape safe, không tạo pending, không xóa draft; backup/restore trên DB test.
- SYNC: draft chỉ GV, publication GV/HV đúng quyền, rollback không event, batch gộp, không Notification row/âm/email.

### 14.3. E2E (Playwright)

| Case | Kịch bản                                                          | Desktop + Mobile |
| ---- | ----------------------------------------------------------------- | ---------------- |
| E01  | GV soạn 3 buổi, HV thấy lịch nhưng không thấy content             | Bắt buộc         |
| E02  | Preview, publish ngay, HV nhận nội dung và không có steps/private | Bắt buộc         |
| E03  | GV sửa draft sau publish, HV vẫn bản cũ, update mới thấy          | Bắt buộc         |
| E04  | Hẹn V1, sửa V2, worker test clock/release tick công bố V1         | Bắt buộc         |
| E05  | Đổi lịch relative, hủy/restore, trạng thái pending                | Bắt buộc         |
| E06  | Hai context GV xung đột draft/publish, không mất draft            | Bắt buộc         |
| E07  | Chọn nhiều, preview item không đủ điều kiện, batch atomic         | Bắt buộc         |
| E08  | Hide/show, HV đang mở tab refetch; tài liệu độc lập               | Bắt buộc         |
| E09  | Tổng quan draft/publish/update/hide                               | Bắt buộc         |
| E10  | Mất mạng/response, retry và idempotency                           | Bắt buộc         |
| E11  | Đăng nhập HV khác, deep link không quyền, không lộ text           | Bắt buộc         |
| E12  | VI/EN/zh-CN, light/dark, keyboard, axe, 360/390px                 | Bắt buộc         |
| E13  | Regression lịch/điểm danh/nhận xét/tài liệu/M04 hiện hữu          | Bắt buộc         |

Không dùng sleep dài để chờ lịch thật trong CI. Dùng test fixture/clock/worker dispatch test harness hợp lệ; không thêm route production bypass giờ hoặc auth. Chụp screenshot các màn UX ở desktop/mobile, lưu theo convention repo. Test accessibility thực tế, không chỉ kiểm text.

### 14.4. Acceptance criteria (AC) — Definition of Done

- [ ] AC01: Tự lưu toàn bộ 20 buổi không mở nội dung nào chưa công bố.
- [ ] AC02: Lộ trình học viên thấy đúng buổi công bố lịch, không lộ title/metadata nháp.
- [ ] AC03: Nội dung công khai 5 trường; steps/teacherNote không có trong student payload/SSR/print/cache/SQL.
- [ ] AC04: Publish ngay chỉ chốt version GV đã xem, idempotent, audit đầy đủ.
- [ ] AC05: Save sau publish giữ snapshot cũ; sửa riêng không báo pending public changes.
- [ ] AC06: Hẹn giờ ghim snapshot; đổi nội dung draft không thay snapshot pending.
- [ ] AC07: Relative/fixed/completion modes đúng giờ DB; xử lý DST và past time.
- [ ] AC08: Worker retry, catch-up, không duplicate, không publish khi không quyền/trạng thái.
- [ ] AC09: Cancel/hide/show/restore/complete/reopen/lock đúng matrix, không hồi sinh pending.
- [ ] AC10: Batch tối đa 50, atomic, không silent skip, preview/confirm rõ.
- [ ] AC11: Tổng quan lớp có snapshot riêng; lộ trình không phụ thuộc overview.
- [ ] AC12: Quyền tài liệu giữ độc lập, không grant/revoke ngầm.
- [ ] AC13: Multi-tenant và membership matrix pass, không direct student table access.
- [ ] AC14: Multi-device/save conflict/preview stale không mất draft hoặc xuất bản nhầm.
- [ ] AC15: SYNC draft chỉ GV; HV cập nhật khi publication đổi, không notification spam.
- [ ] AC16: Migration không mất draft, backfill đúng nội dung cũ, có release note steps riêng.
- [ ] AC17: Student loading/error/locked/open rõ ràng, deep link và cache revoke an toàn.
- [ ] AC18: UI desktop/mobile, VI/EN/zh-CN, accessibility, không tràn ngang, CTA dễ hiểu.
- [ ] AC19: Toàn bộ regression M01–M04 liên quan pass; không hồi sinh nhật ký.
- [ ] AC20: CI quality/integration/E2E xanh đúng SHA, deploy gate, smoke, backup/restore xác minh.
- [ ] AC21: Docs/ADR/Q06/realtime/M05 tham chiếu cập nhật; không đánh dấu hoàn thành khi còn lỗi bắt buộc.

## 15. UX nghiệm thu bằng thao tác thực tế

Dùng workspace test, GV và HV trên hai browser context/thiết bị. Người kiểm thử không cần biết model DB.

| Nhiệm vụ                        | Mục tiêu UX đề xuất                                              |
| ------------------------------- | ---------------------------------------------------------------- |
| Soạn 20 buổi trước              | Không phải xác nhận công bố từng lần save                        |
| Công bố một buổi đã lưu         | Từ editor: mở hộp công bố → xác nhận; không quá 2 thao tác chính |
| Hẹn 20 buổi trước 24h           | Chọn nhiều → chọn policy → xem preview → xác nhận một lần        |
| Biết học viên đang xem gì       | Nhìn status ngay và mở preview chỉ một thao tác                  |
| Sửa giáo án đã công bố          | Không cần ẩn bài trước khi sửa; bản cũ vẫn xem                   |
| Đổi lịch hẹn không đổi nội dung | Nút riêng “Đổi lịch”, không buộc chốt draft lại                  |
| Ẩn nội dung                     | Có xác nhận và cảnh báo quyền tài liệu độc lập                   |
| Học viên xem bài chưa mở        | Hiểu vì sao khóa và khi nào dự kiến mở, nếu có lịch              |
| Mobile 360/390px                | CTA dễ bấm, không che bottom nav, không cuộn ngang               |
| Xung đột                        | Biết bản nào đã lưu/đã công bố, có thao tác tiếp theo rõ ràng    |

Đây là tiêu chí trải nghiệm đề xuất, không phải kết quả đo người dùng. QA ghi số thao tác, screenshot, lỗi phát sinh và phản hồi người thử. Nếu cần tinh chỉnh UI sau thử nghiệm, không tự thay D01–D24; thay đổi nghiệp vụ phải được duyệt riêng.

## 16. Quy trình triển khai bắt buộc

Làm theo PR-00 → PR-06 ở mục 13 từ `dev` mới nhất; không tự merge `main`, không tự deploy production, không seed tài khoản hoặc dữ liệu. Bàn giao kèm bảng AC PASS/FAIL/NOT RUN có bằng chứng, số liệu backfill, rủi ro và kế hoạch phục hồi.

## 17. Nguồn đối chiếu và giới hạn

Đã đọc nhánh main tại commit cơ sở (12/12/2026), các đoạn schema/service/projection, UI và tài liệu dưới đây:

- [AGENTS.md](https://github.com/VanhauDAU/qllh/blob/ec061426/AGENTS.md) — quy trình duyệt ADR, phạm vi, test, Git.
- [Thiết kế M04 nhận xét/chương trình](https://github.com/VanhauDAU/qllh/blob/ec061426/docs/02-tong-quan/m04-nhan-xet-chuong-trinh-thiet-ke.md) — Q06 cũ, giới hạn fields, autosave, quyền trạng thái.
- [Schema Prisma](https://github.com/VanhauDAU/qllh/blob/ec061426/backend/database/prisma/schema.prisma#L2287-L2348) — LessonPlan, Template, ClassSyllabus.
- [Migration projection hiện hành](https://github.com/VanhauDAU/qllh/blob/ec061426/backend/database/prisma/migrations/202612210001_m04_lesson_program/migration.sql#L160-L197) — học viên đọc giáo án hiện tại theo publishedAt của lịch.
- [Lesson plan service](https://github.com/VanhauDAU/qllh/blob/ec061426/backend/services/src/m04/lesson-plan/index.ts) — writePlan, getProgram, getMyProgram, version/SYNC.
- [Domain class rules](https://github.com/VanhauDAU/qllh/blob/ec061426/backend/domain/src/class-access-rules.ts) — quyền ghi M04.
- [Live sync](https://github.com/VanhauDAU/qllh/blob/ec061426/backend/services/src/m04/shared/live-sync.ts) — pg_notify, SYNC và đối tượng nhận.
- [Teacher program tab](https://github.com/VanhauDAU/qllh/blob/ec061426/frontend/src/features/m04/program/class-program-tab.tsx), [lesson editor](https://github.com/VanhauDAU/qllh/blob/ec061426/frontend/src/features/m04/program/lesson-plan-editor.tsx), [student program](https://github.com/VanhauDAU/qllh/blob/ec061426/frontend/src/features/m04/program/student-program-tab.tsx) — cấu trúc giao diện hiện có.
- [CI](https://github.com/VanhauDAU/qllh/actions/runs/48861969137) và [deploy](https://github.com/VanhauDAU/qllh/actions/runs/48861969241) — baseline đã thành công theo lần kiểm tra trước; không phải kiểm thử tính năng mới.

**Giới hạn:** Tài liệu là đặc tả thiết kế, chưa có code/migration/UI thật, chưa chạy test cho tính năng mới và chưa benchmark. Không truy cập dữ liệu học viên production. Đã chủ động chọn một phương án nhất quán (manual mặc định, tách steps riêng, snapshot hẹn cố định, quyền tài liệu độc lập, backfill, no notification spam, batch 50) để giảm câu hỏi mở; chủ dự án cần duyệt các quyết định này một lần trước khi triển khai. Một số chi tiết triển khai như tên hook scheduler, retention AuditEvent, wrapper/idempotency hiện có cần xác minh tại dev mới nhất, nhưng không được dùng chúng làm lý do thay đổi semantics đã chốt.

## 18. Phê duyệt

Ngày 12/12/2026 chủ dự án gửi đặc tả này kèm yêu cầu làm lại đúng theo quy trình đã soạn. Yêu cầu đó được ghi nhận là duyệt D01–D24, thay Q06, UI/UX và microcopy, quy tắc hẹn giờ cùng phương án migration chuyển đổi. Deploy production vẫn cần chủ dự án duyệt riêng.

**Kết luận:** Soạn trước cả khóa là hành vi được khuyến khích. Công bố nội dung là hành động độc lập, có chủ đích và có thể tự động hóa sau khi giáo viên chốt một bản cụ thể. Học viên luôn được xem lộ trình theo quyền, nhưng chỉ đọc nội dung đã công bố.
