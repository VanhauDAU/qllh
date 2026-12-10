# M01 — Thiết kế chi tiết nền tảng

Trạng thái: **Accepted**, ngày 08/12/2026. Chủ dự án đã phê duyệt các quyết định tại mục 17. Tài liệu này chuyển các yêu cầu `USER`, `AUTH`, `RBAC`, `WS`, `ADMIN`, `PROFILE` và `AT-001`–`AT-008` của SRS V1 thành thiết kế có thể triển khai. Đây chưa phải bằng chứng chức năng đã được code hoặc kiểm thử.

Nguồn quyết định:

- `QLLH-SRS-V1.docx`, phiên bản 1.0 ngày 08/12/2026.
- [Hướng dẫn AI](../HUONG-DAN-AI.md), [ADR 0001](../adr/0001-project-foundation.md) và [ADR 0002](../adr/0002-storage-policy-v1.md).
- [Quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md), bắt buộc cho avatar, ảnh hỗ trợ, quota và backup.

## 1. Mục tiêu và cổng hoàn thành

M01 tạo nền danh tính và tenant đủ chắc để các milestone sau không phải thay lại bất biến cốt lõi. Khi hoàn thành M01, hệ thống phải chứng minh được:

1. Chỉ tài khoản được cấp hợp lệ mới kích hoạt; Google không tạo tài khoản ngoài quy trình. Ngoại lệ từ 10/12/2026 (ADR 0009): giáo viên cấp tài khoản Student với mật khẩu tạm do hệ thống sinh; giáo viên xem được mật khẩu tạm đó tới khi học viên đổi (tối đa 7 ngày) và học viên bắt buộc đổi ở lần đăng nhập đầu. Admin/Teacher và mật khẩu do người dùng tự đặt vẫn không ai xem được.
2. Chỉ có một Admin; Admin bắt buộc TOTP và không impersonate.
3. Mỗi Teacher có đúng một workspace, không truy cập chéo tenant.
4. Khóa tài khoản/workspace thu hồi phiên và không xóa dữ liệu.
5. Hồ sơ, email, thiết bị, liên kết Google, locale/theme/timezone và yêu cầu xóa hoạt động đúng quyền.
6. Admin quản trị tài khoản, hạn mức, cấu hình, audit và sức khỏe nhưng không đọc dữ liệu lớp.
7. Avatar đi qua pipeline tệp an toàn; dữ liệu nhị phân không nằm trong PostgreSQL.
8. `AT-001`–`AT-008`, các ca quyền ngoài phạm vi và phần M01 của `AT-035`/`AT-036` có bằng chứng PASS.

Không mở production hoặc dùng dữ liệu thật chỉ vì M01 đạt. Cổng production vẫn là E5 của SRS.

## 2. Phạm vi

### 2.1 Trong M01

- Vòng đời tài khoản Admin, Teacher và nền tài khoản Student.
- Email/mật khẩu, Google, xác minh email, reset mật khẩu, liên kết tài khoản.
- TOTP chỉ cho Admin; quản lý tối đa năm phiên.
- Khóa/mở khóa, đổi vai trò có điều kiện, yêu cầu xóa tài khoản.
- Hồ sơ cá nhân, tùy chọn, thiết bị đăng nhập và quyền riêng tư.
- Teacher provisioning, giới thiệu giáo viên và workspace một chủ sở hữu.
- Slug, thương hiệu riêng tư, quota/limit, usage projection và trạng thái workspace.
- Admin dashboard, cấu hình, email delivery status, audit, announcement, support, maintenance và health read-only.
- Pipeline hẹp cho avatar và ảnh hỗ trợ: quarantine → scan/process → ready/rejected.
- i18n `vi`, `en`, `zh-CN`; Sáng/Tối/Theo thiết bị; responsive và a11y.

### 2.2 Ngoài M01

- Khóa học, lớp, tuyển sinh, membership và mã `HV001` thực tế; M01 chỉ giữ sequence/contract để M02–M03 dùng.
- Kho tài liệu, chia sẻ, bài tập và bài nộp; thuộc M04–M05.
- Học phí, chuyển lớp, public site và feedback; thuộc M06–M07.
- Thanh toán online, seed tài khoản/dữ liệu, đồng quản lý workspace và nhập dữ liệu hàng loạt.
- Chuyển production sang R2, chọn SMTP/scanner/backup provider hoặc tuyên bố đạt SLA.

## 3. Các quyết định thiết kế M01

| Mã      | Quyết định                                                                                                                                                                               |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M01-D01 | Giữ modular monolith. HTTP entrypoints ở `frontend/`; policy/service/database/worker ở `backend/`; không thêm API server.                                                                |
| M01-D02 | Better Auth sở hữu bảng auth và giao thức đăng nhập. Module `identity` bọc Better Auth để áp dụng provisioning, trạng thái, TOTP, session cap và audit; UI không gọi database trực tiếp. |
| M01-D03 | `User` chỉ chứa danh tính/auth tối thiểu. PII hồ sơ nằm ở `UserProfile`; dữ liệu công khai tương lai nằm ở draft riêng, không tự xuất bản.                                               |
| M01-D04 | Mọi bảng tenant mang `workspaceId`, bật RLS và default-deny khi thiếu context. Workspace do server suy ra từ actor và quyền, không tin `workspaceId` do client gửi.                      |
| M01-D05 | Admin chỉ đọc projection/tổng hợp và bảng điều khiển; không có policy đọc bảng nghiệp vụ tenant. Không có impersonation hay “super workspace”.                                           |
| M01-D06 | Email, cảnh báo và tác vụ hậu kỳ đi qua transactional outbox → pg-boss → worker. Lỗi SMTP không rollback thay đổi nghiệp vụ đã commit.                                                   |
| M01-D07 | Cấu hình Admin dùng registry khóa cố định + schema + safe bounds trong code. UI không tạo khóa tùy ý, không hiển thị secret và không được nâng giới hạn tệp vượt quy tắc lưu trữ V1.     |
| M01-D08 | Avatar và ảnh hỗ trợ dùng storage adapter chung: R2 Standard ở production, RustFS chỉ local/test. PostgreSQL lưu metadata/trạng thái; object mặc định private.                           |
| M01-D09 | Locale V1 là `vi`, `en`, `zh-CN`. Hai locale bắt buộc hiện có vẫn phải đầy đủ; M01 bổ sung `en` theo SRS mới nhất.                                                                       |
| M01-D10 | Admin đầu tiên được tạo bằng lệnh bootstrap một lần có kiểm soát, không phải seed. Lệnh thất bại nếu đã có Admin và luôn tạo trạng thái chờ kích hoạt/TOTP.                              |

