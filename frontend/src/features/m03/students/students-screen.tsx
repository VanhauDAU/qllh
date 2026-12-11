import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ChevronLeft,
  ChevronRight,
  CirclePause,
  Download,
  GraduationCap,
  Inbox,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { studentListQuery } from "@qllh/domain";
import {
  listAdmissionClasses,
  listMembershipRequests,
  listStudentTags,
  listStudents,
  studentStats,
} from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import type { SearchParams } from "@/features/portals/admin/types";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { FilterBar } from "@/features/portals/shared/filter-bar";
import { PageHeader } from "@/features/portals/shared/page-header";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import { getViewer } from "@/features/portals/shared/viewer";
import { formatDate, formatDateTime } from "@/lib/format";
import { feeText } from "@/features/m02/admissions/admission-badge";
import { AddStudentsDialog } from "@/features/m02/admissions/teacher/add-students-dialog";
import { RequestsTable, type RequestRow } from "./requests-table";
import { StudentsTable, type StudentRow } from "./students-table";
import { LiveRouterRefresh } from "@/features/realtime/use-live-refresh";

const BASE = "/giaovien/hoc-vien";
const STATUSES = ["ACTIVE", "PAUSED", "WITHDRAWN", "COMPLETED"] as const;

/**
 * Trang Học viên của giáo viên: bốn thẻ số liệu (mỗi thẻ là một bộ lọc nhanh),
 * hai tab cùng kiểu (Danh sách, Yêu cầu) dùng chung FilterBar. Lọc qua URL như
 * trang Tuyển sinh; thao tác nằm trong hộp thoại.
 */
export async function StudentsScreen({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale } = await getViewer();
  const [classes, requests, stats] = await Promise.all([
    listAdmissionClasses(actor),
    listMembershipRequests(actor),
    studentStats(actor),
  ]);
  const pending = requests.filter((row) => row.status === "PENDING").length;
  const tabs = [
    { id: "danh-sach", label: t("m03StudentsTabList"), icon: UsersRound },
    {
      id: "yeu-cau",
      label: t("m03StudentsRequests"),
      icon: Inbox,
      ...(pending ? { badge: String(pending) } : {}),
    },
  ];
  const tab = pickTab(tabs, query.tab);
  const classOptions = classes.map((row) => ({
    value: row.id,
    label: `${row.code} · ${row.name}`,
  }));
  const listStatus = tab === "danh-sach" ? query.status : undefined;
  const statItems: StatItem[] = [
    {
      key: "people",
      icon: UsersRound,
      label: t("m03StudentsStatPeople"),
      hint: t("m03StudentsStatPeopleHint", {
        count: stats.membershipTotal,
      }),
      value: stats.students,
      href: BASE,
      active: tab === "danh-sach" && !listStatus,
    },
    {
      key: "active",
      icon: GraduationCap,
      label: t("m03StudentsStatActive"),
      hint: t("m03StudentsStatActiveHint"),
      value: stats.memberships.ACTIVE ?? 0,
      href: `${BASE}?status=ACTIVE`,
      active: listStatus === "ACTIVE",
    },
    {
      key: "paused",
      icon: CirclePause,
      label: t("m03StudentsStatPaused"),
      hint: t("m03StudentsStatPausedHint"),
      value: stats.memberships.PAUSED ?? 0,
      href: `${BASE}?status=PAUSED`,
      active: listStatus === "PAUSED",
    },
    {
      key: "requests",
      icon: Inbox,
      label: t("m03StudentsStatRequests"),
      hint: pending
        ? t("m03StudentsStatRequestsHint")
        : t("m03StudentsStatRequestsNone"),
      value: pending,
      href: `${BASE}?tab=yeu-cau`,
      active: tab === "yeu-cau",
      attention: pending > 0,
    },
  ];
  return (
    <>
      {/* Realtime (ADR 0012): tải lại khi có thông báo liên quan. */}
      <LiveRouterRefresh topics={["membership"]} />
      <PageHeader
        title={t("m03StudentsTitle")}
        description={t("m03StudentsDescription")}
        actions={
          <>
            <a
              href="/api/m03/students/export.csv"
              className={buttonVariants({ variant: "outline" })}
            >
              <Download aria-hidden />
              {t("m03StudentsExport")}
            </a>
            <AddStudentsDialog
              classes={classes
                .filter((row) => row.status === "ACTIVE")
                .map((row) => ({
                  id: row.id,
                  label: `${row.code} · ${row.name}`,
                  fee: feeText(t, locale, row.baseFee, row.feeUnit),
                  baseFee: row.baseFee.toString(),
                  feePolicy: row.feePolicy,
                }))}
            />
          </>
        }
      />
      <StatCards items={statItems} />
      <SectionTabs
        tabs={tabs}
        active={tab}
        label={t("m03StudentsTitle")}
        variant="pills"
      />
      {tab === "danh-sach" ? (
        <ListTab query={query} classes={classOptions} />
      ) : (
        <RequestsTab query={query} requests={requests} />
      )}
    </>
  );
}

