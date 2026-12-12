"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { DoorClosed, Undo2 } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest } from "@/lib/api-client";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { useFormSubmit } from "../account/form-status";
import { ActionDialog } from "../shared/action-dialog";

export type WorkspaceProfileValues = {
  id: string;
  name: string;
  shortDescription: string;
  introduction: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  socialLinks: string[];
};

/** WS-003/004/019: thông tin thương hiệu; không cho CSS/JS/HTML tùy ý. */
export function WorkspaceProfileForm({
  workspace,
}: {
  workspace: WorkspaceProfileValues;
}) {
  const t = useTranslations();
  const id = useId();
  const { pending, run } = useFormSubmit();
  const submitGuard = useSubmitGuard(pending);
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const text = (key: string) =>
          String(form.get(key) ?? "").trim() || null;
        void run(
          () =>
            apiRequest("/api/m01/workspace", {
              method: "PATCH",
              body: {
                workspaceId: workspace.id,
                name: text("name") ?? "",
                shortDescription: text("shortDescription"),
                introduction: text("introduction"),
                contactEmail: text("contactEmail"),
                contactPhone: text("contactPhone"),
                address: text("address"),
                socialLinks: workspace.socialLinks,
              },
            }),
          t("profileSaved"),
        );
      }}
    >
      <FieldGroup className="gap-4 p-4">
        <div className="grid gap-4 ">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>{t("workspaceName")}</FieldLabel>
            <Input
              id={`${id}-name`}
              name="name"
              defaultValue={workspace.name}
              minLength={2}
              maxLength={100}
              required
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-short`}>
            {t("workspaceDescription")}
          </FieldLabel>
          <Textarea
            id={`${id}-short`}
            name="shortDescription"
            defaultValue={workspace.shortDescription}
            maxLength={500}
            rows={2}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-intro`}>
            {t("workspaceIntroduction")}
          </FieldLabel>
          <Textarea
            id={`${id}-intro`}
            name="introduction"
            defaultValue={workspace.introduction}
            maxLength={10000}
            rows={5}
          />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-email`}>
              {t("workspaceContactEmail")}
            </FieldLabel>
            <Input
              id={`${id}-email`}
              name="contactEmail"
              type="email"
              defaultValue={workspace.contactEmail}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-phone`}>
              {t("workspaceContactPhone")}
            </FieldLabel>
            <Input
              id={`${id}-phone`}
              name="contactPhone"
              type="tel"
              defaultValue={workspace.contactPhone}
              placeholder={t("phonePlaceholder")}
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-address`}>
            {t("workspaceAddress")}
          </FieldLabel>
          <Input
            id={`${id}-address`}
            name="address"
            defaultValue={workspace.address}
            maxLength={300}
          />
        </Field>
        <Field orientation="horizontal" className="justify-end">
          <Button type="submit" {...submitGuard}>
            {pending ? t("formSaving") : t("workspaceSave")}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}

/** WS-005/006: đổi slug tối đa 30 ngày/lần; slug cũ chuyển hướng 90 ngày. */
export function WorkspaceSlugForm({
  workspaceId,
  slug,
  nextChangeLabel,
}: {
  workspaceId: string;
  slug: string;
  nextChangeLabel: string | null;
}) {
  const t = useTranslations();
  const id = useId();
  const { pending, run } = useFormSubmit();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void run(
          () =>
            apiRequest("/api/m01/workspace/slug", {
              method: "PATCH",
              body: { workspaceId, slug: form.get("slug") },
            }),
          t("workspaceSlugChanged"),
        );
      }}
    >
      <FieldGroup className="gap-4 p-4">
        <Field>
          <FieldLabel htmlFor={id}>{t("workspaceSlug")}</FieldLabel>
          <Input
            id={id}
            name="slug"
            defaultValue={slug}
            minLength={3}
            maxLength={50}
            pattern="[a-z0-9][a-z0-9-]*[a-z0-9]"
            disabled={Boolean(nextChangeLabel)}
            required
          />
          <FieldDescription>
            {nextChangeLabel
              ? t("workspaceSlugCooldown", { date: nextChangeLabel })
              : t("workspaceSlugRule")}
          </FieldDescription>
        </Field>
        <Field orientation="horizontal" className="justify-end">
          <Button
            type="submit"
            variant="outline"
            disabled={pending || Boolean(nextChangeLabel)}
          >
            {t("workspaceChangeSlug")}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}

/** WS-018/M01-A03: yêu cầu đóng chuyển tiếp 90 ngày, có thể hủy trước hạn. */
export function WorkspaceClosureAction({
  workspaceId,
  pendingClosure,
}: {
  workspaceId: string;
  pendingClosure: boolean;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <>
      {pendingClosure ? (
        <Button variant="outline" onClick={() => setOpen(true)}>
          <Undo2 />
          {t("workspaceClosureCancel")}
        </Button>
      ) : (
        <Button variant="destructive" onClick={() => setOpen(true)}>
          <DoorClosed />
          {t("workspaceClosureRequest")}
        </Button>
      )}
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        title={
          pendingClosure
            ? t("workspaceClosureCancel")
            : t("workspaceClosureRequest")
        }
        description={
          pendingClosure
            ? t("workspaceClosureCancelDesc")
            : t("workspaceClosureDesc")
        }
        submitLabel={
          pendingClosure
            ? t("workspaceClosureCancel")
            : t("workspaceClosureRequest")
        }
        destructive={!pendingClosure}
        reason={!pendingClosure}
        onSubmit={(form) =>
          apiRequest("/api/m01/workspace/closure", {
            method: pendingClosure ? "DELETE" : "POST",
            body: pendingClosure
              ? { workspaceId }
              : { workspaceId, reason: form.get("reason") },
          })
        }
      />
    </>
  );
}