Các quyết định M01-D02, D04, D06 và D08 ảnh hưởng kiến trúc triển khai và được ghi nhận tại [ADR 0003](../adr/0003-m01-identity-tenancy.md).

## 4. Kiến trúc module

```mermaid
flowchart LR
  UI[Next.js UI] --> ADAPTER[Route Handler / Server Action]
  ADAPTER --> ID[identity]
  ADAPTER --> PROF[profiles]
  ADAPTER --> WS[workspaces]
  ADAPTER --> ADM[admin]
  ID --> AUTH[Better Auth adapter]
  ID --> POLICY[policy]
  PROF --> POLICY
  WS --> POLICY
  ADM --> POLICY
  ID --> DB[(PostgreSQL)]
  PROF --> DB
  WS --> DB
  ADM --> DB
  PROF --> STORAGE[storage adapter]
  ID --> OUTBOX[transactional outbox]
  PROF --> OUTBOX
  WS --> OUTBOX
  ADM --> OUTBOX
  OUTBOX --> WORKER[pg-boss worker]
  WORKER --> SMTP[SMTP]
  WORKER --> SCAN[malware scan / image processor]
  SCAN --> STORAGE
```

### 4.1 Thư mục dự kiến

```text
backend/
  domain/src/m01/           contracts, enums, schemas, error codes
  services/src/m01/
    identity/               provisioning, auth policy, sessions, locks, role change
    profiles/               profile, preferences, avatar, privacy/export/delete request
    workspaces/             workspace, slug, limits, usage projection
    admin/                  referrals, configuration, audit, maintenance, health
    shared/                 authorization, outbox, idempotency, clock
  database/prisma/          schema + migrations reviewed SQL
  src/modules/m01/          composition, Better Auth hooks/plugins, worker handlers
frontend/src/
  app/(auth)/               login, activate, verify, reset, TOTP challenge
  app/(account)/            profile/security/devices/linked accounts/privacy
  app/(teacher)/            workspace settings, referrals, usage
  app/(admin)/              M01 admin console
```

`frontend/src` chỉ nhận DTO đã lọc; không import `backend/database` hoặc model chứa secret/token.

Các tương tác runtime tương ứng được mô tả tại [M01 — Sơ đồ tuần tự](m01-so-do-tuan-tu.md).

## 5. Mô hình dữ liệu

### 5.1 Thực thể auth và danh tính

| Thực thể                 | Trường chính                                                                                           | Bất biến                                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `User`                   | `id`, `name`, `email`, `emailVerified`, `phoneE164`, `role`, `status`, `credentialVersion`, timestamps | Email trim/lower và unique; role cố định qua workflow; `ACTIVE` phải có name/phone/email verified; tối đa một Admin chưa `DELETED`. |
| `UserProfile`            | `userId`, `chineseName`, `birthDate`, `bio`, `locale`, `timezone`, `theme`, `avatarAssetId`            | Một bản/user; ngày sinh không tương lai; locale/timezone/theme theo allowlist; không lưu giới tính/địa chỉ cá nhân.                 |
| `Account`                | Better Auth provider account                                                                           | Không unlink phương thức cuối; Google chỉ link sau re-auth và email verified khớp.                                                  |
| `Session`                | Better Auth fields + `lastActivityAt`, `revokedAt`, `revokedReason`, `credentialVersion`, `userAgent`  | Tối đa năm phiên active/user; token unique; session sai credential version bị từ chối.                                              |
| `Verification`           | Better Auth token record                                                                               | Token một lần, expiry theo purpose; token mới vô hiệu token cũ cùng purpose. Chỉ lưu giá trị đã băm nếu adapter cho phép.           |
| `TwoFactor`              | bảng của Better Auth 2FA                                                                               | Chỉ Admin được enable/required; TOTP secret không log/không trả lại sau enrolment; recovery code bảo vệ.                            |
| `AccountLock`            | `userId`, `kind`, `reason`, `startsAt`, `expiresAt`, `releasedAt`, `createdBy`                         | Có thể có nhiều lý do; chỉ tự mở khi không còn lock hiệu lực; append history.                                                       |
| `RoleChangeRequest`      | `userId`, `fromRole`, `toRole`, `status`, `consentTokenHash`, `expiresAt`, `checks`, `reason`, actors  | Không đổi sang Admin; cần user consent và mọi precondition PASS; execute idempotent.                                                |
| `AccountDeletionRequest` | `userId`, `status`, `requestedAt`, `cancelUntil`, `processedAt`, `legalHoldSummary`                    | Không hard-delete lịch sử; chuyển sang lifecycle DATA ở M08; M01 chỉ tiếp nhận, hủy trong hạn và khóa luồng phù hợp.                |

