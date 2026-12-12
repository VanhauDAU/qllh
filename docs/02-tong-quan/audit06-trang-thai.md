# Audit 06 (M05) — trạng thái thực hiện

Theo dõi việc thực hiện kế hoạch Audit 06 bản 2.0 (PR0–PR7). Tệp này ghi phần **PR1 – không mất dữ liệu nháp** (`fix/m05-draft-integrity`). Các quyết định D01–D38 của kế hoạch chưa được chủ dự án duyệt; PR1 không cần quyết định nào trong số đó. PR3/PR4 chờ D03–D05, D09, D11, D13, D30.

## PR1: lỗi và cách sửa

| Mã      | Trước khi sửa                                                                                                                                                                                    | Cách sửa                                                                                                                                                                                                    | Test         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| AUD5-01 | Khôi phục nháp đang xung đột rồi gõ thêm làm bản sao nhận phiên bản máy chủ; tải lại trang là tự ghi đè. "Giữ bản của tôi" ghi lên cả bản chưa báo cho người dùng. Lỗi sửa được làm mất bản sao. | Giữ nguyên phiên bản gốc tới khi người dùng chọn; chỉ ghi lên đúng bản đã báo; lỗi sửa được giữ bản sao và không tự gửi lại; câu trả lời muộn không ghi vào tài khoản khác; báo khi máy không giữ được nháp | TC-A01–A08   |
| AUD5-02 | `DELETE` bài nháp không gửi phiên bản, bỏ qua kết quả lưu.                                                                                                                                       | Bắt buộc `expectedVersion`; lớp chỉ đọc không xóa được; hộp xác nhận nêu phần chưa lưu cũng mất; lệch phiên bản thì đóng hộp và tải bản mới                                                                 | TC-A09–A12   |
| EXT-01  | Phiên bản của bản sửa đề bắt đầu lại từ đầu nên lệnh của bản cũ chạm được bản mới.                                                                                                               | Thêm `draftToken`                                                                                                                                                                                           | TC-A13       |
| EXT-02  | Đã sửa trước đó (`202612250001_m05_worker`).                                                                                                                                                     | Chỉ chạy lại regression trong `m05-worker.test.ts`; không sửa migration                                                                                                                                     | —            |
| EXT-03  | Có Wi-Fi nhưng không tới được máy chủ vẫn báo còn mạng; xung đột hiện "Đã lưu".                                                                                                                  | `useOnline` nhận kết quả của yêu cầu thật, hỏi lại giãn dần 10–60 giây, 401 không phải mất mạng; nhãn nói đúng từng trạng thái; giờ lưu lấy từ máy chủ (`savedAt`)                                          | TC-A15, A16  |
| EXT-04  | Tải ngầm lỗi làm gỡ trình soạn đề đang gõ.                                                                                                                                                       | Lỗi tạm thời: giữ trình soạn, hiện thông báo và nút Thử lại. Hết phiên/mất quyền: vẫn ẩn nội dung                                                                                                           | TC-A14 (E2E) |
| M05R-01 | `#assignment-kind` trùng trong E2E.                                                                                                                                                              | `useId` cho mọi ô của trang chi tiết bài; E2E tìm theo nhãn và kiểm trang không trùng ID ở 375/768/1280, vi/zh                                                                                              | TC-G01, G02  |
| M05R-02 | Phần chấm dở biến mất khi máy khác trả kết quả; nháp gắn với số thứ tự bản chấm.                                                                                                                 | Nháp gắn với mã bản chấm và trạng thái; hiện lại phần chưa lưu, mở "Sửa kết quả" thì hỏi chọn bản. Không đổi cách kiểm của máy chủ                                                                          | TC-G04–G08   |
| M05R-05 | Trả tổng kết mất phản hồi, bấm lại thì báo lệch hoặc sinh bản sửa ngoài ý muốn.                                                                                                                  | `Idempotency-Key` cho lệnh trả; giữ các ô, báo "Đã lưu nháp, chưa xác nhận đã trả" và chỉ gửi lại đúng lệnh cũ; nơi khác sửa thì hỏi chọn bản                                                               | TC-G19–G22   |

## Hợp đồng đã đổi

- `GET/PUT /api/m05/assignments/{id}/draft` trả thêm `draftToken`. `PUT …/draft`, `DELETE …/draft` và `POST …/revise` của bài **đã công bố** phải gửi kèm; thiếu hoặc sai → `409 ASSIGNMENT_DRAFT_STALE`. Bài nháp được phép không gửi.
- `DELETE /api/m05/assignments/{id}` cần body `{ expectedVersion }`.
- `PUT /api/m05/me/assignments/{id}/draft` (`action: "save"`) trả thêm `savedAt`.
- `POST /api/m05/memberships/{id}/final-evaluation/return` nhận `Idempotency-Key`.

