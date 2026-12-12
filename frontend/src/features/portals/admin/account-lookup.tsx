"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  KeyRound,
  Lock,
  LockOpen,
  Search,
  TriangleAlert,
  UserRoundCog,
} from "lucide-react";
import { Alert, AlertDescription } from "@qllh/ui/components/alert";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { ActionDialog } from "../shared/action-dialog";
import { DataPanel } from "../shared/data-panel";

type Student = {
  id: string;
  name: string;
  email: string;
  status: string;
  createdAt: string;
  accountLocks: { id: string; reason: string; expiresAt: string | null }[];
};

type DialogKey = "lock" | "unlock" | "reset" | "role" | null;

/**
 * ADMIN-012: tra cứu học viên khẩn cấp theo email, chỉ để khóa/mở khóa bảo
 * mật, gửi link đặt lại mật khẩu hoặc đổi vai trò. Mỗi lần tra cứu được audit.
 */
export function AccountLookup({ timeZone }: { timeZone: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const ids = { email: useId(), reason: useId(), name: useId(), slug: useId() };
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);
  const [error, setError] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [lastQuery, setLastQuery] = useState<{
    email: string;
    reason: string;
  } | null>(null);
  const [dialog, setDialog] = useState<DialogKey>(null);
  const setOpen = (key: DialogKey) => (next: boolean) =>
    setDialog(next ? key : null);

  async function lookup(email: string, reason: string) {
    setPending(true);
    setError("");
    const result = await apiRequest<Student>("/api/m01/admin/student-lookup", {
      body: { email, reason },
    });
    setPending(false);
    if (result.ok) {
      setStudent(result.data);
      setLastQuery({ email, reason });
    } else {
      setStudent(null);
      setError(errorText(result.code));
    }
  }

  // Sau mỗi thao tác, đọc lại trạng thái bằng chính lý do tra cứu ban đầu.
  async function refresh<T>(promise: Promise<T>) {
    const result = await promise;
    if (lastQuery) await lookup(lastQuery.email, lastQuery.reason);
    return result;
  }

  const who = student ? `${student.name} · ${student.email}` : "";
  const lock = student?.accountLocks[0];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <DataPanel
        title={t("studentLookup")}
        description={t("studentLookupHint")}
      >
        <form
          className="p-4"
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void lookup(
              String(form.get("email") ?? ""),
              String(form.get("reason") ?? ""),
            );
          }}
        >
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor={ids.email}>{t("email")}</FieldLabel>
              <Input id={ids.email} name="email" type="email" required />
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.reason}>{t("settingReason")}</FieldLabel>
              <Textarea
                id={ids.reason}
                name="reason"
                rows={2}
                minLength={3}
                maxLength={1000}
                placeholder={t("reasonPlaceholder")}
                required
              />
              <FieldDescription>{t("studentLookupAudit")}</FieldDescription>
            </Field>
            <Button type="submit" {...submitGuard}>
              <Search />
              {t("studentLookupButton")}
            </Button>
          </FieldGroup>
        </form>
      </DataPanel>

      <DataPanel title={t("studentLookupResult")}>
        <div className="p-4">
          {error ? (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : student ? (
            <div className="grid gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{student.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {student.email}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("createdAt")}:{" "}
                    {formatDate(student.createdAt, locale, timeZone)}
                  </p>
                </div>
                <Badge variant={lock ? "destructive" : "secondary"}>
                  {t.has(`status_${student.status}`)
                    ? t(`status_${student.status}`)
                    : student.status}
                </Badge>
              </div>
              {lock ? (
                <Alert>
                  <Lock />
                  <AlertDescription>
                    {t("adminLockedReason")}: {lock.reason}
                  </AlertDescription>
                </Alert>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {lock ? (
                  <Button variant="outline" onClick={() => setDialog("unlock")}>
                    <LockOpen />
                    {t("adminUnlock")}
                  </Button>
                ) : (
                  <Button
                    variant="destructive"
                    onClick={() => setDialog("lock")}
                  >
                    <Lock />
                    {t("adminLock")}
                  </Button>
                )}
                <Button variant="outline" onClick={() => setDialog("reset")}>
                  <KeyRound />
                  {t("passwordResetSend")}
                </Button>
                <Button variant="outline" onClick={() => setDialog("role")}>
                  <UserRoundCog />
                  {t("roleChangeToTeacher")}
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("studentLookupEmpty")}
            </p>
          )}
        </div>
      </DataPanel>

      {student ? (
        <>
          <ActionDialog
            open={dialog === "lock"}
            onOpenChange={setOpen("lock")}
            title={t("adminLock")}
            description={`${who}. ${t("adminLockDesc")}`}
            submitLabel={t("adminLock")}
            destructive
            onSubmit={(form) =>
              refresh(
                apiRequest("/api/m01/admin/locks", {
                  body: {
                    userId: student.id,
                    kind: "ADMIN",
                    reason: form.get("reason"),
                  },
                }),
              )
            }
          />
          {lock ? (
            <ActionDialog
              open={dialog === "unlock"}
              onOpenChange={setOpen("unlock")}
              title={t("adminUnlock")}
              description={`${who}. ${t("adminUnlockDesc")}`}
              submitLabel={t("adminUnlock")}
              onSubmit={(form) =>
                refresh(
                  apiRequest("/api/m01/admin/locks", {
                    method: "DELETE",
                    body: { lockId: lock.id, reason: form.get("reason") },
                  }),
                )
              }
            />
          ) : null}
          <ActionDialog
            open={dialog === "reset"}
            onOpenChange={setOpen("reset")}
            title={t("passwordResetSend")}
            description={`${who}. ${t("passwordResetDesc")}`}
            submitLabel={t("passwordResetSend")}
            successText={t("passwordResetSent")}
            onSubmit={(form) =>
              apiRequest("/api/m01/admin/password-reset", {
                body: { userId: student.id, reason: form.get("reason") },
              })
            }
          />
          <ActionDialog
            open={dialog === "role"}
            onOpenChange={setOpen("role")}
            size="wide"
            title={t("roleChangeToTeacher")}
            description={`${who}. ${t("roleChangeToTeacherDesc")}`}
            submitLabel={t("roleChangeRequest")}
            successText={t("roleChangeRequested")}
            onSubmit={(form) =>
              apiRequest("/api/m01/admin/role-changes", {
                body: {
                  userId: student.id,
                  fromRole: "STUDENT",
                  toRole: "TEACHER",
                  workspaceName: form.get("workspaceName"),
                  workspaceSlug: form.get("workspaceSlug"),
                  reason: form.get("reason"),
                },
              })
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={ids.name}>{t("workspaceName")}</FieldLabel>
                <Input
                  id={ids.name}
                  name="workspaceName"
                  minLength={2}
                  maxLength={100}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={ids.slug}>{t("workspaceSlug")}</FieldLabel>
                <Input
                  id={ids.slug}
                  name="workspaceSlug"
                  minLength={3}
                  maxLength={50}
                  pattern="[a-z0-9-]+"
                  required
                />
              </Field>
            </div>
          </ActionDialog>
        </>
      ) : null}
    </div>
  );
}
