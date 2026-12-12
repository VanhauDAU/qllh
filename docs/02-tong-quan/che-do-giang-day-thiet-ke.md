# Thiết kế chi tiết — Chế độ giảng dạy theo buổi

Trạng thái: **Accepted**, 12/12/2026, cùng [ADR 0014](../adr/0014-che-do-giang-day.md).

## 1. Quyết định đã duyệt

| Mã  | Quyết định                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------- |
| Q01 | Hai cột trên một màn: học viên bên trái; giáo án, tài liệu, ghi chú bên phải. Điện thoại có 3 nút ở đáy |
| Q02 | Bấm buổi trên lịch là mở thẳng trang buổi; bỏ popup. Quay lại về đúng tuần và bộ lọc                    |
| Q03 | "Kết thúc buổi" gộp lưu điểm danh, gửi nhận xét, đánh dấu đã dạy trong một hộp                          |
| Q04 | Codex viết mã ở nhánh `feat/m04-teaching-mode`, Claude duyệt                                            |
| Q05 | Dấu tích bước giáo án lưu trên thiết bị                                                                 |
| Q06 | Không thêm API, bảng, dependency                                                                        |

**Ngoài phạm vi:** bài tập (M05), đồng bộ dấu tích giữa thiết bị, trang buổi cho học viên, đổi quy tắc điểm danh/nhận xét, ghi hình Meet.

## 2. Dùng lại, không viết lại

| Phần               | Nguồn duy nhất                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Buổi, lớp          | `GET /api/m03/lessons/[id]` (`lesson`, `classroom`, `makeup`)                                                        |
| Điểm danh          | `GET /api/m03/classes/[id]/attendance/matrix`, `useAttendanceEditing`, `AttendanceCellEditor`, `AttendanceConflicts` |
| Nhận xét           | `GET /api/m04/lessons/[id]/feedback`, `useFeedbackDrafts`, `StudentFeedbackEditor`                                   |
| Xem giáo án        | `GET /api/m04/lessons/[id]/plan`                                                                                     |
| Soạn giáo án       | `LessonPlanPanel` (chế độ `embedded`)                                                                                |
| Tài liệu, ghi chú  | `LessonDocumentsSection`, `LessonNoteSection`                                                                        |
| Thao tác lịch      | `lessonActions`, `useLessonActions`                                                                                  |
| Duyệt đơn báo vắng | `AbsenceReviewPanel`                                                                                                 |
| Quyền ghi          | `classAllows`, `lessonOpenForRecords`, `lessonPlanWritable`                                                          |

API ma trận **không trả buổi nháp**. Buổi nháp không có danh sách học viên trên trang này.

Ba chỗ phải tách ra dùng chung trước khi làm trang:

1. `AttendanceRow` trong `student-feedback-editor.tsx` → `m03/attendance/grid/attendance-row.tsx`, thêm dạng gọn cho danh sách.
2. Phần "đẩy nháp → lưu điểm danh nếu chưa lưu → gửi nhận xét" trong `class-feedback-tab.tsx` → hook chung cho tab Nhận xét và Kết thúc buổi. Hành vi tab Nhận xét không đổi.
3. `RatingPicker` có dạng gọn chỉ hiện 4 mặt. Đổi mức vẫn bỏ thẻ nhanh cũ (Q02 của ADR 0013).

## 3. Trang `/giaovien/buoi-hoc/[lessonId]`

Nằm trong nhóm `(shell)`. Menu sáng mục **Lịch dạy**. Đường dẫn tạo bằng `lessonHref(lessonId)`; không tự ghép URL. Tiêu đề tab: "tên lớp · mã buổi".

### 3.1 Đầu trang (dính trên)

