import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  BookOpen,
  Building2,
  CalendarDays,
  Hash,
  LogIn,
  MapPin,
  Video,
} from "lucide-react";
import { getStudentActor } from "@qllh/backend/m02";
import { getMemberClass } from "@qllh/services";
import { cn } from "@qllh/ui/lib/utils";
import { AdmissionBadge } from "@/features/m02/admissions/admission-badge";
import { MascotStage, mascotStateForStatus } from "@/features/mascot";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { getViewer } from "@/features/portals/shared/viewer";
import { formatDate } from "@/lib/format";
import { StudentClassTabs } from "./student-class-tabs";

/**
 * Chi tiết lớp của học viên — cùng mẫu với trang chi tiết lớp của giáo viên:
 * đầu trang (tên, khóa, trạng thái + thông tin nhanh) rồi thanh tab một mục
 * đích. Nội dung từng tab do phần tương ứng cắm vào (features/m03/README.md).
 */
export async function StudentClassScreen({
  membershipId,
}: {
  membershipId: string;
}) {
  const t = await getTranslations();
  const { locale, timeZone } = await getViewer();
  const actor = await getStudentActor(await headers());
  const info = await getMemberClass(actor, membershipId);
  if (!info) notFound();

  const dates =
    info.expectedStart || info.expectedEnd
      ? [info.expectedStart, info.expectedEnd]
          .map((value) => (value ? formatDate(value, locale, "UTC") : "…"))
          .join(" – ")
      : null;
  const facts = [
    {
      icon: Hash,
      label: t("m02AdmissionsStudentCode"),
      value: info.studentCode,
      mono: true,
    },
    {
      icon: info.mode === "ONLINE" ? Video : MapPin,
      label: t("m02AdmissionsMode"),
      value: [
        t(info.mode === "ONLINE" ? "m02ModeOnline" : "m02ModeInPerson"),
        info.mode === "ONLINE" ? null : info.location,
      ]
        .filter(Boolean)
        .join(" · "),
    },
    {
      icon: CalendarDays,
      label: t("m02ClassroomsDates"),
      value: dates ?? t("m02ClassroomsNoDates"),
      muted: !dates,
    },
    {
      icon: Building2,
      label: t("studentClassWorkspace"),
      value: info.workspaceName,
    },
    {
      icon: LogIn,
      label: t("studentClassJoinedAt"),
      value: formatDate(info.joinedAt, locale, timeZone),
    },
  ];

  return (
    <div>
      <BackButton
        fallbackHref="/hocvien/lop-hoc"
        fallbackLabel={t("navMyClasses")}
      />
      <section
        data-mascot-area=""
        className="mb-6 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs"
      >
        <div className="flex flex-col gap-4 border-b bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-5 sm:flex-row sm:items-start sm:p-6">
          <MascotStage
            state={mascotStateForStatus(info.status)}
            cheerKey={info.status}
            size={104}
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground/80 ring-1 ring-foreground/5">
              <BookOpen aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{info.courseName}</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight break-words text-foreground">
                {info.className}
              </h1>
              <AdmissionBadge kind="Membership" status={info.status} />
            </div>
            <p className="font-mono text-sm text-muted-foreground">
              {info.classCode}
            </p>
          </div>
        </div>
        <ul className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6 xl:flex xl:flex-wrap xl:gap-x-8">
          {facts.map(({ icon: Icon, label, value, muted, mono }) => (
            <li key={label} className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon aria-hidden className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p
                  className={cn(
                    "text-sm font-medium break-words",
                    muted && "font-normal text-muted-foreground",
                    mono && "font-mono",
                  )}
                >
                  {value}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <StudentClassTabs
        classId={info.classId}
        membershipId={info.membershipId}
        active={info.status === "ACTIVE"}
      />
    </div>
  );
}
