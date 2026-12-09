# Điểm mở rộng nghiệp vụ

M01 đã triển khai nền `identity`, `profiles`, `workspaces` và `admin` trong `@qllh/services/src/m01`, với adapter auth/composition ở `backend/src`. Các module milestone sau vẫn chưa triển khai:

`backend/src/portals` giữ các adapter truy cập theo cổng: học viên dùng session/role M01, giáo viên có guard riêng, Admin có guard TOTP. Quy tắc dữ liệu và transaction vẫn thuộc service theo miền nghiệp vụ; không nhân bản service cho mỗi cổng.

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
