"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Lock, StickyNote } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { toast } from "@qllh/ui/components/sonner";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";

/** Khớp `M03_LIMITS.lessonNoteMax` ở backend. */
const NOTE_MAX = 5000;

type Note = { body: string; version: number | null };

/**
 * Ghi chú riêng của giáo viên cho một buổi (SCHEDULE: `LessonPrivateNote`).
 * Không vào DTO học viên, email hay `.ics`. Lưu kèm `expectedVersion` để hai
 * tab không ghi đè âm thầm; khi lệch version thì tải lại bản mới nhất.
 */
export function LessonNoteSection({
  lessonId,
  editable,
  online,
}: {
  lessonId: string;
  editable: boolean;
  online: boolean;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const id = useId();
  const [saved, setSaved] = useState<Note | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [composing, setComposing] = useState(false);

  const load = useCallback(async () => {
    const result = await apiRequest<{
      note: { body: string; version: number } | null;
    }>(`/api/m03/lessons/${lessonId}`);
    if (!result.ok) {
      setFailed(true);
      return null;
    }
    const note = result.data.note ?? { body: "", version: null };
    setFailed(false);
    setSaved(note);
    setDraft(note.body);
    return note;
  }, [lessonId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p role="alert">{t("error")}</p>
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => void load()}
        >
          {t("retry")}
        </Button>
      </div>
    );
  if (saved === null)
    return (
      <Skeleton
        className="h-16 w-full motion-reduce:animate-none"
        aria-busy="true"
      />
    );

  const dirty = saved !== null && draft.trim() !== saved.body;
  const tooLong = draft.length > NOTE_MAX;
  // Bộ đếm chỉ hiện khi sắp chạm giới hạn, đỡ rối mắt lúc ghi chú ngắn.
  const nearLimit = draft.length >= NOTE_MAX * 0.8;

  async function save() {
    if (!saved) return;
    setSaving(true);
    const result = await apiRequest<Note>(`/api/m03/lessons/${lessonId}/note`, {
      method: "PUT",
      body: { body: draft, expectedVersion: saved.version },
    });
    setSaving(false);
    if (result.ok) {
      setSaved(result.data);
      setDraft(result.data.body);
      toast.success(t("m03ScheduleNoteSaved"));
      return;
    }
    if (
      result.code === "LESSON_STATE_INVALID" &&
      result.details?.reason === "STALE_VERSION"
    ) {
      await load();
      toast.warning(t("m03ScheduleNoteStale"));
      return;
    }
    toast.error(errorText(result.code));
  }

  if (!saved.body && !composing)
    return (
      <section
        aria-label={t("m03ScheduleNote")}
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <StickyNote aria-hidden className="size-4 shrink-0" />
          {t("teachNoNote")}
        </p>
        {editable ? (
          <Button
            variant="secondary"
            className="min-h-11 rounded-xl"
            onClick={() => setComposing(true)}
          >
            {t("teachWriteNote")}
          </Button>
        ) : null}
      </section>
    );

  return (
    <section className="grid gap-1.5" aria-busy={saved === null}>
      <label
        htmlFor={id}
        className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase"
      >
        <StickyNote aria-hidden className="size-3.5" />
        {t("m03ScheduleNote")}
        <Lock aria-hidden className="size-3" />
      </label>
      {editable ? (
        <>
          <Textarea
            id={id}
            autoFocus={composing}
            value={draft}
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("m03ScheduleNotePlaceholder")}
            aria-describedby={`${id}-hint`}
            aria-invalid={tooLong || undefined}
            rows={3}
            className="min-h-20 resize-y text-sm lg:min-h-24"
          />
          <div className="flex flex-wrap items-center gap-2">
            <p
              id={`${id}-hint`}
              className="min-w-0 flex-1 text-xs text-muted-foreground"
            >
              {t("m03ScheduleNoteHint")}
              {nearLimit ? (
                <span
                  className={cn(
                    "ml-1 tabular-nums",
                    tooLong && "font-medium text-destructive",
                  )}
                >
                  {t("m03ScheduleNoteCount", {
                    count: draft.length,
                    max: NOTE_MAX,
                  })}
                </span>
              ) : null}
            </p>
            {dirty || saving ? (
              <Button
                size="sm"
                variant="outline"
                className="min-h-11"
                disabled={saving || tooLong || !online}
                onClick={() => void save()}
              >
                {t(saving ? "formSaving" : "m03ScheduleNoteSave")}
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <p
          id={id}
          className="rounded-lg bg-muted/50 px-3 py-2 text-sm whitespace-pre-wrap"
        >
          {saved?.body}
        </p>
      )}
    </section>
  );
}