`User.status` dùng enum `PENDING_ACTIVATION`, `ACTIVE`, `LOCKED`, `DELETION_PENDING`, `DELETED`. Trạng thái không được suy từ việc có session.

### 5.2 Teacher provisioning và giới thiệu

| Thực thể              | Trường chính                                                                                          | Bất biến                                                                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `TeacherProvisioning` | `userId`, `workspaceId`, `status`, `tokenVersion`, `expiresAt`, `sentAt`, `cancelledAt`, `createdBy`  | Chỉ Admin tạo; một provisioning hiện hành/user; 72 giờ; resend không âm thầm gia hạn bản cũ mà phát token version mới và vô hiệu token cũ. |
| `TeacherReferral`     | `referrerUserId`, `name`, `email`, `phone`, `workspaceName`, `status`, `reason`, reviewer, timestamps | Tối đa năm pending/referrer; email không có pending khác; từ chối phải có lý do; chỉ gửi lại sau bảy ngày.                                 |

`TeacherReferral.status`: `PENDING → APPROVED | REJECTED | CANCELLED`. Duyệt và tạo `User`/`Workspace`/`TeacherProvisioning` trong một transaction nếu email chưa tồn tại; nếu đã tồn tại thì trả kết quả an toàn, không tạo bản sao.

### 5.3 Workspace và quota

| Thực thể                | Trường chính                                                                                                 | Bất biến                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `Workspace`             | `id`, `ownerId`, `name`, `slug`, `status`, timestamps                                                        | `ownerId` unique; owner phải là Teacher; không chuyển owner; slug unique toàn hệ thống.           |
| `WorkspaceProfile`      | `workspaceId`, mô tả, giới thiệu, logo/bìa refs, contact fields, social links, public flags, branding tokens | RLS owner-only; không CSS/JS/HTML; giới hạn độ dài/số lượng theo SRS.                             |
| `WorkspaceSlugHistory`  | `workspaceId`, `slug`, `validUntil`, `createdAt`                                                             | Slug cũ reserve/redirect 90 ngày; không tái cấp trong hạn; đổi tối đa một lần/30 ngày.            |
| `WorkspaceLimit`        | `workspaceId`, optional overrides cho course/class/student/storage                                           | Effective limit = override hợp lệ hoặc system default; không tự xóa dữ liệu khi giảm.             |
| `WorkspaceUsage`        | `workspaceId`, counts, `readyBytes`, `reservedBytes`, category bytes, `version`                              | Projection có đối soát; available bytes tính cả reservation; update nguyên tử/optimistic version. |
| `AdminWorkspaceSummary` | technical status, owner summary, counts, usage, health flags                                                 | Chỉ dữ liệu Admin được phép xem; không chứa hồ sơ học viên, điểm, phí hay nội dung tệp.           |

`Workspace.status`: `ACTIVE`, `LOCKED`, `ARCHIVED`. Quy trình “đóng chuyển tiếp 90 ngày” chưa dùng `LOCKED`; cần quyết định riêng ở mục 17 trước khi triển khai WS-016/018 đầy đủ.

M01 tạo engine limit/usage và guard để AT-006 kiểm thử được. Upload tài liệu/bài nộp chưa mở đến M04/M05.

### 5.4 Hồ sơ công khai, avatar và ảnh hỗ trợ

| Thực thể                    | Trường chính                                                                                                                         | Bất biến                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `TeacherPublicProfileDraft` | `userId`, intro, experience, credentials, specialties, languages, selected contact/social fields                                     | Chỉ là draft; thay đổi profile riêng không tự copy/publish; M07 mới tạo published revision.           |
| `MediaAsset`                | `id`, `ownerUserId?`, `workspaceId?`, `purpose`, `objectKey`, `status`, MIME, bytes, checksum, dimensions, scan metadata, timestamps | Binary ở object storage; private; không READY trước kiểm tra/scan/process; object key không chứa PII. |
| `SupportRequest`            | `id`, `requesterId`, subject/content, status, timestamps                                                                             | Admin chỉ thấy nội dung user chủ động gửi; không tự đính kèm log/PII khác.                            |
| `SupportAttachment`         | `supportRequestId`, `mediaAssetId`                                                                                                   | Chỉ ảnh READY; quota hệ thống riêng; quyền chỉ requester và Admin hỗ trợ.                             |

Avatar: JPG/JPEG/PNG/WebP, tối đa 5 MB, crop 1:1, output tối đa 512×512, ưu tiên WebP, bỏ EXIF/GPS. Avatar mới chỉ thay pointer sau khi asset READY; bản cũ được đánh dấu orphan và dọn theo lifecycle sau thời gian an toàn.

Ảnh hỗ trợ tối đa 5 ảnh/yêu cầu và 5 MB/ảnh, dùng quota hệ thống riêng và không vượt allowlist media V1. Giới hạn này đã được chủ dự án phê duyệt ngày 08/12/2026.

### 5.5 Admin, audit và vận hành