Không có migration, dependency hay biến môi trường mới.

**Lúc triển khai:** tab soạn bản sửa đề mở từ trước sẽ gặp `409` ở lần lưu kế tiếp; phần đang gõ vẫn được giữ trên máy, tải lại trang rồi chọn bản. Phần **chấm điểm** chưa kịp lưu lên máy chủ từ trước lúc triển khai không tự khôi phục vì khóa bản sao trên máy đã đổi.

## Còn để ngỏ

- Chọn đúng đề nghị xem lại (M05R-04) và trả hàng loạt (M05R-03): xem mục cuối tệp.
- Chưa kiểm trên thiết bị thật; E2E mới chạy các tệp M05, M04 (giáo án, kho, công bố, hai thiết bị) và chế độ giảng dạy. CI của PR phải xác nhận đúng SHA (TC-G03).

## PR3 — Hẹn giao bài M05

Chủ dự án duyệt D03–D05, D09 và D30 ngày 12/12/2026. Xem [ADR 0016](../adr/0016-m05-hen-giao-ban-da-chot.md) để biết cách chốt, chuyển đổi và quay về phiên bản trước.

- Xác nhận hẹn chốt đề, tệp, hạn, cách nộp, buổi và cách giao. Tự lưu vẫn ghi riêng vào bản đang soạn. Nếu chọn giao bản đã hẹn, phần đề mới vẫn sửa được và phần cấu hình đổi có thể mở trong một bài nháp mới.
- Hủy buổi dừng những lịch gắn với buổi. Bộ xử lý chạy riêng từng lịch, thử lại lỗi tạm thời theo nhịp công bố giáo án và báo lỗi cần giáo viên xử lý.
- `POST …/schedule` và `POST …/unschedule` nhận `expectedVersion`, `draftToken` và `releaseId` (`null` khi chưa có lịch). Cập nhật lịch dùng lại `POST …/schedule` với ID cũ. `POST …/publish` với bài đang hẹn còn cần `source` (`SCHEDULED` hoặc `DRAFT`). Xóa bài đang hẹn cũng cần ID lịch và mã nháp.
- `GET …/draft` cung cấp bản đã hẹn, cờ nội dung thay đổi, lý do thất bại và cấu hình chưa áp dụng cho giáo viên. `POST …/copy` nhận `recoveryReleaseId` khi giáo viên tạo bản nháp từ cấu hình đã lưu. `GET /api/m03/lessons/{lessonId}/cancel` xem số lịch bị ảnh hưởng, `POST` kiểm lại số đếm nếu giao diện gửi kèm.
- Kiểm chuyển đổi riêng với một lịch cũ. Migration báo một lịch cần xác nhận lại, giữ đúng nội dung nháp, ghi một dòng nhật ký và một thông báo cho chủ workspace.

## PR4: kết thúc buổi và gửi nhận xét an toàn

Nhánh `fix/m03-finish-lesson-confirm`. Chủ dự án duyệt D11 và D13 ngày 12/12/2026.

| Quyết định | Trước khi sửa                                                                                                                                               | Cách sửa                                                                                                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D11        | Đánh dấu đã dạy từ Lịch học hoặc menu trang buổi không cho biết buổi chưa điểm danh.                                                                        | Hộp đọc lại điểm danh lúc mở, báo rõ và đưa tới chỗ điểm danh; vẫn kết thúc được. Máy chủ không chặn.                                                            |
| D13        | Kết thúc buổi và "Gửi tất cả" gửi bản mới nhất trên máy chủ, kể cả bản vừa bị sửa ở máy khác sau khi giáo viên xác nhận; học viên mới thêm tự thành Có mặt. | Chốt nội dung và danh sách lúc xác nhận, so lại trước khi ghi, khác thì cho xem và hỏi lại. Máy chủ kiểm phiên bản từng nhận xét, lệch một bản thì không gửi lô. |

**Hợp đồng đã đổi:** `POST /api/m04/lessons/{id}/feedback/send` chỉ nhận `{ items: [{ membershipId, expectedVersion }] }`; bỏ `{ all: true }` và `{ membershipIds }`. Không có migration, dependency hay biến môi trường mới.

**Lúc triển khai:** tab mở từ trước sẽ báo lỗi khi gửi nhận xét và không gửi gì; tải lại trang là gửi được. Nháp không mất.

## Dọn tệp và nhắc hạn

