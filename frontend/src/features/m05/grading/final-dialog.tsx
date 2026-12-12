"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@qllh/ui/components/dialog";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { Resource, fieldStyle, selectStyle, type Final } from "./resources";
import { FinalText } from "./member-results-section";
export function FinalDialog({
  member,
  close,
  readOnly,
}: {
  member: { membershipId: string; name: string };
  close: () => void;
  readOnly: boolean;
}) {
  const t = useTranslations();
  const url = `/api/m05/memberships/${member.membershipId}/final-evaluation`;
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("m05GradingFinal")}</DialogTitle>
          <DialogDescription>{member.name}</DialogDescription>
        </DialogHeader>
        <Resource<Final[]> url={url}>
          {(data) =>
            readOnly ? (
              data[0] ? (
                <FinalText row={data[0]} />
              ) : (
                <p>{t("m05GradingEmptyResults")}</p>
              )
            ) : (
              <FinalForm row={data[0]} url={url} close={close} />
            )
          }
        </Resource>
      </DialogContent>
    </Dialog>
  );
}
function FinalForm({
  row,
  url,
  close,
}: {
  row?: Final;
  url: string;
  close: () => void;
}) {
  const t = useTranslations(),
    err = useErrorText();
  const [comment, setComment] = useState(row?.comment ?? ""),
    [score, setScore] = useState(row?.score ?? ""),
    [max, setMax] = useState(row?.maxScore ?? ""),
    [passed, setPassed] = useState(
      row?.passed == null ? "" : String(row.passed),
    ),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [base, setBase] = useState({
    id: row?.id ?? null,
    expectedVersion: row?.version ?? 0,
  });
  const revised = Boolean(row && (row.number > 1 || row.state === "RETURNED"));
  async function save(publish: boolean) {
    setBusy(true);
    try {
      const draft = await apiRequest<{ id: string; version: number }>(url, {
        method: "PUT",
        body: {
          ...base,
          comment,
          score: score === "" ? null : Number(score),
          maxScore: max === "" ? null : Number(max),
          passed: passed === "" ? null : passed === "true",
        },
      });
      if (!draft.ok) {
        setError(err(draft.code));
        return;
      }
      const version = {
        id: draft.data.id,
        expectedVersion: draft.data.version,
      };
      setBase(version);
      if (publish) {
        const res = await apiRequest(url + "/return", {
          body: { ...version, changeReason: reason },
        });
        if (!res.ok) {
          setError(err(res.code));
          return;
        }
      }
      close();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-3">
      <label className={fieldStyle}>
        {t("m05GradingFeedback")}
        <Textarea
          value={comment}
          maxLength={5000}
          onChange={(e) => setComment(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        {[
          [t("m05GradingScore"), score, setScore],
          [t("m05AssignmentsMaxScore"), max, setMax],
        ].map(([label, v, change]) => (
          <label key={String(label)} className={fieldStyle}>
            {String(label)}
            <Input
              type="number"
              inputMode="decimal"
              value={String(v)}
              onChange={(e) => (change as typeof setScore)(e.target.value)}
            />
          </label>
        ))}
      </div>
      <label className={fieldStyle}>
        {t("m05GradingResult")}
        <select
          className={selectStyle}
          value={passed}
          onChange={(e) => setPassed(e.target.value)}
        >
          {["", "true", "false"].map((v) => (
            <option value={v} key={v}>
              {t(
                v === ""
                  ? "m05GradingOptional"
                  : v === "true"
                    ? "m05GradingPASSED"
                    : "m05GradingFAILED",
              )}
            </option>
          ))}
        </select>
      </label>
      {revised && (
        <label className={fieldStyle}>
          {t("m05GradingReason")}
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={1000}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => void save(false)}
        >
          {t("m05GradingSaveFinal")}
        </Button>
        <Button
          className="min-h-11"
          disabled={
            busy ||
            (!comment.trim() && score === "" && passed === "") ||
            (revised && !reason.trim())
          }
          onClick={() => void save(true)}
        >
          {t("m05GradingReturnFinal")}
        </Button>
      </div>
    </div>
  );
}