| Thực thể                | Trường chính                                                                                                                        | Bất biến                                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `SystemSettingOverride` | `key`, `scope`, `scopeId?`, `valueJson`, `version`, `reason`, actor, timestamps                                                     | Key thuộc registry; validate schema/safe bounds; optimistic concurrency; secret không lưu tại đây. |
| `AuditEvent`            | actor, action, target type/id, workspaceId?, before/after redacted, reason, requestId, IP prefix/hash, userAgent summary, timestamp | Append-only; application role không UPDATE/DELETE; không token/password/secret/body riêng tư.      |
| `OutboxEvent`           | `id`, `type`, payload tối thiểu, dedupeKey, occurredAt, publishedAt, attempts                                                       | Tạo cùng transaction nghiệp vụ; `dedupeKey` unique; worker retry idempotent.                       |
| `EmailDelivery`         | template key, recipient hash/masked, status, attempts, next retry, last error code, timestamps                                      | Admin không xem body/token/link; resend chỉ khi sự kiện còn hiệu lực.                              |
| `SystemAnnouncement`    | audience, localized content, startsAt, expiresAt, status                                                                            | Có lịch/hết hạn; không dùng làm email bảo mật.                                                     |
| `MaintenanceState`      | mode, message localized, startsAt, endsAt, actor, reason                                                                            | `OFF`, `READ_ONLY`, `BLOCK_ALL`; Admin có đường quản trị an toàn và re-auth.                       |
| `BackupRunSummary`      | run id, started/completed, status, manifest/check status, location alias                                                            | Chỉ trạng thái; không chứa credential/path nhạy cảm; restore không chạy từ UI M01.                 |
| `IdempotencyRecord`     | actor, operation, key, request hash, result ref, expiresAt                                                                          | Unique `(actor, operation, key)`; cùng key khác payload bị từ chối.                                |

## 6. Ràng buộc database và RLS

### 6.1 Constraint/index bắt buộc

- Unique email sau chuẩn hóa; service luôn trim/lower trước ghi và database check dữ liệu chuẩn hóa.
- Partial unique index bảo đảm tối đa một `ADMIN` chưa bị `DELETED`.
- Unique `Workspace.ownerId`; unique `Workspace.slug`; unique active/reserved slug trên cả workspace và slug history.
- Check length cho slug/name; check `quotaBytes >= 0`; byte counters dùng `BIGINT`.
- Check `birthDate <= CURRENT_DATE`; phone theo E.164 ở service và database pattern tối thiểu.
- Partial index cho session active, lock active, provisioning/referral pending và outbox chưa publish.
- Foreign key tenant luôn gồm/được kiểm tra cùng `workspaceId`; không chỉ dựa vào UUID khó đoán.
- `AuditEvent` không có quyền UPDATE/DELETE cho runtime role.
- Constraint trigger hoãn đến cuối transaction kiểm tra workspace owner là Teacher và role change không để Teacher ACTIVE thiếu workspace.

Migration SQL phải được review riêng vì Prisma không biểu diễn đầy đủ partial index, constraint trigger, RLS và GRANT.

### 6.2 Context truy cập

Mở rộng transaction-local context hiện có:

```text
app.user_id       actor đã xác thực
app.actor_role    ADMIN | TEACHER | STUDENT
app.workspace_id  workspace đã được server resolve và authorize
app.request_id    correlation id
```

Thiếu context trả về zero rows hoặc lỗi policy; không fallback sang “all”. `tenantTransaction` nhận một `AuthorizedWorkspaceContext` do policy service tạo, không nhận trực tiếp cặp actor/workspace tùy ý từ handler.

### 6.3 Phân lớp quyền database

- Role migration/bootstrap sở hữu schema, không dùng trong web/worker.
- Runtime role không `BYPASSRLS`, không sở hữu bảng.
- Bảng Better Auth cần lookup trước đăng nhập không dùng tenant RLS, nhưng chỉ auth adapter được import client truy cập chúng.
- Bảng `UserProfile` cho self; quyền Teacher xem Student sẽ được bổ sung bằng membership predicate ở M03, không mở sớm.
- Bảng tenant bật `ENABLE ROW LEVEL SECURITY` và `FORCE ROW LEVEL SECURITY`; policy đơn giản ưu tiên so sánh cột trực tiếp với transaction context.
- Admin đọc `AdminWorkspaceSummary` và các bảng control/audit được phép; không có policy đọc nội dung tenant.
- Tra cứu Student khẩn cấp dùng command chính xác theo email, bắt buộc lý do + re-auth, trả DTO tối thiểu và ghi audit; không có endpoint duyệt danh sách Student.

## 7. State machine

### 7.1 Tài khoản

```mermaid
stateDiagram-v2
  [*] --> PENDING_ACTIVATION
  PENDING_ACTIVATION --> ACTIVE: token hợp lệ + đủ profile + verify email
  PENDING_ACTIVATION --> DELETED: Admin hủy provisioning
  ACTIVE --> LOCKED: có AccountLock hiệu lực
  LOCKED --> ACTIVE: mọi lock đã release/hết hạn
  ACTIVE --> DELETION_PENDING: user xác nhận yêu cầu xóa
  LOCKED --> DELETION_PENDING: user xác nhận yêu cầu xóa
  DELETION_PENDING --> ACTIVE: hủy trong thời hạn và không còn lock
  DELETION_PENDING --> DELETED: lifecycle processor M08
```

`LOCKED` là trạng thái hiệu lực được đồng bộ từ tập `AccountLock`, không được mở chỉ bằng đổi cột status.

### 7.2 Teacher provisioning

```text
PENDING → SENT → ACTIVATED
              ↘ EXPIRED
PENDING/SENT/EXPIRED → CANCELLED
```

- Resend tạo token version mới, vô hiệu version cũ và không tạo thêm user/workspace.
- `ACTIVATED` chỉ commit sau khi password hợp lệ, email verified, phone/name đủ và Admin đã enrol TOTP nếu tài khoản là Admin.
- Google login không chuyển provisioning sang ACTIVATED.

### 7.3 Role change

```text
DRAFT → CHECKED → AWAITING_USER_CONSENT → READY → EXECUTED
   ↘ REJECTED/BLOCKED/EXPIRED/CANCELLED
```

Teacher → Student chỉ READY khi workspace đã qua quy trình đóng/archived, không còn nghĩa vụ chặn và không làm mất dữ liệu. Student → Teacher tạo workspace trong cùng transaction execute. Mỗi milestone sau đăng ký thêm precondition; không sửa service lõi bằng `if` rải rác.

