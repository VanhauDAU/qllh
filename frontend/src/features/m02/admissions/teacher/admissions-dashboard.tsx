import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ChevronRight,
  History as HistoryIcon,
  Inbox,
  LayoutDashboard,
  ListOrdered,
  MailPlus,
  Settings2,
  type LucideIcon,
} from "lucide-react";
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
import { FilterBar } from "@/features/portals/shared/filter-bar";
import { PageHeader } from "@/features/portals/shared/page-header";
import { SectionTabs } from "@/features/portals/shared/section-tabs";
import { getViewer } from "@/features/portals/shared/viewer";
import { formatDateTime } from "@/lib/format";
import { feeText } from "../admission-badge";
import { ApplicationsTab } from "./applications-tab";
import { InvitationsTab, WaitlistTab } from "./invitations-tab";
import { AddStudentsDialog } from "./add-students-dialog";
import {
  ADMISSIONS_PATH,
  admissionsHref,
  resolveAdmissionsTab,
  type AdmissionsTab,
} from "./routes";
import { LiveRouterRefresh } from "@/features/realtime/use-live-refresh";

type ClassOption = { value: string; label: string };

/**
 * Trang Tuyển sinh của giáo viên (thiết kế 12.1): một nơi duy nhất cho đơn
 * đăng ký, danh sách chờ, lời mời và lịch sử. Mỗi tab một mục đích, cùng
 * một kiểu thanh lọc; form đăng ký cài trong từng lớp (tab Tuyển sinh của lớp).
 */
export async function AdmissionsDashboard({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale } = await getViewer();
  const tabs = [
    {
      id: "overview",
      label: t("m02AdmissionsTabOverview"),
      icon: LayoutDashboard,
    },
    {
      id: "applications",
      label: t("m02AdmissionsTabApplications"),
      icon: Inbox,
    },
    { id: "waitlist", label: t("m02AdmissionsWaitlist"), icon: ListOrdered },
    { id: "invitations", label: t("m02AdmissionsInvitations"), icon: MailPlus },
    { id: "history", label: t("m02AdmissionsTabHistory"), icon: HistoryIcon },
  ] satisfies { id: AdmissionsTab; label: string; icon: LucideIcon }[];
  const tab = resolveAdmissionsTab(query);
  const rows = await listAdmissionClasses(actor);
  const classes: ClassOption[] = rows.map((row) => ({
    value: row.id,
    label: `${row.code} · ${row.name}`,
  }));
  const inviteClasses = rows
    .filter((row) => row.status === "ACTIVE")
    .map((row) => ({
      id: row.id,
      label: `${row.code} · ${row.name}`,
      active: true,
      fee: feeText(t, locale, row.baseFee, row.feeUnit),
      baseFee: row.baseFee.toString(),
      feePolicy: row.feePolicy,
    }));
  return (
    <>
      {/* Realtime (ADR 0012): tải lại khi có thông báo liên quan. */}
      <LiveRouterRefresh topics={["admissions"]} />
      <PageHeader
        title={t("navAdmissions")}
        description={t("m02AdmissionsPageDescription")}
        actions={<AddStudentsDialog classes={inviteClasses} />}
      />
      <SectionTabs
        tabs={tabs}
        active={tab}
        label={t("navAdmissions")}
        variant="pills"
      />
      {tab === "overview" ? <Overview query={query} classes={classes} /> : null}
      {tab === "applications" ? (
        <ApplicationsTab query={query} classes={classes} />
      ) : null}
      {tab === "waitlist" ? (
        <WaitlistTab classId={query.classId} classes={classes} />
      ) : null}
      {tab === "invitations" ? (
        <InvitationsTab query={query} classes={classes} />
      ) : null}
      {tab === "history" ? <History query={query} classes={classes} /> : null}
    </>
  );
}

