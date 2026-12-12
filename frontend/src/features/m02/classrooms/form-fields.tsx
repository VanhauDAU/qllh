"use client";

import { useId, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Link2 } from "lucide-react";
import { Input } from "@qllh/ui/components/input";
import { cn } from "@qllh/ui/lib/utils";
import {
  WEEKDAY_ORDER,
  caretAfterDigits,
  formatMoney,
  moneyDigits,
  normalizeUrl,
  urlHost,
  type FieldError,
} from "./form-logic";

type ControlProps = {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
};

/**
 * Nhãn + ô nhập + gợi ý/lỗi. Lỗi hiện ngay khi người dùng đã chạm vào ô
 * (hoặc khi bấm Lưu), gắn `aria-invalid` và `aria-describedby` cho trình đọc màn hình.
 */
export function FormField({
  label,
  hint,
  error,
  show = true,
  counter,
  className,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: FieldError | null;
  show?: boolean;
  counter?: { value: number; max: number };
  className?: string;
  children: (props: ControlProps, labelId: string) => React.ReactNode;
}) {
  const t = useTranslations();
  const id = useId();
  const visible = show && error ? error : null;
  const describedBy = visible ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {counter && (
          <span
            className={cn(
              "text-xs text-muted-foreground tabular-nums",
              counter.value > counter.max && "font-medium text-destructive",
            )}
          >
            {t("m02ClassroomsCharCount", counter)}
          </span>
        )}
      </div>
      {children(
        {
          id,
          ...(visible ? { "aria-invalid": true as const } : {}),
          ...(describedBy ? { "aria-describedby": describedBy } : {}),
        },
        `${id}-label`,
      )}
      {visible ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {t(visible.key, visible.values)}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Ô tiền VND: tự chèn dấu phân cách hàng nghìn khi gõ, giá trị trả ra là chuỗi chữ số. */
export function MoneyInput({
  value,
  onChange,
  suffix = "₫",
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (digits: string) => void;
  /** Đơn vị hiện cuối ô, ví dụ "₫/buổi". */
  suffix?: string;
}) {
  const locale = useLocale();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="relative">
      <Input
        {...props}
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={formatMoney(value, locale)}
        onChange={(event) => {
          const input = event.target;
          const caret = input.selectionStart ?? input.value.length;
          const digitsBefore = moneyDigits(input.value.slice(0, caret)).length;
          const next = moneyDigits(input.value);
          onChange(next);
          const formatted = formatMoney(next, locale);
          requestAnimationFrame(() => {
            if (document.activeElement !== ref.current) return;
            const position = caretAfterDigits(formatted, digitsBefore);
            ref.current?.setSelectionRange(position, position);
          });
        }}
        style={{ paddingRight: `${suffix.length * 0.5 + 1.5}rem` }}
        className={cn("text-right tabular-nums", className)}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm whitespace-nowrap text-muted-foreground"
      >
        {suffix}
      </span>
    </div>
  );
}

/** Ô link: tự thêm https:// khi rời ô, hiện tên miền khi link hợp lệ. */
export function UrlInput({
  value,
  onChange,
  valid,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (value: string) => void;
  valid: boolean;
}) {
  const t = useTranslations();
  const host = valid && value ? urlHost(value) : null;
  return (
    <div className="grid gap-1">
      <div className="relative">
        <Link2
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          {...props}
          type="url"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="https://meet.google.com/…"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={(event) => {
            const normalized = normalizeUrl(event.target.value);
            if (normalized !== event.target.value) onChange(normalized);
          }}
          onPaste={(event) => {
            const text = event.clipboardData.getData("text");
            if (!value && text) {
              event.preventDefault();
              onChange(normalizeUrl(text));
            }
          }}
          className={cn("pl-8", className)}
        />
      </div>
      {host && (
        <p className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 aria-hidden className="size-3.5" />
          {t("m02ClassroomsUrlHost", { host })}
        </p>
      )}
    </div>
  );
}

/** Ô số nguyên ngắn kèm đơn vị phía sau (buổi, ngày, %). Giá trị là chuỗi chữ số. */
export function NumberInput({
  value,
  onChange,
  suffix,
  maxLength = 3,
  className,
  ...props
}: Omit<
  React.ComponentProps<"input">,
  "value" | "onChange" | "type" | "maxLength"
> & {
  value: string;
  onChange: (digits: string) => void;
  suffix?: string;
  maxLength?: number;
}) {
  return (
    <div className={cn("relative", className)}>
      <Input
        {...props}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={maxLength}
        value={value}
        onChange={(event) =>
          onChange(event.target.value.replace(/\D/g, "").slice(0, maxLength))
        }
        style={
          suffix
            ? { paddingRight: `${suffix.length * 0.5 + 1.25}rem` }
            : undefined
        }
        className="tabular-nums"
      />
      {suffix && (
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm whitespace-nowrap text-muted-foreground"
        >
          {suffix}
        </span>
      )}
    </div>
  );
}

/** Nhóm lựa chọn dạng thẻ (tiêu đề + mô tả), một lựa chọn. */
export function ChoiceCards<T extends string>({
  value,
  onChange,
  options,
  labelledBy,
  columns = 2,
  id,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string; hint?: string }[];
  labelledBy?: string;
  columns?: 1 | 2 | 3;
  id?: string;
}) {
  return (
    <div
      id={id}
      role="radiogroup"
      aria-labelledby={labelledBy}
      className={cn(
        "grid gap-2",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "sm:grid-cols-3",
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex min-h-11 items-start gap-2.5 rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              selected
                ? "border-primary bg-primary/5 ring-1 ring-primary"
                : "hover:bg-muted/60",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                selected ? "border-primary" : "border-muted-foreground/40",
              )}
            >
              {selected && <span className="size-2 rounded-full bg-primary" />}
            </span>
            <span className="grid gap-0.5">
              <span className="text-sm font-medium">{option.label}</span>
              {option.hint && (
                <span className="text-xs text-muted-foreground">
                  {option.hint}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Công tắc bật/tắt có nhãn. */
export function SwitchField({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-10 shrink-0 items-center rounded-full border-2 border-transparent transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          checked ? "bg-primary" : "bg-input dark:bg-input/80",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "size-5 rounded-full bg-background shadow-sm transition-transform",
            checked ? "translate-x-4" : "translate-x-0",
          )}
        />
      </button>
      <span className="grid gap-0.5">
        <label htmlFor={id} className="cursor-pointer text-sm font-medium">
          {label}
        </label>
        {hint && (
          <span id={`${id}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
    </div>
  );
}

/** Chọn các thứ học trong tuần (Thứ hai → Chủ nhật), nhãn lấy theo ngôn ngữ. */
export function WeekdayPicker({
  labelledBy,
  value,
  onChange,
  order = WEEKDAY_ORDER,
  ...props
}: ControlProps & {
  labelledBy: string;
  value: number[];
  onChange: (value: number[]) => void;
  /** Thứ tự hiện các thứ (mặc định Thứ hai → Chủ nhật). */
  order?: readonly number[];
}) {
  const locale = useLocale();
  const short = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  });
  const long = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    timeZone: "UTC",
  });
  // 2026-12-13 là Chủ nhật: cộng thêm `day` ngày ra đúng thứ.
  const sample = (day: number) => new Date(Date.UTC(2026, 11, 13 + day));
  return (
    <div
      role="group"
      id={props.id}
      aria-labelledby={labelledBy}
      aria-describedby={props["aria-describedby"]}
      aria-invalid={props["aria-invalid"]}
      className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap"
    >
      {order.map((day) => {
        const checked = value.includes(day);
        return (
          <button
            key={day}
            type="button"
            aria-pressed={checked}
            aria-label={long.format(sample(day))}
            onClick={() =>
              onChange(
                checked
                  ? value.filter((item) => item !== day)
                  : [...value, day].sort(),
              )
            }
            className={cn(
              "min-h-11 min-w-0 rounded-lg border px-1 text-xs sm:min-w-11 sm:px-2 font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              checked
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground dark:bg-input/30",
              props["aria-invalid"] && !checked && "border-destructive/60",
            )}
          >
            {short.format(sample(day))}
          </button>
        );
      })}
    </div>
  );
}
