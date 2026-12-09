# M01 — Trạng thái triển khai

Trạng thái: **Implemented, pending integration acceptance**, cập nhật 09/12/2026.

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
- UI Việt/Anh/Trung giản thể, Sáng/Tối/Theo thiết bị và các trang auth, gồm quên/đặt lại mật khẩu (không áp dụng cho Admin) và trang xác nhận đổi vai trò từ email.
- Shell ba cổng (shadcn/ui), banner thông báo hệ thống theo vai trò, ảnh đại diện trên header.
- Tài khoản chia tab: hồ sơ + ảnh đại diện, mật khẩu/email, thiết bị (đánh dấu thiết bị hiện tại), tài khoản liên kết, xuất dữ liệu/xóa tài khoản.
- Workspace Giáo viên chia tab: tổng quan hạn mức, thương hiệu, màu giao diện (WS-019, có audit `workspace.theme.updated`), đường dẫn và đóng workspace.
- Admin: bảng Giáo viên và Workspace tách riêng, có lọc/sắp xếp/phân trang trên URL; gửi lại/hủy lời mời, đặt lại mật khẩu, khóa có hạn/mở khóa, đổi vai trò; hạn mức workspace đủ năm loại; tra cứu khẩn cấp; duyệt giới thiệu; nhật ký có lọc theo hành động/đối tượng/ngày; email; hộp thư hỗ trợ có ảnh và đổi trạng thái; cấu hình; bảo trì và thông báo (tạo/kết thúc).
- Hỗ trợ (Giáo viên/Học viên) đính kèm tối đa 5 ảnh, chỉ gửi ảnh đã quét READY.
- Admin bật/tắt quét virus ClamAV ở trang Cấu hình (có lý do, ghi nhật ký, cảnh báo rủi ro); ảnh xử lý khi tắt được đánh dấu `SKIPPED_SCAN_DISABLED`. Tác vụ dọn ảnh mồ côi chạy với quyền `SYSTEM` hẹp.
- API trả `400 VALIDATION_FAILED` cho dữ liệu sai thay vì 500.
- Unit tests cho policy/validator/state/quota và kiểm tra đầy đủ khóa dịch ba locale.

## Chờ nghiệm thu local

- Apply migration `202612080003_m01_foundation` trên PostgreSQL sạch và PostgreSQL đã có migration scaffold.
- Integration cho provisioning trùng, role-change rollback và media policy; đã có test RLS/cross-tenant, một Admin, resolve workspace qua provisioning, màu workspace (chuẩn hóa, chặn CSS, chặn sửa workspace người khác), slug trùng, quota optimistic locking, danh bạ Admin và lọc nhật ký.
- ClamAV, RustFS upload/scan/derived object và lifecycle worker; hiện đã kiểm tra S3 private object và email qua queue/Mailpit.
- E2E đăng nhập bằng tài khoản test, Admin TOTP, activation và session cap (cần quy trình tạo tài khoản test, không seed); hiện đã kiểm tra route ba cổng, locale/theme mobile/desktop, a11y, quên/đặt lại mật khẩu và link đổi vai trò không hợp lệ.
- Upload ảnh từ trình duyệt lên RustFS local: bucket chưa có cấu hình CORS nên cần kiểm tra/bổ sung trước khi nghiệm thu avatar và ảnh hỗ trợ trên trình duyệt.
- Gửi lại email lỗi từ màn Email (ADMIN-023) chưa có thao tác; hiện chỉ xem trạng thái.

## Bằng chứng local hiện có

Ngày 09/12/2026: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (26/26), `pnpm test:integration` (14/14), `pnpm test:e2e` (16/16, chạy với dev server local) đều PASS, `pnpm build` PASS. Đã kiểm tra thủ công trên Chrome cổng Giáo viên: tab Tài khoản, tab Workspace, đổi màu xem trước trực tiếp. Màn Admin sau thay đổi chưa được kiểm tra thủ công với phiên Admin.

Ngày 08/12/2026: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (11/11), `pnpm test:integration` (5/5), `pnpm test:e2e` (10/10) và `pnpm build` đều PASS trên nhánh triển khai UI. E2E dùng bản build ở cổng riêng để tránh xung đột cổng 3000; các ca hiện có chỉ kiểm tra trước đăng nhập. Docker Compose trước đó có web/worker healthy; `/health/ready`, `/hocvien`, `/giaovien`, `/admin` trả 200, nhưng lỗi `/giaovien` khi tài khoản Teacher chưa resolve được workspace mới được sửa trên nhánh này và chưa có E2E đăng nhập xác nhận trên Docker. Đây là smoke test của các phần đã chạy, chưa thay thế những mục nghiệm thu còn thiếu ở trên.

## Không thuộc chứng nhận M01 local

- R2/SMTP/scanner/backup provider production và migration dữ liệu thật.
- Quy trình pháp lý/consent cho trẻ em và phê duyệt go-live E5.
- Khóa/lớp/tuyển sinh, tài liệu, bài tập, học phí và public-site nghiệp vụ của các milestone sau.

## Cổng bàn giao M01

M01 chỉ chuyển sang **Accepted with evidence** khi `lint`, `format:check`, `typecheck`, unit, integration, E2E/a11y, build và Docker smoke đều PASS; migration/audit/RLS/media có bằng chứng và không còn lỗi nghiêm trọng.
