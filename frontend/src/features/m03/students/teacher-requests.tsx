"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { studentStatusLabel } from "./status-label";
type Row = {
  id: string;
  kind: string;
  status: string;
  version: number;
  reason: string | null;
  membership: {
    status: string;
    student: { code: string; user: { name: string } | null };
    classroom: { name: string };
  };
};
export function TeacherRequests() {
  const t = useTranslations();
  const errorText = useErrorText();
  const [rows, setRows] = useState<Row[]>([]);
  const [reason, setReason] = useState("");
  const [keepSeat, setKeepSeat] = useState(true);
  const [message, setMessage] = useState("");
  async function load() {
    const r = await apiRequest<Row[]>("/api/m03/membership-requests");
    if (r.ok) setRows(r.data);
    else setMessage(errorText(r.code));
  }
  useEffect(() => {
    void apiRequest<Row[]>("/api/m03/membership-requests").then((r) => {
      if (r.ok) setRows(r.data);
      else setMessage(t("error"));
    });
  }, [t]);
  async function review(row: Row, decision: "approve" | "reject") {
    const r = await apiRequest(
      `/api/m03/membership-requests/${row.id}/${decision}`,
      {
        body: { expectedVersion: row.version, reviewReason: reason, keepSeat },
      },
    );
    setMessage(r.ok ? t("m03StudentsSaved") : errorText(r.code));
    if (r.ok) {
      setReason("");
      void load();
    }
  }
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">{t("m03StudentsRequests")}</h2>
      {message && <p role="status">{message}</p>}
      <Input
        aria-label={t("m03StudentsReason")}
        placeholder={t("m03StudentsReason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <label className="text-sm">
        <input
          type="checkbox"
          checked={keepSeat}
          onChange={(e) => setKeepSeat(e.target.checked)}
        />{" "}
        {t("m03StudentsKeepSeat")}
      </label>
      <div className="space-y-2">
        {rows
          .filter((r) => r.status === "PENDING")
          .map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
            >
              <div>
                {r.membership.student.code} · {r.membership.student.user?.name}{" "}
                · {r.membership.classroom.name} ·{" "}
                {studentStatusLabel(t, r.kind)}
                <p className="text-sm text-muted-foreground">{r.reason}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  disabled={!reason}
                  onClick={() => void review(r, "approve")}
                >
                  {t("m03StudentsApprove")}
                </Button>
                <Button
                  disabled={!reason}
                  variant="outline"
                  onClick={() => void review(r, "reject")}
                >
                  {t("m03StudentsReject")}
                </Button>
              </div>
            </div>
          ))}
      </div>
    </section>
  );
}
