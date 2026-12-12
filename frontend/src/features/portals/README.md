# Ba cổng giao diện

- `app/(portals)/hocvien`, `giaovien`, `admin`: URL và các trang riêng của từng cổng. Route group không đổi URL. Trang `[section]` chuyển query string (`?tab=`, bộ lọc, trang) xuống màn hình qua `flattenSearchParams`.
- Mỗi cổng có nhóm `(shell)/` với `layout.tsx` dựng khung (`PortalFrame`) và `loading.tsx` chỉ cho vùng nội dung: khung (sidebar, header) giữ nguyên khi chuyển trang, không dựng lại và không truy vấn lại hồ sơ/ảnh/thông báo. Trang kích hoạt, TOTP và trang chỉ chuyển hướng nằm ngoài `(shell)`.
- `features/portals/paths.ts`: URL và vai trò tương ứng, dùng cho điều hướng ở frontend.
- `features/portals/navigation/`: cấu hình menu, mỗi cổng một file (`admin.ts`, `teacher.ts`, `student.ts`). Mục không có `href` hiển thị "Sắp có"; khi chức năng xong chỉ cần thêm `href`. Nhóm có `icon` (cổng giáo viên) là mục cha thu/mở, mỗi lúc chỉ một nhóm mở; trong nhóm này mục chưa có `href` được ẩn. Tiêu đề trang và breadcrumb trên header suy ra từ cấu hình này.
- `features/portals/layout/`: khung dùng chung — `portal-frame.tsx` (server: `PortalFrame` cho layout — kiểm tra quyền, hồ sơ, ảnh đại diện, thông báo hệ thống, màu workspace; `PortalGuard` cho từng trang — kiểm quyền và chuyển hướng) và `portal-shell.tsx` (client: sidebar shadcn, header, banner thông báo, thanh tab dưới của học viên).
- `features/portals/account/`: trang Tài khoản dùng chung ba cổng, chia tab Hồ sơ · Bảo mật · Thiết bị · Liên kết · Dữ liệu.
- `features/portals/admin/`: màn quản trị (bảng có lọc/phân trang trên URL, thao tác từng hàng trong dialog).
- `features/portals/teacher/`: Workspace (tab Tổng quan · Thương hiệu · Giao diện · Đường dẫn & đóng) và Giới thiệu giáo viên.
- `features/portals/shared/`: thành phần dùng chung — `PageHeader`, `DataPanel`, `SectionTabs`, `FilterBar`, `ListPagination`, `ActionDialog`, `StatusBadge`, `UsageMeter`, `viewer.ts` (đọc actor/quyền cổng/hồ sơ/workspace một lần mỗi request bằng `cache` của React; layout, trang và `generateMetadata` dùng chung).

Quy ước UI:

- Trang nhiều mục độc lập dùng `SectionTabs` (tab là link `?tab=`), server chỉ dựng tab đang mở; nút Quay lại và link chia sẻ giữ đúng tab.
- Không hiển thị mã kỹ thuật cho người dùng: trạng thái dùng khóa `status_*`, lỗi API `err_*`, vai trò `role_*`, nhật ký `auditAction_*`/`auditTarget_*`, email `emailTemplate_*`, múi giờ `tz_*`. Mã gốc chỉ nằm trong `title` để Admin tra cứu.
- Màu workspace: `lib/brand-theme.ts` sinh token Sáng/Tối từ một mã hex và đảm bảo tương phản AA; chỉ áp dụng trong cổng giáo viên.

Khi thêm màn hình cho một cổng, đặt route dưới thư mục cổng đó, đặt trong nhóm `(shell)/` của cổng, thêm mục vào file navigation tương ứng và bọc trang bằng `PortalGuard` (layout không chạy lại khi chuyển trang phía client nên trang phải tự kiểm quyền). Dữ liệu hiển thị trên khung (tên, ảnh, màu workspace) chỉ cập nhật khi `router.refresh()`; `useFormSubmit` đã tự gọi sau khi lưu thành công. Component client chỉ cần hằng số/hàm thuần của domain thì import `@qllh/domain/client` (không kéo zod); `@qllh/domain/server` (schema mật khẩu, crypto của Node) không bao giờ import vào client. Chỉ nhóm mục khi chúng cùng một nghiệp vụ nhiều bước; mục dùng hằng ngày để phẳng. Chỉ chuyển mã vào `shared` khi nhiều cổng thật sự dùng cùng hành vi. Các trang `/account`, `/activate*`, `/two-factor*` ở ngoài route group chỉ giữ chuyển hướng tương thích; `/forgot-password`, `/reset-password`, `/role-change/consent` là trang công khai dùng `AuthShell`.
