"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import type { FeeChoice, FeePolicy } from "@qllh/domain/client";
import { apiRequest } from "@/lib/api-client";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import {
  FeeChoicePicker,
  hasFeeChoice,
} from "@/features/m02/tuition/fee-choice";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { useFormSubmit } from "@/features/portals/account/form-status";
import {
  CredentialsResultDialog,
  type AddResultRow,
} from "@/features/m02/accounts/credentials-result-dialog";
import { AdmissionBadge } from "../admission-badge";

export type ApplicationDetailData = {
  id: string;
  code: string | null;
  status: string;
  version: number;
  name: string;
  email: string;
  phone: string;
  chineseName: string | null;
  birthDate: string | null;
  level: string | null;
  goals: string | null;
  experience: string | null;
  availability: string | null;
  questions: string | null;
  customAnswers: Record<string, string>;
  customQuestions: { id: string; label: string }[];
  privateNote: string | null;
  internalReason: string | null;
  publicReason: string | null;
  classId: string;
  classLabel: string;
  classFee: { baseFee: string; feePolicy: FeePolicy };
  submittedAt: string;
  waitlistPosition: number | null;
  marketingConsent: boolean;
  invitations: {
    id: string;
    code: string;
    status: string;
    expiresAt: string;
  }[];
};

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="grid gap-0.5 py-2 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-xs text-muted-foreground sm:text-sm">{label}</dt>
      <dd className="text-sm break-words whitespace-pre-line">{value}</dd>
    </div>
  );
}

