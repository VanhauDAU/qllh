# M04 — Trạng thái triển khai và nghiệm thu

Ngày 11/12/2026. Trạng thái: **được chủ dự án đánh dấu hoàn thành**; bằng chứng AT vẫn chưa đầy đủ, không coi các mục FAIL bên dưới là PASS. Các nhánh chức năng chính đã vào `dev`, nhưng cổng M04 ở [thiết kế chi tiết mục 1](m04-thiet-ke-chi-tiet.md#1-mục-tiêu-và-cổng-hoàn-thành) yêu cầu bằng chứng đầy đủ cho AT-019–023, phần M04 của AT-004/005/035/036 và các race ở mục 15.2. Bảng dưới đây chỉ ghi những gì đã kiểm được, không suy ra PASS toàn bộ từ việc test hiện có chạy xanh.

## Thay đổi sau hoàn thành: nhật ký → nhận xét (ADR 0013, 11/12/2026)

Nhật ký buổi học đã được **xóa hẳn** và thay bằng Nhận xét theo buổi (đợt 2 của [thiết kế Nhận xét · Chương trình · Tiến độ](m04-nhan-xet-chuong-trinh-thiet-ke.md), nhánh `feat/m04-lesson-feedback`). Vì vậy:

- AT-023 (nhật ký) **không còn áp dụng**. Các test `m04-journal.test.ts`, `m04-rich-text-view.test.tsx`, `m04-journal-content.test.ts` và E2E `m04-journal.spec.ts` đã bị xóa. Bằng chứng thay thế cho nhận xét nằm ở `tests/integration/m04-feedback.test.ts` (tự lưu có phiên bản, buổi chưa mở, ngoài roster, RLS khác workspace, workspace khóa, cần lưu điểm danh trước khi gửi, học viên chỉ thấy bản đã gửi của mình, sửa chỉ lộ ra khi gửi lại, hủy buổi thì ẩn, đếm “Cần nhận xét”) và các ca nhận xét trong `m04-worker.test.ts` / `m04-foundation.test.ts`.
- B2, B3 bên dưới là ghi chép lịch sử; mã liên quan đã bị gỡ.
- AT-019: ca “ảnh nhật ký 20 MB” không còn vì `JOURNAL_IMAGE` không còn là mục đích tải lên; ca nghiệm thu dùng `DOCUMENT_FILE`.
- AT-035/036: phần rich text nhật ký không còn; nhận xét là văn bản thường.

## Chương trình thay tab Tài liệu của lớp (ADR 0013 đợt 3, 12/12/2026)

Tab **Tài liệu** trong chi tiết lớp (giáo viên và học viên) được thay bằng tab **Chương trình**; `?tab=tai-lieu` tự chuyển sang `chuong-trinh`. Tài liệu chia sẻ cho cả lớp nằm ở mục “Tổng quát”, tài liệu buổi nằm trong từng buổi (vẫn dùng `LessonDocumentsSection`/`MemberDocumentsList`, không đổi quy tắc chia sẻ M04). Trường “Kế hoạch buổi” cũ (`Lesson.plan`) đã được migration chép sang `LessonPlan.content` rồi xóa. Bằng chứng: `tests/integration/m04-lesson-plan.test.ts`, `tests/unit/m04-lesson-plan.test.ts`.

## Công bố chương trình (ADR 0015, 12/12/2026)

Giáo án và tổng quan lớp tách thành bản soạn và bản học viên đọc. Mô tả ở mục “Chương trình thay tab Tài liệu” phía trên vẫn đúng về bố cục, nhưng học viên không còn đọc thẳng `LessonPlan`. Bảng tiêu chí, bằng chứng và việc còn lại: [trạng thái công bố chương trình](m04-cong-bo-chuong-trinh-trang-thai.md).

## Bằng chứng chạy trên `dev`

Worktree nghiệm thu tạo từ `origin/dev` tại `1d1306d`, sau đó gộp `origin/dev` mới tại `7a1c8f0` (PR #81) , `8768474` (PR #82/#85) và `da87665` (PR #87). PostgreSQL và RustFS local đang chạy; lượt integration cuối đặt `VIRUS_SCANNER=none` theo ADR 0007. Không dùng dữ liệu thật. Đã chạy:

| Cổng                                                                    | Kết quả                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                                                             | PASS                                                                                                                                                                                                                                            |
| `pnpm typecheck`                                                        | PASS (7 package, chạy lại trên `da87665`)                                                                                                                                                                                                       |
| `pnpm format:check`                                                     | PASS                                                                                                                                                                                                                                            |
| `pnpm test`                                                             | PASS, 258/258 sau khi gộp PR #87                                                                                                                                                                                                                |
| `pnpm test:integration`                                                 | PASS, 207/207 sau khi thêm ca nghiệm thu mới (`VIRUS_SCANNER=none`)                                                                                                                                                                             |
| `pnpm test:integration tests/integration/m04-acceptance-access.test.ts` | PASS, 1/1: Range 206 và thu hồi quyền ở yêu cầu kế tiếp                                                                                                                                                                                         |
| `pnpm build`                                                            | PASS (chạy lại trên `da87665`)                                                                                                                                                                                                                  |
| E2E M04 trên build production, 1 worker, desktop/mobile                 | Sau khi gộp `da87665`: 14/16 PASS trong lượt đầy đủ; 2 ca hẹn đăng đổi bố cục đã được cập nhật test và chạy lại PASS 2/2 trên desktop/mobile. Test đợi metadata trước axe và bảo đảm CORS RustFS local chứa origin đang chạy trước khi tải ảnh. |

E2E hiện có kiểm giao diện Việt/Anh/Trung giản thể, Sáng/Tối/Theo thiết bị, mobile 390 px và axe ở các màn được ghé. Chưa chạy E2E chéo đầy đủ theo ma trận thiết kế. CORS của RustFS local là tài nguyên dùng chung; ca upload E2E bổ sung origin của worktree mà vẫn giữ origin cũ. Chưa kiểm R2 production.

## Đối chiếu tiêu chí

| Tiêu chí         | Bằng chứng hiện có                                                                                                            | Còn thiếu để ký PASS toàn bộ                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AT-019           | `m04-storage.test.ts`: đổi đuôi EXE, macro DOCX, byte khai báo sai, chưa READY, quota đồng thời; unit định dạng/giới hạn      | Ca nghiệm thu riêng cho MIME giả, GIF/MP4 vượt byte, giới hạn ảnh nhật ký 20 MB; race chốt/dự trữ lặp ≥20 lần                                                       |
| AT-020           | Range 206 trong test storage; `m04-acceptance-access.test.ts` chứng minh thu hồi rồi Range kế tiếp bị từ chối                 | URL ký tải xuống hết hạn 60 giây, object thiếu và đối soát, multipart bỏ dở giải phóng đúng một lần, lỗi S3 khi xóa và thử lại; manifest backup object/byte khớp DB |
| AT-021           | `m04-library.test.ts`: cây thư mục, vòng lặp, trùng tên, phiên bản, sao chép/thùng rác                                        | V2 bị từ chối mà V1 vẫn dùng, sao chép hết quota không đổi bộ đếm, race di chuyển chéo lặp ≥20 lần                                                                  |
| AT-022           | `m04-library.test.ts`: V1 chia sẻ cho A/B, V2 cho C; thu hồi A không ảnh hưởng B/C, quyền học viên                            | Di chuyển tài liệu vẫn giữ quyền; gỡ khỏi buổi không thu hồi; khôi phục từ thùng rác không tự chia sẻ lại; race chia sẻ trùng/thu hồi đồng thời                     |
| AT-023           | `m04-journal.test.ts`, `m04-worker.test.ts` và E2E kiểm nháp, chia sẻ, tệp READY, học viên, hẹn đăng, hủy buổi ở một số luồng | Bộ test nghiệm thu từng ý về ghi chú riêng/API DTO, XSS, bản đăng cũ, khôi phục buổi; race 7/8/10 lặp ≥20 lần và hẹn giờ end-to-end đủ ca thất bại                  |
| AT-004/005 (M04) | Test RLS/projection ở `m04-foundation.test.ts`; một số quyền khác lớp và workspace khóa                                       | Ma trận API tài liệu/nhật ký/ảnh/phiên bản, giáo viên khác workspace, mọi lệnh ghi khi khóa và job khi khóa                                                         |
| AT-035/036 (M04) | Storage test bỏ EXIF; kiểm mã không thấy `dangerouslySetInnerHTML` dưới `frontend/src/features/m04`                           | Ca CSV/tên tệp escape và bộ ca XSS/renderer đầy đủ ở API/E2E                                                                                                        |
| Race 15.2        | Một số race được thử trong test hiện có                                                                                       | Chưa có bộ 11 race độc lập, chạy đồng thời thật và lặp theo phân công nghiệm thu                                                                                    |

## Lượt nghiệm thu `chore/m04-acceptance-final` — 11/12/2026

Nhánh tạo từ `origin/dev` tại `7b069c0`, sau đó gộp `origin/dev` tại `41c3644`. Bảng dưới là kết quả **trên nhánh này**, không thay kết luận cổng production. Các ca E2E chạy trên web 3100, PostgreSQL và RustFS local; 10/16 PASS ở lượt đầu, sáu ca còn lại PASS khi chạy lại riêng desktop/mobile sau khi sửa test theo UI hiện tại và tương phản màu. Chưa có một lượt 16/16 duy nhất sau các sửa cuối.

| Cổng                    | Kết quả           | Bằng chứng                                                                                                                                                         |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm lint`             | PASS              | Chạy trên nhánh trước cập nhật tài liệu                                                                                                                            |
| `pnpm typecheck`        | PASS              | 7 package                                                                                                                                                          |
| `pnpm format:check`     | PASS              | Chạy trên nhánh trước cập nhật tài liệu                                                                                                                            |
| `pnpm test`             | PASS              | 313/313                                                                                                                                                            |
| `pnpm build`            | PASS              | Build production sau sửa giao diện                                                                                                                                 |
| `pnpm test:integration` | PASS              | 240/240, 29 file sau khi gộp `origin/dev`                                                                                                                          |
| E2E M04                 | PASS theo từng ca | Sau merge `origin/dev`: 13/16 lượt đầy đủ; ba ca desktop lỗi tương phản màu đã sửa và chạy lại 3/3. Mobile 8/8 PASS. Ảnh `tests/e2e/screenshots/m04-acceptance-*`. |

| Mã                 | Trạng thái | File test / lý do chưa PASS toàn bộ                                                                                                                                                          |
| ------------------ | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AT-019             | FAIL       | `m04-acceptance-at019.test.ts` (8 ca: MIME, giới hạn byte, Office cũ, dự trữ race 20 vòng) và `m04-storage.test.ts`; còn thiếu race chốt/dự trữ 20 vòng trong file nghiệm thu.               |
| AT-020             | FAIL       | `m04-acceptance-access.test.ts`, `m04-storage.test.ts`; chưa có ca URL ký hết hạn 60 giây, object thiếu/đối soát, multipart hết hạn, lỗi S3 khi xóa/thử lại, manifest MATCH từ fixture sạch. |
| AT-021             | FAIL       | `m04-library.test.ts`; thiếu V2 bị từ chối mà V1 vẫn mở, copy hết quota, race di chuyển chéo 20 vòng.                                                                                        |
| AT-022             | FAIL       | `m04-library.test.ts`; thiếu ma trận di chuyển/gỡ/khôi phục và race chia sẻ/thu hồi trong file nghiệm thu.                                                                                   |
| AT-023             | FAIL       | `m04-journal.test.ts` có B2 và luồng cũ, E2E Nhật ký PASS; thiếu đầy đủ XSS, DTO whitelist và race 7/8/10 20 vòng, hẹn giờ thất bại.                                                         |
| AT-004 (M04)       | FAIL       | `m04-foundation.test.ts`; thiếu ma trận 404 và không lộ metadata cho mọi route/ID.                                                                                                           |
| AT-005 (M04)       | FAIL       | `m04-foundation.test.ts`; thiếu quét mọi route ghi M04 và job khi workspace khóa.                                                                                                            |
| AT-035/036 (M04)   | FAIL       | `m04-storage.test.ts`, `m04-rich-text-view.test.tsx`; thiếu bộ ca CSV/tên tệp/XSS đầy đủ.                                                                                                    |
| Race 15.2 (11 mục) | FAIL       | Mới có một số ca rời rạc và race dự trữ 20 vòng; chưa có 11 ca độc lập, mỗi ca 20 vòng.                                                                                                      |

## Thiếu chức năng hoặc bằng chứng vận hành

- B1: `scripts/backup.sh` đã ghi manifest vào archive và `BackupRunSummary.manifestStatus`; thử với RustFS local cho `MISMATCH` (30 object/3.608.952 byte so với 18 MediaAsset/3.636.020 byte trên dữ liệu local hiện có). Chưa có fixture sạch để chứng minh `MATCH` hoặc diễn tập R2.
- B2: `createJournal` đã sao chép ảnh server-side và dự trữ quota trước; `m04-journal.test.ts` kiểm thành công, hết quota và nguồn `ORPHANED`.
- B3: Editor đã có khung ảnh tạm tại con trỏ, tiến độ, thử lại/bỏ; node tạm nằm ngoài JSON. E2E Nhật ký kiểm lỗi, tiến độ, tự lưu và ảnh thật trên desktop/mobile.
- B4: ảnh lớp M02 có `UploadReservation` 24 giờ; `m02-classrooms-media.test.ts` kiểm dọn song song hoàn tất và giải phóng đúng một lần.
- Chưa chứng nhận R2 production. Cổng production E5 là bước riêng, không được suy ra từ test RustFS local.

**Kết luận:** M04 được đánh dấu hoàn thành theo quyết định trực tiếp của chủ dự án ngày 11/12/2026; các AT FAIL và R2 production chưa chứng nhận vẫn là việc tồn đọng cần theo dõi. Đưa nhánh vào `dev` qua PR, không tự merge theo [phân công M04](m04-phan-cong.md#8-quy-trình-vận-hành-mỗi-pr).