type StatItem = {
  key: string;
  icon: LucideIcon;
  label: string;
  hint: string;
  value: number;
  href: string;
  active: boolean;
  attention?: boolean;
};

/**
 * Bốn thẻ số liệu, mỗi thẻ là một bộ lọc nhanh. `<dl>` chỉ chứa
 * `<div>`/`<dt>`/`<dd>`: liên kết nằm trong `<dt>` và phủ cả thẻ bằng ::after.
 */
function StatCards({ items }: { items: StatItem[] }) {
  return (
    <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(
        ({ key, icon: Icon, label, hint, value, href, active, attention }) => (
          <div
            key={key}
            className={cn(
              "relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 rounded-2xl border bg-card p-4 shadow-xs transition-colors hover:border-primary/40 hover:bg-primary/[0.03] has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50",
              active &&
                "border-primary/60 bg-primary/[0.06] ring-1 ring-primary/30",
            )}
          >
            <dt className="col-span-2 flex items-center gap-3 text-sm font-medium text-muted-foreground">
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary",
                  attention &&
                    "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                )}
              >
                <Icon aria-hidden className="size-5" />
              </span>
              <Link
                href={href}
                aria-current={active ? "true" : undefined}
                className="min-w-0 truncate outline-none after:absolute after:inset-0 after:rounded-2xl"
              >
                {label}
              </Link>
            </dt>
            <dd className="col-start-2 text-2xl leading-tight font-semibold tabular-nums">
              {value}
            </dd>
            <dd className="col-start-2 mt-0.5 hidden truncate text-xs text-muted-foreground sm:block">
              {hint}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

async function ListTab({
  query,
  classes,
}: {
  query: SearchParams;
  classes: { value: string; label: string }[];
}) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const parsed = studentListQuery.safeParse(query);
  const filters = parsed.success ? parsed.data : studentListQuery.parse({});
  const [list, tags] = await Promise.all([
    listStudents(actor, filters),
    listStudentTags(actor),
  ]);
  const filtered = Boolean(
    filters.q || filters.classId || filters.status || filters.tagId,
  );
  const rows: StudentRow[] = list.items.map((item) => ({
    id: item.id,
    code: item.code,
    name: item.name,
    chineseName: item.chineseName,
    email: item.email,
    joinedAt: formatDate(item.joinedAt, locale, timeZone),
    classes: item.memberships
      .filter((m) => m.status === "ACTIVE" || m.status === "PAUSED")
      .map((m) => ({
        id: m.classId,
        label: m.className,
        status: m.status,
      })),
    pastClasses: item.memberships.filter(
      (m) => m.status !== "ACTIVE" && m.status !== "PAUSED",
    ).length,
    tags: item.tags.map((tag) => tag.label),
    attendance: item.attendance,
  }));
  const keep = Object.fromEntries(
    Object.entries({
      q: filters.q,
      classId: filters.classId,
      status: filters.status,
      tagId: filters.tagId,
    }).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return (
    <div className="grid gap-4">
      <DataPanel>
        <FilterBar
          basePath={BASE}
          fields={[
            {
              type: "search",
              name: "q",
              label: t("m03StudentsSearch"),
              value: filters.q,
            },
            {
              type: "select",
              name: "classId",
              label: t("m03StudentsClass"),
              value: filters.classId,
              options: [
                { value: "", label: t("m03StudentsAllClasses") },
                ...classes,
              ],
            },
            {
              type: "select",
              name: "status",
              label: t("m03StudentsStatus"),
              value: filters.status,
              options: [
                { value: "", label: t("m03StudentsAll") },
                ...STATUSES.map((status) => ({
                  value: status,
                  label: t(`m03StudentsStatus_${status}`),
                })),
              ],
            },
            ...(tags.length
              ? [
                  {
                    type: "select" as const,
                    name: "tagId",
                    label: t("m03StudentsTags"),
                    value: filters.tagId,
                    options: [
                      { value: "", label: t("m03StudentsAll") },
                      ...tags.map((tag) => ({
                        value: tag.id,
                        label: tag.label,
                      })),
                    ],
                  },
                ]
              : []),
          ]}
        />
        {rows.length ? (
          <StudentsTable rows={rows} locale={locale} />
        ) : (
          <EmptyState
            mascot={filtered ? "thinking" : "empty"}
            title={
              filtered ? t("m03StudentsNoMatch") : t("m03StudentsEmptyTitle")
            }
            description={
              filtered ? t("m03StudentsNoMatchHint") : t("m03StudentsEmptyHint")
            }
          />
        )}
        {filters.cursor || list.nextCursor ? (
          <div className="flex items-center justify-end gap-2 border-t px-4 py-3">
            {filters.cursor ? (
              <Link
                href={`${BASE}?${new URLSearchParams(keep)}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <ChevronLeft aria-hidden />
                {t("m03StudentsFirstPage")}
              </Link>
            ) : null}
            {list.nextCursor ? (
              <Link
                href={`${BASE}?${new URLSearchParams({ ...keep, cursor: list.nextCursor })}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {t("m03StudentsNextPage")}
                <ChevronRight aria-hidden />
              </Link>
            ) : null}
          </div>
        ) : null}
      </DataPanel>
    </div>
  );
}

type Requests = Awaited<ReturnType<typeof listMembershipRequests>>;

async function RequestsTab({
  query,
  requests,
}: {
  query: SearchParams;
  requests: Requests;
}) {
  const t = await getTranslations();
  const { locale, timeZone } = await getViewer();
  const status = query.status === "ALL" ? "ALL" : "PENDING";
  const visible = requests.filter(
    (row) => status === "ALL" || row.status === "PENDING",
  );
  const rows: RequestRow[] = visible.map((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    version: row.version,
    reason: row.reason,
    reviewReason: row.reviewReason,
    requestedStart: row.requestedStart
      ? formatDate(row.requestedStart, locale, "UTC")
      : null,
    expectedReturn: row.expectedReturn
      ? formatDate(row.expectedReturn, locale, "UTC")
      : null,
    createdAt: formatDateTime(row.createdAt, locale, timeZone),
    studentId: row.membership.student.id,
    studentName: row.membership.student.user?.name ?? "",
    studentCode: row.membership.student.code,
    classId: row.membership.classroom.id,
    classLabel: `${row.membership.classroom.code} · ${row.membership.classroom.name}`,
  }));
  return (
    <DataPanel>
      <FilterBar
        basePath={BASE}
        hidden={{ tab: "yeu-cau" }}
        fields={[
          {
            type: "select",
            name: "status",
            label: t("m03StudentsStatus"),
            value: status === "ALL" ? "ALL" : "",
            options: [
              { value: "", label: t("m03StudentsStatus_PENDING") },
              { value: "ALL", label: t("m03StudentsAll") },
            ],
          },
        ]}
      />
      {rows.length ? (
        <RequestsTable rows={rows} />
      ) : (
        <EmptyState
          icon={Inbox}
          title={t("m03StudentsRequestsEmpty")}
          description={t("m03StudentsRequestsEmptyHint")}
        />
      )}
    </DataPanel>
  );
}
