"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";

export function ReferralReview({ id }: { id: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function decide(formData: FormData, decision: "APPROVE" | "REJECT") {
    setPending(true);
    const response = await fetch("/api/m01/admin/referrals", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        referralId: id,
        decision,
        workspaceSlug: formData.get("slug"),
        reason: formData.get("reason"),
      }),
    });
    setMessage(response.ok ? t("profileSaved") : t("error"));
    setPending(false);
    if (response.ok) router.refresh();
  }
  return (
    <div className="portal-review">
      <form
        className="portal-actions"
        action={(data) => void decide(data, "APPROVE")}
      >
        <label className="field">
          <span>{t("workspaceSlug")}</span>
          <Input name="slug" minLength={3} maxLength={50} required />
        </label>
        <Button type="submit" disabled={pending}>
          {t("referralApprove")}
        </Button>
      </form>
      <form
        className="portal-actions"
        action={(data) => void decide(data, "REJECT")}
      >
        <label className="field">
          <span>{t("referralReason")}</span>
          <Input name="reason" minLength={3} maxLength={1000} required />
        </label>
        <Button type="submit" variant="secondary" disabled={pending}>
          {t("referralReject")}
        </Button>
      </form>
      {message ? (
        <p className="alert" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
