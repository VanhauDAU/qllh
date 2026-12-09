import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import {
  admissionHistoryActions,
  admissionHistoryQuerySchema,
  admissionOverviewQuerySchema,
} from "@qllh/domain";
import {
  getAdmissionOverview,
  listAdmissionClasses,
  listAdmissionHistory,
} from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import type { SearchParams } from "@/features/portals/admin/types";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import type { FilterField } from "@/features/portals/shared/filter-bar";
import { PageHeader } from "@/features/portals/shared/page-header";
import { pickTab, SectionTabs } from "@/features/portals/shared/section-tabs";
import { getViewer } from "@/features/portals/shared/viewer";
import { formatDateTime } from "@/lib/format";
import { ApplicationsScreen } from "./applications-screen";

function href(tab: string, query: Record<string, string | undefined>) {
  const params = new URLSearchParams({ tab });
  for (const [key, value] of Object.entries(query))
    if (value) params.set(key, value);
  return `/giaovien/tuyen-sinh?${params}`;
}

async function AdmissionFilters({
  tab,
  fields,
}: {
  tab: "overview" | "history";
  fields: FilterField[];
}) {
  const t = await getTranslations();
  return (
    <form
      action="/giaovien/tuyen-sinh"
      method="GET"
      className="flex flex-wrap items-end gap-2 border-b p-3"
    >
      <input type="hidden" name="tab" value={tab} />
      {fields.map((field) => (
        <div key={field.name} className="grid gap-1">
          <label
            htmlFor={`admission-${field.name}`}
            className="text-xs text-muted-foreground"
          >
            {field.label}
          </label>
          {field.type === "select" ? (
            <select
              id={`admission-${field.name}`}
              name={field.name}
              defaultValue={field.value ?? ""}
              className="h-9 min-w-40 rounded-md border bg-background px-2 text-sm text-foreground"
            >
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              id={`admission-${field.name}`}
              name={field.name}
              type={field.type === "date" ? "date" : "search"}
              defaultValue={field.value ?? ""}
              className="h-9 min-w-40 rounded-md border bg-background px-2 text-sm text-foreground"
            />
          )}
        </div>
      ))}
      <button
        type="submit"
        className={buttonVariants({ variant: "secondary" })}
      >
        {t("filterApply")}
      </button>
      <Link
        className={buttonVariants({ variant: "ghost" })}
        href={href(tab, {})}
      >
        {t("filterClear")}
      </Link>
    </form>
  );
}

