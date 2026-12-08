# M01 — Sơ đồ tuần tự

Trạng thái: **Accepted**, ngày 08/12/2026. Các sơ đồ này là phần triển khai của [thiết kế chi tiết M01](m01-thiet-ke-chi-tiet.md) và [ADR 0003](../adr/0003-m01-identity-tenancy.md). Chúng mô tả thứ tự gọi và ranh giới transaction; chưa phải bằng chứng code đã hoàn thành.

## Quy ước

- `UI`: giao diện Next.js; `Adapter`: Route Handler hoặc Server Action mỏng.
- `Policy/Service`: backend module sở hữu authorization, state transition và transaction.
- `DB`: PostgreSQL qua runtime role không sở hữu bảng; bảng tenant chịu RLS.
- `Outbox`: bản ghi tạo cùng transaction nghiệp vụ; `Worker`: pg-boss consumer.
- Mọi mutation có `requestId`; thao tác có nguy cơ lặp dùng idempotency key.
- Nhánh deny trả 403/404 phù hợp, không lộ metadata; token/password/secret không vào log.

## SQ-01 — Yêu cầu tenant và RLS

Áp dụng: `RBAC-004`, `RBAC-008`, `RBAC-013`, `AT-004`, `AT-036`.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as Next.js UI
  participant Adapter
  participant Auth as Better Auth
  participant Policy
  participant Service
  participant DB as PostgreSQL + RLS

  User->>UI: Mở tài nguyên theo slug/ID
  UI->>Adapter: Request + cookie
  Adapter->>Auth: getSession(headers)
  Auth-->>Adapter: actor(id, role, status)
  Adapter->>Policy: authorize(actor, action, resource selector)
  Policy->>DB: Resolve workspace và quyền bằng dữ liệu server
  DB-->>Policy: AuthorizedWorkspaceContext hoặc deny
  alt Được phép
    Policy-->>Adapter: context đã ký kiểu
    Adapter->>Service: query/command(input, context)
    Service->>DB: BEGIN + set_config user/role/workspace/request
    DB->>DB: Áp dụng RLS default-deny
    DB-->>Service: DTO đã lọc
    Service-->>Adapter: result
    Adapter-->>UI: 200/204
  else Sai workspace hoặc không đủ quyền
    Policy->>DB: Ghi security event tối thiểu khi cần
    Policy-->>Adapter: deny
    Adapter-->>UI: 403 hoặc 404, không payload riêng tư
  end
```

## SQ-02 — Khóa, mở khóa và tự hết hạn khóa

Áp dụng: `AUTH-013`, `RBAC-012`, `ADMIN-009`–`013`, `WS-022`, `AT-005`, `AT-007`.

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant UI as Admin UI
  participant Identity
  participant DB
  participant Outbox
  participant Worker
  actor User

  Admin->>UI: Khóa user, nhập lý do/thời hạn
  UI->>Identity: lockUser(target, reason, expiry, reAuth)
  Identity->>DB: BEGIN; tạo AccountLock
  Identity->>DB: Tính effective status LOCKED
  Identity->>DB: Revoke mọi session
  opt Target là Teacher
    Identity->>DB: Workspace LOCKED + cập nhật admin projection
  end
  Identity->>DB: AuditEvent + OutboxEvent; COMMIT
  Outbox->>Worker: Email thông báo
  Worker-->>User: Thông báo khóa

  alt Admin mở thủ công
    Admin->>Identity: releaseLock(lockId, reason, reAuth)
  else Đến thời hạn
    Worker->>Identity: expireLock(lockId, expectedExpiry)
  end
  Identity->>DB: BEGIN; release đúng lock; tìm lock còn hiệu lực
  alt Còn lock khác
    Identity->>DB: Giữ LOCKED
  else Không còn lock
    Identity->>DB: User ACTIVE; Workspace ACTIVE nếu không có blocker khác
    Identity->>DB: Audit/outbox; COMMIT
    Worker-->>User: Thông báo mở khóa, yêu cầu login lại
  end
```

## SQ-03 — Đổi vai trò Teacher ↔ Student

