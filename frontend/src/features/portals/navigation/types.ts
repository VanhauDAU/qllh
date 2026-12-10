import type { LucideIcon } from "lucide-react";
import type { MessageKey } from "@qllh/i18n";

/** Một mục menu. Không có `href` nghĩa là chức năng chưa mở (hiển thị "Sắp có"). */
export type NavLink = {
  type: "link";
  label: MessageKey;
  icon: LucideIcon;
  href?: string;
  /** Hiện trên thanh điều hướng dưới cùng (mobile) của cổng giáo viên/học viên. */
  mobile?: boolean;
};

/** Nhóm thu gọn được. Chỉ dùng khi các mục thật sự cùng một nghiệp vụ. */
export type NavGroup = {
  type: "group";
  id: string;
  label: MessageKey;
  icon: LucideIcon;
  items: NavLink[];
};

export type NavEntry = NavLink | NavGroup;

export type PortalNavigation = {
  /** Menu chính: trộn mục phẳng và nhóm. */
  main: NavEntry[];
  /** Mục cá nhân ở chân sidebar và trong menu tài khoản. */
  secondary: NavLink[];
};
