"use client";
import { useId, useState } from "react";
import { Input } from "@qllh/ui/components/input";
import { useQuizLabels } from "./labels";

const fieldLabel = "grid min-w-0 gap-1.5 text-sm font-medium";

export function PointsField({
  value,
  onChange,
  context,
}: {
  value: number;
  onChange: (value: number) => void;
  context?: string;
}) {
  const t = useQuizLabels();
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const valid = (text: string) =>
    /^\d+(?:[.,]\d{1,2})?$/u.test(text) &&
    Number(text.replace(",", ".")) <= 1000;
  const invalid = draft !== null && draft.trim() !== "" && !valid(draft);
  return (
    <label className={fieldLabel}>
      {t.points}
      <Input
        inputMode="decimal"
        className="w-full tabular-nums"
        value={draft ?? String(value / 100)}
        aria-label={context ? `${t.points} · ${context}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? id : undefined}
        onBlur={() => setDraft(null)}
        onChange={(event) => {
          const input = event.target.value;
          setDraft(input);
          if (valid(input))
            onChange(Math.round(Number(input.replace(",", ".")) * 100));
        }}
      />
      {invalid && (
        <span id={id} className="text-xs text-destructive">
          {t.invalidPoints}
        </span>
      )}
    </label>
  );
}
