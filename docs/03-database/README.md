# Database

Schema M01 gồm Better Auth và nền danh tính/workspace: profile, TOTP, lock, provisioning/referral, role-change/deletion request, workspace profile/slug/limit/usage, audit/outbox/idempotency, cấu hình/maintenance, media avatar/support và projection vận hành. Chưa tạo bảng khóa/lớp/bài tập/học phí.

- Schema: `backend/database/prisma/schema.prisma`.
- Migration được version hóa tại `backend/database/prisma/migrations`.
- `qllh` là role bootstrap/migration; `qllh_app` là role runtime, không BYPASSRLS.
- Các bảng tenant/PII liên quan bật RLS; context `app.user_id`, `app.actor_role`, `app.workspace_id`, `app.request_id` được đặt bằng transaction-local `set_config`. Thiếu context trả về rỗng.
- `actorTransaction` và `tenantTransaction` là boundary bắt buộc; workspace ID phải được server resolve/authorize trước khi mở transaction tenant.
- Học phí lớp (M02 Q14): enum `FeeUnit` (`COURSE`/`MONTH`/`SESSION`/`PACKAGE`) trên `Classroom`, chụp lại trên `Invitation` (bất biến qua trigger) và `Receivable`; CHECK bắt buộc `feePackageSessions` (1–200) khi và chỉ khi `PACKAGE`.
- Migration M01 có partial index, constraint trigger, check constraint, RLS/GRANT và audit append-only; phải review SQL ngoài Prisma schema.

Chạy `pnpm db:generate` sau sửa schema. Sinh migration và review SQL trước khi deploy; `db:migrate` chỉ apply migration đã commit. Compose chạy migration bằng role bootstrap, sau đó khởi tạo queue/bucket bằng `backend/scripts/init.ts`. Không dùng role migration trong web/worker.
