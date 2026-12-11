"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronDown, History, Loader2 } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { MARK_STYLE, type Mark } from "../status";

type MarkSnapshot = { status: string | null; lateMinutes: number | null };
type Revision = {
  version: number;
  kind: "CREATED" | "CORRECTED" | "VOIDED" | "HISTORY_ADJUSTED";
  before: MarkSnapshot | null;
  after: MarkSnapshot | null;
  reason: string | null;
  byMe: boolean;
  createdAt: string;
};

/** Nhãn một dấu điểm danh: "Muộn (10 phút)". Dùng chung cho lý do tự sinh. */
export function useMarkLabel() {
  const t = useTranslations();
  return (snapshot: MarkSnapshot | null) => {
    if (!snapshot?.status || !(snapshot.status in MARK_STYLE)) return "—";
    const label = t(MARK_STYLE[snapshot.status as Mark].key);
    return snapshot.status === "LATE" && snapshot.lateMinutes
      ? t("m03GridMarkWithMinutes", { label, count: snapshot.lateMinutes })
      : label;
  };
}

/**
 * Lịch sử ghi/sửa của một ô đã lưu (bảng `AttendanceRevision`, chỉ thêm): mở
 * khi cần, tải theo yêu cầu — hộp sửa ô vẫn gọn.
 */
export function AttendanceHistory({ attendanceId }: { attendanceId: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const markLabel = useMarkLabel();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Revision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    const result = await apiRequest<Revision[]>(
      `/api/m03/attendance/${encodeURIComponent(attendanceId)}/revisions`,
    );
    setLoading(false);
    if (result.ok) setItems(result.data);
    else setError(errorText(result.code));
  }

  return (
    <div className="grid gap-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !items && !loading) void load();
        }}
        className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
      >
        <History aria-hidden className="size-3.5" />
        {t("m03GridHistory")}
        <ChevronDown
          aria-hidden
          className={cn("size-3.5 transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        loading ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 aria-hidden className="size-3.5 animate-spin" />
            {t("m03GridHistoryLoading")}
          </p>
        ) : error ? (
          <p className="text-xs text-destructive">
            {error}{" "}
            <button
              type="button"
              onClick={() => void load()}
              className="font-medium underline underline-offset-2"
            >
              {t("retry")}
            </button>
          </p>
        ) : items && items.length ? (
          <ol className="grid max-h-48 gap-2 overflow-y-auto rounded-lg border bg-muted/30 p-2 text-xs">
            {items.map((item) => (
              <li
                key={`${item.version}-${item.createdAt}`}
                className="grid gap-0.5"
              >
                <span className="flex flex-wrap items-center gap-x-1.5 text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {t(`m03GridHistoryKind_${item.kind}`)}
                  </span>
                  <span aria-hidden>·</span>
                  <time dateTime={item.createdAt}>
                    {format.dateTime(new Date(item.createdAt), {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                  <span aria-hidden>·</span>
                  {item.byMe
                    ? t("m03GridHistoryByMe")
                    : t("m03GridHistoryByOther")}
                </span>
                {item.kind === "CREATED" ? (
                  <span>{markLabel(item.after)}</span>
                ) : (
                  <span>
                    {markLabel(item.before)} → {markLabel(item.after)}
                  </span>
                )}
                {item.reason ? (
                  <span className="break-words text-muted-foreground">
                    {t("m03GridHistoryReason", { reason: item.reason })}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("m03GridHistoryEmpty")}
          </p>
        )
      ) : null}
    </div>
  );
}
