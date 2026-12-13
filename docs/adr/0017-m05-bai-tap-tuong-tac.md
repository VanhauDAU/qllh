# ADR 0017 — Bài tập tương tác M05

Trạng thái: chủ dự án đã xác nhận phạm vi, hai chế độ trả điểm và quy tắc nộp lại trong kế hoạch triển khai ngày 14/12/2026.

- Bổ sung đề tương tác vào M05, theo [thiết kế chi tiết](../02-tong-quan/m05-bai-tap-tuong-tac.md). Bản đề, bản hẹn, lần nộp và bản chấm dùng tiếp vòng đời và quyền M05.
- Dùng cùng một cấu trúc câu cho trình soạn và nhập XLSX. ExcelJS phục vụ riêng mẫu câu hỏi và nhập XLSX ở máy chủ. CSV và cách xuất bảng điểm M05 giữ theo Q09. Đề, câu hỏi và phản hồi là văn bản thuần theo Q15.
- Đáp án thuộc bản đề và được chấm ở máy chủ. Projection dành cho học viên dùng cấu trúc công khai riêng. Xem lời giải yêu cầu bản chấm đã trả và cửa sổ nộp của đề đã kết thúc.
- Trả tự động tuân theo Q04. Lần nộp có điểm đã trả cần yêu cầu nộp lại của giáo viên để làm tiếp. Điểm chính thức tiếp tục lấy từ GradeRevision.
- Media câu hỏi dùng phiên bản tài liệu và quyền qua bài tập theo ADR 0011, 0016 và quy tắc lưu trữ V1.
