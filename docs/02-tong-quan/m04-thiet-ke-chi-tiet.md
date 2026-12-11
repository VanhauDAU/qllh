# M04 — Thiết kế chi tiết lưu trữ tệp, kho tài liệu và nhật ký buổi học

Trạng thái: **Accepted**, ngày 10/12/2026. Chủ dự án đã duyệt thiết kế và chấp nhận toàn bộ phương án đề xuất Q01–Q12 ở mục 18; được phép triển khai M04 theo tài liệu này. Đây **chưa** phải bằng chứng chức năng đã được code hoặc kiểm thử. Tài liệu này chuyển các yêu cầu `STORAGE-001`–`055`, `DOCUMENT-001`–`062`, `JOURNAL-001`–`066` và nghiệm thu `AT-019`–`AT-024` của SRS V1 thành thiết kế có thể triển khai. Kiến trúc ghi tại [ADR 0007](../adr/0007-m04-storage-library-journal.md). Chia việc Claude/Codex: [phân công M04](m04-phan-cong.md).

> **Thay thế một phần (11/12/2026):** phần nhật ký buổi học (`JOURNAL-*`, các bảng `Journal*`, §7.3, §8.10–8.12 phần journal, §11 route `journals`, §12.3–12.4) đã được thay bằng [thiết kế Điểm danh · Nhận xét · Chương trình · Tiến độ](m04-nhan-xet-chuong-trinh-thiet-ke.md) theo [ADR 0013](../adr/0013-thay-nhat-ky-bang-nhan-xet.md). Lưu trữ tệp và kho tài liệu vẫn theo tài liệu này.

Nguồn quyết định:

- `QLLH-SRS-V1.docx` phiên bản 1.0 ngày 08/12/2026: chương 13–15, Phụ lục A (S13-A/B/C/D, S14-A/B, S15-A/B/C, N22), Phụ lục C (ma trận nghiệm thu), R-06, R-07, R-08, R-18, R-19.
- `QLLH-Thiet-Ke-Database-Kien-Truc-V1.docx`: mục 4.6 (12 model STORAGE/DOCUMENT), 4.7 (Journal\*), 5.1 (DB-11–DB-14), 6.3, 8.4, 8.5, 10.2–10.3, 11.1 (migration M04).
- [Quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md), [ADR 0002](../adr/0002-storage-policy-v1.md), [ADR 0005](../adr/0005-production-deploy-r2-no-scanner.md).
- **Quyết định của chủ dự án ngày 10/12/2026:** giữ thứ tự milestone của SRS (M04 = lưu trữ + tài liệu + nhật ký; học phí ở M06) và **không dùng ClamAV** (không có chi phí cho VPS đủ RAM). Quyết định thứ hai là "quyết định mới" mà ADR 0005 yêu cầu trước khi mở upload tài liệu (M04-D03).
- [Thiết kế M02](m02-thiet-ke-chi-tiet.md) (completion registry, `CompletionSnapshot`, Q14), [thiết kế M03](m03-thiet-ke-chi-tiet.md) (lesson hooks, eligibility, ngữ cảnh `MEMBER`), [ADR 0006](../adr/0006-m03-schedule-attendance.md).
- Mã nguồn `dev` tại commit `80692d1`: pipeline ảnh M01/M02 (`MediaAsset`, `m01/media.ts`, `m02/classrooms/media.ts`), `WorkspaceLimit`/`WorkspaceUsage`, `storage-presign.ts`, registry cấu hình `m01/admin.ts`.
- Học phí theo Q14: phân tích riêng ở [học phí — quy trình vận hành](hoc-phi-q14-quy-trinh.md). M04 không code học phí.

## 1. Mục tiêu và cổng hoàn thành

Cổng M04 theo ma trận SRS: **tệp READY, quota, chia sẻ theo phiên bản, ghi chú riêng**. Khi hoàn thành M04, hệ thống phải chứng minh được:

1. Mọi tệp đi qua một pipeline chung: dự trữ quota → URL tải lên ký sẵn → xác minh byte/định dạng/chữ ký/cấu trúc → `READY`. Không tệp nào được dùng trước `READY`; hai lượt tải lên cạnh nhau không vượt quota.
2. Tệp riêng tư chỉ tới được người dùng qua endpoint kiểm tra quyền **ở mỗi yêu cầu** (kể cả yêu cầu Range khi tua audio/video); thu hồi chia sẻ có hiệu lực ngay ở yêu cầu tiếp theo.
3. Kho tài liệu có thư mục ảo nhiều cấp, phiên bản bất biến, chia sẻ theo **phiên bản + lớp**, gắn vào buổi, thùng rác 30 ngày, đối soát dung lượng hằng ngày.
4. Nhật ký buổi học: một nhật ký/buổi, nháp tự lưu, bản đăng tách khỏi nháp, lịch sử bản đăng, ghi chú riêng không bao giờ tới học viên, nội dung giàu định dạng được kiểm tra theo schema (không HTML tùy ý).
5. Quyền học viên với tài liệu/nhật ký theo trạng thái membership (`STUDENT-003`) và phạm vi chụp lúc kết thúc lớp (`CompletionMode`).
6. `AT-019`–`AT-023` và phần M04 của `AT-004`, `AT-005`, `AT-035`, `AT-036` có bằng chứng PASS. `AT-024` chuyển sang M05 (Q05).

Không mở production hay dữ liệu thật của học viên chưa thành niên chỉ vì M04 đạt; cổng production vẫn là E5 và `M01-A06`.

## 2. Phạm vi

### 2.1 Trong M04

- **Lưu trữ (STORAGE):** tổng quát hóa pipeline ảnh M01/M02 thành pipeline tệp chung cho workspace. Gồm:
  - mục đích tệp có giới hạn riêng, allowlist/blocklist S13-B/D;
  - dự trữ quota có hạn, tải lên một lần hoặc multipart từ 20 MB, tiến độ/hủy/thử lại;
  - xác minh nội dung không cần máy quét, xử lý lại ảnh;
  - phục vụ tệp qua endpoint kiểm quyền (xem trước/tải xuống/Range);
  - thùng rác, dọn tệp tạm/mồ côi, đối soát dung lượng, cảnh báo quota 80/90/100%;
  - trang Lưu trữ của Admin (thống kê, không mở nội dung).
- **Kho tài liệu (DOCUMENT):** thư mục, tài liệu tệp/liên kết, phiên bản, đổi tên/di chuyển/sao chép, nhãn, yêu thích, ghi chú nội bộ, chia sẻ theo lớp (tệp lẻ hoặc cả thư mục), đổi phiên bản đang chia sẻ, thu hồi, gắn vào buổi, tìm/lọc/sắp xếp/thống kê, "nơi dùng", thao tác hàng loạt, thùng rác/khôi phục.
- **Nhật ký buổi học (JOURNAL):**
  - trình soạn thảo giàu định dạng, từ vựng/ngữ pháp, ảnh, tài liệu đính kèm;
  - nháp tự lưu, xem trước như học viên, đăng ngay/hẹn giờ, sửa bản đăng, thu hồi/đăng lại, lịch sử và khôi phục bản cũ;
  - ghi chú riêng và đánh giá mục tiêu, mẫu nhật ký, sao chép sang buổi khác, in.
- **Tích hợp M02/M03:** tab **Tài liệu** và **Nhật ký** của trang chi tiết lớp; hiệu ứng khi kết thúc lớp (chụp phạm vi tài liệu/nhật ký); lesson hooks (hủy buổi ẩn nhật ký, đổi lịch giữ nhật ký); xóa buổi nháp phải tính phụ thuộc mới.
- Menu giáo viên **Tài liệu** và **Nhật ký**, menu học viên **Tài liệu**; thông báo web theo N22.

### 2.2 Lát cắt hẹp của milestone khác

| Lát cắt                                           | Có trong M04                                                                        | Để lại                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------- |
| Bài tập trong nhật ký (`JOURNAL-026–028`, AT-024) | Mục "Bài tập" trong trình soạn thảo ghi "Sắp có"                                    | `JournalAssignment`, AT-024 — M05 (Q05) |
| Grant đề bài (`DOCUMENT-045`, R-07)               | Màn thu hồi chia sẻ có chỗ hiện cảnh báo "còn quyền qua bài tập" (luôn trống ở M04) | Grant đề bài — M05                      |
| Bài nộp (`STORAGE-006`, `040`, `041`)             | Mục đích tệp và giới hạn S13-C khai báo sẵn trong registry, chưa mở API             | M05                                     |
| Chứng từ học phí (`TUITION-008`)                  | Mục đích tệp `TUITION_RECEIPT` khai báo sẵn, chưa mở API                            | M06                                     |
| Media công khai, CDN (`STORAGE-033`)              | Không có nội dung công khai trong M04                                               | Bucket public + CDN — M07               |
| Tùy chọn kênh thông báo (`NOTIFY-010`)            | Gửi theo mặc định N22                                                               | M08                                     |
| Backup tệp (`STORAGE-050`)                        | Dùng script backup R2 của ADR 0005, thêm manifest đếm object/byte để đối chiếu      | Diễn tập khôi phục định kỳ — M08        |

### 2.3 Ngoài M04

- Quét virus bằng ClamAV hoặc dịch vụ ngoài (M04-D03). Có thể bật lại sau bằng một quyết định mới.
- Tải nguyên cây thư mục (`DOCUMENT-015`), nén ZIP phía server (`DOCUMENT-055`), OCR/tìm toàn văn PDF/Office (`DOCUMENT-056`), chuyển đổi Office sang PDF (`STORAGE-028`), transcode video (`STORAGE-029`).
- Dịch tự động, sinh Pinyin tự động (`JOURNAL-016`), bình luận của học viên (`JOURNAL-055`), theo dõi đã đọc (`JOURNAL-056`), cộng tác thời gian thực (`SEC-024`).
- Seed tài khoản/dữ liệu.

## 3. Các quyết định thiết kế M04

| Mã      | Quyết định                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M04-D01 | Ba module backend mới: `storage` (đối tượng, dự trữ, xác minh, phục vụ, dọn, đối soát), `library` (thư mục, tài liệu, phiên bản, chia sẻ, gắn buổi), `journal` (nhật ký, bản sửa, ghi chú riêng, mẫu). Gọi nhau qua hàm service trong cùng transaction, không HTTP nội bộ.                                                                                                                                                                                                                                                                                                                                                      |
| M04-D02 | **Không tạo bảng `StoredObject` song song.** Tổng quát hóa `MediaAsset` hiện có thành bảng đối tượng chung: thêm mục đích, trạng thái `FAILED`/`TRASHED`, byte dự kiến, tham chiếu đối tượng cha (ảnh dẫn xuất). Avatar/ảnh hỗ trợ giữ là đối tượng hệ thống (`workspaceId` rỗng, không tính quota workspace, `STORAGE-014`). Một pipeline, một chỗ sửa lỗi.                                                                                                                                                                                                                                                                    |
| M04-D03 | **Không máy quét virus ở mọi môi trường** (chủ dự án, 10/12/2026). Bù bằng nhiều lớp kiểm tra (mục 8.3):<br>• allowlist theo mục đích; blocklist S13-D;<br>• kiểm tra đuôi + chữ ký byte + cấu trúc tối thiểu;<br>• OOXML không được chứa `vbaProject.bin`;<br>• ảnh luôn xử lý lại bằng Sharp, bỏ EXIF/GPS;<br>• tệp phục vụ kèm `nosniff` + `CSP: sandbox`; Office/CSV không để trình duyệt tự mở, giao diện tự đọc và vẽ lại (bổ sung 10/12/2026, ADR 0007).<br>`scanResult = SKIPPED_SCAN_DISABLED` cho mọi tệp để có thể quét bù nếu sau này bật máy quét. ClamAV trong `compose.yaml` local chuyển sang profile tùy chọn. |
| M04-D04 | Một bucket private như hiện tại. Key bất biến, không PII: `ws/{workspaceId}/o/{objectId}` (bản gốc tải lên, tạm thời) và `ws/{workspaceId}/r/{objectId}` (bản đã xác minh); dẫn xuất (ảnh thu nhỏ) là đối tượng con có key riêng. Tên hiển thị chỉ ở PostgreSQL (`STORAGE-009/011`).                                                                                                                                                                                                                                                                                                                                            |
| M04-D05 | Quota = `WorkspaceUsage.readyBytes + reservedBytes ≤ WorkspaceLimit.storageBytes`, kiểm tra bằng UPDATE có điều kiện (như `reserveQuota` M02). Thêm bảng `UploadReservation` có hạn để giải phóng **đúng một lần** (hiện M02 không bao giờ trả byte dự trữ khi tải lên bị treo). Đối soát byte hằng ngày từ `MediaAsset`.                                                                                                                                                                                                                                                                                                       |
| M04-D06 | Phục vụ tệp **qua máy chủ, kiểm quyền từng yêu cầu**, hỗ trợ `Range`. Riêng tải xuống tệp > 20 MB: kiểm quyền rồi chuyển hướng tới URL ký 60 giây (R-06; chấp nhận trễ thu hồi ≤ 60 giây cho bản đã bắt đầu tải). Không bao giờ trả URL ký trong JSON danh sách (Q02).                                                                                                                                                                                                                                                                                                                                                          |
| M04-D07 | Chia sẻ là quan hệ **(phiên bản, lớp)** riêng: `DocumentShare` có `startsAt`/`expiresAt?`/`revokedAt?`; tối đa một chia sẻ hiệu lực cho mỗi (phiên bản, lớp) (partial unique). Thư mục **không** cấp quyền; chia sẻ thư mục = tạo hàng loạt chia sẻ cho các tài liệu `READY` hiện có (`DOCUMENT-033`). Phiên bản mới không tự thay phiên bản đang chia sẻ.                                                                                                                                                                                                                                                                      |
| M04-D08 | Học viên **không đọc bảng kho**. Mọi đọc của học viên đi qua hàm projection SQL (`member_documents`, `member_journals`, `member_can_read_object`) cài cùng quy tắc với service và cùng bộ ca test (như `member_lessons` M03).                                                                                                                                                                                                                                                                                                                                                                                                   |
| M04-D09 | Nội dung nhật ký lưu **JSON có schema** (tài liệu ProseMirror) + `searchText` thuần. Server tự kiểm tra theo allowlist node/mark/thuộc tính; hiển thị bằng renderer React riêng từ JSON, không lưu và không render HTML, không `dangerouslySetInnerHTML`. Trình soạn thảo phía trình duyệt dùng Tiptap (thêm dependency, Q03).                                                                                                                                                                                                                                                                                                  |
| M04-D10 | Nhật ký: `Journal` giữ con trỏ `draftRevisionId` và `publishedRevisionId`. Bản đã đăng bất biến (trigger). Đăng = một transaction: kiểm điều kiện → tạo các chia sẻ còn thiếu đã được xác nhận → chuyển con trỏ → outbox. Không có trạng thái nửa thành công (`JOURNAL-035`).                                                                                                                                                                                                                                                                                                                                                   |
| M04-D11 | Ảnh chèn trong nội dung nhật ký là đối tượng mục đích `JOURNAL_IMAGE` gắn với nhật ký, **không** vào kho và không cần chia sẻ; ai đọc được bản đăng chứa ảnh thì đọc được ảnh (Q04). Tệp đính kèm và audio từ vựng là phiên bản tài liệu trong kho, phải có chia sẻ cho lớp khi đăng.                                                                                                                                                                                                                                                                                                                                           |
| M04-D12 | Kết thúc lớp ở chế độ `MATERIALS_AND_RESULTS`: hai hiệu ứng `m04.materials.documents` và `m04.materials.journals` ghi danh sách (chia sẻ, phiên bản) và (nhật ký, bản đăng) đang hiệu lực vào `CompletionMaterial`. Học viên `COMPLETED` chỉ đọc đúng danh sách đó, trừ mục đã bị thu hồi sau này; `RESULTS_ONLY` không đọc tài liệu/nhật ký (`DOCUMENT-050`, `JOURNAL-052`, R-08).                                                                                                                                                                                                                                             |
| M04-D13 | Không thêm dependency ngoài Tiptap (Q03). Nhận dạng định dạng bằng bảng chữ ký tự viết (không `file-type`); xem trước PDF bằng trình xem có sẵn của trình duyệt (không pdf.js, Q07); in nhật ký bằng giao diện in của trình duyệt (Q10).                                                                                                                                                                                                                                                                                                                                                                                        |

