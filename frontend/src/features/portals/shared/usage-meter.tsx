import { Progress } from "@qllh/ui/components/progress";
import { cn } from "@qllh/ui/lib/utils";

/** Thanh dung lượng với ngưỡng WS-012: 80% vàng, 100% đỏ. */
export function UsageMeter({
  ratio,
  label,
  detail,
  className,
}: {
  ratio: number;
  label: string;
  detail?: React.ReactNode;
  className?: string;
}) {
  const value = Math.min(Math.max(ratio, 0), 1) * 100;
  return (
    <div className={cn("grid min-w-36 gap-1", className)}>
      <Progress
        value={value}
        aria-label={label}
        className="gap-1"
        indicatorClassName={
          ratio >= 1
            ? "bg-destructive"
            : ratio >= 0.8
              ? "bg-amber-500"
              : "bg-primary"
        }
      />
      {detail ? (
        <span className="text-xs text-muted-foreground tabular-nums">
          {detail}
        </span>
      ) : null}
    </div>
  );
}
