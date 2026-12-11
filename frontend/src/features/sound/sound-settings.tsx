"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BellRing, Volume2, VolumeX } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { cn } from "@qllh/ui/lib/utils";
import { useMascotSound } from "../mascot/hooks/useMascotSound";
import { stopMascotSound } from "../mascot/sound/player";
import {
  desktopPermission,
  setDesktopNotifications,
  type DesktopPermission,
} from "../realtime/desktop";
import { previewNotificationTone } from "../realtime/sound";
import { useSoundPref } from "./prefs";

/**
 * Cài đặt âm thanh và thông báo (ADR 0012) — lưu trên thiết bị này.
 * Dùng chung cho menu ở thanh đầu cổng và tab "Âm thanh" trong trang tài khoản.
 */

function subscribeNever() {
  return () => {};
}

/** Quyền thông báo của trình duyệt (đọc lại sau mỗi lần người dùng bấm). */
function useDesktopPermission() {
  const initial = useSyncExternalStore(
    subscribeNever,
    desktopPermission,
    () => "unsupported" as DesktopPermission,
  );
  const [override, setOverride] = useState<DesktopPermission | null>(null);
  return [override ?? initial, setOverride] as const;
}

export function useSoundSettings() {
  const [mascot, setMascot] = useSoundPref("mascot");
  const [notifications, setNotifications] = useSoundPref("notifications");
  const [toasts, setToasts] = useSoundPref("toasts");
  const [desktopPref] = useSoundPref("desktop");
  const [permission, setPermission] = useDesktopPermission();
  const { play } = useMascotSound();
  return {
    mascot,
    notifications,
    toasts,
    desktop: desktopPref && permission === "granted",
    permission,
    allMuted: !mascot && !notifications && !toasts,
    setMascot(next: boolean) {
      setMascot(next);
      if (next) void play("success");
      else stopMascotSound();
    },
    setNotifications(next: boolean) {
      setNotifications(next);
      if (next) void previewNotificationTone("important");
    },
    setToasts,
    async setDesktop(next: boolean) {
      setPermission(await setDesktopNotifications(next));
    },
  };
}

/** Menu nhanh ở thanh đầu cổng (thay nút loa Pinky). */
export function SoundMenu({
  settingsHref,
  notifications = true,
  className,
}: {
  settingsHref?: string;
  /** Cổng có thông báo realtime (giáo viên/học viên); Admin không có chuông. */
  notifications?: boolean;
  className?: string;
}) {
  const t = useTranslations();
  const settings = useSoundSettings();
  const muted = notifications
    ? settings.allMuted
    : !settings.mascot && !settings.toasts;
  const Icon = muted ? VolumeX : Volume2;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("soundMenuLabel")}
        title={t("soundMenuLabel")}
        render={<Button variant="ghost" size="icon-sm" className={className} />}
      >
        <Icon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("soundMenuTitle")}</DropdownMenuLabel>
          {notifications ? (
            <DropdownMenuCheckboxItem
              closeOnClick={false}
              checked={settings.notifications}
              onCheckedChange={settings.setNotifications}
              className="min-h-11"
            >
              {t("soundNotifications")}
            </DropdownMenuCheckboxItem>
          ) : null}
          <DropdownMenuCheckboxItem
            closeOnClick={false}
            checked={settings.mascot}
            onCheckedChange={settings.setMascot}
            className="min-h-11"
          >
            {t("soundMascot")}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            closeOnClick={false}
            checked={settings.toasts}
            onCheckedChange={settings.setToasts}
            className="min-h-11"
          >
            {t("soundToasts")}
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        {notifications ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DesktopMenuItem settings={settings} />
            </DropdownMenuGroup>
          </>
        ) : null}
        {settingsHref ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="min-h-11"
              render={<Link href={settingsHref} />}
            >
              {t("soundMoreSettings")}
            </DropdownMenuItem>
          </>
        ) : null}
        <p className="px-2 pt-1 pb-2 text-xs text-muted-foreground">
          {t("soundDeviceNote")}
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DesktopMenuItem({
  settings,
}: {
  settings: ReturnType<typeof useSoundSettings>;
}) {
  const t = useTranslations();
  if (settings.permission === "unsupported")
    return (
      <p className="px-2 py-2 text-xs text-muted-foreground">
        {t("soundDesktopUnsupported")}
      </p>
    );
  if (settings.permission === "denied")
    return (
      <p className="px-2 py-2 text-xs text-muted-foreground">
        {t("soundDesktopDenied")}
      </p>
    );
  return (
    <DropdownMenuCheckboxItem
      closeOnClick={false}
      checked={settings.desktop}
      onCheckedChange={(next) => void settings.setDesktop(next)}
      className="min-h-11"
    >
      <BellRing />
      {t("soundDesktop")}
    </DropdownMenuCheckboxItem>
  );
}

