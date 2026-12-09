import { Inbox } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@qllh/ui/components/empty";
import { Mascot } from "@/features/mascot/components/Mascot";
import { cn } from "@qllh/ui/lib/utils";

/** Khung thẻ chứa bảng/danh sách, đồng nhất bo góc và viền. */
export function DataPanel({
  className,
  title,
  description,
  actions,
  children,
}: {
  className?: string;
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs",
        className,
      )}
    >
      {title || actions ? (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
          <div className="space-y-0.5">
            {title ? (
              <h2 className="text-base font-semibold">{title}</h2>
            ) : null}
            {description ? (
              <p className="text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  mascot,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  /** Hiện Pinky thay icon: "empty" khi dữ liệu thật rỗng, "thinking" khi lọc/tìm không ra. */
  mascot?: "empty" | "thinking";
}) {
  return (
    <Empty className="py-12" data-mascot-area={mascot ? "" : undefined}>
      <EmptyHeader>
        {mascot ? (
          <Mascot state={mascot} size="lg" interactive />
        ) : (
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
        {description ? (
          <EmptyDescription>{description}</EmptyDescription>
        ) : null}
      </EmptyHeader>
    </Empty>
  );
}
