# Frontend và design system

Theme có Sáng/Tối/Theo thiết bị, mặc định theo thiết bị. Cookie `theme` lưu 1 năm, bootstrap script trong head tránh chớp sai màu; cập nhật theo OS khi đang ở system. Cookie `locale` lưu `vi`, `en` hoặc `zh-CN`; next-intl format/render theo locale, không tự dịch nội dung.

Noto Sans (Latin + Vietnamese) và Noto Sans SC tự host qua Fontsource; unicode-range chỉ tải phần font cần thiết. Không giãn Hán tự, không giả chữ nghiêng. Màu ngà/sage/dusty rose dùng semantic CSS tokens trong `frontend/ui/src/styles.css`. Trạng thái phải có chữ hoặc icon, focus rõ, vùng bấm 44px, giảm motion theo OS.

UI primitives là mã thuộc dự án, dùng Base UI và class-variance-authority theo shadcn Nova, không phải toàn bộ registry component đã được cài. `components.json` ghi preset; chỉ thêm component khi cần. TanStack Table/Query, React Hook Form/Zod và thư viện kéo thả đã có dependency, chưa tạo nghiệp vụ/editor.

Ba cổng `/hocvien`, `/giaovien`, `/admin` nằm dưới `frontend/src/app/(portals)/`, dùng chung form đăng nhập tại `frontend/src/features/portals/shared/`. Route group không đổi URL. Mỗi URL hiển thị form khi chưa xác thực, shell đúng vai trò khi đã xác thực; không có thanh chuyển cổng. `/` chuyển về `/hocvien`. Các luồng kích hoạt nằm tại `/giaovien/activate` và `/admin/activate`; TOTP tại `/admin/two-factor`. `/account` và các URL auth cũ chỉ chuyển hướng tương thích. Đường dẫn `/login?portal=...` chuyển về cổng tương ứng. Giao diện bên trong đang được triển khai theo từng luồng M01 và chưa được nghiệm thu đầy đủ với tài khoản đăng nhập. Kiểm tra ba locale × hai theme ở mobile/desktop, bao gồm bộ gõ Trung và nội dung dài.

[Layout ba cổng M01](m01-layout-ba-cong.md) chốt header, điều hướng, vùng nội dung và menu theo vai trò để thay trang chờ trong nhánh triển khai UI.
