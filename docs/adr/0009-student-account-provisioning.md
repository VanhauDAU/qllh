# ADR 0009 — Giáo viên cấp tài khoản học viên với mật khẩu tạm; duyệt đơn là vào lớp

Trạng thái: **Accepted**, 10/12/2026. Chủ dự án duyệt trong phiên lập kế hoạch ngày 10/12/2026. Chi tiết ở [thiết kế M02 mục 8.11](../02-tong-quan/m02-thiet-ke-chi-tiet.md#811-cấp-tài-khoản-học-viên-q17q18) và các quyết định Q17, Q18.

## Bối cảnh

Trước ADR này, học viên mới chỉ có tài khoản khi tự mở link lời mời qua email, nhập tên, điện thoại và mật khẩu (M02 Q04). Ứng viên đăng ký công khai phải qua ba bước: đăng ký → giáo viên duyệt (phát hành lời mời) → học viên xác nhận. Thực tế nhiều học viên không đọc email hoặc bỏ dở, nên giáo viên không đưa được cả lớp vào hệ thống trước buổi đầu. M01 cũng quy định giáo viên/Admin không bao giờ xem hay tự đặt mật khẩu người khác.

## Quyết định

1. **Cấp tài khoản theo lô.** Giáo viên nhập tối đa 20 email (tên tùy chọn) cho một lớp đang mở. Với email chưa có tài khoản, hệ thống tạo `User(STUDENT, ACTIVE, emailVerified=true, mustChangePassword=true)` kèm credential Better Auth từ **mật khẩu tạm do hệ thống sinh** (12 ký tự dạng `Abc-2345-xyz`, bảng chữ không gây nhầm, qua chính sách mật khẩu M01), rồi ghi vào lớp ngay như 8.7b (`MembershipChange.source = TEACHER_ADDED`). Email đã là Student: chỉ thêm vào lớp. Email thuộc Teacher/Admin: báo `ROLE_NOT_ELIGIBLE` cho riêng dòng đó.
2. **Mật khẩu tạm có thể xem lại có thời hạn.** Bản mã hóa AES-256-GCM (`DATA_ENCRYPTION_KEY`, cùng helper với trường nhạy cảm M02) nằm ở bảng `StudentCredentialIssue` tới khi học viên đổi mật khẩu, đặt lại mật khẩu, giáo viên cấp lại, hoặc quá 7 ngày; khi đó bản mã bị xóa. Giáo viên chủ workspace xem, xuất CSV và in phiếu khi còn hiệu lực; mỗi lần xem/xuất có audit. Không lưu mật khẩu thô ở outbox, hàng đợi email hay log: job email chỉ mang tham chiếu và worker giải mã ngay lúc gửi.
3. **Gửi theo hai đường.** Mặc định gửi email riêng cho từng học viên (tùy chọn tắt). Giáo viên cũng có thể xuất danh sách để gửi vào nhóm lớp; giao diện cảnh báo rằng ai có danh sách đều thấy mật khẩu tới khi học viên đổi.
4. **Lần đăng nhập đầu bắt buộc đổi mật khẩu và nhập số điện thoại** (sửa 10/12/2026: bỏ các trường hồ sơ khác cho màn gọn; số điện thoại giữ vì tài khoản ACTIVE bắt buộc có số theo `User_active_identity_check`; hồ sơ còn lại học viên tự cập nhật ở trang hồ sơ). Khi `mustChangePassword = true`, mọi API (trừ màn đăng nhập lần đầu và Better Auth) trả `PASSWORD_CHANGE_REQUIRED`, cổng chuyển tới `/hocvien/bat-dau`. Hoàn tất thì cờ tắt, bản mã bị xóa, phiên khác bị thu hồi.
5. **Duyệt đơn là vào lớp.** `approve` (đơn lẻ và hàng loạt) phát hành lời mời rồi ghi danh ngay trong cùng transaction. Ứng viên chưa có tài khoản được cấp tài khoản như mục 1 (tên, điện thoại lấy từ đơn). Nếu ghi danh bị chặn (cần đồng ý người giám hộ, tài khoản bị khóa…), lời mời vẫn `PENDING` như trước và giáo viên thấy kết quả riêng.

## Hệ quả

- Thay đổi có chủ đích quy tắc M01 "không xem mật khẩu người khác" cho **riêng mật khẩu tạm của học viên do giáo viên cấp**; Admin, Teacher và mật khẩu học viên tự đặt không bị ảnh hưởng.
- Email do giáo viên nhập được coi là đã xác minh. Rủi ro nhập sai email (người lạ nhận tài khoản) được giảm bằng hạn 7 ngày, bắt buộc đổi mật khẩu, và giáo viên có thể khóa/cấp lại.
- Luồng lời mời qua link vẫn giữ làm lựa chọn phụ ("Chỉ gửi lời mời") và là đường dự phòng khi ghi danh bị guard bảo vệ trẻ em chặn.
- Ràng buộc `User_active_identity_check` của M01 (tài khoản ACTIVE phải có số điện thoại) được nới cho riêng Student còn `mustChangePassword = true`: tài khoản do giáo viên cấp chưa có số điện thoại cho tới lần đăng nhập đầu. Học viên tự đặt lại mật khẩu qua email mà chưa có số điện thoại thì cờ vẫn giữ để bổ sung hồ sơ.
- Hàm băm mật khẩu ở lớp adapter (`backend/src`, Better Auth); service nhận hàm băm qua tham số để không phụ thuộc Better Auth.
