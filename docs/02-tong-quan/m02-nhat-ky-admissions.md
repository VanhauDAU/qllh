# Nhật ký M02 — tuyển sinh, lời mời

Nhánh `feat/m02-admissions` (Claude), phạm vi M02-03, M02-04, M02-05, M02-06 theo [phân công](m02-phan-cong.md).

## Đã thực hiện

### Backend (`backend/services/src/m02/admissions/`)

- **Cài đặt tuyển sinh và form** (`settings.ts`): xem/sửa cài đặt (DRAFT/ACTIVE, `expectedVersion`), mở tuyển lần đầu tự tạo form mặc định, phát hành phiên bản form mới (đơn cũ giữ phiên bản cũ), danh sách phiên bản kèm số đơn, danh sách lớp cho màn tuyển sinh.
- **Luồng công khai** (`public.ts`, `security.ts`, `placement.ts`):
  - Xem lớp qua `m02_public_class`.
  - Gửi đơn với honeypot và giới hạn tần suất theo email/IP/workspace. Khóa giới hạn là HMAC, không lưu email/IP thô.
  - Phản hồi luôn trung tính. Nếu người đó đã có đơn hiện hành hoặc vừa bị từ chối trong thời gian chờ, hệ thống không tạo đơn mới mà gửi liên kết xem đơn.
  - Xác minh email trong `withCapacityLock`: cấp mã DK, chuyển sang PENDING, WAITLISTED hoặc CANCELLED kèm lý do công khai (Q02, Q10), và gắn Student nếu email trùng.
  - Xem đơn bằng email + mã DK (Q08): liên kết một lần 60 phút đổi lấy phiên khách 30 phút. Phiên là cookie `qllh_applicant` ký HMAC, chỉ cho đúng một đơn.
  - Sửa trường bổ sung (có revision) và rút đơn.
- **Giáo viên xét đơn** (`review.ts`):
  - Danh sách lọc/tìm/cursor kèm số đơn theo trạng thái, và chi tiết đơn.
  - Duyệt nghĩa là phát hành lời mời. Ngoài ra có từ chối, chuyển chờ, khôi phục và ghi chú riêng.
  - Thao tác hàng loạt ≤50 đơn theo thứ tự hàng chờ, mỗi đơn chạy trong một SAVEPOINT riêng và trả kết quả từng dòng.
  - Đổi thứ tự danh sách chờ (positionKey cách 1.024, hết khoảng thì đánh lại) và xuất CSV (BOM, chống CSV injection, có audit).
- **Lời mời** (`invitations.ts`):
  - Phát hành từ ba nguồn (trực tiếp, từ đơn, từ danh sách chờ), mỗi lần ≤20 người với SAVEPOINT.
  - Vượt hàng chờ phải ghi lý do. Học phí riêng cũng phải có lý do.
  - Gửi lại (≤3 lần, cách nhau 60 giây, không đổi hạn), thu hồi, và phát hành lại khi sai email (giữ chỗ trong cùng transaction).
  - Lời mời quá hạn được hết hạn ngay dưới khóa (AT-012). Danh sách cho giáo viên không lộ tài khoản.
- **Người nhận/học viên** (`acceptance.ts`):
  - Mở liên kết lời mời, rồi chuyển sang tạo Student, đăng nhập hoặc báo sai vai trò.
  - Tạo Student ACTIVE bằng token (Q04 bước 1).
  - Nhận lời trong ngữ cảnh `INVITATION_ACCEPT`: idempotent, có guard trẻ em (Q06). Tạo WorkspaceStudent (HV), Membership, MembershipChange, Receivable (HP), ConsentRecord `CLASS_ENROLMENT`. Hold chuyển CONSUMED, đơn chuyển ENROLLED, cập nhật `WorkspaceUsage`.
  - Từ chối lời mời, xem lớp/đơn/lời mời của tôi, sửa/rút đơn của tôi, và gửi đơn khi đã đăng nhập (không cần xác minh, cấp DK ngay).
