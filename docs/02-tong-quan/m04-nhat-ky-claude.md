# M04 — Nhật ký phía Claude

Ghi việc đã xong, quyết định nhỏ và trả lời mục "Yêu cầu" của Codex (xem
[phân công](m04-phan-cong.md) mục 7). Mới nhất ở trên.

## 10/12/2026 — Tài liệu buổi học và chia sẻ thư mục (`feat/m04-library-lessons`, M04-03)

**Đã xong:**

- Hộp thoại chi tiết buổi ở Lịch dạy có mục "Tài liệu buổi": danh sách tài liệu đã gắn
  (định dạng, phiên bản, trạng thái chia sẻ hoặc "chờ chia sẻ"), xem trước, gỡ khỏi buổi;
  nút "Thêm tài liệu" mở `DocumentPicker` chọn nhiều. Khi có tài liệu chưa chia sẻ với lớp,
  API trả `SHARES_CONFIRMATION_REQUIRED` và giao diện hỏi lại kèm danh sách tên trước khi
  chia sẻ luôn. Buổi đã hủy chỉ xem, không thêm/gỡ.
- Cây thư mục có lệnh "Chia sẻ cả thư mục" (dùng lại `ShareDialog` với nguồn thư mục).
- Gợi ý "Dùng trong buổi học" ở trang chi tiết tài liệu trỏ đúng tới Lịch dạy.
- E2E `tests/e2e/m04-lesson-documents.spec.ts`: thêm → xác nhận chia sẻ → gỡ → chia sẻ
  thư mục; Việt/Trung, Sáng/Tối, desktop và mobile 390px, axe, không tràn ngang.

**Quyết định nhỏ:** mục tài liệu dùng bố cục khối (`space-y`) thay vì lưới để tên dài được
cắt gọn trên mobile, không đẩy nút ra ngoài hộp thoại.

## 10/12/2026 — Worker và thông báo (`feat/m04-worker`, M04-07)

**Đã xong** (`backend/services/src/m04/worker/`):

- `dispatch.ts`: `m04NotificationsForOutbox`, `m04EmailsForOutbox` theo thiết kế 12.6.
  Mọi người nhận/trạng thái đọc lại lúc gửi:
  - `m04.document.shared` → học viên ACTIVE/PAUSED của lớp (workspace ACTIVE), chỉ đếm
    chia sẻ còn hiệu lực; chia sẻ thuộc lượt đăng nhật ký (`actionId = journalId:version`)
    không báo riêng vì nhật ký đã báo.
  - `m04.journal.published` (chỉ khi `notify`, đúng bản đăng hiện tại, buổi chưa hủy) →
    `journal_published` / `journal_republished`; `m04.journal.unpublished` → luôn báo
    (`journal_unpublished`, hủy buổi → `journal_hidden_lesson_cancelled`).
  - `m04.journal.schedule_failed` → chủ workspace, mở trang soạn.
  - `m04.object.rejected` → người tải lên (`object_rejected`, lỗi kỹ thuật
    `object_failed`), mở trang tài liệu/nhật ký chứa tệp.
  - `m04.quota.threshold` → web 80/90/100%, email 90/100% (tài khoản ACTIVE), bỏ qua khi
    đã dọn xuống dưới ngưỡng.
- `jobs.ts`: hàng đợi `m04-journal-publish` mỗi phút (`runM04JournalPublish`): gọi
  `publishDueJournals` của Codex rồi `emitShareStarts` — chia sẻ hẹn bắt đầu chỉ báo khi
  tới giờ, một sự kiện cho mỗi lớp + phút (khóa dedupe), quét bù 24 giờ.
- Chuông: loại M04 (`m04Notify_*` trong `m04-shared.ts`, đủ vi/en/zh-CN); `resolveTarget`
  thêm `Journal`, `MediaAsset`, `WorkspaceStorage`; học viên mở `Classroom` của thông báo
  M04 vào đúng tab Tài liệu/Nhật ký. Tham số hiển thị thêm `code` (mã buổi).
- Migration `202612140501_m04_worker_scan`: policy chỉ đọc `document_share_system_scan`.
- Payload `m04.object.rejected` thêm `workspaceId`, `purpose`.
- Trả lời yêu cầu 1 của Codex: `isCleanJournalContent` so sánh theo cấu trúc
  (`sameJsonValue`), không còn phụ thuộc thứ tự khóa của `jsonb`.

