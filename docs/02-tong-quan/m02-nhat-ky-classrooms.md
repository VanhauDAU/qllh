# Nhật ký M02 — khóa học, lớp học

## Kế hoạch lát cắt

1. Khóa học: service, API, giao diện giáo viên, kiểm thử.
2. Lớp học: CRUD, kích hoạt, sức chứa, đổi khóa, nhân bản, xóa.
3. Ảnh, ghi chú riêng, link học online; danh sách và chi tiết 11 tab.
4. Vòng đời và completion registry; thống kê và CSV.

Mỗi lát cắt sẽ cập nhật kết quả và phép kiểm tra tại đây.

## Đã thực hiện

- Khóa học: tạo, sửa, tìm theo tên/mã, phân trang cursor, lưu trữ, khôi phục và xóa; kiểm tra hạn mức, tên trùng, version, RLS, audit và outbox. Xóa kiểm tra lịch sử `classCreated`/`classCloned` để không xóa khóa đã từng có lớp nháp rồi bị xóa.
- Lớp học: tạo, danh sách tìm/lọc/sắp xếp, chi tiết, sửa, kích hoạt, đổi sức chứa/khóa, nhân bản, xóa lớp nháp, ghi chú riêng và link mã hóa.
- Ảnh lớp: upload có signed URL vào private quarantine, giới hạn 5 MB thập phân, allowlist extension/MIME, quota backend, quét ClamAV theo công tắc, kiểm tra chữ ký ảnh, chuyển WebP bỏ metadata, chỉ gắn khi READY; service export `processClassImageAsset`. Outbox dùng đúng payload đã thống nhất. Worker được Claude nối ở bước hợp nhất.
- CSV học viên: UTF-8 BOM/CRLF, escape công thức, endpoint tải và audit/outbox `classStudentsExported`.
- Vòng đời: preview, kết thúc, mở lại, lưu trữ, khôi phục; effect `m02.membership-snapshot`; thống kê lớp và danh sách học viên đọc.
- Giao diện giáo viên: menu, khóa học, lớp học và chi tiết 11 tab, trong đó tab Tuyển sinh dùng điểm ghép `ClassAdmissionTab`.
- Sau rebase lên đầu nền `ed4c3db`: `pnpm lint`, `pnpm typecheck`, `pnpm test` (42 bài), `pnpm build` PASS; integration classrooms (14 bài) PASS, gồm xóa khóa, CSV, ảnh READY/ảnh giả/thay ảnh/quota và race quota. E2E desktop/mobile (2 bài) PASS, gồm xóa khóa, tải CSV và upload ảnh. Prettier check trên toàn bộ file nhánh PASS. `pnpm format:check` toàn repo FAIL chỉ vì `m02-giao-viec-classrooms.md` được cung cấp sẵn, untracked, ngoài quyền sửa của nhánh.

## Chưa làm

- Worker `m02.class.image_uploaded` chưa nối trong nhánh này; Claude sẽ nối ở `feat/m02-acceptance` theo hợp đồng đã thống nhất.
- Nền `ed4c3db` đã nhận bản sửa M01 về quota 5 GB thập phân; đường ảnh lớp đọc trực tiếp `WorkspaceLimit.storageBytes`.
- CORS RustFS local đã được cấu hình cho cả origin cổng 3000 và 3100 để kiểm tra upload trình duyệt; cấu hình này chỉ ở hạ tầng local, không commit env.
- Audit lớp tạo trước commit này không có `courseId` trong `after`. Nếu lớp đó đã bị xóa, service chặn xóa mọi khóa cùng workspace một cách thận trọng để không vi phạm điều kiện “chưa từng có lớp”; cần migration/backfill nếu gặp trường hợp thật.

## Yêu cầu

- Các sự kiện `courseDeleted`, `classStudentsExported`, `classImageUploaded` và mã lỗi `CLASS_NOT_FOUND`, `COURSE_NOT_FOUND`, `INVALID_CURSOR` đã được nền `680935f` bổ sung; nhánh này đã rebase và sử dụng.
- Claude nối worker xử lý `m02.class.image_uploaded` ở `feat/m02-acceptance` với payload `{ assetId, ownerUserId, ownerRole: "TEACHER", workspaceId, classId }`, gọi `processClassImageAsset(assetId, owner)`.

## Giai đoạn 2 — nhánh `feat/m02-classrooms-acceptance`