/** Chi tiết đơn + thao tác theo trạng thái (ADMISSION-024→035). */
export function ApplicationDetail({
  application: app,
  closeHref,
}: {
  application: ApplicationDetailData;
  closeHref: string;
}) {
  const t = useTranslations();
  const { pending, run } = useFormSubmit();
  const submitGuard = useSubmitGuard(pending);
  const [dialog, setDialog] = useState<"approve" | "reject" | null>(null);
  const open = app.status === "PENDING" || app.status === "WAITLISTED";
  const action = (name: string, body: unknown = {}) =>
    apiRequest(`/api/m02/applications/${app.id}/${name}`, { body });
  const level = app.level ? t(`m02AdmissionsLevel_${app.level}`) : null;

  return (
    <DataPanel
      title={
        <span className="flex items-center gap-2">
          {app.name}
          <AdmissionBadge kind="Application" status={app.status} />
        </span>
      }
      description={`${app.code ?? ""} · ${app.classLabel}`}
      actions={
        <Link
          href={closeHref}
          scroll={false}
          aria-label={t("modalClose")}
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <X aria-hidden />
        </Link>
      }
    >
      <div className="space-y-4 p-4">
        {open || app.status === "REJECTED" ? (
          <div className="flex flex-wrap gap-2">
            {open ? (
              <Button size="sm" onClick={() => setDialog("approve")}>
                {t("m02AdmissionsApprove")}
              </Button>
            ) : null}
            {app.status === "PENDING" ? (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  void run(
                    () => action("waitlist"),
                    t("m02AdmissionsMovedToWaitlist"),
                  )
                }
              >
                {t("m02AdmissionsMoveToWaitlist")}
              </Button>
            ) : null}
            {open ? (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setDialog("reject")}
              >
                {t("m02AdmissionsReject")}
              </Button>
            ) : null}
            {app.status === "REJECTED" ? (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  void run(() => action("restore"), t("m02AdmissionsRestored"))
                }
              >
                {t("m02AdmissionsRestore")}
              </Button>
            ) : null}
          </div>
        ) : null}
        <dl className="divide-y">
          <Row label={t("m02AdmissionsEmail")} value={app.email} />
          <Row label={t("m02AdmissionsPhone")} value={app.phone} />
          <Row label={t("m02AdmissionsChineseName")} value={app.chineseName} />
          <Row label={t("m02AdmissionsBirthDate")} value={app.birthDate} />
          <Row label={t("m02AdmissionsLevel")} value={level} />
          <Row label={t("m02AdmissionsGoals")} value={app.goals} />
          <Row label={t("m02AdmissionsExperience")} value={app.experience} />
          <Row
            label={t("m02AdmissionsAvailability")}
            value={app.availability}
          />
          <Row label={t("m02AdmissionsQuestions")} value={app.questions} />
          {app.customQuestions.map((question) => (
            <Row
              key={question.id}
              label={question.label}
              value={app.customAnswers[question.id]}
            />
          ))}
          <Row label={t("m02AdmissionsSubmittedAt")} value={app.submittedAt} />
          <Row
            label={t("m02AdmissionsWaitlist")}
            value={
              app.waitlistPosition
                ? t("m02AdmissionsWaitlistPosition", {
                    position: app.waitlistPosition,
                  })
                : null
            }
          />
          <Row
            label={t("m02AdmissionsMarketing")}
            value={
              app.marketingConsent
                ? t("m02AdmissionsYes")
                : t("m02AdmissionsNo")
            }
          />
          <Row
            label={t("m02AdmissionsInternalReason")}
            value={app.internalReason}
          />
          <Row
            label={t("m02AdmissionsPublicReason")}
            value={app.publicReason}
          />
        </dl>
        {app.invitations.length ? (
          <div className="space-y-2">
            <h3 className="text-sm font-medium">{t("navClassInvites")}</h3>
            <ul className="space-y-1 text-sm">
              {app.invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex items-center justify-between gap-2"
                >
                  <span>
                    {invitation.code} · {t("m02AdmissionsExpiresAt")}{" "}
                    {invitation.expiresAt}
                  </span>
                  <AdmissionBadge
                    kind="Invitation"
                    status={invitation.status}
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <form
          className="space-y-2"
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void run(
              () =>
                action("note", {
                  privateNote: String(form.get("privateNote") ?? ""),
                  expectedVersion: app.version,
                }),
              t("m02AdmissionsNoteSaved"),
            );
          }}
        >
          <Field>
            <FieldLabel htmlFor="application-note">
              {t("m02AdmissionsPrivateNote")}
            </FieldLabel>
            <Textarea
              id="application-note"
              name="privateNote"
              rows={3}
              maxLength={2000}
              defaultValue={app.privateNote ?? ""}
            />
            <FieldDescription>
              {t("m02AdmissionsPrivateNoteHint")}
            </FieldDescription>
          </Field>
          <Button type="submit" size="sm" variant="outline" {...submitGuard}>
            {t("m02AdmissionsSaveNote")}
          </Button>
        </form>
      </div>
      <ApproveDialog
        application={{
          id: app.id,
          name: app.name,
          email: app.email,
          classId: app.classId,
          classFee: app.classFee,
        }}
        open={dialog === "approve"}
        onOpenChange={(value) => setDialog(value ? "approve" : null)}
      />
      <ActionDialog
        open={dialog === "reject"}
        onOpenChange={(value) => setDialog(value ? "reject" : null)}
        title={t("m02AdmissionsReject")}
        description={t("m02AdmissionsRejectHint")}
        submitLabel={t("m02AdmissionsReject")}
        destructive
        reasonHint={t("m02AdmissionsInternalReasonHint")}
        onSubmit={(form) =>
          action("reject", {
            internalReason: String(form.get("reason") ?? ""),
            publicReason:
              String(form.get("publicReason") ?? "").trim() || undefined,
            expectedVersion: app.version,
          })
        }
      >
        <Field>
          <FieldLabel htmlFor="reject-public-reason">
            {t("m02AdmissionsPublicReason")}
          </FieldLabel>
          <Textarea
            id="reject-public-reason"
            name="publicReason"
            rows={2}
            maxLength={1000}
          />
          <FieldDescription>
            {t("m02AdmissionsPublicReasonHint")}
          </FieldDescription>
        </Field>
      </ActionDialog>
    </DataPanel>
  );
}

/** Đơn cần duyệt: đủ thông tin để duyệt và hiện mật khẩu tạm sau đó. */
export type ApproveTarget = {
  id: string;
  name: string;
  email: string;
  classId: string;
  classFee: { baseFee: string; feePolicy: FeePolicy };
};

/**
 * Duyệt một đơn = vào lớp ngay (Q18). Người nộp chưa có tài khoản được cấp
 * tài khoản với mật khẩu tạm; mật khẩu hiện ngay trong hộp kết quả chung để
 * giáo viên gửi nếu cần (email cũng đã được gửi).
 */
