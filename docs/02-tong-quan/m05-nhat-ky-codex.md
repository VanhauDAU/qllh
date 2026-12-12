# M05 — Nhật ký phía Codex

## 12/12/2026 — Bài nộp của học viên (M05-03)

Nhánh `feat/m05-submissions` từ `origin/dev` tại `5c3ce37`. Phạm vi SRS gồm
ASSIGNMENT-007/009/011–013/017–020/027–028, STORAGE-006/040–041 và phần yêu cầu
nộp lại của GRADING-010. Bằng chứng thuộc AT-025 và các tình huống 1, 2, 3, 9,
11 trong mục 15.2 của thiết kế.

- Học viên đọc qua projection và ghi nháp/nộp qua hàm khóa của nền. Lệnh nộp kiểm
  giới hạn cấu hình và tệp READY, rồi đối chiếu giờ PostgreSQL được đóng dấu.
  Tệp lỗi làm giao dịch hủy, giữ lần nộp đang có hiệu lực. Gửi lại cùng
  `Idempotency-Key` trả biên nhận đã có.
- Giáo viên gia hạn nhiều học viên trong một giao dịch. Hai hộp thoại
  `ExtendDueDialog` và `ResubmitDialog` dùng API thật. Hộp thoại nộp lại tự đọc
  yêu cầu đang mở để chuyển sang thao tác hủy. Điểm đã trả vẫn giữ nguyên khi
  mở hoặc hủy yêu cầu.
- Menu và tab Bài tập của học viên dùng cùng danh sách. Trang bài có đề thu gọn,
  tự lưu có phiên bản, bản sao nháp theo phiên và bài nộp đã gửi. Ghi âm tối đa
  10 phút, nghe lại trước khi tải. Tệp dùng khay M04 cho tiến trình, hủy và thử lại.
- Worktree dùng cổng 3100. RustFS local chỉ trả CORS cho cổng 3000 khi kiểm tra.
  Đã bổ sung 3100 và 3200 vào quy tắc PUT của bucket local, giữ quy tắc đang có.
  Việc xác minh tệp trong test gọi trực tiếp hàm của M04 trên fixture.

### Kiểm thử

- Bộ integration M05-03 qua PostgreSQL và RustFS thật. Các tình huống 1, 2, 3, 9,
  11 chạy 20 vòng mỗi ca. Ca 11 kiểm cả hủy lượt tải dở và dọn tệp mồ côi bằng
  hàm purge theo workspace, gồm việc trừ quota đúng một lần.
- E2E trên Chromium desktop và mobile, dùng RustFS thật. Ma trận ảnh danh sách
  và trang bài kiểm 375/768/1280 px, Việt/Sáng và Trung giản thể/Tối. Thư mục
  ảnh tại `tests/e2e/screenshots/m05-submissions`.
- Bộ integration toàn repo có tám lỗi đếm thông báo từ outbox ở M02–M04 tại lần
  chạy ban đầu. Chạy riêng bốn tệp trên checkout gốc `5c3ce37` vẫn tái hiện
  sáu lỗi cùng nhóm. Các ca M05-03 đều qua trong lần chạy toàn repo.
- Hai hộp thoại giáo viên đã được thử với API thật trong một trang kiểm thử
  tạm, bao gồm gia hạn nhiều người, yêu cầu nộp lại và hủy. Chụp ảnh và chạy
  axe ở cùng ba chiều rộng, hai tổ hợp ngôn ngữ/giao diện.
- Ghi âm đã được kiểm bằng MediaRecorder giả ở unit và bằng MediaRecorder thật
  với âm thử trên Chromium desktop/mobile. Micro thực trên Safari/iOS cần thử
  trên thiết bị.

### Yêu cầu

- Sửa mẫu header trong `frontend/next.config.ts` cho `/api/m05/me/files/**` để
  quy tắc nhúng cùng origin của tuyến phục vụ tệp được áp dụng. Hiện header
  chung `X-Frame-Options: DENY` chặn iframe PDF của FilePreview. Trang bài mở PDF
  ở tab mới qua URL kiểm quyền. Các định dạng còn lại vẫn dùng FilePreview.