**Quyết định nhỏ:**

- Đăng hẹn giờ ở hàng đợi riêng mỗi phút thay vì gộp vào `m04-storage-sweep` (5 phút), để
  lỗi kho tệp không chặn đăng bài. `m04-sweep` của thiết kế 14 vì vậy gồm hai hàng đợi.
- Chia sẻ coi là "hẹn bắt đầu" khi giờ bắt đầu sau lúc tạo hơn 1 phút; lượt báo lúc chia
  sẻ bỏ qua chúng để không báo hai lần.
- Thông báo giáo viên chỉ web; tệp bị từ chối chỉ báo khi người tải lên là chủ workspace.

**Cần làm khi triển khai:** chạy lại `pnpm --filter @qllh/backend infra:init` để tạo hàng
đợi `m04-journal-publish`; áp migration `202612140501`.

**Chưa làm:** chuyển ảnh lớp M02 sang dự trữ có hạn (hoãn từ nhánh lưu trữ) — vẫn hoãn vì
đổi luồng M02 đang chạy ổn; ghi vào trạng thái triển khai M04 để chủ dự án quyết.

**Kiểm thử:** `tests/integration/m04-worker.test.ts` (9 ca), unit `m04-journal-content`
thêm ca thứ tự khóa.

## 10/12/2026 — Kho tài liệu (`feat/m04-library`, M04-03)

**Đã xong:**

- `services/m04/library/*`: thư mục (cây, độ sâu, chu trình), tài liệu (tệp/liên kết, tìm
  kiếm, lọc, sắp xếp, ghi chú riêng, hàng loạt), phiên bản, sao chép, thùng rác, chia sẻ
  (sửa, thu hồi, đổi phiên bản cho một lớp), gắn tài liệu vào buổi học, phần học viên
  (chỉ qua `member_documents`) và tác vụ hằng ngày dọn thùng rác.
- API `frontend/src/app/api/m04/{folders,documents,versions,shares,classes,lessons,trash,library,me}`.
- Giao diện: trang `/giaovien/tai-lieu` (cây thư mục, kéo thả, hỏi trùng tên, thanh thao
  tác hàng loạt, thùng rác), chi tiết `/giaovien/tai-lieu/[id]` (Tổng quan / Phiên bản /
  Chia sẻ và nơi dùng / Cài đặt), `ClassDocumentsTab`, `DocumentPicker`,
  `StudentDocumentsTab`, trang `/hocvien/tai-lieu`; i18n `m04-library.ts`; menu
  "Tài liệu" của giáo viên và học viên đã có đường dẫn.

**Lệch/bổ sung so với thiết kế (ghi để Codex và phần nghiệm thu biết):**

- Thêm cột `Document.purgedAt` (migration `202612140401_m04_library_purge`): tài liệu xóa
  vĩnh viễn giữ hàng ẩn vì bản đã đăng/`CompletionMaterial` còn tham chiếu phiên bản.
- Hook lưu trữ mới: `onReserved`/`onCancelled` (tạo/xóa tài liệu-phiên bản ngay khi xin
  URL tải lên) và `registerStorageDailyTask` (chạy sau dọn mồ côi, trước xóa vật lý).
- Hook buổi học M03 thêm loại `published`: khi công bố buổi, tài liệu đang chờ của buổi
  được chia sẻ cho lớp. **Codex:** `switch` vét cạn trên `LessonHookEvent` cần thêm nhánh này.
- "Đổi phiên bản cho lớp" chỉ chuyển tài liệu của buổi học; nhật ký nháp dùng bản cũ chỉ
  được báo số lượng (nhật ký thuộc nhánh Codex).
- Xóa thư mục = xóa khi trống (không có thùng rác thư mục).
- Kiểm tra trùng tên dùng advisory lock theo workspace; client hỏi trước qua
  `POST /api/m04/documents/name-check`.
