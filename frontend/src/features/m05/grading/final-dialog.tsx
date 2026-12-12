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
import { AutosaveConflictNotice } from "@/components/autosave-conflict-notice";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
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
const toFields = (row?: Final) => ({
  comment: row?.comment ?? "",
  score: row?.score ?? "",
  maxScore: row?.maxScore ?? "",
  passed: row?.passed == null ? "" : String(row.passed),
});
type Fields = ReturnType<typeof toFields>;
/** So theo giá trị: máy chủ trả "8" còn ô nhập có thể là "8.0". */
const sameFields = (a: Fields, b: Fields) =>
  a.comment === b.comment &&
  a.passed === b.passed &&
  (["score", "maxScore"] as const).every(
    (name) => (a[name] === "") === (b[name] === "") && +a[name] === +b[name],
  );
/** Không biết lệnh đã chạy hay chưa. */
const isUncertain = (code: string) =>
  code === "NETWORK_ERROR" ||
  code === "INTERNAL_ERROR" ||
  /^HTTP_5\d\d$/.test(code);
const EMPTY: Final = {
  id: "",
  version: 0,
  number: 0,
  state: "DRAFT",
  score: null,
  maxScore: null,
  passed: null,
  comment: "",
  changeReason: null,
  returnedAt: null,
};
export function FinalForm({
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
  const [fields, setFields] = useState(() => toFields(row)),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  /** Bản máy chủ mà lần lưu tới dựa vào; chỉ đổi khi giáo viên đã thấy bản đó. */
  const [base, setBase] = useState(row);
  /** Nơi khác vừa sửa: giữ nguyên các ô, chờ giáo viên chọn bản. */
  const [newer, setNewer] = useState<Final>();
  /** Đã gửi lệnh trả nhưng mất phản hồi: chỉ được hỏi lại đúng lệnh đó. */
  const [sent, setSent] = useState<{
    id: string;
    expectedVersion: number;
    changeReason: string;
  }>();
  const key = useIdempotencyKey();
  const { comment, score, maxScore, passed } = fields;
  const set = (patch: Partial<typeof fields>) =>
    setFields((current) => ({ ...current, ...patch }));
  const revised = Boolean(
    base && (base.number > 1 || base.state === "RETURNED"),
  );

  async function saveDraft() {
    const draft = await apiRequest<{ id: string; version: number }>(url, {
      method: "PUT",
      body: {
        id: base?.id ?? null,
        expectedVersion: base?.version ?? 0,
        comment,
        score: score === "" ? null : Number(score),
        maxScore: maxScore === "" ? null : Number(maxScore),
        passed: passed === "" ? null : passed === "true",
      },
    });
    if (draft.ok)
      return { id: draft.data.id, expectedVersion: draft.data.version };
    if (!isUncertain(draft.code) && draft.code !== "GRADE_DRAFT_STALE") {
      setError(err(draft.code));
      return null;
    }
    // Mất phản hồi hoặc lệch phiên bản: đọc lại để biết lần lưu đã vào chưa.
    const current = await apiRequest<Final[]>(url);
    const latest = current.ok ? current.data[0] : undefined;
    if (latest?.state === "DRAFT" && sameFields(toFields(latest), fields)) {
      setBase(latest);
      return { id: latest.id, expectedVersion: latest.version };
    }
    if (latest && (latest.id !== base?.id || latest.version !== base.version))
      setNewer(latest);
    else setError(err(draft.code));
    return null;
  }
  async function sendReturn(body: NonNullable<typeof sent>) {
    const res = await apiRequest(url + "/return", {
      body,
      idempotencyKey: key.keyFor(body),
    });
    if (res.ok) return close();
    if (isUncertain(res.code)) return setSent(body);
    setSent(undefined);
    setError(t("m05GradingFinalNotReturned", { reason: err(res.code) }));
  }
  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } finally {
      setBusy(false);
    }
  }
  const save = (publish: boolean) =>
    run(async () => {
      const version = await saveDraft();
      if (!version) return;
      // Lưu xong mà trả lỗi: lần sau sửa tiếp đúng bản nháp này.
      setBase((current) => ({
        ...(current?.id === version.id
          ? current
          : { ...EMPTY, number: (current?.number ?? 0) + 1 }),
        id: version.id,
        version: version.expectedVersion,
      }));
      if (publish) await sendReturn({ ...version, changeReason: reason });
      else close();
    });

  return (
    <div className="grid gap-3">
      <fieldset disabled={busy || Boolean(sent)} className="grid min-w-0 gap-3">
        <label className={fieldStyle}>
          {t("m05GradingFeedback")}
          <Textarea
            value={comment}
            maxLength={5000}
            onChange={(e) => set({ comment: e.target.value })}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          {[
            [t("m05GradingScore"), "score"] as const,
            [t("m05AssignmentsMaxScore"), "maxScore"] as const,
          ].map(([label, name]) => (
            <label key={name} className={fieldStyle}>
              {label}
              <Input
                type="number"
                inputMode="decimal"
                value={fields[name]}
                onChange={(e) => set({ [name]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <label className={fieldStyle}>
          {t("m05GradingResult")}
          <select
            className={selectStyle}
            value={passed}
            onChange={(e) => set({ passed: e.target.value })}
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
      </fieldset>
      {newer && (
        <AutosaveConflictNotice
          className="sm:grid sm:justify-stretch"
          onResolve={async (choice) => {
            if (choice === "server") setFields(toFields(newer));
            setBase(newer);
            setNewer(undefined);
          }}
        />
      )}
      {(sent || error) && (
        <p role="alert" className="text-sm text-destructive">
          {sent ? t("m05GradingFinalUnconfirmed") : error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {sent ? (
          <Button
            className="min-h-11"
            disabled={busy}
            onClick={() => void run(() => sendReturn(sent))}
          >
            {t("m05GradingFinalCheck")}
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              className="min-h-11"
              disabled={busy || Boolean(newer)}
              onClick={() => void save(false)}
            >
              {t("m05GradingSaveFinal")}
            </Button>
            <Button
              className="min-h-11"
              disabled={
                busy ||
                Boolean(newer) ||
                (!comment.trim() && score === "" && passed === "") ||
                (revised && !reason.trim())
              }
              onClick={() => void save(true)}
            >
              {t("m05GradingReturnFinal")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