- Bổ sung thông tin ngữ cảnh bài nộp vào khay tải M04 để lỗi hết quota hiện
  thông điệp cho học viên liên hệ giáo viên. Khay hiện chỉ có thông điệp quản
  lý kho dùng chung. Backend đã loại số liệu quota khỏi lỗi trả cho học viên.
- Bổ sung dọn tệp mất tham chiếu sau khi thay bài vào M05-06 theo STORAGE-040.
  Bài nộp được giữ tiếp tục giữ tham chiếu đang dùng. Ca purge kiểm vòng đời
  M04 với tài sản đã được đánh dấu.
- Rà lại bộ đếm tự thay trong `m05_member_submit` khi giáo viên đã hủy yêu cầu
  nộp lại. SQL chỉ tăng đếm nếu lần hiện hành đổi từ `SUBMITTED` sang
  `SUPERSEDED`. Sau khi hủy, lần hiệu lực mang trạng thái `RETAINED`, nên lượt
  tự thay hợp lệ ngay sau đó có thể chưa được tính. Cần giữ đúng lịch sử đã
  duyệt và đếm theo quyết định `canSubmit`.

## 12/12/2026 — Chấm điểm và kết quả (M05-04, M05-07)

- Bắt đầu sau khi PR #150 và #152 vào `dev`. Nhánh riêng
  `feat/m05-grading` đã cập nhật đến merge commit `65a57a1`.
- `GRADING-002–014, 016–019, 022`: chấm theo thang của bản đề đã nộp,
  tự lưu có phiên bản, ghi chú riêng, tệp chữa, trả từng bài hoặc hàng loạt,
  sửa kết quả có lý do, đề nghị xem lại và đánh giá tổng kết. Học viên đọc
  kết quả đã trả qua projection của nền. Bảng điểm dùng điểm chính thức của
  nền và giữ từng thang điểm.
- `ASSIGNMENT-025/026, GRADING-016/019`: thống kê theo bài, xuất CSV theo
  bài và theo khoảng ngày công bố của lớp. Khoảng ngày theo múi giờ lớp,
  gồm cả ngày bắt đầu và ngày kết thúc. CSV dùng UTF-8 BOM và xử lý tiền tố
  công thức ở từng ô.
- Giao diện chấm có phím tắt J/K, bố cục hai cột trên máy tính và chuyển
  Bài làm/Chấm trên điện thoại. Ô Bài tập ở Nhận xét và tab hồ sơ học viên
  đọc chung bảng điểm. Cổng học viên có trang Kết quả, tab lớp và phần
  kết quả ở trang bài có liên kết `#ket-qua`.
- Kiểm tra tích hợp dùng PostgreSQL và RustFS. Ba ca cạnh tranh ở mục 15.2
  (6–8) lặp 20 vòng mỗi ca. Dùng database tạm riêng trên PostgreSQL local
  để chạy bộ tích hợp theo cách CI, tránh worker đang dùng database chung.

### Bằng chứng kiểm thử

- `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` (503 ca)
  và `pnpm build` đạt. Tích hợp theo cấu hình CI đạt 365 ca, bỏ qua
  `foundation.test.ts` vì ca gửi thư trong file này cần worker chạy.
- Chromium kiểm luồng chấm, trả, xem lại và sửa ở desktop và mobile.
  Kiểm thử axe tám màn với dữ liệu 30 học viên × 20 bài ở 375/768/1280 px,
  Việt và Trung giản thể, Sáng và Tối. Ảnh lưu ở
  `tests/e2e/screenshots/m05-grading`.
- PDF tệp chữa của học viên dùng cách mở trên trình duyệt như tệp bài nộp.
  Màn chấm giáo viên dùng trình xem tệp M04.

### Yêu cầu

- Khối gửi thông báo M05 vẫn thuộc nhánh worker. Nhánh này ghi audit,
  outbox và tín hiệu realtime bằng các hàm đã có.
