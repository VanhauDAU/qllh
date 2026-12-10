# M04 — Nhật ký phía Codex

## 10/12/2026

Đã tạo nhánh `feat/m04-journal` từ `origin/dev` sau PR #64, gộp PR #65 vào nhánh và đối chiếu hợp đồng cập nhật.

Đã có: service + API tạo/tự lưu/đăng/thu hồi/sửa bản đăng/lịch sử/khôi phục/xóa/mẫu/sao chép; ghi chú riêng; lesson hook; completion effect; projection học viên; trang danh sách, trang soạn, tab lớp và tab học viên; menu Nhật ký và thao tác từ buổi Lịch dạy. Tự lưu dùng `expectedVersion`, lệnh tạo/đăng dùng `Idempotency-Key`. Khi đăng, service gán `shareId` trước `publishedAt` trong cùng transaction.

Sau khi gộp PR #65, các cổng đều PASS: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` (230 ca), `pnpm build`, `pnpm test:integration tests/integration/m04-journal.test.ts` (5 ca, gồm race 15.2 mục 7/8) và E2E desktop/mobile 390 px Việt/Sáng, Trung giản thể/Tối (4 ca, axe serious/critical bằng 0). Ảnh ở `tests/e2e/screenshots/m04-journal-*`.

Sau khi chủ dự án xác nhận rõ chỉ viết hàm xử lý hẹn giờ, Codex đã triển khai `publishDueJournals` (không chạy worker). Integration hiện 7 ca PASS, gồm đăng hẹn một lần khi hai lượt quét trùng, hủy hẹn khi tệp không còn READY và đánh dấu ảnh `ORPHANED` khi xóa nháp. Đã chạy lại toàn bộ cổng: lint, typecheck, format:check, unit test, build, integration và E2E đều PASS.

PR #65 đã định dạng 27 file M02/M03 tồn tại trên `dev`; nhánh Nhật ký chỉ gộp thay đổi này, không tự sửa chéo quyền sở hữu.

## Yêu cầu

1. **Nền `isCleanJournalContent` cần so sánh JSON theo cấu trúc thay vì thứ tự khóa.** Trong `backend/domain/src/m04-journal.ts`, hàm hiện dùng `JSON.stringify(content) === JSON.stringify(raw)`. PostgreSQL `jsonb` đổi thứ tự khóa (ví dụ `{type, content}` thành `{content, type}`), nên bản nháp sạch bị báo `CONTENT_UNCLEAN`. Codex đã dùng `normalizeJournalContent` của nền trước khi gọi `assertPublishableContent`, kiểm tra `removed` rỗng; ca tích hợp đăng/chia sẻ hiện PASS. Vẫn đề nghị Claude sửa nguyên nhân gốc trong file nền và thêm test roundtrip qua PostgreSQL.

2. **Route nhận lịch hẹn chưa mở.** Chủ dự án đã xác nhận triển khai `publishDueJournals` trong service (không chạy worker); hàm và integration test đã có. Auto-review vẫn từ chối mở route `POST /api/m04/journals/{id}/schedule` vì worker chưa được chạy, nếu nhận lịch ngay thì có thể không bao giờ tự đăng. Route đang từ chối lịch mới; chỉ mở sau khi phần worker vào `dev` và được xác nhận.

## Chưa làm, lý do

- UI/API nhận lịch hẹn chờ phần worker vào `dev` và giải quyết auto-review ở yêu cầu 2. Hàm xử lý lịch đã hoàn thành nhưng chưa có đường nhận lịch mới qua HTTP.
- Chọn tài liệu thật và tải ảnh thật chờ `feat/m04-library` và `feat/m04-storage` vào `dev` theo phân công.
- Ảnh chèn, audio từ vựng, xem/tải đính kèm học viên và sao chép nhật ký có ảnh chờ các nhánh storage/library vào `dev`; hiện `DocumentPicker` vẫn là stub của nền.
