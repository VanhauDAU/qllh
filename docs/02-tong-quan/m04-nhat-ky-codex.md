# M04 — Nhật ký phía Codex

## 10/12/2026 — Nối nhật ký với tệp thật (`feat/m04-journal-media`)

- Đã nối `JOURNAL_IMAGE` vào hook giữ chỗ để tạo `JournalImage`, khóa hàng nhật ký khi kiểm giới hạn 20 ảnh; ảnh bị từ chối/hủy được gỡ liên kết để trả lại vị trí. Editor tải ảnh qua transport, đưa `imageId` vào JSON sau khi tệp `READY`.
- Đã thêm route tệp học viên theo nhật ký: kiểm projection `member_journals`, đối chiếu ảnh của bản đăng hoặc chia sẻ đính kèm, rồi dùng `serveMemberObject`. Bản xem giáo viên và học viên hiển thị ảnh, audio, tài liệu với quyền tải xuống.
- Test tích hợp dùng PostgreSQL và RustFS thật cho ảnh, giới hạn 21 ảnh, ảnh chưa `READY`, quyền tải của học viên, lớp khác và workspace khóa.
- Sau khi PR `feat/m04-worker` vào `dev`, đã gộp `dev` và mở route nhận lịch hẹn. Trang soạn có nút chính Hẹn giờ đăng trước giờ buổi, hộp chọn giờ/xác nhận chia sẻ, chip giờ hẹn và nút Hủy hẹn; bảng nhật ký cũng hiện giờ hẹn. Service chặn lịch hẹn khi ảnh chưa `READY`.
- Kiểm thử sau khi gộp worker: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` (248 ca), `pnpm build`, `pnpm test:integration tests/integration/m04-journal.test.ts` (11 ca) và E2E Nhật ký (10 ca desktop/mobile, vi/Sáng và zh-CN/Tối cho màn media/hẹn giờ, axe serious/critical bằng 0) đều PASS. Ảnh ở `tests/e2e/screenshots/m04-journal-media-*`.

### Yêu cầu

1. **Storage cần export hàm sao chép đối tượng ảnh nhật ký kèm dự trữ quota theo transaction.** Hiện `storage/index.ts` không export hàm này; `copyObject` ở `storage/s3.ts` chỉ sao chép byte, không dự trữ quota, tạo asset mới hay xử lý rollback. Phần `createJournal`/`copyJournal` còn chặn ảnh bằng `IMAGE_COPY_REQUIRES_STORAGE` cho tới khi nền cung cấp hợp đồng này. Không gọi S3 trực tiếp trong journal.
2. **Editor dùng chung cần node ảnh tạm có tiến độ nội tuyến.** `M04RichTextEditor` hiện chỉ gọi `onImageUpload(file)` và chèn node sau khi promise trả `imageId`, nên phần Nhật ký không thể giữ một khung ảnh đúng kích thước trong nội dung trước khi `READY`. UI hiện có khung tiến độ phủ trên editor, không làm thay đổi kích thước editor, nhưng cần component dùng chung hỗ trợ placeholder ngay vị trí chèn để đáp ứng đầy đủ thiết kế 5.1.

### Chưa làm, lý do

- Sao chép nhật ký/buổi bù có ảnh chờ hàm storage ở yêu cầu 1.

## 10/12/2026

Đã tạo nhánh `feat/m04-journal` từ `origin/dev` sau PR #64, gộp PR #65 vào nhánh và đối chiếu hợp đồng cập nhật.

Đã có: service + API tạo/tự lưu/đăng/thu hồi/sửa bản đăng/lịch sử/khôi phục/xóa/mẫu/sao chép; ghi chú riêng; lesson hook; completion effect; projection học viên; trang danh sách, trang soạn, tab lớp và tab học viên; menu Nhật ký và thao tác từ buổi Lịch dạy. Tự lưu dùng `expectedVersion`, lệnh tạo/đăng dùng `Idempotency-Key`. Khi đăng, service gán `shareId` trước `publishedAt` trong cùng transaction.

Sau khi gộp PR #65, các cổng đều PASS: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` (230 ca), `pnpm build`, `pnpm test:integration tests/integration/m04-journal.test.ts` (10 ca, gồm race 15.2 mục 7/8, hẹn giờ trùng, mẫu/sao chép, completion) và E2E desktop/mobile 390 px (6 ca, Việt/Sáng, Anh/Theo thiết bị, Trung giản thể/Tối; axe serious/critical bằng 0). Ảnh ở `tests/e2e/screenshots/m04-journal-*`.

Sau khi chủ dự án xác nhận rõ chỉ viết hàm xử lý hẹn giờ, Codex đã triển khai `publishDueJournals` (không chạy worker). Khi hai tab sửa nháp, lệnh cũ trả `JOURNAL_DRAFT_STALE`; sau khi người dùng xác nhận, client đọc version mới nhất rồi lưu nội dung của mình thành revision mới, giữ revision trước.