- Sao chép tài liệu: chép đối tượng rồi cho worker xác minh lại như tệp mới.
- `listDocuments` nhận `all=true` (hộp chọn tài liệu) để không giới hạn ở thư mục gốc.
- `ActionDialog` bỏ qua toast khi `onSubmit` trả mã `HANDLED` (đã tự báo lỗi chi tiết).
- Test lưu trữ vẫn đăng ký guard rỗng cho `DOCUMENT_FILE`; có thể bỏ khi gộp.

**Chưa làm trong nhánh này:** giao diện gắn tài liệu trong hộp thoại buổi học (API
`/api/m04/lessons/[id]/documents` đã có), chia sẻ cả thư mục từ cây (service đã hỗ trợ
`folderId`), thông báo cho học viên (nhánh worker).

**Kiểm thử đã chạy:** `pnpm lint`, `pnpm typecheck`, `pnpm format:check` (chỉ lệch ở
worktree của phiên khác), `pnpm test` 240/240, `pnpm build`, `pnpm test:integration`
182/182 (gồm `m04-library` 8/8), e2e `tests/e2e/m04-library.spec.ts` desktop + mobile
(Việt/Trung, Sáng/Tối, axe, không cuộn ngang; ảnh ở `tests/e2e/screenshots/m04-library/`).
E2E chạy trên container `qllh-web-1` sau khi build lại để Prisma client có `purgedAt`.

## 10/12/2026 — Lưu trữ (`feat/m04-storage`, M04-02)

**Đã xong** (`backend/services/src/m04/storage/`):

- `uploads.ts`: `createUpload`, `signUploadParts`, `completeUpload`, `cancelUpload`,
  `getUploadStatus` (8.1, 8.2). Route `POST /api/m04/uploads`, `GET|DELETE …/{id}`,
  `POST …/{id}/parts`, `POST …/{id}/complete` khớp `upload-transport.ts`.
- `quota.ts`: dự trữ có điều kiện, chốt/giải phóng đúng một lần, ngưỡng 80/90/100%
  (outbox `m04.quota.threshold`, khóa theo workspace + ngưỡng + ngày).
- `inspect.ts` + `verify.ts`: `processUploadedObject` (8.3) — SHA-256, chữ ký byte, danh
  mục ZIP qua hai lần đọc Range (không dependency mới), PDF `%%EOF`, ảnh xử lý lại bỏ
  EXIF + ảnh thu nhỏ WebP, lỗi kỹ thuật thử lại 1/2/4/8 phút, lần thứ 5 → `PROCESSING_FAILED`.
- `serve.ts`: `serveTeacherObject`, `serveMemberObject` (8.4); helper route
  `frontend/src/lib/m04-file-response.ts`; route giáo viên `GET /api/m04/files/{assetId}`
  (`?download=1` để tải xuống).
- `lifecycle.ts`: `trashObjects`, `restoreObjects`, `markObjectsForPurge`,
  `purgeMarkedObjects`, `runStorageSweep`, `runStorageDaily`, `reconcileWorkspaceBytes`,
  `compareWorkspaceObjects` (8.6, 8.7).
- `jobs.ts` + worker: hàng đợi `m04-object-process`, `m04-storage-sweep` (5 phút),
  `m04-storage-daily` (06:40). **Cần chạy lại `pnpm --filter @qllh/backend infra:init`**
  để tạo hàng đợi.
- `admin.ts` + trang Lưu trữ Admin: cột Nhật ký, thẻ tình trạng xử lý (đang tải, đang kiểm
  tra, đang thử lại, thiếu tệp gốc, bị từ chối 7 ngày), "Máy quét: Không triển khai", lần
  đối soát gần nhất. Trang Cấu hình có mục "Tài liệu, nhật ký và tải lên" (đơn vị MB/giây/
  giờ/ngày). i18n `m04-storage.ts`.
- Migration `202612140301_m04_storage_scan`: policy chỉ đọc `media_asset_system_scan`.

**Quyết định nhỏ:**

- `objectKey` bất biến nên key đã xác minh (`ws/{ws}/r/{id}`) lưu ở `derivedObjectKey`;
  chỉ key này được phục vụ.
- Ảnh thu nhỏ chỉ tạo cho ảnh tài liệu (`DOCUMENT_FILE`); tính quota ngay khi tạo, hết chỗ
  thì bỏ ảnh thu nhỏ (không lỗi). Ảnh nhật ký không có ảnh thu nhỏ.
