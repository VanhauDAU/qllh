# M01 — Trạng thái triển khai

Trạng thái: **Implemented, pending integration acceptance**, cập nhật 08/12/2026.

Tài liệu này phân biệt mã đã có với chức năng đã được chứng minh trên hạ tầng local. Không dùng nó để tuyên bố production-ready.

## Đã triển khai

- Prisma schema/migration M01 cho danh tính, hồ sơ, workspace, provisioning, lock, role change, quota/usage, audit/outbox, media, support, cấu hình và vận hành.
- Constraint/index thủ công: một Admin, email chuẩn hóa, slug/quota/byte, owner-role, provisioning/referral hiện hành.
- RLS default-deny cho hồ sơ, workspace, quota/usage, media, referral, deletion và support; transaction context có actor/role/workspace/request.
- Admin bootstrap một lần và break-glass TOTP reset, không seed tài khoản.
- Teacher provisioning, activation, resend/cancel, referral approve/reject và lifecycle expiry.
- Better Auth: email/password, Google có điều kiện, email verification/change, password policy zxcvbn, Admin TOTP, security alerts và tối đa năm phiên.
- Session-cap challenge cho phép xác minh lại rồi chọn phiên cần thu hồi trước khi đăng nhập.
- Hồ sơ ba locale, timezone/theme, thiết bị, linked accounts, đổi email/password, yêu cầu/hủy xóa và export dữ liệu.
- Workspace profile, slug cooldown/redirect, quota optimistic concurrency và closure 90 ngày.
- Teacher public-profile draft tách khỏi publication; publication thuộc M07.
- Admin dashboard, teacher search/provisioning, lock/unlock, role change consent, settings, maintenance, audit, announcement, email/support/backup projection.
- Avatar và ảnh support: signed upload 5 phút, private quarantine, kiểm tra byte/MIME/signature, ClamAV, Sharp bỏ metadata và tạo WebP; chỉ READY mới được tham chiếu.
- Transactional outbox, pg-boss retry/dedupe, email delivery status và lifecycle sweep.
- UI Việt/Anh/Trung giản thể, Sáng/Tối/Theo thiết bị và các trang auth. Nhánh `feat/m01-portal-workspaces` đang triển khai shell ba cổng, trang tài khoản, workspace và màn quản trị M01; một số mục Admin hiện mới đọc dữ liệu, chưa có đủ thao tác và nghiệm thu.
- Unit tests cho policy/validator/state/quota và kiểm tra đầy đủ khóa dịch ba locale.

## Chờ nghiệm thu local

- Apply migration `202612080003_m01_foundation` trên PostgreSQL sạch và PostgreSQL đã có migration scaffold.
- Integration đầy đủ cho provisioning trùng, slug reserve, quota version, role-change rollback và media policy; hiện đã có test RLS/cross-tenant, ràng buộc một Admin và resolve workspace Teacher qua provisioning trước khi vào tenant RLS.
- ClamAV, RustFS upload/scan/derived object và lifecycle worker; hiện đã kiểm tra S3 private object và email qua queue/Mailpit.
- E2E đăng nhập bằng tài khoản test, Admin TOTP, activation và session cap; hiện đã kiểm tra route ba cổng, locale/theme mobile/desktop và a11y.
- Hoàn thiện UI sau đăng nhập theo [layout ba cổng](../08-frontend/m01-layout-ba-cong.md): tài khoản liên kết, email/password, avatar, support attachment, vòng đời provisioning/role change, bảng Admin có tìm kiếm/phân trang và trạng thái lỗi/thành công đầy đủ. Các màn mới trên nhánh chưa có E2E với tài khoản đã đăng nhập.

## Bằng chứng local hiện có

Ngày 08/12/2026: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (11/11), `pnpm test:integration` (5/5), `pnpm test:e2e` (10/10) và `pnpm build` đều PASS trên nhánh triển khai UI. E2E dùng bản build ở cổng riêng để tránh xung đột cổng 3000; các ca hiện có chỉ kiểm tra trước đăng nhập. Docker Compose trước đó có web/worker healthy; `/health/ready`, `/hocvien`, `/giaovien`, `/admin` trả 200, nhưng lỗi `/giaovien` khi tài khoản Teacher chưa resolve được workspace mới được sửa trên nhánh này và chưa có E2E đăng nhập xác nhận trên Docker. Đây là smoke test của các phần đã chạy, chưa thay thế những mục nghiệm thu còn thiếu ở trên.

## Không thuộc chứng nhận M01 local

- R2/SMTP/scanner/backup provider production và migration dữ liệu thật.
- Quy trình pháp lý/consent cho trẻ em và phê duyệt go-live E5.
- Khóa/lớp/tuyển sinh, tài liệu, bài tập, học phí và public-site nghiệp vụ của các milestone sau.

## Cổng bàn giao M01

M01 chỉ chuyển sang **Accepted with evidence** khi `lint`, `format:check`, `typecheck`, unit, integration, E2E/a11y, build và Docker smoke đều PASS; migration/audit/RLS/media có bằng chứng và không còn lỗi nghiêm trọng.
