"use client";
import { useTranslations } from "next-intl";
import {
  ClipboardList,
  Clock,
  ListChecks,
  Lock,
  NotebookText,
  PackageOpen,
  Target,
} from "lucide-react";
import {
  lessonPlanMinutes,
  programPublicIsEmpty,
  type LessonPlanContent,
  type ProgramPublicContent,
} from "@qllh/domain/client";
import { cn } from "@qllh/ui/lib/utils";

export const card = "rounded-xl border bg-card shadow-xs";

/**
 * Nội dung học viên: đúng bốn phần chữ công khai (tên bài do nơi dùng đặt vào
 * tiêu đề). Dùng chung cho cổng học viên, xem trước và bản lịch sử nên không
 * nhận bước dạy hay ghi chú riêng. Phần trống thì ẩn cả tiêu đề.
 */
export function PublicContentView({
  content,
  flat = false,
}: {
  content: ProgramPublicContent;
  /** Trong hộp thoại: không viền từng phần. */
  flat?: boolean;
}) {
  const t = useTranslations();
  const main = [
    {
      icon: Target,
      title: t("m04ProgramObjectives"),
      text: content.objectives,
    },
    {
      icon: NotebookText,
      title: t("m04ProgramContent"),
      text: content.content,
    },
  ];
  const side = [
    {
      icon: PackageOpen,
      title: t("m04ProgramPreparation"),
      text: content.preparation,
    },
    {
      icon: ClipboardList,
      title: t("m04ProgramStudentNotes"),
      text: content.studentNotes,
    },
  ];
  const column = (items: typeof main) =>
    items
      .filter((item) => item.text.trim())
      .map((item) => (
        <TextSection key={item.title} {...item} flat={flat}>
          {item.text}
        </TextSection>
      ));
  const left = column(main);
  const right = column(side);
  if (flat || !left.length || !right.length)
    return (
      <div className={cn("grid grid-cols-1", flat ? "gap-3" : "gap-4")}>
        {left}
        {right}
      </div>
    );
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="grid min-w-0 content-start gap-4">{left}</div>
      <div className="grid min-w-0 content-start gap-4">{right}</div>
    </div>
  );
}

/** Tên bài + nội dung, cho xem trước và bản lịch sử. */
export function PublicContentPreview({
  content,
}: {
  content: ProgramPublicContent;
}) {
  const t = useTranslations();
  if (programPublicIsEmpty(content))
    return (
      <p className="text-sm text-muted-foreground">
        {t("m04PubViewNoContent")}
      </p>
    );
  return (
    <div className="grid gap-3">
      {content.title.trim() ? (
        <p className="text-base font-semibold break-words">{content.title}</p>
      ) : null}
      <PublicContentView content={content} flat />
    </div>
  );
}

/** Giáo án nội bộ chỉ đọc: CHỈ dùng ở cổng giáo viên. */
export function InternalPlanView({
  plan,
}: {
  plan: Pick<LessonPlanContent, "steps" | "teacherNote">;
}) {
  const t = useTranslations();
  const steps = plan.steps.filter((step) => step.title || step.note);
  const minutes = lessonPlanMinutes(steps);
  return (
    <div className="grid gap-4">
      {steps.length ? (
        <section className={cn(card, "p-4")}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <ListChecks aria-hidden className="size-4 text-muted-foreground" />
            {t("m04ProgramSteps")}
            {minutes ? (
              <span className="ml-auto inline-flex items-center gap-1 text-xs font-normal text-muted-foreground tabular-nums">
                <Clock aria-hidden className="size-3.5" />
                {t("m04ProgramMinutesTotal", { count: minutes })}
              </span>
            ) : null}
          </h3>
          <ol className="grid gap-2">
            {steps.map((step, index) => (
              <li key={index} className="flex gap-3">
                <span
                  aria-hidden
                  className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums"
                >
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
                    <span className="break-words">{step.title}</span>
                    {step.minutes ? (
                      <span className="text-xs font-normal text-muted-foreground tabular-nums">
                        {t("m04ProgramMinutes", { count: step.minutes })}
                      </span>
                    ) : null}
                  </p>
                  {step.note ? (
                    <p className="mt-0.5 text-sm break-words whitespace-pre-line text-muted-foreground">
                      {step.note}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      {plan.teacherNote.trim() ? (
        <TextSection
          icon={Lock}
          title={t("m04ProgramTeacherNote")}
          tone="private"
        >
          {plan.teacherNote}
        </TextSection>
      ) : null}
    </div>
  );
}

function TextSection({
  icon: Icon,
  title,
  tone,
  flat,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  tone?: "private";
  flat?: boolean;
  children: string;
}) {
  return (
    <section
      className={cn(
        !flat && [card, "p-4"],
        tone === "private" && "border-dashed bg-muted/30 dark:bg-muted/10",
      )}
    >
      <h3
        className={cn(
          "flex items-center gap-2 text-sm font-semibold",
          flat ? "mb-1" : "mb-2",
        )}
      >
        <Icon aria-hidden className="size-4 text-muted-foreground" />
        {title}
      </h3>
      <p className="text-sm break-words whitespace-pre-line">{children}</p>
    </section>
  );
}
