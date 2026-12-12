# Nhật ký Audit 06 — tối ưu đọc dữ liệu

Nhánh \`refactor/backend-teaching-perf\` tạo từ \`1587059\` trên \`origin/dev\`. Việc phát hành AUD5-03 có nhật ký ở [PR #164](https://github.com/VanhauDAU/qllh/pull/164).

## AUD5-07 · Điểm danh trên trang buổi

- Dùng tham số \`lessonId\` của API ma trận hiện có theo ADR 0014. Máy chủ lọc ngay buổi, nháp, đơn báo vắng và roster đã lưu. Ma trận lớp và chế độ một buổi dùng chung logic dựng cột và ô. Kiểu báo cáo lớp giữ các thống kê toàn lớp, kiểu lưới dùng ở trang buổi mang trường mà bộ xử lý chung cần.
- Ca đối chiếu bao gồm tất cả trường của cột và ô, buổi đã hủy, học viên vào muộn, tạm nghỉ, ngoại lệ roster, đơn báo vắng, bản nháp và workspace khác nhận 404. Buổi DRAFT cho lưới rỗng. Kiểm thử E2E chờ đúng cột của buổi trên đồng hồ giả.

## AUD5-12 · Chương trình học viên

Gom danh sách bài vào \`Map\` theo buổi theo đúng thứ tự projection trả về. Bài riêng không gắn buổi vẫn xem được ở màn Bài tập. Ca tích hợp đọc 200 buổi và kiểm quyền xem bài riêng, đề bài và hạn.

## M05R-06 · Bảng điểm, hàng chờ và màn chấm

- Dùng truy vấn theo lô trong transaction của giáo viên. Truy vấn lọc học viên ngay trong PostgreSQL và truyền danh sách ID bài dưới dạng một tham số mảng. Lần thử dùng Prisma nạp quan hệ lồng nhau báo P2029 ở mẫu 200 × 100.
- Bảng điểm dùng lại \`officialGrade\`. Màn chấm chỉ đọc ID lần nộp hiện hành, tên để xếp thứ tự và các cờ chấm, nháp, đề nghị xem lại. Hàng chờ đọc nháp và đề nghị xem lại theo lô, giữ cả đề nghị gắn với lần nộp trước.
- Đối chiếu DTO và nội dung CSV trên cùng dữ liệu thử, gồm ba chế độ chấm, nộp lại sau khi có điểm, thu hồi, đề nghị xem lại ở lần nộp cũ và lớp kết thúc. Lớp tổng hợp 200 học viên được dựng bằng fixture trong DB thử. Giới hạn sĩ số 100 của ứng dụng được giữ nguyên.

## LEG-02 · Trang chủ

Mốc nửa đêm, ngày mai, bảy ngày và 16 tuần đi theo ngày lịch trong múi giờ người xem. Cả hai trang chủ chỉ tính buổi đã hết giờ và có trạng thái đã công bố hoặc hoàn thành. Khi đọc tài liệu lỗi, khối Tài liệu báo lỗi tại chỗ và có nút **Thử lại**. Ô số tài liệu hiển thị dấu gạch. Nút dùng được bằng bàn phím.

## Số đo trước và sau

Đo service local trên cùng máy arm64 10 CPU/16 GiB, Node 24.19.0, PostgreSQL 18.7, Prisma 7.10.1 và DB thử riêng. Đo tuần tự ở concurrency 1, làm nóng ba lượt rồi ghi 15 lượt mỗi kịch bản. Số truy vấn đếm ở driver PostgreSQL, gồm cả lệnh transaction và thiết lập ngữ cảnh phân quyền. Kích thước tính bằng byte của DTO JSON UTF-8 trước nén. Thời gian tính bằng mili giây, gồm transaction đọc và dựng DTO. Đây là phép đo local ở lớp service.

| Kịch bản                     | Truy vấn trước → sau |   Byte JSON trước → sau | p50 trước → sau (ms) | p95 trước → sau (ms) |
| ---------------------------- | -------------------: | ----------------------: | -------------------: | -------------------: |
| Điểm danh 50 HV × 200 buổi   |              21 → 20 |      2.326.422 → 19.188 |         13,17 → 7,56 |        35,51 → 14,24 |
| Chương trình 200 buổi        |                7 → 7 |         68.865 → 68.865 |        29,52 → 20,12 |        44,53 → 47,08 |
| Bảng điểm 50 × 30            |             314 → 16 |       784.810 → 784.810 |      183,79 → 137,39 |      234,91 → 182,17 |
| Lọc một học viên ở 50 × 30   |             314 → 16 |         22.790 → 22.790 |       179,74 → 21,96 |       273,40 → 50,11 |
| Hàng chờ 50 × 30             |             462 → 15 |       123.605 → 123.605 |      370,12 → 124,76 |      631,62 → 390,90 |
| Màn chấm ở 50 × 30           |              43 → 33 |           5.068 → 5.068 |        15,12 → 27,26 |        19,51 → 40,57 |
| Bảng điểm 200 × 100          |           1.014 → 16 | 10.432.495 → 10.432.495 |  1.342,53 → 1.501,73 |  1.752,50 → 1.809,43 |
| Lọc một học viên ở 200 × 100 |           1.014 → 16 |         76.309 → 76.309 |     1.374,05 → 22,33 |     1.940,14 → 40,41 |
| Hàng chờ 200 × 100           |           1.512 → 15 |   1.579.509 → 1.579.509 |    2.025,09 → 990,24 |  3.037,62 → 1.451,78 |
| Màn chấm ở 200 × 100         |              43 → 33 |         17.868 → 17.868 |        36,60 → 28,71 |        46,37 → 53,04 |

Thử bảng điểm 50 × 30 với 10 lượt đọc đồng thời, một lượt làm nóng và ba lượt đo xen kẽ hai phiên bản. Cả hai bản hoàn tất 30/30 yêu cầu. p50 giảm từ 439,88 xuống 158,86 ms và p95 từ 483,31 xuống 187,46 ms. Truy vấn mỗi yêu cầu giảm từ 314 xuống 16.

Lượt đo riêng xen kẽ hai phiên bản của màn chấm cho p95 28,61 → 25,33 ms ở mẫu 50 × 30 và 31,40 → 34,45 ms ở mẫu 200 × 100. Lượt đo toàn bộ có độ dao động cao hơn.

Hàng chờ 1.000 bài với 900 bài đã trả hết. Bản gốc hết hạn transaction sau 5.113 ms khi đã phát 6.342 truy vấn. Bản mới trả đủ 100 nhóm cần xử lý bằng 15 truy vấn, 45.468 byte. p50 2.949,33 ms và p95 3.359,12 ms trên 3 lượt đo.

Hai truy vấn thô chính của bảng điểm 200 × 100 mất 706 ms và 332 ms trong `EXPLAIN (ANALYZE, BUFFERS)` với quyền giáo viên. Kế hoạch dùng nhiều lượt dò chỉ mục theo khóa ghép, bao gồm 20.000 lượt dò bản nộp và 20.000 lượt dò mỗi loại cờ chấm. Bảng điểm rộng vẫn tạo hơn 10 MB JSON. Số đo tải lớn vượt ngân sách 300 ms đề xuất trong Audit 06. Cân nhắc phương án đọc theo vùng hiển thị khi có thiết kế được duyệt.

## Kiểm thử và ảnh

- Test đỏ ghi nhận sai nửa đêm ngày chuyển DST ở New York và thiếu đường đọc một buổi. Bản cũ đã trả đúng kết quả chương trình trên fixture nên regression cho phần này kiểm parity, còn thay đổi độ phức tạp được kiểm bằng phép đo.
- Ca địa phương dùng \`Asia/Ho_Chi_Minh\`, \`Asia/Shanghai\` và hai ngày đổi DST ở \`America/New_York\`. Bộ kiểm thử ứng dụng dùng DB tạm khác với DB đo để teardown không xóa fixture của phép đo.
- Ảnh Chromium chụp trên cổng 3100 ở 375, 768 và 1280 px, hai giao diện Sáng/Tối, hai locale vi/zh-CN. Mỗi lượt chụp sáu màn (buổi học, trang chủ giáo viên, trang chủ học viên, hàng chờ, bảng điểm, màn chấm).

- Đối chiếu 72/72 cặp cùng kích thước. Có 46 cặp trùng mọi pixel. Các khác biệt còn lại nằm ở số giờ trên thanh đầu trang và vị trí cuộn của thanh tab lớp trong ba ảnh bảng điểm. Sau khi loại đúng các vùng động đã kiểm bằng mắt, 72/72 cặp khớp nội dung.
- Dùng DB thử để gây lỗi đọc tài liệu, kiểm nút cao ít nhất 44 px và bấm Enter để tải lại. Cả vi, en và zh-CN hiện lỗi tại chỗ, không hiện 0 tài liệu và hồi phục đúng khi truy vấn đọc hoạt động lại.

- **PASS** `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm build`. Unit đạt 539/539 với `pnpm test --maxWorkers=2`. Lượt dùng số worker mặc định sau cùng từng hết thời gian ở các ca storage và scanner khi máy đang bận. Lượt chạy lại giữ nguyên timeout của repo.
- **PASS** 45/45 ca tích hợp, gồm điểm danh, công bố chương trình và chấm điểm. E2E trên cổng 3100 đạt 40 ca ở lượt ba bộ liên quan. Hai ma trận hình ảnh có điều kiện sẵn trong repo để chỉ thực thi ở project desktop, mỗi ma trận tự mở các chiều rộng mobile. Sau khi bỏ truy vấn lọc sớm hàng chờ thử nghiệm, chạy lại 45 ca tích hợp và hai ca E2E chấm/trả/đề nghị trên bản build cuối đều đạt.
- **PASS** đối chiếu đầu ra JSON của bảng điểm, hàng chờ, màn chấm và chương trình, cùng nội dung CSV lọc theo học viên và buổi. Hai mẫu tải quan trọng giữ nguyên dung lượng DTO chấm điểm.
- **CHƯA CHẠY** đo tải production, soak dài và kiểm chứng R2 thật. Các lượt đo và ảnh trong đợt này dùng DB và dữ liệu thử local.

## Yêu cầu

- CI PR #164 xác nhận hai ca M05 E2E lỗi vì trùng ID `assignment-kind` và `assignment-todos` trong phạm vi tệp M05 đang được xử lý riêng. Theo dõi ở mục M05R-01. [Log CI](https://github.com/VanhauDAU/qllh/actions/runs/48950427585/job/150556053610)

- Khi mở rộng phạm vi LEG-02, kiểm riêng mốc ngày của biểu đồ ghi danh. Biểu đồ đó hiện còn trừ 24 giờ mỗi ngày và có thể nhảy qua một ngày nếu xem ngay sau nửa đêm sau đợt DST bắt đầu.
- Quy trình kết thúc buổi tiếp tục theo ADR 0014. D11/D13 chờ quyết định của chủ dự án.
