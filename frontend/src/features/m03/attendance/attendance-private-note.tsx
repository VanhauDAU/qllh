"use client";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Textarea } from "@qllh/ui/components/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";

/** Khớp `M03_LIMITS.attendancePrivateNoteMax` ở backend. */
const NOTE_MAX = 2000;

export type PrivateNote = { body: string; version: number } | null;

/**
 * Ghi chú nội bộ cho một kết quả điểm danh (`AttendancePrivateNote`). Chỉ có
 * sau khi kết quả đã lưu; không bao giờ vào DTO học viên. Xung đột version
 * (hai tab) → tải lại ghi chú mới nhất qua `onStale`, không ghi đè âm thầm.
 */
export function AttendancePrivateNoteDialog({
  attendanceId,
  studentName,
  note,
  onOpenChange,
  onSaved,
  onStale,
}: {
  attendanceId: string;
  studentName: string;
  note: PrivateNote;
  onOpenChange: (open: boolean) => void;
  onSaved: (note: PrivateNote) => void;
  onStale: () => Promise<PrivateNote | undefined>;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const id = useId();
  const [current, setCurrent] = useState<PrivateNote>(note);
  const [body, setBody] = useState(note?.body ?? "");
  const [busy, setBusy] = useState(false);
  const tooLong = body.length > NOTE_MAX;
  const dirty = body.trim() !== (current?.body ?? "");

  async function save() {
    setBusy(true);
    const r = await apiRequest<{ body: string; version: number | null }>(
      `/api/m03/attendance/${attendanceId}/note`,
      {
        method: "PUT",
        body: { body, expectedVersion: current?.version ?? null },
      },
    );
    setBusy(false);
    if (r.ok) {
      const next =
        r.data.version === null
          ? null
          : { body: r.data.body, version: r.data.version };
      onSaved(next);
      toast.success(t("m03AttendancePrivateNoteSaved"));
      onOpenChange(false);
      return;
    }
    if (r.code === "ATTENDANCE_STALE") {
      const latest = await onStale();
      if (latest !== undefined) {
        setCurrent(latest);
        setBody(latest?.body ?? "");
      }
      toast.warning(t("m03AttendancePrivateNoteStale"));
      return;
    }
    toast.error(errorText(r.code));
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("m03AttendanceClose")}
        className="gap-4 p-5 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock aria-hidden className="size-4 text-muted-foreground" />
            {t("m03AttendancePrivateNote")}
          </DialogTitle>
          <DialogDescription>{studentName}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Textarea
            id={id}
            aria-label={t("m03AttendancePrivateNote")}
            aria-describedby={`${id}-hint`}
            aria-invalid={tooLong || undefined}
            rows={4}
            value={body}
            disabled={busy}
            onChange={(event) => setBody(event.target.value)}
          />
          <p
            id={`${id}-hint`}
            className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"
          >
            <span>{t("m03AttendancePrivateNoteHint")}</span>
            <span
              className={cn(
                "tabular-nums",
                tooLong && "font-medium text-destructive",
              )}
            >
              {body.length}/{NOTE_MAX}
            </span>
          </p>
        </div>
        <DialogFooter className="-mx-5 -mb-5 px-5">
          <DialogClose render={<Button variant="outline" />}>
            {t("m03AttendanceClose")}
          </DialogClose>
          <Button
            disabled={!dirty || tooLong || busy}
            onClick={() => void save()}
          >
            {t("m03AttendancePrivateNoteSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
