# Tích hợp Google Meet giai đoạn 1 — Trạng thái triển khai

Cập nhật: 10/12/2026. Nhánh `feat/meet-google-link`. Làm theo [thiết kế chi tiết](google-meet-thiet-ke-chi-tiet.md) và [ADR 0008](../adr/0008-google-meet-integration.md), quyết định Q01–Q06 ở mục 15.

## Thứ tự so với M04

Theo Q01, Meet chỉ bắt đầu sau khi M04 hoàn thành. Ngày 10/12/2026 [trạng thái M04](m04-trang-thai-trien-khai.md) vẫn chưa đánh dấu hoàn thành, nhưng **chủ dự án quyết định làm ngay** ("Làm ngay"). Phần Meet không sửa mã M04. Khi nghiệm thu M04, chạy lại `pnpm test:integration` để chắc hai phần không ảnh hưởng nhau.

## Đã làm (GM-01 → GM-05)

| Hạng mục | Nội dung                                                                                                                                                                                                                                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GM-01    | Migration `202612170001_meet_integration`: bảng `WorkspaceIntegration`, `OAuthConnectState` (RLS ENABLE + FORCE, CHECK), cột `meetingProvider`, `meetSpaceName`, `meetOwnerEmail` trên `Classroom`/`Lesson`, hàm `integration_connection_counts()` cho Admin (chỉ số đếm).                                                                                                      |
| GM-02    | `backend/services/src/integrations/google`: OAuth + PKCE S256, `state` 32 byte lưu DB 10 phút, dùng một lần; refresh token mã hóa `encryptField`; làm mới/thu hồi; Meet REST v2 `spaces.create` bằng `fetch` (timeout 10 giây, thử lại một lần với 5xx). Không thêm dependency.                                                                                                 |
| GM-03    | `POST /api/m02/classes/{id}/meet-link`, `POST /api/m03/lessons/{id}/meet-link`: `Idempotency-Key`, khóa advisory theo phiên (không giữ transaction khi gọi Google), kiểm tra `version`, phòng mồ côi khi dữ liệu đổi trong lúc gọi Google được ghi log + audit. Buổi kế thừa nguồn link của lớp. Buổi đã công bố → học viên nhận thông báo "link đã cập nhật" (không kèm link). |
| GM-04    | Workspace → tab **Tích hợp** (thẻ Google Meet: 4 trạng thái, kết nối qua cửa sổ bật lên, đổi tài khoản, ngắt kết nối có xác nhận, dòng quyền riêng tư). Nút "Tạo link Google Meet" trong Cài đặt lớp → Lịch học và trong hộp Sửa buổi. Thẻ Admin bật/tắt cờ, giới hạn phòng/giờ, số workspace đã kết nối. vi/en/zh-CN; Sáng/Tối/Theo thiết bị.                                  |
| GM-05    | `tests/integration/google-meet.test.ts` (GM-T01–T12 + giới hạn/giờ, cờ Admin, áp link lớp) với server Google giả trong tiến trình; `tests/unit/integrations.test.ts`.                                                                                                                                                                                                           |

## Khác so với thiết kế (cần chủ dự án biết)

1. **Thêm cột `meetOwnerEmail`** trên `Classroom`/`Lesson`: nhãn "Google Meet · email chủ phòng" phải đúng tài khoản đã tạo phòng, kể cả sau khi đổi tài khoản kết nối. Không phải token; chỉ hiện cho giáo viên.
2. **Thêm endpoint `POST /api/m03/classes/{id}/apply-class-link`** (`dryRun` để đếm): trong mã M03 chưa có hộp "áp link lớp cho các buổi tương lai chưa ghi đè" mà mục 6.3 nhắc tới. Chỉ đổi buổi DRAFT/SCHEDULED chưa bắt đầu, `modeOverridden = false`, trực tuyến; buổi đã công bố → thông báo "link đã cập nhật".
3. **Form tạo lớp** chưa có mã lớp nên không tạo phòng được: hiện dòng nhắc "Lưu lớp xong, bạn có thể tạo link Google Meet trong Cài đặt lớp" thay cho nút.
4. **Hộp Sửa buổi** trên `dev` chưa có ô Hình thức/Link (phần đó đang ở một nhánh khác, chưa gộp). Nút Meet nằm trong khối riêng "Link học trực tuyến" của hộp Sửa buổi; tạo xong hộp đóng và danh sách tải lại. Khi ô Link của buổi được gộp, có thể chuyển nút vào cạnh ô đó.
5. Khi form lớp/buổi đang có thay đổi chưa lưu, nút Meet bị khóa kèm lời nhắc "Lưu hoặc hủy thay đổi…" (tạo phòng làm tăng `version`, form cũ sẽ lưu không được).
6. Popover "Kết nối Google" dùng `@base-ui/react/popover` (đã có sẵn trong `@qllh/ui`), thêm component `popover.tsx`; không thêm gói mới.
7. Giới hạn tạo phòng/giờ đếm theo `AuditEvent` `integration.meet_link.created` của workspace.

## Chưa làm / chưa kiểm chứng

- **GM-00 (spike với Google thật)**: chưa có OAuth client. Cần chủ dự án tạo Google Cloud project, bật Meet REST API, tạo OAuth client "Web application" với redirect `<BETTER_AUTH_URL>/api/integrations/google/callback`, rồi điền `GOOGLE_INTEGRATION_CLIENT_ID/SECRET/REDIRECT_URI` vào `backend/.env` và bật cờ ở Admin → Cấu hình. App ở chế độ "Testing" chỉ cho tài khoản test đã khai báo; production cần Google xác minh app (phạm vi `meetings.space.created` là sensitive).
- **GM-T13 (E2E giao diện)**: chưa có test Playwright; giao diện chỉ kiểm tra qua typecheck/build và test đơn vị chuỗi dịch.
- Phòng mồ côi chỉ ghi log/audit, không tự xóa ở Google (API v2 không có xóa phòng; đúng thiết kế).
