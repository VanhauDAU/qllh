import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Download, Inbox } from "lucide-react";
import { applicationListQuerySchema } from "@qllh/domain";
import {
  getApplication,
  listAdmissionClasses,
  listApplications,
} from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { formatDateTime } from "@/lib/format";
import type { SearchParams } from "@/features/portals/admin/types";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { FilterBar } from "@/features/portals/shared/filter-bar";
import { PageHeader } from "@/features/portals/shared/page-header";
import { getViewer } from "@/features/portals/shared/viewer";
import { ApplicationDetail } from "./application-detail";
import { ApplicationsTable } from "./applications-table";

const statusTabs = [
  "PENDING",
  "WAITLISTED",
  "INVITED",
  "ENROLLED",
  "REJECTED",
  "WITHDRAWN",
  "EXPIRED",
  "CANCELLED",
] as const;

function href(query: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value) params.set(key, value);
  const text = params.toString();
  return text ? `/giaovien/tuyen-sinh?${text}` : "/giaovien/tuyen-sinh";
}

/** M02-05 (ADMISSION-020→042): hộp đơn của giáo viên. */
export async function ApplicationsScreen({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const parsed = applicationListQuerySchema.safeParse({
    classId: query.classId || undefined,
    status: query.status || undefined,
    q: query.q || undefined,
    cursor: query.cursor || undefined,
  });
  const filters = parsed.success
    ? parsed.data
    : applicationListQuerySchema.parse({});
  const [classes, list, detail] = await Promise.all([
    listAdmissionClasses(actor),
    listApplications(actor, filters),
    query.id ? getApplication(actor, query.id).catch(() => null) : null,
  ]);
  const base = { classId: filters.classId, q: filters.q };
  const exportHref = `/api/m02/applications/export?${new URLSearchParams(
    Object.entries({ ...base, status: filters.status }).filter(
      (entry): entry is [string, string] => Boolean(entry[1]),
    ),
  ).toString()}`;
  return (
    <>
      <PageHeader
        title={t("navApplications")}
        description={t("m02AdmissionsApplicationsDescription")}
        actions={
          <a
            className={buttonVariants({ variant: "outline" })}
            href={exportHref}
          >
            <Download aria-hidden />
            {t("m02AdmissionsExportCsv")}
          </a>
        }
      />
      <nav
        aria-label={t("m02AdmissionsStatusFilter")}
        className="-mx-1 mb-4 overflow-x-auto px-1"
      >
        <ul className="flex min-w-max gap-1 border-b">
          {[undefined, ...statusTabs].map((status) => {
            const current = filters.status === status;
            const count = status
              ? (list.counts[status] ?? 0)
              : Object.values(list.counts).reduce(
                  (sum, value) => sum + value,
                  0,
                );
            return (
              <li key={status ?? "all"}>
                <Link
                  href={href({ ...base, status })}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "relative -mb-px flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                    current && "border-primary text-foreground",
                  )}
                >
                  {status
                    ? t(`m02AdmissionsStatusApplication_${status}`)
                    : t("m02AdmissionsAll")}
                  <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
                    {count}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div
        className={cn(
          "grid gap-4",
          detail && "xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]",
        )}
      >
        <DataPanel>
          <FilterBar
            basePath="/giaovien/tuyen-sinh"
            fields={[
              {
                type: "search",
                name: "q",
                label: t("m02AdmissionsSearchApplications"),
                value: filters.q,
              },
              {
                type: "select",
                name: "classId",
                label: t("m02AdmissionsClass"),
                value: filters.classId,
                options: [
                  { value: "", label: t("m02AdmissionsAllClasses") },
                  ...classes.map((row) => ({
                    value: row.id,
                    label: `${row.code} · ${row.name}`,
                  })),
                ],
              },
              ...(filters.status
                ? [
                    {
                      type: "select" as const,
                      name: "status",
                      label: t("m02AdmissionsStatus"),
                      value: filters.status,
                      options: statusTabs.map((value) => ({
                        value,
                        label: t(`m02AdmissionsStatusApplication_${value}`),
                      })),
                    },
                  ]
                : []),
            ]}
          />
          {list.items.length ? (
            <ApplicationsTable
              rows={list.items.map((row) => ({
                id: row.id,
                code: row.code,
                status: row.status,
                name: row.name,
                email: row.email,
                phone: row.phoneE164,
                level: row.level,
                classLabel: `${row.classCode} · ${row.className}`,
                submittedAt: formatDateTime(row.submittedAt, locale, timeZone),
                waitlistPosition: row.waitlistPosition,
                href: href({ ...base, status: filters.status, id: row.id }),
                selected: row.id === query.id,
              }))}
            />
          ) : (
            <EmptyState icon={Inbox} title={t("m02AdmissionsNoApplications")} />
          )}
          {list.nextCursor ? (
            <div className="border-t p-3 text-center">
              <Link
                className={buttonVariants({ variant: "ghost" })}
                href={href({
                  ...base,
                  status: filters.status,
                  cursor: list.nextCursor,
                })}
              >
                {t("m02AdmissionsLoadMore")}
              </Link>
            </div>
          ) : null}
        </DataPanel>
        {detail ? (
          <ApplicationDetail
            closeHref={href({ ...base, status: filters.status })}
            application={{
              id: detail.id,
              code: detail.code,
              status: detail.status,
              version: detail.version,
              name: detail.name,
              email: detail.email,
              phone: detail.phoneE164,
              chineseName: detail.chineseName,
              birthDate: detail.birthDate
                ? detail.birthDate.toISOString().slice(0, 10)
                : null,
              level: detail.level,
              goals: detail.goals,
              experience: detail.experience,
              availability: detail.availability,
              questions: detail.questions,
              customAnswers: (detail.customAnswers ?? {}) as Record<
                string,
                string
              >,
              customQuestions: (
                (
                  detail.formVersion.config as {
                    customQuestions?: { id: string; label: string }[];
                  }
                )?.customQuestions ?? []
              ).map((question) => ({ id: question.id, label: question.label })),
              privateNote: detail.privateNote,
              internalReason: detail.internalReason,
              publicReason: detail.publicReason,
              classLabel: `${detail.classroom.code} · ${detail.classroom.name}`,
              submittedAt: formatDateTime(detail.submittedAt, locale, timeZone),
              waitlistPosition: detail.waitlistPosition,
              marketingConsent: detail.marketingConsent,
              invitations: detail.invitations.map((invitation) => ({
                id: invitation.id,
                code: invitation.code,
                status: invitation.status,
                expiresAt: formatDateTime(
                  invitation.expiresAt,
                  locale,
                  timeZone,
                ),
              })),
            }}
          />
        ) : null}
      </div>
    </>
  );
}
