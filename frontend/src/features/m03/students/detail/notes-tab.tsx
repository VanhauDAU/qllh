"use client";

import { useId, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { EyeOff, NotebookPen, School } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import type { Student } from "./types";

const NOTE_MAX = 5000;

/**
 * Ghi chú riêng (STUDENT-033): một ghi chú chung + một ghi chú cho mỗi lớp.
 * Menu phạm vi bên trái có nền, chỉ hiện ô soạn của mục đang chọn; chấm màu
 * cho biết mục đã có ghi chú. Học viên không bao giờ thấy nội dung này.
 */
export function NotesTab({
  student,
  onSaved,
}: {
  student: Student;
  onSaved: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const bodyId = useId();
  const [scope, setScope] = useState("");
  const noteFor = (classId: string) =>
    student.notes.find((n) => n.classId === (classId || null));
  const [body, setBody] = useState(noteFor("")?.body ?? "");
  const [saving, setSaving] = useState(false);
  const prior = noteFor(scope);
  const dirty = body !== (prior?.body ?? "");
  const scopes = [
    { id: "", label: t("m03StudentsNoteGeneral"), icon: NotebookPen },
    // Một lớp có thể có nhiều lượt tham gia; ghi chú tính theo lớp.
    ...[
      ...new Map(student.memberships.map((m) => [m.classId, m])).values(),
    ].map((m) => ({ id: m.classId, label: m.className, icon: School })),
  ];
  const activeLabel = scopes.find((s) => s.id === scope)?.label ?? "";

  function pick(next: string) {
    if (next === scope) return;
    if (dirty && !window.confirm(t("m03StudentsDiscardNote"))) return;
    setScope(next);
    setBody(noteFor(next)?.body ?? "");
  }

  async function save() {
    setSaving(true);
    const url = scope
      ? `/api/m03/students/${student.id}/classes/${scope}/note`
      : `/api/m03/students/${student.id}/note`;
    const result = await apiRequest(url, {
      method: "PUT",
      body: { body, expectedVersion: prior?.version ?? 0 },
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m03StudentsSaved"));
    onSaved();
  }

  return (
    <div className="grid gap-4 md:grid-cols-[15rem_minmax(0,1fr)]">
      <nav
        aria-label={t("m03StudentsNoteScope")}
        className="h-fit rounded-2xl border bg-card p-2 shadow-xs"
      >
        <ul className="flex gap-1 overflow-x-auto md:grid">
          {scopes.map(({ id, label, icon: Icon }) => {
            const active = id === scope;
            const has = Boolean(noteFor(id)?.body);
            return (
              <li key={id || "general"} className="shrink-0">
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => pick(id)}
                  className={cn(
                    "flex w-full min-w-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-muted",
                  )}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  <span className="max-w-48 truncate md:flex-1">{label}</span>
                  {has ? (
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        active ? "bg-primary-foreground" : "bg-primary",
                      )}
                    >
                      <span className="sr-only">{t("m03StudentsHasNote")}</span>
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <section className="grid content-start gap-4 rounded-2xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold break-words">
              {activeLabel}
            </h2>
            <p className="text-xs text-muted-foreground">
              {prior
                ? t("m03StudentsNoteUpdated", {
                    date: format.dateTime(new Date(prior.updatedAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }),
                  })
                : t("m03StudentsNoNoteYet")}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
            <EyeOff aria-hidden className="size-3.5" />
            {t("m03StudentsNotesPrivate")}
          </span>
        </div>
        <Field>
          <FieldLabel htmlFor={bodyId}>{t("m03StudentsNoteBody")}</FieldLabel>
          <Textarea
            id={bodyId}
            rows={8}
            maxLength={NOTE_MAX}
            placeholder={t("m03StudentsNotePlaceholder")}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
          <FieldDescription className="flex justify-between gap-2">
            <span>{t("m03StudentsNotesHint")}</span>
            <span className="tabular-nums">
              {body.length}/{NOTE_MAX}
            </span>
          </FieldDescription>
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          {dirty ? (
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() => setBody(prior?.body ?? "")}
            >
              {t("m03StudentsDiscard")}
            </Button>
          ) : null}
          <Button
            disabled={!dirty || !body.trim() || saving}
            onClick={() => void save()}
          >
            {saving ? t("formSaving") : t("m03StudentsSaveNote")}
          </Button>
        </div>
      </section>
    </div>
  );
}