export async function AdmissionsDashboard({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const tabs = [
    { id: "overview", label: t("m02AdmissionsTabOverview") },
    { id: "all", label: t("m02AdmissionsTabAll") },
    { id: "pending", label: t("m02AdmissionsTabPending") },
    { id: "waitlist", label: t("m02AdmissionsWaitlist") },
    { id: "invitations", label: t("m02AdmissionsInvitations") },
    { id: "history", label: t("m02AdmissionsTabHistory") },
    { id: "forms", label: t("m02AdmissionsTabForms") },
  ] as const;
  const tab = query.tab
    ? pickTab(tabs, query.tab)
    : query.status === "PENDING"
      ? "pending"
      : query.status || query.id || query.classId || query.q || query.cursor
        ? "all"
        : "overview";
  if (tab === "waitlist" || tab === "invitations")
    redirect(`/giaovien/loi-moi?tab=${tab}`);
  return (
    <>
      <PageHeader
        title={t("navApplications")}
        description={t("m02AdmissionsApplicationsDescription")}
      />
      <SectionTabs tabs={tabs} active={tab} label={t("navApplications")} />
      {tab === "all" || tab === "pending" ? (
        <ApplicationsScreen
          query={{
            ...query,
            status: tab === "pending" ? "PENDING" : query.status,
          }}
        />
      ) : null}
      {tab === "overview" ? <Overview query={query} /> : null}
      {tab === "history" ? <History query={query} /> : null}
      {tab === "forms" ? <Forms /> : null}
    </>
  );
}

async function Overview({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const { actor } = await getViewer();
  const parsed = admissionOverviewQuerySchema.safeParse(query);
  const filters = parsed.success
    ? parsed.data
    : admissionOverviewQuerySchema.parse({});
  const [classes, data] = await Promise.all([
    listAdmissionClasses(actor),
    getAdmissionOverview(actor, filters),
  ]);
  const classOptions = [
    { value: "", label: t("m02AdmissionsAllClasses") },
    ...classes.map((row) => ({
      value: row.id,
      label: `${row.code} · ${row.name}`,
    })),
  ];
  return (
    <DataPanel>
      <AdmissionFilters
        tab="overview"
        fields={[
          {
            type: "select",
            name: "classId",
            label: t("m02AdmissionsClass"),
            value: filters.classId,
            options: classOptions,
          },
          {
            type: "date",
            name: "from",
            label: t("m02AdmissionsFrom"),
            value: filters.from,
          },
          {
            type: "date",
            name: "to",
            label: t("m02AdmissionsTo"),
            value: filters.to,
          },
        ]}
      />
      {data.totalApplications === 0 ? (
        <EmptyState title={t("m02AdmissionsNoApplications")} />
      ) : (
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric
            label={t("m02AdmissionsTotalApplications")}
            value={data.totalApplications}
          />
          {Object.entries(data.applications).map(([status, count]) => (
            <Metric
              key={status}
              label={t(`m02AdmissionsStatusApplication_${status}`)}
              value={count}
            />
          ))}
          <Metric
            label={t("m02AdmissionsPendingInvitationsCount")}
            value={data.pendingInvitations}
          />
          <Metric
            label={t("m02AdmissionsActiveHolds")}
            value={data.activeHolds}
          />
          <Metric label={t("m02AdmissionsWaitingCount")} value={data.waiting} />
          <Metric
            label={t("m02AdmissionsEnrolmentRate")}
            value={`${Math.round((data.enrolmentRate ?? 0) * 100)}%`}
          />
        </div>
      )}
    </DataPanel>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

async function History({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const parsed = admissionHistoryQuerySchema.safeParse(query);
  const filters = parsed.success
    ? parsed.data
    : admissionHistoryQuerySchema.parse({});
  const [classes, data] = await Promise.all([
    listAdmissionClasses(actor),
    listAdmissionHistory(actor, filters),
  ]);
  return (
    <DataPanel>
      <AdmissionFilters
        tab="history"
        fields={[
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
          {
            type: "select",
            name: "action",
            label: t("m02AdmissionsActionType"),
            value: filters.action,
            options: [
              { value: "", label: t("m02AdmissionsAll") },
              ...admissionHistoryActions.map((value) => ({
                value,
                label: t(`m02AdmissionsEvent_${value.replaceAll(".", "_")}`),
              })),
            ],
          },
          {
            type: "date",
            name: "from",
            label: t("m02AdmissionsFrom"),
            value: filters.from,
          },
          {
            type: "date",
            name: "to",
            label: t("m02AdmissionsTo"),
            value: filters.to,
          },
        ]}
      />
      {data.items.length ? (
        <ol className="divide-y">
          {data.items.map((row) => (
            <li key={row.id} className="grid gap-1 p-4">
              <strong>
                {t(`m02AdmissionsEvent_${row.action.replaceAll(".", "_")}`)}
              </strong>
              <span className="text-sm">
                {[row.code, row.className, row.actorName]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {row.reason ? (
                <span className="text-sm">{row.reason}</span>
              ) : null}
              <time className="text-xs text-muted-foreground">
                {formatDateTime(row.createdAt, locale, timeZone)}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState title={t("m02AdmissionsNoHistory")} />
      )}
      {data.nextCursor ? (
        <Link
          className={buttonVariants({ variant: "ghost" })}
          href={href("history", {
            classId: filters.classId,
            from: filters.from,
            to: filters.to,
            action: filters.action,
            cursor: data.nextCursor,
          })}
        >
          {t("m02AdmissionsLoadMore")}
        </Link>
      ) : null}
    </DataPanel>
  );
}

async function Forms() {
  const t = await getTranslations();
  const { actor } = await getViewer();
  const classes = await listAdmissionClasses(actor);
  return (
    <DataPanel>
      <div className="grid gap-2 p-4">
        <p>{t("m02AdmissionsSelectClassForm")}</p>
        {classes.map((row) => (
          <Link
            key={row.id}
            className={buttonVariants({ variant: "outline" })}
            href={`/giaovien/lop-hoc/${row.id}?tab=tuyen-sinh`}
          >
            {row.code} · {row.name}
          </Link>
        ))}
      </div>
    </DataPanel>
  );
}