## 8. Luồng giao dịch chính

### 8.1 Bootstrap Admin

1. Người vận hành chạy command một lần với email/name/phone, xác nhận tương tác và kết nối bằng role bootstrap.
2. Transaction kiểm tra chưa có Admin, tạo `User(PENDING_ACTIVATION, ADMIN)` và provisioning token 72 giờ.
3. Commit outbox gửi activation; không in token ra log.
4. Admin đặt password, verify email, enrol TOTP và lưu recovery codes offline trước khi ACTIVE.

Không seed Admin trong migration và không đọc thông tin Admin từ dữ liệu demo.

### 8.2 Cấp Teacher

1. Admin re-auth nếu phiên quá thời hạn nhạy cảm; validate name/email/phone/workspace/limits.
2. Idempotency check.
3. Transaction khóa theo normalized email, kiểm tra unique và giới hạn một Admin.
4. Tạo User pending, Workspace active, WorkspaceLimit, WorkspaceUsage, TeacherProvisioning, AuditEvent và OutboxEvent.
5. Worker gửi activation. SMTP lỗi chỉ cập nhật EmailDelivery/retry.

### 8.3 Kích hoạt Teacher

1. Verify token purpose/version/expiry/unused và email.
2. Validate password 8–24 ký tự, chặn danh sách mật khẩu phổ biến; validate required profile.
3. Trong transaction: lưu credential qua Better Auth adapter, verify email, chuyển ACTIVE, mark token used, audit, outbox cảnh báo.
4. Không tự đăng nhập nếu luồng chưa hoàn tất; chuyển về login.

### 8.4 Đăng nhập và giới hạn phiên

1. Chuẩn hóa email; rate limit theo account key và IP key, không tiết lộ account tồn tại.
2. Better Auth xác minh password/Google; Google chỉ tạo session khi provider account đã được link. Nếu email Google verified khớp một user ACTIVE nhưng chưa link, hệ thống yêu cầu đăng nhập lại bằng phương thức hiện có rồi thực hiện flow liên kết riêng; không tự link từ callback đăng nhập.
3. Chặn status khác ACTIVE; Admin phải qua TOTP.
4. Nếu dưới năm session active, tạo session 7 ngày hoặc 30 ngày khi chọn “nhớ đăng nhập”.
5. Nếu đã đủ năm, phát challenge ngắn hạn sau khi credential hợp lệ; UI cho chọn thu hồi một session hoặc xác nhận thu hồi session lâu nhất. Hoàn tất challenge mới tạo session thứ năm thay thế.
6. Ghi security event cho thiết bị mới; cảnh báo trùng được dedupe.

Việc tích hợp interactive session-cap với Better Auth cần spike đầu M01; không được âm thầm đổi thành “tự xóa phiên cũ”.

### 8.5 Đổi email

1. Re-auth, kiểm tra rate limit và normalized email mới.
2. Gửi token 30 phút đến email mới; cảnh báo email cũ, nhưng chưa đổi giá trị.
3. Khi token hợp lệ, transaction khóa user + email đích, kiểm tra unique, đổi email, tăng `credentialVersion` nếu policy yêu cầu, audit và gửi cảnh báo cả cũ/mới.
4. Invitation/lời mời đã phát tiếp tục ràng buộc email gốc; không tự chuyển.

### 8.6 Khóa/mở khóa

- Khóa tạo `AccountLock`, chuyển effective status, revoke tất cả session, khóa workspace Teacher, ẩn site/dừng luồng tương lai và tạo outbox thông báo trong một transaction.
- Mở khóa chỉ release một lock theo lý do. Worker thời hạn cũng gọi cùng command. Chỉ khi không còn lock hiệu lực mới ACTIVE; người dùng phải đăng nhập lại.
- Student emergency lock không cấp cho Admin quyền xem lớp.

### 8.7 Đổi slug

Transaction lock workspace và slug target, kiểm tra reserved words/unique/cooldown, chèn slug cũ với `validUntil = now + 90 ngày`, cập nhật slug và audit. Redirect lookup chỉ dùng bảng history còn hạn; không mở quyền tenant.

### 8.8 Điều chỉnh quota

Admin nhập giá trị + lý do, service validate safe bounds và version hiện hành. Giảm dưới usage hiện có được phép nhưng đặt `OVER_LIMIT`, không xóa object; upload guard chặn reservation mới. Thay đổi hàng loạt yêu cầu preview, confirmation và idempotency key.

### 8.9 Đổi avatar

1. Tạo upload reservation purpose `AVATAR`, giới hạn 5 MB, allowlist ảnh và object key ngẫu nhiên trong private/quarantine.
2. Client upload bằng signed URL ngắn hạn; complete chỉ ghi `UPLOADED`, chưa đổi avatar.
3. Worker kiểm tra byte/extension/MIME/signature, quét mã độc, decode ảnh, bỏ EXIF/GPS, crop/resize theo lựa chọn, ghi object dẫn xuất private.
4. Transaction chuyển asset `READY`, đổi `UserProfile.avatarAssetId`, đánh dấu avatar cũ orphan và audit tối thiểu.
5. Lỗi giữ avatar cũ; asset mới `REJECTED`, không tạo URL truy cập.

## 9. Authorization matrix M01