- Tạo từ `origin/dev` tại `1a83295`, worktree riêng; chưa đụng các file giao diện và `courses.ts` đang thuộc nhánh `feat/m02-classrooms-ui`.
- Thêm integration test AT-009 cho phạm vi tên khóa/lớp, chặn đổi khóa khi có đơn, chặn xóa khi có membership, clone không mang membership/ghi chú, kết thúc đóng nhận chỗ, mở lại đúng một học viên, lưu trữ và khôi phục về `COMPLETED`.
- Thêm `reconcileClassroomUsage(workspaceId)` chỉ đọc trong ngữ cảnh `SYSTEM` của workspace. Khóa đếm trạng thái `ACTIVE`; lớp đếm `DRAFT` và `ACTIVE`. Integration test cố tình làm lệch bộ đếm, xác nhận số thực, cách ly workspace và không tự sửa, rồi trả bộ đếm fixture về đúng giá trị.
- AT-036: integration test xác nhận tên/mô tả chứa HTML được giữ như dữ liệu và CSV học viên escape công thức; E2E kiểm tra HTML không chạy trong màn khóa/lớp.
- AT-004: integration test cách ly lớp và danh sách khóa giữa hai giáo viên; E2E kiểm tra `GET /api/m02/classes/[classId]` trả 404 không lộ payload. Test `GET /api/m02/courses/[courseId]` đang `test.fixme` vì route `GET` chỉ có trên nhánh UI chưa merge.
- Test service ảnh READY/REJECTED/thay ảnh đã có ở `m02-classrooms-media.test.ts`. Test đi qua queue `m02-class-image` đang `it.todo`; Claude bật lại sau khi nối worker ở `feat/m02-admissions-acceptance`.
- A11y/mobile các màn khóa/lớp sẽ thực hiện sau khi nhánh UI vào `dev`, đúng điểm chặn của mục 8 phân công.
- Kiểm tra trên nền `1a83295`: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` (42 PASS), `pnpm test:integration` (65 PASS, 1 todo), `pnpm build` PASS. E2E với `CI=1 BETTER_AUTH_SECRET=ci_only_secret_at_least_thirty_two_characters E2E_USE_BUILD=1 E2E_PORT=3300` cần thêm `BETTER_AUTH_URL=http://localhost:3300` tạm trong lệnh vì `.env` local đang trỏ 3000; CORS RustFS local được bổ sung origin 3300 bằng `STORAGE_CORS_ORIGINS=... pnpm infra:init`. E2E toàn suite: 22 PASS, 5 skip (gồm 2 ca route khóa học), 1 flaky ở `account-recovery.spec.ts` do toast rate limit làm axe thấy contrast thấp, retry PASS. Test nghiệm thu lớp/khóa mới PASS desktop + mobile. Lệnh E2E nguyên bản đã chạy và fail do origin local không khớp; không sửa hoặc commit env.

## Giai đoạn 3

### 9.1 — `feat/m02-admissions-overview-history`

- Tạo từ `origin/dev` `6d5b79d` trong worktree riêng. Thêm 7 tab Tuyển sinh, Tổng quan theo đơn duy nhất, lịch sử từ `AuditEvent` lọc `workspaceId` lấy từ actor và DTO whitelist. Giữ `?status=`/`?id=` vào tab danh sách phù hợp.
- Integration riêng xác nhận đơn chưa xác minh không tính chờ duyệt, cách ly workspace và không trả `before`/`after`, IP, user agent. E2E mới desktop và mobile 390 px: 2 PASS, có axe WCAG A/AA.
- Đã chạy `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` (90 PASS), `pnpm build`. Toàn bộ `S3_BUCKET=qllh-private pnpm test:integration`: 83 PASS, 1 FAIL ở `foundation.test.ts` (Mailpit smoke 45 giây; SMTP local đang trỏ Gmail như mục 9.4 phân công). Không sửa nội dung `.env`.

### Yêu cầu

- **9.1 — đã duyệt 09/12/2026:** E2E cũ mở `/giaovien/tuyen-sinh` không có `?tab=`, rồi tìm đơn ngay; trang mặc định mới là Tổng quan. Chủ dự án cho phép sửa thêm `tests/e2e/m02-admissions.spec.ts`; đã đổi sang `?tab=all`.
- **9.2 — đã duyệt 09/12/2026:** Chuông thông báo ở `frontend/src/features/portals/layout/notification-bell.tsx` dùng `KNOWN_KINDS` cố định. Chủ dự án cho phép sửa thêm file này để `kind: "class_completed"` hiện bản dịch mới.

### 9.2 — `feat/m02-class-completed-student-notice`

- Tạo từ `origin/dev` `01bcf6b` sau PR #18 trong worktree riêng. Mở rộng audience kết thúc lớp cho membership chuyển `COMPLETED` đúng `completedAt`; đối chiếu phiên bản audit của sự kiện kết thúc gần nhất để loại outbox cũ sau khi mở lại. Học viên đang học nhận thông báo `class_completed` mở `/hocvien/lop-hoc` và email trung tính; cùng email có đơn bị hủy chỉ nhận một thư.
- Locale học viên đọc dưới quyền tài khoản của chính học viên; khi hồ sơ không đọc được, email gồm vi/en/zh-CN. Email đã ghi `EmailDelivery.SENT` không được dựng lại; thông báo dedupe theo `(outboxEventId,userId,kind)`.
- Integration mới kiểm tra học viên ACTIVE, học viên đã rời lớp, locale và dự phòng ba ngôn ngữ, trùng với đơn bị hủy, phát lại outbox, mở lại và kết thúc lần hai. `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` (90 PASS), `pnpm build` PASS. `S3_BUCKET=qllh-private pnpm test:integration`: 85 PASS, 1 FAIL ở Mailpit smoke `foundation.test.ts` do SMTP local trỏ Gmail; integration của 9.2 PASS. E2E thông báo chưa chạy tại local vì luồng thư Mailpit. Không sửa nội dung `.env`.

