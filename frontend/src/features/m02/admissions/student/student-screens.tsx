import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import {
  BookOpen,
  Building2,
  Clock,
  FileText,
  MailOpen,
  School,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { getStudentActor } from "@qllh/backend/m02";
import {
  listMyApplications,
  listMyClasses,
  listMyInvitations,
} from "@qllh/services";
import { cn } from "@qllh/ui/lib/utils";
import { formatDateTime } from "@/lib/format";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { getViewer } from "@/features/portals/shared/viewer";
import { feeChoiceText } from "@/features/m02/tuition/summary";
import { feeText } from "../admission-badge";
import { MyApplication } from "../public/my-application";
import { InvitationRespond } from "./invitation-respond";
import { MyClassGrid, type MyClassCardItem } from "./my-class-card";

type MyClass = Awaited<ReturnType<typeof listMyClasses>>[number];

/** Lớp còn học (đang học hoặc tạm nghỉ) đứng trước lớp đã kết thúc/rời. */
const CURRENT = new Set(["ACTIVE", "PAUSED"]);

/**
 * Lớp của tôi: một trang duy nhất cho học viên — lời mời đang chờ ở trên cùng
 * (một chạm "Vào lớp"), rồi các lớp đang học, lớp đã kết thúc, cuối cùng là
 * đơn đăng ký nếu có. Mỗi thẻ lớp bấm được cả thẻ để vào trang lớp.
 */
export async function MyClassesScreen() {
  const t = await getTranslations();
  const { locale, timeZone } = await getViewer();
  const actor = await getStudentActor(await headers());
  const [classes, invitations, applications] = await Promise.all([
    listMyClasses(actor),
    listMyInvitations(actor),
    listMyApplications(actor),
  ]);
  const pending = invitations.filter((row) => row.status === "PENDING");
  const current = classes.filter((row) => CURRENT.has(row.status));
  const past = classes.filter((row) => !CURRENT.has(row.status));
  const fee = (row: {
    fee: MyClass["fee"];
    feeUnit: MyClass["feeUnit"];
    feePolicy: MyClass["feePolicy"];
    feeChoice: MyClass["feeChoice"];
  }) =>
    [
      feeText(t, locale, row.fee, row.feeUnit),
      row.feePolicy ? feeChoiceText(t, row.feePolicy, row.feeChoice) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  const toCard = (row: MyClass): MyClassCardItem => ({
    membershipId: row.membershipId,
    classId: row.classId,
    className: row.className,
    classCode: row.classCode,
    courseName: row.courseName,
    workspaceName: row.workspaceName,
    status: row.status,
    studentCode: row.studentCode,
    mode: row.mode,
    location: row.location,
    expectedStart: row.expectedStart?.toISOString() ?? null,
    expectedEnd: row.expectedEnd?.toISOString() ?? null,
    plannedWeekdays: row.plannedWeekdays,
    plannedStartTime: row.plannedStartTime,
    plannedEndTime: row.plannedEndTime,
    plannedSessions: row.plannedSessions,
    fee: feeText(t, locale, row.fee, row.feeUnit),
  });

  return (
    <>
      <PageHeader
        title={t("navMyClasses")}
        description={t("m02AdmissionsMyClassesDescription")}
      />
      {classes.length ? (
        <ul
          aria-label={t("studentClassesSummary")}
          className="mb-5 flex flex-wrap gap-2"
        >
          <SummaryChip
            icon={School}
            label={t("studentClassesCurrent")}
            value={current.length}
            strong
          />
          {past.length ? (
            <SummaryChip
              icon={BookOpen}
              label={t("studentClassesPast")}
              value={past.length}
            />
          ) : null}
          {pending.length ? (
            <SummaryChip
              icon={MailOpen}
              label={t("studentClassesInvitations")}
              value={pending.length}
            />
          ) : null}
        </ul>
      ) : null}

      {pending.length ? (
        <section
          aria-labelledby="pending-invitations"
          className="mb-8 grid gap-3"
        >
          <SectionTitle id="pending-invitations" icon={MailOpen}>
            {t("m02AdmissionsPendingInvitations", { count: pending.length })}
          </SectionTitle>
          {pending.map((row) => (
            <article
              key={row.id}
              className="overflow-hidden rounded-2xl border border-primary/30 bg-card shadow-xs"
            >
              <div className="flex flex-col gap-4 bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-4 sm:flex-row sm:items-center sm:p-5">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                  <MailOpen aria-hidden className="size-5" />
                </span>
                <div className="grid min-w-0 flex-1 gap-1">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Building2 aria-hidden className="size-3.5" />
                    {row.workspaceName}
                  </p>
                  <p className="text-lg font-semibold break-words">
                    {row.className}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {row.courseName}
                  </p>
                </div>
                <InvitationRespond id={row.id} />
              </div>
              <dl className="grid gap-x-6 gap-y-3 border-t px-4 py-3 text-sm sm:grid-cols-2 sm:px-5">
                <Fact
                  icon={Wallet}
                  label={t("m02AdmissionsFee")}
                  value={fee(row)}
                />
                <Fact
                  icon={Clock}
                  label={t("m02AdmissionsExpiresAt")}
                  value={formatDateTime(row.expiresAt, locale, timeZone)}
                />
                {row.message ? (
                  <div className="sm:col-span-2">
                    <dt className="sr-only">{t("studentClassesMessage")}</dt>
                    <dd className="rounded-lg bg-muted/60 px-3 py-2 whitespace-pre-line">
                      {row.message}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </article>
          ))}
        </section>
      ) : null}

      {current.length ? (
        <section aria-labelledby="current-classes" className="grid gap-3">
          <SectionTitle id="current-classes" icon={School}>
            {t("studentClassesCurrent")}
          </SectionTitle>
          <MyClassGrid rows={current.map(toCard)} />
        </section>
      ) : classes.length === 0 && pending.length === 0 ? (
        <DataPanel>
          <EmptyState
            icon={School}
            mascot="empty"
            title={t("m02AdmissionsNoClasses")}
            description={t("studentClassesEmptyHint")}
          />
        </DataPanel>
      ) : null}

      {past.length ? (
        <section aria-labelledby="past-classes" className="mt-8 grid gap-3">
          <SectionTitle id="past-classes" icon={BookOpen} muted>
            {t("studentClassesPast")}
          </SectionTitle>
          <MyClassGrid rows={past.map(toCard)} />
        </section>
      ) : null}

      {applications.length ? (
        <section
          id="don-dang-ky"
          aria-labelledby="my-applications"
          className="mt-8 grid scroll-mt-20 gap-3"
        >
          <SectionTitle id="my-applications" icon={FileText} muted>
            {t("m02AdmissionsNavApplications")}
          </SectionTitle>
          {applications.map((row) => (
            <DataPanel
              key={row.id}
              title={row.className}
              description={`${row.courseName} · ${row.workspaceName}`}
            >
              <div className="p-4">
                <MyApplication
                  endpoint={`/api/m02/me/applications/${row.id}`}
                  application={{
                    ...row,
                    name: "",
                    email: "",
                    customAnswers: row.customAnswers as Record<string, string>,
                  }}
                />
              </div>
            </DataPanel>
          ))}
        </section>
      ) : null}
    </>
  );
}

function SectionTitle({
  id,
  icon: Icon,
  muted,
  children,
}: {
  id: string;
  icon: LucideIcon;
  muted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <h2 id={id} className="flex items-center gap-2 text-sm font-semibold">
      <Icon
        aria-hidden
        className={cn(
          "size-4",
          muted ? "text-muted-foreground" : "text-primary",
        )}
      />
      {children}
    </h2>
  );
}

function SummaryChip({
  icon: Icon,
  label,
  value,
  strong,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <li
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
        strong ? "border-primary/30 bg-primary/10" : "bg-card",
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "size-4",
          strong ? "text-primary" : "text-muted-foreground",
        )}
      />
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </li>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-medium break-words">{value}</dd>
      </div>
    </div>
  );
}
