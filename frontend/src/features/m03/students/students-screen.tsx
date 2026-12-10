import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  UsersRound,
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

const BASE = "/giaovien/hoc-vien";
const STATUSES = ["ACTIVE", "PAUSED", "WITHDRAWN", "COMPLETED"] as const;

/**
 * Trang Học viên của giáo viên: một trang, hai tab cùng kiểu (Danh sách,
 * Yêu cầu). Lọc qua URL như trang Tuyển sinh; thao tác nằm trong hộp thoại.
 */
export async function StudentsScreen({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale } = await getViewer();
  const [classes, requests] = await Promise.all([
    listAdmissionClasses(actor),
    listMembershipRequests(actor),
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
  return (
    <>
      <PageHeader
        title={t("m03StudentsTitle")}
        description={t("m03StudentsDescription")}
        actions={
          <div className="flex flex-wrap gap-2">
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
          </div>
        }
      />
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
  const [list, stats, tags] = await Promise.all([
    listStudents(actor, filters),
    studentStats(actor),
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
  }));
  const keep = Object.fromEntries(
    Object.entries({
      q: filters.q,
      classId: filters.classId,
      status: filters.status,
      tagId: filters.tagId,
    }).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  const statItems = [
    { label: t("m03StudentsStatPeople"), value: stats.students },
    {
      label: t("m03StudentsStatActive"),
      value: stats.memberships.ACTIVE ?? 0,
      href: `${BASE}?status=ACTIVE`,
    },
    {
      label: t("m03StudentsStatPaused"),
      value: stats.memberships.PAUSED ?? 0,
      href: `${BASE}?status=PAUSED`,
    },
  ];
  return (
    <div className="grid gap-4">
      {/* `<dl>` chỉ được chứa `<div>`/`<dt>`/`<dd>`: liên kết nằm trong `<dt>`
          và phủ kín thẻ bằng ::after để vẫn bấm được cả ô. */}
      <dl className="grid grid-cols-3 gap-3">
        {statItems.map((item) => (
          <div
            key={item.label}
            className={
              item.href
                ? "relative rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-muted has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50"
                : "rounded-xl border bg-card px-4 py-3"
            }
          >
            <dt className="text-xs text-muted-foreground">
              {item.href ? (
                <Link
                  href={item.href}
                  className="outline-none after:absolute after:inset-0 after:rounded-xl"
                >
                  {item.label}
                </Link>
              ) : (
                item.label
              )}
            </dt>
            <dd className="text-2xl font-semibold tabular-nums">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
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
          <StudentsTable rows={rows} />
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
