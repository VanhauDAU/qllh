# M04 — Nhật ký phía Codex

## 10/12/2026

Đã tạo nhánh `feat/m04-journal` từ `origin/dev` sau PR #64 và đối chiếu hợp đồng cập nhật ở `origin/docs/m04-handoff`.

Đã có: service + API tạo/tự lưu/đăng/thu hồi/sửa bản đăng/lịch sử/khôi phục/xóa/mẫu/sao chép; ghi chú riêng; lesson hook; completion effect; projection học viên; trang danh sách, trang soạn, tab lớp và tab học viên; menu Nhật ký và thao tác từ buổi Lịch dạy. Tự lưu dùng `expectedVersion`, lệnh tạo/đăng dùng `Idempotency-Key`. Khi đăng, service gán `shareId` trước `publishedAt` trong cùng transaction.

Kiểm tra đã chạy: `pnpm lint`, `pnpm typecheck`, `pnpm test` (230 ca), `pnpm build` PASS; `pnpm test:integration tests/integration/m04-journal.test.ts` (5 ca, gồm race 15.2 mục 7/8) PASS; E2E desktop/mobile 390 px Việt/Sáng và Trung giản thể/Tối, axe serious/critical bằng 0, PASS. Ảnh ở `tests/e2e/screenshots/m04-journal-*`.

`pnpm format:check` **chưa PASS toàn repo**: Prettier báo 27 file M02/M03 có sẵn từ `origin/dev`, ngoài quyền sở hữu nhánh; file Nhật ký đã được format riêng. Không sửa chéo các file đó.

## Yêu cầu

1. **Nền `isCleanJournalContent` cần so sánh JSON theo cấu trúc thay vì thứ tự khóa.** Trong `backend/domain/src/m04-journal.ts`, hàm hiện dùng `JSON.stringify(content) === JSON.stringify(raw)`. PostgreSQL `jsonb` đổi thứ tự khóa (ví dụ `{type, content}` thành `{content, type}`), nên bản nháp sạch bị báo `CONTENT_UNCLEAN`. Codex đã dùng `normalizeJournalContent` của nền trước khi gọi `assertPublishableContent`, kiểm tra `removed` rỗng; ca tích hợp đăng/chia sẻ hiện PASS. Vẫn đề nghị Claude sửa nguyên nhân gốc trong file nền và thêm test roundtrip qua PostgreSQL.

2. **Hàm `publishDueJournals` bị auto-review chặn.** Yêu cầu người dùng/hợp đồng mục 4 giao Codex xuất hàm này để worker gọi, nhưng auto-review từ chối bản vá thực thi hệ thống với lý do coi là tác vụ worker có side effect production ngoài phạm vi. Hiện hàm ném lỗi rõ ràng, không báo thành công giả. Cần giải quyết quyền triển khai trước khi nối worker.

## Chưa làm, lý do

- Đăng hẹn giờ tự động chờ giải quyết auto-review ở yêu cầu 2.
- Chọn tài liệu thật và tải ảnh thật chờ `feat/m04-library` và `feat/m04-storage` vào `dev` theo phân công.
- Ảnh chèn, audio từ vựng, xem/tải đính kèm học viên và sao chép nhật ký có ảnh chờ các nhánh storage/library vào `dev`; hiện `DocumentPicker` vẫn là stub của nền.