Áp dụng: `USER-001`, `RBAC-003`, `ADMIN-014`, `M01-A03`, `M01-A05`.

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant UI as Admin UI
  participant Role as Role Change Service
  participant Registry as Precondition Registry
  participant DB
  participant Outbox
  actor User

  Admin->>UI: Yêu cầu đổi role + lý do
  UI->>Role: previewChange(target, toRole)
  Role->>Registry: Chạy validators của các milestone đã cài
  Registry->>DB: Kiểm tra workspace/data/nghĩa vụ/lock
  Registry-->>Role: PASS/BLOCKED + lý do đã lọc
  Role-->>UI: Preview hậu quả
  alt Có blocker
    UI-->>Admin: Không cho xác nhận
  else Tất cả PASS
    Admin->>UI: Xác nhận gửi consent
    UI->>Role: requestConsent(reAuth, reason)
    Role->>DB: Tạo request + token hash + outbox
    Outbox-->>User: Link đồng ý
    User->>Role: consent(token)
    Role->>Registry: Chạy lại validators trong thời điểm execute
    Role->>DB: BEGIN + lock user/workspace
    alt Teacher sang Student
      Role->>DB: Yêu cầu workspace ARCHIVED/CLOSURE hoàn tất
    else Student sang Teacher
      Role->>DB: Tạo Workspace + Limit + Usage
    end
    Role->>DB: Đổi role; revoke session; audit/outbox; COMMIT
    Role-->>User: Đăng nhập lại với role mới
  end
```

## SQ-04 — Đổi slug workspace và redirect 90 ngày

Áp dụng: `WS-005`–`006`, `AT-006`.

```mermaid
sequenceDiagram
  autonumber
  actor Teacher
  participant UI
  participant Workspace
  participant DB
  actor Visitor
  participant Router

  Teacher->>UI: Nhập slug mới
  UI->>Workspace: changeSlug(actor, slug)
  Workspace->>DB: BEGIN; lock workspace + slug target
  Workspace->>DB: Check format/reserved/unique/cooldown 30 ngày
  alt Không hợp lệ hoặc đã reserve
    DB-->>Workspace: conflict; rollback
    Workspace-->>UI: VALIDATION/CONFLICT
  else Hợp lệ
    Workspace->>DB: Lưu slug cũ với validUntil +90 ngày
    Workspace->>DB: Update slug + audit; COMMIT
    Workspace-->>UI: Slug mới
  end
  Visitor->>Router: GET /slug-cu
  Router->>DB: Lookup history còn hiệu lực
  DB-->>Router: slug mới, không kèm quyền tenant
  Router-->>Visitor: 308 redirect
```

## SQ-05 — Điều chỉnh quota và chặn reservation mới

Áp dụng: `WS-011`–`015`, `ADMIN-014`, `ADMIN-016`–`021`, `AT-006`, `AT-007`.

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant UI as Admin UI
  participant Limits
  participant DB
  participant Upload as Upload Guard
  actor User

  Admin->>UI: Nhập quota mới + lý do
  UI->>Limits: preview(workspace, quota, expectedVersion)
  Limits->>DB: Đọc effective limit + ready/reserved bytes
  Limits-->>UI: Hậu quả và OVER_LIMIT dự kiến
  Admin->>UI: Xác nhận
  UI->>Limits: apply(idempotencyKey, expectedVersion)
  Limits->>DB: BEGIN; optimistic version check
  Limits->>DB: Update override + audit + projection; COMMIT
  alt Usage lớn hơn quota mới
    Limits-->>UI: Thành công với trạng thái OVER_LIMIT, không xóa dữ liệu
    User->>Upload: Tạo upload reservation
    Upload->>DB: Đọc ready + reserved + effective limit
    Upload-->>User: QUOTA_EXCEEDED
  else Còn dung lượng
    Limits-->>UI: Thành công
    User->>Upload: Tạo upload reservation
    Upload->>DB: Atomic increment reserved bytes
    Upload-->>User: Reservation thành công
  end
```

## SQ-06 — Upload và thay avatar an toàn

