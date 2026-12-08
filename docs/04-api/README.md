# API và adapter

| Endpoint                          | Trạng thái                                                    |
| --------------------------------- | ------------------------------------------------------------- |
| `/hocvien`, `/giaovien`, `/admin` | Form khi chưa đăng nhập; trang chờ đúng vai trò sau đăng nhập |
| `GET /`                           | Chuyển về `/hocvien`                                          |
| `/api/auth/*`                     | Better Auth adapter; đóng đăng ký tự do                       |
| `GET /health/live`                | Kiểm tra web process                                          |
| `GET /health/ready`               | Kiểm tra PostgreSQL và phụ thuộc vận hành                     |
| Worker `:3001`                    | Health nội bộ của queue worker/database                       |

M01 bổ sung adapter dưới `/api/m01/*` cho activation, profile/session/avatar, workspace/slug/closure/referral, account deletion/export, support/public-profile draft/announcement và console Admin. `/api/auth/*` cung cấp email/password, Google, email change, password change và TOTP. Route Handler chỉ parse/auth/map; transaction và policy nằm trong backend services.

Các route Admin dùng `backend/src/portals/admin.ts` để bắt buộc role Admin và TOTP; thao tác nhạy cảm còn yêu cầu re-auth tại route. Route workspace và teacher draft/referral dùng `backend/src/portals/teacher.ts` để bắt buộc role giáo viên. Cổng học viên hiện chỉ cần session/role trong `backend/src/portals/access.ts`, chưa có API nghiệp vụ học viên. Maintenance `READ_ONLY/BLOCK_ALL` được kiểm tra tại server. Response lỗi dùng mã ổn định, không trả raw database/storage/SMTP error.

Server Action hiện chỉ lưu locale cookie; M01 mutation dùng Route Handler. Chưa có public business API hoặc API versioning. Input được validate bằng Zod, actor lấy từ session máy chủ và quyền được kiểm tra trước service. Không đặt logic nghiệp vụ trong HTTP handler.

Readiness không trả lỗi nội bộ hoặc secrets. Auth dùng cookie và cơ chế origin/rate limit của Better Auth. Không mở cổng worker ra internet.
