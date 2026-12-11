"use client";
import { useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import { GitCompareArrows } from "lucide-react";
import type { FeePolicy } from "@qllh/domain/client";
import { cn } from "@qllh/ui/lib/utils";
import { useFeeText } from "@/features/m02/admissions/admission-badge";
import { feePolicyFromDraft } from "@/features/m02/tuition/draft";
import { policyRows } from "@/features/m02/tuition/summary";
import { scheduleLines, scheduleViewFromDraft } from "../schedule-fields";
import {
  CONFLICT_GROUPS,
  type ConflictChoices,
  type ConflictGroup,
  type SettingsDraft,
} from "./settings-draft";

/**
 * Các mục cài đặt lớp bị sửa ở hai nơi (AUD3-04): cho thấy giá trị lúc bắt đầu
 * sửa, giá trị đang lưu và giá trị đang soạn; giáo viên chọn từng mục trước khi
 * lưu. Không mục nào bị ghi đè âm thầm.
 */
export function SettingsConflicts({
  groups,
  base,
  latest,
  mine,
  choices,
  courses,
  onChoose,
}: {
  groups: readonly ConflictGroup[];
  base: SettingsDraft;
  latest: SettingsDraft;
  mine: SettingsDraft;
  choices: ConflictChoices;
  courses: readonly { id: string; name: string }[];
  onChoose: (group: ConflictGroup, choice: "mine" | "server") => void;
}) {
  const t = useTranslations();
  const id = useId();
  const left = groups.filter((group) => !choices[group]).length;
  return (
    <section
      role="alert"
      id="class-settings-conflicts"
      tabIndex={-1}
      className="grid scroll-mt-24 gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950 outline-none sm:p-4 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
    >
      <div className="flex items-start gap-2">
        <GitCompareArrows aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">
            {t("m02ClassroomsConflictTitle", { count: groups.length })}
          </h2>
          <p className="text-xs opacity-90">
            {left
              ? t("m02ClassroomsConflictHint", { count: left })
              : t("m02ClassroomsConflictReady")}
          </p>
        </div>
      </div>
      {groups.map((group) => (
        <fieldset
          key={group}
          className="grid min-w-0 gap-2 rounded-xl border border-amber-200 bg-card p-3 text-card-foreground dark:border-border"
        >
          <legend className="sr-only">{t(CONFLICT_GROUPS[group].label)}</legend>
          <p aria-hidden className="text-sm font-semibold">
            {t(CONFLICT_GROUPS[group].label)}
          </p>
          <div className="text-xs text-muted-foreground">
            <span className="font-medium">
              {t("m02ClassroomsConflictBase")}
            </span>{" "}
            <GroupValue group={group} draft={base} courses={courses} inline />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["server", "m02ClassroomsConflictServer", latest],
                ["mine", "m02ClassroomsConflictMine", mine],
              ] as const
            ).map(([choice, label, draft]) => {
              const checked = choices[group] === choice;
              return (
                <label
                  key={choice}
                  className={cn(
                    "flex min-h-11 min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    checked
                      ? "border-primary bg-primary/5"
                      : "hover:bg-muted/60",
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-${group}`}
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    checked={checked}
                    onChange={() => onChoose(group, choice)}
                  />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      {t(label)}
                    </span>
                    <GroupValue group={group} draft={draft} courses={courses} />
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </section>
  );
}

function GroupValue({
  group,
  draft,
  courses,
  inline = false,
}: {
  group: ConflictGroup;
  draft: SettingsDraft;
  courses: readonly { id: string; name: string }[];
  inline?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const feeText = useFeeText();
  const lines = ((): string[] => {
    switch (group) {
      case "course":
        return [
          courses.find((course) => course.id === draft.courseId)?.name ?? "",
        ];
      case "mode":
        return draft.mode === "ONLINE"
          ? [t("m02ClassroomsOnline"), draft.meetingUrl]
          : [t("m02ClassroomsInPerson"), draft.location];
      case "schedule":
        return scheduleLines(t, locale, scheduleViewFromDraft(draft)).map(
          (line) => line.text,
        );
      case "tuition":
        return [
          feeText(draft.baseFee || "0", draft.feeUnit),
          // Bản đang soạn có thể còn ô trống; chỉ dùng để mô tả bằng lời.
          ...policyRows(
            t,
            feePolicyFromDraft(draft.feeUnit, draft.feePolicy) as FeePolicy,
          )
            .slice(1)
            .map((row) => `${row.label}: ${row.value}`),
        ];
      default:
        return [draft[group]];
    }
  })().filter((line) => line.trim());
  const texts = lines.length ? lines : [t("m02ClassroomsConflictEmpty")];
  if (inline) return <span className="break-words">{texts.join(" · ")}</span>;
  return texts.map((line, index) => (
    <span
      key={index}
      className={cn(
        "line-clamp-4 text-sm break-words whitespace-pre-line",
        index > 0 && "text-muted-foreground",
      )}
    >
      {line}
    </span>
  ));
}