## 4. Kiến trúc module

```mermaid
flowchart LR
  UI[UI giáo viên / học viên / Admin] --> API[Route handler /api/m04]
  API --> ST[storage]
  API --> LIB[library]
  API --> JR[journal]
  JR --> LIB
  JR --> ST
  LIB --> ST
  LIB --> M03[m03: Lesson, lesson hooks]
  JR --> M03
  LIB --> M02[m02: Classroom, completion registry]
  JR --> M02
  ST --> S3[(R2 / RustFS private)]
  ST --> DB[(PostgreSQL + RLS)]
  LIB --> DB
  JR --> DB
  ST --> OUT[outbox]
  LIB --> OUT
  JR --> OUT
  OUT --> W[worker pg-boss]
  W --> ST
  W --> NOTI[Notification web]
```

### 4.1 Thư mục dự kiến

```text
backend/domain/src/m04.ts                  # enum, giới hạn, Zod mọi lệnh dùng chung, mã lỗi, M04_EVENTS, cấu hình
backend/domain/src/m04-formats.ts          # bảng định dạng S13-B/D + mục đích S13-A/C, giới hạn thấp nhất
backend/domain/src/m04-journal.ts          # schema nội dung nhật ký (node/mark/thuộc tính), giới hạn S15
backend/services/src/m04/shared/           # context, errors, events, settings, codes, grants, projection helpers
backend/services/src/m04/storage/          # reserve, multipart, complete, verify, sniff, image, serve, trash, cleanup, reconcile, quota
backend/services/src/m04/library/          # folders, documents, versions, shares, lesson-documents, search, stats, lifecycle
backend/services/src/m04/journal/          # journals, drafts, publish, revisions, private-notes, templates, copy, lifecycle
backend/services/src/m04/worker/           # jobs, dispatch thông báo
frontend/src/app/api/m04/**                # route mỏng
frontend/src/features/m04/{storage,library,journal,student,shared}/
frontend/ui/src/components/rich-text/      # editor (Tiptap) + renderer JSON → React
```

## 5. Mô hình dữ liệu

Mọi bảng mới có `workspaceId` + khóa ghép `(workspaceId, id)`, FK cùng tenant, `createdAt`/`updatedAt` do server ghi, `version` cho bảng sửa được.

### 5.1 Đối tượng lưu trữ (mở rộng `MediaAsset`)

| Thay đổi                  | Chi tiết                                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MediaPurpose` thêm       | `DOCUMENT_FILE`, `DOCUMENT_THUMB`, `JOURNAL_IMAGE`, và khai báo sẵn (chưa mở API) `ASSIGNMENT_FILE`, `SUBMISSION_FILE`, `TUITION_RECEIPT`.                                                                                |
| `MediaStatus` thêm        | `FAILED` (lỗi kỹ thuật, thử lại hữu hạn), `TRASHED` (trong thùng rác, vẫn tính quota). Ánh xạ trạng thái SRS (`STORAGE-024`): `PENDING` = UPLOADING, `UPLOADED`/`SCANNING` = PROCESSING, giữ tên cũ để không phá M01/M02. |
| Cột mới                   | `expectedBytes BigInt?`, `parentAssetId?` (dẫn xuất), `formatGroup?` (PDF/WORD/…), `multipartUploadId?`, `trashedAt?`, `deletedAt?`, `failureCount Int @default(0)`, `createdById?`.                                      |
| `UploadReservation` (mới) | `assetId` (unique), `workspaceId`, `bytes`, `status` (`RESERVED`/`SETTLED`/`RELEASED`), `expiresAt`, `settledAt?`. Giải phóng/chốt đúng một lần bằng UPDATE có điều kiện trạng thái.                                      |
| `WorkspaceUsage`          | Dùng `readyBytes`, `reservedBytes`, `mediaBytes`, `documentBytes` hiện có; thêm `journalBytes`. `submissionBytes` cho M05.                                                                                                |

### 5.2 Kho tài liệu

| Thực thể              | Trường chính                                                                                                                                                                                                                                          | Bất biến                                                                                                                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Folder`              | `parentId?`, `isRoot`, `name` (1–100), `normalizedName`, `color?` (bảng màu), `favorite`, `depth`, `trashedAt?`, `createdById`, `version`                                                                                                             | Một root/workspace (partial unique `WHERE "isRoot"`), root không đổi tên/xóa/di chuyển; anh em không trùng `normalizedName` khi chưa vào thùng rác; `depth ≤ library.max_depth` (10).             |
| `Document`            | `folderId`, `code` (`TL001`, series workspace), `kind` (`FILE`/`LINK`), `name` (≤200), `normalizedName`, `description?` (≤5.000), `tags` (≤10 × ≤30), `favorite`, `currentVersionId?`, `trashedAt?`, `trashedFromFolderId?`, `createdById`, `version` | Unique `(workspaceId, code)`; `currentVersionId` thuộc chính tài liệu và trỏ phiên bản `READY` (trigger).                                                                                         |
| `DocumentPrivateNote` | `documentId` (unique), `body` (≤5.000), `version`                                                                                                                                                                                                     | Không bao giờ vào DTO học viên.                                                                                                                                                                   |
| `DocumentVersion`     | `documentId`, `number` (V1, V2…), `assetId?` XOR `externalUrl?` (≤2.048, `https:`), `externalProvider?` (`YOUTUBE`/`DRIVE`/`OTHER`), `changeNote?` (≤1.000), `bytes?`, `trashedAt?`, `createdById`                                                    | Unique `(workspaceId, documentId, number)`; CHECK XOR; không sửa `assetId`/`externalUrl` sau khi tạo (trigger).                                                                                   |
| `DocumentShare`       | `versionId`, `classId`, `title?` (≤200), `description?` (≤1.000), `allowDownload`, `startsAt`, `expiresAt?`, `revokedAt?`, `revokeReason?`, `createdById`, `version`                                                                                  | Partial unique `(workspaceId, versionId, classId) WHERE "revokedAt" IS NULL` (`DOCUMENT-035`); `expiresAt > startsAt`; `allowDownload = false` chỉ khi định dạng xem trước được (`DOCUMENT-037`). |
| `LessonDocument`      | `lessonId`, `versionId`, `shareId?`, `position`, `attachedAt`, `removedAt?`, `removedById?`                                                                                                                                                           | Lesson và share cùng lớp; share (nếu có) đúng phiên bản; partial unique `(lessonId, versionId) WHERE "removedAt" IS NULL`.                                                                        |

### 5.3 Nhật ký

| Thực thể               | Trường chính                                                                                                                                                                                                                                                                                                                              | Bất biến                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `Journal`              | `lessonId` (unique), `classId`, `code` (`NK001`, series theo lớp), `status` (`DRAFT`/`PUBLISHED`/`UNPUBLISHED`), `draftRevisionId?`, `publishedRevisionId?`, `scheduledPublishAt?`, `scheduledById?`, `notifyOnPublish`, `unpublishedAt?`, `unpublishReason?` (`MANUAL`/`LESSON_CANCELLED`), `unpublishNote?`, `everPublished`, `version` | Con trỏ thuộc chính nhật ký; `lessonId` và `classId` khớp `Lesson.classId`.                                        |
| `JournalRevision`      | `journalId`, `number`, `title` (≤150), `summary?` (≤1.000), `objectives?` (≤3.000), `body` (JSON, ≤50.000 ký tự văn bản), `keyPoints?`, `review?` (≤5.000 mỗi trường), `vocabulary` (JSON, ≤200 mục), `grammar` (JSON, ≤50 mục × ≤5 ví dụ), `searchText`, `schemaVersion`, `changeNote?`, `publishedAt?`, `publishedById?`, `version`     | Unique `(journalId, number)`; khi `publishedAt` khác null thì mọi cột nội dung bất biến (trigger) (`JOURNAL-038`). |
| `JournalAttachment`    | `revisionId`, `kind` (`DOCUMENT`/`VOCAB_AUDIO`), `versionId`, `shareId?`, `caption?` (≤200), `position`, `vocabKey?`                                                                                                                                                                                                                      | Tối đa 20 tài liệu-phiên bản/bản (`S15-A`), 10 liên kết; `shareId` (khi đã đăng) cùng lớp và đúng phiên bản.       |
| `JournalImage`         | `journalId`, `assetId` (`JOURNAL_IMAGE`), `altText?` (≤200), `caption?` (≤200)                                                                                                                                                                                                                                                            | ≤20 ảnh/bản, ≤20 MB/ảnh; ảnh chỉ được tham chiếu trong `body` của chính nhật ký.                                   |
| `JournalRevisionImage` | `revisionId`, `imageId`                                                                                                                                                                                                                                                                                                                   | Tập ảnh mà một bản (nháp hoặc đăng) đang dùng, ghi mỗi lần lưu; worker dùng để phát hiện ảnh mồ côi.               |
| `JournalPrivateNote`   | `journalId` (unique), `evaluation?`, `uncovered?`, `difficulty?`, `improvement?`, `nextPlan?` (≤5.000 mỗi trường), `other?` (≤10.000), `objectiveStatus` (`NOT_ASSESSED`/`DONE`/`PARTIAL`/`NOT_DONE`), `version`                                                                                                                          | Bảng riêng, chỉ ngữ cảnh giáo viên (`JOURNAL-032/048`).                                                            |
| `JournalTemplate`      | `name` (≤100), `normalizedName`, `content` (JSON như revision, không attachment/ảnh/ghi chú riêng), `version`                                                                                                                                                                                                                             | ≤50/workspace (`JOURNAL-046`).                                                                                     |

### 5.4 Kết thúc lớp

| Thực thể             | Trường chính                                                                                                                                           | Bất biến                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| `CompletionMaterial` | `classId`, `completedAt` (khớp `CompletionSnapshot.completedAt`), `kind` (`DOCUMENT`/`JOURNAL`), `shareId?`, `versionId?`, `journalId?`, `revisionId?` | Chỉ ghi thêm; mỗi lần kết thúc một bộ. |

### 5.5 Cấu hình mới trong registry Admin

Giới hạn theo định dạng/mục đích lấy từ quy tắc lưu trữ V1 làm **trần**. Admin chỉ được hạ, không được nâng quá trần (`STORAGE-053/054`). Giới hạn mới chỉ áp cho tải lên mới.