- Quay lại (`BackButton`, mặc định về Lịch dạy).
- Tên lớp; mã và tên buổi; ngày giờ theo múi giờ lớp. Trong vòng một giờ quanh buổi hiện số phút còn lại hoặc quá giờ; xa hơn hiện nhãn trạng thái, buổi đã qua thì nhắc chưa đánh dấu đã dạy.
- Đồng hồ: "Bắt đầu sau 10 phút", "Còn 35 phút", "Quá giờ 5 phút". Tính theo giờ máy chủ (bù lệch đồng hồ máy), cập nhật mỗi 30 giây hoặc ngắn hơn. Trình đọc màn hình không đọc lại mỗi lần đổi.
- **Một** nút chính:

| Điều kiện (xét từ trên xuống)    | Nút chính               |
| -------------------------------- | ----------------------- |
| Buổi nháp, lớp đang hoạt động    | Công bố buổi            |
| Buổi hủy                         | Tạo buổi bù             |
| Buổi đã dạy                      | không có; nhãn "Đã dạy" |
| Đã tới giờ, lớp còn sửa được     | Kết thúc buổi           |
| Trong 30 phút trước giờ, có link | Vào phòng học           |
| Còn lại                          | không có                |

- Khi nút chính là Kết thúc buổi mà phòng học còn mở (có link, chưa hết giờ): hiện thêm **Vào phòng học** dạng viền. Link mở tab mới.
- Menu ⋯: mọi thao tác còn lại của `lessonActions`, thêm "Điểm danh chi tiết" và "Mở trang lớp". Thao tác nguy hiểm nằm cuối, có vạch ngăn.

### 3.2 Cột trái — Học viên

- Số liệu gọn: số em theo từng trạng thái, "Đã lưu" hoặc "Chưa lưu". Ô tìm tên khi trên 10 em.
- Mỗi dòng: ảnh đại diện, tên, dấu đơn báo vắng nếu có, 4 trạng thái điểm danh, 4 mặt đánh giá, nút Nhận xét có chấm trạng thái.
- Điểm danh đúng quy tắc chung: chưa lưu thì vào nháp; đã lưu thì mở ô sửa.
- **Nhận xét** mở Sheet chứa `StudentFeedbackEditor`, có nút học viên trước/sau. Học viên đang mở nằm trong URL (`?hv=`), phím Back của điện thoại đóng Sheet.
- Nút phụ **Lưu điểm danh** khi buổi đang mở và còn ô chưa lưu: giáo viên muốn lưu ngay đầu giờ thì không phải chờ tới lúc kết thúc.
- Có đơn báo vắng chờ duyệt: một dòng nhắc, bấm mở Sheet duyệt.
- Xung đột hai thiết bị: hiện `AttendanceConflicts` trên danh sách.

### 3.3 Cột phải

- **Giáo án:** tiêu đề, mục tiêu, các bước kèm khung giờ dự kiến (cộng dồn số phút từ giờ bắt đầu). Tích từng bước; bước đầu tiên chưa tích được tô nổi. Nội dung, chuẩn bị, dặn dò, ghi chú riêng của giáo án gập lại. Nút Sửa mở Sheet soạn. Chưa có giáo án: một câu và nút Soạn giáo án.
- **Tài liệu buổi:** như hiện có, xem trước tại chỗ.
- **Ghi chú riêng:** như hiện có.

### 3.4 Theo trạng thái

| Trạng thái        | Cột học viên                                                            | Cột phải        |
| ----------------- | ----------------------------------------------------------------------- | --------------- |
| Nháp              | "Buổi chưa công bố", nói rõ công bố xong mới có danh sách               | Đầy đủ          |
| Chưa tới giờ      | Chỉ xem; "Điểm danh mở lúc 18:00". Tới giờ **tự mở**, không cần tải lại | Đầy đủ          |
| Đang dạy, quá giờ | Đầy đủ                                                                  | Đầy đủ          |
| Đã dạy            | Sửa được theo quy tắc chung                                             | Đầy đủ          |
| Đã hủy            | Lý do hủy                                                               | Chỉ xem         |
| Lớp kết thúc      | Ghi được điểm danh, nhận xét                                            | Giáo án chỉ xem |
| Lớp lưu trữ       | Chỉ xem                                                                 | Chỉ xem         |

