# ADR 0007 — M04: pipeline tệp chung không máy quét, chia sẻ theo phiên bản, nhật ký JSON có schema

Trạng thái: **Accepted**, 10/12/2026. Chủ dự án duyệt cùng [thiết kế chi tiết M04](../02-tong-quan/m04-thiet-ke-chi-tiet.md) và chấp nhận toàn bộ phương án Q01–Q12 của thiết kế.

> **Thay thế một phần (11/12/2026):** phần nhật ký (quyết định 6 phần `member_journals`, 7, 8 phần ảnh nhật ký) được thay bằng [ADR 0013](0013-thay-nhat-ky-bang-nhan-xet.md). Pipeline tệp, kho và chia sẻ giữ nguyên.

## Bối cảnh

M04 mở lưu trữ tệp, kho tài liệu và nhật ký buổi học (SRS chương 13–15, `AT-019`–`AT-024`). Mã hiện có từ M01/M02:

- một pipeline ảnh (`MediaAsset`: tải lên ký sẵn → kiểm tra → ClamAV hoặc bỏ qua → Sharp) dùng cho avatar, ảnh hỗ trợ, ảnh lớp;
- quota bằng bộ đếm `WorkspaceUsage`, dự trữ không có hạn;
- một bucket private, URL ký 60 giây.

Chưa có kho tài liệu, editor, hay cách phục vụ tệp theo quyền của học viên.

Ngày 10/12/2026 chủ dự án quyết định:

1. giữ thứ tự SRS (học phí ở M06, phân tích tác động Q14 ở [tài liệu riêng](../02-tong-quan/hoc-phi-q14-quy-trinh.md));
2. **không dùng ClamAV** vì không có chi phí cho VPS đủ RAM.

[ADR 0005](0005-production-deploy-r2-no-scanner.md) yêu cầu có máy quét **hoặc quyết định mới** trước khi mở upload tài liệu. ADR này ghi quyết định mới đó.

## Quyết định

1. **Pipeline chung.** Tổng quát hóa `MediaAsset` thành bảng đối tượng chung (thêm mục đích, `FAILED`/`TRASHED`, byte dự kiến, đối tượng con), không tạo `StoredObject` song song. Avatar/ảnh hỗ trợ giữ là đối tượng hệ thống ngoài quota workspace.
2. **Không máy quét ở mọi môi trường.** Thay bằng nhiều lớp:
   - allowlist theo mục đích, blocklist S13-D;
   - kiểm tra chữ ký byte và cấu trúc tối thiểu;
   - OOXML không được có macro (`vbaProject.bin`);
   - ảnh luôn xử lý lại, bỏ EXIF/GPS;
   - phục vụ với `nosniff` + `CSP: sandbox`; Office/CSV không để trình duyệt tự mở (xem bổ sung 10/12/2026).

   `scanResult = SKIPPED_SCAN_DISABLED` để quét bù nếu sau này có máy quét. ClamAV trong Compose local thành profile tùy chọn; test không phụ thuộc ClamAV.

3. **Quota có dự trữ hết hạn.** Bảng `UploadReservation` chốt/giải phóng đúng một lần; kiểm tra quota bằng UPDATE có điều kiện trên `WorkspaceUsage`; đối soát byte hằng ngày.
4. **Phục vụ tệp qua máy chủ, kiểm quyền mỗi yêu cầu** (kể cả `Range`). Riêng tải xuống > 20 MB: kiểm quyền rồi chuyển hướng URL ký 60 giây (R-06). Không URL ký trong JSON.
5. **Chia sẻ là quan hệ (phiên bản, lớp)** có thời hạn/thu hồi. Một chia sẻ hiệu lực mỗi cặp; thư mục không cấp quyền; phiên bản mới không tự thay bản đang chia sẻ.
6. **Học viên chỉ đọc qua hàm projection SQL** (`member_documents`, `member_journals`, `member_can_read_object`) cùng quy tắc với service. Quyền theo `STUDENT-003` và `CompletionMaterial` chụp lúc kết thúc lớp.
7. **Nhật ký lưu JSON có schema** (ProseMirror), server kiểm allowlist, render bằng React từ JSON. Không lưu/không render HTML. Editor phía trình duyệt là Tiptap (dependency mới duy nhất của M04). Bản đăng bất biến; đăng là một transaction gồm cả tạo chia sẻ đã được xác nhận.
8. **Ảnh trong nội dung nhật ký thuộc nhật ký** (không vào kho, không cần chia sẻ). Đính kèm và audio từ vựng là phiên bản tài liệu kho, cần chia sẻ khi đăng.

## Hệ quả

- **Rủi ro chấp nhận:** tệp đúng định dạng nhưng độc hại (ví dụ PDF khai thác trình đọc) có thể tới máy người dùng. Rủi ro được giảm bằng các lớp ở quyết định 2 và đã ghi vào [quy tắc lưu trữ](../01-phan-tich/quy-tac-luu-tru-v1.md). Office đời cũ (DOC/XLS/PPT) bị chặn (Q11) vì không kiểm được macro.
- Máy chủ phải stream tệp (băng thông VPS); tải xuống lớn chuyển sang URL ký để giảm tải.
- Bucket cần CORS `ExposeHeaders: ETag` cho multipart.
- Cần sửa nền M01–M03: dự trữ ảnh lớp, đối soát byte, xóa buổi nháp tính phụ thuộc nhật ký/tài liệu, áp dụng `CompletionMode` (thiết kế mục 19).
- Muốn bật lại máy quét sau này: thêm dịch vụ quét, đặt `VIRUS_SCANNER`, chạy job quét bù các đối tượng `SKIPPED_SCAN_DISABLED`. Cần ADR mới.

## Bổ sung 10/12/2026 — Xem trước Office/CSV trên trình duyệt

Chủ dự án duyệt cho xem trước DOCX, XLSX, PPTX và CSV ngay trong hộp thoại xem trước, thay cho "Office/CSV luôn tải xuống" (Q07).

- Giao diện tải byte qua route tệp có kiểm quyền (`inline`), tự giải nén ZIP bằng `DecompressionStream` và đọc XML bằng `DOMParser`, rồi vẽ lại thành phần tử React. Không `innerHTML`, không chạy macro/trường động, không nhúng trình xem bên ngoài (Office Online cần URL công khai nên bị loại).
- Không thêm dependency (giữ M04-D13). Bộ đọc chỉ tải khi mở loại tệp này.
- Hiển thị đơn giản hóa: Word (tiêu đề, đậm/nghiêng, danh sách, bảng, ảnh, liên kết http/https/mailto), Excel (trang tính, giá trị đã lưu, ngày, ô gộp; không tính lại công thức), PowerPoint (hộp chữ, ảnh, bảng chữ, màu nền đơn; không hiệu ứng/SmartArt/biểu đồ), CSV (bảng). Có ghi chú "bố cục có thể khác bản gốc".
- Giới hạn chống treo máy: tệp > 60 MB, mục ZIP giải nén > 64 MB hoặc tổng > 256 MB thì không xem trước; bảng hiện tối đa 2.000 dòng × 100 cột; Word tối đa 5.000 khối; PowerPoint tối đa 300 trang.
- Máy chủ vẫn `nosniff` + `CSP: sandbox`; Office/CSV nay thuộc nhóm xem trước được nên chia sẻ "chỉ xem trước" (`allowDownload = false`) áp dụng được cho các định dạng này.
- Chuyển đổi Office → PDF phía máy chủ (`STORAGE-028`) vẫn ngoài phạm vi.