### 9.3 — `chore/m02-classrooms-a11y`

- Tạo từ `origin/dev` `0784256` sau PR #20 trong worktree riêng; đã cập nhật lên `dev` `96d4e0b`. Rà desktop/mobile 390 px, vi/en/zh-CN và Sáng/Tối/Theo thiết bị.

| Màn                                      | Vấn đề                                                                    | Cách sửa                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Khóa học, thẻ danh sách                  | Chữ mô tả trống dùng `text-muted-foreground/70`, axe báo tương phản thấp. | Dùng `text-muted-foreground`.                                                                                         |
| Hộp tạo khóa/lớp                         | Esc đóng hộp nhưng focus không về nút mở.                                 | Trả focus sau khi unmount dialog trong component màn.                                                                 |
| Tạo khóa/lớp, popup 4 bước, nút thẻ/bảng | Vùng chạm nút chính chỉ 32 px.                                            | Tăng tối thiểu 44 px tại nút tạo, bước popup, chuyển thẻ/bảng, chọn thứ học và tải ảnh lớp.                           |
| Khóa/lớp, nút chính khi hover            | `hover:bg-primary/80` làm chữ giảm tương phản trên nút đang được trỏ.     | Dùng token `--primary-hover` tại các nút chính của phần khóa/lớp.                                                     |
| Chi tiết khóa học                        | Nút sửa/lưu trữ/xóa có vùng chạm thấp hơn 44 px.                          | Tăng chiều cao tối thiểu 44 px.                                                                                       |
| Chi tiết lớp, thanh thông tin            | `dl` chứa `dt`/`dd` lồng nhiều cấp; axe báo cấu trúc không hợp lệ.        | Dùng danh sách `ul/li` với nhãn và giá trị.                                                                           |
| Chi tiết lớp, tab “Sắp có”               | Màu chữ dùng `text-muted-foreground/70` không đạt AA trên nền Tối.        | Dùng token `text-muted-foreground` đủ tương phản trong `SectionTabs` dùng chung, theo chấp thuận của chủ dự án.       |
| Dialog xóa lớp                           | Nút xác nhận dùng màu destructive đạt 4,47:1, thấp hơn 4,5:1.             | Pha màu chữ destructive với `--foreground` theo theme trong `ActionDialog` dùng chung, theo chấp thuận của chủ dự án. |

### Yêu cầu 9.3

- **Đã duyệt 10/12/2026:** Chủ dự án cho phép sửa đúng hai component dùng chung gây lỗi tương phản: `frontend/src/features/portals/shared/section-tabs.tsx` và `frontend/src/features/portals/shared/action-dialog.tsx`. Đã sửa, bỏ ngoại lệ axe tạm trong E2E; kết quả kiểm tra lại ghi bên dưới.

### Kiểm tra 9.3

- E2E `m02-classrooms-a11y.spec.ts` trên bản build production: 6/6 PASS trên desktop/mobile 390 px; axe không còn vi phạm serious/critical ở các màn và dialog được rà. Ma trận bao gồm 3 locale × 3 theme, danh sách khóa/lớp, chi tiết khóa/lớp, dạng bảng, ba tab đang mở và popup 4 bước; Esc, focus trap và vùng chạm chính đã kiểm.
- `pnpm test`: 135 PASS. `S3_BUCKET=qllh-private pnpm test:integration`: 85 PASS, 1 FAIL ở Mailpit smoke `foundation.test.ts` do SMTP local trỏ Gmail. `pnpm lint`, `pnpm typecheck`, `pnpm format:check` và `pnpm build` PASS. Không sửa nội dung `.env`.

### Sau PR #24 — sửa E2E nghiệm thu lớp

- PR #24 đã merge vào `dev` (`7ef7563`). CI validate/quality/Docker và integration test PASS; E2E toàn suite FAIL hai ca desktop/mobile của `m02-classrooms-acceptance.spec.ts` do `getByText` khớp cả heading lớp lẫn `<title>` trang mới từ PR #23. Đây là locator test thiếu phạm vi, không phải lỗi hiển thị dữ liệu.
- Nhánh `fix/m02-classrooms-acceptance-title` tạo từ `origin/dev` `7ef7563`, đổi locator sang heading. E2E riêng của ca này: 2/2 PASS desktop/mobile. Không sửa `.env`.
- Kiểm tra nhánh fix: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` (135 PASS), `pnpm build` PASS; E2E riêng 2/2 PASS desktop/mobile. `S3_BUCKET=qllh-private pnpm test:integration`: 85 PASS, 1 FAIL ở Mailpit smoke `foundation.test.ts` do SMTP local trỏ Gmail. E2E toàn suite chưa chạy tại local trên nhánh fix.
- PR #25 đã merge vào `dev` (`91f1a3c`); CI validate, quality, integration gồm E2E toàn suite, và Docker đều PASS. Nhật ký này ghi kết quả local/CI, không thay xác nhận nghiệm thu M02 của chủ dự án.
