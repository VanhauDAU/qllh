"use client";
import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Clock, Plus, Trash2 } from "lucide-react";
import {
  LESSON_PLAN_LIMITS as L,
  lessonPlanMinutes,
  type LessonPlanStep,
} from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";

/**
 * Tiến trình buổi: tối đa 20 bước (tên, số phút, ghi chú). Thêm/xóa/đổi thứ
 * tự; tổng số phút so với thời lượng buổi. Mỗi thay đổi gọi `onChange` với cả
 * danh sách (tự lưu ở nơi dùng).
 */
export function PlanStepsEditor({
  steps,
  onChange,
  disabled,
  lessonMinutes,
}: {
  steps: readonly LessonPlanStep[];
  onChange: (steps: LessonPlanStep[]) => void;
  disabled: boolean;
  lessonMinutes: number;
}) {
  const t = useTranslations();
  const baseId = useId();
  const counter = useRef(0);
  const newKey = () => `k${counter.current++}`;
  // Khóa ổn định cho từng bước (đổi thứ tự không làm mất focus/nội dung).
  const [keys, setKeys] = useState(() => steps.map(() => newKey()));
  const list = keys.length === steps.length ? keys : steps.map(() => newKey());
  const total = lessonPlanMinutes(steps);
  const over = lessonMinutes > 0 && total > lessonMinutes;

  const commit = (next: LessonPlanStep[], nextKeys: string[]) => {
    setKeys(nextKeys);
    onChange(next);
  };
  const patch = (index: number, value: Partial<LessonPlanStep>) =>
    commit(
      steps.map((step, i) => (i === index ? { ...step, ...value } : step)),
      list,
    );
  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= steps.length) return;
    const next = [...steps];
    const nextKeys = [...list];
    [next[index], next[target]] = [next[target]!, next[index]!];
    [nextKeys[index], nextKeys[target]] = [nextKeys[target]!, nextKeys[index]!];
    commit(next, nextKeys);
  };
  const remove = (index: number) =>
    commit(
      steps.filter((_, i) => i !== index),
      list.filter((_, i) => i !== index),
    );
  const add = () => {
    commit(
      [...steps, { title: "", minutes: 0, note: "" }],
      [...list, newKey()],
    );
    // Focus ô tên của bước vừa thêm sau khi vẽ lại.
    requestAnimationFrame(() =>
      document
        .getElementById(`${baseId}-title-${steps.length}`)
        ?.focus({ preventScroll: false }),
    );
  };

  return (
    <div className="grid gap-2">
      {steps.length ? (
        <ol className="grid gap-2">
          {steps.map((step, index) => (
            <li
              key={list[index]}
              className="grid gap-2 rounded-lg border bg-background p-2.5"
            >
              {/* Dòng 1: số thứ tự · tên bước (rộng nhất) · số phút. */}
              <div className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums"
                >
                  {index + 1}
                </span>
                <label htmlFor={`${baseId}-title-${index}`} className="sr-only">
                  {t("m04ProgramStepTitleLabel", { index: index + 1 })}
                </label>
                <Input
                  id={`${baseId}-title-${index}`}
                  value={step.title}
                  maxLength={L.stepTitleMax}
                  disabled={disabled}
                  placeholder={t("m04ProgramStepTitlePlaceholder")}
                  className="min-h-10 min-w-0 flex-1 font-medium"
                  onChange={(event) =>
                    patch(index, { title: event.target.value })
                  }
                />
                <label className="relative flex shrink-0 items-center gap-1.5">
                  <span className="sr-only">
                    {t("m04ProgramStepMinutesLabel", { index: index + 1 })}
                  </span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={L.stepMinutesMax}
                    step={5}
                    value={step.minutes || ""}
                    disabled={disabled}
                    placeholder="0"
                    className="min-h-10 w-16 text-right tabular-nums"
                    onChange={(event) => {
                      const raw = Math.round(Number(event.target.value) || 0);
                      patch(index, {
                        minutes: Math.min(L.stepMinutesMax, Math.max(0, raw)),
                      });
                    }}
                  />
                  <span aria-hidden className="text-xs text-muted-foreground">
                    {t("m04ProgramMinuteUnit")}
                  </span>
                </label>
              </div>
              {/* Dòng 2: ghi chú (cả chiều ngang) · thao tác. */}
              <div className="flex items-start gap-2 sm:pl-9">
                <label htmlFor={`${baseId}-note-${index}`} className="sr-only">
                  {t("m04ProgramStepNoteLabel", { index: index + 1 })}
                </label>
                <Textarea
                  id={`${baseId}-note-${index}`}
                  value={step.note}
                  rows={1}
                  maxLength={L.stepNoteMax}
                  disabled={disabled}
                  placeholder={t("m04ProgramStepNotePlaceholder")}
                  className="min-h-10 min-w-0 flex-1 text-sm"
                  onChange={(event) =>
                    patch(index, { note: event.target.value })
                  }
                />
                <div className="flex shrink-0 items-center">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10"
                    disabled={disabled || index === 0}
                    aria-label={t("m04ProgramStepUp", { index: index + 1 })}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10"
                    disabled={disabled || index === steps.length - 1}
                    aria-label={t("m04ProgramStepDown", { index: index + 1 })}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 text-muted-foreground hover:text-destructive"
                    disabled={disabled}
                    aria-label={t("m04ProgramStepRemove", { index: index + 1 })}
                    onClick={() => remove(index)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">
          {t("m04ProgramStepsEmpty")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!disabled ? (
          <Button
            variant="outline"
            className="min-h-10"
            disabled={steps.length >= L.stepsMax}
            onClick={add}
          >
            <Plus aria-hidden />
            {steps.length >= L.stepsMax
              ? t("m04ProgramStepsFull", { max: L.stepsMax })
              : t("m04ProgramAddStep")}
          </Button>
        ) : (
          <span />
        )}
        {total ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 text-xs tabular-nums",
              over
                ? "text-amber-700 dark:text-amber-300"
                : "text-muted-foreground",
            )}
          >
            <Clock aria-hidden className="size-3.5" />
            {lessonMinutes
              ? t("m04ProgramMinutesOf", { total, lesson: lessonMinutes })
              : t("m04ProgramMinutesTotal", { count: total })}
          </span>
        ) : null}
      </div>
    </div>
  );
}