Không tìm thấy buổi hoặc không có quyền: màn báo lỗi có nút về Lịch dạy, không lộ buổi có tồn tại hay không.

## 4. Kết thúc buổi

Hộp xác nhận ghi:

- số học viên theo từng trạng thái **sẽ được lưu** (nếu chưa lưu), hoặc "Điểm danh đã lưu";
- "Gửi n nhận xét đã sẵn sàng" — ô chọn, mặc định bật khi n > 0;
- "m học viên chưa có nhận xét" — nhắc, không chặn;
- học viên sẽ nhận thông báo;
- kết thúc trước giờ: ô lý do **bắt buộc**, có chip gợi ý (M03: `EARLY_NEEDS_REASON`).

Bấm xác nhận chạy lần lượt: đẩy nháp → lưu điểm danh → gửi nhận xét → đánh dấu đã dạy.

- Mỗi bước hiện đang chạy, xong hoặc lỗi. Lỗi thì dừng, giữ hộp, nêu bước đã xong. Bấm **Thử lại** chỉ chạy phần còn lại; không gửi lại nhận xét đã gửi.
- Còn xung đột điểm danh hoặc nhận xét: nút xác nhận khóa, nói phải chọn bản nào trước.
- Buổi bị đổi ở nơi khác (lệch phiên bản): tải lại buổi rồi cho thử lại; nếu buổi đã được đánh dấu dạy xong ở nơi khác thì coi là xong. Máy này còn điểm danh chưa lưu hoặc nhận xét chưa gửi thì nói rõ, không báo như đã xong hết.
- **Chỉ ghi và gửi đúng những gì giáo viên đã xem** (Audit 06, D13). Lúc bấm xác nhận, hộp chốt danh sách học viên, dấu điểm danh sẽ lưu và nội dung nhận xét sẽ gửi. Đẩy nháp xong thì đọc lại máy chủ và so **nội dung** (không so phiên bản, vì chính lần lưu nháp cũng tăng phiên bản). Khác thì dừng **trước khi lưu điểm danh**, nêu tên học viên, cho xem nội dung mới; nút chính thành "Đã xem, kết thúc buổi". Bỏ chọn gửi nhận xét thì nhận xét đổi không chặn.
- Lệnh gửi kèm phiên bản từng nhận xét; bị sửa đúng lúc gửi thì máy chủ từ chối cả lô (`FEEDBACK_PREVIEW_CHANGED`) và hộp hỏi lại như trên.
- Lớp không có học viên đủ điều kiện: bỏ qua bước điểm danh và nhận xét.

**Đánh dấu đã dạy từ Lịch học hoặc menu "⋯"** (Audit 06, D11) không lưu điểm danh và không gửi nhận xét. Điểm danh không bắt buộc, máy chủ không chặn, nhưng hộp đọc lại điểm danh lúc mở:

- chưa điểm danh: báo "Buổi này chưa điểm danh"; nút chính **Điểm danh** mở trang buổi (đang ở trang buổi thì đưa về phần học viên), **Vẫn kết thúc** là nút phụ;
- mới điểm danh một phần: nêu số học viên còn thiếu;
- không có học viên cần điểm danh: không cảnh báo;
- không đọc được: nói chưa kiểm tra được và cho thử lại, không coi là đã điểm danh.

## 5. Dấu tích bước

`localStorage`, khóa có workspace, tài khoản và buổi; hết hạn sau 7 ngày; đăng xuất thì xóa, theo cùng cách với bản sao nháp (`lib/autosave/draft-backup.ts`). Giáo án bị sửa: giữ dấu của bước còn nguyên tiêu đề ở đúng vị trí, bỏ dấu còn lại. Không đọc/ghi được `localStorage` thì vẫn tích được trong phiên.

