# ADR 0008 — Tích hợp Google Meet giai đoạn 1: kết nối Google theo workspace, tách khỏi đăng nhập

Trạng thái: **Accepted**, 10/12/2026. Chủ dự án duyệt cùng [thiết kế chi tiết](../02-tong-quan/google-meet-thiet-ke-chi-tiet.md) và chấp nhận toàn bộ phương án Q01–Q06. Triển khai sau khi M04 hoàn thành, trước M05.

## Bối cảnh

Chủ dự án muốn tự động hóa chuỗi "tạo link Meet → họp → ghi hình → đăng YouTube → hiển thị trên web". Đây là yêu cầu mới ngoài SRS V1. Hiện tại (M02/M03), giáo viên phải tự tạo phòng Meet rồi dán link. Link được mã hóa AES-256-GCM, và học viên chỉ vào qua endpoint join có kiểm tra cửa sổ thời gian (M03-D10).

Ràng buộc:

- Mỗi giáo viên có đúng một workspace (M01).
- Tài khoản Google dùng cho Meet có thể khác tài khoản đăng nhập. Ví dụ: giáo viên đăng nhập bằng Gmail cá nhân nhưng có tài khoản Workspace của trường.
- Ghi hình chỉ có ở gói Google Workspace trả phí. Muốn lấy bản ghi từ Drive thì cần quyền Drive "restricted", kéo theo đánh giá bảo mật hằng năm. YouTube API có hạn mức chung cho cả dự án.
- Không thêm dependency khi chưa cần (AGENTS.md).

## Quyết định

1. **Chia hai giai đoạn.** Giai đoạn 1 chỉ gồm kết nối Google và tạo link Meet. Ghi hình, Drive và YouTube thuộc giai đoạn 2, cần thiết kế và ADR riêng.
2. **Kết nối Google theo workspace, tách khỏi đăng nhập.** Dùng bảng `WorkspaceIntegration` riêng, không dùng bảng `Account` của Better Auth. Tài khoản kết nối không bắt buộc trùng email đăng nhập. Mỗi workspace có tối đa một kết nối Google.
3. **OAuth client riêng, phạm vi quyền tối thiểu:** `openid`, `email` và `meetings.space.created`. Dùng PKCE và `state` lưu DB, chỉ dùng một lần. Luôn hiện màn chọn tài khoản.
4. **Gọi Google Meet REST API v2 bằng `fetch`**, không thêm SDK.
5. **Chỉ lưu refresh token, mã hóa** bằng `encryptField` (có `keyVersion`). Access token chỉ nằm trong bộ nhớ. Không token nào xuất hiện ở log, audit, outbox hay DTO.
6. **Không giữ transaction trong lúc gọi Google.** Kiểm tra version trước và sau khi gọi. Dùng advisory lock và `Idempotency-Key` để chống tạo hai phòng.
7. **Link Meet đi qua đúng đường của link thường** (`meetingUrlCipher`). Join, quyền học viên, nhắc lịch và `.ics` của M03 giữ nguyên. Thêm `meetingProvider` và `meetSpaceName` để hiển thị và chuẩn bị cho giai đoạn 2.
8. **Ngắt hoặc đổi tài khoản không xóa link cũ.** Chủ phòng vẫn là tài khoản đã tạo phòng.
9. **Tính năng sau cờ `integrations.google_meet_enabled`**, mặc định tắt, chỉ bật khi Google đã xác minh ứng dụng.

## Phương án đã loại

- **Dùng chung token của đăng nhập Google:** buộc tài khoản Meet trùng tài khoản đăng nhập và làm phạm vi quyền đăng nhập rộng hơn.
- **Một tài khoản Google của nền tảng tạo phòng cho mọi workspace:** dữ liệu các workspace nằm chung một chỗ, nền tảng phải trả phí Workspace, và giáo viên không làm chủ phòng.
- **Tạo sự kiện Google Calendar có Meet:** cần quyền Calendar rộng hơn và dễ đưa link vào lời mời, trái M03-D10.
- **Bot tự vào họp để ghi hình:** dễ hỏng, có thể vi phạm điều khoản, dịch vụ ngoài tính phí theo giờ.

## Hệ quả

- Thêm 2 bảng, 2 cột trên `Classroom`/`Lesson`, module `integrations/google` và 3 biến môi trường.
- Trước production phải làm các việc ngoài code: xác minh ứng dụng OAuth, xác minh tên miền, trang chính sách quyền riêng tư. Ở chế độ Testing, refresh token hết hạn sau 7 ngày.
- Workspace có Google chặn Meet API (do quản trị viên Workspace) nhận lỗi `GOOGLE_MEET_NOT_ALLOWED` và vẫn dán link tay được.
- Giai đoạn 2 có thể xin thêm quyền (incremental authorization) trên cùng kết nối, không phải đổi mô hình dữ liệu.