| Khóa                                            | Mặc định       | Biên                     |
| ----------------------------------------------- | -------------- | ------------------------ |
| `storage.upload_url_ttl_seconds`                | 900            | 300–3.600                |
| `storage.multipart_threshold_bytes`             | 20.000.000     | 5.000.000–20.000.000     |
| `storage.max_parallel_uploads`                  | 3              | 1–3                      |
| `storage.max_files_per_batch`                   | 20             | 1–20                     |
| `storage.max_image_megapixels`                  | 40             | 10–40                    |
| `storage.signed_url_seconds`                    | 60             | 30–300                   |
| `storage.reservation_ttl_hours`                 | 24             | 1–48                     |
| `storage.orphan_grace_days`                     | 7              | 7–30                     |
| `storage.trash_retention_days`                  | 30             | 30–90                    |
| `storage.format_max_bytes.<nhóm>`               | theo S13-B     | 1 MB–trần S13-B          |
| `library.max_folders` / `library.max_documents` | 1.000 / 10.000 | 100–1.000 / 1.000–10.000 |
| `library.max_depth`                             | 10             | 3–10                     |
| `journal.autosave_seconds`                      | 3              | 2–10                     |
| `journal.max_templates`                         | 50             | 10–50                    |

## 6. Ràng buộc database và RLS

### 6.1 Constraint/index bắt buộc trong migration SQL

- `MediaAsset`: CHECK `expectedBytes > 0` khi có; `bytes ≥ 0`; trạng thái `READY` cần `detectedMime`, `bytes`, `checksumSha256` (CHECK có điều kiện); `objectKey` không đổi sau khi tạo (trigger).
- `UploadReservation`: unique `assetId`; index `(status, expiresAt)`.
- `Folder`: partial unique root; partial unique `(workspaceId, parentId, normalizedName) WHERE "trashedAt" IS NULL`; trigger chặn sửa/xóa root.
- `Document`: partial unique tên trùng **không** áp dụng (cho trùng tên khác thư mục; cùng thư mục thì service hỏi, `DOCUMENT-016`). Index `(workspaceId, folderId)`, GIN `tags`, index trigram/`lower(unaccent)` cho tìm kiếm nếu extension đã có, nếu không dùng `ILIKE` trên `normalizedName` + `searchText`.
- `DocumentVersion`: CHECK XOR `assetId`/`externalUrl`; CHECK `externalUrl LIKE 'https://%'`.
- `DocumentShare`, `LessonDocument`, `JournalAttachment`: trigger xác minh share cùng lớp, đúng phiên bản (DB-13).
- `Journal`: unique `lessonId`; unique `(workspaceId, classId, code)`; trigger con trỏ thuộc nhật ký.
- `JournalRevision`: trigger bất biến khi đã đăng.

### 6.2 Ngữ cảnh truy cập

Dùng lại `teacherTransaction` (M02), `memberTransaction`/`studentTransaction` (M03), `systemTransaction` (worker). Không thêm role mới. Worker chạy dọn/đối soát bằng `SYSTEM` có gắn `app.workspace_id` của workspace đang xử lý (như dọn nháp điểm danh M03).

### 6.3 Chính sách RLS

| Bảng                                                                                 | Teacher (owner)                         | Student/MEMBER                                                      | SYSTEM (worker)                                       | Admin                                |
| ------------------------------------------------------------------------------------ | --------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------ |
| `MediaAsset` (workspace)                                                             | Đọc/ghi workspace mình (policy hiện có) | **Không** đọc bảng; byte qua endpoint dùng `member_can_read_object` | Đọc/chuyển trạng thái trong workspace đang xử lý      | Chỉ thống kê tổng hợp, không key/tên |
| `UploadReservation`                                                                  | Đọc/ghi                                 | Không                                                               | Đọc/ghi                                               | Không                                |
| `Folder`, `Document`, `DocumentVersion`, `DocumentShare`, `LessonDocument`           | Đọc/ghi                                 | Không (projection)                                                  | Đọc; `Document`/`Folder` cập nhật `trashedAt` khi dọn | Không                                |
| `DocumentPrivateNote`, `JournalPrivateNote`                                          | Đọc/ghi (policy `_teacher`)             | Không                                                               | Không                                                 | Không                                |
| `Journal`, `JournalRevision`, `JournalAttachment`, `JournalImage`, `JournalTemplate` | Đọc/ghi                                 | Không (projection)                                                  | Đọc; `Journal` cập nhật khi đăng theo lịch            | Không                                |
| `CompletionMaterial`                                                                 | Đọc/ghi                                 | Không (projection)                                                  | Không                                                 | Không                                |

Hàm projection (`SECURITY DEFINER`, `search_path` cố định, EXECUTE chỉ cho role ứng dụng; nhận `membershipId` từ `app.membership_id`/`app_my_membership_ids()`, không nhận ID người dùng từ client):

- `member_documents(membershipId)`: tài liệu lớp mà membership được đọc (mục 8.9), trả cột whitelist (tiêu đề chia sẻ hoặc tên, mô tả chia sẻ, mã, phiên bản, định dạng, byte, `allowDownload`, buổi gắn).
- `member_journals(membershipId)`: nhật ký đã đăng đọc được, trả bản đăng (không nháp, không ghi chú riêng).
- `member_can_read_object(assetId, membershipId)`: true khi đối tượng là phiên bản của một chia sẻ đọc được, hoặc ảnh/đính kèm của một bản đăng đọc được.

## 7. State machine

### 7.1 Đối tượng lưu trữ

```text
PENDING ──complete──► UPLOADED ──claim──► SCANNING(xác minh) ──ok──► READY ──trash──► TRASHED ──purge──► DELETED
   │                      │                    │ │                     ▲   restore ───────┘
   │ hết hạn/hủy          │                    │ └─lỗi kỹ thuật──► FAILED ─thử lại (≤5)─┘ (về UPLOADED)
   └────────► DELETED     └────────────────────┴─sai định dạng/byte──► REJECTED ──dọn──► DELETED
READY không còn tham chiếu (thay ảnh, bản tạm) ──► ORPHANED ──sau 7 ngày──► DELETED
```

`READY` chỉ đạt khi đủ: byte thực = byte khai báo, đúng chữ ký, đúng cấu trúc, checksum, (ảnh) xử lý lại xong. `FAILED` quá 5 lần → `REJECTED` với mã `PROCESSING_FAILED`, giải phóng dự trữ.

### 7.2 Tài liệu, phiên bản, chia sẻ

- Phiên bản: tạo khi tải lên xong (đối tượng `PENDING`). Tài liệu **mới** hiện trong kho ngay với trạng thái "Đang xử lý". Phiên bản chỉ thành `currentVersionId` khi đối tượng `READY` (`DOCUMENT-027`). Phiên bản lỗi không ảnh hưởng phiên bản hiện tại (V1 vẫn dùng được khi V2 lỗi — AT-021).
- Chia sẻ: `ACTIVE` khi `revokedAt` rỗng và `startsAt ≤ now < expiresAt`. Hẹn bắt đầu thì là `SCHEDULED`; quá `expiresAt` thì `EXPIRED`. Hai trạng thái này **tính lúc đọc**, không cần job. Thu hồi thì `REVOKED` (bất biến; chia sẻ lại tạo hàng mới, `DOCUMENT-046`).
- Tài liệu/thư mục: `trashedAt` (thùng rác) → khôi phục hoặc xóa vĩnh viễn (sau 30 ngày hoặc sớm có xác nhận).

### 7.3 Nhật ký

```text
(chưa có) ──tạo──► DRAFT ──đăng──► PUBLISHED ──thu hồi──► UNPUBLISHED ──đăng lại──► PUBLISHED
                    │  ▲             │ sửa → nháp mới, bản đăng giữ nguyên tới lần đăng sau
                    │  └─hủy hẹn──── │ buổi bị hủy ──► UNPUBLISHED(LESSON_CANCELLED)
                    └─hẹn giờ (scheduledPublishAt) ──job──► PUBLISHED | giữ DRAFT + báo lỗi
DRAFT chưa từng đăng ──xóa──► (xóa hẳn)
```

## 8. Thuật toán và giao dịch chính

### 8.1 Dự trữ và cấp URL tải lên (`STORAGE-017–021`)

1. Kiểm tra trong `teacherTransaction` (ghi): workspace `ACTIVE`. Mục đích hợp lệ với ngữ cảnh (ví dụ `DOCUMENT_FILE` cần quyền kho, `JOURNAL_IMAGE` cần nhật ký của mình chưa bị khóa ghi). Tên (≤200, bỏ ký tự điều khiển/đường dẫn). Đuôi tệp trong allowlist của mục đích và không trong blocklist. `bytes ≤ min(trần định dạng, trần mục đích, cấu hình Admin)` (`STORAGE-006`, "giới hạn thấp nhất"). Đếm số lượng (ảnh nhật ký ≤20, số tài liệu ≤10.000…).
2. UPDATE có điều kiện `WorkspaceUsage.reservedBytes += bytes WHERE readyBytes + reservedBytes + bytes ≤ storageBytes`. Không cập nhật được thì báo `QUOTA_EXCEEDED` (chi tiết: đã dùng/đang giữ/còn lại).
3. INSERT `MediaAsset` (`PENDING`, `expectedBytes`, key `ws/{ws}/o/{id}`) + `UploadReservation` (hết hạn sau `storage.reservation_ttl_hours`). Commit.
4. Ngoài transaction, ký URL:
   - `< multipart_threshold`: một URL PUT với `ContentLength` cố định, hạn `upload_url_ttl_seconds`;
   - `≥ multipart_threshold`: `CreateMultipartUpload`, lưu `multipartUploadId`, ký URL cho lô phần đầu (phần 10 MB). Client xin thêm URL qua `POST …/parts`; hệ thống không ký vô hạn: tối đa `ceil(bytes/10MB)` phần, URL chỉ cấp khi dự trữ còn hạn.
5. Hai lượt tải lên cạnh quota: UPDATE có điều kiện nối tiếp nhau trên cùng hàng `WorkspaceUsage`, nên chỉ lượt nào còn đủ chỗ mới qua (AT-019).

### 8.2 Hoàn tất tải lên

1. Client gửi `complete` (kèm `parts[{partNumber, etag}]` nếu multipart). Server gọi `CompleteMultipartUpload` (nếu có) rồi `HeadObject`: độ dài phải bằng `expectedBytes`, nếu không thì `REJECTED UPLOAD_MISMATCH` + xóa object.
2. Transaction: `PENDING → UPLOADED`, outbox `m04.object.uploaded` (payload `{assetId, workspaceId}`), audit `storage.upload.completed`. Idempotent: gọi lại khi đã `UPLOADED`/`READY` trả trạng thái hiện tại.
3. Bucket cần CORS `ExposeHeaders: ETag` để trình duyệt đọc ETag từng phần. Bổ sung vào `ensureBucket` và tài liệu cấu hình R2.

### 8.3 Xác minh không cần máy quét (worker, `STORAGE-022–027`)

Worker nhận `m04.object.uploaded` và claim nguyên tử `UPLOADED → SCANNING`.

1. Đọc luồng object một lần, vừa đọc vừa tính SHA-256 và giữ 64 KB đầu.
2. **Chữ ký byte** (bảng tự viết trong `m04-formats.ts`): PDF `%PDF-`; PNG; JPEG; WebP (`RIFF…WEBP`); GIF (`GIF87a`/`GIF89a`); OOXML (`PK\x03\x04`); OLE (`D0CF11E0`); MP3 (`ID3` hoặc frame sync); M4A/MP4 (`ftyp` + brand hợp lệ); WAV (`RIFF…WAVE`); OGG (`OggS`); WebM (`1A45DFA3`); TXT/CSV (UTF-8 hợp lệ, không byte NUL). Đuôi tệp và chữ ký phải cùng nhóm, nếu không thì `REJECTED TYPE_MISMATCH` (AT-019: EXE đổi đuôi PDF, MIME giả).
3. **Cấu trúc tối thiểu:**
   - OOXML: đọc danh mục ZIP trung tâm (không giải nén toàn bộ). Phải có `[Content_Types].xml` và thư mục đúng loại (`word/`, `xl/`, `ppt/`). **Không** có `vbaProject.bin` hay `.bin` ActiveX, nếu có thì `REJECTED MACRO_NOT_ALLOWED`. Giới hạn số mục và tỉ lệ nén để chặn ZIP bomb.
   - PDF: có `%%EOF` trong 1 KB cuối.
   - OLE (DOC/XLS/PPT): bị chặn ngay khi xin URL (`FILE_TYPE_BLOCKED`, Q11); nếu lọt qua bằng đuôi giả thì chữ ký OLE bị `TYPE_MISMATCH`.
4. **Ảnh** (`DOCUMENT_FILE` loại ảnh, `JOURNAL_IMAGE`): Sharp kiểm tra số megapixel ≤ `max_image_megapixels`. Xử lý lại **giữ định dạng**, xoay theo EXIF rồi bỏ toàn bộ metadata/GPS (`STORAGE-027`), chất lượng cao. Tạo ảnh thu nhỏ WebP 480 px làm đối tượng con `DOCUMENT_THUMB` (có dự trữ và tính quota riêng). GIF động giữ nguyên byte, chỉ kiểm tra chữ ký/kích thước.
5. Ghi bản đã xác minh sang key `r/` (ảnh: bản xử lý lại; tệp khác: copy server-side), xóa bản `o/`.
6. Transaction:
   - `SCANNING → READY`, `detectedMime`, `bytes`, `checksumSha256`, `scanResult = SKIPPED_SCAN_DISABLED`;
   - chốt `UploadReservation` (`SETTLED`), `reservedBytes −= expected`, `readyBytes += bytes`, cộng vào nhóm `documentBytes`/`journalBytes`;
   - chuyển `currentVersionId` nếu là phiên bản mới của tài liệu (`DOCUMENT-027`);
   - outbox `m04.object.ready`.
