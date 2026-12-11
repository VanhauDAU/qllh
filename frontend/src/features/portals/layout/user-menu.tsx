"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronsUpDown, LogOut } from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@qllh/ui/components/avatar";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@qllh/ui/components/sidebar";
import { authClient } from "@/lib/auth-client";
import type { PortalKey } from "../paths";
import { portalNavigation } from "../navigation";
import { portalRoleLabel } from "./portal-labels";

export type PortalUser = {
  name: string;
  email: string;
  image?: string | null;
};

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const letters =
    words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words.at(-1)![0];
  return letters.toLocaleUpperCase();
}

function UserAvatar({ user, size }: { user: PortalUser; size?: "lg" }) {
  return (
    <Avatar size={size}>
      {user.image ? <AvatarImage src={user.image} alt="" /> : null}
      <AvatarFallback className="bg-accent text-xs font-semibold text-accent-foreground">
        {initials(user.name)}
      </AvatarFallback>
    </Avatar>
  );
}

/** Nội dung menu tài khoản, dùng chung cho thẻ ở sidebar và nút ở header. */
function UserMenuItems({
  portal,
  user,
  includeFooter,
}: {
  portal: PortalKey;
  user: PortalUser;
  /** Thêm các mục chân sidebar (khi menu mở từ header, sidebar đang ẩn). */
  includeFooter?: boolean;
}) {
  const t = useTranslations();
  const [signingOut, setSigningOut] = useState(false);
  const navigation = portalNavigation[portal];
  const links = includeFooter
    ? [...navigation.account, ...navigation.footer]
    : navigation.account;

  async function signOut() {
    setSigningOut(true);
    // Đăng xuất im lặng, chuyển ngay về trang đăng nhập.
    await authClient.signOut();
    window.location.assign("/login");
  }

  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex items-center gap-3 px-2 py-2 font-normal text-foreground">
          <UserAvatar user={user} size="lg" />
          <span className="grid min-w-0 leading-tight">
            <span className="truncate text-sm font-semibold">{user.name}</span>
            <span className="truncate text-xs text-muted-foreground">
              {user.email}
            </span>
            <span className="mt-1 text-xs text-muted-foreground">
              {t(portalRoleLabel[portal])}
            </span>
          </span>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        {links.map((item) =>
          item.href ? (
            <DropdownMenuItem
              key={item.label}
              render={<Link href={item.href} />}
            >
              <item.icon />
              {t(item.label)}
            </DropdownMenuItem>
          ) : null,
        )}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        variant="destructive"
        disabled={signingOut}
        onClick={signOut}
      >
        <LogOut />
        {t("logout")}
      </DropdownMenuItem>
    </>
  );
}

/** Nút tài khoản trên header; chỉ dùng trên điện thoại (sidebar ẩn). */
export function UserMenu({
  portal,
  user,
}: {
  portal: PortalKey;
  user: PortalUser;
}) {
  const t = useTranslations();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("shellAccountMenu")}
        render={
          <Button variant="ghost" className="h-10 gap-1 rounded-xl px-1" />
        }
      >
        <UserAvatar user={user} />
        <ChevronDown className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <UserMenuItems portal={portal} user={user} includeFooter />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Thẻ người dùng ở chân sidebar: ảnh, tên, email; bấm mở menu tài khoản.
 * Sidebar thu gọn thì chỉ còn ảnh đại diện.
 */
export function SidebarUserCard({
  portal,
  user,
}: {
  portal: PortalKey;
  user: PortalUser;
}) {
  const t = useTranslations();
  const { isMobile } = useSidebar();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={t("shellAccountMenu")}
            render={
              <SidebarMenuButton
                size="lg"
                tooltip={user.name}
                className="h-auto gap-2.5 rounded-xl px-2 py-2 data-popup-open:bg-sidebar-accent group-data-[collapsible=icon]:size-8!"
              />
            }
          >
            <UserAvatar user={user} />
            <span className="grid min-w-0 flex-1 text-left leading-tight">
              <span className="truncate text-sm font-medium">{user.name}</span>
              <span className="truncate text-xs text-sidebar-foreground/60">
                {user.email}
              </span>
            </span>
            <ChevronsUpDown className="ml-auto text-sidebar-foreground/50" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? "top" : "right"}
            align="end"
            sideOffset={isMobile ? 8 : 12}
            className="w-64"
          >
            <UserMenuItems portal={portal} user={user} />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
