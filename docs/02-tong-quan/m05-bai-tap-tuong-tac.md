# Thiết kế M05 — Bài tập tương tác

## Luồng nghiệp vụ

Trình soạn M05 hỗ trợ đề thường và đề tương tác. Đề tương tác có câu đúng/sai, chọn một hoặc nhiều, điền ô, điền bảng, trả lời ngắn, viết lại và tự luận. Một nhóm chia sẻ đoạn văn, ảnh hoặc audio. Điều khiển làm bài dùng chung giữa màn hình học viên và bản xem thử. Media dùng phiên bản tài liệu M04, đi qua giới hạn tệp của đề và quyền học viên đang được giao.

Điểm lưu theo đơn vị phần trăm điểm, tổng điểm câu là thang điểm của đề. Đa lựa chọn phải khớp tập đáp án. Ô điền có điểm riêng. Đáp án văn bản so NFC, chuẩn hóa khoảng trắng, giữ dấu và dấu câu, hỗ trợ tắt phân biệt hoa thường. Câu trống nhận 0. Câu viết có thể chấm tay, tự luận luôn chấm tay.

## Phiên bản và điểm

Bản đề và bản hẹn giữ câu, đáp án, media và chế độ trả. Câu có ID ổn định để khôi phục nháp. Lần nộp đối chiếu bản đề hiện hành dưới khóa và giữ bản đề đó sau khi nộp. Công bố bản sửa giữ lịch sử. Thay đổi câu/đáp án yêu cầu phân loại đổi yêu cầu. Thay cấu hình và thang điểm tuân theo khóa chấm M05.

Chấm tự động cùng lượt xác nhận nộp. Trả theo lựa chọn của giáo viên hoặc tự trả khi đầy đủ điểm, theo quy tắc nộp lại M05. Chỉ dùng bản GradeRevision đã trả cho bảng điểm chính thức. Học viên nhận điểm tổng khi trả. Hiển thị điểm câu và lời giải sau khi đã trả và hết mọi lượt nộp, tính cả hạn riêng, nộp lại và muộn. Bài không hạn cần đóng nhận bài.

## Excel và phát hành

Mẫu XLSX có trang hướng dẫn, ví dụ, mã phiên bản và cột ổn định cho nhóm, câu, lựa chọn, ô và đáp án. Máy chủ kiểm tra gói và nội dung trước khi xem trước. Xác nhận nhập gửi cả bản nháp qua API hiện hành với phiên bản đã xem. Tệp XLSX chỉ xử lý tạm thời, tối đa 50 MB. Hệ thống kiểm cấu trúc và dung lượng giải nén, từ chối macro, công thức, liên kết ngoài và đối tượng nhúng.

Migration bổ sung, đề M05 cũ giữ dữ liệu. Triển khai web và worker cùng phiên bản. Thí điểm theo ID lớp và tắt riêng quyền tạo đề tương tác khi cần. Kiểm thử dữ liệu cũ, đề hẹn, quyền học viên, liên tục nộp lại, nhập cả lô, chấm theo câu, ba ngôn ngữ và các chế độ giao diện.

Dùng `M05_QUIZ_CLASS_IDS` trong `backend/.env` cho lớp thí điểm. Chấp nhận danh sách ID lớp, `*` để mở cho tất cả hoặc giá trị rỗng để tắt tạo mới. Mặc định cho phép môi trường phát triển và tắt trên production. Phần làm bài, lịch đã đặt và chấm bài đã có tiếp tục chạy.

## Giao diện

Trình soạn đặt tiêu đề và hướng dẫn tùy chọn ở đầu. Danh sách dạng câu có nút thêm trực tiếp, mỗi câu hiển thị dạng, phân loại chấm và điểm trong thẻ có thể thu gọn. Hạn nộp, đối tượng, bài nộp bổ sung và cách trả điểm ở cột thiết lập. Hộp nhập Excel đặt tải mẫu, chọn tệp, lỗi và xác nhận trong cùng một luồng. Trang học viên có tiến độ, điều hướng đến từng câu và xác nhận các phần còn trống trước khi nộp.
