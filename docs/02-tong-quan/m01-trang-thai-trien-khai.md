# M01 — Trạng thái triển khai

Trạng thái: **Accepted with evidence**, chủ dự án xác nhận hoàn thành ngày 09/12/2026 (merge PR #4 vào `dev`, commit `89efeec`).

M01 hoàn thành trên hạ tầng local/CI, kèm các ngoại lệ được chấp nhận bên dưới. Đây không phải chứng nhận production-ready: xem mục "Không thuộc chứng nhận M01 local".

## Đã triển khai

- Prisma schema/migration M01 cho danh tính, hồ sơ, workspace, provisioning, lock, role change, quota/usage, audit/outbox, media, support, cấu hình và vận hành.
- Constraint/index thủ công: một Admin, email chuẩn hóa, slug/quota/byte, owner-role, provisioning/referral hiện hành.
- RLS default-deny cho hồ sơ, workspace, quota/usage, media, referral, deletion và support; transaction context có actor/role/workspace/request.
- Admin bootstrap một lần và break-glass TOTP reset, không seed tài khoản.
- Teacher provisioning, activation, resend/cancel, referral approve/reject và lifecycle expiry.
- Better Auth: email/password, Google có điều kiện, email verification/change, password policy 8–24 ký tự + danh sách mật khẩu phổ biến, Admin TOTP, security alerts và tối đa năm phiên.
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
- API trả `400 VALIDATION_FAILED` cho dữ liệu sai thay vì 500; lời mời/đổi vai trò đồng thời trùng email/slug trả `409` thay vì 500.
- Admin gửi lại email lỗi từ màn Email (ADMIN-023) qua outbox, có nhật ký; email chứa link dùng một lần thì hướng Admin tạo link mới.
- Thông báo dạng toast (Sonner) ở góc trên bên phải, dưới header, có âm báo nhỏ và theo Sáng/Tối; form giữ nguyên dữ liệu khi lỗi.
- Bucket RustFS tự cấu hình CORS cho đúng origin ứng dụng; worker đọc ảnh dưới quyền chủ sở hữu và nhận việc nguyên tử.
- Unit tests cho policy/validator/state/quota và kiểm tra đầy đủ khóa dịch ba locale.

## Ngoại lệ được chấp nhận khi đóng M01

- E2E Admin TOTP không tự động hóa: hệ thống chỉ có một Admin và mã TOTP thuộc về chủ dự án. Luồng kích hoạt Admin, TOTP và reset break-glass có unit/integration; cần quy trình Admin test riêng nếu muốn E2E sau này.
- Docker smoke đầy đủ (gọi `/health/ready` và ba cổng trên container web) chưa chạy lại ở local vì mạng tới npm registry quá chậm; thay bằng bằng chứng CI bên dưới (build image web/worker, migrate và worker chạy trong Docker). Chạy lại smoke local trước khi dựng staging.
- Kiểm tra thủ công các màn Admin mới do chủ dự án thực hiện với phiên Admin thật.

## Quyết định đã chốt

- 09/12/2026 — giới hạn đăng nhập (AT-003) chỉ đếm lần **sai**: 5 lần/15 phút theo tài khoản (email đã băm, kể cả email không tồn tại để không lộ tài khoản), khóa tăng gấp đôi khi tái phạm (tối đa 24 giờ, không khóa vĩnh viễn), đăng nhập đúng xóa bộ đếm. Theo IP chỉ chặn sau 50 lần sai/15 phút để lớp học dùng chung mạng vẫn đăng nhập được; ngoài ra chặn dội 300 request/15 phút/IP. IP lấy từ `x-forwarded-for` do reverse proxy tin cậy đặt. Mã nguồn: `backend/src/sign-in-throttle.ts`.
- 09/12/2026 — F-01: mã một lần trong email (kích hoạt giáo viên/Admin, xác nhận đổi vai trò) không còn lưu thô trong outbox hay job email. Mã được dẫn xuất bằng HMAC-SHA256 từ `BETTER_AUTH_SECRET` + loại email + id + `tokenVersion`; DB chỉ giữ `sha256(mã)`, worker dựng link ngay lúc gửi SMTP. Đổi `BETTER_AUTH_SECRET` làm mọi link đang chờ mất hiệu lực (Admin gửi lại lời mời). Migration `202612090002_email_token_hash_only` xóa mã thô còn sót trong `OutboxEvent` và che link trong job email pg-boss đã kết thúc; sự kiện cũ chưa phát sẽ bị bỏ qua và cần gửi lại lời mời. Mã nguồn: `emailToken` trong `backend/services/src/m01/shared.ts`.
- 09/12/2026 — F-02: chủ dự án chọn đơn vị thập phân theo STORAGE-012. `M01_LIMITS` đổi sang 5 GB = 5.000.000.000 byte (quota) và 5 MB = 5.000.000 byte (avatar, ảnh hỗ trợ); giao diện Admin nhập/hiển thị GB thay cho GiB. Migration `202612090003_storage_decimal_units` đổi hạn mức đã lưu là bội số nguyên của 1024³ sang cùng số GB (5 GiB → 5 GB, giảm khoảng 7%); giá trị lẻ giữ nguyên byte.

## Bằng chứng local hiện có

Ngày 09/12/2026 (CI GitHub Actions "Foundation checks" trên PR #4, commit `580fb98`): PASS toàn bộ `lint`, `typecheck`, `format:check`, unit, build, integration, E2E; Docker Compose chạy `db`/`storage`/`mailpit`, build và chạy container `migrate` trên database trống, chạy container `worker`; build image `web` và `worker` thành công.

Ngày 09/12/2026 (nhánh `feat/m01-acceptance`): `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (26/26), `pnpm test:integration` (32/32, gồm lời mời đồng thời, kích hoạt một lần, đổi vai trò rollback, ảnh qua RustFS + ClamAV thật và khi không có ClamAV, gửi lại email, giới hạn đăng nhập, giới hạn 5 phiên: không tự xóa phiên cũ, chỉ thu hồi được phiên của chính mình, challenge dùng một lần), `pnpm test:e2e` (19 đạt, 3 bỏ qua có chủ ý trên mobile; gồm giáo viên được mời → kích hoạt → đăng nhập → đổi màu → đăng xuất, và thiết bị thứ sáu phải thu hồi một phiên trước khi vào, bằng tài khoản tạm tự dọn) và `pnpm build` đều PASS. Migration áp dụng trên database trống: 4/4 migration, `prisma migrate diff` không lệch, 20 chính sách RLS, không seed tài khoản. Docker: build image `web`/`worker` local thất bại do mạng tới npm registry quá chậm (timeout khi `pnpm install`), không do mã nguồn; CI build thành công hai image này (xem đoạn trên).

Ngày 09/12/2026: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (26/26), `pnpm test:integration` (14/14), `pnpm test:e2e` (16/16, chạy với dev server local) đều PASS, `pnpm build` PASS. Đã kiểm tra thủ công trên Chrome cổng Giáo viên: tab Tài khoản, tab Workspace, đổi màu xem trước trực tiếp. Màn Admin sau thay đổi chưa được kiểm tra thủ công với phiên Admin.

Ngày 08/12/2026: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (11/11), `pnpm test:integration` (5/5), `pnpm test:e2e` (10/10) và `pnpm build` đều PASS trên nhánh triển khai UI. E2E dùng bản build ở cổng riêng để tránh xung đột cổng 3000; các ca hiện có chỉ kiểm tra trước đăng nhập. Docker Compose trước đó có web/worker healthy; `/health/ready`, `/hocvien`, `/giaovien`, `/admin` trả 200, nhưng lỗi `/giaovien` khi tài khoản Teacher chưa resolve được workspace mới được sửa trên nhánh này và chưa có E2E đăng nhập xác nhận trên Docker. Đây là smoke test của các phần đã chạy, chưa thay thế những mục nghiệm thu còn thiếu ở trên.

## Không thuộc chứng nhận M01 local

- R2/SMTP/scanner/backup provider production và migration dữ liệu thật.
- Quy trình pháp lý/consent cho trẻ em và phê duyệt go-live E5.
- Khóa/lớp/tuyển sinh, tài liệu, bài tập, học phí và public-site nghiệp vụ của các milestone sau.

## Cổng bàn giao M01

Đã đạt ngày 09/12/2026 với các ngoại lệ ở trên. Điều kiện gốc: M01 chỉ chuyển sang **Accepted with evidence** khi `lint`, `format:check`, `typecheck`, unit, integration, E2E/a11y, build và Docker smoke đều PASS; migration/audit/RLS/media có bằng chứng và không còn lỗi nghiêm trọng.