7. Lỗi định dạng → `REJECTED` + mã lỗi người đọc được, giải phóng dự trữ, xóa object, thông báo web cho người tải lên. Lỗi kỹ thuật (S3/DB) → `FAILED`, thử lại có backoff, quá 5 lần thì `REJECTED PROCESSING_FAILED`. Không bao giờ chuyển `READY` khi thiếu object (`STORAGE-049`).

### 8.4 Phục vụ tệp (`STORAGE-028–034`, `AT-020`)

Mỗi yêu cầu:

1. Xác định người gọi và ngữ cảnh:
   - giáo viên: theo phiên bản;
   - học viên: theo chia sẻ (`shareId`), theo nhật ký (`journalId` + ảnh/đính kèm), hoặc theo buổi.
2. Kiểm quyền:
   - giáo viên: chủ workspace;
   - học viên: `member_can_read_object`.
3. Đối tượng phải `READY` (không `TRASHED`/`DELETED`).
4. Chọn cách trả:
   - **Xem trước** (ảnh, PDF, TXT, audio, video, Word/Excel/PowerPoint/CSV) khi định dạng hỗ trợ: stream từ S3 qua máy chủ, chuyển tiếp `Range` (206), `Content-Type` = MIME đã xác minh, `Content-Disposition: inline`;
   - **Tải xuống** (chỉ khi `allowDownload` hoặc là giáo viên): ≤ 20 MB stream với `attachment`; > 20 MB chuyển hướng 302 tới URL ký `signed_url_seconds` có `ResponseContentDisposition=attachment`;
   - Office, CSV: phục vụ `inline` chỉ để giao diện đọc byte và tự vẽ lại; trình duyệt không tự hiển thị (bổ sung 10/12/2026, ADR 0007).
5. Header bắt buộc:
   - `X-Content-Type-Options: nosniff`;
   - `Content-Security-Policy: sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'` (PDF/ảnh/TXT không chạy được script trên origin ứng dụng);
   - `Cache-Control: private, no-store`; `Referrer-Policy: no-referrer`;
   - tên tệp `filename*=UTF-8''…`.
6. Không log URL ký; audit tải xuống của giáo viên khi xuất hàng loạt, không audit từng lần xem.

### 8.5 Quota và cảnh báo (`STORAGE-013/015/042/043`, `WS-012/013`)

- `used` = tổng `bytes` của đối tượng workspace ở trạng thái `READY`/`TRASHED`/`ORPHANED`/`REJECTED` chưa xóa vật lý (bản gốc + dẫn xuất). `reserved` = tổng dự trữ `RESERVED`. Liên kết ngoài 0 byte. Một phiên bản chia sẻ nhiều lớp/buổi chỉ tính một lần (đếm theo object). Sao chép tài liệu tạo object mới (copy server-side, có dự trữ trước).
- Sau mỗi lần cộng `readyBytes`, tính ngưỡng 80/90/100%. Khi vừa vượt ngưỡng thì outbox `m04.quota.threshold` (dedupe theo workspace + ngưỡng + chu kỳ): web cho giáo viên ở 80/90/100, email ở 90/100 (N22).
- Hết quota: chặn mọi tải lên mới. Vẫn đọc, tải xuống, xóa, thêm liên kết ngoài, soạn nhật ký không ảnh (`WS-013`).
- Admin giảm quota dưới mức đang dùng: không xóa gì, chỉ chặn tải lên mới (`WS-014`).

### 8.6 Thùng rác, xóa và dọn (`STORAGE-044–048`, `DOCUMENT-052/053`, `DATA-002–004`)

- **Vào thùng rác** (tài liệu, thư mục rỗng hoặc chọn nhiều): chặn nếu còn chia sẻ hiệu lực, còn gắn buổi chưa gỡ, hoặc là đính kèm của bản nhật ký đã đăng đang hiệu lực. Trả về danh sách "nơi dùng" để giáo viên gỡ trước. Đối tượng → `TRASHED`, vẫn tính quota.
- **Khôi phục:** về thư mục cũ nếu còn, nếu không thì về root hoặc thư mục giáo viên chọn. Trùng tên thì hỏi đổi tên. Không tự khôi phục chia sẻ hay liên kết buổi (`DATA-003`).
- **Xóa vĩnh viễn** (hết hạn 30 ngày hoặc sớm có xác nhận): ghi ý định (`DELETING` qua `deletedAt` + cờ) → kiểm lại tham chiếu → `DeleteObject` idempotent → `DELETED` → trừ `readyBytes`. S3 lỗi thì giữ tính quota và thử lại (`STORAGE-042`). Phiên bản đã từng được đăng trong nhật ký hoặc nằm trong `CompletionMaterial` thì **không** xóa vật lý được (chỉ ẩn khỏi kho), vì là tham chiếu nghiệp vụ cần giữ (`STORAGE-044`).
- **Dọn tự động:**
  - `PENDING` quá hạn dự trữ → hủy multipart, `DELETED`, giải phóng (`STORAGE-046`);
  - `ORPHANED` quá 7 ngày → xóa (`STORAGE-047`);
  - ảnh nhật ký không còn trong bất kỳ bản nào (`JournalRevisionImage`) quá 7 ngày → `ORPHANED`.

### 8.7 Đối soát hằng ngày (`STORAGE-048`)

- Theo từng workspace: tính lại `readyBytes`/`reservedBytes`/từng nhóm từ `MediaAsset`/`UploadReservation`. Lệch thì ghi audit `storage.usage.reconciled` (cũ/mới) và sửa bộ đếm. Bộ đếm là số liệu dẫn xuất nên sửa được.
- Liệt kê object theo prefix `ws/` và so với DB:
  - object không có hàng → báo "mồ côi" (không tự xóa nếu chưa quá 7 ngày);
  - hàng `READY` mà thiếu object → cảnh báo Admin, hàng chuyển `FAILED` để giáo viên thấy "Tệp bị lỗi, tải lên lại";
  - sai byte → cảnh báo.
- Không bao giờ tự xóa object chưa xác định là an toàn.

### 8.8 Thư mục và tài liệu (`DOCUMENT-004–031`)

- Tạo root khi workspace được tạo (backfill cho workspace hiện có trong migration).
- **Di chuyển thư mục:** khóa hàng `Workspace` (`FOR UPDATE`, cùng khóa với coordinator M02), recursive CTE kiểm tra đích không nằm trong cây con (`FOLDER_CYCLE`), độ sâu mới của cây con ≤10 (`FOLDER_DEPTH_EXCEEDED`), tên không trùng ở cha mới (`NAME_CONFLICT`). Cập nhật `depth` của cây con. Không đổi key/quyền/chia sẻ (`DOCUMENT-011`).
- **Xóa thư mục:** chỉ khi không còn thư mục con hay tài liệu chưa vào thùng rác (`FOLDER_NOT_EMPTY`, AT-021).
- **Trùng tên khi tải lên** (`DOCUMENT-016`): kiểm tra trước khi xin URL, trả `NAME_CONFLICT` kèm tài liệu trùng. Client hỏi ba lựa chọn: **Tạo phiên bản mới** của tài liệu đó / **Lưu với tên khác** (gợi ý `Tên (2)`) / **Bỏ qua**. Không bao giờ ghi đè.
- **Phiên bản mới:** `number = max + 1`. Thành phiên bản hiện tại khi `READY`. Chia sẻ cũ giữ phiên bản cũ (`DOCUMENT-027`). **Đặt phiên bản cũ làm hiện tại** chỉ đổi con trỏ (`DOCUMENT-028`). Bỏ phiên bản chỉ khi không phải hiện tại và không có tham chiếu (`VERSION_IN_USE`).
- **Liên kết ngoài:** chỉ `https://`, ≤2.048. Nhận diện YouTube/Drive để hiển thị nhúng có kiểm soát (iframe `youtube-nocookie.com`/`drive.google.com/file/d/{id}/preview`, `sandbox="allow-scripts allow-same-origin allow-presentation"`, không nhúng domain khác). Máy chủ không tải URL (`STORAGE-035/036`). Hiện cảnh báo "Quyền xem do dịch vụ ngoài quyết định" (`STORAGE-037`). Đổi URL = phiên bản mới (`DOCUMENT-030`).
- **Sao chép** (`DOCUMENT-019`): chọn một phiên bản → tài liệu mới mã mới, V1 là bản sao object (dự trữ quota trước, hết quota thì `QUOTA_EXCEEDED`, AT-021). Không sao chép chia sẻ.
- **Tìm/lọc** (`DOCUMENT-056/057`): `normalizedName` (NFC, chữ thường, bỏ dấu tiếng Việt để tìm) + mã + mô tả + nhãn; lọc định dạng/thư mục/nhãn/lớp/trạng thái chia sẻ/thời gian; sắp xếp tên/tạo/cập nhật/byte; phân trang cursor 20/100.
- **Thống kê** (`DOCUMENT-058`): số thư mục/tài liệu/phiên bản, chưa chia sẻ/đang chia sẻ, dung lượng (đếm object không trùng).

### 8.9 Chia sẻ, gắn buổi và quyền học viên (`DOCUMENT-032–051`, `AT-022`)

- **Chia sẻ** (một tài liệu cho nhiều lớp, hoặc cả thư mục cho một lớp): mỗi (phiên bản, lớp) một hàng. Điều kiện:
  - lớp `ACTIVE`, workspace `ACTIVE` (`DOCUMENT-034`);
  - phiên bản `READY`;
  - chưa có chia sẻ hiệu lực cùng cặp (`SHARE_EXISTS`, trả hàng đang có để sửa);
  - xem trước-only chỉ khi định dạng xem trước được.

  Chia sẻ thư mục: liệt kê tài liệu `READY` hiện có, bỏ qua mục không đủ điều kiện và báo kết quả từng mục (`DOCUMENT-054`). Outbox `m04.document.shared` gộp theo lớp + lần thao tác.

- **Đổi phiên bản đang chia sẻ cho một lớp** (`DOCUMENT-039`): bước xem trước liệt kê các vị trí đang dùng phiên bản cũ trong lớp đó (buổi, bản nhật ký chưa đăng lại). Giáo viên chọn vị trí nào chuyển sang phiên bản mới và có thu hồi chia sẻ cũ không (`DOCUMENT-040` cho phép cùng lúc nhiều phiên bản). Không đụng lớp khác và bản nhật ký đã đăng.
- **Thu hồi** (`DOCUMENT-044`): `revokedAt` + lý do. Mọi đường đọc qua chia sẻ đó (tab Tài liệu, buổi, nhật ký) bị chặn ngay. Không xóa object, không đụng lớp khác. Hiện cảnh báo grant khác còn hiệu lực (M05). Chia sẻ lại tạo hàng mới, không tự gắn lại buổi đã gỡ (`DOCUMENT-046`).
- **Gắn vào buổi** (`DOCUMENT-041/042/043`):
  - chọn tài liệu từ kho hoặc tải lên rồi gắn;
  - nếu phiên bản chưa có chia sẻ cho lớp của buổi: buổi nháp cho gắn và ghi chờ; buổi đã công bố thì hỏi xác nhận và tạo chia sẻ trong cùng transaction;
  - gỡ chỉ đặt `removedAt`, không thu hồi chia sẻ.
- **Quyền học viên** (một hàm duy nhất, dùng chung cho service và projection SQL):

  | Trạng thái membership (tại hiện tại)          | Đọc được                                                                                                      |
  | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
  | `ACTIVE`, `PAUSED`                            | Mọi chia sẻ `ACTIVE` của lớp, kể cả chia sẻ tạo trước ngày vào lớp (`DOCUMENT-047/048`)                       |
  | `TRANSFERRED`, `WITHDRAWN`                    | Không (`DOCUMENT-049`)                                                                                        |
  | `COMPLETED` + `MATERIALS_AND_RESULTS`         | Chỉ mục trong `CompletionMaterial` của lần kết thúc tương ứng, trừ chia sẻ đã thu hồi sau đó (`DOCUMENT-050`) |
  | `COMPLETED` + `RESULTS_ONLY`                  | Không                                                                                                         |
  | Workspace `LOCKED`/`ARCHIVED`, tài khoản khóa | Không (`DOCUMENT-051`)                                                                                        |

  Học viên mở tài liệu gắn buổi chỉ khi buổi đã công bố (không nháp, không bị hủy) **và** chia sẻ còn hiệu lực.

### 8.10 Nhật ký: soạn và tự lưu (`JOURNAL-005–034`, `JOURNAL-064`)

- **Tạo:** giáo viên chủ động tạo từ buổi (không sinh hàng loạt, `JOURNAL-005`), trống hoặc từ mẫu hoặc sao chép từ buổi khác. Buổi `DRAFT`/`SCHEDULED`/`COMPLETED` đều cho tạo; buổi `CANCELLED` không cho tạo. Mã `NK` theo lớp, không tái dùng.
- **Tự lưu:** client gửi `PUT draft` sau 3 giây ngừng gõ, kèm `expectedVersion` của bản nháp. Lệch thì `409 JOURNAL_DRAFT_STALE` kèm thời điểm sửa của bản trên server; UI cho "Tải bản mới" hoặc "Lưu bản của tôi thành nháp mới" (ghi đè có xác nhận). Không lưu nội dung lâu dài ở `localStorage` (`JOURNAL-030`); chỉ giữ trong bộ nhớ trang để báo khi rời trang chưa lưu (`JOURNAL-031`).
- **Kiểm tra nội dung (server, mỗi lần lưu):**
  - JSON đúng schema `m04-journal.ts`. Node cho phép: `doc`, `paragraph`, `heading` (2–4), `bulletList`, `orderedList`, `listItem`, `blockquote`, `horizontalRule`, `table`/`tableRow`/`tableHeader`/`tableCell`, `image` (chỉ `assetId` của `JournalImage` thuộc nhật ký), `hardBreak`, `text`. Mark cho phép: `bold`, `italic`, `underline`, `strike`, `link` (chỉ `https:`/`mailto:`, `rel=noopener noreferrer`, `target=_blank`), `textStyle.color` và `highlight.color` thuộc bảng màu design system, `textStyle.fontSize` trong tập cỡ cho phép (`JOURNAL-011`).
  - Node/thuộc tính lạ thì bị **bỏ** khi lưu nháp (dán từ Word/web) và ghi cảnh báo "Đã bỏ định dạng không hỗ trợ". Khi đăng, nội dung phải sạch tuyệt đối.
  - Giới hạn theo S15-A/C tính trên văn bản đã trích (`searchText`). JSON tối đa 1 MB.
