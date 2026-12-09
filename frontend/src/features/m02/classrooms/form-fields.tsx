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
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (digits: string) => void;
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
        className={cn("pr-9 text-right tabular-nums", className)}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
      >
        ₫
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

/** Chọn các thứ học trong tuần (Thứ hai → Chủ nhật), nhãn lấy theo ngôn ngữ. */
export function WeekdayPicker({
  labelledBy,
  value,
  onChange,
  ...props
}: ControlProps & {
  labelledBy: string;
  value: number[];
  onChange: (value: number[]) => void;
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
      className="flex flex-wrap gap-1.5"
    >
      {WEEKDAY_ORDER.map((day) => {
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
              "min-h-11 min-w-11 rounded-lg border px-2 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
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
