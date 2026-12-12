import { useTranslations } from "next-intl";
import { cn } from "@qllh/ui/lib/utils";
import { MARKS, MARK_STYLE, type Mark } from "@/features/m03/attendance/status";

/** Bốn ô số liệu đều nhau, cùng thứ tự với bốn nút điểm danh. */
export function AttendanceTiles({
  counts,
  label,
}: {
  counts: Record<Mark, number>;
  label: string;
}) {
  const t = useTranslations();
  return (
    <ul aria-label={label} className="grid grid-cols-4 gap-1.5 sm:gap-2">
      {MARKS.map((mark) => {
        const style = MARK_STYLE[mark];
        const none = counts[mark] === 0;
        return (
          <li
            key={mark}
            className={cn(
              "flex min-w-0 flex-col items-center rounded-xl border px-1 py-1.5 text-center",
              none ? "border-transparent bg-muted/70" : style.color,
            )}
          >
            <span
              className={cn(
                "text-lg leading-tight font-semibold tabular-nums",
                none && "text-muted-foreground",
              )}
            >
              {counts[mark]}
            </span>
            <span
              className={cn(
                "max-w-full text-[11px] leading-tight tracking-tight",
                none && "text-muted-foreground",
              )}
            >
              {t(style.short)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
