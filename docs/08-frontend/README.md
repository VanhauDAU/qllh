# Frontend và design system

Theme có Sáng/Tối/Theo thiết bị, mặc định theo thiết bị. Cookie `theme` lưu 1 năm, bootstrap script trong head tránh chớp sai màu; cập nhật theo OS khi đang ở system. Cookie `locale` lưu `vi`, `en` hoặc `zh-CN`; next-intl format/render theo locale, không tự dịch nội dung.

Noto Sans (Latin + Vietnamese) và Noto Sans SC tự host qua Fontsource; unicode-range chỉ tải phần font cần thiết. Không giãn Hán tự, không giả chữ nghiêng. Tông màu "Bạc hà" dùng semantic tokens theo quy ước shadcn trong `frontend/ui/src/styles/theme.css` (sáng/tối, đạt tương phản AA); CSS class cũ của các màn M01 nằm ở `frontend/ui/src/styles/legacy.css`, import vào layer `components` để utility Tailwind luôn thắng. Trạng thái phải có chữ hoặc icon, focus rõ, vùng bấm 44px, giảm motion theo OS.

UI primitives lấy từ registry shadcn/ui style `base-nova` (Base UI + Tailwind + CVA), mã nằm trong `frontend/ui/src/components/` và import qua `@qllh/ui/components/<tên>`. Thêm component bằng `pnpm dlx shadcn@latest add <tên>` trong `frontend/ui` (đã có `components.json`); chỉ thêm khi cần. `Button/Input/Modal` export từ `@qllh/ui` là component cũ dùng class trong `legacy.css`, sẽ thay dần bằng component shadcn. TanStack Table/Query, React Hook Form/Zod và thư viện kéo thả đã có dependency, chưa tạo nghiệp vụ/editor.

Ba cổng `/hocvien`, `/giaovien`, `/admin` nằm dưới `frontend/src/app/(portals)/`, dùng chung form đăng nhập tại `frontend/src/features/portals/shared/`. Route group không đổi URL. Mỗi URL hiển thị form khi chưa xác thực, shell đúng vai trò khi đã xác thực; không có thanh chuyển cổng. `/` chuyển về `/hocvien`. Các luồng kích hoạt nằm tại `/giaovien/activate` và `/admin/activate`; TOTP tại `/admin/two-factor`. `/account` và các URL auth cũ chỉ chuyển hướng tương thích. Đường dẫn `/login?portal=...` chuyển về cổng tương ứng. Giao diện M01 bên trong ba cổng đã hoàn thành và có E2E với tài khoản đăng nhập tạm; mục nghiệp vụ của milestone sau hiển thị "Sắp có". Kiểm tra ba locale × hai theme ở mobile/desktop, bao gồm bộ gõ Trung và nội dung dài.

[Layout ba cổng M01](m01-layout-ba-cong.md) chốt header, điều hướng, vùng nội dung và menu theo vai trò (đã triển khai trong M01).

Mascot Pinky: xem [mascot-pinky.md](mascot-pinky.md) — asset Figma, API component, animation, bảng QA `/preview/mascot`.
