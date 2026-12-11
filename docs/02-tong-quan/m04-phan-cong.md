# M04 — Phân công và quy ước chung

Ngày 10/12/2026. Trạng thái: **Áp dụng** — [thiết kế chi tiết M04](m04-thiet-ke-chi-tiet.md) và [ADR 0007](../adr/0007-m04-storage-library-journal.md) đã được chủ dự án duyệt (Accepted 10/12/2026, chấp nhận toàn bộ Q01–Q12).

M04 do hai agent làm song song trên cùng một nền: **Claude** và **Codex**. Tài liệu này là **luật chung**: cả hai đọc trước khi code và giữ đúng trong suốt M04. Khi tài liệu này mâu thuẫn với thói quen riêng, tài liệu này thắng. Khi mâu thuẫn với thiết kế/ADR, thiết kế/ADR thắng.

Nguồn bắt buộc, theo thứ tự ưu tiên:

1. `AGENTS.md` (quy ước dự án) và [quy tắc lưu trữ V1](../01-phan-tich/quy-tac-luu-tru-v1.md).
2. [ADR 0007](../adr/0007-m04-storage-library-journal.md) và [thiết kế chi tiết M04](m04-thiet-ke-chi-tiet.md), gồm câu trả lời Q01–Q12 ở mục 18.
3. [ADR 0006](../adr/0006-m03-schedule-attendance.md), [thiết kế M03](m03-thiet-ke-chi-tiet.md) cho lesson hooks, eligibility, ngữ cảnh `MEMBER`; [thiết kế M02](m02-thiet-ke-chi-tiet.md) cho completion registry.
4. Tài liệu này. Quy ước code của [phân công M02 mục 5](m02-phan-cong.md#5-quy-ước-code-cả-hai-bên) và [phân công M03 mục 5](m03-phan-cong.md#5-quy-ước-code-bổ-sung-cho-m03) vẫn áp dụng, bổ sung ở mục 5 dưới đây.
5. Mã M03 làm mẫu phong cách. Màn hình làm mẫu UI: trang chi tiết lớp, trang Học viên (sau PR #38), Lịch dạy (sau PR #41/#42), trang tạo lớp 7 bước (PR #55).

## 1. Chia việc

**Nguyên tắc chia.**

- **Claude** làm phần có rủi ro bảo mật/dữ liệu cao và dùng chung: nền, pipeline lưu trữ (quota, xác minh tệp, phục vụ tệp), kho tài liệu và chia sẻ, worker. Claude cũng làm các component dùng chung khó: khay tải lên, xem trước tệp, editor/renderer nhật ký.
- **Codex** làm trọn phần **nhật ký buổi học** (nghiệp vụ dày, dựa trên nền và editor đã có).

Hai phần ghép nhau qua hợp đồng ở mục 4, không sửa file của nhau.

| Phần                    | Người làm | Nhánh                          | Backlog        | Phạm vi                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------- | --------- | ------------------------------ | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nền chung               | Claude    | `feat/m04-foundation`          | M04-00, M04-01 | Spike + schema + migration M04, `domain/m04*.ts`, `services/m04/shared/*` (context, errors, events, settings, codes, grants, projection), hàm SQL projection, fixture test, i18n dùng chung, khung UI có chỗ cắm, `FileUploader`, `FilePreview`, `RichTextEditor`/`RichTextView`, ClamAV thành profile tùy chọn. **Phải merge vào `dev` trước khi hai bên bắt đầu.** |
| Pipeline lưu trữ        | Claude    | `feat/m04-storage`             | M04-02         | Dự trữ/multipart/hoàn tất/xác minh/xử lý ảnh/phục vụ/Range/thùng rác/xóa/dọn/đối soát/quota + cảnh báo; chuyển ảnh lớp M02 sang dự trữ có hạn; trang Lưu trữ Admin; mục Cấu hình M04.                                                                                                                                                                                |
| Kho tài liệu và chia sẻ | Claude    | `feat/m04-library`             | M04-03, M04-04 | Thư mục, tài liệu, phiên bản, liên kết, sao chép, nhãn, thùng rác, tìm/lọc/thống kê, hàng loạt; chia sẻ, đổi phiên bản, thu hồi, gắn buổi; trang **Tài liệu**, tab **Tài liệu** của lớp, phần học viên (menu Tài liệu, tab Tài liệu), `DocumentPicker`; completion effect `m04.materials.documents`.                                                                 |
| Nhật ký buổi học        | **Codex** | `feat/m04-journal`             | M04-05, M04-06 | Toàn bộ thiết kế 5.3, 7.3, 8.10–8.12 (phần nhật ký), 12.3 (nhật ký), 12.4 (nhật ký): tạo/tự lưu/ghi chú riêng/từ vựng/ngữ pháp/ảnh/đính kèm/xem trước/đăng/hẹn/sửa/thu hồi/lịch sử/mẫu/sao chép/in; tab **Nhật ký** của lớp, menu **Nhật ký**, trang soạn, tab Nhật ký của học viên; lesson hook `m04.journal`, completion effect `m04.materials.journals`.          |
| Worker và thông báo     | Claude    | `feat/m04-worker`              | M04-07         | `m04-object-process`, `m04-sweep`, `m04-daily`; thông báo web/email theo thiết kế 12.6 cho **mọi** sự kiện M04 (kể cả của Codex).                                                                                                                                                                                                                                    |
| Nhật ký: tệp thật       | **Codex** | `feat/m04-journal-media`       | M04-05, M04-06 | Phần nhật ký còn chờ lưu trữ/kho: ảnh trong nội dung, audio từ vựng, `DocumentPicker` thật, học viên xem/tải ảnh và đính kèm, sao chép nhật ký có ảnh; mở hẹn giờ đăng sau khi `feat/m04-worker` vào `dev`. Giao ở mục 9.2.                                                                                                                                          |
| Nghiệm thu nhật ký      | **Codex** | `chore/m04-acceptance-journal` | M04-08         | AT-023 + phần nhật ký của AT-004/005/036; race 15.2 mục 7, 8, 10.                                                                                                                                                                                                                                                                                                    |
| Nghiệm thu chung        | Claude    | `chore/m04-acceptance`         | M04-08         | AT-019–022 + phần còn lại của AT-004/005/035/036; race 15.2 mục 1–6, 9, 11; E2E chéo; cập nhật trạng thái triển khai M04.                                                                                                                                                                                                                                            |

**Đổi phân công ngày 11/12/2026:** phần nghiệm thu còn lại (cả hai dòng nghiệm thu ở bảng trên) và 4 khoảng hở chức năng trong [trạng thái triển khai](m04-trang-thai-trien-khai.md) giao cho **Codex** ở nhánh `chore/m04-acceptance-final` (mục 9.4). Claude chuyển sang viết thiết kế M05.

Hai nhánh nghiệm thu dùng `chore/` theo [quy ước Git](../05-huong-dan/quy-uoc-git.md) và workflow kiểm tên nhánh; `test/` không được CI chấp nhận.

Thứ tự:

```text
feat/m04-foundation (Claude) ──► dev
   ├─► feat/m04-storage (Claude) ──► dev ──► feat/m04-library (Claude) ──► dev ──► feat/m04-worker (Claude) ──► dev ─┐
   └─► feat/m04-journal (Codex) ─────────────── (merge dev khi storage/library đã vào) ──────────────────► dev ─────┤
                                                       feat/m04-journal-media (Codex, từ dev sau PR #69) ──► dev ─┤
                                                                                                                  └─► hai nhánh nghiệm thu
```

Codex bắt đầu ngay khi nền đã merge:

- Phần không cần tệp thật (tạo, tự lưu, ghi chú riêng, từ vựng/ngữ pháp, đăng/hẹn/thu hồi, lịch sử, mẫu, sao chép, giao diện) làm trước; ảnh và tài liệu dùng **fixture đối tượng `READY`** của nền.
- Tải ảnh thật và chọn tài liệu từ kho làm sau khi `feat/m04-storage` / `feat/m04-library` đã vào `dev` (merge `dev` vào nhánh mình).

## 2. Nhánh, worktree, môi trường local

- Mọi nhánh tạo từ **`dev` mới nhất** sau khi `feat/m04-foundation` đã merge. Tên nhánh đúng như bảng; không thêm tiền tố tên công cụ.
- Codex làm trong **git worktree riêng**, ví dụ: `git worktree add ../QLLH-m04-journal -b feat/m04-journal origin/dev`. Không checkout/sửa thư mục `QLLH` gốc.
- Worktree mới chưa có env: sao chép `backend/.env` và `frontend/.env` từ thư mục gốc (không commit env). Đặt `VIRUS_SCANNER=none` (M04 không dùng ClamAV).
- Dùng chung PostgreSQL/RustFS/Mailpit local (`bash scripts/compose.sh`). Migration M04 do nền áp. **Không** chạy `prisma migrate reset`, không xóa dữ liệu ngoài fixture của chính test mình.
- Cổng dev: Claude `3000`, Codex `3100` (`pnpm --filter @qllh/web exec next dev --port 3100`; E2E dùng `E2E_PORT=3100`). Chỉ **một** worker pg-boss chạy (của Claude). Codex không chạy `pnpm dev` toàn bộ, chỉ web. Muốn thử đăng hẹn giờ thì gọi hàm job trực tiếp trong test.
- Mỗi nhánh vào `dev` qua PR riêng. Nhánh mở PR sau thì **merge `dev` vào nhánh mình** (không rebase, không force-push), chạy lại toàn bộ kiểm tra rồi mới đẩy.
- **Không ai tự merge PR.** Chủ dự án duyệt và merge. Trước khi xin duyệt, mỗi PR phải có bằng chứng kiểm tra ở mục 6.

## 3. Quyền sở hữu file

Quy tắc: **chỉ sửa file thuộc phần mình**. Cần đổi file của phần khác hoặc của nền → ghi yêu cầu (mục 7), không tự sửa.

| Vùng                                                            | Nền (Claude)                                                                                                                                                                          | Claude (storage, library, worker)                                                                                                                                                                                 | Codex (journal)                                                                                                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Prisma schema, migration                                        | Toàn bộ phần M04 của `schema.prisma`, migration `202612140001_m04_enums`, `202612140002_m04_foundation`                                                                               | Migration bổ sung `2026121403xx_m04_storage_*` nếu cần (đặt sau migration nền)                                                                                                                                    | **Không sửa.** Cần cột/index/policy → yêu cầu (mục 7)                                                                     |
| `backend/domain/src/m04.ts`, `m04-formats.ts`, `m04-journal.ts` | Sở hữu (enum, giới hạn, schema nội dung nhật ký, mã lỗi, `M04_EVENTS`, cấu hình)                                                                                                      | Chỉ đọc; riêng ở `m04-library.ts`                                                                                                                                                                                 | Chỉ đọc; Zod lệnh riêng ở `m04-journal-commands.ts`                                                                       |
| `backend/services/src/m04/shared/*`                             | Sở hữu (`context`, `errors`, `events`, `settings`, `codes`, `grants`, `purposes`, `journal-content`, `member-access`)                                                                 | Chỉ dùng                                                                                                                                                                                                          | Chỉ dùng                                                                                                                  |
| Service                                                         |                                                                                                                                                                                       | `services/src/m04/{storage,library,worker}/**`                                                                                                                                                                    | `services/src/m04/journal/**`                                                                                             |
| `backend/services/src/m04/index.ts`                             | Tạo sẵn                                                                                                                                                                               | Thêm đúng một dòng cho mỗi module                                                                                                                                                                                 | Thêm đúng **một dòng** cho journal                                                                                        |
| `backend/src/index.ts` (worker), `backend/scripts/init.ts`      |                                                                                                                                                                                       | Sở hữu phần M04                                                                                                                                                                                                   | Không sửa                                                                                                                 |
| M03 `deleteDraftLesson` (F-06)                                  | Sửa trong nền                                                                                                                                                                         |                                                                                                                                                                                                                   | Không sửa                                                                                                                 |
| API `frontend/src/app/api/m04/`                                 |                                                                                                                                                                                       | `uploads/**`, `folders/**`, `documents/**`, `versions/**`, `shares/**`, `classes/[classId]/shares/**`, `lessons/[lessonId]/documents/**`, `library/**`, `trash/**`, `admin/**`, `me/documents/**`, `me/shares/**` | `journals/**`, `journal-templates/**`, `lessons/[lessonId]/journal/**`, `classes/[classId]/journals/**`, `me/journals/**` |
| Trang giáo viên                                                 |                                                                                                                                                                                       | `app/(portals)/giaovien/(shell)/tai-lieu/**`                                                                                                                                                                      | `app/(portals)/giaovien/(shell)/nhat-ky/**`                                                                               |
| Trang học viên                                                  | Tab trống có chỗ cắm trong `features/m03/student/student-class-tabs.tsx`                                                                                                              | `app/(portals)/hocvien/(shell)/tai-lieu/**`; nội dung tab Tài liệu                                                                                                                                                | Nội dung tab Nhật ký                                                                                                      |
| Feature UI                                                      | `features/m04/shared/**`, `frontend/ui/src/components/rich-text/**`, stub `ClassDocumentsTab`, `ClassJournalTab`, `StudentDocumentsTab`, `StudentJournalTab`, `DocumentPicker` (stub) | `features/m04/{storage,library}/**` (gồm thay stub tài liệu và `DocumentPicker`)                                                                                                                                  | `features/m04/journal/**` (gồm thay stub nhật ký)                                                                         |
| Trang chi tiết lớp (M02)                                        | Nối tab Tài liệu, Nhật ký vào `class-detail/types.ts` + `class-detail-screen.tsx` (bỏ cờ "Sắp có")                                                                                    | Không sửa                                                                                                                                                                                                         | Không sửa                                                                                                                 |
| Lịch dạy (M03)                                                  |                                                                                                                                                                                       | Thao tác "Tài liệu buổi" trên thẻ buổi                                                                                                                                                                            | Thao tác "Nhật ký" trên thẻ buổi (chỉ thêm đúng một mục menu, không sửa phần khác)                                        |
| Menu                                                            |                                                                                                                                                                                       | `teacher.ts`: mục **Tài liệu**; `student.ts`: mục **Tài liệu**                                                                                                                                                    | `teacher.ts`: mục **Nhật ký**                                                                                             |
| Thông báo (chuông, `resolveTarget`)                             | Thêm loại M04 vào union                                                                                                                                                               | Viết dispatch thông báo M04                                                                                                                                                                                       | Không sửa                                                                                                                 |
| i18n                                                            | `frontend/i18n/src/m04-errors.ts` (mã lỗi `err_*`), `m04-shared.ts` (nhãn/khung dùng chung), phần gộp trong `index.ts`                                                                | `m04-storage.ts` (khóa `m04Storage*`), `m04-library.ts` (khóa `m04Library*`), template thông báo M04                                                                                                              | `m04-journal.ts` (khóa `m04Journal*`)                                                                                     |
| Test                                                            | `tests/unit/m04.test.ts`, `tests/unit/m04-journal-content.test.ts`, `tests/integration/m04-foundation.test.ts`, `tests/support/m04-fixtures.ts`                                       | `tests/{unit,integration,e2e}/m04-storage*`, `m04-library*`, `m04-worker*`                                                                                                                                        | `tests/{unit,integration,e2e}/m04-journal*`                                                                               |
| Tài liệu                                                        | Thiết kế M04, ADR 0007, tài liệu này, `docs/02-tong-quan/README.md`                                                                                                                   | `docs/02-tong-quan/m04-nhat-ky-claude.md`, `m04-trang-thai-trien-khai.md`                                                                                                                                         | `docs/02-tong-quan/m04-nhat-ky-codex.md`                                                                                  |

Các file dễ đụng nhau là `teacher.ts`, `m04/index.ts`, `i18n/src/index.ts` (chỉ nền gộp), menu thao tác thẻ buổi của Lịch dạy. Mỗi bên chỉ sửa đúng dòng của mình để git tự gộp được.

## 4. Hợp đồng giữa hai phần

Nền cung cấp, hai bên dùng nhưng không sửa.

- **Nội dung nhật ký** (`domain/m04-journal.ts` + `services/m04/shared/journal-content.ts`):
  - `journalContentSchema` (allowlist node/mark/thuộc tính, thiết kế 8.10);
  - `normalizeJournalContent(raw) → { content, removed: string[] }` (bỏ phần lạ khi lưu nháp);
  - `parseJournalDraft(raw)` (Zod + chuẩn hóa một lần, trả `{ ok, draft, removed, issues }`);
  - `assertPublishableContent(draft, { hasAttachments })` (khi đăng, không được còn gì lạ; ném `JOURNAL_NOT_PUBLISHABLE` kèm `reasons`);
  - `extractSearchText(draft)`, `collectImageIds(body)`, `measureLimits(draft)`, `revisionToDraft(row)`;
  - `syncRevisionImages(tx, { workspaceId, journalId, revisionId, body })` ghi `JournalRevisionImage` và chặn ảnh không thuộc nhật ký.

  Codex **không** tự kiểm tra HTML/JSON theo cách riêng; cần node mới → yêu cầu.

- **Editor/renderer**: trong `features/` dùng `<M04RichTextEditor value onChange(doc, { removed }) resolveImageSrc onImageUpload?(file) onPasteExternalImage?(src) readOnly? />` (`features/m04/shared/rich-text.tsx`, tự nạp phía client và điền nhãn ba ngôn ngữ) và `<RichTextView content resolveImageSrc />` (`@qllh/ui/components/rich-text/rich-text-view`, hiển thị được phía server). Codex dùng đúng hai component này cho trang soạn, xem trước, học viên, in. Không thêm extension Tiptap, không `dangerouslySetInnerHTML`.
- **Mục đích tệp** (`shared/purposes.ts`): `registerPurposeGuard("JOURNAL_IMAGE", async (tx, actor, ctx) => …)`. Codex đăng ký guard kiểm tra nhật ký thuộc workspace, chưa bị khóa, chưa quá 20 ảnh. Storage gọi guard khi dự trữ. Codex **không** gọi S3 hay ghi `MediaAsset`.
- **Quyền và chia sẻ** (`shared/grants.ts`; tham số đầu là `scope = { tx, workspaceId }` lấy từ `teacherTransaction`):
  - `listUnsharedVersions(scope, classId, versionIds)` (dùng cho hộp thoại Đăng);
  - `assertVersionsReady(scope, versionIds)` (ném `OBJECT_NOT_READY` kèm `versionIds`);
  - `ensureClassShares(scope, { classId, versionIds, actorId, requestId, actionId? }) → Map<versionId, shareId>`, gọi trong transaction đăng nhật ký; tự ghi audit và một outbox `m04.document.shared` (gộp theo `actionId`);
  - `isShareReadable(scope, shareId, at)`.

  Codex không ghi thẳng `DocumentShare`.

- **Quyền học viên** (`shared/member-access.ts` + hàm SQL `member_journals`, `member_can_read_object`): `memberJournals(tx, membershipId)`, `memberJournalById(tx, membershipId, journalId)`, `memberCanReadObject(tx, assetId, membershipId)` chạy trong `studentTransaction`. Codex dùng cho mọi API `me/journals/**`. Không viết truy vấn quyền riêng.
- **Tiện ích khác của nền:** `nextJournalCode(tx, workspaceId, classId)` (mã NK theo lớp), `dbNow(tx)`, `readM04Setting(s)`, `m04Error(code, details?)`, `mapM04UniqueViolation`/`mapM04TriggerViolation` (đổi lỗi ràng buộc/trigger DB thành mã nghiệp vụ, ví dụ trùng nhật ký của buổi → `JOURNAL_EXISTS`, sửa bản đã đăng → `JOURNAL_ALREADY_PUBLISHED`). Bản đã đăng và đính kèm/ảnh của nó bất biến ở mức DB: khi đăng phải gán `shareId` cho đính kèm **trước** khi đặt `publishedAt`.
- **Fixture test** (`tests/support/m04-fixtures.ts`, chỉ cho test): `m04Asset` (đối tượng `READY`/`PENDING`… chỉ là hàng DB), `m04Document`, `m04Share`, `m04Journal` (có thể `publish`, gắn ảnh/đính kèm), `m04Root`; dọn tự động qua `cleanupFixtures`.
- **Liên kết ảnh trong bản nhật ký:** mỗi lần lưu nháp/đăng, journal service ghi lại tập `JournalImage` mà bản đó dùng (bảng `JournalRevisionImage` do nền tạo). Worker (Claude) chỉ **đọc** bảng này để đánh dấu ảnh mồ côi.
- **Hẹn giờ đăng:** Codex export `publishDueJournals(ctx: { now, limit }) → { published, failed }` từ `services/m04/journal`. Worker `m04-sweep` (Claude) gọi mỗi phút. Logic đăng nằm hoàn toàn ở Codex.
- **Lesson hooks / completion:** Codex đăng ký lesson hook `m04.journal` và completion effect `m04.materials.journals`. Claude đăng ký `m04.materials.documents`. Cả hai ghi `CompletionMaterial` qua hàm `recordCompletionMaterial(tx, …)` của nền.
- **`DocumentPicker`:** hộp thoại chọn tài liệu từ kho (`features/m04/library/document-picker.tsx`). Props `{ open, onOpenChange, multiple, accept?: FormatGroup[], onPick(versions: PickedVersion[]) }`, `PickedVersion = { documentId, versionId, name, group, bytes }` (nền tạo stub "Sắp có", Claude thay bằng bản thật). Có nút "Tải lên mới" bên trong.
- **Sự kiện:** chỉ dùng tên trong `M04_EVENTS`. Codex ghi outbox đúng tên + payload tối thiểu (ID, không nội dung/ghi chú). Claude viết thông báo cho sự kiện đó ở `feat/m04-worker`. Cần tên mới → yêu cầu.
- **Điểm cắm UI:** `ClassJournalTab` và `ClassDocumentsTab` nhận `{ classId: string; readOnly: boolean }`; `StudentJournalTab`, `StudentDocumentsTab` nhận `{ membershipId: string }`. Giữ nguyên chữ ký props.

## 5. Quy ước code bổ sung cho M04

Giữ toàn bộ quy ước M02/M03 (service `(actor, rawInput)` + Zod, `teacherTransaction`, `expectedVersion`, audit + outbox cùng transaction, `m04Error("CODE")`, route mỏng, i18n ba locale, test integration với PostgreSQL thật, Conventional Commits tiếng Anh + mô tả tiếng Việt, không seed). Bổ sung:

- **Không dependency mới** ngoài các gói Tiptap do nền thêm (Q03). Không thêm `file-type`, `sanitize-html`, `DOMPurify`, pdf.js, thư viện PDF/ZIP.
- **Thời gian:** mọi quyết định (đăng từ giờ buổi, hẹn giờ, hạn chia sẻ, hạn dự trữ) dùng giờ database (`dbNow(tx)`). Không `new Date()` cho nghiệp vụ.
- **Không HTML:** không lưu HTML, không render HTML, không `dangerouslySetInnerHTML` trong `features/m04`. Văn bản tự do lưu text thuần.
- **Không URL ký trong JSON**, log, audit, outbox, thông báo. Tệp chỉ đi qua route file của thiết kế 11.
- **Ghi chú riêng** (`DocumentPrivateNote`, `JournalPrivateNote`) không join vào DTO học viên; test DTO học viên bằng whitelist khóa.
- Kiểm tra trước bàn giao: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm build`, `pnpm test:integration` cho file của mình, E2E/a11y cho màn mới; ghi rõ test chưa chạy.

### 5.1 Giao diện và trải nghiệm (bắt buộc, cả hai bên)

Chủ dự án đánh giá giao diện là phần quan trọng nhất của mỗi PR. PR có màn hình rối, không thống nhất hoặc khó dùng sẽ bị làm lại.

- **Dùng component sẵn có**, không tự dựng lại:
  - `PageHeader`, `SectionTabs variant="pills"`, `DataPanel`/`EmptyState` (có mascot), `FilterBar`, `ActionDialog`, `StatusBadge`, `UsageMeter`, `ListPagination`, `BackButton`, `MascotNotice`;
  - primitive trong `frontend/ui`;
  - component M04 của nền: `FileUploader`, `FilePreview`, `RichTextEditor`/`RichTextView`, `DocumentPicker`, `QuotaMeter`.
- **Theo mẫu trang chi tiết**:
  - hero có tên + mã + trạng thái + **một** nút chính theo tình huống, hành động khác vào menu "⋯";
  - Tổng quan có "việc cần làm" dẫn tới đúng chỗ sửa; mỗi tab một mục đích; tab chưa có tính năng ghi "Sắp có" + một câu giải thích.
- **Một mảng, một trang:** mọi thứ của nhật ký ở một trang/menu. Không hai tầng tab chồng nhau (trạng thái là chip lọc, không phải tab), không lặp tiêu đề, mọi danh sách dùng cùng `FilterBar`.
- **Thao tác tại chỗ:**
  - không bắt người dùng chuyển trang rồi tìm lại;
  - nút mang tên hành động ("Đăng nhật ký", "Thu hồi nhật ký", không dùng "Lưu"/"OK" chung chung);
  - hộp thoại nguy hiểm ghi rõ hậu quả (ai mất quyền xem gì, có hoàn tác được không);
  - không đặt hai nút dễ nhầm cạnh nhau (Đăng/Xóa).
- **Phân biệt rõ cái học viên thấy và không thấy:** ghi chú riêng luôn có nền khác màu + biểu tượng khóa + câu "Học viên không bao giờ thấy phần này"; xem trước hiển thị đúng như học viên.
- **Trạng thái đầy đủ:** đang tải (skeleton, `MascotLoader` cho trang), rỗng (hướng dẫn bước tiếp theo + nút), lỗi (thông báo dễ hiểu + "Thử lại"), đang lưu/đã lưu/lỗi lưu cho tự lưu.
- **Chữ tiếng Việt dễ hiểu**, không lộ thuật ngữ kỹ thuật (không "revision", "draft pointer", "READY", "409"). Ba locale `vi`/`en`/`zh-CN` đủ khóa; Sáng/Tối/Theo thiết bị.
- **Mobile 390 px:** không tràn ngang; thanh hành động chính dính dưới; editor dùng được bằng ngón tay (vùng chạm ≥ 44 px); bảng dài chuyển thành thẻ.
- **Màu:** chỉ dùng màu chủ đạo (primary) cho điểm nhấn; badge trạng thái theo `StatusBadge`; không thêm dải màu ngẫu nhiên.
- **Tự kiểm bằng trình duyệt trước khi bàn giao:** mở từng màn ở desktop và 390 px, Sáng và Tối, `vi` và `zh-CN`. Chụp màn hình lưu ở `tests/e2e/screenshots/m04-*` và đính trong PR. Chạy axe (không lỗi serious/critical).

## 6. Định nghĩa xong của mỗi nhánh

- Mọi mã SRS trong phạm vi nhánh có service + API + UI + test, hoặc được ghi "chưa làm, lý do" trong nhật ký.
- Không có đường đọc kho/nhật ký/tệp của học viên ngoài projection; không có `READY` thiếu xác minh; không có HTML lưu trong DB.
- Trang mới có `metadata` tiêu đề đã dịch; ba locale; Sáng/Tối/Theo thiết bị; mobile 390 px; ảnh chụp màn hình trong PR.
- Bộ kiểm tra ở mục 5 PASS. PR mô tả phạm vi, test đã chạy/chưa chạy, mã SRS, mọi chỗ lệch thiết kế.

## 7. Trao đổi giữa hai agent

- Mỗi bên ghi nhật ký: Codex ở `docs/02-tong-quan/m04-nhat-ky-codex.md`, Claude ở `m04-nhat-ky-claude.md`. Nội dung: việc đã xong, quyết định nhỏ, mục **"Yêu cầu"** (đổi schema/RLS/shared/sự kiện/mã lỗi/fixture/component dùng chung).
- Claude trả lời yêu cầu bằng một PR nhỏ vào `dev` (đổi nền) và ghi commit vào nhật ký của Codex; Codex merge `dev` vào nhánh mình.
- Câu hỏi nghiệp vụ chưa có trong thiết kế: **dừng phần đó**, ghi vào nhật ký, làm phần khác; không tự đặt quy tắc nghiệp vụ mới. Câu hỏi về học phí: không thuộc M04, ghi lại để chủ dự án xử lý ở [tài liệu học phí](hoc-phi-q14-quy-trinh.md).

## 8. Quy trình vận hành mỗi PR

1. Tạo nhánh/worktree từ `dev` mới nhất theo bảng mục 1.
2. Làm việc, ghi nhật ký, commit nhỏ theo Conventional Commits.
3. Merge `dev` vào nhánh, chạy đủ kiểm tra mục 5 và tự kiểm giao diện mục 5.1.
4. Mở PR vào `dev`: phạm vi, mã SRS, test đã chạy/chưa chạy, ảnh chụp màn hình, chỗ lệch thiết kế.
5. Bên kia đọc lướt PR khi PR chạm hợp đồng mục 4 (ví dụ Codex xem PR `feat/m04-library` có đúng chữ ký `DocumentPicker`). Ghi nhận xét vào PR, không sửa code của nhau.
6. Chủ dự án duyệt và merge. Sau merge, bên kia merge `dev` vào nhánh đang làm.
7. Cuối M04: hai nhánh nghiệm thu, cập nhật `m04-trang-thai-trien-khai.md`. M04 hoàn thành khi chủ dự án merge PR nghiệm thu chung.

## 9. Giao việc cho Codex (dán nguyên văn)

### 9.1 `feat/m04-journal`

```text
Bạn làm phần "Nhật ký buổi học" của M04 trong repo QLLH. Chỉ bắt đầu khi PR
feat/m04-foundation đã merge vào dev.

Đọc trước (bắt buộc): AGENTS.md; docs/adr/0007-m04-storage-library-journal.md;
docs/02-tong-quan/m04-thiet-ke-chi-tiet.md (mục 2, 3, 5.3, 5.4, 6, 7.3, 8.9 bảng quyền học viên,
8.10, 8.11, 8.12, 9 SQ-M04-04/05, 10–13, 15, 18);
docs/02-tong-quan/m04-phan-cong.md (toàn bộ — luật chung, nhất là mục 3 quyền sở hữu file,
mục 4 hợp đồng và mục 5.1 giao diện).

Worktree riêng từ origin/dev mới nhất:
  git worktree add ../QLLH-m04-journal -b feat/m04-journal origin/dev
Sao chép backend/.env, frontend/.env từ thư mục gốc, đặt VIRUS_SCANNER=none. Web cổng 3100.
Không chạy worker.

Phạm vi (SRS JOURNAL-001–066 trừ 026–028 bài tập):
- Tạo nhật ký từ buổi (trống / từ mẫu / sao chép buổi khác), mã NK theo lớp.
- Trang soạn: nội dung lớp (dùng RichTextEditor của nền), từ vựng, ngữ pháp, ảnh trong nội dung
  (JOURNAL_IMAGE qua guard mục đích), tài liệu đính kèm (DocumentPicker), ghi chú riêng +
  đánh giá mục tiêu, tự lưu 3 giây với expectedVersion (409 JOURNAL_DRAFT_STALE), cảnh báo rời trang.
- Xem trước như học viên (desktop/mobile) bằng RichTextView.
- Đăng (một transaction, SHARES_CONFIRMATION_REQUIRED, ensureClassShares), hẹn giờ
  (export publishDueJournals cho worker), sửa bản đăng, thu hồi có lý do, đăng lại,
  lịch sử + khôi phục thành nháp, xóa khi chưa từng đăng.
- Mẫu (≤50), sao chép sang buổi khác, buổi bù sao chép từ buổi gốc, in bằng giao diện in.
- Lesson hook m04.journal (đổi giờ / hủy / khôi phục theo 8.12), completion effect
  m04.materials.journals, lớp đã kết thúc chỉ sửa sai có lý do.
- Thay stub ClassJournalTab; menu giáo viên "Nhật ký" (/giaovien/nhat-ky) có "việc cần làm";
  trang /giaovien/nhat-ky/[journalId]; thao tác "Nhật ký" trên thẻ buổi của Lịch dạy;
  tab Nhật ký của học viên (dòng thời gian, tìm cả chữ Hán/Pinyin) qua member_journals.

GIAO DIỆN VÀ TRẢI NGHIỆM — phần chủ dự án chấm kỹ nhất. Làm đúng mục 5.1 của m04-phan-cong.md:
- Mẫu tham chiếu: trang chi tiết lớp, trang Học viên, Lịch dạy, trang tạo lớp 7 bước. Mở chúng
  trên trình duyệt trước khi làm và làm cho giống về bố cục, khoảng cách, màu, cách đặt nút.
- Trang soạn theo thiết kế 12.3: thanh trên cố định (buổi, trạng thái, chỉ báo tự lưu,
  Xem trước, một nút chính "Đăng nhật ký" hoặc "Hẹn giờ đăng"), thân chia tab pills
  (Nội dung lớp · Từ vựng · Ngữ pháp · Tài liệu · Bài tập "Sắp có" · Ghi chú riêng).
- Ghi chú riêng: nền khác màu, biểu tượng khóa, câu "Học viên không bao giờ thấy phần này".
- Hộp thoại Đăng liệt kê tài liệu sẽ được chia sẻ cho lớp; hộp thoại Thu hồi ghi rõ
  "Học viên lớp … sẽ không xem được nhật ký này; tài liệu đã chia sẻ không bị thu hồi".
- Bảng từ vựng nhập nhanh (Enter thêm dòng), hiển thị tốt chữ Hán và Pinyin có dấu.
- Đủ trạng thái tải/rỗng/lỗi; chữ tiếng Việt dễ hiểu, không lộ từ kỹ thuật; vi/en/zh-CN;
  Sáng/Tối/Theo thiết bị; mobile 390 px không tràn, vùng chạm ≥ 44 px.
- Trước khi mở PR: tự mở trình duyệt kiểm từng màn (desktop + 390 px, Sáng + Tối, vi + zh-CN),
  chụp màn hình vào tests/e2e/screenshots/m04-journal-*, chạy axe; đính ảnh trong PR.

Không làm: schema/migration, file của nền (editor, schema nội dung, grants, purposes),
pipeline lưu trữ/S3, kho tài liệu, worker/thông báo, học phí.
Cần đổi nền → ghi mục "Yêu cầu" trong docs/02-tong-quan/m04-nhat-ky-codex.md rồi làm phần khác.

Xong khi: đủ mục 6 của m04-phan-cong.md; pnpm lint/typecheck/format:check/test/build và
test:integration cho file của bạn PASS; test race 15.2 mục 7, 8; mở PR vào dev, ghi mã SRS,
test đã/chưa chạy, ảnh chụp màn hình, chỗ lệch thiết kế. Không tự merge.
```

### 9.2 `feat/m04-journal-media`

Giao ngày 10/12/2026, sau khi PR #67 (lưu trữ), #70 (kho tài liệu), #69 (nhật ký) đã vào `dev`.

```text
Bạn tiếp tục phần "Nhật ký buổi học" của M04 trong repo QLLH: nối nhật ký với tệp thật.
Nhánh feat/m04-journal đã merge (PR #69); lưu trữ (PR #67) và kho tài liệu (PR #70) đã ở dev.

Đọc lại trước khi code: AGENTS.md; docs/02-tong-quan/m04-phan-cong.md (mục 3, 4, 5.1 và mục này);
docs/02-tong-quan/m04-thiet-ke-chi-tiet.md mục 8.4, 8.10–8.12, 11, 12.3, 12.4;
docs/02-tong-quan/m04-nhat-ky-claude.md (mục "Lưu trữ" và "Kho tài liệu": hợp đồng
registerObjectHooks, serveMemberObject, m04FileResponse, DocumentPicker, hook "published").

Worktree MỚI từ origin/dev mới nhất (worktree cũ QLLH-m04-journal đã xong việc, không dùng lại):
  git fetch origin
  git worktree add ../QLLH-m04-journal-media -b feat/m04-journal-media origin/dev
Sao chép backend/.env, frontend/.env từ thư mục gốc, đặt VIRUS_SCANNER=none. Web cổng 3100.
Không chạy worker. Cần tệp READY trong test thì dùng fixture m04Asset/m04Document hoặc gọi
processUploadedObject trực tiếp trong test integration (xem tests/integration/m04-storage.test.ts).

Phạm vi (chỉ file thuộc phần Nhật ký theo mục 3; không sửa storage/library/shared):
1. Ảnh trong nội dung lớp: M04RichTextEditor onImageUpload(file) → tải lên mục đích JOURNAL_IMAGE
   qua useUploadTransport/FileUploader của nền (POST /api/m04/uploads, context { journalId }),
   chèn node ảnh với id đối tượng, hiện "Đang kiểm tra…" tới khi READY, bị từ chối thì báo lý do
   dễ hiểu (upload-reason.ts) và gỡ ảnh. onPasteExternalImage: không tải ảnh từ URL lạ; báo
   "Hãy tải ảnh lên từ máy" (thiết kế 13). resolveImageSrc: giáo viên → /api/m04/files/{assetId};
   học viên → route mới của bạn bên dưới. Tối đa 20 ảnh/nhật ký (guard đã có), ảnh 20 MB.
2. Đính kèm tài liệu: dùng DocumentPicker thật (features/m04/library/document-picker.tsx, có nút
   "Tải lên mới"); mỗi đính kèm hiện tên, định dạng, dung lượng, trạng thái chia sẻ cho lớp
   ("Đã chia sẻ" / "Sẽ được chia sẻ khi đăng" / "Đang xử lý" / "Tệp lỗi"); xem trước bằng FilePreview.
3. Audio từ vựng: chọn audio từ kho (DocumentPicker accept=["AUDIO"]) hoặc tải lên mới; nút phát
   ngay trong bảng từ vựng (giáo viên, xem trước, học viên); vùng chạm ≥ 44 px.
4. Học viên: route GET /api/m04/me/journals/{journalId}/files/{assetId}?membershipId=…
   (thuộc vùng me/journals/** của bạn) gọi serveMemberObject(actor, { membershipId, assetId,
   allowDownload }, m04ServeOptions(request)) rồi m04FileResponse(...). allowDownload lấy từ chia sẻ
   của đính kèm; ảnh nội dung chỉ xem. Học viên lớp khác/ID lạ → 404 không metadata (AT-004).
   Tab Nhật ký học viên: ảnh hiển thị trong RichTextView, đính kèm có Xem/Tải xuống, audio phát được.
5. Sao chép nhật ký/buổi bù có ảnh (8.12): sao chép object ảnh qua hàm của storage (có dự trữ
   quota; hết quota → báo QUOTA_EXCEEDED, không chép dở). Thiếu hàm export nào từ storage →
   ghi "Yêu cầu", không tự viết S3.
6. Lớp đã kết thúc: sửa sai bản đã đăng không được thêm đính kèm mới (JOURNAL-053) — chặn ở
   service và ẩn nút trong UI.
7. Hẹn giờ đăng — CHỈ làm sau khi PR feat/m04-worker vào dev (nó thêm job m04-journal-publish mỗi
   phút gọi publishDueJournals và thông báo "hẹn đăng thất bại" cho giáo viên). Khi đó: merge dev
   vào nhánh, mở route POST /api/m04/journals/{id}/schedule (bỏ SCHEDULER_UNAVAILABLE), nút chính
   "Hẹn giờ đăng" khi chưa tới giờ buổi, hộp thoại chọn giờ (≥ max(bây giờ, giờ bắt đầu buổi)) +
   xác nhận tài liệu sẽ chia sẻ, chip "Đã hẹn 19:30 thứ Sáu" trên thanh trên và trong bảng, nút
   "Hủy hẹn". Nếu PR worker chưa merge khi bạn xong 1–6 thì mở PR cho 1–6 trước, mục 7 làm PR sau.

Thông báo web/email cho mọi sự kiện M04 do Claude làm ở feat/m04-worker: bạn KHÔNG viết thông báo,
chỉ ghi outbox đúng tên M04_EVENTS như hiện tại.

GIAO DIỆN VÀ TRẢI NGHIỆM — phần chủ dự án chấm kỹ nhất. Làm đúng mục 5.1:
- Ảnh đang tải hiện khung mờ cùng kích thước + chữ "Đang tải ảnh… 45%", không nhảy bố cục.
- Đính kèm là danh sách thẻ gọn (biểu tượng định dạng, tên, dung lượng, trạng thái chia sẻ bằng
  StatusBadge), một menu "⋯" (Xem trước, Thay phiên bản, Bỏ khỏi nhật ký). Không bảng nhiều cột.
- Xem trước "như học viên" phải hiện ảnh, audio, đính kèm đúng như học viên thấy (desktop + mobile).
- Lỗi tệp ghi bằng chữ dễ hiểu (ví dụ "Ảnh quá 20 MB — hãy giảm kích thước rồi thử lại"),
  không lộ mã, không lộ "READY/asset/upload".
- vi/en/zh-CN đủ khóa (m04-journal.ts); Sáng/Tối/Theo thiết bị; mobile 390 px không tràn.
- Trước khi mở PR: tự mở trình duyệt kiểm từng màn (desktop + 390 px, Sáng + Tối, vi + zh-CN),
  chụp ảnh vào tests/e2e/screenshots/m04-journal-media-*, chạy axe; đính ảnh trong PR.

Kiểm thử bắt buộc: integration (PostgreSQL + RustFS thật) cho ảnh JOURNAL_IMAGE (guard, 21 ảnh bị
chặn, ảnh chưa READY chặn đăng), học viên tải đính kèm (cho/không cho tải), học viên lớp khác 404,
workspace khóa → học viên 404 và lệnh ghi WORKSPACE_LOCKED, sao chép có ảnh tính quota; E2E soạn →
chèn ảnh → đính kèm → xem trước → đăng → học viên xem ảnh/tải tệp.

Không làm: schema/migration, file của nền/storage/library, worker/thông báo, học phí.
Cần đổi nền → ghi mục "Yêu cầu" trong docs/02-tong-quan/m04-nhat-ky-codex.md rồi làm phần khác.

Xong khi: đủ mục 6 của m04-phan-cong.md; pnpm lint/typecheck/format:check/test/build và
test:integration cho file của bạn PASS; mở PR vào dev ghi mã SRS (JOURNAL-011/012/018–021/047/053/
061), test đã/chưa chạy, ảnh chụp màn hình, chỗ lệch thiết kế. Không tự merge.
```

### 9.3 `chore/m04-acceptance-journal`

Giao sau khi `feat/m04-journal-media` và `feat/m04-worker` đã vào `dev`.

```text
Bạn làm nghiệm thu phần Nhật ký của M04 (repo QLLH), nhánh chore/m04-acceptance-journal.
Chỉ bắt đầu khi feat/m04-journal-media và feat/m04-worker đã merge vào dev.

Đọc: docs/02-tong-quan/m04-thiet-ke-chi-tiet.md mục 15 (15.1, 15.2), 8.11, 8.12, 13;
docs/02-tong-quan/m04-phan-cong.md mục 1, 3, 6; nhật ký Claude/Codex M04.

Worktree mới từ origin/dev mới nhất:
  git worktree add ../QLLH-m04-acceptance-journal -b chore/m04-acceptance-journal origin/dev

Phạm vi: chỉ thêm test (tests/{integration,e2e}/m04-journal-acceptance*) và sửa lỗi THẬT tìm thấy
trong file thuộc phần Nhật ký. Lỗi ở file của Claude → ghi "Yêu cầu" trong m04-nhat-ky-codex.md.
- AT-023 đủ từng ý: nháp có ghi chú riêng → học viên không thấy (API + whitelist khóa DTO học viên);
  dán <img onerror>, javascript:, <script>, SVG, style → bị loại khi lưu; tệp chưa chia sẻ → 409
  SHARES_CONFIRMATION_REQUIRED; tệp chưa READY → chặn đăng; sửa bản đăng → học viên vẫn thấy bản cũ
  tới khi đăng lại; hủy buổi → nhật ký ẩn + thông báo học viên; khôi phục buổi → không tự đăng lại.
- AT-004 phần nhật ký: học viên lớp khác gọi ID nhật ký/ảnh/đính kèm → 404, không metadata; giáo
  viên B gọi nhật ký của A → 404.
- AT-005 phần nhật ký: workspace khóa → học viên không đọc nhật ký/tệp; mọi lệnh ghi nhật ký →
  WORKSPACE_LOCKED; publishDueJournals bỏ qua workspace khóa và đăng khi mở khóa.
- AT-036 phần nhật ký: nội dung chỉ render từ JSON; không dangerouslySetInnerHTML trong
  features/m04 (test quét mã nguồn).
- Race 15.2 mục 7 (đăng ∥ hủy buổi), 8 (hai tab lưu nháp), 10 (kết thúc lớp ∥ đăng hẹn giờ):
  chạy song song thật bằng Promise.all trên PostgreSQL, lặp ≥ 20 lần, kiểm bất biến cuối.
- Hẹn giờ end-to-end: hẹn → gọi hàm job của worker (runM04JournalPublish) → đã đăng, học viên nhận
  thông báo; hẹn thất bại (tệp bị xóa) → giữ nháp, xóa hẹn, giáo viên nhận thông báo kèm lý do.
- E2E Playwright: giáo viên soạn → chèn ảnh → đính kèm → xem trước → đăng; học viên xem nhật ký,
  phát audio, tải đính kèm; desktop + 390 px, vi + zh-CN, Sáng + Tối, axe không lỗi serious/critical.

Xong khi: mọi ca trên PASS (hoặc ghi rõ lỗi đã tìm + PR sửa), pnpm lint/typecheck/format:check/
test/build/test:integration PASS; cập nhật m04-nhat-ky-codex.md; mở PR vào dev. Không tự merge.
```

### 9.4 `chore/m04-acceptance-final` (đổi phân công 11/12/2026)

Chủ dự án giao **toàn bộ phần nghiệm thu còn lại của M04** cho Codex, kể cả phần trước đây thuộc Claude (dòng "Nghiệm thu chung" ở mục 1), để Claude viết thiết kế M05. Riêng nhánh này, Codex được sửa file của nền/storage/library/worker khi cần để sửa lỗi thật hoặc lấp các khoảng hở liệt kê dưới đây; vẫn không đổi hợp đồng mục 4 nếu chưa ghi "Yêu cầu" và được chủ dự án đồng ý.

```text
Bạn làm NGHIỆM THU CUỐI của M04 (repo QLLH), nhánh chore/m04-acceptance-final. Mục tiêu: đủ bằng
chứng để chủ dự án đánh dấu M04 hoàn thành. Đây là việc kiểm thử + sửa lỗi thật + lấp 4 khoảng hở đã
biết; KHÔNG thêm nghiệp vụ mới, KHÔNG đụng M05 (bài tập/điểm).

ĐỌC TRƯỚC (bắt buộc):
- AGENTS.md; docs/01-phan-tich/quy-tac-luu-tru-v1.md
- docs/02-tong-quan/m04-trang-thai-trien-khai.md  ← danh sách việc còn thiếu, làm theo bảng "Đối chiếu tiêu chí"
- docs/02-tong-quan/m04-thiet-ke-chi-tiet.md mục 8, 12, 13, 15 (15.1, 15.2), 18
- docs/02-tong-quan/m04-phan-cong.md mục 2, 4, 5, 5.1, 6, 8
- docs/02-tong-quan/m04-nhat-ky-claude.md, m04-nhat-ky-codex.md

WORKTREE (không sửa thư mục QLLH gốc):
  git fetch origin && git worktree add ../QLLH-m04-acceptance-final -b chore/m04-acceptance-final origin/dev
  Sao chép backend/.env, frontend/.env từ thư mục gốc (không commit). VIRUS_SCANNER=none.
  Web cổng 3100 (E2E_PORT=3100). Không prisma migrate reset, không xóa dữ liệu ngoài fixture của test.

PHẦN A — BỘ TEST NGHIỆM THU (tests/integration/m04-acceptance-*.test.ts, tests/e2e/m04-acceptance-*.spec.ts)
Mỗi ý là một ca test riêng, tên ca ghi mã AT. Chạy trên PostgreSQL + RustFS thật, không mock S3.
- AT-019: MIME khai báo giả; GIF > 10 MB và MP4 > 200 MB → FILE_TOO_LARGE ngay lúc xin URL; ảnh nhật
  ký > 20 MB (giới hạn thấp nhất); DOC/XLS/PPT → FILE_TYPE_BLOCKED; race chốt/dự trữ lặp ≥ 20 lần.
- AT-020: URL ký tải xuống (> 20 MB) hết hạn sau signed_url_seconds; object bị xóa ngoài hệ thống →
  đối soát cảnh báo, hàng chuyển FAILED; multipart bỏ dở → dọn sau hạn, reservedBytes giải phóng đúng
  MỘT lần; xóa vĩnh viễn khi S3 lỗi → quota giữ, thử lại thì trừ đúng một lần (race 15.2 mục 11);
  manifest backup (phần B1) khớp số object/byte trong DB.
- AT-021: V2 bị từ chối thì V1 vẫn là hiện tại và mở được; sao chép khi hết quota → QUOTA_EXCEEDED và
  bộ đếm không đổi; hai lệnh di chuyển thư mục chéo nhau (race 15.2 mục 5) lặp ≥ 20 lần.
- AT-022: di chuyển tài liệu giữ nguyên quyền; gỡ khỏi buổi không thu hồi chia sẻ; khôi phục từ thùng
  rác không tự chia sẻ lại; hai lệnh chia sẻ trùng cùng (phiên bản, lớp) → một hàng hiệu lực; thu hồi
  đồng thời → một lần thu hồi.
- AT-023: ghi chú riêng không tới học viên (API + whitelist khóa DTO); dán <script>, <img onerror>,
  javascript:, SVG, style → bị loại; bản đăng cũ giữ tới khi đăng lại; hủy buổi → ẩn; khôi phục buổi →
  không tự đăng lại; race 15.2 mục 7, 8, 10 lặp ≥ 20 lần; hẹn giờ end-to-end gồm các ca thất bại
  (tệp bị xóa, buổi hủy, lớp kết thúc, workspace khóa).
- AT-004 (M04): ma trận học viên lớp khác / giáo viên workspace khác gọi ID tài liệu, phiên bản, chia
  sẻ, nhật ký, ảnh nhật ký, đính kèm, file route → 404 và body không lộ metadata.
- AT-005 (M04): workspace LOCKED → học viên không đọc gì M04; giáo viên chỉ đọc; MỌI lệnh ghi M04
  (liệt kê route từ frontend/src/app/api/m04/**, test tự quét để không sót) → WORKSPACE_LOCKED; job
  hẹn đăng, dọn, đối soát bỏ qua workspace khóa.
- AT-035/036 (M04): ảnh trong kho không còn EXIF/GPS; tên tệp và ô CSV chứa <script>/="=cmd" hiển thị
  như chữ thường; test quét mã: không dangerouslySetInnerHTML dưới frontend/src/features/m04 và
  frontend/ui/src/components/rich-text.
- Race 15.2 đủ 11 mục, mỗi mục một ca độc lập, chạy song song thật (Promise.all, transaction riêng),
  lặp ≥ 20 lần, kiểm bất biến cuối (bộ đếm quota, số hàng hiệu lực, số outbox).

PHẦN B — LẤP 4 KHOẢNG HỞ CHỨC NĂNG (mỗi mục một commit riêng)
B1. scripts/backup.sh: ghi manifest (số object, tổng byte theo prefix ws/, thời điểm, phiên bản
    migration) và so với tổng từ MediaAsset; ghi BackupRunSummary.manifestStatus = MATCH | MISMATCH.
    Không đổi nơi lưu backup, không thêm dependency. Test bằng RustFS local.
B2. createJournal sao chép nhật ký có ảnh: bỏ chặn IMAGE_COPY_REQUIRES_STORAGE; sao chép object ảnh
    server-side qua pipeline storage CÓ dự trữ quota trước (hết quota → QUOTA_EXCEEDED, không tạo nhật
    ký dở). Ảnh mới là JOURNAL_IMAGE của nhật ký mới. Test: sao chép thành công, hết quota, ảnh nguồn
    đã ORPHANED.
B3. Editor: khi chèn ảnh, hiện khung giữ chỗ ngay tại vị trí con trỏ với tiến độ tải lên; lỗi thì
    khung đổi thành "Tải ảnh lỗi — Thử lại / Bỏ"; xong thì thay bằng ảnh. Không lưu khung giữ chỗ vào
    JSON nội dung (tự lưu bỏ qua node tạm). Không thêm extension Tiptap ngoài gói đã có.
B4. Ảnh lớp M02 chuyển sang UploadReservation có hạn (F-01): tải dở quá hạn thì giải phóng
    reservedBytes đúng một lần. Test race giải phóng ∥ hoàn tất.

PHẦN C — GIAO DIỆN VÀ TRẢI NGHIỆM (quan trọng nhất với chủ dự án; làm ẩu sẽ bị làm lại)
Nghiệm thu không chỉ là test xanh: phải tự mở trình duyệt đi hết các màn M04 như người dùng thật và
sửa chỗ rối. Áp dụng đủ mục 5.1 của phân công M04. Cụ thể:
- Đi lại các luồng: giáo viên tải lên nhiều tệp (có tệp > 20 MB, tệp bị từ chối), trùng tên, chia sẻ
  cho 2 lớp, đổi phiên bản, thu hồi, thùng rác; soạn nhật ký → chèn ảnh (B3) → xem trước → đăng → sửa →
  đăng lại; học viên mở Tài liệu, Nhật ký, xem PDF/Word/video (tua), tải xuống.
- Mỗi màn có đủ: đang tải (skeleton/MascotLoader), rỗng (hướng dẫn bước tiếp + nút), lỗi (câu dễ hiểu
  + "Thử lại"). Lỗi từ máy chủ hiện bằng chữ tiếng Việt đời thường, không lộ mã (READY, 409, revision).
- Nút mang tên hành động; hộp thoại nguy hiểm ghi rõ hậu quả (ai mất quyền xem gì, hoàn tác được
  không); không đặt hai nút dễ nhầm cạnh nhau; thao tác tại chỗ, không bắt chuyển trang rồi tìm lại.
- Dùng đúng component sẵn có (PageHeader, SectionTabs variant="pills", DataPanel/EmptyState,
  FilterBar, ActionDialog, StatusBadge, FileUploader, FilePreview, QuotaMeter, MascotNotice); màu chỉ
  dùng primary cho điểm nhấn.
- Kiểm ở desktop và 390 px (không tràn ngang, vùng chạm ≥ 44 px, thanh hành động dính dưới), Sáng/Tối/
  Theo thiết bị, vi/en/zh-CN (không sót khóa, chữ Trung không vỡ dòng xấu).
- Chạy axe ở mọi màn M04: 0 lỗi serious/critical.
- Chụp màn hình trước/sau cho mọi chỗ đã sửa: tests/e2e/screenshots/m04-acceptance-*; đính vào PR.
Sửa UI chỉ để làm đúng thiết kế 12.x và mục 5.1; không tự thiết kế lại bố cục. Chỗ nào thấy cần thiết
kế lại thì ghi vào nhật ký mục "Đề xuất UI" kèm ảnh, không tự làm.

PHẦN D — CẬP NHẬT TÀI LIỆU
- docs/02-tong-quan/m04-trang-thai-trien-khai.md: bảng cổng chạy lại (commit, số ca), bảng đối chiếu
  từng AT ghi PASS/FAIL/BLOCKED + tên file test; mục "Thiếu chức năng" cập nhật theo B1–B4. Không ghi
  PASS khi chưa có test. R2 production vẫn ghi "chưa chứng nhận" (cổng E5, không thuộc nhánh này).
- docs/02-tong-quan/m04-nhat-ky-codex.md: việc đã làm, lỗi thật tìm thấy + commit sửa, "Chưa làm, lý do".
- Chỉ khi mọi AT PASS mới đề xuất trong PR sửa AGENTS.md, docs/HUONG-DAN-AI.md, docs/02-tong-quan/
  README.md thành "M04 đã hoàn thành"; chủ dự án quyết định khi merge.

XONG KHI: pnpm lint, typecheck, format:check, test, build, test:integration (toàn bộ), E2E M04 desktop
+ mobile PASS; ghi rõ ca nào chưa chạy và vì sao. Merge dev vào nhánh trước khi mở PR (không rebase,
không force-push). Mở PR vào dev, mô tả: phạm vi, mã AT, lỗi tìm thấy, test đã/chưa chạy, ảnh chụp.
Không tự merge. Câu hỏi nghiệp vụ chưa có trong thiết kế: dừng phần đó, ghi nhật ký, làm phần khác.
```

## 10. Ghi chú

- Nhánh `feat/m04-foundation` là việc đầu tiên. Trước khi nó merge, Codex chỉ đọc tài liệu.
- Mọi thay đổi phân công (đổi người làm, đổi quyền sở hữu file) ghi vào tài liệu này qua PR, không thỏa thuận ngầm.
