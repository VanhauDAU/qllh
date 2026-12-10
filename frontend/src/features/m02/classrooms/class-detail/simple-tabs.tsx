"use client";

import { QueryLink } from "@/features/portals/shared/query-link";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { buttonVariants } from "@qllh/ui/components/button";
import { MascotNotice } from "@/features/mascot";
import { ScheduleSummary, scheduleViewFromDetail } from "../schedule-fields";
import { tabHref, type ClassDetail } from "./types";
import { ClassScheduleTab } from "@/features/m03/schedule/class-schedule-tab";

export function ScheduleTab({ detail }: { detail: ClassDetail }) {
  const t = useTranslations();
  const editable = detail.status === "DRAFT" || detail.status === "ACTIVE";
  return (
    <ClassScheduleTab
      classId={detail.id}
      classCode={detail.code}
      className={detail.name}
      readOnly={detail.status !== "ACTIVE" && detail.status !== "DRAFT"}
      planned={<ScheduleSummary bare value={scheduleViewFromDetail(detail)} />}
      plannedAction={
        editable ? (
          <QueryLink
            href={tabHref("cai-dat", "lich-hoc")}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <Pencil aria-hidden />
            {t("m02ClassroomsEditSchedule")}
          </QueryLink>
        ) : null
      }
    />
  );
}

export function ComingTab({
  description,
  compact = false,
}: {
  description: string;
  compact?: boolean;
}) {
  const t = useTranslations();
  return (
    <MascotNotice
      variant="coming"
      density={compact ? "compact" : "page"}
      title={t("m02ClassroomsComingTitle")}
      description={description}
    />
  );
}
