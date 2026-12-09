"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Megaphone, Settings2, TimerOff } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

const LOCALES = [
  { code: "vi", label: "Tiếng Việt" },
  { code: "en", label: "English" },
  { code: "zh-CN", label: "简体中文" },
] as const;

function isoOrUndefined(value: FormDataEntryValue | null) {
  const text = String(value ?? "");
  return text ? new Date(text).toISOString() : undefined;
}

function localizedMessage(form: FormData, prefix: string) {
  const entries = LOCALES.map(
    ({ code }) =>
      [code, String(form.get(`${prefix}-${code}`) ?? "").trim()] as const,
  ).filter(([, text]) => text);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function LocalizedTextFields({
  prefix,
  required,
}: {
  prefix: string;
  required: boolean;
}) {
  const id = useId();
  return (
    <div className="grid gap-3">
      {LOCALES.map(({ code, label }) => (
        <Field key={code}>
          <FieldLabel htmlFor={`${id}-${code}`}>{label}</FieldLabel>
          <Textarea
            id={`${id}-${code}`}
            name={`${prefix}-${code}`}
            lang={code}
            rows={2}
            maxLength={1000}
            required={required}
          />
        </Field>
      ))}
    </div>
  );
}

/** ADMIN-026: đổi chế độ bảo trì, giữ đường quản trị an toàn. */
export function MaintenanceAction({
  mode,
  version,
}: {
  mode: string;
  version: number;
}) {
  const t = useTranslations();
  const ids = { mode: useId(), start: useId(), end: useId() };
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Settings2 />
        {t("maintenanceChange")}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        size="wide"
        title={t("maintenanceChange")}
        description={t("maintenanceChangeDesc")}
        submitLabel={t("maintenanceSave")}
        onSubmit={(form) =>
          apiRequest("/api/m01/admin/maintenance", {
            method: "PATCH",
            body: {
              mode: form.get("mode"),
              reason: form.get("reason"),
              expectedVersion: version,
              message: localizedMessage(form, "message"),
              startsAt: isoOrUndefined(form.get("startsAt")),
              endsAt: isoOrUndefined(form.get("endsAt")),
            },
          })
        }
      >
        <Field>
          <FieldLabel htmlFor={ids.mode}>{t("maintenanceMode")}</FieldLabel>
          <NativeSelect id={ids.mode} name="mode" defaultValue={mode}>
            {["OFF", "READ_ONLY", "BLOCK_ALL"].map((value) => (
              <NativeSelectOption key={value} value={value}>
                {t(`maintenance_${value}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>{t("maintenanceModeHint")}</FieldDescription>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={ids.start}>{t("scheduleStart")}</FieldLabel>
            <Input id={ids.start} name="startsAt" type="datetime-local" />
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.end}>{t("scheduleEnd")}</FieldLabel>
            <Input id={ids.end} name="endsAt" type="datetime-local" />
          </Field>
        </div>
        <p className="text-sm font-medium">{t("maintenanceMessage")}</p>
        <LocalizedTextFields prefix="message" required={false} />
      </ActionDialog>
    </>
  );
}

/** ADMIN-025: thông báo toàn hệ thống hoặc theo vai trò, có lịch và hết hạn. */
export function AnnouncementCreateAction() {
  const t = useTranslations();
  const ids = { audience: useId(), start: useId(), end: useId() };
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Megaphone />
        {t("announcementCreate")}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        size="wide"
        title={t("announcementCreate")}
        description={t("announcementCreateDesc")}
        submitLabel={t("announcementPublish")}
        reason={false}
        onSubmit={(form) =>
          apiRequest("/api/m01/announcements", {
            body: {
              audience: form.get("audience"),
              content: localizedMessage(form, "content") ?? {},
              startsAt: isoOrUndefined(form.get("startsAt")),
              expiresAt: isoOrUndefined(form.get("expiresAt")),
            },
          })
        }
      >
        <Field>
          <FieldLabel htmlFor={ids.audience}>
            {t("announcementAudience")}
          </FieldLabel>
          <NativeSelect id={ids.audience} name="audience" defaultValue="ALL">
            {["ALL", "TEACHER", "STUDENT", "ADMIN"].map((value) => (
              <NativeSelectOption key={value} value={value}>
                {t(`audience_${value}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={ids.start}>{t("scheduleStart")}</FieldLabel>
            <Input
              id={ids.start}
              name="startsAt"
              type="datetime-local"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.end}>{t("scheduleEnd")}</FieldLabel>
            <Input
              id={ids.end}
              name="expiresAt"
              type="datetime-local"
              required
            />
          </Field>
        </div>
        <p className="text-sm font-medium">{t("announcementContent")}</p>
        <LocalizedTextFields prefix="content" required />
      </ActionDialog>
    </>
  );
}

export function AnnouncementExpireAction({ id }: { id: string }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <TimerOff />
        {t("announcementExpire")}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        title={t("announcementExpire")}
        description={t("announcementExpireDesc")}
        submitLabel={t("announcementExpire")}
        destructive
        reason={false}
        onSubmit={() =>
          apiRequest("/api/m01/announcements", {
            method: "DELETE",
            body: { id },
          })
        }
      />
    </>
  );
}
