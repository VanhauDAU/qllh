# M01 — Layout ba cổng

Trạng thái: quyết định triển khai UI M01. Truy xuất: `USER-001–010`, `AUTH-001–013`, `RBAC-001–015`, `WS-001–024`, `ADMIN-001–032`, `PROFILE-001–028`; nghiệm thu `AT-001–008`, phần M01 của `AT-035/036`. Thiết kế chi tiết và ADR 0003 quyết định quyền và nghiệp vụ; tài liệu này quyết định cách trình bày.

## Khung chung

- Giữ URL riêng `/admin`, `/giaovien`, `/hocvien`; không có nút chuyển cổng. Route con của mỗi cổng kiểm tra session và vai trò trên server (`features/portals/layout/portal-frame.tsx`).
- Bố cục shadcn/ui `Sidebar` dạng nổi (floating), thu về thanh icon trên desktop (nhớ trạng thái bằng cookie `sidebar_state`, phím tắt Ctrl/⌘+B), mở dạng sheet trên mobile và đóng sau điều hướng.
- Menu chia nhóm (Admin và Học viên, cập nhật 11/12/2026): mọi mục luôn hiện, không mở/đóng. Nhóm đầu (trang dùng hằng ngày) không nhãn; các nhóm sau có chữ nhỏ viết hoa phía trên và đường kẻ bên dưới. Khi sidebar thu gọn, nhãn ẩn, chỉ còn đường kẻ ngắn phân cách. Mục chưa có chức năng hiển thị nhãn "Sắp có", không dẫn tới màn giả. Cấu hình ở `features/portals/navigation/*.ts` (`sections`, `footer`, `account`); trang con không có mục riêng khai báo trong `subpages` của mục cha để mục cha vẫn sáng và breadcrumb có đường quay lại.
- Menu cha con của cổng giáo viên (chủ dự án chọn ngày 12/12/2026): nhóm khai báo thêm `icon` trong `sections` là mục cha thu/mở, **mỗi lúc chỉ một nhóm mở**. Nhóm chứa trang hiện tại tự mở; sang trang không thuộc nhóm nào thì giữ nguyên nhóm đang mở. Nhóm đã thu mà chứa trang hiện tại vẫn có icon màu chủ đạo. Mục chưa có `href` được ẩn (không ghi "Sắp có"); nhóm chỉ còn một mục thì hiện thẳng mục đó, không có tên nhóm trên breadcrumb. Sidebar dạng icon: nhóm mở thành menu bay ra khi rê chuột hoặc bấm.
- Chân sidebar: các mục cố định (`footer`) rồi thẻ người dùng (ảnh, tên, email; bấm mở menu tài khoản: hồ sơ, đăng xuất). Trên máy tính menu tài khoản chỉ nằm ở thẻ này; header chỉ còn nút ảnh đại diện trên điện thoại.
- Header nổi, dính đầu trang: nút thu/mở sidebar, breadcrumb (Cổng › Nhóm › [Mục cha ›] Trang) và tiêu đề trang suy ra từ cấu hình menu, ngày giờ theo múi giờ tài khoản (24h), chọn ngôn ngữ, chọn Sáng/Tối/Theo thiết bị, menu tài khoản trên điện thoại. Chỉ hiển thị thông báo khi có dữ liệu thật.
- Nội dung có tiêu đề, mô tả ngắn, hành động chính và trạng thái tải/rỗng/lỗi. Form giới hạn bề rộng đọc; bảng quản trị có vùng rộng và phương án card/cuộn trên mobile.
- Trang có nhiều mục độc lập (Tài khoản, Workspace) chia tab theo URL `?tab=` thay vì một trang dài; mỗi tab chỉ chứa một nhóm việc và có nút lưu riêng.
- Kết quả thao tác (lưu, gửi, lỗi) hiện bằng toast Sonner ở góc trên bên phải, ngay dưới header, không chèn vào form để bố cục không xê dịch; toast theo Sáng/Tối, nhãn trợ năng dịch ba locale, có âm báo nhỏ tạo bằng Web Audio (thành công/lỗi khác âm). Dùng `toast` từ `@qllh/ui/components/sonner`. Thông tin là nội dung (hướng dẫn, kết quả tra cứu) vẫn nằm trong trang. Form gửi bằng `submitForm` (`frontend/src/lib/form-submit.ts`) để giữ dữ liệu đã nhập khi lỗi.
- Không hiển thị mã kỹ thuật (mã trạng thái, mã lỗi, mã hành động nhật ký, mã múi giờ); mọi nhãn đều qua i18n ba locale.
- Tông "Bạc hà" trong `frontend/ui/src/styles/theme.css`, bo góc 12 px, font Noto Sans/Noto Sans SC, ba locale `vi/en/zh-CN`, ba chế độ theme và giảm chuyển động theo OS. Không dùng dữ liệu giả như dữ liệu thật.

