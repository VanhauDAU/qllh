"use client";

import { useState } from "react";
import { quizPublic, type QuizAnswers } from "@qllh/domain";
import { teacherVersionSrc } from "@/features/m04/library/library-parts";
import { QuizPlayer } from "../../quiz/quiz-player";
import { useQuizLabels } from "../../quiz/labels";
import { Textarea } from "@qllh/ui/components/textarea";
import { useTranslations } from "next-intl";
import { CalendarClock, Monitor, Send, Smartphone } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { cn } from "@qllh/ui/lib/utils";
import { AssignmentContentView } from "../content-view";
import { useAssignmentText } from "../labels";
import type { AssignmentFileView } from "../types";
import type { DraftValue } from "./draft-value";

/** Xem đề như học viên sẽ thấy, ở khổ máy tính hoặc điện thoại. */
export function PreviewDialog({
  value,
  files,
  timeZone,
  onOpenChange,
  scheduled = false,
  finalFocus,
}: {
  value: DraftValue;
  files: AssignmentFileView[];
  timeZone: string;
  onOpenChange: (open: boolean) => void;
  scheduled?: boolean;
  finalFocus?: () => HTMLElement | null;
}) {
  const t = useTranslations();
  const text = useAssignmentText();
  const quizLabels = useQuizLabels();
  const [phone, setPhone] = useState(false);
  const [answers, setAnswers] = useState<QuizAnswers>({});
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        finalFocus={finalFocus}
        className="flex max-h-[90dvh] flex-col gap-4 p-4 sm:max-w-3xl sm:p-5"
      >
        <DialogHeader>
          <DialogTitle>
            {t(
              scheduled
                ? "m05AssignmentsViewSchedule"
                : "m05AssignmentsPreview",
            )}
          </DialogTitle>
          <DialogDescription>
            {t("m05AssignmentsPreviewHint")}
          </DialogDescription>
        </DialogHeader>
        {/* Màn hẹp vốn đã là khổ điện thoại nên không cần nút đổi. */}
        <div className="hidden gap-1 self-start rounded-lg bg-muted p-1 sm:flex">
          {[
            { on: false, icon: Monitor, label: t("m05AssignmentsDesktop") },
            { on: true, icon: Smartphone, label: t("m05AssignmentsPhone") },
          ].map(({ on, icon: Icon, label }) => (
            <Button
              key={label}
              type="button"
              size="sm"
              variant={phone === on ? "outline" : "ghost"}
              aria-pressed={phone === on}
              className={cn("min-h-11", phone === on && "bg-background")}
              onClick={() => setPhone(on)}
            >
              <Icon aria-hidden />
              {label}
            </Button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl bg-muted/50 p-2 sm:p-4">
          <article
            className={cn(
              "mx-auto grid gap-4 rounded-xl border bg-card p-4 shadow-xs",
              phone ? "max-w-[22rem]" : "max-w-2xl sm:p-6",
            )}
          >
            <header className="grid gap-1.5">
              <p className="text-xs font-medium text-primary">
                {text.kind(value.kind)}
              </p>
              <h3 className="text-lg font-semibold break-words">
                {value.title || t("m05AssignmentsUntitled")}
              </h3>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <CalendarClock aria-hidden className="size-4 shrink-0" />
                {text.due(value.dueAt, timeZone)}
              </p>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Send aria-hidden className="size-4 shrink-0" />
                {value.quiz
                  ? quizLabels.interactive
                  : text.forms(value.allowedForms)}{" "}
                · {text.grade(value.gradeMode, value.maxScore)}
              </p>
            </header>
            <AssignmentContentView
              body={value.body}
              files={files}
              links={value.links}
            />
            {value.quiz && (
              <QuizPlayer
                quiz={quizPublic(value.quiz)}
                answers={answers}
                onChange={setAnswers}
                resolveMedia={(id) =>
                  files.some(
                    (file) =>
                      file.versionId === id && file.fileState === "READY",
                  )
                    ? teacherVersionSrc(id)
                    : undefined
                }
              />
            )}
            {value.quiz && value.allowedForms.length > 0 && (
              <section className="grid gap-2 rounded-lg border bg-muted/25 p-3">
                <h4 className="text-sm font-semibold">
                  {quizLabels.supplemental}
                </h4>
                {value.allowedForms.includes("TEXT") && (
                  <label className="grid gap-1 text-sm">
                    {quizLabels.supplementalText}
                    <Textarea
                      rows={3}
                      placeholder={quizLabels.supplementalTextPlaceholder}
                    />
                  </label>
                )}
                {value.allowedForms
                  .filter((form) => form !== "TEXT")
                  .map((form) => (
                    <span className="text-sm text-muted-foreground" key={form}>
                      {t(`m05Form_${form}`)}
                    </span>
                  ))}
              </section>
            )}
          </article>
        </div>
      </DialogContent>
    </Dialog>
  );
}
