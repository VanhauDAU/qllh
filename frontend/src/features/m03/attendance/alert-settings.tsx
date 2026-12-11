"use client";
import { useTranslations } from "next-intl";
import { BellRing, Monitor, Play, Volume2, VolumeX } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@qllh/ui/components/popover";
import { cn } from "@qllh/ui/lib/utils";
import {
  playChime,
  useAlertPrefs,
  useNotifyPermission,
} from "./lesson-alert-prefs";

/**
 * Cài đặt nhắc điểm danh lúc vào học (theo thiết bị): bật/tắt âm báo, xin
 * quyền thông báo hệ thống và nghe thử.
 */
export function AlertSettings() {
  const t = useTranslations();
  const [prefs, update] = useAlertPrefs();
  const [permission, request] = useNotifyPermission();
  const needsAttention = permission === "default";
  return (
    <Popover>
      <PopoverTrigger
        render={<Button type="button" variant="outline" size="sm" />}
      >
        <span className="relative">
          <BellRing aria-hidden className="size-4" />
          {needsAttention && (
            <span className="absolute -top-1 -right-1 size-2 rounded-full bg-primary ring-2 ring-background" />
          )}
        </span>
        {t("m03AttendanceAlertSettings")}
      </PopoverTrigger>
      <PopoverContent className="w-[min(22rem,calc(100vw-2rem))] gap-4">
        <div className="space-y-1">
          <PopoverTitle>{t("m03AttendanceAlertSettings")}</PopoverTitle>
          <PopoverDescription>
            {t("m03AttendanceAlertSettingsHint")}
          </PopoverDescription>
        </div>
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted">
            {prefs.sound ? (
              <Volume2 aria-hidden className="size-4" />
            ) : (
              <VolumeX aria-hidden className="size-4 text-muted-foreground" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p id="alert-sound-label" className="font-medium">
              {t("m03AttendanceAlertSound")}
            </p>
            <button
              type="button"
              onClick={() => playChime()}
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <Play aria-hidden className="size-3" />
              {t("m03AttendanceAlertTest")}
            </button>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.sound}
            aria-labelledby="alert-sound-label"
            onClick={() => {
              update({ sound: !prefs.sound });
              if (!prefs.sound) playChime();
            }}
            className={cn(
              "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              prefs.sound ? "bg-primary" : "bg-input",
            )}
          >
            <span
              className={cn(
                "inline-block size-5 rounded-full bg-background shadow-sm transition-transform",
                prefs.sound ? "translate-x-[1.125rem]" : "translate-x-0.5",
              )}
            />
          </button>
        </div>
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted">
            <Monitor aria-hidden className="size-4" />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-medium">{t("m03AttendanceAlertSystem")}</p>
            <p className="text-xs text-muted-foreground">
              {t(
                permission === "granted"
                  ? "m03AttendanceAlertSystemOn"
                  : permission === "denied"
                    ? "m03AttendanceAlertSystemBlocked"
                    : permission === "unsupported"
                      ? "m03AttendanceAlertSystemUnsupported"
                      : "m03AttendanceAlertSystemOff",
              )}
            </p>
            {permission === "default" && (
              <Button size="sm" onClick={() => void request()}>
                {t("m03AttendanceAlertAllow")}
              </Button>
            )}
          </div>
        </div>
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          {t("m03AttendanceAlertNote")}
        </p>
      </PopoverContent>
    </Popover>
  );
}
