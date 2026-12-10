"use client";

import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search, UserPlus, Users, X } from "lucide-react";
import {
  M02_LIMITS,
  toSearchText,
  type FeeChoice,
  type FeePolicy,
} from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import type { ExistingStudent } from "@/features/m02/admissions/teacher/existing-students";
import { FeeChoicePicker, hasFeeChoice } from "@/features/m02/tuition/fee-choice";

export type PickedStudent = { student: ExistingStudent; choice: FeeChoice | null };

const MAX = M02_LIMITS.bulkInviteMax;
const RESULTS = 8;

/**
 * Bước Học viên: tìm học viên có sẵn của workspace (ô tìm có danh sách gợi ý),
 * mỗi người được chọn kèm cách đóng học phí riêng (Q15). Ghi danh khi mở lớp.
 */
export function StudentsStep({
  students,
  picked,
  onChange,
  capacity,
  policy,
  baseFee,
  onEditCapacity,
}: {
  students: ExistingStudent[] | null;
  picked: PickedStudent[];
  onChange: (picked: PickedStudent[]) => void;
  capacity: number;
  policy: FeePolicy;
  baseFee: string;
  onEditCapacity: () => void;
}) {
  const t = useTranslations();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = useMemo(
    () => new Set(picked.map((row) => row.student.id)),
    [picked],
  );
  const limit = Math.min(MAX, capacity || MAX);
  const full = picked.length >= limit;
  const results = useMemo(() => {
    const needle = toSearchText(query.trim());
    return (students ?? [])
      .filter((row) => !chosen.has(row.id))
      .filter(
        (row) =>
          !needle ||
          toSearchText(`${row.name} ${row.code} ${row.email}`).includes(needle),
      )
      .slice(0, RESULTS);
  }, [students, query, chosen]);
  const withChoice = hasFeeChoice(policy);

  function add(student: ExistingStudent) {
    if (full) return;
    onChange([...picked, { student, choice: null }]);
    setQuery("");
    setActive(0);
  }

  return (
    <div className="grid gap-4">
      <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        {t("m02ClassroomsStudentsCapacityLine", { capacity })}
        <button
          type="button"
          className="font-medium text-primary underline-offset-2 hover:underline"
          onClick={onEditCapacity}
        >
          {t("m02ClassroomsReviewEdit")}
        </button>
      </p>

      <section className="grid gap-2">
        <h3 className="text-sm font-medium">
          {t("m02ClassroomsStudentsAddNow")}
        </h3>
        {picked.length === 0 ? (
          <div className="grid justify-items-center gap-1 rounded-xl border border-dashed px-4 py-6 text-center">
            <Users aria-hidden className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {students && students.length === 0
                ? t("m02AdmissionsNoExistingStudentsHint")
                : t("m02ClassroomsStudentsNonePicked")}
            </p>
          </div>
        ) : (
          <ul className="grid gap-2">
            {picked.map((row, index) => (
              <li
                key={row.student.id}
                className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_16rem_auto] sm:items-center"
              >
                <span className="grid min-w-0">
                  <span className="truncate text-sm font-medium">
                    {row.student.name || row.student.email}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <span className="font-mono">{row.student.code}</span> ·{" "}
                    {row.student.email}
                  </span>
                </span>
                {withChoice ? (
                  <FeeChoicePicker
                    className="w-full"
                    label={t("m02TuitionChoiceFor", {
                      name: row.student.name || row.student.email,
                    })}
                    policy={policy}
                    baseFee={baseFee || "0"}
                    value={row.choice}
                    onChange={(choice) =>
                      onChange(
                        picked.map((item, at) =>
                          at === index ? { ...item, choice } : item,
                        ),
                      )
                    }
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {t(`m02TuitionUnit_${policy.unit}`)}
                  </span>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 justify-self-end"
                  aria-label={t("m02ClassroomsStudentsRemove", {
                    name: row.student.name || row.student.email,
                  })}
                  onClick={() =>
                    onChange(picked.filter((_, at) => at !== index))
                  }
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          <UserPlus aria-hidden className="size-4" />
          {t("m02ClassroomsStudentsAddOther")}
        </h3>
        {students === null ? (
          <Skeleton className="h-10 rounded-lg" />
        ) : (
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              role="combobox"
              aria-expanded={open && results.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={
                open && results[active] ? `${listId}-${active}` : undefined
              }
              aria-label={t("m02ClassroomsStudentsSearch")}
              placeholder={t("m02ClassroomsStudentsSearch")}
              className="pl-9"
              disabled={full || students.length === 0}
              value={query}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 120)}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
                setOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActive((value) =>
                    Math.min(value + 1, results.length - 1),
                  );
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((value) => Math.max(value - 1, 0));
                } else if (event.key === "Enter" && open && results[active]) {
                  event.preventDefault();
                  add(results[active]);
                } else if (event.key === "Escape") setOpen(false);
              }}
            />
            {open && results.length > 0 && (
              <ul
                id={listId}
                role="listbox"
                className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border bg-popover p-1 shadow-md"
              >
                {results.map((row, index) => (
                  <li
                    key={row.id}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      add(row);
                    }}
                    onMouseEnter={() => setActive(index)}
                    className={cn(
                      "grid cursor-pointer rounded-lg px-3 py-2 text-sm",
                      index === active && "bg-muted",
                    )}
                  >
                    <span className="truncate font-medium">
                      {row.name || row.email}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <span className="font-mono">{row.code}</span> ·{" "}
                      {row.email}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p
          aria-live="polite"
          className={cn(
            "text-xs",
            full ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground",
          )}
        >
          {full
            ? t("m02ClassroomsStudentsLimitReached", { max: limit })
            : t("m02ClassroomsStudentsSelected", {
                count: picked.length,
                max: limit,
              })}
        </p>
      </section>
    </div>
  );
}
