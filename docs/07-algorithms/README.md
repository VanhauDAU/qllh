# Quy tắc cho các đợt sau

Chưa triển khai thuật toán nghiệp vụ. Các bất biến cần giữ khi bắt đầu:

- Giữ chỗ 48 giờ phải kiểm tra sĩ số và tạo lời mời trong cùng transaction; xử lý lặp không nhân đôi chỗ.
- Thời điểm lưu UTC, lịch lặp gắn IANA timezone của lớp; đổi timezone hiển thị không dời giờ thực.
- Chưa lưu điểm danh không tự ghi Có mặt. Báo vắng không tự thành điểm danh.
- Chuyển lớp chỉ gỡ lớp cũ khi lớp đích có chỗ; điều chỉnh học phí không tạo lần thu mới.
- Phiên bản tài liệu và quyền chia sẻ lớp là độc lập với thư mục.

Chỉ viết chi tiết thuật toán/test khi người dùng yêu cầu module tương ứng. Tài liệu này không phải dấu hiệu các chức năng đã chạy.
