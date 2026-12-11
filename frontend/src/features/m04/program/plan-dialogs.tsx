"use client";
import { useId, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, Clock, FileStack, ListChecks, Trash2 } from "lucide-react";
import { LESSON_PLAN_LIMITS as L } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Input } from "@qllh/ui/components/input";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import type { PlanTemplate, ProgramLesson } from "./types";

const TEMPLATES_URL = "/api/m04/lesson-plan-templates";

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
      {children}
    </p>
  );
}

/** "Dùng mẫu": chọn một mẫu của workspace, ghi đè giáo án của buổi. Xóa mẫu cũng ở đây. */
export function ApplyTemplateDialog({
  open,
  onOpenChange,
  replacing,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Giáo án hiện tại có nội dung: nhắc sẽ bị thay. */
  replacing: boolean;
  onApply: (template: PlanTemplate) => Promise<boolean>;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const list = useApiQuery<{ items: PlanTemplate[]; max: number }>(
    open ? TEMPLATES_URL : null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PlanTemplate | null>(null);
  const items = list.data?.items ?? null;

  const apply = async (template: PlanTemplate) => {
    setBusy(template.id);
    const ok = await onApply(template);
    setBusy(null);
    if (ok) onOpenChange(false);
  };
  const remove = async (template: PlanTemplate) => {
    setBusy(template.id);
    const result = await apiRequest(
      `${TEMPLATES_URL}/${encodeURIComponent(template.id)}`,
      { method: "DELETE" },
    );
    setBusy(null);
    setRemoving(null);
    if (!result.ok) return toast.error(errorText(result.code));
    toast.success(t("m04ProgramTemplateDeleted", { name: template.name }));
    void list.refetch();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[88dvh] flex-col sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{t("m04ProgramUseTemplate")}</DialogTitle>
          <DialogDescription>
            {t("m04ProgramUseTemplateHint", {
              count: items?.length ?? 0,
              max: list.data?.max ?? L.templatesMax,
            })}
          </DialogDescription>
        </DialogHeader>
        {replacing ? <Warning>{t("m04ProgramReplaceWarning")}</Warning> : null}
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {!items && list.error ? (
            <p className="text-sm text-destructive">
              {errorText(list.error.code)}
            </p>
          ) : !items ? (
            <div className="grid gap-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : items.length ? (
            <ul className="grid gap-2">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2 rounded-lg border bg-card p-2"
                >
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => void apply(item)}
                    className="grid min-h-12 min-w-0 flex-1 gap-0.5 rounded-md px-2 py-1 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                  >
                    <span className="truncate font-medium">{item.name}</span>
                    <span className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      {item.title ? (
                        <span className="max-w-full truncate">
                          {item.title}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <ListChecks aria-hidden className="size-3" />
                        {t("m04ProgramStepCount", { count: item.stepCount })}
                      </span>
                      {item.minutes ? (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock aria-hidden className="size-3" />
                          {t("m04ProgramMinutes", { count: item.minutes })}
                        </span>
                      ) : null}
                      <span>
                        {format.dateTime(new Date(item.updatedAt), {
                          day: "numeric",
                          month: "numeric",
                          year: "numeric",
                        })}
                      </span>
                    </span>
                  </button>
                  {removing?.id === item.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="destructive"
                        className="min-h-9"
                        disabled={Boolean(busy)}
                        onClick={() => void remove(item)}
                      >
                        {t("m04ProgramTemplateDeleteConfirm")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="min-h-9"
                        onClick={() => setRemoving(null)}
                      >
                        {t("m04FbCancel")}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-10 shrink-0 text-muted-foreground hover:text-destructive"
                      disabled={Boolean(busy)}
                      aria-label={t("m04ProgramTemplateDelete", {
                        name: item.name,
                      })}
                      onClick={() => setRemoving(item)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid justify-items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
              <FileStack aria-hidden className="size-8 text-muted-foreground" />
              <p className="font-medium">{t("m04ProgramNoTemplates")}</p>
              <p className="text-sm text-muted-foreground">
                {t("m04ProgramNoTemplatesHint")}
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** "Lưu thành mẫu": đặt tên, lưu giáo án hiện tại vào mẫu của workspace. */
export function SaveTemplateDialog({
  open,
  onOpenChange,
  lessonId,
  defaultName,
  beforeSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lessonId: string;
  defaultName: string;
  /** Lưu ngay phần đang tự lưu dở trước khi chụp làm mẫu. */
  beforeSave: () => Promise<boolean>;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const inputId = useId();
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      if (!(await beforeSave())) return;
      const result = await apiRequest(TEMPLATES_URL, {
        body: { name: name.trim(), fromLessonId: lessonId },
      });
      if (!result.ok) return void toast.error(errorText(result.code));
      toast.success(t("m04ProgramTemplateSaved", { name: name.trim() }));
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("modalClose")} className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t("m04ProgramSaveTemplate")}</DialogTitle>
            <DialogDescription>
              {t("m04ProgramSaveTemplateHint", { max: L.templatesMax })}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <label htmlFor={inputId} className="text-sm font-medium">
              {t("m04ProgramTemplateName")}
            </label>
            <Input
              id={inputId}
              value={name}
              autoFocus
              required
              maxLength={L.templateNameMax}
              className="min-h-11"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => onOpenChange(false)}
            >
              {t("m04FbCancel")}
            </Button>
            <Button
              type="submit"
              className="min-h-11"
              disabled={busy || !name.trim()}
            >
              {t("m04ProgramSaveTemplateSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Sao chép từ buổi khác": chọn buổi đã có giáo án trong lớp. */
export function CopyFromLessonDialog({
  open,
  onOpenChange,
  lessons,
  currentId,
  replacing,
  onCopy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lessons: readonly ProgramLesson[];
  currentId: string;
  replacing: boolean;
  onCopy: (lesson: ProgramLesson) => Promise<boolean>;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const [busy, setBusy] = useState<string | null>(null);
  const sources = lessons.filter(
    (lesson) => lesson.id !== currentId && lesson.plan,
  );

  const copy = async (lesson: ProgramLesson) => {
    setBusy(lesson.id);
    const ok = await onCopy(lesson);
    setBusy(null);
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[88dvh] flex-col sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{t("m04ProgramCopyFrom")}</DialogTitle>
          <DialogDescription>{t("m04ProgramCopyFromHint")}</DialogDescription>
        </DialogHeader>
        {replacing ? <Warning>{t("m04ProgramReplaceWarning")}</Warning> : null}
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {sources.length ? (
            <ul className="grid gap-1.5">
              {sources.map((lesson) => (
                <li key={lesson.id}>
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => void copy(lesson)}
                    className={cn(
                      "flex min-h-12 w-full items-center gap-3 rounded-lg border bg-card px-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60",
                    )}
                  >
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="truncate font-medium">
                        {lesson.plan!.title ||
                          lesson.title ||
                          t("m04ProgramLessonCode", { code: lesson.code })}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {[
                          lesson.code,
                          format.dateTime(new Date(lesson.startsAt), {
                            weekday: "short",
                            day: "numeric",
                            month: "numeric",
                            timeZone: lesson.timezone,
                          }),
                          t("m04ProgramStepCount", {
                            count: lesson.plan!.stepCount,
                          }),
                        ].join(" · ")}
                      </span>
                    </span>
                    {busy === lesson.id ? (
                      <Check aria-hidden className="size-4 text-primary" />
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
              {t("m04ProgramCopyNone")}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
