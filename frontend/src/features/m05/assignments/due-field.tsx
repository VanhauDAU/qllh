"use client";

import { useId } from "react";
import { useNow, useTranslations } from "next-intl";
import { addLocalDays, instantToLocal, localToInstants } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { cn } from "@qllh/ui/lib/utils";

const END_OF_DAY = "23:59";

/** Giờ địa phương của lớp → ISO; giờ rơi vào khoảng đổi giờ mùa thì lấy mốc kế. */
function toInstant(date: string, time: string, timeZone: string) {
  try {
    return localToInstants(date, time, timeZone)[0]?.toISOString() ?? null;
  } catch {
    return null;
  }
}

/**
 * Chọn một thời điểm theo múi giờ của lớp: lựa chọn nhanh cho việc hay làm, ô
 * ngày và giờ cho việc còn lại. `clearLabel` có giá trị thì cho phép bỏ trống
 * (ví dụ "Không giới hạn thời gian").
 */
export function DueField({
  value,
  onChange,
  timeZone,
  label,
  hideLabel = false,
  clearLabel,
  hint,
  presets = true,
  defaultTime = END_OF_DAY,
  disabled = false,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  timeZone: string;
  label: string;
  /** Khi tiêu đề khung bên ngoài đã nói rõ. */
  hideLabel?: boolean;
  clearLabel?: string;
  hint?: React.ReactNode;
  presets?: boolean;
  /** Giờ điền sẵn khi mới chọn ngày. */
  defaultTime?: string;
  disabled?: boolean;
}) {
  const t = useTranslations();
  const id = useId();
  const today = instantToLocal(useNow(), timeZone).date;
  const local = value ? instantToLocal(new Date(value), timeZone) : null;
  const set = (date: string, time: string) => {
    if (!date) return;
    const next = toInstant(date, time || defaultTime, timeZone);
    if (next) onChange(next);
  };
  const quick = [
    { days: 1, label: t("m05AssignmentsDueTomorrow") },
    { days: 3, label: t("m05AssignmentsDueDays", { count: 3 }) },
    { days: 7, label: t("m05AssignmentsDueWeek") },
  ];
  const chip = (active: boolean) =>
    cn(
      "min-h-9 rounded-full px-3",
      active && "border-primary bg-primary/10 text-primary hover:bg-primary/15",
    );
  return (
    <fieldset className="grid min-w-0 gap-2" disabled={disabled}>
      <legend className={hideLabel ? "sr-only" : "mb-1.5 text-sm font-medium"}>
        {label}
      </legend>
      {presets || clearLabel ? (
        <div className="flex flex-wrap gap-1.5">
          {clearLabel ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={value === null}
              className={chip(value === null)}
              onClick={() => onChange(null)}
            >
              {clearLabel}
            </Button>
          ) : null}
          {presets
            ? quick.map((item) => {
                const date = addLocalDays(today, item.days);
                const active =
                  local?.date === date && local.time === END_OF_DAY;
                return (
                  <Button
                    key={item.days}
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-pressed={active}
                    className={chip(active)}
                    onClick={() => set(date, END_OF_DAY)}
                  >
                    {item.label}
                  </Button>
                );
              })
            : null}
        </div>
      ) : null}
      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
        <Input
          type="date"
          id={`${id}-date`}
          aria-label={t("m05AssignmentsDate")}
          min={today}
          value={local?.date ?? ""}
          className="min-h-11"
          onChange={(event) => set(event.target.value, local?.time ?? "")}
        />
        <Input
          type="time"
          aria-label={t("m05AssignmentsTime")}
          value={local?.time ?? ""}
          disabled={!local}
          className="min-h-11"
          onChange={(event) => local && set(local.date, event.target.value)}
        />
      </div>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </fieldset>
  );
}