- **Dán từ Word/web** (`JOURNAL-012`): Tiptap chuyển HTML dán vào thành node theo schema; script/style/thuộc tính `on*` không có node tương ứng nên bị loại. Ảnh dán từ URL ngoài **không** tự tải: hiện ô "Ảnh từ trang ngoài — tải lên để giữ lại" (không fetch phía server). Ảnh dán dạng tệp/clipboard đi qua pipeline `JOURNAL_IMAGE`.
- **Từ vựng/ngữ pháp:** bảng có cấu trúc (chữ Hán bắt buộc, Pinyin, nghĩa, từ loại, ví dụ…); audio từ vựng là phiên bản tài liệu kho (`VOCAB_AUDIO`). Không tự sinh Pinyin/dịch.
- **Ghi chú riêng:** form riêng, API riêng, bảng riêng; luôn có nhãn khóa "Chỉ bạn thấy".
- **Xem trước** (`JOURNAL-034`): render bằng chính renderer của học viên từ bản nháp, ở khung desktop/mobile. Đánh dấu mục sẽ không hiện cho học viên (tệp chưa chia sẻ, tệp chưa `READY`), không bao giờ có ghi chú riêng.

### 8.11 Đăng, hẹn giờ, sửa, thu hồi (`JOURNAL-006–008`, `035–045`, `AT-023`)

**Đăng** (một transaction, khóa `Journal FOR UPDATE`):

1. Điều kiện (lỗi trả `JOURNAL_NOT_PUBLISHABLE` với danh sách lý do):
   - workspace và lớp `ACTIVE`;
   - buổi `SCHEDULED`/`COMPLETED` (đã công bố, không hủy);
   - `dbNow ≥ lesson.startsAt` (`JOURNAL-006`; sớm hơn thì `JOURNAL_TOO_EARLY`, gợi ý hẹn giờ);
   - có tiêu đề và ít nhất một nội dung hoặc tài nguyên;
   - mọi ảnh/đính kèm `READY` (`OBJECT_NOT_READY`).
2. Tính tập phiên bản đính kèm chưa có chia sẻ cho lớp. Client phải gửi `confirmShareVersionIds` **đúng bằng** tập đó, nếu không thì `409 SHARES_CONFIRMATION_REQUIRED` kèm danh sách để hiện hộp xác nhận (`JOURNAL-021`, `DOCUMENT-042`). Tạo các chia sẻ đó và gán `shareId` cho đính kèm.
3. Chốt bản nháp: `publishedAt`, `publishedById`. `publishedRevisionId = draftRevisionId`, `draftRevisionId = null`, `status = PUBLISHED`, `everPublished = true`, `version + 1`.
4. Outbox `m04.journal.published` (payload: ID, `notify` theo lựa chọn của giáo viên), audit.

- **Hẹn giờ** (`JOURNAL-036`): `scheduledPublishAt ≥ max(now, lesson.startsAt)`. Lúc hẹn, phải xác nhận trước các chia sẻ sẽ tạo (lưu `confirmShareVersionIds` trên nhật ký). Job mỗi phút đăng theo đúng luồng trên với ngữ cảnh `SYSTEM` gắn workspace. Thất bại (buổi bị hủy/đổi giờ muộn hơn, tệp bị xóa, lớp kết thúc, tập chia sẻ đã khác) → giữ nháp, xóa hẹn, thông báo web cho giáo viên kèm lý do. Workspace bị khóa: tạm dừng, không đăng (`JOURNAL-054`).
- **Sửa bản đã đăng** (`JOURNAL-037`): lần sửa đầu tạo bản nháp mới sao chép từ bản đăng. Học viên vẫn đọc bản đăng cũ tới khi đăng lại. Đăng lại có ô "Thông báo cho học viên" (mặc định tắt cho sửa nhỏ, Q09) và ô ghi chú thay đổi.
- **Lịch sử** (`JOURNAL-038/039`): danh sách mọi bản đã đăng (giờ, người, ghi chú). "Khôi phục thành nháp" sao chép một bản cũ thành nháp mới. Khi đăng, kiểm tra lại quyền/tệp như bình thường; không tự khôi phục chia sẻ đã thu hồi.
- **Thu hồi** (`JOURNAL-040`): bắt buộc lý do và xác nhận, `status = UNPUBLISHED`, học viên không đọc được, giữ lịch sử, **không** thu hồi chia sẻ tài liệu. Luôn thông báo web cho học viên (`JOURNAL-058`).
- **Đăng lại** (`JOURNAL-041`): như đăng, tạo lần công bố mới.
- **Xóa** (`JOURNAL-042`): chỉ khi `everPublished = false`. Ảnh nhật ký thành `ORPHANED`.

### 8.12 Nhật ký và vòng đời buổi/lớp (lesson hooks, completion)

- Hook `m04.journal` với `LessonChange`:
  - `rescheduled`: không đổi nội dung, không tự đăng lại (`JOURNAL-043`). Nếu đang hẹn giờ mà giờ hẹn < `startsAt` mới thì hủy hẹn và báo giáo viên.
  - `cancelled`: nhật ký `PUBLISHED` → `UNPUBLISHED` (`LESSON_CANCELLED`), hủy hẹn. Chia sẻ tài liệu giữ nguyên (`JOURNAL-044`).
  - `restored`: **không** tự đăng lại. Giáo viên thấy nút "Đăng lại" (`JOURNAL-044`).
- Hook `m04.lesson-documents`: không đổi gì khi đổi lịch hoặc hủy; tài liệu buổi bị ẩn với học viên khi buổi hủy vì projection lọc theo trạng thái buổi.
- `deleteDraftLesson` (M03) phải coi nhật ký và `LessonDocument` chưa gỡ là phụ thuộc (`LESSON_HAS_DEPENDENTS`). Đây là yêu cầu sửa nền M03 (mục 19, F-06).
- **Buổi bù** (`JOURNAL-045`): nhật ký riêng. Nút "Sao chép từ buổi gốc" chép nội dung lớp + đính kèm hợp lệ thành nháp; không chép ghi chú riêng hay chia sẻ.
- **Sao chép sang buổi khác** (`JOURNAL-047`): cùng workspace, thành nháp; chép nội dung + tham chiếu phiên bản còn hợp lệ; ảnh nhật ký được sao chép object (tính quota). Không chép ghi chú riêng, chia sẻ, điểm danh.
- **Mẫu** (`JOURNAL-046`): lưu từ nhật ký (chỉ nội dung lớp) hoặc tạo mới; ≤50.
- **Completion effect `m04.materials.documents` và `m04.materials.journals`** (chạy trong transaction kết thúc lớp M02):
  - chế độ `MATERIALS_AND_RESULTS`: ghi `CompletionMaterial` cho mọi chia sẻ `ACTIVE` của lớp và mọi nhật ký `PUBLISHED` (bản đăng hiện tại);
  - hủy mọi hẹn đăng và chia sẻ hẹn bắt đầu tương lai;
  - preview kết thúc lớp hiện số tài liệu/nhật ký sẽ được giữ cho học viên xem lại.
- **Lớp đã kết thúc** (`JOURNAL-053`, `DOCUMENT-034`): không tạo chia sẻ/nhật ký mới. Sửa sai nhật ký đã đăng có lý do bắt buộc, chỉ được bớt hoặc sửa chữ, **không** thêm đính kèm mới. Bản sửa thay bản trong `CompletionMaterial`. Mở lại lớp: người được kích hoạt lại thành `ACTIVE` nên nhận nội dung mới theo quy tắc thường; người còn `COMPLETED` giữ bộ cũ.
- **Workspace `LOCKED`** (`DOCUMENT-051`, `JOURNAL-054`, AT-005): học viên không đọc kho/nhật ký/tệp; giáo viên chỉ đọc (Q12); mọi lệnh ghi M04 → `WORKSPACE_LOCKED`; job đăng hẹn và dọn bỏ qua workspace bị khóa.

## 9. Sơ đồ tuần tự chính

### SQ-M04-01 — Hai lượt tải lên sát quota

```mermaid
sequenceDiagram
  participant A as Tab A
  participant B as Tab B
  participant S as storage service
  participant DB as PostgreSQL
  A->>S: reserve 600 MB
  B->>S: reserve 600 MB
  S->>DB: UPDATE usage SET reserved += 600 WHERE ready+reserved+600 <= limit
  DB-->>S: 1 row (A)
  S->>DB: UPDATE … (B)
  DB-->>S: 0 row
  S-->>A: objectId + URL ký
  S-->>B: 413 QUOTA_EXCEEDED {used, reserved, remaining}
```

### SQ-M04-02 — Tải lên, xác minh, thành phiên bản hiện tại

```mermaid
sequenceDiagram
  participant UI
  participant API
  participant S3 as R2/RustFS
  participant W as worker
  participant DB
  UI->>API: POST /uploads (DOCUMENT_FILE, tên, byte, documentId?)
  API->>DB: dự trữ + MediaAsset PENDING + DocumentVersion
  API-->>UI: URL PUT (hoặc multipart)
  UI->>S3: PUT byte
  UI->>API: POST /uploads/{id}/complete
  API->>S3: HeadObject (độ dài)
  API->>DB: UPLOADED + outbox m04.object.uploaded
  W->>DB: claim UPLOADED→SCANNING
  W->>S3: GET luồng (SHA-256, chữ ký, cấu trúc)
  W->>S3: ghi bản r/, xóa bản o/
  W->>DB: READY, chốt dự trữ, currentVersionId, outbox m04.object.ready
  UI->>API: GET /uploads/{id} (poll) → READY
```

### SQ-M04-03 — Thu hồi chia sẻ khi học viên đang xem video

```mermaid
sequenceDiagram
  participant St as Học viên
  participant API as /api/m04/me/shares/{id}/file
  participant DB
  participant T as Giáo viên
  St->>API: GET Range: bytes=0-
  API->>DB: member_can_read_object → true
  API-->>St: 206 (stream)
  T->>DB: revoke share A (revokedAt)
  St->>API: GET Range: bytes=5000000- (tua)
  API->>DB: member_can_read_object → false
  API-->>St: 404
```

### SQ-M04-04 — Đăng nhật ký có tài liệu chưa chia sẻ

```mermaid
sequenceDiagram
  participant T as Giáo viên
  participant API
  participant DB
  T->>API: POST /journals/{id}/publish {expectedVersion}
  API->>DB: kiểm điều kiện; tập chưa chia sẻ = {V2 của TL007}
  API-->>T: 409 SHARES_CONFIRMATION_REQUIRED [TL007 V2]
  T->>API: POST publish {confirmShareVersionIds:[V2]}
  API->>DB: tạo DocumentShare(V2, lớp) + chốt bản + outbox (1 transaction)
  API-->>T: 200 PUBLISHED
```

### SQ-M04-05 — Hai tab cùng sửa nháp nhật ký

```mermaid
sequenceDiagram
  participant A as Tab A
  participant B as Tab B
  participant API
  A->>API: PUT draft (expectedVersion 7)
  API-->>A: 200 version 8
  B->>API: PUT draft (expectedVersion 7)
  API-->>B: 409 JOURNAL_DRAFT_STALE {updatedAt}
  B->>B: "Tải bản mới" hoặc "Ghi đè bằng bản của tôi" (xác nhận)
```

## 10. Authorization matrix M04

| Hành động                                          | Admin                                          | Teacher (owner)      | Student                            |
| -------------------------------------------------- | ---------------------------------------------- | -------------------- | ---------------------------------- |
| Tải lên/xử lý tệp kho, ảnh nhật ký                 | Không                                          | Có (quota)           | Không (M05 mở cho bài nộp)         |
| Xem/tải tệp                                        | Không mở nội dung (`STORAGE-051`, `ADMIN-024`) | Mọi tệp workspace    | Qua chia sẻ/nhật ký đọc được (8.9) |
| Thư mục, tài liệu, phiên bản, nhãn, ghi chú nội bộ | Không                                          | Có                   | Không                              |
| Chia sẻ, đổi phiên bản, thu hồi, gắn/gỡ buổi       | Không                                          | Có                   | Không                              |
| Thùng rác, khôi phục, xóa vĩnh viễn                | Không                                          | Có, xác nhận hậu quả | Không                              |
| Soạn/đăng/hẹn/thu hồi/xóa nhật ký, mẫu             | Không                                          | Có                   | Không                              |
| Ghi chú riêng nhật ký                              | Không                                          | Có                   | Không bao giờ                      |
| Đọc nhật ký                                        | Không                                          | Mọi bản              | Bản đăng đọc được (8.9, 8.12)      |
| Thống kê dung lượng, hàng đợi xử lý                | Có (tổng hợp)                                  | Workspace mình       | Không                              |
| Cấu hình giới hạn M04                              | Có, trong biên an toàn, lý do + audit          | Không                | Không                              |

