"use client";
import { useTranslations, useLocale } from "next-intl";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveLocale } from "@/lib/actions";
import { applyTheme } from "@/lib/theme-client";
import type { Theme } from "@qllh/domain";
import { MascotSoundToggle } from "@/features/mascot/components/MascotSoundToggle";
export function Preferences({ initialTheme }: { initialTheme: Theme }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [theme, setTheme] = useState(initialTheme);
  function changeTheme(value: Theme) {
    applyTheme(value);
    setTheme(value);
  }
  return (
    <div className="toolbar">
      <label>
        <span className="sr-only">{t("theme")}</span>
        <select
          aria-label={t("theme")}
          value={theme}
          onChange={(e) => changeTheme(e.target.value as Theme)}
          className="select-small"
        >
          <option value="system">◐ {t("system")}</option>
          <option value="light">☀ {t("light")}</option>
          <option value="dark">☾ {t("dark")}</option>
        </select>
      </label>
      <label>
        <span className="sr-only">{t("language")}</span>
        <select
          aria-label={t("language")}
          className="select-small"
          value={locale}
          onChange={async (e) => {
            await saveLocale(e.target.value);
            router.refresh();
          }}
        >
          <option value="vi">Tiếng Việt</option>
          <option value="en">English</option>
          <option value="zh-CN">简体中文</option>
        </select>
      </label>
      <MascotSoundToggle />
    </div>
  );
}
