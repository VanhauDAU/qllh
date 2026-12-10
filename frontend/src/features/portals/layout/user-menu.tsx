"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, LogOut } from "lucide-react";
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
import { authClient } from "@/lib/auth-client";
import { useMascotSound } from "@/features/mascot";
import type { PortalKey } from "../paths";
import { portalNavigation } from "../navigation";
import { portalRoleLabel } from "./portal-labels";

export type PortalUser = {
  name: string;
  email: string;
  image?: string | null;
};

const GOODBYE_WAIT_MS = 2200;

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

export function UserMenu({
  portal,
  user,
}: {
  portal: PortalKey;
  user: PortalUser;
}) {
  const t = useTranslations();
  const [signingOut, setSigningOut] = useState(false);
  const sound = useMascotSound();

  async function signOut() {
    setSigningOut(true);
    // Pinky chào tạm biệt trong lúc đăng xuất; chỉ chờ phần câu nói còn lại
    // (tối đa GOODBYE_WAIT_MS) để không chặn người dùng lâu.
    const started = Date.now();
    const [spoken] = await Promise.all([
      sound.play("goodbye"),
      authClient.signOut(),
    ]);
    const remaining =
      Math.min(spoken, GOODBYE_WAIT_MS) - (Date.now() - started);
    if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
    window.location.assign("/login");
  }

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) sound.prefetch("goodbye");
      }}
    >
      <DropdownMenuTrigger
        aria-label={t("shellAccountMenu")}
        render={
          <Button
            variant="ghost"
            className="h-10 gap-2 rounded-xl px-1 lg:pr-2"
          />
        }
      >
        <UserAvatar user={user} />
        <span className="hidden min-w-0 text-left leading-tight lg:grid">
          <span className="max-w-40 truncate text-sm font-medium">
            {user.name}
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            {t(portalRoleLabel[portal])}
          </span>
        </span>
        <ChevronDown className="hidden text-muted-foreground lg:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-3 px-2 py-2 font-normal text-foreground">
            <UserAvatar user={user} size="lg" />
            <span className="grid min-w-0 leading-tight">
              <span className="truncate text-sm font-semibold">
                {user.name}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {user.email}
              </span>
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {portalNavigation[portal].secondary.map((item) =>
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
