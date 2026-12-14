"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { LoaderCircle } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import type { FeeChoice, FeePolicy, FeeUnit } from "@qllh/domain/client";
import { feeChoiceText } from "@/features/m02/tuition/summary";
import { useFeeText } from "../admission-badge";
import { PasswordInput } from "@/components/password-input";

type Invitation = {
  code: string;
  email: string;
  recipientName: string | null;
  message: string | null;
  fee: string;
  feeUnit: FeeUnit;
  feePolicy: FeePolicy;
  feeChoice: FeeChoice | null;
  expiresAt: string;
  status: string;
  className: string;
  courseName: string;
  workspaceName: string;
  next: "CREATE_ACCOUNT" | "SIGN_IN" | "ROLE_NOT_ELIGIBLE" | "ENDED";
};

/** Trang /loi-moi (thiết kế 8.6, Q04): xem lời mời → tạo tài khoản hoặc đăng nhập. */
export function InvitationLink({ token }: { token: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const feeText = useFeeText();
  const errorText = useErrorText();
  const router = useRouter();
  const sent = useRef(false);
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (!token) return setError(errorText("TOKEN_INVALID_OR_EXPIRED"));
    void apiRequest<Invitation>("/api/m02/invitation-links", {
      body: { token },
    }).then((result) =>
      result.ok ? setInvitation(result.data) : setError(errorText(result.code)),
    );
  }, [token, errorText]);

  if (error)
    return (
      <div className="grid gap-4">
        <p className="font-medium" role="alert">
          {error}
        </p>
        <ResendLinkForm />
      </div>
    );
  if (!invitation)
    return (
      <p
        className="flex items-center gap-2 text-sm text-muted-foreground"
        role="status"
      >
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        {t("m02AdmissionsProcessing")}
      </p>
    );
  const expires = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(invitation.expiresAt));
  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">
          {invitation.workspaceName}
        </p>
        <p className="text-lg font-semibold">
          {invitation.courseName} · {invitation.className}
        </p>
        <p className="text-sm">
          {t("m02AdmissionsFee")}:{" "}
          {[
            feeText(invitation.fee, invitation.feeUnit),
            feeChoiceText(t, invitation.feePolicy, invitation.feeChoice),
          ]
            .filter(Boolean)
            .join(" · ")}{" "}
          · {t("m02AdmissionsExpiresAt")} {expires}
        </p>
        {invitation.message ? (
          <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-line">
            {invitation.message}
          </p>
        ) : null}
      </div>
      {invitation.next === "ENDED" ? (
        <p className="text-sm" role="status">
          {t("m02AdmissionsInvitationEnded", {
            status: t(`m02AdmissionsStatusInvitation_${invitation.status}`),
          })}
        </p>
      ) : invitation.next === "ROLE_NOT_ELIGIBLE" ? (
        <p className="text-sm" role="status">
          {t("err_ROLE_NOT_ELIGIBLE")}
        </p>
      ) : invitation.next === "SIGN_IN" || created ? (
        <div className="grid gap-3">
          <p className="text-sm">
            {created
              ? t("m02AdmissionsAccountCreated", { email: invitation.email })
              : t("m02AdmissionsSignInToAccept", { email: invitation.email })}
          </p>
          <a className={buttonVariants()} href="/hocvien">
            {t("m02AdmissionsSignInStudent")}
          </a>
        </div>
      ) : (
        <form
          method="post"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setPending(true);
            const result = await apiRequest(
              "/api/m02/invitation-links/activate",
              {
                body: {
                  token,
                  name: String(form.get("name") ?? "").trim(),
                  phoneE164: String(form.get("phoneE164") ?? "").trim(),
                  password: String(form.get("password") ?? ""),
                  locale,
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                },
              },
            );
            if (!result.ok) {
              setPending(false);
              return toast.error(errorText(result.code));
            }
            // Tạo xong là đã vào lớp: đăng nhập luôn rồi mở "Lớp của tôi".
            const signedIn = await authClient.signIn.email({
              email: invitation.email,
              password: String(form.get("password") ?? ""),
            });
            if (!signedIn.error) return router.replace("/hocvien/lop-hoc");
            setPending(false);
            setCreated(true);
          }}
        >
          <FieldGroup className="gap-4">
            <p className="text-sm">
              {t("m02AdmissionsCreateAccountHint", { email: invitation.email })}
            </p>
            <Field>
              <FieldLabel htmlFor="student-name">
                {t("m02AdmissionsFullName")}
              </FieldLabel>
              <Input
                id="student-name"
                name="name"
                required
                minLength={2}
                maxLength={100}
                defaultValue={invitation.recipientName ?? ""}
                autoComplete="name"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="student-phone">
                {t("m02AdmissionsPhone")}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </FieldLabel>
              <Input
                id="student-phone"
                name="phoneE164"
                type="tel"
                required
                placeholder={t("phonePlaceholder")}
                autoComplete="tel"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="student-password">
                {t("password")}
              </FieldLabel>
              <PasswordInput
                id="student-password"
                name="password"
                required
                minLength={12}
                autoComplete="new-password"
              />
              <FieldDescription>{t("passwordHint")}</FieldDescription>
            </Field>
            <Button type="submit" {...submitGuard}>
              {pending ? (
                <LoaderCircle className="animate-spin" aria-hidden />
              ) : null}
              {t("m02AdmissionsCreateAccountAndJoin")}
            </Button>
          </FieldGroup>
        </form>
      )}
    </div>
  );
}

/** Xin gửi lại liên kết lời mời tới email được mời (phản hồi trung tính). */
function ResendLinkForm() {
  const t = useTranslations();
  const submitGuard = useSubmitGuard();
  const errorText = useErrorText();
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <p className="text-sm" role="status">
        {t("m02AdmissionsInvitationLinkSent")}
      </p>
    );
  return (
    <form
      className="grid gap-3"
      method="post"
      onSubmit={async (event) => {
        event.preventDefault();
        const email = String(
          new FormData(event.currentTarget).get("email") ?? "",
        ).trim();
        const result = await apiRequest("/api/m02/invitation-links/resend", {
          body: { email },
        });
        if (!result.ok) return toast.error(errorText(result.code));
        setSent(true);
      }}
    >
      <Field>
        <FieldLabel htmlFor="resend-email">
          {t("m02AdmissionsResendLinkLabel")}
        </FieldLabel>
        <Input
          id="resend-email"
          name="email"
          type="email"
          required
          autoComplete="email"
        />
      </Field>
      <div>
        <Button type="submit" variant="outline" {...submitGuard}>
          {t("m02AdmissionsResendLink")}
        </Button>
      </div>
    </form>
  );
}