Áp dụng: `PROFILE-010`–`014`, quy tắc lưu trữ V1, `AT-008`, `M01-A07`.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI
  participant Profile
  participant DB
  participant Storage as R2/RustFS quarantine
  participant Outbox
  participant Worker
  participant Scanner

  User->>UI: Chọn ảnh và crop 1:1
  UI->>Profile: createAvatarUpload(metadata)
  Profile->>Profile: Check extension/MIME khai báo/5 MB
  Profile->>DB: Tạo MediaAsset PENDING + reservation hệ thống
  Profile->>Storage: Tạo signed PUT ngắn hạn, object key ngẫu nhiên
  Storage-->>UI: Upload URL
  UI->>Storage: PUT binary vào quarantine
  UI->>Profile: completeUpload(assetId)
  Profile->>Storage: HEAD object, kiểm tra byte
  Profile->>DB: UPLOADED + OutboxEvent
  Outbox->>Worker: scan/process(assetId, checksum)
  Worker->>Storage: Đọc quarantine object
  Worker->>Scanner: Kiểm tra signature/MIME/mã độc/decode
  alt Tệp không hợp lệ
    Scanner-->>Worker: reject(reason code)
    Worker->>DB: REJECTED; release reservation; audit
    Worker-->>UI: Poll trả REJECTED
  else Hợp lệ
    Scanner-->>Worker: clean image
    Worker->>Worker: Bỏ EXIF/GPS, crop/resize ≤512, WebP ưu tiên
    Worker->>Storage: Ghi derived private object
    Worker->>DB: BEGIN; READY; swap avatar pointer; old asset ORPHAN; release reservation; COMMIT
    Worker-->>UI: Poll trả READY + avatar URL có quyền
  end
```

## SQ-07 — Cấu hình hệ thống và maintenance mode

Áp dụng: `ADMIN-017`–`022`, `ADMIN-026`, `ADMIN-030`–`031`, `WS-024`, `AT-007`.

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant UI
  participant Config
  participant Registry as Setting Registry
  participant DB
  participant Gate as Request Gate
  actor User

  Admin->>UI: Sửa setting hoặc maintenance mode
  UI->>Config: preview(key, value, version, reason, reAuth)
  Config->>Registry: Validate key/schema/safe bounds
  alt Secret hoặc vượt giới hạn an toàn
    Registry-->>UI: Từ chối, không lưu
  else Hợp lệ
    Registry-->>Config: Normalized value + impact
    Config-->>UI: Preview hậu quả
    Admin->>UI: Xác nhận
    UI->>Config: apply(idempotencyKey, expectedVersion)
    Config->>DB: BEGIN; version check; override + audit/outbox; COMMIT
    Config-->>UI: Effective setting mới
  end
  User->>Gate: Request mutation
  Gate->>DB: Đọc maintenance state/cache version
  alt READ_ONLY hoặc BLOCK_ALL
    Gate-->>User: 503/maintenance message theo locale
  else OFF
    Gate-->>User: Cho request tiếp tục
  end
```

## SQ-08 — Transactional outbox, email và retry

Áp dụng: `AUTH-011`, `ADMIN-021`, `ADMIN-023`, `AT-007`; là luồng dùng chung của mọi sơ đồ có email.

```mermaid
sequenceDiagram
  autonumber
  participant Service
  participant DB
  participant Dispatcher
  participant Boss as pg-boss
  participant Worker
  participant SMTP

  Service->>DB: BEGIN; thay đổi nghiệp vụ
  Service->>DB: INSERT OutboxEvent(dedupeKey, payload tối thiểu)
  Service->>DB: COMMIT
  Dispatcher->>DB: Claim outbox chưa publish bằng lock an toàn
  Dispatcher->>Boss: Enqueue job với outboxEventId
  Boss-->>Dispatcher: jobId
  Dispatcher->>DB: Mark published
  Boss->>Worker: Deliver job
  Worker->>DB: Kiểm tra event/token còn hiệu lực + EmailDelivery dedupe
  alt Đã gửi hoặc sự kiện hết hiệu lực
    Worker->>DB: Mark skipped/deduplicated
  else Còn hiệu lực
    Worker->>SMTP: Send template, không log token/body
    alt SMTP thành công
      SMTP-->>Worker: accepted
      Worker->>DB: EmailDelivery SENT
    else SMTP lỗi tạm thời
      SMTP-->>Worker: transient error
      Worker->>DB: FAILED_RETRYABLE + error code redacted
      Worker-->>Boss: Throw để retry với backoff
    else Lỗi vĩnh viễn
      SMTP-->>Worker: permanent error
      Worker->>DB: FAILED_FINAL + cảnh báo vận hành
    end
  end
```

