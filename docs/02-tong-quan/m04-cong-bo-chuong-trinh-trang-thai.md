# Công bố chương trình — trạng thái triển khai

Ngày 12/12/2026. Theo [thiết kế](m04-cong-bo-chuong-trinh-thiet-ke.md) và [ADR 0015](../adr/0015-cong-bo-chuong-trinh-snapshot.md). Nhánh `feat/m04-program-publication`, nền `dev` tại `7cca097` (đã gồm chế độ dạy, bài nộp và bài tập M05).

**Trạng thái:** mã và kiểm thử trên máy đã xong. Chưa chạy CI, chưa triển khai, chưa có người dùng thật thử. Mọi kiểm thử dùng database, kho tệp và hộp thư tách riêng với dữ liệu giả.

## Thay đổi giáo viên và học viên sẽ thấy

- Giáo án tự lưu **không còn hiện ngay** cho học viên. Giáo viên bấm **Công bố** hoặc hẹn giờ (trước buổi, khi bắt đầu, khi hoàn thành, ngày giờ cụ thể).
- Nội dung học viên đang xem trước ngày cập nhật vẫn mở, được giữ thành “bản 1”.
- **Các bước dạy thành nội bộ.** Trước đây học viên xem được; từ bản này chỉ giáo viên thấy. Không có bước nào bị xóa khỏi bản soạn. Nếu có phần dành cho học viên nằm trong các bước dạy, giáo viên chép sang “Nội dung chính” rồi bấm Cập nhật. Cần báo giáo viên việc này khi phát hành.
- Công bố, ẩn hay hẹn nội dung không đổi quyền xem tài liệu và không giao bài tập.
- Trang dạy (`/giaovien/buoi-hoc/…`) dùng cùng trình soạn, có cùng trạng thái và nút công bố.

## Đối chiếu tiêu chí nghiệm thu

Viết tắt: **PUB** `tests/integration/m04-program-publication.test.ts`, **RACE** `m04-program-races.test.ts`, **SCALE** `m04-program-scale.test.ts`, **UNIT** `tests/unit/m04-program-publication.test.ts`, **E2E** `tests/e2e/m04-program-publication.spec.ts` (máy tính và điện thoại), **UI** `tests/e2e/m04-lesson-program.spec.ts`.

| Mã   | Kết quả | Bằng chứng                                                                                                                   |
| ---- | ------- | ---------------------------------------------------------------------------------------------------------------------------- |
| AC01 | PASS    | PUB “tự lưu 20 buổi… không mở nội dung nào”                                                                                  |
| AC02 | PASS    | PUB AC01, AC11; UI ca học viên kiểm không có tên bài của bản soạn                                                            |
| AC03 | PASS    | PUB AC03 (API và SQL); UNIT năm trường; E2E đọc mọi phản hồi API và HTML của học viên; bản in học viên dựng từ bản chốt      |
| AC04 | PASS    | PUB AC04, EX04, EX50; RACE “lưu ↔ công bố”; E2E E10 (mất phản hồi, chỉ một bản và một dòng nhật ký)                          |
| AC05 | PASS    | PUB AC05, EX14/EX62; E2E E03                                                                                                 |
| AC06 | PASS    | PUB AC06, EX08, EX09; E2E E04                                                                                                |
| AC07 | PASS    | PUB AC07, EX19/EX20, EX24–EX27; UNIT mốc mở                                                                                  |
| AC08 | PASS    | PUB AC08, EX35; RACE “hai worker cùng lượt”                                                                                  |
| AC09 | PASS    | PUB AC09, EX11–EX13, EX31–EX34, EX69; RACE hủy/ẩn, kết thúc lớp, khóa workspace                                              |
| AC10 | PASS    | PUB AC10 (tối đa 50, cả lô hoặc không); E2E E07                                                                              |
| AC11 | PASS    | PUB AC11/EX70; E2E E09                                                                                                       |
| AC12 | PASS    | E2E E08; PUB EX45                                                                                                            |
| AC13 | PASS    | PUB AC13, EX38–EX42; SCALE EX39 (đã hoàn thành khóa); E2E E11                                                                |
| AC14 | PASS    | E2E E06; `tests/e2e/m04-multi-device.spec.ts`; PUB EX04                                                                      |
| AC15 | PASS    | PUB AC15; E2E E01, E08 (màn học viên đang mở tự đổi)                                                                         |
| AC16 | PASS    | RACE “chuyển dữ liệu cũ”; diễn tập bên dưới; ghi chú phát hành ở trên                                                        |
| AC17 | PASS    | UI ca học viên; E2E E01, E08, E11                                                                                            |
| AC18 | PASS    | UI: 360/390/768/1440 px, Sáng/Tối, VI/EN/中文, axe WCAG A/AA, không tràn ngang; E2E thao tác bằng bàn phím trong hộp công bố |
| AC19 | PASS    | lint, typecheck, format, đơn vị, tích hợp, build và E2E đạt trên máy, xem “Kiểm thử đã chạy”. CI chưa chạy (AC20)            |
| AC20 | NOT RUN | CI, cổng deploy, smoke sau deploy và kiểm tra backup production chưa chạy: cần PR và chủ dự án duyệt phát hành               |
| AC21 | PASS    | ADR 0015, Q06 của thiết kế ADR 0013, realtime, M05, AGENTS.md và tài liệu này                                                |

