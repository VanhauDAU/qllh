# M04 — Trạng thái triển khai và nghiệm thu

Ngày 10/12/2026. Trạng thái: **chưa nghiệm thu hoàn tất**. Các nhánh chức năng chính đã vào `dev`, nhưng cổng M04 ở [thiết kế chi tiết mục 1](m04-thiet-ke-chi-tiet.md#1-mục-tiêu-và-cổng-hoàn-thành) yêu cầu bằng chứng đầy đủ cho AT-019–023, phần M04 của AT-004/005/035/036 và các race ở mục 15.2. Bảng dưới đây chỉ ghi những gì đã kiểm được, không suy ra PASS toàn bộ từ việc test hiện có chạy xanh.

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

## Thiếu chức năng hoặc bằng chứng vận hành

- `scripts/backup.sh` chưa tạo manifest đếm object/byte, dù thiết kế mục 2.2 và AT-020 yêu cầu. `BackupRunSummary.manifestStatus` hiện được ghi `NULL`. Không thể chứng nhận backup M04 hoặc diễn tập khôi phục trên R2 từ lượt kiểm local này.
- `createJournal` còn chặn sao chép nhật ký có ảnh bằng `IMAGE_COPY_REQUIRES_STORAGE` vì thiếu hợp đồng sao chép object kèm dự trữ quota; xem [nhật ký Codex](m04-nhat-ky-codex.md).
- Editor chung chưa có placeholder ảnh và tiến độ tại vị trí chèn; xem [nhật ký Codex](m04-nhat-ky-codex.md).
- Chuyển ảnh lớp M02 sang dự trữ có hạn được hoãn; xem [nhật ký Claude](m04-nhat-ky-claude.md).
- Chưa chứng nhận R2 production. Cổng production E5 là bước riêng, không được suy ra từ test RustFS local.

**Kết luận:** chưa đánh dấu M04 hoàn thành. Bổ sung các ca còn thiếu, sửa các lệch chức năng/backup ở trên, chạy lại toàn bộ cổng và mở PR nghiệm thu vào `dev` để chủ dự án duyệt/merge theo [phân công M04](m04-phan-cong.md#8-quy-trình-vận-hành-mỗi-pr).