## Chỉ mục sơ đồ và backlog

| Sơ đồ       | Epic chính    | Cổng kiểm thử                                                   |
| ----------- | ------------- | --------------------------------------------------------------- |
| SQ-01       | M01-01        | Cross-tenant, missing context, 403/404, RLS runtime role        |
| SQ-02–SQ-03 | M01-02/M01-05 | AT-004/005/007, multiple locks, consent, transaction rollback   |
| SQ-04–SQ-05 | M01-04/M01-05 | AT-006/007, race slug/quota, optimistic concurrency             |
| SQ-06       | M01-03        | AT-008, MIME/signature/scan/EXIF, failure giữ avatar cũ         |
| SQ-07–SQ-08 | M01-05/M01-07 | Audit, secret redaction, maintenance bypass, email retry/dedupe |
| SQ-09–SQ-15 | M01-02        | AT-001–003, Admin TOTP, session cap, token replay, enumeration  |

Nếu implementation thay đổi thứ tự transaction, điểm authorization, trạng thái hoặc retry so với sơ đồ, PR phải cập nhật sơ đồ và test liên quan trong cùng thay đổi.

## SQ-09 — Bootstrap Admin duy nhất

Áp dụng: `USER-001`–`005`, `AUTH-009`, `RBAC-001`, `ADMIN-004`, `M01-A01`.

```mermaid
sequenceDiagram
  autonumber
  actor Operator as Chủ dự án
  participant CLI as Bootstrap CLI
  participant Identity
  participant DB
  participant Outbox
  participant Worker
  participant SMTP
  actor Admin
  participant UI
  participant TOTP as Better Auth 2FA

  Operator->>CLI: Chạy bootstrap với email/name/phone
  CLI->>Identity: bootstrapAdmin(input, confirmation)
  Identity->>DB: BEGIN; kiểm tra chưa có ADMIN
  alt Đã có Admin
    DB-->>Identity: unique violation/domain conflict
    Identity-->>CLI: Từ chối, không tiết lộ credential
  else Chưa có Admin
    Identity->>DB: Tạo User(PENDING_ACTIVATION, ADMIN)
    Identity->>DB: Tạo provisioning token hash 72 giờ
    Identity->>DB: Ghi AuditEvent + OutboxEvent
    Identity->>DB: COMMIT
    Outbox->>Worker: Phát job activation
    Worker->>SMTP: Gửi link một lần
    SMTP-->>Admin: Email kích hoạt
    Admin->>UI: Mở link, nhập profile/password
    UI->>Identity: activateAdmin(token, input)
    Identity->>DB: Verify token version/expiry/unused
    Identity->>TOTP: Tạo setup challenge giới hạn quyền
    TOTP-->>UI: QR/secret một lần + recovery codes
    Admin->>UI: Xác nhận TOTP
    UI->>TOTP: verify code
    TOTP-->>Identity: verified
    Identity->>DB: BEGIN; credential + email verified + ACTIVE + token used + audit
    Identity->>DB: COMMIT
    Identity-->>UI: Kích hoạt xong, chuyển login
  end
```

## SQ-10 — Admin cấp và Teacher kích hoạt tài khoản

