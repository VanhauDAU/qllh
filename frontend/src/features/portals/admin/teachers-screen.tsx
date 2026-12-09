import { getTranslations } from "next-intl/server";
import { GraduationCap } from "lucide-react";
import { searchTeachers } from "@qllh/services";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { formatBytes, formatDate } from "@/lib/format";
import { DataPanel, EmptyState } from "../shared/data-panel";
import { FilterBar } from "../shared/filter-bar";
import { ListPagination } from "../shared/list-pagination";
import { PageHeader } from "../shared/page-header";
import { StatusBadge } from "../shared/status-badge";
import { TeacherCreateDialog } from "../shared/teacher-request-form";
import { getViewer } from "../shared/viewer";
import { TeacherActions } from "./teacher-actions";
import type { SearchParams } from "./types";

const BASE = "/admin/teachers";

/** ADMIN-002/003/009/013/014/015: danh bạ và thao tác tài khoản giáo viên. */
export async function TeachersScreen({ params }: { params: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const result = await searchTeachers(actor, {
    query: params.q,
    status: params.status,
    source: params.source,
    createdFrom: params.from,
    createdTo: params.to,
    sort: params.sort,
    page: Number(params.page ?? 1),
  });
  const statusOptions = [
    "PENDING_ACTIVATION",
    "ACTIVE",
    "LOCKED",
    "DELETION_PENDING",
    "DELETED",
  ];
  return (
    <>
      <PageHeader
        title={t("navTeachers")}
        description={t("teacherPageDescription")}
        actions={<TeacherCreateDialog />}
      />
      <DataPanel>
        <FilterBar
          basePath={BASE}
          fields={[
            {
              type: "search",
              name: "q",
              label: t("teacherSearch"),
              value: params.q,
            },
            {
              type: "select",
              name: "status",
              label: t("teacherStatusColumn"),
              value: params.status,
              options: [
                { value: "", label: t("filterAll") },
                ...statusOptions.map((value) => ({
                  value,
                  label: t(`status_${value}`),
                })),
              ],
            },
            {
              type: "select",
              name: "source",
              label: t("teacherSource"),
              value: params.source,
              options: [
                { value: "", label: t("filterAll") },
                { value: "admin", label: t("teacherSourceAdmin") },
                { value: "referral", label: t("teacherSourceReferral") },
              ],
            },
            {
              type: "date",
              name: "from",
              label: t("filterFrom"),
              value: params.from,
            },
            {
              type: "date",
              name: "to",
              label: t("filterTo"),
              value: params.to,
            },
            {
              type: "select",
              name: "sort",
              label: t("sortBy"),
              value: params.sort,
              options: [
                { value: "", label: t("sortNewest") },
                { value: "oldest", label: t("sortOldest") },
                { value: "name", label: t("sortName") },
                { value: "storage", label: t("sortStorage") },
              ],
            },
          ]}
        />
        {result.items.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t("teacherColumn")}</TableHead>
                <TableHead>{t("teacherWorkspaceColumn")}</TableHead>
                <TableHead>{t("teacherStatusColumn")}</TableHead>
                <TableHead>{t("teacherSource")}</TableHead>
                <TableHead className="text-right">
                  {t("dashboardStorage")}
                </TableHead>
                <TableHead>{t("createdAt")}</TableHead>
                <TableHead className="w-12 pr-4">
                  <span className="sr-only">{t("teacherActionsColumn")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((teacher) => {
                const workspace = teacher.workspaces[0];
                const provisioning = workspace?.provisionings[0];
                return (
                  <TableRow key={teacher.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{teacher.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {teacher.email}
                        {teacher.phoneE164 ? ` · ${teacher.phoneE164}` : ""}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">
                        {workspace?.name ?? "—"}
                      </div>
                      {workspace ? (
                        <div className="text-xs text-muted-foreground">
                          /{workspace.slug}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={teacher.status} />
                        {teacher.accountLocks[0] ? (
                          <span
                            className="max-w-48 truncate text-xs text-muted-foreground"
                            title={teacher.accountLocks[0].reason}
                          >
                            {teacher.accountLocks[0].expiresAt
                              ? t("lockedUntil", {
                                  date: formatDate(
                                    teacher.accountLocks[0].expiresAt,
                                    locale,
                                    timeZone,
                                  ),
                                })
                              : teacher.accountLocks[0].reason}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {teacher.source === "referral"
                        ? t("teacherSourceReferral")
                        : t("teacherSourceAdmin")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatBytes(workspace?.usage?.readyBytes, locale)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(teacher.createdAt, locale, timeZone)}
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      <TeacherActions
                        teacher={{
                          id: teacher.id,
                          name: teacher.name,
                          email: teacher.email,
                          status: teacher.status,
                          workspace: workspace
                            ? { slug: workspace.slug, status: workspace.status }
                            : undefined,
                          provisioning: provisioning
                            ? {
                                id: provisioning.id,
                                status: provisioning.status,
                              }
                            : undefined,
                          locks: teacher.accountLocks.map((lock) => ({
                            id: lock.id,
                            reason: lock.reason,
                          })),
                        }}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <EmptyState
            icon={GraduationCap}
            title={t("teacherEmpty")}
            description={t("teacherEmptyHint")}
          />
        )}
        <ListPagination
          basePath={BASE}
          params={params}
          page={result.page}
          pageCount={result.pageCount}
          total={result.total}
        />
      </DataPanel>
    </>
  );
}