## Kiểm thử đã chạy

Chạy trên nền `e664943`, ngày 12/12/2026. Sau đó nhánh nhận thêm PR #153 (trạng thái mạng, 5 tệp, không xung đột); trên nền `7cca097` mới chạy lại lint, typecheck, format, kiểm thử đơn vị và build, chưa chạy lại tích hợp và E2E:

| Lệnh                                                        | Kết quả                                    |
| ----------------------------------------------------------- | ------------------------------------------ |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check`          | Sạch                                       |
| `pnpm test`                                                 | 57 tệp, 493/493 đạt                        |
| Tích hợp, trừ `foundation.test.ts`                          | 37 tệp, 360/360 đạt                        |
| `foundation.test.ts`, bản sao tạm trỏ sang cổng hộp thư thử | 5/5 đạt                                    |
| `pnpm build`                                                | Đạt                                        |
| E2E toàn bộ trên bản build, có worker                       | 96 đạt, 13 bỏ qua theo cấu hình ca, 1 hỏng |

Ca hỏng là `m05-assignments.spec.ts` “bài tập của buổi”: bộ chọn khớp cả nút “Quay lại {trang trước}” có chứa tên bài. Đã sửa bộ chọn rồi chạy lại riêng tệp đó trên máy tính: 3/3 đạt. Không chạy lại toàn bộ E2E sau khi sửa vì chỉ đổi mã kiểm thử.

### Hiệu năng

Máy phát triển, PostgreSQL trong Docker, lớp 200 buổi, mỗi giáo án khoảng 8.000 ký tự, gọi thẳng service (không tính mạng và trình duyệt):

| Thao tác                              | Thời gian | Ngưỡng |
| ------------------------------------- | --------- | ------ |
| Giáo viên mở danh sách 200 buổi (p95) | 68 ms     | 300 ms |
| Giáo viên mở một giáo án (p95)        | 5 ms      | 300 ms |
| Học viên mở lộ trình (p95)            | 4 ms      | 300 ms |
| Học viên mở một buổi (p95)            | 2 ms      | 300 ms |
| Công bố một lô 50 buổi (một lần đo)   | 466 ms    | 5 giây |

### Diễn tập chuyển dữ liệu

Chạy trên nền `dev` `e0aa4bd`, trước khi gộp PR #152 và đổi số migration từ `…0001` sang `…0002` (SQL chỉ khác nhãn mã yêu cầu trong nhật ký). Database mới, 5 lớp × 200 buổi đủ bốn trạng thái, rồi áp migration `202612240002_m04_program_publication`:

| Số liệu                                       | Kỳ vọng | Thực tế |
| --------------------------------------------- | ------- | ------- |
| Bản soạn còn nguyên (kể cả bước dạy, ghi chú) | 800     | 800     |
| Bản chốt của buổi, đang mở                    | 450     | 450     |
| Bản chốt tổng quan lớp                        | 3       | 3       |
| Bản chốt chứa bước dạy hoặc ghi chú riêng     | 0       | 0       |
| Lịch hẹn tự sinh                              | 0       | 0       |

Cả lệnh migrate mất khoảng 1 giây. Migration chạy trong một transaction và tự hủy nếu số đếm lệch. Đã sao lưu rồi khôi phục sang database khác: số liệu giống hệt.

**Chưa làm:** chạy thử trên bản sao dữ liệu production. Số liệu thật lấy từ dòng thông báo của migration khi triển khai.

## Rủi ro và cách lùi

- Migration đánh dấu `@rollback unsafe`: máy chủ **không tự quay về image trước** khi deploy lỗi. Bản cũ ghi trạng thái buổi mà không biết tới lịch chờ. Dù vậy các hàm SQL cũ đã được viết lại nên bản cũ cũng không đọc được bản soạn.
- Ưu tiên sửa tiếp trên bản mới. Nếu buộc phải lùi: dừng ghi, khôi phục bản chụp trước migration (mất dữ liệu ghi sau bản chụp), giữ database cũ để đối chiếu. Chủ dự án quyết định.
- Khi triển khai phải dừng worker cũ trước khi migrate, rồi khởi động web và worker mới cùng lúc.
- Hẹn giờ phụ thuộc worker: worker dừng thì nội dung mở trễ, không mất; khi chạy lại sẽ bắt kịp. Học viên thấy “Đang chờ mở” trong lúc chờ.
- Lịch hẹn lỗi hoặc bị hệ thống hủy chỉ báo trong tab Chương trình (bộ lọc “Lịch công bố lỗi hoặc bị hủy”), không gửi thông báo chuông (D20).

## Việc sau khi triển khai

1. Thử trên workspace test: soạn không lộ → công bố → sửa không lộ → ẩn → hẹn → worker mở.
2. Kiểm tra bản chụp database trước migration và bản sao R2.
3. Gửi giáo viên ghi chú phát hành về các bước dạy.