## 6. Điện thoại và máy tính bảng

- Từ `lg` trở lên: hai cột. Dưới `lg`: một cột với 3 nút Học viên, Giáo án, Tài liệu (Tài liệu gồm cả ghi chú).
- Dưới `md`: thanh menu đáy của cổng **ẩn ở trang này**, 3 nút nằm ở đó. Khoảng `md`–`lg`: 3 nút dính dưới đầu trang.
- Đổi nút **không gỡ** nội dung khỏi trang (ẩn bằng CSS), không mất phần đang nhập.
- Đầu trang trên điện thoại: một thẻ nền bạc hà nhạt, hai hàng (tên lớp; giờ và nút chính), vạch tiến độ buổi ở đáy. Tên lớp dài được xuống dòng thứ hai.
- Mỗi phần nằm trong một thẻ nền riêng (`teachingCard`). Số liệu điểm danh là bốn ô đều nhau, cùng thứ tự với bốn nút chấm; nhãn không xuống dòng từ 360px.
- Mỗi học viên hai hàng: tên và nút Nhận xét; 4 trạng thái. 4 mặt đánh giá chỉ nằm trong Sheet.

## 7. Lối vào

| Nơi                             | Thay đổi                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| Lịch dạy                        | Thẻ buổi là liên kết thật tới trang buổi. Kiểu xem, ngày đang xem và bộ lọc nằm trong URL |
| Tab Lịch học của lớp            | Bấm buổi mở trang buổi. Chế độ chọn nhiều và menu ⋯ giữ nguyên                            |
| Trang chủ giáo viên             | Thẻ buổi hôm nay mở trang buổi                                                            |
| Hộp nhắc vào học, thông báo máy | Mở trang buổi. Đang ở đúng trang buổi thì không nhắc                                      |
| Thông báo trong chuông          | Không đổi                                                                                 |

Lịch của học viên không đổi.

## 8. Tiêu chí nghiệm thu

| Mã    | Tiêu chí                                                                                                         |
| ----- | ---------------------------------------------------------------------------------------------------------------- |
| TM-01 | Từ Lịch dạy, một lần bấm tới trang buổi; Ctrl/⌘ bấm mở tab mới; Quay lại về đúng tuần, kiểu xem, bộ lọc          |
| TM-02 | Điểm danh, nhận xét, xem và sửa giáo án, thêm tài liệu, ghi chú đều làm được mà URL vẫn ở `/giaovien/buoi-hoc/…` |
| TM-03 | Chấm ở trang buổi rồi mở tab Điểm danh, Nhận xét của lớp: thấy đúng dữ liệu đó, và ngược lại                     |
| TM-04 | Mở trang trước giờ, tới giờ tự cho điểm danh                                                                     |
| TM-05 | Kết thúc buổi làm đủ ba việc; lỗi ở từng bước rồi thử lại không lưu/gửi trùng                                    |
| TM-06 | Kết thúc sớm không có lý do thì không gửi được                                                                   |
| TM-07 | Hai thiết bị cùng điểm danh: không ghi đè âm thầm; chưa chọn bản thì chưa kết thúc được                          |
| TM-08 | Sáu trạng thái ở mục 3.4 hiển thị đúng                                                                           |
| TM-09 | 375px, 768px, desktop không tràn ngang; Sáng/Tối; vi/en/zh-CN; axe không có lỗi nghiêm trọng                     |
| TM-10 | Tab Điểm danh, Nhận xét, Chương trình của lớp hoạt động như trước                                                |
| TM-11 | Học viên và giáo viên workspace khác không mở được trang                                                         |
| TM-12 | Máy khác sửa nhận xét sau khi mở hộp: chưa lưu, chưa gửi gì; xem bản mới rồi mới gửi đúng bản đó                 |
| TM-13 | Đánh dấu đã dạy từ Lịch học và menu khi chưa điểm danh: báo rõ, có nút Điểm danh, vẫn kết thúc được              |
