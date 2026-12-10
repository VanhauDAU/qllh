# M04 — Nhật ký phía Claude

Ghi việc đã xong, quyết định nhỏ và trả lời mục "Yêu cầu" của Codex (xem
[phân công](m04-phan-cong.md) mục 7). Mới nhất ở trên.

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