| Hành động                     | Admin                              | Teacher                            | Student                      | Chưa đăng nhập              |
| ----------------------------- | ---------------------------------- | ---------------------------------- | ---------------------------- | --------------------------- |
| Xem/sửa profile của mình      | Có                                 | Có                                 | Có                           | Không                       |
| Xem/thu hồi session của mình  | Có, sau TOTP                       | Có                                 | Có                           | Không                       |
| Cấp/khóa Teacher              | Có, re-auth + audit                | Không                              | Không                        | Không                       |
| Tra cứu Student               | Exact email, mục đích khẩn cấp     | Chỉ qua membership tương lai       | Chỉ mình                     | Không                       |
| Xem nội dung lớp/điểm/phí/tệp | Không                              | Chỉ workspace mình ở milestone sau | Chỉ mình ở milestone sau     | Không                       |
| Sửa workspace                 | Chỉ status/limit/control được phép | Workspace mình                     | Không                        | Không                       |
| Xem Admin summary             | Có                                 | Không                              | Không                        | Không                       |
| Giới thiệu Teacher            | Không cần                          | Có                                 | Không                        | Không                       |
| Xem audit hệ thống            | Có, lọc/redacted                   | Chỉ security events của mình       | Chỉ security events của mình | Không                       |
| Kích hoạt/reset/verify        | Theo token/challenge               | Theo token/challenge               | Theo token/challenge         | Theo token/challenge hợp lệ |

Mọi deny ở server trả 403 hoặc 404 theo nguy cơ enumeration, không kèm metadata riêng tư; UI ẩn nút chỉ là hỗ trợ trải nghiệm.

## 10. Hợp đồng HTTP và error

Route Handler/Server Action chỉ làm: parse Zod → lấy session/challenge → resolve actor/context → gọi command/query service → map result. Không chứa transaction hay policy nghiệp vụ.

### 10.1 Nhóm route

| Nhóm           | Route/command chính                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Auth           | `/api/auth/*`; `/activate`; `/verify-email`; `/reset-password`; `/auth/totp`; `/auth/session-limit`                                       |
| Self           | `GET/PATCH /api/me/profile`; `/api/me/email-change`; `/api/me/sessions`; `/api/me/accounts`; `/api/me/deletion-request`; `/api/me/export` |
| Avatar         | `POST /api/me/avatar-uploads`; `POST .../{id}/complete`; `GET .../{id}`; `DELETE /api/me/avatar`                                          |
| Workspace      | `GET/PATCH /api/workspace/settings`; `/slug`; `/usage`; `/limits`; `/referrals`                                                           |
| Admin identity | `/api/admin/teachers`; `/provisionings`; `/locks`; `/role-changes`; `/student-emergency-lookup`                                           |
| Admin control  | `/api/admin/workspaces`; `/settings`; `/announcements`; `/maintenance`; `/audit`; `/email-deliveries`; `/health`; `/backups`; `/support`  |

API nội bộ không cần public versioning ở M01 nhưng DTO có `schemaVersion: 1` cho export/audit payload lâu dài.

### 10.2 Error envelope

```json
{
  "error": {
    "code": "SESSION_LIMIT_REACHED",
    "messageKey": "auth.sessionLimitReached",
    "fieldErrors": {},
    "requestId": "opaque-id",
    "retryAfterSeconds": 60
  }
}
```

Không trả raw database/SMTP/storage error. Mã chính: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `VALIDATION_FAILED`, `RATE_LIMITED`, `REAUTH_REQUIRED`, `TOTP_REQUIRED`, `SESSION_LIMIT_REACHED`, `TOKEN_INVALID_OR_EXPIRED`, `ACCOUNT_LOCKED`, `WORKSPACE_LOCKED`, `QUOTA_EXCEEDED`, `IDEMPOTENCY_CONFLICT`.

## 11. UI và user flow

### 11.1 Auth

- Đăng nhập email/mật khẩu và Google; “nhớ đăng nhập”; hiện/ẩn password; cho paste.
- Kích hoạt Teacher/Admin; verify email; quên/reset password.
- TOTP enrol/challenge/recovery cho Admin.
- Màn chọn session cần thu hồi khi đủ năm.
- Thông báo không tiết lộ email/account có tồn tại.

### 11.2 Tài khoản

Tabs bắt buộc: Hồ sơ cá nhân; Bảo mật; Thiết bị đăng nhập; Tài khoản liên kết; Ngôn ngữ và giao diện; Quyền riêng tư và dữ liệu.

Hồ sơ hỗ trợ Unicode Việt/Hán/Pinyin, phone E.164, avatar pipeline async, locale/timezone/theme. Ngày sinh là tùy chọn; không dùng trường này như cơ chế pháp lý duy nhất để xác định đồng ý của trẻ em.

### 11.3 Teacher

- Workspace: tên/slug/thương hiệu/liên hệ/mạng xã hội, privacy toggle, usage/limit.
- Giới thiệu Teacher: tạo, trạng thái, lý do từ chối, cooldown.
- Public profile draft chỉ preview; không có nút publish M01.

### 11.4 Admin

Menu theo `ADMIN-032`: Tổng quan; Giáo viên; Lời mời giáo viên; Tài khoản; Workspace; Cấu hình hệ thống; Lưu trữ; Email; Nhật ký hệ thống; Yêu cầu hỗ trợ; Bảo trì; Sức khỏe hệ thống; Hồ sơ Admin.

Màn chưa có capability milestone sau phải ghi rõ trạng thái, không hiển thị dữ liệu mẫu như dữ liệu thật.

### 11.5 Chất lượng giao diện

- Mọi route M01 có `vi`, `en`, `zh-CN`; test thiếu key thất bại build/test.
- Sáng/Tối/Theo thiết bị; mobile/desktop; text dài và bộ gõ Trung.
- Focus rõ, vùng bấm tối thiểu 44 px, label/error không chỉ dựa màu, giảm motion theo OS.
- Bảng Admin có chế độ card/scroll hợp lý trên mobile; thao tác rủi ro không dựa vào hover.

## 12. Bảo mật và riêng tư

