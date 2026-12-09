import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { FileText, MailOpen, School } from "lucide-react";
import { getStudentActor } from "@qllh/backend/m02";
import {
  listMyApplications,
  listMyClasses,
  listMyInvitations,
} from "@qllh/services";
import { formatDate, formatDateTime } from "@/lib/format";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { getViewer } from "@/features/portals/shared/viewer";
import { AdmissionBadge, formatFee } from "../admission-badge";
import { MyApplication } from "../public/my-application";
import { InvitationRespond } from "./invitation-respond";

/** Lớp của tôi (thiết kế 8.8): thông tin lớp, mã học viên, học phí ghi nhận. */
export async function MyClassesScreen() {
  const t = await getTranslations();
  const { locale } = await getViewer();
  const actor = await getStudentActor(await headers());
  const classes = await listMyClasses(actor);
  return (
    <>
      <PageHeader
        title={t("navMyClasses")}
        description={t("m02AdmissionsMyClassesDescription")}
      />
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
                  <dd>{formatFee(row.fee, locale)}</dd>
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
            </DataPanel>
          ))}
        </div>
      ) : (
        <DataPanel>
          <EmptyState icon={School} title={t("m02AdmissionsNoClasses")} />
        </DataPanel>
      )}
    </>
  );
}

/** Lời mời của tôi: nhận (xác nhận học phí + điều khoản) hoặc từ chối. */
export async function MyInvitationsScreen() {
  const t = await getTranslations();
  const { locale, timeZone } = await getViewer();
  const actor = await getStudentActor(await headers());
  const invitations = await listMyInvitations(actor);
  return (
    <>
      <PageHeader
        title={t("m02AdmissionsNavInvitations")}
        description={t("m02AdmissionsMyInvitationsDescription")}
      />
      {invitations.length ? (
        <div className="grid gap-3">
          {invitations.map((row) => (
            <DataPanel
              key={row.id}
              title={`${row.courseName} · ${row.className}`}
              description={row.workspaceName}
              actions={<AdmissionBadge kind="Invitation" status={row.status} />}
            >
              <div className="grid gap-3 p-4 text-sm">
                <p>
                  {t("m02AdmissionsFee")}:{" "}
                  <strong>{formatFee(row.fee, locale)}</strong> ·{" "}
                  {t("m02AdmissionsExpiresAt")}{" "}
                  {formatDateTime(row.expiresAt, locale, timeZone)}
                </p>
                {row.message ? (
                  <p className="rounded-lg bg-muted px-3 py-2 whitespace-pre-line">
                    {row.message}
                  </p>
                ) : null}
                {row.status === "PENDING" ? (
                  <InvitationRespond
                    id={row.id}
                    fee={formatFee(row.fee, locale)}
                  />
                ) : null}
              </div>
            </DataPanel>
          ))}
        </div>
      ) : (
        <DataPanel>
          <EmptyState icon={MailOpen} title={t("m02AdmissionsNoInvitations")} />
        </DataPanel>
      )}
    </>
  );
}

/** Đơn của tôi (học viên đã đăng nhập): sửa trường bổ sung, rút đơn. */
export async function MyApplicationsScreen() {
  const t = await getTranslations();
  const actor = await getStudentActor(await headers());
  const applications = await listMyApplications(actor);
  return (
    <>
      <PageHeader
        title={t("m02AdmissionsNavApplications")}
        description={t("m02AdmissionsMyApplicationsDescription")}
      />
      {applications.length ? (
        <div className="grid gap-3">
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
        </div>
      ) : (
        <DataPanel>
          <EmptyState
            icon={FileText}
            title={t("m02AdmissionsNoApplications")}
          />
        </DataPanel>
      )}
    </>
  );
}