/** Tổng quan (ADMISSION-041): việc cần làm trước, số liệu chính sau. */
async function Overview({
  query,
  classes,
}: {
  query: SearchParams;
  classes: ClassOption[];
}) {
  const t = await getTranslations();
  const { actor } = await getViewer();
  const parsed = admissionOverviewQuerySchema.safeParse(query);
  const filters = parsed.success
    ? parsed.data
    : admissionOverviewQuerySchema.parse({});
  const data = await getAdmissionOverview(actor, filters);
  const scope = { classId: filters.classId };
  const pending = data.applications.PENDING ?? 0;
  const todos = [
    {
      icon: Inbox,
      count: pending,
      label: t("m02AdmissionsTodoPending", { count: pending }),
      href: admissionsHref("applications", { ...scope, status: "PENDING" }),
    },
    {
      icon: ListOrdered,
      count: data.waiting,
      label: t("m02AdmissionsTodoWaiting", { count: data.waiting }),
      href: admissionsHref("waitlist", scope),
    },
    {
      icon: MailPlus,
      count: data.pendingInvitations,
      label: t("m02AdmissionsTodoInvitations", {
        count: data.pendingInvitations,
      }),
      href: admissionsHref("invitations", { ...scope, status: "PENDING" }),
    },
  ].filter((item) => item.count > 0);
  const rate = Math.round((data.enrolmentRate ?? 0) * 100);
  const statuses = Object.entries(data.applications)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  return (
    <div className="grid gap-4">
      <DataPanel>
        <FilterBar
          basePath={ADMISSIONS_PATH}
          hidden={{ tab: "overview" }}
          fields={[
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
        <div className="p-4">
          <h2 className="mb-3 text-base font-semibold">
            {t("m02AdmissionsTodoTitle")}
          </h2>
          {todos.length ? (
            <ul className="grid gap-2">
              {todos.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <item.icon className="size-4" aria-hidden />
                    </span>
                    <span className="flex-1 font-medium">{item.label}</span>
                    <ChevronRight
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              {t("m02AdmissionsTodoNone")}
            </p>
          )}
        </div>
      </DataPanel>

      {data.totalApplications === 0 ? (
        <DataPanel>
          <EmptyState
            icon={Inbox}
            title={t("m02AdmissionsNoApplications")}
            description={t("m02AdmissionsNoApplicationsHint")}
          />
        </DataPanel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <DataPanel title={t("m02AdmissionsKeyNumbers")}>
            <div className="grid grid-cols-2 gap-3 p-4">
              <Metric
                label={t("m02AdmissionsTotalApplications")}
                value={data.totalApplications}
                href={admissionsHref("applications", scope)}
              />
              <Metric
                label={t("m02AdmissionsStatusApplication_ENROLLED")}
                value={data.applications.ENROLLED ?? 0}
                href={admissionsHref("applications", {
                  ...scope,
                  status: "ENROLLED",
                })}
              />
              <Metric
                label={t("m02AdmissionsActiveHolds")}
                value={data.activeHolds}
                href={admissionsHref("invitations", {
                  ...scope,
                  status: "PENDING",
                })}
              />
              <div className="rounded-lg border p-3">
                <p className="text-sm text-muted-foreground">
                  {t("m02AdmissionsEnrolmentRate")}
                </p>
                <p className="text-2xl font-semibold tabular-nums">{rate}%</p>
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
                  aria-hidden
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${rate}%` }}
                  />
                </div>
              </div>
            </div>
          </DataPanel>
          <DataPanel title={t("m02AdmissionsByStatus")}>
            <ul className="grid gap-1 p-2">
              {statuses.map(([status, count]) => (
                <li key={status}>
                  <Link
                    href={admissionsHref("applications", { ...scope, status })}
                    className="grid min-h-11 grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="truncate">
                      {t(`m02AdmissionsStatusApplication_${status}`)}
                    </span>
                    <span
                      className="h-1.5 overflow-hidden rounded-full bg-muted"
                      aria-hidden
                    >
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{
                          width: `${Math.round((count / data.totalApplications) * 100)}%`,
                        }}
                      />
                    </span>
                    <span className="font-medium tabular-nums">{count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </DataPanel>
        </div>
      )}

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <Settings2 className="size-4" aria-hidden />
        {t("m02AdmissionsFormsHint")}
        <Link
          href="/giaovien/lop-hoc"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          {t("m02AdmissionsOpenClasses")}
        </Link>
      </p>
    </div>
  );
}

function Metric({
  label,
  value,
  href,
}: {
  label: string;
  value: number;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-lg border p-3 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
    </Link>
  );
}

/** Lịch sử xử lý (ADMISSION-045): dòng thời gian theo workspace của actor. */
async function History({
  query,
  classes,
}: {
  query: SearchParams;
  classes: ClassOption[];
}) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const parsed = admissionHistoryQuerySchema.safeParse(query);
  const filters = parsed.success
    ? parsed.data
    : admissionHistoryQuerySchema.parse({});
  const data = await listAdmissionHistory(actor, filters);
  return (
    <DataPanel>
      <FilterBar
        basePath={ADMISSIONS_PATH}
        hidden={{ tab: "history" }}
        fields={[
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
            <li
              key={row.id}
              className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-medium">
                  {t(`m02AdmissionsEvent_${row.action.replaceAll(".", "_")}`)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {[row.code, row.className, row.actorName]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {row.reason ? (
                  <p className="text-sm break-words">{row.reason}</p>
                ) : null}
              </div>
              <time className="text-xs text-muted-foreground sm:text-right">
                {formatDateTime(row.createdAt, locale, timeZone)}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState icon={HistoryIcon} title={t("m02AdmissionsNoHistory")} />
      )}
      {data.nextCursor ? (
        <div className="border-t p-3 text-center">
          <Link
            className={buttonVariants({ variant: "ghost" })}
            href={admissionsHref("history", {
              classId: filters.classId,
              from: filters.from,
              to: filters.to,
              action: filters.action,
              cursor: data.nextCursor,
            })}
          >
            {t("m02AdmissionsLoadMore")}
          </Link>
        </div>
      ) : null}
    </DataPanel>
  );
}
