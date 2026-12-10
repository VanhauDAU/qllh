# Học phí theo hình thức thu (Q14) — quy trình vận hành và tác động tới M06

Trạng thái: **Đề xuất**, 10/12/2026. Tài liệu phân tích, **không code trong M04**. Chủ dự án quyết định giữ thứ tự milestone của SRS (M04 = lưu trữ, tài liệu, nhật ký; học phí ở M06). Vì Q14 đã đổi hẳn cách tính học phí, tài liệu này ghi trước quy trình vận hành đề xuất cho từng hình thức thu, các quy tắc SRS bị ảnh hưởng và các câu hỏi cần chốt, để thiết kế M06 không phải làm lại.

> **Cập nhật 10/12/2026 — Q15/Q16 của M02:** mục 1 “Hiện trạng” dưới đây mô tả mô hình Q14 cũ. Chủ dự án đã duyệt Q15: còn 5 hình thức `COURSE`/`SESSION`/`HOUR`/`WEEK`/`MONTH`; `PACKAGE` trở thành các gói đóng trước của `SESSION` (bỏ `feePackageSessions`); lớp, lời mời và khoản phải thu có thêm `feePolicy` (trả góp, đóng trước/sau, kỳ hóa đơn, gói giảm giá, gia hạn, buổi vắng, kỳ tháng, hạn đóng) và `feeChoice` (cách đóng của từng học viên). Một số câu hỏi HP-Q ở mục 6 vì thế đã có cấu hình tương ứng — xem [thiết kế M02](m02-thiet-ke-chi-tiet.md) mục 8.10 và Q15. Khi thiết kế M06, đọc mục 8.10 trước, rồi dùng tài liệu này cho phần quy trình vận hành.

Nguồn: `QLLH-SRS-V1.docx` chương 18–19 (`TUITION-001`–`025`, `TRANSFER-009/010/017`), Phụ lục R (R-11, R-12); [thiết kế M02](m02-thiet-ke-chi-tiet.md) Q03, Q14; [thiết kế M03](m03-thiet-ke-chi-tiet.md) 8.6, 8.10, 8.11; mã `dev` tại commit `80692d1`.

## 1. Hiện trạng