Thứ tự kiểm tra: phiên/tài khoản → vai trò → workspace → ownership hoặc membership → trạng thái membership/lớp/buổi/chia sẻ và thời gian. Đối tượng ngoài phạm vi trả 404 (không lộ tồn tại).

## 11. Hợp đồng HTTP và lỗi

Theo quy ước M01–M03: route mỏng (parse Zod → actor → service → map), workspace suy từ phiên, `Idempotency-Key` cho lệnh tạo/đăng/chia sẻ/sao chép, `expectedVersion` cho lệnh sửa.

| Nhóm      | Route chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tải lên   | `POST /api/m04/uploads`<br>`GET /api/m04/uploads/{id}`<br>`POST …/{id}/parts`<br>`POST …/{id}/complete`<br>`DELETE …/{id}` (hủy)                                                                                                                                                                                                                                                                                                                                                                                                       |
| Thư mục   | `GET /api/m04/folders` (cây)<br>`POST /api/m04/folders`<br>`PATCH …/{id}` (tên/màu/mô tả/yêu thích)<br>`POST …/{id}/move`<br>`POST …/{id}/trash`                                                                                                                                                                                                                                                                                                                                                                                       |
| Tài liệu  | `GET /api/m04/documents?folderId&q&format&tag&classId&shared&from&to&sort&cursor`<br>`POST /api/m04/documents` (từ upload hoặc liên kết)<br>`GET …/{id}`<br>`PATCH …/{id}`<br>`PUT …/{id}/note`<br>`POST …/{id}/move`, `/copy`, `/trash`, `/restore`, `/purge`<br>`POST /api/m04/documents/bulk`<br>`GET …/{id}/usage` (nơi dùng)<br>`GET /api/m04/library/stats`<br>`GET /api/m04/trash`                                                                                                                                              |
| Phiên bản | `POST /api/m04/documents/{id}/versions`<br>`POST …/versions/{vid}/make-current`<br>`POST …/versions/{vid}/trash`<br>`GET /api/m04/versions/{vid}/file?disposition=inline\|attachment`                                                                                                                                                                                                                                                                                                                                                  |
| Chia sẻ   | `GET /api/m04/classes/{classId}/shares`<br>`POST /api/m04/shares` (nhiều lớp hoặc thư mục)<br>`PATCH /api/m04/shares/{id}`<br>`POST …/{id}/switch-version/preview`, `…/switch-version`<br>`POST …/{id}/revoke`                                                                                                                                                                                                                                                                                                                         |
| Buổi      | `GET /api/m04/lessons/{lessonId}/documents`<br>`POST …/documents` (gắn)<br>`DELETE …/documents/{lessonDocumentId}` (gỡ)                                                                                                                                                                                                                                                                                                                                                                                                                |
| Nhật ký   | `GET /api/m04/journals?classId&courseId&status&from&to&q&objective&cursor`<br>`GET /api/m04/classes/{classId}/journals/stats`<br>`POST /api/m04/lessons/{lessonId}/journal` (trống/mẫu/sao chép)<br>`GET /api/m04/journals/{id}`<br>`PUT …/{id}/draft`<br>`PUT …/{id}/private-note`<br>`POST …/{id}/publish`, `/schedule`, `/unschedule`, `/unpublish`, `/republish`<br>`GET …/{id}/revisions`<br>`POST …/{id}/revisions/{rid}/restore`<br>`POST …/{id}/copy`<br>`DELETE …/{id}`<br>`GET/POST/PATCH/DELETE /api/m04/journal-templates` |
| Học viên  | `GET /api/m04/me/documents?membershipId&q&format&lessonId`<br>`GET /api/m04/me/shares/{shareId}/file`<br>`GET /api/m04/me/journals?membershipId&q&from&to`<br>`GET /api/m04/me/journals/{id}`<br>`GET /api/m04/me/journals/{id}/images/{imageId}`<br>`GET /api/m04/me/journals/{id}/attachments/{attachmentId}/file`                                                                                                                                                                                                                   |
| Admin     | `GET /api/m04/admin/storage` (theo workspace/nhóm, hàng đợi xử lý, lỗi, lệch đối soát)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**Mã lỗi mới** (envelope M01; có văn bản `err_*` ba locale):

- Tệp và tải lên: `FILE_TYPE_BLOCKED`, `FILE_TYPE_NOT_ALLOWED`, `FILE_TOO_LARGE` (chi tiết: trần đang áp dụng), `QUOTA_EXCEEDED`, `UPLOAD_EXPIRED`, `UPLOAD_MISMATCH`, `TYPE_MISMATCH`, `MACRO_NOT_ALLOWED`, `IMAGE_TOO_LARGE`, `PROCESSING_FAILED`, `OBJECT_NOT_READY`, `EXTERNAL_URL_INVALID`.
- Kho tài liệu: `FOLDER_CYCLE`, `FOLDER_DEPTH_EXCEEDED`, `FOLDER_NOT_EMPTY`, `ROOT_IMMUTABLE`, `NAME_CONFLICT`, `LIBRARY_LIMIT_REACHED`, `VERSION_IN_USE`, `DOCUMENT_IN_USE` (chi tiết: nơi dùng).
- Chia sẻ: `SHARE_EXISTS`, `SHARE_NOT_ALLOWED`, `PREVIEW_UNSUPPORTED`, `SHARES_CONFIRMATION_REQUIRED`.
- Nhật ký: `JOURNAL_EXISTS`, `JOURNAL_NOT_PUBLISHABLE` (chi tiết: danh sách lý do), `JOURNAL_TOO_EARLY`, `JOURNAL_CONTENT_INVALID`, `JOURNAL_LIMIT`, `JOURNAL_DRAFT_STALE`, `JOURNAL_ALREADY_PUBLISHED`, `TEMPLATE_LIMIT_REACHED`.

`err_INVALID_SIZE` hiện viết riêng cho ảnh 5 MB; giữ cho ảnh M01/M02. Tệp M04 dùng `FILE_TOO_LARGE` có giá trị trần.

## 12. UI và user flow

Mọi màn có `vi`, `en`, `zh-CN`; Sáng/Tối/Theo thiết bị; mobile 390 px/desktop; đủ trạng thái tải/rỗng/lỗi; mỗi `page.tsx` export metadata tiêu đề đã dịch. Trang chi tiết theo [mẫu trang chi tiết lớp](../08-frontend/README.md) (hero, Tổng quan "việc cần làm", tab một mục đích, Cài đặt chia mục). Dùng component sẵn có: `PageHeader`, `SectionTabs variant="pills"`, `DataPanel`/`EmptyState`, `FilterBar`, `ActionDialog`, `StatusBadge`, `UsageMeter`, `MascotNotice`. Thao tác tại chỗ, nút mang tên hành động, hộp thoại nguy hiểm ghi rõ hậu quả.

### 12.1 Thành phần dùng chung mới (nền)

- **`FileUploader` + khay tải lên:** kéo thả hoặc chọn nhiều tệp (≤20/lần, 3 tệp chạy cùng lúc). Khay nổi góc dưới phải (mobile: thanh dưới cùng) liệt kê từng tệp:
  - tên, thanh tiến độ, trạng thái bằng chữ (Đang tải lên / Đang kiểm tra / Sẵn sàng / Bị từ chối: lý do dễ hiểu);
  - nút Hủy / Thử lại.

  Khay giữ khi chuyển trang trong cổng giáo viên. Cảnh báo khi đóng tab lúc còn tệp đang tải.

- **`FilePreview`** (dialog toàn màn hình trên mobile): ảnh, PDF (iframe trình xem của trình duyệt), TXT, audio/video (thẻ HTML5, tua được), YouTube/Drive nhúng; Word/Excel/PowerPoint/CSV được giao diện tự đọc và vẽ lại (bản xem nhanh, không thêm dependency). Định dạng không xem được hoặc tệp quá lớn thì hiện thẻ "Tải xuống để mở".
- **`RichTextEditor`** (Tiptap) với thanh công cụ gọn:
  - kiểu đoạn, đậm/nghiêng/gạch chân/gạch ngang, màu chữ/nền từ bảng màu;
  - danh sách, bảng, trích dẫn, đường phân cách, liên kết, chèn ảnh;
  - font hiển thị tốt chữ Hán và Pinyin có dấu.

  **`RichTextView`** render JSON → React, dùng cho học viên, xem trước và in.

- **`QuotaMeter`**: thanh dùng/đang giữ/còn lại (`STORAGE-043`), banner 80/90/100% có nút "Xem tệp lớn nhất".

### 12.2 Giáo viên — Kho tài liệu (menu **Tài liệu**, `/giaovien/tai-lieu`)

- **Đầu trang:** tiêu đề, `QuotaMeter` thu gọn. Nút chính **Tải lên**; menu thêm: Thêm liên kết, Thư mục mới.
- **Bố cục desktop:** cột trái cây thư mục (có nền, thu gọn được, mục Yêu thích và Thùng rác ở dưới); vùng phải gồm breadcrumb + `FilterBar` (tìm, định dạng, nhãn, lớp đang chia sẻ, trạng thái chia sẻ, thời gian, sắp xếp) + chuyển Danh sách/Lưới. Mobile: cây thư mục trong sheet, mặc định danh sách.
- **Mỗi dòng:** biểu tượng định dạng, tên + mã TL, phiên bản hiện tại, dung lượng, số lớp đang chia sẻ (chip), cập nhật lúc, trạng thái (Đang xử lý / Lỗi / Sẵn sàng). Menu "⋯" một chỗ: Xem trước, Chia sẻ, Phiên bản mới, Đổi tên, Di chuyển, Sao chép, Vào thùng rác.
- **Thao tác:** kéo thả tệp vào vùng/thư mục để tải lên; kéo dòng vào thư mục để di chuyển (có hộp xác nhận khi di chuyển nhiều). Chọn nhiều thì hiện thanh hành động hàng loạt: Di chuyển, Gắn nhãn, Yêu thích, Chia sẻ, Vào thùng rác, Tải xuống (từng tệp). Kết quả báo theo từng mục.
- **Trùng tên:** hộp thoại ba nút "Tạo phiên bản mới của …", "Lưu thành tên khác", "Bỏ qua tệp này". Có ô "Áp dụng cho các tệp trùng còn lại".
- **Trang chi tiết tài liệu** (`/giaovien/tai-lieu/[documentId]`):
  - hero: tên, mã, định dạng, phiên bản hiện tại, trạng thái, thư mục cha; nút chính theo tình huống (**Chia sẻ** khi chưa chia sẻ, **Cập nhật cho lớp** khi có phiên bản mới mà lớp còn dùng bản cũ);
  - tab **Tổng quan**: xem trước, "việc cần làm" (chưa chia sẻ; lớp X đang dùng V1 trong khi đã có V2; tệp lỗi cần tải lại), số liệu;
  - tab **Phiên bản**: dòng thời gian V1…Vn, ghi chú thay đổi, đặt làm hiện tại, bỏ phiên bản;
  - tab **Chia sẻ và nơi dùng**: theo lớp, cho biết phiên bản, thời hạn, cho tải; nơi dùng (buổi, nhật ký); nút Đổi phiên bản / Thu hồi;
  - tab **Cài đặt**: tên, mô tả, nhãn, ghi chú nội bộ (nhãn "Chỉ bạn thấy"), thư mục.
- **Hộp thoại Chia sẻ:**
  - chọn lớp (nhiều; lớp không `ACTIVE` mờ kèm lý do) và phiên bản (mặc định hiện tại);
  - tiêu đề/mô tả dành cho lớp (mặc định tên tài liệu);
  - Cho xem trước / Cho tải xuống; bắt đầu ngay hoặc hẹn; hết hạn tùy chọn;
  - dòng tóm tắt hậu quả ("32 học viên của 2 lớp sẽ thấy tài liệu này và nhận thông báo").
- **Thu hồi:** ghi rõ "Học viên lớp A sẽ không mở được tài liệu này ở tab Tài liệu, buổi B003 và nhật ký NK003. Lớp khác không bị ảnh hưởng". Lý do bắt buộc. Nút "Thu hồi chia sẻ".
- **Thùng rác:** danh sách + số ngày còn lại. Nút Khôi phục, Xóa vĩnh viễn (hậu quả: không khôi phục được, giải phóng X MB).

### 12.3 Giáo viên — tab lớp và nhật ký

- **Tab Tài liệu của lớp:**
  - danh sách chia sẻ của lớp, nhóm "Dùng chung" và theo buổi;
  - nút **Thêm tài liệu** (chọn từ kho, hoặc tải lên rồi chia sẻ ngay vào thư mục chọn);
  - chip cảnh báo khi có phiên bản mới chưa cập nhật cho lớp;
  - thao tác tại chỗ: đổi phiên bản, sửa tiêu đề/thời hạn, gỡ khỏi buổi, thu hồi.
- **Tab Nhật ký của lớp:**
  - bảng buổi (mã buổi, ngày, trạng thái nhật ký Chưa có / Nháp / Đã hẹn / Đã đăng / Đã thu hồi, mục tiêu đạt);
  - thống kê có/chưa nhật ký, nháp/đã đăng; lọc;
  - dòng chưa có nhật ký có nút **Viết nhật ký** (trống / từ mẫu / sao chép từ buổi khác).
