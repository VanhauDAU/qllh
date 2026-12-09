"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Eye } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest, useErrorText } from "@/lib/api-client";
import type { Member } from "./student-detail-screen";

const STATUSES = [
  "ACTIVE",
  "PAUSED",
  "WITHDRAWN",
  "COMPLETED",
  "TRANSFERRED",
] as const;
type Status = (typeof STATUSES)[number];
type Impact = {
  affectedLessons: number;
  excludedResults: number;
  addedEligibility: number;
  occupiedDelta: number;
  personsDelta: number;
};

/**
 * Sửa một mốc trong lịch sử trạng thái: chọn trạng thái/ngày đúng → xem
 * trước tác động (buổi học, kết quả bị loại) → nhập lý do và áp dụng.
 */
export function CorrectionDialog({
  member,
  change,
  onClose,
  onDone,
}: {
  member: Member;
  change: Member["changes"][number];
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const ids = { status: useId(), date: useId(), reason: useId() };
  const [status, setStatus] = useState<Status>(change.toStatus as Status);
  const [date, setDate] = useState(change.effectiveAt.slice(0, 10));
  const [keepSeat, setKeepSeat] = useState(member.keepSeat);
  const [reason, setReason] = useState("");
  const [impact, setImpact] = useState<Impact | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(apply: boolean) {
    setBusy(true);
    const result = await apiRequest<Impact>(
      `/api/m03/memberships/${member.id}/history/${apply ? "apply" : "preview"}`,
      {
        body: {
          changeId: change.id,
          toStatus: status,
          effectiveDate: date,
          keepSeat,
          ...(apply ? { expectedVersion: member.version, reason } : {}),
        },
      },
    );
    setBusy(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    setImpact(result.data);
    if (apply) {
      toast.success(t("m03StudentsSaved"));
      onClose();
      onDone();
    }
  }

  const reset =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setImpact(null);
    };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="max-h-[90dvh] gap-5 overflow-y-auto p-5 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t("m03StudentsCorrectTitle")}</DialogTitle>
          <DialogDescription>
            {t("m03StudentsCorrectHint", { name: member.className })}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={ids.status}>
                {t("m03StudentsStatus")}
              </FieldLabel>
              <NativeSelect
                id={ids.status}
                className="w-full"
                value={status}
                onChange={(event) =>
                  reset(setStatus)(event.target.value as Status)
                }
              >
                {STATUSES.map((value) => (
                  <NativeSelectOption key={value} value={value}>
                    {t(`m03StudentsStatus_${value}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.date}>
                {t("m03StudentsEffectiveDate")}
              </FieldLabel>
              <Input
                id={ids.date}
                type="date"
                value={date}
                onChange={(event) => reset(setDate)(event.target.value)}
              />
            </Field>
          </div>
          {status === "PAUSED" ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={keepSeat}
                onChange={(event) => reset(setKeepSeat)(event.target.checked)}
              />
              {t("m03StudentsKeepSeat")}
            </label>
          ) : null}
          {impact ? (
            <dl
              aria-live="polite"
              className="grid grid-cols-2 gap-2 rounded-xl bg-muted/50 p-3 text-sm"
            >
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("m03StudentsAffectedLessons")}
                </dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {impact.affectedLessons}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("m03StudentsExcludedResults")}
                </dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {impact.excludedResults}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("m03StudentsCorrectPreviewFirst")}
            </p>
          )}
          {impact ? (
            <Field>
              <FieldLabel htmlFor={ids.reason}>
                {t("m03StudentsReason")}
              </FieldLabel>
              <Textarea
                id={ids.reason}
                rows={2}
                maxLength={1000}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          ) : null}
        </div>
        <DialogFooter className="-mx-5 -mb-5 px-5">
          <DialogClose render={<Button type="button" variant="outline" />}>
            {t("actionCancel")}
          </DialogClose>
          {impact ? (
            <Button
              disabled={busy || !reason.trim()}
              onClick={() => void run(true)}
            >
              {t("m03StudentsApply")}
            </Button>
          ) : (
            <Button disabled={busy || !date} onClick={() => void run(false)}>
              <Eye aria-hidden />
              {t("m03StudentsPreview")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
