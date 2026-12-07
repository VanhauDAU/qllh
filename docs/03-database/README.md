# Database

Schema nền chỉ gồm Better Auth (User, Account, Session, Verification, RateLimit), enum Role và Workspace. Chưa tạo bảng nghiệp vụ khóa/lớp/bài tập/học phí.

- Schema: `backend/database/prisma/schema.prisma`.
- Migration được version hóa tại `backend/database/prisma/migrations`.
- `qllh` là role bootstrap/migration; `qllh_app` là role runtime, không BYPASSRLS.
- Workspace bật RLS, context `app.user_id` và `app.workspace_id` được đặt bằng transaction-local `set_config`. Thiếu context trả về rỗng.
- `tenantTransaction` là điểm mở rộng; xác thực và kiểm tra vai trò phải diễn ra trước khi gọi ở từng nghiệp vụ sau này.

Chạy `pnpm db:generate` sau sửa schema. Sinh migration và review SQL trước khi deploy; `db:migrate` chỉ apply migration đã commit. Compose chạy migration bằng role bootstrap, sau đó khởi tạo queue/bucket bằng `backend/scripts/init.ts`. Không dùng role migration trong web/worker.
