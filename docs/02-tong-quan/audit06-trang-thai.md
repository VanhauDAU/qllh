# Audit 06 (M05) — trạng thái thực hiện

Theo dõi việc thực hiện kế hoạch Audit 06 bản 2.0 (PR0–PR7). Tệp này ghi phần **PR1 – không mất dữ liệu nháp** (`fix/m05-draft-integrity`). Các quyết định D01–D38 của kế hoạch chưa được chủ dự án duyệt; PR1 không cần quyết định nào trong số đó. PR3/PR4 chờ D03–D05, D09, D11, D13, D30.

## PR1: lỗi và cách sửa

| Mã      | Trước khi sửa                                                                                                                                                                                    | Cách sửa                                                                                                                                                                                                    | Test         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| AUD5-01 | Khôi phục nháp đang xung đột rồi gõ thêm làm bản sao nhận phiên bản máy chủ; tải lại trang là tự ghi đè. "Giữ bản của tôi" ghi lên cả bản chưa báo cho người dùng. Lỗi sửa được làm mất bản sao. | Giữ nguyên phiên bản gốc tới khi người dùng chọn; chỉ ghi lên đúng bản đã báo; lỗi sửa được giữ bản sao và không tự gửi lại; câu trả lời muộn không ghi vào tài khoản khác; báo khi máy không giữ được nháp | TC-A01–A08   |
| AUD5-02 | `DELETE` bài nháp không gửi phiên bản, bỏ qua kết quả lưu.                                                                                                                                       | Bắt buộc `expectedVersion`; lớp chỉ đọc không xóa được; hộp xác nhận nêu phần chưa lưu cũng mất; lệch phiên bản thì đóng hộp và tải bản mới                                                                 | TC-A09–A12   |
| EXT-01  | Phiên bản của bản sửa đề bắt đầu lại từ đầu nên lệnh của bản cũ chạm được bản mới.                                                                                                               | Thêm `draftToken`                                                                                                                                                                                           | TC-A13       |
| EXT-02  | Đã sửa trước đó (`202612250001_m05_worker`).                                                                                                                                                     | Chỉ chạy lại regression trong `m05-worker.test.ts`; không sửa migration                                                                                                                                     | —            |
| EXT-03  | Có Wi-Fi nhưng không tới được máy chủ vẫn báo còn mạng; xung đột hiện "Đã lưu".                                                                                                                  | `useOnline` nhận kết quả của yêu cầu thật, hỏi lại giãn dần 10–60 giây, 401 không phải mất mạng; nhãn nói đúng từng trạng thái; giờ lưu lấy từ máy chủ (`savedAt`)                                          | TC-A15, A16  |
| EXT-04  | Tải ngầm lỗi làm gỡ trình soạn đề đang gõ.                                                                                                                                                       | Lỗi tạm thời: giữ trình soạn, hiện thông báo và nút Thử lại. Hết phiên/mất quyền: vẫn ẩn nội dung                                                                                                           | TC-A14 (E2E) |
| M05R-01 | `#assignment-kind` trùng trong E2E.                                                                                                                                                              | `useId` cho mọi ô của trang chi tiết bài; E2E tìm theo nhãn và kiểm trang không trùng ID ở 375/768/1280, vi/zh                                                                                              | TC-G01, G02  |
| M05R-02 | Phần chấm dở biến mất khi máy khác trả kết quả; nháp gắn với số thứ tự bản chấm.                                                                                                                 | Nháp gắn với mã bản chấm và trạng thái; hiện lại phần chưa lưu, mở "Sửa kết quả" thì hỏi chọn bản. Không đổi cách kiểm của máy chủ                                                                          | TC-G04–G08   |
| M05R-05 | Trả tổng kết mất phản hồi, bấm lại thì báo lệch hoặc sinh bản sửa ngoài ý muốn.                                                                                                                  | `Idempotency-Key` cho lệnh trả; giữ các ô, báo "Đã lưu nháp, chưa xác nhận đã trả" và chỉ gửi lại đúng lệnh cũ; nơi khác sửa thì hỏi chọn bản                                                               | TC-G19–G22   |

## Hợp đồng đã đổi

- `GET/PUT /api/m05/assignments/{id}/draft` trả thêm `draftToken`. `PUT …/draft`, `DELETE …/draft` và `POST …/revise` của bài **đã công bố** phải gửi kèm; thiếu hoặc sai → `409 ASSIGNMENT_DRAFT_STALE`. Bài nháp được phép không gửi.
- `DELETE /api/m05/assignments/{id}` cần body `{ expectedVersion }`.
- `PUT /api/m05/me/assignments/{id}/draft` (`action: "save"`) trả thêm `savedAt`.
- `POST /api/m05/memberships/{id}/final-evaluation/return` nhận `Idempotency-Key`.

Không có migration, dependency hay biến môi trường mới.

**Lúc triển khai:** tab soạn bản sửa đề mở từ trước sẽ gặp `409` ở lần lưu kế tiếp; phần đang gõ vẫn được giữ trên máy, tải lại trang rồi chọn bản. Phần **chấm điểm** chưa kịp lưu lên máy chủ từ trước lúc triển khai không tự khôi phục vì khóa bản sao trên máy đã đổi.

## Còn để ngỏ

- Chọn đúng đề nghị xem lại (M05R-04) và trả hàng loạt (M05R-03) thuộc PR4.
- Chưa kiểm trên thiết bị thật; E2E mới chạy các tệp M05, M04 (giáo án, kho, công bố, hai thiết bị) và chế độ giảng dạy. CI của PR phải xác nhận đúng SHA (TC-G03).
