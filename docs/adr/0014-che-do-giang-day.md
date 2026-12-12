# ADR 0014 — Chế độ giảng dạy: một trang cho một buổi học

Trạng thái: **Accepted**, 12/12/2026. Chủ dự án duyệt cùng [thiết kế chi tiết](../02-tong-quan/che-do-giang-day-thiet-ke.md), Q01–Q06.

## Bối cảnh

Khi đang dạy, giáo viên chỉ quan tâm một buổi. Trước ADR này, bấm vào buổi trên Lịch dạy mở một popup; Điểm danh, Nhận xét và Giáo án đều dẫn sang các tab khác nhau của trang lớp. Làm xong một việc phải quay lại rồi tìm lại buổi.

[ADR 0013](0013-thay-nhat-ky-bang-nhan-xet.md) chốt "mỗi việc một nơi": mỗi việc có một bộ xử lý và một nguồn dữ liệu; màn hình khác muốn cho thao tác cùng việc phải dùng lại đúng bộ xử lý đó.

## Quyết định

1. **Trang `/giaovien/buoi-hoc/[lessonId]`** gom mọi việc của một buổi: vào phòng học, điểm danh, giáo án, tài liệu, ghi chú, nhận xét, kết thúc buổi. Popup chi tiết buổi bị bỏ.
2. **Trang chỉ ghép lại, không có logic ghi riêng.** Điểm danh qua `useAttendanceEditing`, nhận xét qua `useFeedbackDrafts`, giáo án qua `LessonPlanPanel`, thao tác lịch qua `useLessonActions`. Nháp, phiên bản và cách xử lý xung đột giống hệt các tab của lớp. Các tab đó giữ nguyên.
3. **Không thêm API, bảng hay dependency.** "Kết thúc buổi" gọi lần lượt các API có sẵn ở client. Mỗi bước tự an toàn khi chạy lại, nên lỗi giữa chừng chỉ cần chạy tiếp phần còn lại.
4. **Dấu tích bước giáo án lưu theo thiết bị**, có phạm vi tài khoản và workspace, tự hết hạn. Đây là trợ giúp lúc dạy, không phải dữ liệu nghiệp vụ.

## Hệ quả

- Từ lịch tới lúc điểm danh còn một lần bấm.
- Trang tải bảng điểm danh của cả lớp để dùng lại bộ xử lý chung, như tab Nhận xét. Nếu lớp có rất nhiều buổi mà chậm thì tối ưu ở API ma trận, có lợi cho cả ba màn.
- Kết thúc buổi không phải một giao dịch duy nhất: có thể đã lưu điểm danh mà chưa gửi nhận xét. Giao diện phải nói rõ bước nào đã xong.
- Dấu tích bước không đồng bộ giữa máy tính và điện thoại.
- Thông báo cũ vẫn mở tab Điểm danh của lớp.

## Phương án không chọn

- **Nhúng tab của lớp vào popup:** chật, khó dùng trên điện thoại, không có URL riêng.
- **API gộp "kết thúc buổi":** một giao dịch, nhưng phải viết lại quy tắc của ba service và khó giữ đồng bộ. Xem lại nếu thực tế hay lỗi giữa chừng.
- **Ba bước Chuẩn bị / Đang dạy / Tổng kết:** ít thông tin mỗi màn nhưng phải chuyển qua lại khi cần phần khác.