- **Menu Nhật ký** (`/giaovien/nhat-ky`, Q08): cùng bảng cho mọi lớp, thêm lọc lớp/khóa và mục "Việc cần làm" (buổi đã dạy chưa có nhật ký, nháp chưa đăng, hẹn đăng lỗi).
- **Trang soạn nhật ký** (`/giaovien/nhat-ky/[journalId]`):
  - **Thanh trên cố định:** buổi (mã, ngày giờ, lớp), trạng thái, chỉ báo tự lưu ("Đang lưu…", "Đã lưu 10:42", "Lỗi lưu — Thử lại"). Nút **Xem trước**; nút chính **Đăng** (hoặc **Hẹn giờ đăng** khi chưa tới giờ buổi); menu ⋯: Lưu làm mẫu, Sao chép sang buổi khác, In, Lịch sử, Thu hồi, Xóa.
  - **Thân trang chia mục bằng tab pills:**
    1. Nội dung lớp: tiêu đề, tóm tắt, mục tiêu, nội dung chính (editor), trọng tâm, ôn tập — mặc định chỉ hiện tiêu đề và nội dung chính, các mục còn lại thêm bằng nút "+ Thêm mục" (Q14);
    2. Từ vựng (bảng nhập nhanh, thêm dòng bằng Enter, audio từ kho);
    3. Ngữ pháp;
    4. Tài liệu: chính là **Tài liệu buổi** của buổi này (Q13) — chọn từ kho, tải lên, thêm liên kết; không còn danh sách đính kèm riêng của nhật ký;
    5. Bài tập ("Sắp có — M05");
    6. **Ghi chú riêng** (khung nền khác màu, biểu tượng khóa, "Học viên không bao giờ thấy phần này", có đánh giá mục tiêu 4 mức).
  - **Hộp thoại Đăng:** liệt kê tài liệu sẽ được chia sẻ cho lớp, ô "Thông báo cho học viên", ô ghi chú thay đổi (khi đăng lại). Nút "Đăng nhật ký".
  - Rời trang khi có thay đổi chưa lưu: hộp thoại Lưu / Ở lại / Bỏ thay đổi.
- **Lịch dạy (M03):** thẻ buổi thêm hai thao tác nhanh "Nhật ký" và "Tài liệu buổi".

### 12.4 Học viên

- **Menu Tài liệu** (`/hocvien/tai-lieu`, Q08): tài liệu của mọi lớp đọc được, lọc theo lớp/định dạng, tìm. Mỗi dòng: tiêu đề chia sẻ, lớp, buổi (nếu có), định dạng, dung lượng; nút Xem / Tải xuống (khi được phép). Không có cây thư mục, lịch sử nội bộ hay lớp khác (`DOCUMENT-060`).
- **Lớp của tôi › chi tiết lớp** thêm tab **Tài liệu** và **Nhật ký**:
  - Nhật ký hiển thị dòng thời gian theo buổi: ngày, tiêu đề, tóm tắt; mở ra xem đầy đủ nội dung, từ vựng (Hán/Pinyin/nghĩa/audio), ngữ pháp, tài liệu;
  - có tìm kiếm (cả chữ Hán/Pinyin) và lọc ngày;
  - không có nháp, ghi chú riêng hay thông tin giáo viên nội bộ (`JOURNAL-062`).
- `PAUSED`: vẫn xem tài liệu/nhật ký. `COMPLETED`: banner "Lớp đã kết thúc — bạn xem lại tài liệu được giữ lúc kết thúc" hoặc "Chỉ xem kết quả".
- In nhật ký: nút In dùng giao diện in riêng (`JOURNAL-063`), không in URL ký hay link họp.

### 12.5 Admin

Trang **Lưu trữ** hiện có thêm: dung lượng theo workspace và nhóm (media/tài liệu/nhật ký), số tệp đang xử lý/lỗi, lệch đối soát gần nhất, trạng thái "Máy quét: Không triển khai (quyết định 10/12/2026)". Không tên tệp, không mở nội dung (`STORAGE-051/052`).

### 12.6 Thông báo (theo N22)

| Sự kiện                                        | Web                          | Email   |
| ---------------------------------------------- | ---------------------------- | ------- |
| Chia sẻ tài liệu (gộp theo lớp + lần thao tác) | Học viên đọc được            | Không   |
| Đăng nhật ký / đăng lại có chọn thông báo      | Học viên đọc được            | Không   |
| Thu hồi nhật ký                                | Học viên đọc được (bắt buộc) | Không   |
| Tệp bị từ chối / xử lý lỗi                     | Người tải lên                | Không   |
| Hẹn đăng nhật ký thất bại                      | Giáo viên                    | Không   |
| Quota 80/90/100%                               | Giáo viên                    | 90/100% |

Thông báo dẫn tới trang trong QLLH và kiểm tra lại quyền khi mở (`NOTIFY-005`). Không chứa tên tệp nội bộ, ghi chú hay URL ký.

## 13. Bảo mật và riêng tư

- **Không máy quét** (M04-D03). Rủi ro chấp nhận: tệp hợp lệ về định dạng nhưng chứa nội dung độc hại (ví dụ PDF có mã khai thác trình đọc) có thể tới máy học viên. Office đời cũ DOC/XLS/PPT bị chặn (Q11) vì không kiểm được macro. Giảm thiểu:
  - allowlist chặt; chữ ký + cấu trúc; chặn macro OOXML;
  - ảnh xử lý lại;
  - Office xem nhanh bằng bộ đọc của giao diện (không chạy macro); tải xuống vẫn kèm cảnh báo "Mở bằng phần mềm đã cập nhật";
  - phục vụ với `nosniff` + `CSP sandbox`;
  - `scanResult` ghi lại để quét bù khi có máy quét.
- **Tệp riêng tư:** không bucket public, không URL ký trong JSON, URL ký (tải xuống tệp lớn) chỉ 60 giây và không log; không cache CDN dùng chung (`STORAGE-034`).
- **Nội dung nhật ký:** chỉ JSON theo schema; renderer React escape; liên kết `https:`/`mailto:`; ảnh chỉ từ đối tượng của nhật ký. Test XSS dán vào: `<script>`, `onerror`, `javascript:` URL, SVG, `style` (AT-023, AT-036).
- **Ghi chú riêng** (`DocumentPrivateNote`, `JournalPrivateNote`) ở bảng riêng, policy teacher-only, không bao giờ join vào DTO học viên; test DTO học viên bằng whitelist khóa.
- **Học viên không đọc bảng kho**, chỉ projection (M04-D08). Đối tượng ngoài phạm vi trả 404. Học viên Y gọi ID chia sẻ/nhật ký/ảnh của lớp khác nhận 404 và không lộ metadata (AT-004).
- **Audit** (`STORAGE-055`, `DOCUMENT-062`, `JOURNAL-065`): tải lên/hoàn tất/từ chối, chia sẻ/đổi phiên bản/thu hồi, phiên bản, vào thùng rác/khôi phục/xóa vĩnh viễn, tạo/đăng/hẹn/thu hồi/khôi phục/xóa nhật ký, thay đổi quota. Không ghi URL ký, token, nội dung ghi chú riêng, toàn văn nhật ký.
- **Bảo vệ trẻ em** (AT-035): M04 không thêm dữ liệu cá nhân mới của học viên. Ảnh trong kho đã bỏ GPS/EXIF. Dữ liệu thật vẫn bị chặn bởi `REAL_DATA_ENABLED`.

## 14. Jobs và observability

| Job                  | Lịch                                 | Dedupe/idempotency          | Kết quả                                                                                                        |
| -------------------- | ------------------------------------ | --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `m04-object-process` | outbox `m04.object.uploaded`         | claim `UPLOADED → SCANNING` | Xác minh, xử lý ảnh, `READY`/`REJECTED`/`FAILED`; retry ≤5, backoff                                            |
| `m04-sweep`          | mỗi phút                             | theo ID                     | Dự trữ hết hạn → hủy multipart + giải phóng; đăng nhật ký hẹn giờ; `FAILED` tới lượt thử lại                   |
| `m04-daily`          | hằng ngày (cùng múi giờ `m03-daily`) | theo workspace + ngày       | Dọn `ORPHANED` > 7 ngày, xóa vĩnh viễn thùng rác > 30 ngày, đối soát byte + liệt kê object, ảnh nhật ký mồ côi |
| Thông báo M04        | outbox                               | `event + recipient + kind`  | Gộp chia sẻ theo lớp/lần thao tác; recheck quyền lúc gửi                                                       |

Metrics không PII: số tải lên theo kết quả và mã từ chối, thời gian xử lý, hàng đợi `UPLOADED/SCANNING/FAILED`, byte theo nhóm, lệch đối soát, số yêu cầu tệp và tỷ lệ 404/416, lỗi đăng hẹn giờ. Log có `requestId`, không có key/URL ký.

## 15. Kế hoạch kiểm thử

### 15.1 Nghiệm thu SRS

| Mã               | Bằng chứng cần có                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AT-019           | Đổi đuôi EXE thành PDF → `TYPE_MISMATCH`; MIME khai báo giả → bị từ chối; quá byte theo định dạng (GIF > 10 MB, MP4 > 200 MB) → `FILE_TOO_LARGE` ngay lúc xin URL; byte thực khác khai báo → `UPLOAD_MISMATCH`; DOCX có `vbaProject.bin` → `MACRO_NOT_ALLOWED`; không dùng được trước `READY`; hai lượt tải lên sát quota → chỉ một qua; giới hạn thấp nhất đúng (ảnh nhật ký 20 MB) |
| AT-020           | Thu hồi chia sẻ → yêu cầu kế tiếp (kể cả Range) 404; Range trả 206 đúng; URL ký tải xuống hết hạn sau 60 giây; object thiếu → đối soát cảnh báo, hàng `FAILED`; multipart bỏ dở → dọn sau hạn, dự trữ được giải phóng đúng một lần; manifest backup đếm object/byte khớp DB                                                                                                          |
| AT-021           | Di chuyển thư mục vào con → `FOLDER_CYCLE`; xóa thư mục không rỗng → `FOLDER_NOT_EMPTY`; tải lên trùng tên → hỏi tạo phiên bản; V2 bị từ chối → V1 vẫn là hiện tại và dùng được; sao chép khi hết quota → `QUOTA_EXCEEDED`, quota không đổi                                                                                                                                          |
| AT-022           | V1 chia sẻ cho A và B, V2 cho C: chia sẻ giữ đúng phiên bản; di chuyển tài liệu không đổi quyền; gỡ khỏi buổi A không thu hồi; thu hồi A không ảnh hưởng B/C; khôi phục từ thùng rác không tự chia sẻ lại                                                                                                                                                                            |
| AT-023           | Nháp có ghi chú riêng → học viên không thấy (API + DTO whitelist); dán `<img onerror>`/`javascript:` → bị loại; tệp chưa chia sẻ → hỏi xác nhận; tệp chưa `READY` → chặn đăng; sửa bản đăng → học viên vẫn thấy bản cũ; hủy buổi → nhật ký ẩn; khôi phục buổi → không tự đăng lại                                                                                                    |
| AT-004 (M04)     | Học viên lớp khác gọi ID chia sẻ/nhật ký/ảnh/phiên bản → 404, không metadata; giáo viên B gọi tài liệu/nhật ký của A → 404                                                                                                                                                                                                                                                           |
| AT-005 (M04)     | Workspace khóa: học viên không đọc tài liệu/nhật ký/tệp; mọi lệnh ghi M04 → `WORKSPACE_LOCKED`; job hẹn đăng và dọn bỏ qua                                                                                                                                                                                                                                                           |
| AT-035/036 (M04) | Ảnh trong kho không còn EXIF/GPS; nội dung nhật ký chỉ render từ JSON; không `dangerouslySetInnerHTML` trong `features/m04`; CSV/tên tệp được escape                                                                                                                                                                                                                                 |

### 15.2 Race và failure bắt buộc (integration với PostgreSQL thật)

1. Hai dự trữ đồng thời sát quota: chỉ một thành công; tổng `reserved` đúng.
2. Hoàn tất tải lên gọi hai lần: một lần chuyển trạng thái, một outbox.
3. Hai worker claim cùng đối tượng: chỉ một xử lý.
4. Dự trữ hết hạn đúng lúc worker chốt: giải phóng **hoặc** chốt, không cả hai (UPDATE theo trạng thái).
5. Hai lệnh di chuyển thư mục chéo nhau (A vào B, B vào A) đồng thời: một thành công, một `FOLDER_CYCLE`.
6. Hai lệnh tạo chia sẻ cùng (phiên bản, lớp): một hàng hiệu lực.
7. Đăng nhật ký đồng thời với hủy buổi: hoặc đăng rồi bị ẩn, hoặc đăng bị từ chối; không có bản đăng hiệu lực cho buổi hủy.
8. Hai tab lưu nháp: một `JOURNAL_DRAFT_STALE`.
9. Thu hồi chia sẻ đồng thời với đăng nhật ký dùng chia sẻ đó: không bản đăng nào trỏ tới chia sẻ đã thu hồi mà học viên còn đọc được.
10. Kết thúc lớp đồng thời với đăng hẹn giờ: không có nhật ký đăng sau thời điểm kết thúc nằm ngoài `CompletionMaterial`.
11. Xóa vĩnh viễn khi S3 lỗi: quota giữ nguyên, thử lại thành công thì trừ đúng một lần.

### 15.3 Kim tự tháp test

