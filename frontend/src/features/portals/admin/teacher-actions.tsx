"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Building2,
  KeyRound,
  Lock,
  LockOpen,
  MailX,
  MoreHorizontal,
  Send,
  UserRoundCog,
} from "lucide-react";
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
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

export type TeacherActionTarget = {
  id: string;
  name: string;
  email: string;
  status: string;
  workspace?: { slug: string; status: string };
  provisioning?: { id: string; status: string };
  locks: { id: string; reason: string }[];
};

type DialogKey =
  "resend" | "cancel" | "reset" | "lock" | "unlock" | "role" | null;

/** Thao tác trên tài khoản giáo viên; hạn mức nằm ở trang Workspace. */
export function TeacherActions({ teacher }: { teacher: TeacherActionTarget }) {
  const t = useTranslations();
  const expiresId = useId();
  const [dialog, setDialog] = useState<DialogKey>(null);
  const pendingActivation =
    teacher.status === "PENDING_ACTIVATION" &&
    teacher.provisioning &&
    teacher.provisioning.status !== "ACTIVATED" &&
    teacher.provisioning.status !== "CANCELLED";
  const canReset = teacher.status === "ACTIVE" || teacher.status === "LOCKED";
  const canLock = teacher.status !== "DELETED" && !teacher.locks.length;
  const workspaceArchived = teacher.workspace?.status === "ARCHIVED";
  const who = `${teacher.name} · ${teacher.email}`;
  const open = (key: DialogKey) => () => setDialog(key);
  const setOpen = (key: DialogKey) => (next: boolean) =>
    setDialog(next ? key : null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("rowActions", { name: teacher.name })}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate">
              {teacher.name}
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            {teacher.workspace ? (
              <DropdownMenuItem
                render={
                  <Link
                    href={`/admin/workspaces?q=${encodeURIComponent(teacher.workspace.slug)}`}
                  />
                }
              >
                <Building2 />
                {t("teacherOpenWorkspace")}
              </DropdownMenuItem>
            ) : null}
            {pendingActivation ? (
              <>
                <DropdownMenuItem onClick={open("resend")}>
                  <Send />
                  {t("provisionResend")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={open("cancel")}>
                  <MailX />
                  {t("provisionCancel")}
                </DropdownMenuItem>
              </>
            ) : null}
            {canReset ? (
              <DropdownMenuItem onClick={open("reset")}>
                <KeyRound />
                {t("passwordResetSend")}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onClick={open("role")}>
              <UserRoundCog />
              {t("roleChangeToStudent")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            {teacher.locks.length ? (
              <DropdownMenuItem onClick={open("unlock")}>
                <LockOpen />
                {t("adminUnlock")}
              </DropdownMenuItem>
            ) : null}
            {canLock ? (
              <DropdownMenuItem variant="destructive" onClick={open("lock")}>
                <Lock />
                {t("adminLock")}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {teacher.provisioning ? (
        <>
          <ActionDialog
            open={dialog === "resend"}
            onOpenChange={setOpen("resend")}
            title={t("provisionResend")}
            description={`${who}. ${t("provisionResendDesc")}`}
            submitLabel={t("provisionResend")}
            reason={false}
            closeOnSuccess={false}
            successText={t("provisionResent")}
            onSubmit={() =>
              apiRequest("/api/m01/admin/provisionings", {
                method: "PATCH",
                body: {
                  provisioningId: teacher.provisioning?.id,
                  action: "RESEND",
                },
              })
            }
          />
          <ActionDialog
            open={dialog === "cancel"}
            onOpenChange={setOpen("cancel")}
            title={t("provisionCancel")}
            description={`${who}. ${t("provisionCancelDesc")}`}
            submitLabel={t("provisionCancel")}
            destructive
            reason={false}
            onSubmit={() =>
              apiRequest("/api/m01/admin/provisionings", {
                method: "PATCH",
                body: {
                  provisioningId: teacher.provisioning?.id,
                  action: "CANCEL",
                },
              })
            }
          />
        </>
      ) : null}

      <ActionDialog
        open={dialog === "reset"}
        onOpenChange={setOpen("reset")}
        title={t("passwordResetSend")}
        description={`${who}. ${t("passwordResetDesc")}`}
        submitLabel={t("passwordResetSend")}
        closeOnSuccess={false}
        successText={t("passwordResetSent")}
        onSubmit={(form) =>
          apiRequest("/api/m01/admin/password-reset", {
            body: { userId: teacher.id, reason: form.get("reason") },
          })
        }
      />

      <ActionDialog
        open={dialog === "lock"}
        onOpenChange={setOpen("lock")}
        title={t("adminLock")}
        description={`${who}. ${t("adminLockDesc")}`}
        submitLabel={t("adminLock")}
        destructive
        onSubmit={(form) => {
          const until = String(form.get("expiresAt") ?? "");
          return apiRequest("/api/m01/admin/locks", {
            body: {
              userId: teacher.id,
              kind: "ADMIN",
              reason: form.get("reason"),
              expiresAt: until ? new Date(until).toISOString() : null,
            },
          });
        }}
      >
        <Field>
          <FieldLabel htmlFor={expiresId}>{t("lockUntil")}</FieldLabel>
          <Input
            id={expiresId}
            name="expiresAt"
            type="datetime-local"
            className="max-w-60"
          />
          <FieldDescription>{t("lockUntilHint")}</FieldDescription>
        </Field>
      </ActionDialog>

      {teacher.locks.slice(0, 1).map((lock) => (
        <ActionDialog
          key={lock.id}
          open={dialog === "unlock"}
          onOpenChange={setOpen("unlock")}
          title={t("adminUnlock")}
          description={`${who}. ${t("adminLockedReason")}: ${lock.reason}. ${t("adminUnlockDesc")}`}
          submitLabel={t("adminUnlock")}
          onSubmit={(form) =>
            apiRequest("/api/m01/admin/locks", {
              method: "DELETE",
              body: { lockId: lock.id, reason: form.get("reason") },
            })
          }
        />
      ))}

      <ActionDialog
        open={dialog === "role"}
        onOpenChange={setOpen("role")}
        title={t("roleChangeToStudent")}
        description={
          workspaceArchived
            ? `${who}. ${t("roleChangeConsentDesc")}`
            : `${who}. ${t("roleChangeNeedsArchive")}`
        }
        submitLabel={t("roleChangeRequest")}
        closeOnSuccess={false}
        successText={t("roleChangeRequested")}
        onSubmit={(form) =>
          apiRequest("/api/m01/admin/role-changes", {
            body: {
              userId: teacher.id,
              fromRole: "TEACHER",
              toRole: "STUDENT",
              reason: form.get("reason"),
            },
          })
        }
      />
    </>
  );
}
