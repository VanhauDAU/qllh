# Ba cổng giao diện

- `app/(portals)/hocvien`, `giaovien`, `admin`: URL và các trang riêng của từng cổng. Route group không đổi URL.
- `features/portals/shared`: form đăng nhập, trang chờ và đăng xuất đang dùng chung trong M01.
- `features/portals/paths.ts`: URL và vai trò tương ứng, dùng cho điều hướng ở frontend.

Khi thêm màn hình cho một cổng, đặt route dưới thư mục cổng đó và mã UI theo feature tương ứng. Chỉ chuyển mã vào `shared` khi nhiều cổng thật sự dùng cùng hành vi. Các trang `/account`, `/activate*`, `/two-factor*` ở ngoài route group chỉ giữ chuyển hướng tương thích.
