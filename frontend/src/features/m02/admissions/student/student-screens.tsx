import Link from "next/link";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { FileText, MailOpen, School } from "lucide-react";
import { getStudentActor } from "@qllh/backend/m02";
import { buttonVariants } from "@qllh/ui/components/button";
import {
  listMyApplications,
  listMyClasses,
  listMyInvitations,
} from "@qllh/services";
import { formatDate, formatDateTime } from "@/lib/format";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { getViewer } from "@/features/portals/shared/viewer";
import { feeChoiceText } from "@/features/m02/tuition/summary";
import { AdmissionBadge, feeText } from "../admission-badge";
import { MyApplication } from "../public/my-application";
import { InvitationRespond } from "./invitation-respond";

/**
 * Lớp của tôi: một trang duy nhất cho học viên — lời mời đang chờ ở trên cùng
 * (một chạm "Vào lớp"), rồi các lớp đang học, cuối cùng là đơn đăng ký nếu có.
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
  return (
    <>
      <PageHeader
        title={t("navMyClasses")}
        description={t("m02AdmissionsMyClassesDescription")}
      />
      {pending.length ? (
        <section
          aria-labelledby="pending-invitations"
          className="mb-6 grid gap-3"
        >
          <h2
            id="pending-invitations"
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <MailOpen aria-hidden className="size-4 text-primary" />
            {t("m02AdmissionsPendingInvitations", { count: pending.length })}
          </h2>
          {pending.map((row) => (
            <article
              key={row.id}
              className="grid gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:grid-cols-[1fr_auto] sm:items-center"
            >
              <div className="grid min-w-0 gap-1">
                <p className="text-xs text-muted-foreground">
                  {row.workspaceName}
                </p>
                <p className="font-semibold break-words">
                  {row.courseName} · {row.className}
                </p>
                <p className="text-sm text-muted-foreground">
                  {t("m02AdmissionsFee")}:{" "}
                  <strong className="text-foreground">
                    {[
                      feeText(t, locale, row.fee, row.feeUnit),
                      row.feePolicy
                        ? feeChoiceText(t, row.feePolicy, row.feeChoice)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </strong>{" "}
                  · {t("m02AdmissionsExpiresAt")}{" "}
                  {formatDateTime(row.expiresAt, locale, timeZone)}
                </p>
                {row.message ? (
                  <p className="mt-1 rounded-lg bg-background/70 px-3 py-2 text-sm whitespace-pre-line">
                    {row.message}
                  </p>
                ) : null}
              </div>
              <InvitationRespond id={row.id} />
            </article>
          ))}
        </section>
      ) : null}
      {classes.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {classes.map((row) => (
            <DataPanel
              key={row.membershipId}
              title={row.className}
              description={`${row.workspaceName} · ${row.courseName}`}
              actions={<AdmissionBadge kind="Membership" status={row.status} />}
            >
              <dl className="grid gap-2 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">
                    {t("m02AdmissionsStudentCode")}
                  </dt>
                  <dd className="font-medium">{row.studentCode}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {t("m02AdmissionsMode")}
                  </dt>
                  <dd>
                    {t(
                      row.mode === "ONLINE"
                        ? "m02ModeOnline"
                        : "m02ModeInPerson",
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {t("m02AdmissionsExpectedStart")}
                  </dt>
                  <dd>{formatDate(row.expectedStart, locale, row.timezone)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {t("m02AdmissionsFee")}
                  </dt>
                  <dd>
                    {[
                      feeText(t, locale, row.fee, row.feeUnit),
                      row.feePolicy
                        ? feeChoiceText(t, row.feePolicy, row.feeChoice)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                </div>
                {row.location ? (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">
                      {t("m02AdmissionsLocation")}
                    </dt>
                    <dd>{row.location}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="border-t px-4 py-3">
                <Link
                  href={`/hocvien/lop-hoc/${row.membershipId}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  {t("m03StudentClassOpen")}
                </Link>
              </div>
            </DataPanel>
          ))}
        </div>
      ) : pending.length ? null : (
        <DataPanel>
          <EmptyState
            icon={School}
            mascot="empty"
            title={t("m02AdmissionsNoClasses")}
          />
        </DataPanel>
      )}
      {applications.length ? (
        <section
          id="don-dang-ky"
          aria-labelledby="my-applications"
          className="mt-8 grid gap-3"
        >
          <h2
            id="my-applications"
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <FileText aria-hidden className="size-4 text-muted-foreground" />
            {t("m02AdmissionsNavApplications")}
          </h2>
          {applications.map((row) => (
            <DataPanel
              key={row.id}
              title={`${row.courseName} · ${row.className}`}
              description={row.workspaceName}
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