## Admin

Nội dung rộng tối đa 1440 px, ưu tiên bảng và cấu hình. Menu theo ADMIN-032: Tổng quan · **Người dùng** (Giáo viên, Lời mời giáo viên, Tài khoản, Workspace) · **Vận hành** (Lưu trữ, Email, Yêu cầu hỗ trợ, Nhật ký hệ thống) · **Hệ thống** (Cấu hình, Ngày nghỉ, Bảo trì, Sức khỏe); Hồ sơ Admin trong menu tài khoản ở thẻ người dùng. Trang Giáo viên lấy bảng tìm kiếm/lọc làm nội dung chính; form cấp tài khoản và thao tác của từng hàng mở trong dialog. Dashboard chỉ dùng projection được phép; không có dữ liệu lớp, điểm, phí hay nội dung tệp.

## Giáo viên

Nội dung rộng tối đa 1440 px, ưu tiên thao tác nhanh và lịch. Sidebar hiển thị tên workspace dưới thương hiệu. Giáo viên chọn màu chủ đạo cho cổng của mình ở Workspace › Giao diện (8 màu gợi ý hoặc mã hex tùy chỉnh, xem trước trực tiếp cả trang và mẫu Sáng/Tối); hệ thống tự sinh bảng màu Tối và giữ tương phản chữ ≥ 4.5:1. Màu không áp dụng cho cổng Admin/Học viên ở M01. Menu (12/12/2026): Tổng quan · Lịch dạy · **Lớp & học viên** (Lớp học, Học viên, Điểm danh, Nhận xét) · **Học liệu & bài tập** (Khóa học, Kho tài liệu, Bài tập, Chấm điểm) · Tuyển sinh; khi Học phí có trang, Tuyển sinh và Học phí gộp thành nhóm **Tuyển sinh & học phí**; chân sidebar có Hỗ trợ và **Cài đặt trung tâm**, Tài khoản nằm trong thẻ người dùng.

Cài đặt trung tâm (`/giaovien/cai-dat`) gom thiết lập ít dùng ra khỏi sidebar: lưới thẻ theo chủ đề (Trung tâm & thương hiệu, Trang công khai, Tiền bạc & ưu đãi, Tích hợp, Gói & dữ liệu), mỗi dòng mở đúng trang/tab cần sửa (Workspace `?tab=`, Hồ sơ công khai, Giới thiệu giáo viên, trang tuyển sinh từng lớp); chân thẻ cho biết trạng thái thật (trung tâm hoạt động, Google Meet đã kết nối, dung lượng đã dùng). Ô tìm kiếm lọc ngay trên trang, không phân biệt dấu. Cuối trang chỉ sang Tài khoản cho hồ sơ cá nhân. Workspace, Hồ sơ công khai, Giới thiệu giáo viên là `subpages` của mục này.

## Học viên

Mobile-first: nội dung hẹp tối đa 1024 px; trên điện thoại có thanh tab dưới cùng (Tổng quan, Hỗ trợ, Tài khoản, Thêm → mở menu đầy đủ). Menu ngắn (11/12/2026): Tổng quan · Lịch học · **Học tập** (Lớp của tôi, Tài liệu, Bài tập, Kết quả học tập) · **Cá nhân** (Học phí, Phản hồi); Hỗ trợ ở chân sidebar, Tài khoản trong thẻ người dùng. Không tạo màn lớp/lịch/kết quả giả; mục nghiệp vụ để "Sắp có" tới khi M02–M03 có dữ liệu và quyền thật, khi đó thêm `href` và cờ `mobile` trong `navigation/student.ts`.

## Thư viện và ranh giới

Dùng các dependency đã có: Next.js App Router/Server Components, `@qllh/ui` (component shadcn/ui style `base-nova` trên Base UI, Tailwind/CVA, `tw-animate-css` cho chuyển động), Lucide, next-intl, Sonner (toast, chủ dự án yêu cầu 09/12/2026), React Hook Form/Zod cho form, TanStack Table cho bảng Admin phức tạp. Chỉ dùng TanStack Query khi màn tương tác cần cache client. Không dùng thư viện kéo thả hoặc grid layout cho M01. Client component chỉ xử lý tương tác; route/server adapter gọi service và không import database vào client.

## Thứ tự thực hiện

1. Dựng shell/điều hướng và một màn thật cho mỗi vai trò.
2. Hoàn thiện nhóm tài khoản chung, rồi workspace/giới thiệu của Giáo viên và nghiệp vụ Admin.
3. Nối trạng thái lỗi, xác nhận thao tác, i18n/theme/mobile; E2E/a11y cùng từng luồng.
4. Đối chiếu ma trận SRS và nghiệm thu `AT-001–008` trước khi đổi trạng thái M01.