- **M05R-07.** Hai ca đua tái hiện trên PostgreSQL trước khi sửa. Worker đánh dấu nhầm tệp khi giao dịch khác vừa gắn tệp chữa hoặc vừa tạo bản chấm cho lần nộp bị thay. Mỗi trang dọn tệp khóa Workspace trước, rồi khóa các tệp theo ID và kiểm lại tham chiếu ngay khi chuyển `READY → ORPHANED`. Khóa Workspace chờ các lệnh ghi M05 đang chạy theo thứ tự Workspace → Lớp → Bài → Đối tượng/Bài nộp → Lần nộp → Tệp. Worker bỏ qua tệp đang bị tác vụ lưu trữ giữ khóa để lượt dọn hằng ngày kiểm lại. Tệp còn dùng, lần nộp `RETAINED` và lần có bản chấm đều được giữ. Tác vụ M04 tiếp tục xóa đối tượng và trả dung lượng sau thời gian chờ.
- **Nháp quá hạn.** Đọc từng trang theo ID. Mỗi nháp có giao dịch riêng và được kiểm lại sau khi khóa, nên bài vừa mở lại giữ được nháp. Một nháp lỗi được ghi mã và lượt dọn vẫn xử lý các nháp sau.
- **M05R-08.** Quét từng trang, mỗi bài xử lý trong một giao dịch. Xác nhận lại workspace, lớp, trạng thái bài, hạn hiệu lực và tình trạng nộp của học viên trước khi ghi thông báo. `reminderRange` hiện có dùng cửa sổ 10 phút, đủ để lần quét sau 5 phút gửi bù lỗi tạm thời còn trong cửa sổ. Khóa trùng vẫn là đối tượng, mốc và hạn hiệu lực. Workspace mở khóa chỉ nhận các mốc đến từ thời điểm mở khóa. Kết quả job có số bài lỗi, log theo ID bài và mã lỗi. Job thất bại khi mọi bài ứng viên đều lỗi.
- **Kiểm thử.** Qua 580 ca unit và 421 ca integration trên database và bucket tạm, gồm 35 ca worker M05. Smoke test nền chạy riêng với worker để tránh worker đọc cùng outbox trong các ca còn lại. Lint, typecheck, format và build đều qua.
- **Phần chấm điểm song song.** Nhánh `fix/m05-bulk-return-disputes` xử lý việc chặn tạo bản chấm đầu tiên sau khi lần nộp đã bị thay. Worker giữ tệp khi giao dịch chấm đã hoàn tất trước bước đánh dấu.
- **Cần chủ dự án xác nhận.** Mục 12.7 (N22) ghi “Trả kết quả” nhưng danh sách loại thông báo chỉ nêu `grade_returned` cho kết quả từng bài. Mục 8.12 quy định trả đánh giá tổng kết mà chưa nêu có báo riêng hay không. Học viên có cần nhận thông báo web khi giáo viên trả đánh giá tổng kết (`m05.final-evaluation.returned`)?

## Trả hàng loạt và đề nghị xem lại

Nhánh `fix/m05-bulk-return-disputes`.

| Mã                 | Trước khi sửa                                                                                                                                                        | Cách sửa                                                                                                                                                           | Test                  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| M05R-03            | Danh sách trong hộp đổi theo dữ liệu mới nên có thể trả bài giáo viên chưa xem; chỉ hiện số lượng. Một lỗi hạ tầng làm mất kết quả của các bài đã trả trong cùng lô. | Chốt danh sách lúc mở, hiện tên và điểm từng người; mỗi bài một kết quả, chưa rõ thì nói chưa rõ; thử lại chỉ gửi phần còn thiếu, không trả trùng; chia lô 25 bài. | TC-G09–G13            |
| M05R-04            | Sửa điểm thường bị tính ngầm là trả lời đề nghị đầu tiên; đề nghị của lần nộp cũ làm "bài tiếp theo" mở nhầm lần nộp mới; mất phản hồi rồi gửi lại thì báo lỗi.      | Chọn rõ đề nghị và giữ hay sửa; đề nghị bị rút giữa chừng thì dừng, không công bố điểm; hàng chờ gắn với đúng lần nộp; chống gửi trùng.                            | TC-G14–G18            |
| M05R-07 (một phần) | API tạo được bản chấm đầu tiên cho lần nộp đã bị thay.                                                                                                               | Trả `409 GRADE_DRAFT_STALE`. Phần dọn tệp xem mục trên.                                                                                                            | m05-grading-decisions |

**Hợp đồng đã đổi:** `POST /api/m05/disputes/{id}/keep` cần thêm `currentGradeId`; `keep` và `correct` nhận `Idempotency-Key`, đề nghị không còn chờ trả `409 DISPUTE_NOT_PENDING`. `POST /api/m05/grades/return-bulk` có thêm lý do `RETURN_UNCONFIRMED`. `GET /api/m05/grades/queue` trả `disputes` dạng `{ id, attemptId, attemptNumber, name }` và thêm kết quả của từng nháp. Không có migration, dependency hay biến môi trường mới.

**Lúc triển khai:** tab chấm bài mở từ trước cần tải lại trang; bấm "Giữ kết quả" ở tab cũ sẽ báo lỗi và không ghi gì.
