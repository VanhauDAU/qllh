"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest } from "@/lib/api-client";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { DataPanel } from "../shared/data-panel";
import { useFormSubmit } from "./form-status";

export type ProfileValues = {
  name: string;
  phoneE164: string;
  chineseName: string;
  birthDate: string;
  bio: string;
  locale: string;
  timezone: string;
  theme: string;
};

/** Múi giờ hay dùng, hiển thị bằng tên dễ hiểu thay cho mã IANA. */
const TIMEZONES = [
  "Asia/Ho_Chi_Minh",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Taipei",
  "Asia/Singapore",
  "Asia/Bangkok",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
];

/** Hồ sơ cá nhân và tùy chọn hiển thị (lưu theo tài khoản, áp dụng mọi thiết bị). */
export function ProfileForm({ profile }: { profile: ProfileValues }) {
  const t = useTranslations();
  const id = useId();
  const { pending, run } = useFormSubmit();
  const submitGuard = useSubmitGuard(pending);
  const zones = TIMEZONES.includes(profile.timezone)
    ? TIMEZONES
    : [profile.timezone, ...TIMEZONES];

  return (
    <form
      className="grid gap-4"
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const text = (key: string) => String(form.get(key) ?? "").trim();
        void run(
          () =>
            apiRequest("/api/m01/profile", {
              method: "PATCH",
              body: {
                name: text("name"),
                phoneE164: text("phoneE164"),
                chineseName: text("chineseName") || null,
                birthDate: text("birthDate") || null,
                bio: text("bio") || null,
                locale: text("locale") || "vi",
                timezone: text("timezone") || "Asia/Ho_Chi_Minh",
                theme: text("theme") || "SYSTEM",
              },
            }),
          t("profileSaved"),
        );
      }}
    >
      <DataPanel title={t("accountPersonal")}>
        <FieldGroup className="gap-4 p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>{t("name")}</FieldLabel>
              <Input
                id={`${id}-name`}
                name="name"
                defaultValue={profile.name}
                minLength={2}
                maxLength={100}
                autoComplete="name"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-zh`}>
                {t("profileChineseName")}
              </FieldLabel>
              <Input
                id={`${id}-zh`}
                name="chineseName"
                lang="zh-CN"
                defaultValue={profile.chineseName}
                maxLength={50}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-phone`}>{t("phone")}</FieldLabel>
              <Input
                id={`${id}-phone`}
                name="phoneE164"
                type="tel"
                defaultValue={profile.phoneE164}
                placeholder={t("phonePlaceholder")}
                autoComplete="tel"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-birth`}>
                {t("profileBirthDate")}
              </FieldLabel>
              <Input
                id={`${id}-birth`}
                name="birthDate"
                type="date"
                defaultValue={profile.birthDate}
              />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor={`${id}-bio`}>{t("profileBio")}</FieldLabel>
            <Textarea
              id={`${id}-bio`}
              name="bio"
              defaultValue={profile.bio}
              maxLength={2000}
              rows={3}
            />
          </Field>
        </FieldGroup>
      </DataPanel>

      <DataPanel
        title={t("accountPreferences")}
        description={t("accountPreferencesHint")}
      >
        <FieldGroup className="grid gap-4 p-4 md:grid-cols-3">
          <Field>
            <FieldLabel htmlFor={`${id}-locale`}>{t("language")}</FieldLabel>
            <NativeSelect
              id={`${id}-locale`}
              name="locale"
              defaultValue={profile.locale}
              className="w-full"
            >
              <NativeSelectOption value="vi">Tiếng Việt</NativeSelectOption>
              <NativeSelectOption value="en">English</NativeSelectOption>
              <NativeSelectOption value="zh-CN">简体中文</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-tz`}>{t("timezone")}</FieldLabel>
            <NativeSelect
              id={`${id}-tz`}
              name="timezone"
              defaultValue={profile.timezone}
              className="w-full"
            >
              {zones.map((zone) => (
                <NativeSelectOption key={zone} value={zone}>
                  {t.has(`tz_${zone}`) ? t(`tz_${zone}`) : zone}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-theme`}>{t("theme")}</FieldLabel>
            <NativeSelect
              id={`${id}-theme`}
              name="theme"
              defaultValue={profile.theme}
              className="w-full"
            >
              <NativeSelectOption value="SYSTEM">
                {t("system")}
              </NativeSelectOption>
              <NativeSelectOption value="LIGHT">
                {t("light")}
              </NativeSelectOption>
              <NativeSelectOption value="DARK">{t("dark")}</NativeSelectOption>
            </NativeSelect>
          </Field>
          <FieldDescription className="md:col-span-3">
            {t("accountEmailReadonly")}
          </FieldDescription>
        </FieldGroup>
      </DataPanel>
      <div className="flex justify-end">
        <Button type="submit" {...submitGuard}>
          {pending ? t("formSaving") : t("profileSave")}
        </Button>
      </div>
    </form>
  );
}
