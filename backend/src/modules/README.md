# Điểm mở rộng nghiệp vụ

Chưa triển khai nghiệp vụ trong bộ khung. Tạo module tương ứng khi bắt đầu từng đợt:

| Module      | Trách nhiệm dự kiến                              |
| ----------- | ------------------------------------------------ |
| identity    | Admin, giáo viên, lời mời, phân quyền không gian |
| classrooms  | Khóa học, lớp, thành viên                        |
| admissions  | Đơn, danh sách chờ, giữ chỗ 48 giờ               |
| scheduling  | Lịch, buổi học, múi giờ, điểm danh               |
| learning    | Nhật ký, tài liệu, bài tập, kết quả              |
| tuition     | Sổ học phí, điều chỉnh khi chuyển lớp            |
| public-site | Trang giới thiệu, feedback, hai bố cục           |

Chỉ thêm schema/service/repository/policy khi có chức năng thực tế. HTTP handlers và Server Actions là adapter mỏng.