Áp dụng: `USER-002`–`005`, `AUTH-007`–`008`, `WS-001`–`002`, `ADMIN-002`–`003`, `AT-001`, `AT-002`, `AT-007`.

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant UI as Admin UI
  participant Adapter
  participant Identity
  participant DB
  participant Outbox
  participant Worker
  participant SMTP
  actor Teacher
  participant Activate as Activation UI
  participant Auth as Better Auth

  Admin->>UI: Nhập Teacher, workspace và hạn mức
  UI->>Adapter: POST provision + idempotency key
  Adapter->>Identity: provisionTeacher(actor, input)
  Identity->>Identity: Re-auth + validate + normalize
  Identity->>DB: BEGIN; lock normalized email
  alt Email đã tồn tại hoặc idempotency conflict
    DB-->>Identity: conflict
    Identity-->>Adapter: CONFLICT an toàn
    Adapter-->>UI: Không tạo bản sao
  else Hợp lệ
    Identity->>DB: Tạo User PENDING_ACTIVATION
    Identity->>DB: Tạo Workspace + Limit + Usage
    Identity->>DB: Tạo provisioning token version 1
    Identity->>DB: AuditEvent + OutboxEvent
    Identity->>DB: COMMIT
    Outbox->>Worker: Job activation email
    Worker->>SMTP: Gửi link 72 giờ
    SMTP-->>Teacher: Email kích hoạt
    Teacher->>Activate: Mở link, nhập phone/profile/password
    Activate->>Identity: activateTeacher(token, input)
    Identity->>DB: Verify purpose/version/expiry/unused
    alt Token sai, cũ hoặc hết hạn
      Identity-->>Activate: TOKEN_INVALID_OR_EXPIRED
    else Hợp lệ
      Identity->>Auth: Tạo credential đã băm
      Identity->>DB: BEGIN; email verified + ACTIVE + token used + audit/outbox
      Identity->>DB: COMMIT
      Identity-->>Activate: Thành công, chuyển login
    end
  end
```

## SQ-11 — Teacher giới thiệu, Admin duyệt hoặc từ chối

Áp dụng: `ADMIN-005`–`008`, `RBAC-015`, `AT-007`.

```mermaid
sequenceDiagram
  autonumber
  actor Teacher
  participant TUI as Teacher UI
  participant Referral
  participant DB
  actor Admin
  participant AUI as Admin UI
  participant Identity
  participant Outbox

  Teacher->>TUI: Gửi thông tin người được giới thiệu
  TUI->>Referral: createReferral(actor, input)
  Referral->>DB: Kiểm tra max 5 pending, email pending, cooldown 7 ngày
  alt Vi phạm giới hạn
    Referral-->>TUI: VALIDATION/CONFLICT
  else Hợp lệ
    Referral->>DB: Tạo PENDING + audit
    Referral-->>TUI: Đã tiếp nhận
  end
  Admin->>AUI: Mở referral và review
  alt Từ chối
    AUI->>Referral: reject(id, reason)
    Referral->>DB: REJECTED + reviewer + audit + outbox
    Outbox-->>Teacher: Thông báo lý do
  else Duyệt
    AUI->>Referral: approve(id, workspace/limit)
    Referral->>DB: BEGIN; lock referral + normalized email
    Referral->>Identity: provisionTeacher trong cùng transaction
    Identity->>DB: User + Workspace + Provisioning
    Referral->>DB: APPROVED + audit + outbox; COMMIT
    Outbox-->>Teacher: Thông báo đã duyệt
  end
```

## SQ-12 — Đăng nhập, Admin TOTP và giới hạn năm phiên

Áp dụng: `AUTH-002`–`006`, `AUTH-009`, `AUTH-011`, `AT-002`, `AT-003`.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as Login UI
  participant Auth as Better Auth wrapper
  participant Rate as Rate-limit policy
  participant DB
  participant TOTP
  participant Outbox

  User->>UI: Email/password + remember me
  UI->>Auth: signIn(input, device)
  Auth->>Rate: Check account key + IP key
  alt Đang bị giới hạn
    Rate-->>UI: RATE_LIMITED + retryAfter
  else Được thử
    Auth->>Auth: Verify credential
    alt Credential sai
      Auth->>Rate: Tăng failure counters
      Auth-->>UI: Thông báo chung
    else Credential đúng
      Auth->>DB: Kiểm tra status/emailVerified/credentialVersion
      alt User là Admin
        Auth-->>UI: TOTP_REQUIRED + challenge ngắn hạn
        User->>UI: Nhập TOTP
        UI->>TOTP: verify(challenge, code)
        TOTP-->>Auth: verified
      end
      Auth->>DB: Đếm session active
      alt Ít hơn 5 phiên
        Auth->>DB: Tạo session 7 ngày hoặc 30 ngày
        Auth->>Outbox: Security alert nếu thiết bị mới
        Auth-->>UI: Session cookie
      else Đã đủ 5 phiên
        Auth->>DB: Tạo SESSION_CAP challenge 5 phút
        Auth-->>UI: Danh sách thiết bị đã lọc
        User->>UI: Chọn phiên hoặc xác nhận phiên lâu nhất
        UI->>Auth: resolveSessionCap(challenge, sessionId)
        Auth->>DB: BEGIN; revoke phiên chọn; tạo phiên mới; COMMIT
        Auth-->>UI: Session cookie
      end
    end
  end
```

