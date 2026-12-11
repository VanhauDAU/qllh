"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import type { MemberSectionProps } from "../shared/coming";
import { studentStatusLabel } from "./status-label";

type Request = {
  id: string;
  kind: "PAUSE" | "RETURN" | "WITHDRAW";
  status: string;
  version: number;
  createdAt: string;
  reviewReason: string | null;
};
export function MemberRequestsSection({
  classId,
  membershipId,
}: MemberSectionProps) {
  void classId;
  const t = useTranslations();
  const errorText = useErrorText();
  // Cache: quay lại tab Yêu cầu hiện ngay rồi làm mới ngầm.
  const requests = useApiQuery<Request[]>(
    `/api/m03/me/memberships/${membershipId}/requests`,
  );
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["membership"], () => requests.refetch());
  const rows = requests.data ?? [];
  const memberStatus =
    useApiQuery<{ status: string } | null>(
      `/api/m03/me/memberships/${membershipId}`,
    ).data?.status ?? null;
  // Mặc định theo trạng thái: đang tạm dừng thì xin quay lại, còn lại xin tạm dừng.
  const [chosenKind, setKind] = useState<Request["kind"] | null>(null);
  const kind = chosenKind ?? (memberStatus === "PAUSED" ? "RETURN" : "PAUSE");
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  async function load() {
    const result = await requests.refetch();
    if (result.error) setMessage(errorText(result.error.code));
  }
  const status =
    message || (requests.error && !requests.data ? t("error") : "");
  async function submit() {
    const r = await apiRequest(
      `/api/m03/me/memberships/${membershipId}/requests`,
      { body: { kind, requestedStart: date || undefined, reason } },
    );
    setMessage(r.ok ? t("m03StudentsSaved") : errorText(r.code));
    if (r.ok) {
      setReason("");
      void load();
    }
  }
  async function withdraw(row: Request) {
    const r = await apiRequest(
      `/api/m03/me/membership-requests/${row.id}/withdraw`,
      { body: { membershipId, expectedVersion: row.version } },
    );
    setMessage(r.ok ? t("m03StudentsSaved") : errorText(r.code));
    if (r.ok) void load();
  }
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{t("m03StudentsRequests")}</h2>
      {status && <p role="status">{status}</p>}
      {memberStatus === "PAUSED" && (
        <p className="rounded-xl border bg-muted p-3 text-sm">
          {t("m03StudentsPausedBanner")}
        </p>
      )}
      {(memberStatus === "ACTIVE" || memberStatus === "PAUSED") && (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <label className="block text-sm">
            {t("m03StudentsRequests")}
            <select
              className="ml-2 rounded border bg-background p-2"
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
            >
              {memberStatus === "ACTIVE" && (
                <option value="PAUSE">{t("m03StudentsRequestPause")}</option>
              )}
              {memberStatus === "PAUSED" && (
                <option value="RETURN">{t("m03StudentsRequestReturn")}</option>
              )}
              <option value="WITHDRAW">
                {t("m03StudentsRequestWithdraw")}
              </option>
            </select>
          </label>
          {kind !== "RETURN" && (
            <Input
              type="date"
              aria-label={t("m03StudentsEffectiveDate")}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          )}
          <Input
            aria-label={t("m03StudentsReason")}
            placeholder={t("m03StudentsReason")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button onClick={() => void submit()}>
            {t("m03StudentsConfirm")}
          </Button>
        </div>
      )}
      <div className="space-y-2">
        {rows.map((row) => (
          <article
            key={row.id}
            className="flex items-center justify-between rounded-xl border p-4"
          >
            <div>
              {studentStatusLabel(t, row.kind)} ·{" "}
              {studentStatusLabel(t, row.status)} · {row.createdAt.slice(0, 10)}
              {row.reviewReason && (
                <p className="text-sm">{row.reviewReason}</p>
              )}
            </div>
            {row.status === "PENDING" && (
              <Button variant="outline" onClick={() => void withdraw(row)}>
                {t("m03StudentsWithdrawRequest")}
              </Button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
