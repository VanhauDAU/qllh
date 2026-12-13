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

## Cấu hình làm bài và lời giải

Số lượt làm là một cấu hình độc lập. Để trống thì dùng quy tắc tự thay bài của M05. Trộn câu, trộn phương án, ghi nhận trang bị ẩn, toàn màn hình và chế độ hiển thị đều có thể dùng riêng. Giáo viên có thể đặt giới hạn 1–20 lượt làm với cách lấy điểm theo lượt cao nhất, lượt cuối hoặc lượt đầu đã có kết quả được trả. Nếu chọn cao nhất, so theo tỷ lệ điểm và dùng lượt mới nhất khi hòa. Các lượt làm được giữ để đối chiếu. Yêu cầu nộp lại của giáo viên vẫn là một lượt bổ sung. Bài đã có lần nộp khóa thay đổi quy tắc lượt và điểm.

Mỗi câu có lời giải chung và có thể có lời giải riêng cho phương án hoặc đáp án. Lời giải cùng quyền xem đáp án. Với đề bật cấu hình lượt làm, giáo viên đóng bài rồi hệ thống mới mở đáp án và lời giải đã trả. Mẫu Excel chung hỗ trợ trộn mọi dạng câu. Trang Explanations dùng để nhập lời giải và WordBank dùng để nhập ngân hàng từ của câu điền.

Học viên làm toàn đề trên một trang hoặc từng câu trên từng trang và có thể quay lại trước khi nộp. Trật tự trộn ổn định trong một lượt. Đồng hồ tính từ lúc mở nháp theo giờ PostgreSQL. Khi hết giờ, máy chủ chặn sửa bài và cho gửi dữ liệu đã lưu theo quyền nhận bài. Trình duyệt thử nộp tự động nếu đang trực tuyến. Số lần tab bị ẩn hỗ trợ giáo viên đối chiếu và không được dùng để tự trừ điểm. [1EdTech QTI 3](https://developers.imsglobal.org/spec/qti/v3p0/guide) · [MDN Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)

Khi giáo viên bật toàn màn hình, hệ thống yêu cầu trình duyệt mở chế độ này từ thao tác bắt đầu. Học viên có thể bật lại hoặc tiếp tục làm trên trình duyệt chưa hỗ trợ. [MDN Fullscreen API](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen)

## Điền bảng

Giáo viên chọn trực tiếp hàng, cột hoặc ô trên lưới. Dữ kiện và tiêu đề hiện sẵn khi làm bài, ô được chọn cho học viên có đáp án và điểm riêng. Đề cũ chỉ có Slots được mở thành lưới theo tọa độ cũ. Excel có trang TableCells tùy chọn cho tiêu đề và dữ kiện, cùng Slots và Answers cho các ô có điểm. Hàng và cột dùng tiêu đề HTML theo hướng dẫn [W3C WAI](https://www.w3.org/WAI/tutorials/tables/two-headers/).

## Màn hình làm bài và lượt tiếp theo

Bài đã nộp còn lượt tự làm và vẫn được nhận bài xuất hiện trong mục Cần làm, đồng thời có trong lịch sử Đã nộp hoặc Đã trả. Màn hình bài chuyển sang trạng thái đã nộp, hiện điểm chính thức khi đã trả và nút Làm lượt tiếp theo nếu còn quyền. Học viên chủ động mở lượt tiếp theo.

Trong lượt đang làm, cổng học viên ẩn sidebar và thanh điều hướng dưới, đặt câu hỏi và tiến độ ở hai cột trên màn hình rộng. Màn hình hẹp dùng một cột. Tiến độ, đồng hồ và lối nhảy câu được ghim trong lượt làm. Khi thoát toàn màn hình trên trình duyệt hỗ trợ, giao diện tạm ẩn phần nhập và yêu cầu bật lại để tiếp tục. Hạn theo máy chủ tiếp tục được tính; hết giờ vẫn nộp phần đã lưu theo quy tắc của bài.

Bài tương tác mới mặc định dùng câu trả lời trong đề. Khi giáo viên bật văn bản hoặc tệp bổ sung, khu vực Bài nộp bổ sung xuất hiện trong bản xem trước và trong lượt làm.
