"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { useLessonTime } from "./schedule-parts";

export type Holiday = {
  id: string;
  date: string;
  name: string;
  scope: "SYSTEM" | "WORKSPACE";
};

/**
 * Danh sách ngày nghỉ theo năm + form thêm (Q08). Giáo viên dùng
 * `/api/m03/holidays` (ngày nghỉ hệ thống chỉ xem); Admin dùng
 * `/api/m03/admin/holidays` (chỉ ngày nghỉ hệ thống, xóa được).
 */
export function HolidaysEditor({
  endpoint,
  onChanged,
  listClassName = "max-h-64",
}: {
  endpoint: "/api/m03/holidays" | "/api/m03/admin/holidays";
  onChanged?: () => void;
  listClassName?: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useLessonTime();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const admin = endpoint === "/api/m03/admin/holidays";

  // Cache theo năm (dùng chung với cảnh báo ngày nghỉ trong hộp thoại buổi
  // học); đổi năm giữ danh sách cũ trong lúc tải năm mới.
  const query = useApiQuery<Holiday[]>(`${endpoint}?year=${year}`, {
    keepPrevious: true,
  });
  const rows = query.data ?? null;
  const failed = query.error?.code;
  useEffect(() => {
    if (failed) toast.error(errorText(failed));
    // Chỉ báo một lần mỗi lỗi; errorText đổi theo locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed]);
  const load = () => query.refetch();

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const result = await apiRequest(endpoint, {
      body: { date, name: name.trim() },
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    setDate("");
    setName("");
    toast.success(t("m03ScheduleHolidayAdded"));
    // Thêm ngày ở năm khác thì chuyển sang năm đó để thấy ngay.
    const addedYear = Number(date.slice(0, 4));
    if (addedYear && addedYear !== year) setYear(addedYear);
    else void load();
    onChanged?.();
  }

  async function remove(holiday: Holiday) {
    const result = await apiRequest(`${endpoint}/${holiday.id}`, {
      method: "DELETE",
      body: {},
    });
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("actionDone"));
    void load();
    onChanged?.();
  }

  const years = useMemo(() => {
    const now = new Date().getFullYear();
    const list = [now - 1, now, now + 1, now + 2];
    return list.includes(year) ? list : [...list, year].sort();
  }, [year]);

  return (
    <div className="grid gap-3">
      <NativeSelect
        size="sm"
        aria-label={t("m03ScheduleYear")}
        value={String(year)}
        onChange={(event) => setYear(Number(event.target.value))}
      >
        {years.map((value) => (
          <NativeSelectOption key={value} value={String(value)}>
            {value}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <ul
        className={`${listClassName} divide-y overflow-y-auto rounded-lg border`}
      >
        {rows === null ? (
          <li className="p-3 text-sm text-muted-foreground">{t("loading")}</li>
        ) : rows.length === 0 ? (
          <li className="p-3 text-sm text-muted-foreground">
            {t("m03ScheduleHolidaysEmpty")}
          </li>
        ) : (
          rows.map((holiday) => (
            <li
              key={holiday.id}
              className="flex items-center gap-3 px-3 py-2 text-sm"
            >
              <span className="w-32 tabular-nums">
                {time.localDay(holiday.date)}
              </span>
              <span className="min-w-0 flex-1 truncate">{holiday.name}</span>
              {holiday.scope === "SYSTEM" && !admin ? (
                <span className="text-xs text-muted-foreground">
                  {t("m03ScheduleHolidaySystem")}
                </span>
              ) : (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("m03ScheduleHolidayDelete", {
                    name: holiday.name,
                  })}
                  onClick={() => void remove(holiday)}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))
        )}
      </ul>
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <Input
          type="date"
          required
          aria-label={t("m03ScheduleDate")}
          className="w-40"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <Input
          required
          maxLength={100}
          aria-label={t("m03ScheduleHolidayName")}
          placeholder={t("m03ScheduleHolidayName")}
          className="min-w-0 flex-1"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" disabled={busy || !date || !name.trim()}>
          {t("m03ScheduleHolidayAdd")}
        </Button>
      </form>
    </div>
  );
}

/** Tra cứu ngày nghỉ theo ngày địa phương "YYYY-MM-DD" (nhiều tên gộp lại). */
export function holidayLookup(rows: readonly Pick<Holiday, "date" | "name">[]) {
  const map = new Map<string, string>();
  for (const row of rows) {
    const current = map.get(row.date);
    map.set(row.date, current ? `${current} · ${row.name}` : row.name);
  }
  return map;
}
