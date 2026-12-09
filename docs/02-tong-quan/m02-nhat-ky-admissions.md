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
- **Học viên:** `/hocvien/lop-hoc`, `/hocvien/loi-moi` (nhận lời: xác nhận học phí và điều khoản; hoặc từ chối), `/hocvien/don-dang-ky`.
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
