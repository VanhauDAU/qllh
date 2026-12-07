# Frontend và design system

Theme có Sáng/Tối/Theo thiết bị, mặc định theo thiết bị. Cookie `theme` lưu 1 năm, bootstrap script trong head tránh chớp sai màu; cập nhật theo OS khi đang ở system. Cookie `locale` lưu `vi` hoặc `zh-CN`; next-intl format/render theo locale, không tự dịch nội dung.

Noto Sans (Latin + Vietnamese) và Noto Sans SC tự host qua Fontsource; unicode-range chỉ tải phần font cần thiết. Không giãn Hán tự, không giả chữ nghiêng. Màu ngà/sage/dusty rose dùng semantic CSS tokens trong `frontend/ui/src/styles.css`. Trạng thái phải có chữ hoặc icon, focus rõ, vùng bấm 44px, giảm motion theo OS.

UI primitives là mã thuộc dự án, dùng Base UI và class-variance-authority theo shadcn Nova, không phải toàn bộ registry component đã được cài. `components.json` ghi preset; chỉ thêm component khi cần. TanStack Table/Query, React Hook Form/Zod và thư viện kéo thả đã có dependency, chưa tạo nghiệp vụ/editor.

Trang `/` là UI specimen có nhãn dữ liệu mẫu; `/login` chỉ là mẫu. Khi thêm màn hình, kiểm tra hai locale × hai theme ở mobile/desktop, bao gồm bộ gõ Trung và nội dung dài.