| Thành phần                       | Hiện có                                                                                                                                                                                        |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Classroom.feeUnit`              | `COURSE` (trọn khóa) / `MONTH` (theo tháng) / `SESSION` (theo buổi) / `PACKAGE` (theo gói, kèm `feePackageSessions` 1–200).                                                                    |
| `Classroom.baseFee`              | Số tiền cho **một đơn vị** của hình thức đó (một khóa, một tháng, một buổi, một gói).                                                                                                          |
| `Invitation`                     | Chụp lại số tiền + hình thức + số buổi gói (bất biến, trigger `invitation_immutable`). Học phí riêng chỉ đổi số tiền.                                                                          |
| `Receivable`                     | Mỗi membership **một hàng** (`unique (workspaceId, membershipId)`), mã `HP`, `originalFee` = số tiền đơn vị đã chụp, `feeUnit`, `feePackageSessions`. Không có đợt thu, sổ cái hay công nợ.    |
| UI                               | Chỉ hiển thị cách tính ("1.200.000 ₫ / tháng") ở danh sách lớp, trang lớp, tuyển sinh, lời mời, "Lớp của tôi", hồ sơ học viên (tab Học phí ghi "Chưa có sổ cái").                              |
| Dữ liệu M03 dùng làm căn cứ được | Buổi học và trạng thái (`SCHEDULED`/`COMPLETED`/`CANCELLED`), roster theo lịch sử membership tại giờ bắt đầu buổi, kết quả điểm danh, báo vắng được duyệt, lịch sử tạm nghỉ/quay lại/thôi học. |

## 2. Chỗ lệch với SRS

SRS viết cho một mô hình duy nhất: **một khoản phí tổng cho mỗi học viên**, phát sinh khi nhận lời, có thể chia đợt. Với `MONTH`, `SESSION`, `PACKAGE` điều đó không còn đúng:

- `Receivable.originalFee` hiện là **đơn giá**, không phải số tiền học viên nợ. Với lớp theo tháng, "học phí 1.200.000 ₫" không cho biết học viên đã nợ bao nhiêu.
- Một hàng cho mỗi membership không chứa được khoản tháng 1, tháng 2…, hay gói thứ hai khi gia hạn.
- Khoản phải thu của `MONTH`/`SESSION`/`PACKAGE` phát sinh **theo thời gian và theo buổi học**, nên phụ thuộc lịch, điểm danh, báo vắng và trạng thái tạm nghỉ của M03. SRS chưa có quy tắc nào cho việc này.

| Mã SRS         | Nội dung hiện tại (tóm tắt)                                 | Vấn đề với Q14                                                                                        |
| -------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `TUITION-003`  | Học phí lớp tổng/học viên; phát sinh phải thu khi nhận lời. | Chỉ đúng cho `COURSE` (và lần mua gói đầu). Tháng/buổi phát sinh theo kỳ.                             |
| `TUITION-004`  | Snapshot phí trong lời mời; đổi phí lớp không đổi nợ cũ.    | Cần nói rõ đơn giá mới áp dụng thế nào cho **kỳ tương lai** của học viên đang học.                    |
| `TUITION-005`  | Một hoặc nhiều đợt, tổng đợt = tổng phí.                    | Chia đợt chỉ có nghĩa với `COURSE`/`PACKAGE`.                                                         |
| `TUITION-009`  | Giảm/miễn là điều chỉnh riêng.                              | Cần phân biệt giảm một khoản với giảm lâu dài (ví dụ giảm 10% mọi tháng).                             |
| `TUITION-011`  | Nghỉ/thôi: tham khảo theo số buổi, không tự hoàn.           | Cần công thức tham khảo riêng cho từng hình thức (buổi chưa học của khóa/gói; tháng đang dở).         |
| `TUITION-016`  | Tạm nghỉ/thôi học không tự giảm/xóa công nợ.                | Giữ cho khoản **đã phát hành**; cần quy tắc **không phát hành** kỳ mới khi đang tạm nghỉ/đã thôi học. |
| `TUITION-020`  | Nhắc phí cho khoản đến hạn/quá hạn.                         | Thêm nhắc gia hạn gói sắp hết buổi.                                                                   |
| `TUITION-023`  | Thống kê phải thu, đã thu, thiếu, thừa…                     | Thêm "dự kiến kỳ tới" và số buổi còn lại của gói; không cộng khoản dự kiến vào phải thu.              |
| `TRANSFER-009` | Phí lớp mới xác nhận trước khi chuyển.                      | Hai lớp có thể khác hình thức (gói → tháng): chỉ chuyển **tiền dư**, không quy đổi buổi.              |

Đề xuất ghi các sửa đổi này vào Phụ lục R của SRS thành mục **R-22** khi chủ dự án duyệt mục 6.

## 3. Mô hình khái niệm đề xuất cho M06

Tên bảng chốt ở thiết kế M06. Ở đây chỉ tách khái niệm để quy trình rõ ràng.

| Khái niệm                    | Ý nghĩa                                                                                                                     | Ghi chú                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Thỏa thuận học phí**       | Đơn giá + hình thức + số buổi gói + giảm trừ lâu dài áp dụng cho một membership. Có lịch sử khi đơn giá đổi từ một kỳ.      | Hàng `Receivable` hiện có chính là thỏa thuận ban đầu (HP-Q11).       |
| **Khoản phải thu** (mã `HP`) | Một số tiền học viên phải đóng, có hạn, gắn với một kỳ (tháng), một gói, một đợt của khóa hoặc tổng buổi đã học của một kỳ. | Bất biến sau phát hành; sửa bằng điều chỉnh.                          |
| **Bản dự kiến**              | Khoản hệ thống tính sẵn cho kỳ mới, **chưa** là công nợ, học viên chưa thấy.                                                | Giáo viên xem, sửa từng dòng (có lý do) rồi bấm "Phát hành" (HP-Q07). |
| **Giao dịch** (mã `GD`)      | Thu tiền, hoàn tiền, giảm/miễn, đảo bút toán, chuyển số dư giữa lớp.                                                        | Chỉ giáo viên ghi; không thanh toán online (`TUITION-001/007`, R-11). |
| **Phân bổ**                  | Tiền của một giao dịch thu đã trả cho khoản nào.                                                                            | Mặc định trả khoản cũ nhất trước; giáo viên đổi được.                 |
| **Số buổi của gói**          | Số buổi đã mua, đã dùng, còn lại của từng gói.                                                                              | Chỉ `PACKAGE`; tính lại được từ dữ liệu M03.                          |

Nguyên tắc chung:

- Tiền là số nguyên đồng VND, không số thực (`TUITION-001`).
- Không bao giờ tự khóa học, chặn vào lớp hay chặn thôi học vì nợ (`TUITION-017`).
- Không tự giảm, hoàn hay xóa khoản đã phát hành (`TUITION-016`). Thay đổi luôn là bút toán mới có lý do.
- Mỗi kỳ chỉ có tối đa một khoản cho mỗi membership: ràng buộc duy nhất `(membership, loại kỳ, khóa kỳ)`. Chạy lại job tính kỳ không tạo trùng.
- Mọi phép đếm buổi dùng **giờ database** và dữ liệu M03 tại thời điểm tính. Bản dự kiến ghi lại cách tính (buổi nào, vì sao tính/không tính) để giáo viên và học viên đối chiếu.

## 4. Quy trình vận hành theo từng hình thức

Ký hiệu đơn giá = số tiền trong thỏa thuận (đã gồm học phí riêng nếu có).

### 4.1 Trọn khóa (`COURSE`)

1. Học viên nhận lời mời / được thêm vào lớp → tạo **một** khoản phải thu = đơn giá, hạn mặc định theo HP-Q08.
2. Giáo viên có thể chia khoản thành nhiều đợt (tổng các đợt = số tiền khoản, mỗi đợt có hạn riêng) (`TUITION-005`).
3. Giảm/miễn: điều chỉnh trên khoản (số tiền hoặc %, HP-Q10).
4. Tạm nghỉ, thôi học: khoản giữ nguyên. Màn thôi học hiện **số tham khảo** = đơn giá × số buổi chưa học / tổng số buổi dự kiến; giáo viên tự quyết hoàn/giảm (`TUITION-011`).
5. Kết thúc lớp: vẫn thu được khoản thiếu (`TUITION-018`).

### 4.2 Theo tháng (`MONTH`)

1. Kỳ thu = **tháng dương lịch theo múi giờ lớp** (HP-Q01).
2. Hằng ngày, job tạo **bản dự kiến** cho tháng kế tiếp trước N ngày (cấu hình, mặc định 5 ngày trước ngày 1), cho mỗi membership đang `ACTIVE`. Không tạo bản dự kiến cho học viên `PAUSED` cả tháng, đã `WITHDRAWN`/`TRANSFERRED`/`COMPLETED`.
3. Tháng vào lớp giữa chừng, tháng tạm nghỉ hoặc thôi học giữa chừng: số tiền = đơn giá × (số buổi đã xếp lịch trong tháng mà học viên được tính) / (tổng số buổi đã xếp lịch của lớp trong tháng), làm tròn xuống tới 1.000 ₫ (HP-Q02). Tháng chưa có lịch → đủ tháng, ghi chú "chưa có lịch".
4. Giáo viên xem danh sách dự kiến của lớp → sửa dòng (có lý do) → **Phát hành** (HP-Q07). Phát hành tạo khoản phải thu, hạn mặc định theo HP-Q08 (đóng trước: ngày 5 của tháng).
5. Buổi bị hủy sau khi đã phát hành: không tự giảm. Màn khoản phải thu hiện gợi ý "Có 1 buổi bị hủy trong kỳ" kèm nút tạo điều chỉnh giảm.
6. Đổi đơn giá cho học viên đang học: giáo viên chọn "Áp dụng từ tháng X" cho một hoặc nhiều học viên; học viên nhận thông báo; các khoản đã phát hành không đổi (HP-Q09).

### 4.3 Theo buổi (`SESSION`)

1. Kỳ tính = tháng dương lịch theo múi giờ lớp. Mặc định **đóng sau** (HP-Q12).
2. Sau khi tháng kết thúc, job tạo bản dự kiến = đơn giá × số buổi **được tính** (HP-Q04, HP-Q05):
   - buổi đã diễn ra (`COMPLETED`, hoặc `SCHEDULED` đã qua giờ kết thúc) mà học viên có trong roster tại giờ bắt đầu buổi;
   - **không** tính buổi `CANCELLED`, buổi học viên đang `PAUSED`, buổi có báo vắng được duyệt;
   - vắng không báo: tính hay không theo HP-Q05;
   - buổi chưa điểm danh vẫn được liệt kê, có cảnh báo "chưa điểm danh" để giáo viên kiểm tra trước khi phát hành.
3. Nếu lớp chọn **đóng trước**: bản dự kiến tạo trước kỳ theo số buổi đã xếp lịch; cuối kỳ hệ thống tính chênh lệch và gợi ý điều chỉnh (không tự ghi).
4. Phát hành, hạn, nhắc như 4.2.

### 4.4 Theo gói (`PACKAGE`)

1. Nhận lời → tạo khoản phải thu cho **gói 1** (đơn giá gói, `feePackageSessions` buổi).
2. Mỗi buổi được tính (cùng quy tắc 4.3 bước 2) trừ 1 buổi của gói đang dùng, theo thứ tự gói cũ trước. Số buổi còn lại hiển thị cho giáo viên và học viên.
3. Còn ≤ K buổi (cấu hình, mặc định 2): nhắc gia hạn cho giáo viên và học viên (web; email tùy chọn).
4. Hết buổi mà vẫn học: **không chặn**. Số buổi còn lại hiện số âm. Khi giáo viên phát hành gói mới, các buổi âm được trừ vào gói mới (HP-Q06).
5. Gia hạn = giáo viên bấm "Phát hành gói mới" (một học viên hoặc hàng loạt), tạo khoản phải thu mới theo đơn giá hiện hành của thỏa thuận.
6. Thôi học: số tham khảo = số buổi còn lại × (đơn giá gói / số buổi gói); giáo viên tự quyết hoàn (`TUITION-011`).

### 4.5 Áp dụng cho mọi hình thức

- Thu tiền: giáo viên ghi giao dịch (số tiền, ngày nhận, phương thức tiền mặt/chuyển khoản/khác, mã tham chiếu, ghi chú, chứng từ ảnh/PDF tùy chọn lưu riêng tư qua pipeline M04) (`TUITION-006/008`).
- Thu thừa → số dư của học viên trong lớp; không tự chuyển sang lớp khác (`TUITION-012`).
- Nhắc phí: 3 ngày trước hạn, đúng hạn, 3 ngày sau hạn, chỉ khoản chưa tất toán (`NOTIFY-016`).
- Học viên xem: thỏa thuận, các khoản đã phát hành, giao dịch đã ghi, số dư/nợ, số buổi còn của gói. Không thấy bản dự kiến, ghi chú nội bộ, chứng từ (`TUITION-021`).
- Chuyển lớp (M06): chỉ chuyển **tiền dư** đã xác nhận hai bên; không quy đổi buổi gói hay tháng sang hình thức của lớp mới; nợ lớp cũ giữ ở lớp cũ (`TUITION-013/014`).

## 5. Phụ thuộc vào M03 và M04

- M03 phải giữ ổn định: định nghĩa buổi được tính (roster tại `startsAt`, trạng thái buổi, báo vắng `APPROVED`), lịch sử membership chỉ ghi thêm. Sửa lịch sử membership sau khi đã phát hành khoản: không tự đổi khoản; màn học phí hiện cảnh báo "dữ liệu buổi học đã thay đổi sau khi phát hành" để giáo viên tạo điều chỉnh.
- M04 cung cấp pipeline lưu trữ dùng chung. Thiết kế M04 giữ chỗ cho mục đích tệp `TUITION_RECEIPT` (chứng từ riêng tư, không chia sẻ cho học viên) để M06 dùng, không phải làm pipeline riêng.
- M04 **không** đọc hay ghi bảng học phí.

## 6. Đề xuất sửa SRS (R-22)

| Mã            | Nội dung đề xuất                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TUITION-003` | Lớp có một trong bốn hình thức thu (Q14). `COURSE`: một khoản khi nhận lời. `PACKAGE`: khoản gói đầu khi nhận lời, gói sau khi giáo viên phát hành. `MONTH`/`SESSION`: khoản theo kỳ tháng, phát hành từ bản dự kiến. |
| `TUITION-004` | Thỏa thuận học phí (đơn giá, hình thức) chụp khi nhận lời. Đổi đơn giá chỉ áp dụng cho kỳ/gói chưa phát hành khi giáo viên chọn rõ học viên và kỳ bắt đầu; khoản đã phát hành không đổi.                              |
| `TUITION-005` | Chia đợt áp dụng cho khoản của `COURSE` và từng gói `PACKAGE`.                                                                                                                                                        |
| `TUITION-016` | Không phát hành kỳ mới cho thời gian học viên tạm nghỉ/đã rời lớp; khoản đã phát hành không tự giảm/hoàn/xóa.                                                                                                         |
| Mới           | Buổi được tính cho `SESSION`/`PACKAGE` theo mục 4.3 bước 2 và HP-Q05; mỗi bản dự kiến ghi danh sách buổi đã tính.                                                                                                     |
| Mới           | Bản dự kiến không phải công nợ, học viên không thấy; chỉ khoản đã phát hành mới vào thống kê phải thu.                                                                                                                |
| Mới           | Gói hết buổi không chặn học; buổi vượt được trừ vào gói kế tiếp; nhắc gia hạn khi còn ≤ K buổi.                                                                                                                       |

