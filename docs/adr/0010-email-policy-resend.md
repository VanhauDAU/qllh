# ADR 0010 — Gửi email qua Resend và chỉ gửi email thiết yếu giai đoạn đầu

Trạng thái: **Accepted**, 10/12/2026. Chủ dự án chọn trong phiên ngày 10/12/2026.

## Bối cảnh

Triển khai thật dùng Resend gói miễn phí: tối đa **100 email/ngày** (3.000/tháng). Trước đây mỗi sự kiện lịch học, điểm danh, báo vắng đều gửi email; riêng nhắc lịch 24 giờ là một thư cho mỗi học viên mỗi buổi, công bố lịch là một thư cho mỗi học viên của lớp. Một lớp 15 học viên, vài buổi một ngày đã đủ dùng hết hạn mức, làm email kích hoạt hay đặt lại mật khẩu bị Resend từ chối. Các sự kiện này đều đã có thông báo trong ứng dụng.

## Quyết định

1. **Resend qua SMTP**, dùng lại `nodemailer` sẵn có (không thêm dependency): `smtp.resend.com`, cổng 465 (`SMTP_SECURE=true`), `SMTP_USER=resend`, `SMTP_PASSWORD` là API key. `SMTP_FROM` phải thuộc domain đã xác minh trên Resend.
2. **Biến `EMAIL_POLICY`** (`essential` mặc định, `all`). Bảng phân loại nằm ở một chỗ: `backend/services/src/email/policy.ts`. Worker outbox không dựng email cho sự kiện không thiết yếu; thông báo trong ứng dụng vẫn tạo như cũ.
3. **Luôn gửi (thiết yếu):**
   - Link một lần: kích hoạt giáo viên/quản trị, xác nhận đổi vai trò, xác minh email, đặt lại mật khẩu, xác minh email mới.
   - Tuyển sinh: xác minh đơn, link xem đơn, đã nhận đơn (mã đơn), kết quả từ chối, lời mời (gửi/gửi lại/cấp lại/nhắc trước hạn — nhắc xoay token nên link cũ hết hiệu lực), mật khẩu tạm học viên, giáo viên thêm học viên có sẵn tài khoản vào lớp.
   - Tài khoản: bị khóa/mở khóa, yêu cầu xóa/hủy xóa tài khoản.
   - Bảo mật: mật khẩu đã đặt lại, đổi mật khẩu, tắt TOTP, yêu cầu đổi email (gửi email cũ).
   - Lịch học: **hủy buổi** và **đổi giờ buổi**.
   - Kho: cảnh báo quota 90/100%.
4. **Chỉ gửi khi `EMAIL_POLICY=all`:** nhắc lịch 24 giờ, công bố lịch, khôi phục buổi, điểm danh (sửa/hủy kết quả), báo vắng (duyệt/từ chối/đổi quyết định/cần xác nhận lại), đối soát, tạm nghỉ/quay lại/thôi học, yêu cầu bị từ chối, đã kích hoạt tài khoản giáo viên, lời mời hết hạn/bị thu hồi, học viên tự nhận lời mời, lớp có chỗ trống, kết thúc lớp, cảnh báo đăng nhập thiết bị mới, liên kết/gỡ Google, bật TOTP.

## Hệ quả

- Ước lượng với vài lớp nhỏ: dưới 20 email/ngày lúc bình thường; ngày tuyển sinh hoặc cấp tài khoản hàng loạt là đỉnh (mỗi học viên một thư).
- Thay đổi có chủ đích bảng email ở thiết kế M03 mục 12.3 và quy tắc R-14: khi `EMAIL_POLICY=essential`, M03 chỉ gửi email hủy/đổi giờ buổi. Bảng gốc vẫn đúng khi `EMAIL_POLICY=all`.
- Email M03 mới mặc định **không** gửi ở chế độ essential (danh sách M03 là danh sách cho phép); email M01/M02/M04 mới mặc định **có** gửi (danh sách loại trừ). Thêm email mới phải cập nhật `policy.ts` và ADR này.
- Email nhận xét buổi học (`m04.feedback.sent`, `m04.feedback.updated`; [ADR 0013](0013-thay-nhat-ky-bang-nhan-xet.md), Q05) nằm trong danh sách loại trừ: chỉ gửi khi `EMAIL_POLICY=all`, vì mỗi lần gửi có thể là một thư cho mỗi học viên của lớp. Thông báo trong app luôn có.
- Dev (Mailpit) đặt `EMAIL_POLICY=all` để thấy mọi email; production đặt `essential`.
- Khi số người dùng tăng hoặc nâng gói Resend: đặt `EMAIL_POLICY=all` trong `backend/.env`, khởi động lại worker và web; không cần sửa code.