- **Unit:** bảng chữ ký/cấu trúc, giới hạn thấp nhất, chuẩn hóa tên, schema nội dung nhật ký + bộ ca XSS, renderer, công thức quyền học viên (dùng chung với SQL), tính ngưỡng quota.
- **Integration:** service + RLS + projection với PostgreSQL và RustFS thật; mục 15.2.
- **E2E** (Playwright): tải lên nhiều tệp (có multipart), trùng tên, chia sẻ/thu hồi, soạn → xem trước → đăng nhật ký, học viên xem/tua video, workspace khóa; axe WCAG 2.1 AA, 390 px, ba locale, Sáng/Tối.

## 16. Backlog triển khai đề xuất

| Mã     | Hạng mục                | Nội dung                                                                                                                                                                                                                                                                                        |
| ------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M04-00 | Spike                   | Tiptap trên Next 16/React 19 (SSR tắt cho editor, kích thước bundle); multipart + CORS `ExposeHeaders: ETag` trên RustFS và R2; stream Range qua route handler; ClamAV thành profile tùy chọn trong `compose.yaml`, test chạy với `VIRUS_SCANNER=none`                                          |
| M04-01 | Nền                     | Schema + migration, `domain/m04*.ts`, `services/m04/shared` (context, errors, events, settings, codes, grants, projection), hàm SQL projection, fixture test, i18n dùng chung, khung UI (tab lớp, menu, trang trống có chỗ cắm), `FileUploader`, `FilePreview`, `RichTextEditor`/`RichTextView` |
| M04-02 | Pipeline lưu trữ        | Dự trữ/multipart/hoàn tất/xác minh/xử lý ảnh/phục vụ/Range/thùng rác/xóa/dọn/đối soát/quota + cảnh báo; chuyển ảnh lớp M02 sang `UploadReservation`; trang Lưu trữ Admin                                                                                                                        |
| M04-03 | Kho tài liệu            | Thư mục, tài liệu, phiên bản, liên kết ngoài, sao chép, nhãn/yêu thích/ghi chú, tìm/lọc/thống kê, hàng loạt, thùng rác; trang Tài liệu                                                                                                                                                          |
| M04-04 | Chia sẻ và buổi         | Chia sẻ tệp/thư mục, đổi phiên bản, thu hồi, gắn/gỡ buổi; tab Tài liệu của lớp; phần học viên (menu Tài liệu, tab Tài liệu); completion effect phần tài liệu                                                                                                                                    |
| M04-05 | Nhật ký — soạn          | Tạo/tự lưu/ghi chú riêng/từ vựng/ngữ pháp/ảnh/đính kèm/xem trước/mẫu/sao chép; tab Nhật ký của lớp, menu Nhật ký                                                                                                                                                                                |
| M04-06 | Nhật ký — đăng          | Đăng/hẹn/sửa/thu hồi/đăng lại/lịch sử/khôi phục/xóa; lesson hooks; completion effect phần nhật ký; phần học viên; in                                                                                                                                                                            |
| M04-07 | Worker + thông báo      | `m04-object-process`, `m04-sweep`, `m04-daily`; thông báo web/email theo 12.6                                                                                                                                                                                                                   |
| M04-08 | Hardening và nghiệm thu | AT-019–023 + phần M04 của AT-004/005/035/036, race 15.2, E2E/a11y, cập nhật trạng thái triển khai                                                                                                                                                                                               |

## 17. Definition of Ready và Done

- **Ready:** thiết kế + ADR 0007 Accepted; Q01–Q12 có câu trả lời; spike M04-00 xong (đặc biệt Tiptap và multipart trên R2).
- **Done:**
  - mọi mã SRS trong phạm vi có service + API + UI + test, hoặc ghi "chưa làm, lý do";
  - không có đường đọc tệp/kho/nhật ký của học viên ngoài projection;
  - không có `READY` thiếu xác minh; không có HTML lưu trong DB;
  - `pnpm lint`, `typecheck`, `format:check`, `test`, `build`, `test:integration`, E2E/a11y PASS; ghi rõ test chưa chạy.

## 18. Quyết định của chủ dự án

Đã quyết (10/12/2026): giữ thứ tự SRS (học phí ở M06); **không dùng ClamAV** ở mọi môi trường (M04-D03).

Chủ dự án chấp nhận **toàn bộ** phương án ở cột "Quyết định" (10/12/2026). Câu hỏi học phí HP-Q01–Q12 ở [tài liệu học phí](hoc-phi-q14-quy-trinh.md) chưa được trả lời, giải quyết khi thiết kế M06.

| Mã  | Nội dung                                                                                                                       | Quyết định                                                                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q01 | Có đồng ý mở tải lên tài liệu (PDF, Office, audio, video) **không quét virus**, với các lớp kiểm tra ở 8.3 và rủi ro ở mục 13? | Đồng ý. Đây là quyết định mới thay cho điều kiện "phải có máy quét" của ADR 0005; ghi vào ADR 0007 và quy tắc lưu trữ.                                                                                                                                             |
| Q02 | Cách phục vụ tệp                                                                                                               | Qua máy chủ, kiểm quyền mỗi yêu cầu, hỗ trợ tua; riêng tải xuống > 20 MB dùng URL ký 60 giây (M04-D06). Phương án khác: URL ký 60 giây cho tất cả (nhẹ máy chủ, thu hồi trễ, tua video dài có thể lỗi).                                                            |
| Q03 | Thêm thư viện soạn thảo Tiptap (các gói `@tiptap/*` tối thiểu)                                                                 | Đồng ý; SRS `JOURNAL-009` cần editor giàu định dạng; lưu JSON nên đổi editor sau vẫn giữ dữ liệu.                                                                                                                                                                  |
| Q04 | Ảnh chèn trong nội dung nhật ký                                                                                                | Ảnh riêng của nhật ký, không vào kho, không phải chia sẻ (M04-D11). Phương án khác: ảnh là tài liệu kho, phải chia sẻ khi đăng.                                                                                                                                    |
| Q05 | Bài tập trong nhật ký và AT-024                                                                                                | Chuyển sang M05 (bài tập chưa tồn tại); mục "Bài tập" trong editor ghi "Sắp có".                                                                                                                                                                                   |
| Q06 | Ảnh tải lên kho                                                                                                                | Xử lý lại giữ định dạng, bỏ EXIF/GPS, kèm ảnh thu nhỏ; GIF giữ nguyên.                                                                                                                                                                                             |
| Q07 | Xem trước PDF                                                                                                                  | Trình xem PDF có sẵn của trình duyệt. Office ban đầu chỉ tải xuống; bổ sung 10/12/2026: Word/Excel/PowerPoint/CSV xem nhanh bằng bộ đọc của giao diện (ADR 0007).                                                                                                  |
| Q08 | Menu                                                                                                                           | Mở menu giáo viên **Tài liệu** và **Nhật ký** (đã có sẵn mục "Sắp có"), menu học viên **Tài liệu** (tổng hợp mọi lớp) + tab Tài liệu/Nhật ký trong chi tiết lớp.                                                                                                   |
| Q09 | Thông báo khi đăng lại sau khi sửa                                                                                             | Ô "Thông báo cho học viên": bật sẵn khi đăng lần đầu, tắt sẵn khi đăng lại; thu hồi luôn thông báo.                                                                                                                                                                |
| Q10 | In/PDF nhật ký                                                                                                                 | Dùng chức năng in của trình duyệt với giao diện in riêng (có "Lưu thành PDF"), không thêm thư viện PDF.                                                                                                                                                            |
| Q11 | Office đời cũ DOC/XLS/PPT (có thể chứa macro, không kiểm được khi không có máy quét)                                           | **Chặn** tải lên DOC/XLS/PPT, chỉ nhận DOCX/XLSX/PPTX (đã kiểm không có macro); giao diện gợi ý "Lưu lại bằng định dạng mới". Phương án khác: cho tải lên, chỉ cho tải xuống kèm cảnh báo. Đổi danh sách định dạng của quy tắc lưu trữ V1 nên cần chủ dự án duyệt. |
| Q12 | Workspace bị khóa                                                                                                              | Giáo viên vẫn xem/tải kho của mình (chỉ chặn ghi); học viên bị chặn hết.                                                                                                                                                                                           |

### 18.1 Quyết định bổ sung (10/12/2026)

Chủ dự án duyệt sau khi dùng thử form nhật ký: hai chỗ gắn tài liệu cho cùng một buổi gây rối, và form "Nội dung lớp" hiện quá nhiều ô.

| Mã  | Nội dung                                   | Quyết định                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q13 | Tài liệu của nhật ký và tài liệu của buổi  | **Gộp làm một danh sách: Tài liệu buổi (`LessonDocument`).** Tab "Tài liệu" của trình soạn nhật ký hiện và sửa chính danh sách đó (chọn từ kho, tải lên, thêm liên kết). Học viên thấy tài liệu ở chi tiết buổi, và bài nhật ký hiện lại đúng danh sách đó ở cuối bài. Hệ quả chấp nhận: tài liệu thêm từ nhật ký hiện cho học viên ngay khi buổi đã công bố, không chờ đăng nhật ký. Trình soạn không tạo `JournalAttachment` loại `DOCUMENT` mới; audio từ vựng (`VOCAB_AUDIO`) giữ nguyên. Đính kèm `DOCUMENT` đã có vẫn được đọc/hiển thị và giáo viên chỉ gỡ được (không thêm, không thay phiên bản). Không đổi schema. |
| Q14 | Form "Nội dung lớp" của trình soạn nhật ký | Mặc định chỉ hiện **Tiêu đề** và **Nội dung chính**. Tóm tắt, Mục tiêu, Trọng tâm, Ôn tập là mục tùy chọn, thêm bằng nút "+ Thêm mục"; mục đã có nội dung luôn hiện. Tab Từ vựng/Ngữ pháp/Tài liệu hiện số mục đã có. Dữ liệu và schema không đổi.                                                                                                                                                                                                                                                                                                                                                                           |

Phía học viên của Q13 (hiện Tài liệu buổi ở cuối bài nhật ký) làm sau khi thay đổi đang dở ở `student-journal-tab.tsx`/`member-documents.tsx` (nhóm tài liệu học viên theo buổi) vào `dev`, để tránh sửa đè.

## 19. Phát hiện lệch từ M01–M03 cần xử lý trong M04

- **F-01:** Dự trữ quota của ảnh lớp (M02) không có hạn, không được giải phóng khi tải lên bị treo; `cleanupOrphanMedia` không trả `reservedBytes`. M04-02 chuyển sang `UploadReservation`.
- **F-02:** Byte dung lượng chưa bao giờ được đối soát (`runM02UsageReconciliation` chỉ đếm khóa/lớp/học viên). M04-02 thêm đối soát byte.
- **F-03:** Mã quét/xác minh lặp giữa `m01/media.ts` và `m02/classrooms/media.ts`. M04 gom vào `m04/storage`; M01/M02 gọi lại.
- **F-04:** `MediaStatus` thiếu `FAILED`/`TRASHED`; trạng thái SRS ánh xạ ở 5.1.
- **F-05:** CORS bucket chỉ có PUT/GET/HEAD, không lộ `ETag` nên multipart không chạy được. Sửa `ensureBucket` + tài liệu R2.
- **F-06:** `deleteDraftLesson` chỉ coi buổi bù là phụ thuộc. Phải thêm nhật ký và `LessonDocument`.
- **F-07:** `CompletionMode` mới được lưu, chưa có tác dụng. M04 là nơi đầu tiên áp dụng (8.9, 8.12).
- **F-08:** `err_INVALID_SIZE` cố định "5 MB" cho ảnh. Tệp M04 dùng mã `FILE_TOO_LARGE` mới có giá trị.
- **F-09:** Hợp nhất `category`/`targetType` của thông báo là union đóng; `resolveTarget` và chuông thông báo cần thêm loại M04.
- **F-10:** Registry cấu hình Admin chỉ hiện 6 khóa M01 trên giao diện; khóa M02/M03 chỉ sửa qua API. M04 thêm mục "Lưu trữ và tài liệu" vào trang Cấu hình (chỉ khóa M04, trong biên an toàn).
- **F-11:** Ảnh lớp hiện chỉ giáo viên xem được (học viên không bao giờ nhận ảnh lớp). Ngoài phạm vi M04; ghi lại cho M07 (public) hoặc yêu cầu riêng.
- **F-12:** ADR 0005 và quy tắc lưu trữ mục 7 ghi "phải triển khai lại máy quét trước khi mở upload tài liệu". Đã cập nhật ngày 10/12/2026 (Q01 được duyệt): hai tài liệu này trỏ tới ADR 0007.

## 20. Truy xuất yêu cầu

| Nhóm SRS           | Mục thiết kế                    |
| ------------------ | ------------------------------- |
| `STORAGE-001–012`  | 3 (D02, D04), 5.1, 8.1          |
| `STORAGE-013–021`  | 8.1, 8.5, 5.5                   |
| `STORAGE-022–027`  | 3 (D03), 8.3                    |
| `STORAGE-028–037`  | 8.4, 8.8 (liên kết ngoài), 12.1 |
| `STORAGE-038–049`  | 7.1, 8.6, 8.7                   |
| `STORAGE-050–055`  | 2.2, 5.5, 12.5, 13, 14          |
| `DOCUMENT-001–031` | 5.2, 8.8                        |
| `DOCUMENT-032–051` | 3 (D07, D08, D12), 8.9          |
| `DOCUMENT-052–062` | 8.6, 8.8, 12.2, 12.6, 13        |
| `JOURNAL-001–034`  | 5.3, 8.10, 12.3                 |
| `JOURNAL-035–047`  | 8.11, 8.12                      |
| `JOURNAL-048–066`  | 5.3, 8.12, 12.3, 12.4, 12.6, 13 |
| AT-019–024         | 15.1 (AT-024 → M05, Q05)        |