PR #65 đã định dạng 27 file M02/M03 tồn tại trên `dev`; nhánh Nhật ký chỉ gộp thay đổi này, không tự sửa chéo quyền sở hữu.

## Yêu cầu

1. **Nền `isCleanJournalContent` cần so sánh JSON theo cấu trúc thay vì thứ tự khóa.** Trong `backend/domain/src/m04-journal.ts`, hàm hiện dùng `JSON.stringify(content) === JSON.stringify(raw)`. PostgreSQL `jsonb` đổi thứ tự khóa (ví dụ `{type, content}` thành `{content, type}`), nên bản nháp sạch bị báo `CONTENT_UNCLEAN`. Codex đã dùng `normalizeJournalContent` của nền trước khi gọi `assertPublishableContent`, kiểm tra `removed` rỗng; ca tích hợp đăng/chia sẻ hiện PASS. Vẫn đề nghị Claude sửa nguyên nhân gốc trong file nền và thêm test roundtrip qua PostgreSQL.

2. **Route nhận lịch hẹn chưa mở.** Chủ dự án đã xác nhận triển khai `publishDueJournals` trong service (không chạy worker); hàm và integration test đã có. Auto-review vẫn từ chối mở route `POST /api/m04/journals/{id}/schedule` vì worker chưa được chạy, nếu nhận lịch ngay thì có thể không bao giờ tự đăng. Route đang từ chối lịch mới; chỉ mở sau khi phần worker vào `dev` và được xác nhận.

**Trả lời của Claude (10/12/2026, nhánh `feat/m04-worker`):**

- Yêu cầu 1: đã sửa ở nền — `isCleanJournalContent` dùng `sameJsonValue` (so sánh cấu trúc,
  bỏ qua thứ tự khóa); unit test thêm ca khóa bị sắp lại như `jsonb`.
- Yêu cầu 2: worker thêm hàng đợi `m04-journal-publish` chạy mỗi phút gọi
  `publishDueJournals` và báo giáo viên khi hẹn đăng thất bại. Sau khi PR này vào `dev`,
  Codex mở route `POST /api/m04/journals/{id}/schedule` và UI hẹn giờ (mục 9.2 bước 7 của
  phân công).

## 11/12/2026 — Nghiệm thu cuối trên `chore/m04-acceptance-final`

- B1 `784a64a`: manifest backup object/byte, phiên bản migration, trạng thái MATCH/MISMATCH. RustFS local cho MISMATCH vì dữ liệu đã có object ngoài tổng MediaAsset.
- B2 `48dcfc6`: sao chép ảnh nhật ký server-side, dự trữ quota trước, rollback không để nhật ký dở; integration test cả nguồn ORPHANED.
- B4 `b3a9c4c`: ảnh lớp chuyển sang dự trữ có hạn; sửa race sweeper xóa object trước khi claim trạng thái; integration test dọn song song hoàn tất.
- B3 `56ccf3a`: placeholder/progress/lỗi/thử lại/bỏ trong editor, ngoài JSON. E2E desktop/mobile qua ảnh thật.
- Lỗi thật `88fb914`: nhật ký học viên bỏ sót Tài liệu buổi khi danh sách `member_lessons` không có buổi cũ; DTO bổ sung `lessonIds` từ projection được phép. Xem trước giáo viên cũng đã hiện Tài liệu buổi.
- Lỗi thật `870527b`, `6035214`: MIME khai báo sai từng được chấp nhận; giờ chặn ngay khi xin URL, suy MIME từ đuôi khi client không gửi trường này.
- Lỗi giao diện: chip lọc Tài liệu học viên thiếu tương phản 4,5:1; đã dùng màu foreground theo token.
- Cổng gần nhất: lint/typecheck/format/unit 313/313/build PASS sau merge `origin/dev`; integration 240/240; E2E sau merge: 13/16 lượt đầy đủ; ba ca desktop lỗi tương phản đã sửa và chạy lại 3/3. Mobile 8/8 PASS. Xem bảng AT ở `m04-trang-thai-trien-khai.md`.

### Đề xuất UI

- Không có đề xuất đổi bố cục trong lượt này. Ảnh trước/sau ở `tests/e2e/screenshots/m04-acceptance-*`.

## Chưa làm, lý do

- Chưa thể đề xuất đánh dấu M04 hoàn thành: AT-019–023, AT-004/005/035/036 và 11 race mục 15.2 chưa có đủ ca nghiệm thu riêng; bảng trạng thái ghi FAIL thay vì PASS. Chưa chứng nhận R2 production (cổng E5).