- **Worker** (`dispatch.ts`, `backend/src/index.ts`, phần M02):
  - Email M02 dựng tại thời điểm dispatch, theo quy tắc F-01 của M01 (#7). Token thô là HMAC tất định của (loại, id, `tokenVersion`). Dispatch chỉ gắn hash khi `tokenVersion` còn khớp; nội dung email mang chỗ đặt `M02_LINK` kèm `tokenRef`. Job email dựng link bằng `m02TokenLink` lúc gửi, nên mã thô không nằm trong outbox lẫn job email. Link lời mời đã dùng không sống lại khi phát lại cùng phiên bản.
  - Thông báo trong ứng dụng cho giáo viên.
  - Job `m02-admission-sweep` mỗi phút: hết hạn lời mời, nhắc một lần trước hạn 12 giờ (xoay token), xóa đơn UNVERIFIED quá 7 ngày.
- **Migration** `202612100301_m02_admissions_lookups`:
  - Hàm `m02_workspace_by_slug`.
  - Policy cho APPLICANT đọc Course.
  - Policy cho STUDENT đọc Workspace và AdmissionFormVersion liên quan.
- **Lớp route** `backend/src/m02.ts` (export `@qllh/backend/m02`): actor học viên, IP khách, cookie phiên khách, băm mật khẩu khi tạo Student.

### API (`frontend/src/app/api/m02/`)

`classes/[classId]/{admission,form-versions,waitlist,invitations}`, `applications/**` (danh sách, chi tiết, `[action]` approve/reject/waitlist/restore/note, `bulk`, `export`), `invitations/**` (`[action]` resend/revoke/reissue), `public/**` (lớp, verify, access-link, access, application), `invitation-links/**` (mở, activate, resend), `me/**` (applications, invitations accept/decline, classes).

### UI

- **Giáo viên:**
  - `/giaovien/tuyen-sinh`: tab trạng thái có số đếm, lọc, chọn nhiều để duyệt/chờ/từ chối, chi tiết kèm ghi chú, xuất CSV.
  - `/giaovien/loi-moi`: mời ≤20 người, gửi lại/thu hồi/phát hành lại, tab danh sách chờ đổi thứ tự có lý do.
  - `ClassAdmissionTab`: cài đặt, link công khai, trình sửa form.
  - Menu "Đơn đăng ký" và "Lời mời" đã có `href`.
- **Công khai:** `/[slug]/lop/[classCode]`, `/don-dang-ky` (xin liên kết, xem/sửa/rút đơn), `/don-dang-ky/xac-minh`, `/don-dang-ky/truy-cap`, `/loi-moi` (tạo tài khoản Student / đăng nhập).
- **Học viên:** một trang `/hocvien/lop-hoc` gồm lời mời đang chờ (nút “Vào lớp” một chạm hoặc từ chối), lớp đang học và đơn đăng ký; `/hocvien/loi-moi` và `/hocvien/don-dang-ky` chỉ còn chuyển hướng về trang này (09/12/2026).
- Chuỗi vi/en/zh-CN ở `frontend/i18n/src/m02-admissions.ts` (tiền tố `m02Admissions`). Trang công khai dùng header chung có chọn Sáng/Tối/Theo thiết bị và ngôn ngữ.

## Quyết định nhỏ (trong khuôn thiết kế)

1. **Ghi dưới SYSTEM có workspace.** Xác minh, rút đơn và mở liên kết ghi dưới `SYSTEM` kèm workspace, nhưng chỉ sau khi server đã kiểm tra token hoặc phiên. Lý do: policy `PUBLIC_ADMISSION`/`APPLICANT` không cho ghi CodeCounter/WaitlistEntry, và việc đọc vẫn đi qua ngữ cảnh hẹp.
2. **Revision của khách ghi bằng `createMany`.** Khách không có quyền SELECT revision, nên `INSERT … RETURNING` bị RLS chặn.
3. **Outbox M02 chỉ chứa id + `workspaceId` + `tokenVersion`.** Email tra dữ liệu dưới SYSTEM tại thời điểm gửi. Sự kiện có `tokenVersion` cũ thì bỏ qua (link cũ vô hiệu khi gửi lại). Sau khi merge `dev` (#7), token M02 đổi sang HMAC tất định giống M01 để job email cũng không chứa mã thô.
4. **Xóa đơn UNVERIFIED sau 7 ngày.** Revision xóa theo FK cascade. ConsentRecord (append-only) được giữ lại, chỉ còn id đơn, không chứa dữ liệu cá nhân.
5. **Hold đổi khóa người khi tạo Student.** Khi tạo Student từ lời mời, `personKey` của hold đổi từ `e:` sang `u:` để không đếm một người hai lần.
6. **Lời mời mở bằng POST.** Trang `/loi-moi` và `/don-dang-ky/*` gửi token bằng POST, không đặt token vào URL API.

## Trả lời yêu cầu của nhánh classrooms

Nền đã cập nhật ở commit `680935f` trên `feat/m02-foundation`. Codex rebase nhánh `feat/m02-classrooms` lên commit này.

- **Sự kiện:** đã thêm `M02_EVENTS.courseDeleted` (`m02.course.deleted`) và `M02_EVENTS.classStudentsExported` (`m02.class.students_exported`).
- **Mã lỗi:** đã thêm `CLASS_NOT_FOUND`, `COURSE_NOT_FOUND`, `INVALID_CURSOR` vào `m02ErrorCodes`, kèm chuỗi vi/en/zh-CN trong `m02-shared.ts`.
- **Ảnh lớp — tên sự kiện:** `M02_EVENTS.classImageUploaded` (`m02.class.image_uploaded`).
- **Ảnh lớp — hợp đồng:**
  - Payload outbox: `{ assetId, ownerUserId, ownerRole: "TEACHER", workspaceId, classId }`.
  - Nhánh classrooms export từ `@qllh/services` hàm `processClassImageAsset(assetId, owner: MediaJobOwner)`. Hàm làm theo mẫu `processSupportAsset` cộng các quy tắc STORAGE V1 (5 MB thập phân, JPG/PNG/WebP, quét theo công tắc, bỏ metadata, private) và chỉ gắn ảnh khi `READY`.
  - Claude nối worker (một nhánh `outbox-dispatch` + một queue `m02-class-image`) ở bước hợp nhất `feat/m02-acceptance`. Làm vậy để nhánh admissions không phụ thuộc hàm chưa có.

## Giai đoạn 2 — worker, thông báo, nghiệm thu (`feat/m02-admissions-acceptance`)

### Worker (`backend/services/src/m02/admissions/jobs.ts`, `backend/src/index.ts`)

- **Ảnh lớp:** outbox `m02.class.image_uploaded` → queue `m02-class-image` (payload `{ assetId, ownerUserId, ownerRole: "TEACHER", workspaceId, classId }`) → `processClassImageAsset` của nhánh classrooms. `m02ClassImageJob` bỏ qua payload thiếu chủ sở hữu/đối tượng. Ảnh bị từ chối: hàm xử lý chuyển `REJECTED` rồi ném lỗi; lần retry của pg-boss gặp trạng thái khác `UPLOADED` nên không làm gì.
- **Kết thúc lớp** (`m02.class.completed`): email + thông báo web cho người có lời mời bị thu hồi hoặc đơn bị hủy.
  - Đúng lần kết thúc hiện tại: `completeClass` ghi cùng mốc `lock.now` cho `completedAt`, `Invitation.endedAt`, `Application.reviewedAt`; worker khớp theo mốc này.
  - Một thư mỗi địa chỉ (người vừa có đơn vừa có lời mời nhận một thư). Đơn chưa xác minh không được email.
  - Locale: lấy từ đơn (`Application.locale`). Lời mời trực tiếp không có locale (hồ sơ người dùng nằm ngoài quyền SYSTEM) nên thư có cả vi/en/zh-CN.
  - Dedupe: thông báo theo `(outboxEventId, userId, kind)`; email theo `EmailDelivery (outboxEventId, templateKey, recipientHash)` và `singletonKey` gồm hash người nhận.
  - Thông báo trỏ vào lời mời/đơn (học viên đọc được dưới RLS), không trỏ vào lớp.
- **Job `m02-daily`** (pg-boss `schedule`, 06:30 giờ Việt Nam):
  - ADMISSION-036: đơn `PENDING` quá 48 giờ (tính từ `verifiedAt`, hoặc `submittedAt` với đơn của học viên) → outbox `m02.application.stale_reminder`, dedupe `application-stale:{workspace}:{date}`.
  - INVITATION-041: người chờ `WAITING` quá 30 ngày → `m02.waitlist.stale_reminder`, dedupe `waitlist-stale:{workspace}:{date}`. WaitlistEntry không có policy quét chung nên tìm workspace qua đơn `WAITLISTED`.
  - `date` là ngày UTC. Outbox dispatch ghi một `Notification` tổng hợp (`application_stale`/`waitlist_stale`, `params.count`) cho chủ workspace.
  - Đối soát usage: so `WorkspaceUsage.studentCount` với `workspacePersonCount`, chỉ log cảnh báo `M02 workspace usage drift`, không sửa.
- Hai sự kiện mới trong `M02_EVENTS`: `applicationStaleReminder`, `waitlistStaleReminder`. Hai queue mới trong `backend/scripts/init.ts`: `m02-class-image`, `m02-daily`.

### Thông báo web (Q07)

- Service `listNotifications`, `readNotifications` (`notifications.ts`); API `GET /api/m02/notifications` (cursor `(createdAt, id)`), `POST /api/m02/notifications/read` với `{ id }` (mở), `{ ids }` hoặc `{ all: true }` (đánh dấu đã đọc).
- Chỉ chủ sở hữu đọc/đánh dấu (RLS `notification_owner*`); thông báo của người khác trả 404.
- NOTIFY-005: mở thông báo → đánh dấu đã đọc rồi kiểm tra lại quyền với đối tượng dưới quyền người xem (giáo viên: đối tượng thuộc workspace mình; học viên: đơn/lời mời của mình, lớp có membership). Hết quyền → `href: null`, UI báo "không còn quyền".
- DTO không trả id đối tượng; tên lớp đọc dưới quyền người xem, lớp ngoài quyền thì `className: null`.
- Chuông `NotificationBell` trong `PortalShell` cho giáo viên và học viên (Admin không có): số chưa đọc, danh sách 20 mục, đánh dấu tất cả; tải khi mở menu và mỗi 60 giây khi tab đang hiện. Chuỗi `m02AdmissionsNotify*` đủ vi/en/zh-CN.

### Lưu trữ — endpoint công khai cho signed URL

- `S3_PUBLIC_ENDPOINT` (mới, `backend/.env.example`; `compose.yaml` đặt mặc định `http://localhost:9000`). `presignStorage` (`backend/services/src/storage-presign.ts`) chỉ dùng để ký URL cho trình duyệt; đọc/ghi từ server vẫn qua `S3_ENDPOINT` (`http://storage:9000` trong Docker).
- Áp dụng cho avatar/ảnh hỗ trợ M01 và ảnh lớp M02 (sửa đúng một lời gọi `getSignedUrl` trong `m02/classrooms/media.ts`).
- R2 Standard (triển khai) để trống biến này: URL ký bằng `S3_ENDPOINT` như cũ. Không đổi giới hạn/quyền của quy tắc lưu trữ V1; bucket vẫn private.

### R2 và Gmail khi chạy Docker (yêu cầu chủ dự án)

- Mọi `S3Client` tạo qua `createStorageClient` (`storage-presign.ts`), có `requestChecksumCalculation`/`responseChecksumValidation: "WHEN_REQUIRED"`. Trước đây URL ký sẵn mang `x-amz-checksum-crc32=AAAAAA==` (CRC của body rỗng), R2/S3 thật sẽ từ chối khi PUT tệp. Ký URL qua `signStorageUrl` (M01 avatar/ảnh hỗ trợ, ảnh lớp M02; với `m02/classrooms/media.ts` chỉ đổi client và lời gọi ký).
- `ensureBucket`: bucket thiếu mà token không tạo được, sai quyền hoặc không kết nối → `StorageSetupError` nêu bucket, host, mã HTTP (không chứa khóa). Thiếu quyền đặt CORS (token không có Admin) → chỉ cảnh báo. Worker bắt lỗi, ghi `storage setup failed` và chạy tiếp; `infra:init` in thông báo và thoát mã 1.
- `compose.yaml`: `S3_REGION`, `S3_BUCKET`, `STORAGE_CORS_ORIGINS` lấy từ env. **Lệch so với đề xuất** `${S3_ENDPOINT:-…}`/`${SMTP_HOST:-…}`: `scripts/compose.sh` nội suy từ `backend/.env`, nơi hai biến này là `localhost` cho tiến trình chạy trên máy, nên container sẽ mất RustFS/Mailpit (đã thử bằng `docker compose config`). Dùng `DOCKER_S3_ENDPOINT`/`DOCKER_SMTP_HOST` riêng; bỏ trống = RustFS/Mailpit. `S3_PUBLIC_ENDPOINT` mặc định lấy `DOCKER_S3_ENDPOINT` khi có.
- Mẫu R2/Gmail trong `backend/.env.example`; hướng dẫn `docs/05-huong-dan/r2-va-gmail.md`. Chưa thử với bucket R2/Gmail thật (chủ dự án tự điền khóa).
- Kiểm thử: unit 49 (thêm `tests/unit/storage-setup.test.ts`, và bài URL ký không còn `x-amz-checksum-*` — bài này lỗi nếu bỏ `WHEN_REQUIRED`); integration 74 (PUT thật qua URL ký mới vào RustFS cho avatar M01 và ảnh lớp M02); lint/typecheck/format/build đạt. E2E cổng 3400: 19 đạt, 4 bỏ qua, `account-recovery` chập chờn, `m02-classrooms` lỗi ở bước tải ảnh do CORS RustFS chỉ cho `localhost:3000` (như trên; lần này không đổi CORS tạm vì không đọc mật khẩu DB).

### Quyết định nhỏ

7. **Đối soát chỉ phủ workspace từng có lời mời/đơn.** Policy SYSTEM chỉ cho quét chung `Invitation`/`Application`. Mọi người chiếm hạn mức đều vào qua lời mời, nên workspace khác có số người thật bằng 0. Không thêm migration chỉ để quét `WorkspaceUsage`.
8. **`studentCount` chỉ được làm mới khi nhận lời** (thiết kế 8.7, tính cả hold). Phát hành/hết hạn/thu hồi không cập nhật, nên giữa hai lần nhận lời có thể lệch hợp lệ và job sẽ cảnh báo. Hạn mức người luôn kiểm tra bằng số đếm trực tiếp (`workspacePersonCount`), nên số lệch chỉ ảnh hưởng hiển thị. Xem yêu cầu Y1.

### Yêu cầu / câu hỏi mở

- **Y1 (chủ dự án):** chọn một trong hai — (a) cập nhật `studentCount` ở mọi chuyển trạng thái hold/membership (phát hành, thu hồi, từ chối, hết hạn, kết thúc lớp — một phần thuộc nhánh classrooms), hoặc (b) cho job đối soát tự ghi lại số đúng. Hiện tại chỉ cảnh báo đúng như phạm vi được giao.
- **TODO classrooms:** `courseCount/classCount` sẽ đối soát bằng `reconcileClassroomUsage(workspaceId)` (nhánh `feat/m02-classrooms-acceptance`). Hàm chưa có trên `dev` lúc làm nhánh này; chỗ gọi đánh dấu `TODO(M02 classrooms)` trong `runM02UsageReconciliation`.
- Thiết kế 8.8 còn nhắc báo "học viên của lớp" khi lớp kết thúc; nhánh này chỉ làm phần người bị hủy lời mời/đơn như được giao.

### Kiểm thử giai đoạn 2 (09/12/2026)

- `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm build`: PASS.
- `pnpm test`: PASS (44), gồm `tests/unit/m02-admissions-storage.test.ts` (ký URL bằng `S3_PUBLIC_ENDPOINT`, rơi về `S3_ENDPOINT` cho R2).
- `pnpm test:integration`: PASS (12 file, 74 bài). File mới `tests/integration/m02-admissions-acceptance.test.ts` (15 bài):
  - worker ảnh lớp qua job → `READY`; ảnh giả → `REJECTED`, retry không lỗi; payload thiếu chủ sở hữu bị bỏ qua;
  - kết thúc lớp: một thư mỗi người theo locale (en, zh-CN, cả ba khi không rõ), không gửi đơn chưa xác minh, thông báo dedupe, mở thông báo → `/hocvien/lop-hoc`;
  - nhắc hằng ngày đơn > 48 giờ và chờ > 30 ngày: một sự kiện/workspace/ngày, thông báo tổng hợp có `count`;
  - đối soát `studentCount` báo lệch, không sửa;
  - API thông báo: chỉ chủ sở hữu, NOTIFY-005, không lộ tên lớp ngoài quyền, cursor sai → `INVALID_CURSOR`;
  - AT-010, AT-011 (20 chỗ, 19 đã giữ, hai lời mời song song; hai lần nhận lời song song), AT-012, AT-013 (FIFO, đổi thứ tự cần lý do + audit, mời vượt cần lý do, có chỗ chỉ báo không tự mời, học viên chỉ thấy vị trí mình), AT-004, AT-005, AT-035, AT-036 (phần tuyển sinh).
- E2E `tests/e2e/m02-admissions.spec.ts` (desktop; cuối luồng kiểm tra "Lớp của tôi" ở khung 390 px): khách gửi đơn → xác minh qua Mailpit → giáo viên duyệt và mời → tạo tài khoản Student → đăng nhập nhận lời → lớp hiện ở "Lớp của tôi" → chuông giáo viên có thông báo "đã nhận lời" và mở ra `/giaovien/loi-moi`. Cần worker đang chạy (CI có; local dùng worker Docker).
- Toàn bộ E2E chạy như CI (`CI=1`, build, `BETTER_AUTH_SECRET=ci_only…`) ở **cổng 3400** kèm `BETTER_AUTH_URL=http://localhost:3400` (cổng 3300 đang do phiên khác dùng): 18 đạt, 4 bỏ qua theo thiết kế. Lỗi gặp và nguyên nhân:
  - `m02-classrooms.spec.ts` (bước tải ảnh): RustFS local chỉ cho CORS origin `localhost:3000`, nên trình duyệt ở cổng 3400 bị chặn (preflight 403). Đây là lỗi môi trường, không phải lỗi mã. Khi tạm thêm origin 3400 (`STORAGE_CORS_ORIGINS` + `infra:init`), spec đạt cả desktop lẫn mobile; sau đó đã trả CORS về như cũ.
  - `account-recovery.spec.ts` lần đầu lỗi tương phản (axe), lần chạy lại đạt — lỗi chập chờn đã biết trên `dev`.
  - `m02-admissions.spec.ts` lần đầu không thấy email xác minh trong 45 giây khi cả bộ chạy song song, lần chạy lại đạt; đã tăng thời gian chờ email lên 90 giây.
- Chưa chạy: worker mới khởi động thật (`pnpm --filter @qllh/backend start`). Lý do: local chỉ được chạy một worker (worker Docker đang chạy mã của thư mục gốc). Lời gọi `boss.schedule("m02-daily", …)` đã thử riêng dưới role ứng dụng rồi gỡ lịch. Chưa kiểm tra `S3_PUBLIC_ENDPOINT` trên web Docker vì container mount mã của thư mục gốc; hiệu lực sau khi nhánh vào `dev` và chạy lại `scripts/compose.sh up -d web worker`.

## Kiểm thử đã chạy

- **Lint/typecheck/test/build:**
  - `pnpm lint` PASS.
  - `pnpm typecheck` PASS.
  - `pnpm format:check` PASS.
  - `pnpm test` PASS (37).
  - `pnpm build` PASS.
- **Integration:** `pnpm test:integration` PASS (8 file, 45 bài). `tests/integration/m02-admissions.test.ts` (6 bài) phủ các luồng sau:
  - gửi → xác minh → duyệt → tạo Student → nhận lời (idempotent);
  - danh sách chờ, liên kết xem đơn một lần, phiên khách bị sửa thì không đọc được, rút đơn;
  - honeypot và đơn trùng trả phản hồi trung tính;
  - hai lời mời tranh chỗ cuối thì chỉ một thành công;
  - lô vượt sức chứa trả kết quả từng dòng;
  - thu hồi, phát hành lại, từ chối, hết hạn bằng sweeper đều trả chỗ.

## Chưa làm / còn mở

- **Chưa có E2E trình duyệt** cho luồng tuyển sinh. Lý do: cần tài khoản giáo viên + lớp ACTIVE; phần này để `feat/m02-acceptance` (AT-009–013) chạy cùng nhánh classrooms.
- **Email hủy khi kết thúc lớp** (tiêu thụ `m02.class.completed`) chưa nối. Phần này cần payload của nhánh classrooms, làm ở bước hợp nhất.
- **Chưa có API/UI danh sách thông báo.** Thông báo đã được ghi vào bảng `Notification`.
- **Chưa có nhắc đơn treo 48 giờ và nhắc danh sách chờ 30 ngày.** Đã có hằng số `staleApplicationSeconds`/`staleWaitlistDays`, chưa có job.
- **Ghi chú hợp nhất:**
  - `frontend/src/features/portals/navigation/teacher.ts` bị cả hai nhánh sửa (mỗi bên các dòng riêng), nên khi hợp nhất cần kiểm tra.
  - `backend/package.json` có thêm export `./m02`.

## Quyết định chủ dự án 09/12/2026 — đối soát usage (`feat/m02-usage-reconcile-autofix`)

- **Y1 = (b):** job `m02-daily` tự sửa `WorkspaceUsage.studentCount/courseCount/classCount` khi lệch. Mỗi workspace một transaction SYSTEM: `withCapacityLock` (Workspace FOR UPDATE) → `WorkspaceUsage` FOR UPDATE → đếm lại → `update` + `version` + audit `m02.usage.reconciled` (chỉ audit, không outbox). Thứ tự khóa giống mọi lệnh đang tăng/giảm bộ đếm (Workspace trước, rồi dòng usage), nên không deadlock và không đè lệnh đang chạy (READ COMMITTED: lệnh đã tăng/giảm thì đã commit trước khi đếm; lệnh chưa tăng/giảm sẽ làm trên số đã sửa).
- **Phạm vi quét:** migration `202612100501_m02_usage_system_scan` thêm policy SELECT `workspace_usage_system_scan` (SYSTEM, `app.workspace_id = ''`). Ghi vẫn qua `workspace_usage_write` với SYSTEM có workspace. Bỏ quyết định nhỏ 7 (chỉ quét workspace có lời mời/đơn).
- `classroomUsageCounts(tx, workspaceId)` tách từ `reconcileClassroomUsage` để job và hàm chỉ-đọc dùng chung một quy tắc đếm.
- `runM02UsageReconciliation(now, { workspaceIds })`: tham số lọc để test/chạy tay chỉ đụng workspace chỉ định (test không sửa dữ liệu ngoài fixture trong DB dùng chung).
- Backfill audit lớp cũ thiếu `courseId`: để sau theo quyết định chủ dự án.
