import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Download, Inbox } from "lucide-react";
import { applicationListQuerySchema } from "@qllh/domain";
import { getApplication, listApplications } from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { formatDateTime } from "@/lib/format";
import type { SearchParams } from "@/features/portals/admin/types";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { FilterBar } from "@/features/portals/shared/filter-bar";
import { getViewer } from "@/features/portals/shared/viewer";
import { ApplicationDetail } from "./application-detail";
import { ApplicationsTable } from "./applications-table";
import { ADMISSIONS_PATH, admissionsHref } from "./routes";

/** Trạng thái luôn hiện; các trạng thái còn lại chỉ hiện khi có đơn. */
const mainStatuses = ["PENDING", "WAITLISTED", "INVITED", "ENROLLED"] as const;
const otherStatuses = [
  "REJECTED",
  "WITHDRAWN",
  "EXPIRED",
  "CANCELLED",
] as const;

/** M02-05 (ADMISSION-020→042): tab Đơn đăng ký của trang Tuyển sinh. */
export async function ApplicationsTab({
  query,
  classes,
}: {
  query: SearchParams;
  classes: { value: string; label: string }[];
}) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const parsed = applicationListQuerySchema.safeParse({
    classId: query.classId || undefined,
    status: query.tab === "pending" ? "PENDING" : query.status || undefined,
    q: query.q || undefined,
    cursor: query.cursor || undefined,
  });
  const filters = parsed.success
    ? parsed.data
    : applicationListQuerySchema.parse({});
  const [list, detail] = await Promise.all([
    listApplications(actor, filters),
    query.id ? getApplication(actor, query.id).catch(() => null) : null,
  ]);
  const base = { classId: filters.classId, q: filters.q };
  const href = (extra: Record<string, string | undefined>) =>
    admissionsHref("applications", { ...base, ...extra });
  const exportHref = `/api/m02/applications/export?${new URLSearchParams(
    Object.entries({ ...base, status: filters.status }).filter(
      (entry): entry is [string, string] => Boolean(entry[1]),
    ),
  ).toString()}`;
  const total = Object.values(list.counts).reduce(
    (sum, value) => sum + value,
    0,
  );
  const chips = [
    { status: undefined, label: t("m02AdmissionsAll"), count: total },
    ...[...mainStatuses, ...otherStatuses]
      .map((status) => ({
        status,
        label: t(`m02AdmissionsStatusApplication_${status}`),
        count: list.counts[status] ?? 0,
      }))
      .filter(
        (chip) =>
          (mainStatuses as readonly string[]).includes(chip.status) ||
          chip.count > 0 ||
          chip.status === filters.status,
      ),
  ];
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <nav aria-label={t("m02AdmissionsStatusFilter")}>
          <ul className="flex flex-wrap gap-1.5">
            {chips.map((chip) => {
              const current = filters.status === chip.status;
              return (
                <li key={chip.status ?? "all"}>
                  <Link
                    href={href({ status: chip.status })}
                    scroll={false}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      current
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {chip.label}
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-xs tabular-nums",
                        current ? "bg-primary-foreground/20" : "bg-muted",
                      )}
                    >
                      {chip.count}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <a className={buttonVariants({ variant: "outline" })} href={exportHref}>
          <Download aria-hidden />
          {t("m02AdmissionsExportCsv")}
        </a>
      </div>
      <div
        className={cn(
          "grid gap-4",
          detail && "xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]",
        )}
      >
        <DataPanel>
          <FilterBar
            basePath={ADMISSIONS_PATH}
            hidden={{ tab: "applications", status: filters.status }}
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
                  ...classes,
                ],
              },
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
                href: href({ status: filters.status, id: row.id }),
                selected: row.id === query.id,
              }))}
            />
          ) : (
            <EmptyState
              icon={Inbox}
              title={t("m02AdmissionsNoApplications")}
              description={t("m02AdmissionsNoApplicationsHint")}
            />
          )}
          {list.nextCursor ? (
            <div className="border-t p-3 text-center">
              <Link
                className={buttonVariants({ variant: "ghost" })}
                href={href({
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
            closeHref={href({ status: filters.status })}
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
              classId: detail.classId,
              classLabel: `${detail.classroom.code} · ${detail.classroom.name}`,
              classFee: {
                baseFee: detail.classroom.baseFee,
                feePolicy: detail.classroom.feePolicy,
              },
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