- Password 8–24 ký tự; đếm nhất quán server/client, chặn danh sách phổ biến (chủ dự án nới ngày 10/12/2026: bỏ chặn password gắn email/tên và chấm điểm zxcvbn); không log password, không trim/normalize password âm thầm.
- Rate limit sign-in: 5 lần sai/15 phút theo account, tăng dần khi tái phạm; theo IP 50 lần sai/15 phút (quyết định 09/12/2026 cho mạng lớp học dùng chung); resend 60 giây, 5/giờ, 10/ngày/email + IP.
- Session cookie `HttpOnly`, `Secure` production, `SameSite=Lax` hoặc chặt hơn theo flow; origin/CSRF kiểm tra ở mọi mutation.
- Token một lần có purpose/audience/version/expiry; lưu hash, so sánh constant-time; URL/token không vào log, analytics hay email delivery UI.
- Google tắt implicit sign-up; chỉ chấp nhận provider báo email verified; linking cần re-auth và email khớp.
- Admin TOTP bắt buộc, không trusted-device bypass ở V1; recovery codes lưu offline. Reset TOTP vận hành là thao tác break-glass có xác minh chủ dự án và audit, không có nút tự mở cho người khác.
- IP chỉ dùng security/rate limit; UI thiết bị không hiển thị GPS. Log redact cookie, authorization, token, password, secret và PII không cần thiết.
- Avatar/support object private; signed URL 1–5 phút và kiểm tra quyền mỗi request khi cần thu hồi tức thì.
- Trẻ em: chưa mở dữ liệu thật đến khi quy trình consent/guardian/legal review được phê duyệt; M01 không tự suy ra consent chỉ từ ngày sinh.
- Dependency/auth plugin phải được pin lockfile, review migration và test đường nâng cấp trước merge.

## 13. Jobs và observability

| Job                            | Dedupe/idempotency                     | Kết quả                                                    |
| ------------------------------ | -------------------------------------- | ---------------------------------------------------------- |
| Email delivery                 | `outboxEventId + template + recipient` | retry có backoff; lỗi redacted; không gửi token đã hết hạn |
| Expire activation/verification | purpose + token version                | chuyển expired, không xóa user/workspace                   |
| Expire lock                    | lock id + expiry                       | release đúng lock; chỉ active khi không còn lock           |
| Session cleanup                | session id                             | xóa/revoke session hết hạn                                 |
| Media scan/process             | media asset id + source checksum       | READY/REJECTED; không đổi avatar khi lỗi                   |
| Orphan cleanup                 | object key + lifecycle version         | chỉ xóa khi không còn reference và hết grace period        |
| Usage reconcile                | workspace + snapshot time              | so sánh projection/object metadata, cảnh báo lệch          |

Metrics/log tối thiểu: auth success/failure theo lý do không PII, rate-limit hit, active session count, provisioning/email latency, outbox backlog, scan queue, lock/unlock, RLS deny/security events, database/storage/SMTP health. Mọi log có `requestId`; không dùng email thô làm metric label.

## 14. Kế hoạch kiểm thử

### 14.1 Nghiệm thu SRS

| Test     | Phạm vi thực thi M01                                                                                                                                 |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AT-001` | Provisioning bắt buộc; Google email chưa mời không tạo user; email chuẩn hóa không trùng; email mới chỉ có hiệu lực sau verify.                      |
| `AT-002` | Password 11/12/24/25; weak password; session thứ 6 challenge; reset/revoke; Admin thiếu TOTP bị chặn; token cũ vô hiệu sau resend.                   |
| `AT-003` | 5 lần sai/15 phút; account/IP throttling và escalation; resend trước 60 giây/qua giới hạn; không khóa vĩnh viễn.                                     |
| `AT-004` | Hai workspace A/B + Student + Admin gọi ID chéo; 403/404 không payload; Admin chỉ projection; không tạo Admin thứ hai.                               |
| `AT-005` | Khóa Teacher thu hồi session, khóa workspace và các quyền tương lai; giữ dữ liệu; chỉ lịch đã có là contract cho M03.                                |
| `AT-006` | Slug trùng/reserved/cooldown/redirect; chạm course/class/student/byte limit; giảm quota không xóa và guard chặn tăng.                                |
| `AT-007` | Duyệt/từ chối referral, resend/cancel activation, timed/multiple locks, quota rollback, audit redacted, secret không hiển thị.                       |
| `AT-008` | Unicode Việt/Hán/Pinyin, E.164, email normalization, avatar EXIF/GPS removed; contract mã HV giữ cho M03; Teacher không sửa profile account Student. |

`AT-035`: kiểm tra guard bảo vệ trẻ em/consent trước tiếp nhận hoặc công khai dữ liệu thật. `AT-036`: SQL/XSS/CSRF/SSRF, runtime role không bypass RLS, export/admin/worker không cross-tenant, log không secret.

### 14.2 Kim tự tháp test

- Unit: validators, state transition, authorization policy, effective settings/limits, redaction, password/session rules.
- Database integration: unique/partial index, trigger, RLS missing/cross-tenant/admin projection, transaction rollback, race provisioning/slug/quota.
- Service integration: Better Auth hooks/plugins, outbox, SMTP Mailpit, RustFS quarantine, scanner stub/real local adapter.
- E2E: activation → login → profile; Admin TOTP → provision/lock/unlock; session cap; workspace slug/quota; avatar async; all locale/theme/mobile combinations trọng yếu.
- Security: negative authorization cho mọi query/mutation; token replay; email enumeration; stale session; idempotency replay; XSS payload ở profile/support/announcement.
- Accessibility: keyboard, focus, labels/errors, contrast, reduced motion và responsive.

Không dùng dữ liệu thật. Fixture tạo ngẫu nhiên, có scope test và tự dọn; không seed tài khoản mẫu.

## 15. Backlog triển khai đề xuất

| Thứ tự | Epic                         | Đầu ra/cổng                                                                                                                    |
| ------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| M01-00 | Repository fit-gap và spike  | Ma trận 122 mã; spike Better Auth session-cap/TOTP/Google; quyết định open items mục 17.                                       |
| M01-01 | Database/security foundation | Schema, reviewed SQL migration, RLS context, audit/outbox/idempotency, race tests.                                             |
| M01-02 | Identity/auth                | Bootstrap Admin, provisioning, activation, login/reset/verify, Google, TOTP, session/device, rate limit.                       |
| M01-03 | Profile/media                | UserProfile, preferences, email change, linked account, deletion request, avatar quarantine/scan/process.                      |
| M01-04 | Workspace                    | Workspace/profile/slug, limits/usage, lock/archive controls, Teacher settings/referral.                                        |
| M01-05 | Admin console                | Dashboard projection, Teacher/account/workspace controls, config, email, audit, support, maintenance, health/backup read-only. |
| M01-06 | UI/i18n/a11y                 | `vi/en/zh-CN`, themes, responsive flows, error states, E2E/a11y.                                                               |
| M01-07 | Hardening/acceptance         | AT-001–008 + 035/036, load baseline, restore/smoke local, docs/runbooks, evidence pack.                                        |

Không chia backlog chỉ theo frontend/backend. Mỗi story là vertical slice có migration/policy/service/adapter/UI/test khi cần và liên kết mã SRS.

## 16. Definition of Ready và Done

### Ready cho một story M01

- Có mã SRS và acceptance scenario.
- DTO, actor/policy, transaction boundary và error codes đã rõ.
- Có quyết định về PII/audit/outbox/idempotency.
- Nếu có file/quota, đã đối chiếu quy tắc lưu trữ V1.
- Không còn open decision làm thay đổi state/schema của story.

### Done

- Code đúng ranh giới modular monolith; migration SQL được review.
- Unit/integration/E2E/security/a11y tương xứng đã PASS và có bằng chứng.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` PASS; chạy integration/E2E/Docker smoke cho phần liên quan.
- Hai theme, ba locale, mobile/desktop được kiểm tra.
- Không seed/dữ liệu thật; docs/API/runbook/traceability được cập nhật.
- Không tuyên bố production-ready nếu chưa qua E5.