export function ApproveDialog({
  application,
  open,
  onOpenChange,
  onApproved,
}: {
  application: ApproveTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApproved?: () => void;
}) {
  const t = useTranslations();
  const [choice, setChoice] = useState<FeeChoice | null>(null);
  const [result, setResult] = useState<AddResultRow[] | null>(null);
  const [resultClass, setResultClass] = useState("");
  return (
    <>
      <ActionDialog
        open={open && application !== null}
        onOpenChange={(value) => {
          onOpenChange(value);
          if (!value) setChoice(null);
        }}
        title={
          application
            ? t("m02AdmissionsApproveTitle", { name: application.name })
            : t("m02AdmissionsApprove")
        }
        description={t("m02AdmissionsApproveHint")}
        submitLabel={t("m02AdmissionsApprove")}
        successText={t("m02AccountsApproved")}
        reason={false}
        onSubmit={async (form) => {
          const target = application!;
          const text = (key: string) =>
            String(form.get(key) ?? "").trim() || undefined;
          const response = await apiRequest<{
            outcome: string;
            password?: string;
          }>(`/api/m02/applications/${target.id}/approve`, {
            body: {
              message: text("message"),
              feeOverride: text("feeOverride") ?? null,
              feeReason: text("feeReason"),
              waitlistBypassReason: text("waitlistBypassReason"),
              ...(choice ? { feeChoice: choice } : {}),
            },
          });
          if (response.ok) {
            setChoice(null);
            onApproved?.();
            if (response.data.password) {
              setResultClass(target.classId);
              setResult([
                {
                  name: target.name,
                  email: target.email,
                  outcome: response.data.outcome,
                  password: response.data.password,
                },
              ]);
            }
          }
          return response;
        }}
      >
        {application && hasFeeChoice(application.classFee.feePolicy) ? (
          <Field>
            <FieldLabel htmlFor="approve-fee-choice">
              {t("m02TuitionChoiceLabel")}
            </FieldLabel>
            <FeeChoicePicker
              id="approve-fee-choice"
              className="w-full"
              policy={application.classFee.feePolicy}
              baseFee={application.classFee.baseFee}
              value={choice}
              onChange={setChoice}
            />
            <FieldDescription>{t("m02TuitionChoiceHint")}</FieldDescription>
          </Field>
        ) : null}
        <InvitationExtraFields />
      </ActionDialog>
      <CredentialsResultDialog
        classId={resultClass}
        rows={result}
        onClose={() => setResult(null)}
      />
    </>
  );
}

/**
 * Tùy chọn ít dùng khi gửi lời mời, thu gọn mặc định để form ngắn. Lý do học
 * phí riêng chỉ hiện (và bắt buộc) khi đã nhập học phí riêng.
 */
export function InvitationExtraFields({
  withMessage = true,
}: {
  /** Thêm thẳng học viên có sẵn thì không có lời mời nên không có lời nhắn. */
  withMessage?: boolean;
}) {
  const t = useTranslations();
  const [fee, setFee] = useState("");
  return (
    <details className="group rounded-xl border">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 text-sm outline-none select-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span className="font-medium">{t("m02AdmissionsMoreOptions")}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {withMessage
            ? t("m02AdmissionsMoreOptionsHint")
            : t("m02AdmissionsMoreOptionsHintNoMessage")}
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="grid gap-4 border-t p-3">
        {withMessage ? (
          <Field>
            <FieldLabel htmlFor="invite-message">
              {t("m02AdmissionsInvitationMessage")}
            </FieldLabel>
            <Textarea
              id="invite-message"
              name="message"
              rows={2}
              maxLength={1000}
            />
          </Field>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="invite-fee">
              {t("m02AdmissionsFeeOverride")}
            </FieldLabel>
            <Input
              id="invite-fee"
              name="feeOverride"
              inputMode="numeric"
              pattern="\d{1,15}"
              value={fee}
              onChange={(event) => setFee(event.target.value)}
            />
            <FieldDescription>
              {t("m02AdmissionsFeeOverrideHint")}
            </FieldDescription>
          </Field>
          {fee.trim() ? (
            <Field>
              <FieldLabel htmlFor="invite-fee-reason">
                {t("m02AdmissionsFeeReason")}
              </FieldLabel>
              <Input
                id="invite-fee-reason"
                name="feeReason"
                maxLength={1000}
                required
              />
            </Field>
          ) : null}
        </div>
        <Field>
          <FieldLabel htmlFor="invite-bypass">
            {t("m02AdmissionsBypassReason")}
          </FieldLabel>
          <Input
            id="invite-bypass"
            name="waitlistBypassReason"
            maxLength={1000}
          />
          <FieldDescription>
            {t("m02AdmissionsBypassReasonHint")}
          </FieldDescription>
        </Field>
      </div>
    </details>
  );
}
