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
import { LiveRouterRefresh } from "@/features/realtime/use-live-refresh";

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
      // Khoảng ngày dài: trên điện thoại chiếm trọn một hàng.
      wide: true,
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
      {/* Realtime (ADR 0012): tải lại khi có thông báo liên quan. */}
      <LiveRouterRefresh topics={["classes", "membership"]} />
      <BackButton
        fallbackHref="/hocvien/lop-hoc"
        fallbackLabel={t("navMyClasses")}
      />
      <section
        data-mascot-area=""
        className="mb-4 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs sm:mb-6"
      >
        {/* Điện thoại: Pinky thu nhỏ nằm cạnh tên lớp thay vì một hàng riêng,
            thông tin nhanh xếp 2 cột, để thanh tab và nội dung lên sớm hơn. */}
        <div className="flex items-center gap-3 border-b bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-4 sm:items-start sm:gap-4 sm:p-6">
          <MascotStage
            state={mascotStateForStatus(info.status)}
            cheerKey={info.status}
            size={104}
            className="max-sm:[&>.pinky]:[--mascot-size:64px]!"
          />
          <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground/80 ring-1 ring-foreground/5">
              <BookOpen aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{info.courseName}</span>
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="text-xl font-semibold tracking-tight break-words text-foreground sm:text-2xl">
                {info.className}
              </h1>
              <AdmissionBadge kind="Membership" status={info.status} />
            </div>
            <p className="font-mono text-xs text-muted-foreground sm:text-sm">
              {info.classCode}
            </p>
          </div>
        </div>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 sm:gap-x-6 sm:gap-y-4 sm:p-6 xl:flex xl:flex-wrap xl:gap-x-8">
          {facts.map(({ icon: Icon, label, value, muted, mono, wide }) => (
            <li
              key={label}
              className={cn(
                "flex min-w-0 items-center gap-2 sm:gap-2.5",
                wide && "col-span-2 sm:col-span-1",
              )}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:size-8">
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
