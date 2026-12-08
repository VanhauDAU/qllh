# Frontend và design system

Theme có Sáng/Tối/Theo thiết bị, mặc định theo thiết bị. Cookie `theme` lưu 1 năm, bootstrap script trong head tránh chớp sai màu; cập nhật theo OS khi đang ở system. Cookie `locale` lưu `vi`, `en` hoặc `zh-CN`; next-intl format/render theo locale, không tự dịch nội dung.

Noto Sans (Latin + Vietnamese) và Noto Sans SC tự host qua Fontsource; unicode-range chỉ tải phần font cần thiết. Không giãn Hán tự, không giả chữ nghiêng. Màu ngà/sage/dusty rose dùng semantic CSS tokens trong `frontend/ui/src/styles.css`. Trạng thái phải có chữ hoặc icon, focus rõ, vùng bấm 44px, giảm motion theo OS.

UI primitives là mã thuộc dự án, dùng Base UI và class-variance-authority theo shadcn Nova, không phải toàn bộ registry component đã được cài. `components.json` ghi preset; chỉ thêm component khi cần. TanStack Table/Query, React Hook Form/Zod và thư viện kéo thả đã có dependency, chưa tạo nghiệp vụ/editor.

Ba cổng `/hocvien`, `/giaovien`, `/admin` nằm dưới `frontend/src/app/(portals)/`, dùng chung form đăng nhập và trang chờ tại `frontend/src/features/portals/shared/`. Route group không đổi URL. Mỗi URL hiển thị form khi chưa xác thực, trang chờ tối giản của đúng vai trò khi đã xác thực; không có thanh chuyển cổng. `/` chuyển về `/hocvien`. Các luồng kích hoạt nằm tại `/giaovien/activate` và `/admin/activate`; TOTP tại `/admin/two-factor`. `/account` và các URL auth cũ chỉ chuyển hướng tương thích. Đường dẫn `/login?portal=...` chuyển về cổng tương ứng. Chưa có giao diện chi tiết bên trong cổng. Kiểm tra ba locale × hai theme ở mobile/desktop, bao gồm bộ gõ Trung và nội dung dài.