## 7. Câu hỏi cho chủ dự án

Chủ dự án có thể trả lời ngay hoặc khi thiết kế M06. Trả lời sớm giúp M04–M05 không vô tình làm khác đi.

| Mã     | Câu hỏi                                                     | Đề xuất                                                                                                                                                        |
| ------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HP-Q01 | Kỳ thu theo tháng tính thế nào?                             | Tháng dương lịch theo múi giờ lớp (dễ đối chiếu, mọi học viên cùng kỳ). Phương án khác: theo ngày vào lớp của từng người.                                      |
| HP-Q02 | Tháng vào/rời/tạm nghỉ giữa chừng thu thế nào?              | Theo tỷ lệ buổi đã xếp lịch được tính, làm tròn xuống 1.000 ₫. Phương án khác: đủ tháng; theo số ngày.                                                         |
| HP-Q03 | Tạm nghỉ **giữ chỗ** có thu phí giữ chỗ không?              | Không thu; giáo viên tự tạo khoản riêng nếu có thỏa thuận.                                                                                                     |
| HP-Q04 | Lớp theo buổi: đóng trước hay đóng sau?                     | Mặc định đóng sau theo buổi được tính; giáo viên đổi được theo lớp (HP-Q12).                                                                                   |
| HP-Q05 | Vắng **không** báo trước có bị tính tiền buổi/trừ buổi gói? | Có tính (vắng có báo vắng được duyệt thì không). Cho giáo viên đổi theo lớp.                                                                                   |
| HP-Q06 | Gói hết buổi mà học viên vẫn đi học?                        | Không chặn, hiện số buổi âm, trừ vào gói mới khi gia hạn; nhắc gia hạn khi còn ≤ 2 buổi.                                                                       |
| HP-Q07 | Khoản theo kỳ tự phát hành hay giáo viên duyệt?             | Hệ thống tạo bản dự kiến, giáo viên bấm "Phát hành" (tránh thu sai khi lịch/điểm danh chưa xong).                                                              |
| HP-Q08 | Hạn đóng mặc định?                                          | Khóa: 7 ngày sau khi vào lớp. Tháng: ngày 5 của tháng (đóng trước). Buổi: ngày 5 tháng sau (đóng sau). Gói: 7 ngày sau phát hành. Giáo viên đổi được theo lớp. |
| HP-Q09 | Tăng/giảm học phí cho học viên đang học?                    | Chỉ khi giáo viên chọn học viên và kỳ bắt đầu; học viên nhận thông báo; không hồi tố.                                                                          |
| HP-Q10 | Giảm/miễn: theo số tiền hay %, một lần hay lâu dài?         | Cả hai: giảm một khoản (số tiền) và giảm lâu dài trong thỏa thuận (% hoặc số tiền mỗi kỳ).                                                                     |
| HP-Q11 | Mã `HP` dành cho gì?                                        | `HP` cho khoản phải thu thật. Hàng `Receivable` hiện có thành thỏa thuận học phí, đổi tên và mã ở migration M06.                                               |
| HP-Q12 | Có cho giáo viên chọn đóng trước/đóng sau theo lớp không?   | Có, cho `MONTH` và `SESSION`. Mặc định: tháng đóng trước, buổi đóng sau.                                                                                       |
