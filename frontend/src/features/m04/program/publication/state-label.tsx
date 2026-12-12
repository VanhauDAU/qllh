"use client";
import { useTranslations } from "next-intl";
import {
  Ban,
  CalendarOff,
  Clock,
  Eye,
  EyeOff,
  LockKeyhole,
  PencilLine,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { ProgramLessonState } from "@qllh/domain/client";
import { cn } from "@qllh/ui/lib/utils";
import type { PublicationSummary } from "../types";
import { useProgramTime } from "./use-program-time";

const VIEW: Record<
  ProgramLessonState | "ISSUE",
  { icon: LucideIcon; tone: string }
> = {
  LESSON_CANCELLED: { icon: Ban, tone: "text-muted-foreground" },
  LESSON_DRAFT: { icon: CalendarOff, tone: "text-muted-foreground" },
  NEVER: { icon: LockKeyhole, tone: "text-muted-foreground" },
  SCHEDULED: { icon: Clock, tone: "text-foreground" },
  VISIBLE: { icon: Eye, tone: "text-primary" },
  VISIBLE_CHANGED: {
    icon: PencilLine,
    tone: "text-amber-800 dark:text-amber-300",
  },
  VISIBLE_SCHEDULED: { icon: Clock, tone: "text-primary" },
  HIDDEN: { icon: EyeOff, tone: "text-muted-foreground" },
  ISSUE: { icon: TriangleAlert, tone: "text-destructive" },
};

/**
 * Trạng thái công bố: luôn có biểu tượng và chữ, không chỉ màu. Màu chỉ có ba
 * vai trò: chủ đạo = đang mở, vàng = cần chú ý, đỏ = lỗi; còn lại trung tính. `compact` (danh
 * sách buổi) thay chữ "Đã hẹn" bằng mốc cụ thể.
 */
export function PublicationState({
  state,
  publication,
  timezone,
  compact = false,
  className,
}: {
  state: ProgramLessonState;
  publication?: Pick<PublicationSummary, "pending" | "issue">;
  timezone: string;
  compact?: boolean;
  className?: string;
}) {
  const t = useTranslations();
  const time = useProgramTime(timezone);
  const key =
    publication?.issue && (state === "NEVER" || state === "HIDDEN")
      ? "ISSUE"
      : state;
  const { icon: Icon, tone } = VIEW[key];
  const pending = publication?.pending;
  const text =
    compact && key === "SCHEDULED" && pending
      ? pending.dueAt
        ? t("m04PubShortAt", { time: time.short(pending.dueAt) })
        : t("m04PubShortAfter")
      : t(`m04PubState_${key}`);
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1 text-xs font-medium",
        tone,
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{text}</span>
    </span>
  );
}
