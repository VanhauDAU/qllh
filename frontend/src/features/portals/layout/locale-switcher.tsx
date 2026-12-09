"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Languages } from "lucide-react";
import { locales, type Locale } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { saveLocale } from "@/lib/actions";

/** Tên ngôn ngữ viết bằng chính ngôn ngữ đó, không dịch. */
const localeNames: Record<Locale, { name: string; short: string }> = {
  vi: { name: "Tiếng Việt", short: "VI" },
  en: { name: "English", short: "EN" },
  "zh-CN": { name: "简体中文", short: "中文" },
};

export function LocaleSwitcher() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={pending}
        aria-label={t("language")}
        render={<Button variant="ghost" size="sm" />}
      >
        <Languages />
        <span className="hidden sm:inline">{localeNames[locale].short}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("language")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={locale}
            onValueChange={(value: Locale) =>
              startTransition(async () => {
                await saveLocale(value);
                router.refresh();
              })
            }
          >
            {locales.map((value) => (
              <DropdownMenuRadioItem key={value} value={value} lang={value}>
                {localeNames[value].name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
