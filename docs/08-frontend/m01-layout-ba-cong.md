# M01 — Layout ba cổng

Trạng thái: quyết định triển khai UI M01. Truy xuất: `USER-001–010`, `AUTH-001–013`, `RBAC-001–015`, `WS-001–024`, `ADMIN-001–032`, `PROFILE-001–028`; nghiệm thu `AT-001–008`, phần M01 của `AT-035/036`. Thiết kế chi tiết và ADR 0003 quyết định quyền và nghiệp vụ; tài liệu này quyết định cách trình bày.

## Khung chung

- Giữ URL riêng `/admin`, `/giaovien`, `/hocvien`; không có nút chuyển cổng. Route con của mỗi cổng kiểm tra session và vai trò trên server.
- Header 64 px trên desktop, tối thiểu 56 px trên mobile: thương hiệu làm việc, tên cổng/trang, ngôn ngữ, Sáng/Tối/Theo thiết bị và tài khoản/đăng xuất. Chỉ hiển thị thông báo khi có dữ liệu thật.
- Nội dung có tiêu đề, mô tả ngắn, hành động chính và trạng thái tải/rỗng/lỗi. Form giới hạn bề rộng đọc; bảng quản trị có vùng rộng và phương án card/cuộn trên mobile.
- Điều hướng dùng liên kết thật với trạng thái đang chọn, hỗ trợ bàn phím, `aria-current`, focus rõ, vùng chạm tối thiểu 44 px. Menu mobile mở từ header và đóng sau điều hướng.
- Dùng semantic tokens trong `frontend/ui`, font Noto Sans/Noto Sans SC, ba locale `vi/en/zh-CN`, ba chế độ theme và giảm chuyển động theo OS. Không dùng dữ liệu giả như dữ liệu thật.

## Admin

Sidebar trái khoảng 260 px trên desktop; mobile dùng menu mở từ header. Nhóm có nhãn và biểu tượng: **Quản lý** (Tổng quan, Giáo viên, Lời mời, Tài khoản, Workspace), **Vận hành** (Lưu trữ, Email, Hỗ trợ, Nhật ký), **Hệ thống** (Cấu hình, Bảo trì, Sức khỏe) và **Cá nhân** (Hồ sơ Admin). Trang Giáo viên lấy bảng tìm kiếm/lọc làm nội dung chính; form cấp tài khoản và thao tác của từng hàng mở trong dialog, tránh dồn nhiều form vào danh sách. Dashboard chỉ dùng projection được phép; không có dữ liệu lớp, điểm, phí hay nội dung tệp.

## Giáo viên

Sidebar trái gọn, cùng cơ chế mobile. Mục: Tổng quan, Workspace, Dung lượng và hạn mức, Giới thiệu giáo viên, Hồ sơ công khai bản nháp, Tài khoản, Hỗ trợ. Header có tên và trạng thái workspace khi dữ liệu đã tải. Bản nháp công khai chỉ lưu và xem trước; M01 không xuất bản.

## Học viên

M01 chỉ có Tổng quan tài khoản, Hồ sơ, Bảo mật/Thiết bị, Quyền riêng tư và Hỗ trợ. Dùng điều hướng gọn ở header trên desktop và menu trên mobile, không đặt sidebar rộng. Không tạo màn lớp/lịch/kết quả giả; menu nghiệp vụ sẽ mở rộng khi M02–M03 có dữ liệu và quyền thật.

## Thư viện và ranh giới

Dùng các dependency đã có: Next.js App Router/Server Components, `@qllh/ui` (Base UI, Tailwind/CVA), Lucide, next-intl, React Hook Form/Zod cho form, TanStack Table cho bảng Admin phức tạp. Chỉ dùng TanStack Query khi màn tương tác cần cache client. Không dùng thư viện kéo thả hoặc grid layout cho M01. Client component chỉ xử lý tương tác; route/server adapter gọi service và không import database vào client.

## Thứ tự thực hiện

1. Dựng shell/điều hướng và một màn thật cho mỗi vai trò.
2. Hoàn thiện nhóm tài khoản chung, rồi workspace/giới thiệu của Giáo viên và nghiệp vụ Admin.
3. Nối trạng thái lỗi, xác nhận thao tác, i18n/theme/mobile; E2E/a11y cùng từng luồng.
4. Đối chiếu ma trận SRS và nghiệm thu `AT-001–008` trước khi đổi trạng thái M01.
