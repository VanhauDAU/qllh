"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import type { MemberView } from "../types";

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

/** Chọn học viên: tìm theo tên hoặc mã, chọn hết, đếm số đã chọn. */
export function MemberChecklist({
  members,
  selected,
  onChange,
  label,
}: {
  members: readonly MemberView[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  label: string;
}) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const needle = fold(query.trim());
  const shown = members.filter((member) =>
    fold(`${member.name} ${member.studentCode ?? ""}`).includes(needle),
  );
  const chosen = new Set(selected);
  // Người đang tạm nghỉ vẫn bỏ chọn được, nhưng không chọn thêm được.
  const available = members.filter((member) => member.status === "ACTIVE");
  const all =
    available.length > 0 &&
    available.every((member) => chosen.has(member.membershipId));
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums">
          {t("m05AssignmentsSelectedCount", {
            count: members.filter((member) => chosen.has(member.membershipId))
              .length,
            total: available.length,
          })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-9"
          onClick={() =>
            onChange(all ? [] : available.map((member) => member.membershipId))
          }
        >
          {all ? t("m05AssignmentsSelectNone") : t("m05AssignmentsSelectAll")}
        </Button>
      </div>
      {members.length > 8 ? (
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            aria-label={t("m05AssignmentsSearchStudent")}
            placeholder={t("m05AssignmentsSearchStudent")}
            className="pl-8"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
        </div>
      ) : null}
      <ul
        aria-label={label}
        className="max-h-72 divide-y overflow-y-auto overscroll-contain rounded-lg border"
      >
        {shown.map((member) => {
          const checked = chosen.has(member.membershipId);
          const paused = member.status !== "ACTIVE";
          return (
            <li key={member.membershipId}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 text-sm hover:bg-muted/50 has-disabled:cursor-default has-disabled:opacity-60">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={checked}
                  disabled={paused && !checked}
                  onChange={() =>
                    onChange(
                      checked
                        ? selected.filter((id) => id !== member.membershipId)
                        : [...selected, member.membershipId],
                    )
                  }
                />
                <span className="min-w-0 flex-1 break-words">
                  {member.name}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {paused ? t("m05AssignmentsPaused") : member.studentCode}
                </span>
              </label>
            </li>
          );
        })}
        {shown.length ? null : (
          <li className="px-3 py-4 text-center text-sm text-muted-foreground">
            {t("m05AssignmentsNoStudentMatch")}
          </li>
        )}
      </ul>
    </div>
  );
}
