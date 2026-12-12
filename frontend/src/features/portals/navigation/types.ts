import type { LucideIcon } from "lucide-react";
import type { MessageKey } from "@qllh/i18n";

/** Trang con không có mục riêng trên menu; vẫn sáng mục cha khi đang mở. */
export type NavSubpage = { href: string; label: MessageKey };

/** Một mục menu. Không có `href` nghĩa là chức năng chưa mở (hiển thị "Sắp có"). */
export type NavLink = {
  label: MessageKey;
  icon: LucideIcon;
  href?: string;
  /** Hiện trên thanh điều hướng dưới cùng (mobile) của cổng giáo viên/học viên. */
  mobile?: boolean;
  /** Trang con gom vào mục này (ví dụ các trang trong Cài đặt trung tâm). */
  subpages?: NavSubpage[];
};

/**
 * Một nhóm trên sidebar: chữ nhỏ phía trên và đường kẻ bên dưới. Nhóm đầu
 * tiên (trang dùng hằng ngày) không cần nhãn.
 *
 * Nhóm có `icon` là mục cha thu/mở (cổng giáo viên): mỗi lúc chỉ một nhóm mở,
 * mục chưa có `href` được ẩn, và nhóm chỉ còn một mục thì hiện thẳng mục đó.
 */
export type NavSection = {
  id: string;
  label?: MessageKey;
  icon?: LucideIcon;
  items: NavLink[];
};

export type PortalNavigation = {
  /** Menu chính chia theo nhóm. */
  sections: NavSection[];
  /** Mục cố định ở chân sidebar, ngay trên thẻ người dùng. */
  footer: NavLink[];
  /** Mục cá nhân trong menu tài khoản (thẻ người dùng). */
  account: NavLink[];
};
