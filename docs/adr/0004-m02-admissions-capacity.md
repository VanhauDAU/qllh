# ADR 0004 — Tuyển sinh, giữ chỗ và truy cập công khai M02

Trạng thái: Accepted, 09/12/2026.

## Bối cảnh

M02 mở các nghiệp vụ khóa học, lớp học, tuyển sinh và lời mời (SRS nhóm 07–09, `AT-009`–`AT-013`). Đây là milestone đầu tiên có dữ liệu chia sẻ giữa giáo viên và học viên trong cùng workspace, có truy cập của khách chưa đăng nhập và có tài nguyên khan hiếm (chỗ trong lớp, hạn mức học viên) bị tranh chấp đồng thời.

## Quyết định

1. Thêm hai module backend `classrooms` và `admissions` trong modular monolith; use case chéo miền (phát hành lời mời, nhận lời, kết thúc lớp) đi qua một coordinator dùng chung transaction, không gọi HTTP nội bộ.
2. Mọi lệnh thay đổi sức chứa, giữ chỗ, membership hoặc hạn mức học viên khóa hàng `Workspace` trước, rồi `Classroom` theo id tăng dần, đọc giờ database và kiểm tra lại sau khóa. Bộ đếm cache không bao giờ quyết định cấp chỗ.
3. Giữ chỗ là thực thể `SeatHold`; đơn và danh sách chờ không chiếm chỗ. Hết hạn được tính lúc đọc bằng giờ database; worker chỉ dọn trạng thái và gửi thông báo.
4. Truy cập công khai và người nhận lời mời dùng ngữ cảnh RLS hẹp riêng (`PUBLIC_ADMISSION`, `APPLICANT`, `INVITATION_ACCEPT`) do service đặt sau khi xác minh slug/token; không cấp cho khách hay Student quyền chung trên bảng tenant của giáo viên.
5. Token nghiệp vụ chỉ lưu hash; token thô không ghi vào outbox mà được worker sinh khi gửi email, kèm `tokenVersion` để vô hiệu link cũ.
6. M02 tạo lát cắt tối thiểu của `WorkspaceStudent`, `Membership`, `Receivable` và `CompletionSnapshot` để nhận lời nguyên tử; nghiệp vụ đầy đủ của các thực thể này vẫn thuộc M03/M06.
7. Kết thúc lớp dùng completion effect registry để milestone sau đăng ký hiệu ứng mà không sửa service lõi.

## Hệ quả

- Migration M02 cần SQL thủ công cho partial unique, constraint trigger, cột bất biến, RLS theo ngữ cảnh và hàm projection công khai `SECURITY DEFINER` có `search_path` cố định.
- Mọi đường ghi `SeatHold`/`Membership`/`Receivable` phải qua coordinator và có test race với PostgreSQL thật.
- Luồng M01 đưa token thô vào outbox cần được sửa riêng để đồng nhất với quyết định 5.

## Liên kết

- [Thiết kế chi tiết M02](../02-tong-quan/m02-thiet-ke-chi-tiet.md)
- [M02 — Phân công và quy ước chung](../02-tong-quan/m02-phan-cong.md)
- [ADR 0003](0003-m01-identity-tenancy.md)