## SQ-13 — Liên kết và đăng nhập Google

Áp dụng: `USER-002`–`003`, `AUTH-011`–`012`, `PROFILE-014`, `AT-001`.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as Linked Accounts UI
  participant Auth
  participant Google
  participant DB
  participant Outbox

  User->>UI: Chọn liên kết Google
  UI->>Auth: Yêu cầu re-auth bằng phương thức hiện có
  Auth-->>UI: Re-auth challenge hợp lệ
  UI->>Google: OAuth authorization
  Google-->>Auth: Callback + verified email
  Auth->>DB: So khớp normalized email với user hiện tại
  alt Email không verified hoặc không khớp
    Auth-->>UI: Từ chối liên kết
  else Khớp
    Auth->>DB: BEGIN; tạo provider Account; audit/outbox; COMMIT
    Outbox-->>User: Email cảnh báo liên kết
    Auth-->>UI: Liên kết thành công
  end

  User->>Auth: Đăng nhập Google lần sau
  Auth->>DB: Tìm provider Account đã link + User ACTIVE
  alt Chưa link hoặc user chưa được kích hoạt
    Auth-->>User: Không tạo session, yêu cầu phương thức hiện có
  else Hợp lệ
    Auth->>DB: Áp dụng TOTP/session-cap như SQ-12
    Auth-->>User: Session cookie
  end
```

## SQ-14 — Đặt lại mật khẩu

Áp dụng: `AUTH-007`–`008`, `AUTH-010`–`011`, `AUTH-013`, `AT-002`, `AT-003`.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI
  participant Identity
  participant DB
  participant Outbox
  participant Worker
  participant SMTP
  participant Auth

  User->>UI: Yêu cầu reset email
  UI->>Identity: requestPasswordReset(email, IP)
  Identity->>DB: Check resend/rate-limit
  Identity-->>UI: Luôn trả thông báo chung
  opt User tồn tại và được phép
    Identity->>DB: Vô hiệu token cũ; tạo token hash 30 phút
    Identity->>DB: Ghi OutboxEvent
    Outbox->>Worker: Job reset email
    Worker->>SMTP: Gửi link một lần
    SMTP-->>User: Email reset
  end
  User->>UI: Mở link và nhập password mới
  UI->>Identity: resetPassword(token, password)
  Identity->>DB: Verify token version/expiry/unused
  Identity->>Auth: Validate 12–24 + denylist; hash
  Identity->>DB: BEGIN; đổi credential; revoke mọi session; mark token used; audit/outbox; COMMIT
  Identity-->>UI: Thành công, đăng nhập lại
```

## SQ-15 — Đổi email đã xác minh

Áp dụng: `USER-005`–`007`, `AUTH-007`–`008`, `AUTH-011`, `PROFILE-004`, `PROFILE-009`, `AT-001`.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI
  participant Identity
  participant DB
  participant Outbox
  participant Worker
  participant SMTP

  User->>UI: Nhập email mới
  UI->>Identity: requestEmailChange(newEmail, reAuthProof)
  Identity->>DB: Normalize + lock/check unique + rate-limit
  Identity->>DB: Tạo token hash 30 phút, chưa đổi User.email
  Identity->>DB: Outbox cảnh báo email cũ + verify email mới
  Outbox->>Worker: Hai email jobs
  Worker->>SMTP: Gửi cảnh báo cũ và link mới
  SMTP-->>User: Email xác minh
  User->>UI: Mở link
  UI->>Identity: confirmEmailChange(token)
  Identity->>DB: BEGIN; verify token và unique lần cuối
  alt Email đích đã được dùng
    DB-->>Identity: conflict; rollback
    Identity-->>UI: Không đổi email
  else Hợp lệ
    Identity->>DB: Update email + mark verified + audit + token used
    Identity->>DB: Outbox cảnh báo cả hai địa chỉ; COMMIT
    Identity-->>UI: Thành công
  end
```