- `next.config`: `X-Frame-Options: DENY` và `Referrer-Policy` không áp cho `/api/m04/*`;
  route tệp tự đặt CSP `frame-ancestors 'self'` + `no-referrer`.
- Đối soát tính `ORPHANED` của M04 vào `readyBytes` (thiết kế 8.5), nhưng không tính ảnh lớp
  M02 mồ côi (M02 đã trừ byte lúc mồ côi). Ảnh lớp M02 đang xử lý được tính vào
  `reservedBytes` vì M02 giữ chỗ không có hàng `UploadReservation`.
- **Hoãn:** chuyển ảnh lớp M02 sang dự trữ có hạn (phân công mục 2). Nhánh này không đổi
  luồng M02; ghi lại để làm ở nhánh worker.

**Hợp đồng cho kho tài liệu/nhật ký:**

- `registerObjectHooks(purpose, { onReady, onRejected })`: chạy trong transaction xác minh
  (ngữ cảnh SYSTEM của workspace). Kho tài liệu dùng `onReady` để chuyển `currentVersionId`.
- Học viên tải tệp: route nghiệp vụ (chia sẻ/nhật ký) gọi
  `serveMemberObject(actor, { membershipId, assetId, allowDownload }, m04ServeOptions(request))`
  rồi `m04FileResponse(...)`. `allowDownload` do route quyết định; Office/CSV luôn tải
  xuống nên cần `allowDownload` mới mở được.
- Test cần guard: `registerPurposeGuard("DOCUMENT_FILE", async () => undefined)` (xem
  `tests/integration/m04-storage.test.ts`).

**Kiểm thử:** `tests/unit/m04-storage.test.ts` (9), `tests/integration/m04-storage.test.ts`
(13, RustFS + DB thử có đủ migration). Chưa chạy: worker thật end-to-end (job pg-boss),
e2e/ảnh chụp trang Admin.

## 10/12/2026 — Nền chung (`feat/m04-foundation`, PR #64, đã merge)

**Đã xong:** schema + migration `202612140001_m04_enums`, `202612140002_m04_foundation`
(bảng, CHECK, trigger bất biến/liên kết, RLS, hàm projection học viên);
`domain/m04*.ts`; `services/m04/shared/*`; Tiptap `RichTextEditor`/`RichTextView`;
`FileUploader` + khay tải lên, `FilePreview`, `QuotaMeter`; tab Tài liệu/Nhật ký (khung
chờ); i18n `m04-shared.ts`, `m04-errors.ts`; F-06; ClamAV thành profile tùy chọn.
Chữ ký hàm thực tế ghi ở mục 4 của phân công.

**Quyết định nhỏ:**

- Migration M04 đặt số `20261214…` để chạy sau migration học phí `20261213…` của PR #63.
- Mã lỗi M04 ở file riêng `frontend/i18n/src/m04-errors.ts` (nền sở hữu); `STALE_VERSION`
  và `IDEMPOTENCY_CONFLICT` dùng thông báo chung của M01.
- Fixture `m04Document` cấp mã `TL9xxxx` để không đụng mã service cấp (`TL001…`).

**Việc chuyển sang `feat/m04-storage` (Claude):**

- Route phục vụ tệp phải cho phép nhúng cùng domain (`frame-ancestors 'self'`): hiện
  `next.config` đặt `X-Frame-Options: DENY` cho mọi đường dẫn nên xem trước PDF bị chặn.
- URL ký PUT một phần phải khớp `Content-Type` client gửi (`file.type`, rỗng thì
  `application/octet-stream`).
- Client tải lên coi các mã sau là "bị từ chối": `FILE_TYPE_BLOCKED`,
  `FILE_TYPE_NOT_ALLOWED`, `FILE_TOO_LARGE`, `FILE_EMPTY`, `TYPE_MISMATCH`,
  `MACRO_NOT_ALLOWED`, `IMAGE_TOO_LARGE`, `PROCESSING_FAILED`, `VALIDATION_ERROR`;
  `UPLOAD_EXPIRED`/`UPLOAD_MISMATCH`/`UPLOAD_NOT_FOUND` thì xin phiên tải lên mới.
- Image Docker web cần build lại vì có thêm `@tiptap/*`.

## Yêu cầu từ Codex

_Chưa có._