/** Mục cài đặt đầy đủ (trang tài khoản → tab Âm thanh). */
export function SoundSettingsPanel({
  notifications = true,
}: {
  notifications?: boolean;
}) {
  const t = useTranslations();
  const settings = useSoundSettings();
  type Row = {
    key: "notifications" | "mascot" | "toasts";
    title: string;
    hint: string;
    checked: boolean;
    onChange: (next: boolean) => void;
  };
  const allRows: Row[] = [
    {
      key: "notifications",
      title: t("soundNotifications"),
      hint: t("soundNotificationsHint"),
      checked: settings.notifications,
      onChange: settings.setNotifications,
    },
    {
      key: "mascot",
      title: t("soundMascot"),
      hint: t("soundMascotHint"),
      checked: settings.mascot,
      onChange: settings.setMascot,
    },
    {
      key: "toasts",
      title: t("soundToasts"),
      hint: t("soundToastsHint"),
      checked: settings.toasts,
      onChange: settings.setToasts,
    },
  ];
  const rows = allRows.filter(
    (row) => notifications || row.key !== "notifications",
  );
  const tones = ["info", "important", "positive", "negative"] as const;
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3" aria-label={t("soundMenuTitle")}>
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center gap-4 p-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium" id={`sound-${row.key}`}>
                  {row.title}
                </p>
                <p className="text-sm text-muted-foreground">{row.hint}</p>
              </div>
              <Switch
                labelledBy={`sound-${row.key}`}
                checked={row.checked}
                onChange={row.onChange}
              />
            </li>
          ))}
        </ul>
      </section>

      {notifications ? (
        <>
          <section
            className="flex flex-col gap-3"
            aria-labelledby="tone-heading"
          >
            <div>
              <h2 id="tone-heading" className="text-base font-semibold">
                {t("soundPreviewTitle")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t("soundPreviewHint")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {tones.map((tone) => (
                <Button
                  key={tone}
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={!settings.notifications}
                  onClick={() => void previewNotificationTone(tone)}
                >
                  <Volume2 />
                  {t(`soundTone_${tone}`)}
                </Button>
              ))}
            </div>
          </section>

          <section
            className="flex flex-col gap-3"
            aria-labelledby="desktop-heading"
          >
            <div>
              <h2 id="desktop-heading" className="text-base font-semibold">
                {t("soundDesktop")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t("soundDesktopHint")}
              </p>
            </div>
            <div className="flex items-center gap-4 rounded-xl border bg-card p-4">
              <p
                className="min-w-0 flex-1 text-sm"
                id="desktop-state"
                role="status"
              >
                {settings.permission === "unsupported"
                  ? t("soundDesktopUnsupported")
                  : settings.permission === "denied"
                    ? t("soundDesktopDenied")
                    : settings.desktop
                      ? t("soundDesktopOn")
                      : t("soundDesktopOff")}
              </p>
              {settings.permission === "default" ||
              settings.permission === "granted" ? (
                <Switch
                  labelledBy="desktop-heading"
                  checked={settings.desktop}
                  onChange={(next) => void settings.setDesktop(next)}
                />
              ) : null}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}

/** Công tắc tối giản (vùng bấm 44px, có trạng thái cho trình đọc màn hình). */
function Switch({
  checked,
  onChange,
  labelledBy,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  labelledBy: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-6 w-11 items-center rounded-full border transition-colors motion-reduce:transition-none",
          checked
            ? "border-primary bg-primary"
            : "border-transparent bg-input dark:bg-input/80",
        )}
      >
        <span
          className={cn(
            "inline-block size-5 rounded-full bg-background shadow-sm transition-transform motion-reduce:transition-none",
            checked ? "translate-x-5" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}
