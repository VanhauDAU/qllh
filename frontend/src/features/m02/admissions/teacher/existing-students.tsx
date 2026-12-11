"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, RotateCw, Search, Users } from "lucide-react";
import { M02_LIMITS, toSearchText } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";

export type ExistingStudent = {
  id: string;
  code: string;
  name: string;
  email: string;
};

const MAX = M02_LIMITS.bulkInviteMax;

/**
 * Tải học viên có sẵn của workspace chưa ở trong lớp `classId`. Cache theo
 * lớp: mở lại hộp thoại mời hiện danh sách ngay rồi làm mới ngầm.
 * `students = null` khi đang tải hoặc lỗi; `error` là mã lỗi API khi chưa có
 * dữ liệu nào để hiện. Lỗi tải KHÔNG được coi là danh sách rỗng, để không
 * đẩy giáo viên sang tạo tài khoản trùng cho người đã có.
 */
export function useExistingStudents(classId: string, enabled: boolean) {
  const query = useApiQuery<ExistingStudent[]>(
    classId ? `/api/m02/classes/${encodeURIComponent(classId)}/members` : null,
    { enabled },
  );
  const students = query.data ?? null;
  return {
    students,
    error: students === null && query.isError ? query.error.code : null,
    retry: () => void query.refetch(),
    retrying: query.isFetching,
  };
}

export type ExistingStudentsState = ReturnType<typeof useExistingStudents>;

/**
 * Danh sách chọn học viên đã có (tìm theo tên, mã, email). Chọn tối đa 20 người
 * mỗi lần, giống giới hạn của lời mời hàng loạt.
 */
export function ExistingStudentPicker({
  state: { students, error, retry, retrying },
  selected,
  onChange,
}: {
  state: ExistingStudentsState;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const needle = toSearchText(query.trim());
    if (!students || !needle) return students ?? [];
    return students.filter((row) =>
      toSearchText(`${row.name} ${row.code} ${row.email}`).includes(needle),
    );
  }, [students, query]);
  const chosen = new Set(selected);
  const toggle = (id: string) =>
    onChange(
      chosen.has(id)
        ? selected.filter((value) => value !== id)
        : selected.length < MAX
          ? [...selected, id]
          : selected,
    );

  if (error)
    return (
      <div
        role="alert"
        className="grid justify-items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-6 text-center"
      >
        <AlertTriangle aria-hidden className="size-6 text-destructive" />
        <p className="text-sm font-medium">{errorText(error)}</p>
        <p className="max-w-sm text-xs text-muted-foreground">
          {t("m02AdmissionsExistingLoadError")}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={retrying}
          onClick={retry}
        >
          <RotateCw aria-hidden className={retrying ? "animate-spin" : ""} />
          {t("retry")}
        </Button>
      </div>
    );
  if (students === null)
    return (
      <div className="grid gap-2" role="status" aria-busy>
        <span className="sr-only">{t("m02ClassroomsLoading")}</span>
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-12 rounded-xl" />
        ))}
      </div>
    );
  if (!students.length)
    return (
      <div className="grid justify-items-center gap-1 rounded-xl border border-dashed px-4 py-6 text-center">
        <Users aria-hidden className="size-6 text-muted-foreground" />
        <p className="text-sm font-medium">
          {t("m02AdmissionsNoExistingStudents")}
        </p>
        <p className="max-w-sm text-xs text-muted-foreground">
          {t("m02AdmissionsNoExistingStudentsHint")}
        </p>
      </div>
    );
  return (
    <div className="grid gap-2">
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          className="pl-9"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("m02AdmissionsSearchStudents")}
          aria-label={t("m02AdmissionsSearchStudents")}
        />
      </div>
      <ul className="grid max-h-64 gap-1 overflow-y-auto rounded-xl border p-1">
        {visible.length ? (
          visible.map((row) => {
            const checked = chosen.has(row.id);
            return (
              <li key={row.id}>
                <label
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted/60 ${checked ? "bg-primary/5" : ""}`}
                >
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={checked}
                    disabled={!checked && selected.length >= MAX}
                    onChange={() => toggle(row.id)}
                  />
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate font-medium">
                      {row.name || row.email}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <span className="font-mono">{row.code}</span> ·{" "}
                      {row.email}
                    </span>
                  </span>
                </label>
              </li>
            );
          })
        ) : (
          <li className="px-3 py-4 text-center text-sm text-muted-foreground">
            {t("m02AdmissionsNoMatch")}
          </li>
        )}
      </ul>
    </div>
  );
}