## 17. Quyết định đã được phê duyệt

Chủ dự án phê duyệt toàn bộ quyết định dưới đây ngày 08/12/2026. Việc chọn tên dependency hoặc nhà cung cấp cụ thể vẫn là task kỹ thuật theo đúng tiêu chí đã duyệt, không mở lại quy tắc nghiệp vụ.

| Mã      | Quyết định được duyệt                                                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| M01-A01 | TOTP dùng recovery codes lưu offline; reset khẩn cấp qua break-glass CLI, xác minh trực tiếp chủ dự án, bắt buộc lý do và audit.               |
| M01-A02 | Chặn password dễ đoán bằng thư viện/dataset đã review và pin version; test bằng tập cố định, không gọi dịch vụ ngoài khi login.                |
| M01-A03 | Đóng workspace dùng workflow `CLOSURE_PENDING`, không tái dùng `LOCKED`; quyền chi tiết tiếp tục được cụ thể hóa ở DATA/M08.                   |
| M01-A04 | Ảnh support tối đa 5 ảnh × 5 MB/yêu cầu, quota hệ thống riêng, vẫn áp dụng allowlist/scan/quarantine.                                          |
| M01-A05 | Đổi Teacher ↔ Student dùng registry precondition mở rộng; chỉ execute khi mọi dependency PASS và workspace đã archived đúng quy trình khi cần. |
| M01-A06 | Rà soát pháp lý/operational về trẻ em, consent và retention là cổng bắt buộc trước dữ liệu thật; ngày sinh không thay thế consent.             |
| M01-A07 | M01 xây adapter + contract/test cho scanner và backup; provider production chỉ được chọn sau đánh giá chi phí và cổng E5.                      |

## 18. Truy xuất yêu cầu

| Dải yêu cầu         | Thành phần thiết kế                                                   | Test chính             |
| ------------------- | --------------------------------------------------------------------- | ---------------------- |
| `USER-001`–`010`    | User/status, provisioning, role change, deletion request              | AT-001, AT-004, AT-008 |
| `AUTH-001`–`013`    | Better Auth wrapper, TOTP, session cap, token/rate-limit/outbox       | AT-002, AT-003         |
| `RBAC-001`–`015`    | policy service, RLS, admin projection, locks, audit                   | AT-004, AT-005, AT-036 |
| `WS-001`–`006`      | Workspace, profile, slug history                                      | AT-006                 |
| `WS-007`–`015`      | limits, usage projection, quota guard/admin override                  | AT-006, AT-007         |
| `WS-016`–`024`      | status/closure request, branding, export contract, config registry    | AT-005, AT-006, AT-007 |
| `ADMIN-001`–`016`   | dashboard, provisioning/referral, locks, role change, search/export   | AT-007                 |
| `ADMIN-017`–`032`   | settings, audit, email, announcement, maintenance, health/support     | AT-007, AT-036         |
| `PROFILE-001`–`016` | validation, preferences, avatar, Google import, onboarding            | AT-008, AT-035         |
| `PROFILE-017`–`028` | profile access, teacher draft, privacy/export/audit/tabs, HV contract | AT-004, AT-008         |

Mỗi task/PR sau này phải trỏ đến mã yêu cầu cụ thể, test và mục thiết kế bị tác động. Nếu thay state, quyền, storage hoặc ranh giới module, cập nhật tài liệu và ADR trước hoặc cùng thay đổi code.
