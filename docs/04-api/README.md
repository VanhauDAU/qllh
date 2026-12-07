# API và adapter

| Endpoint            | Trạng thái                                                  |
| ------------------- | ----------------------------------------------------------- |
| `GET /`             | UI mẫu, không truy vấn dữ liệu nghiệp vụ                    |
| `GET /login`        | Mẫu đăng nhập, nút submit chưa kích hoạt                    |
| `/api/auth/*`       | Better Auth adapter; đóng đăng ký tự do; chưa có onboarding |
| `GET /health/live`  | Kiểm tra web process                                        |
| `GET /health/ready` | Kiểm tra PostgreSQL và bucket S3; trả 503 nếu chưa sẵn sàng |
| Worker `:3001`      | Health nội bộ của queue worker/database                     |

Server Action hiện chỉ lưu locale cookie. Chưa có public business API hoặc API versioning. Khi thêm module, validate input bằng Zod, lấy actor từ session máy chủ, kiểm tra quyền rồi mới gọi service. Không đặt logic nghiệp vụ trong HTTP handler.

Readiness không trả lỗi nội bộ hoặc secrets. Auth dùng cookie và cơ chế origin/rate limit của Better Auth. Không mở cổng worker ra internet.
