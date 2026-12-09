import { getTranslations } from "next-intl/server";
import { Building2 } from "lucide-react";
import { searchWorkspaces } from "@qllh/services";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import {
  bytesToGib,
  formatBytes,
  formatDate,
  formatPercent,
  toNumber,
} from "@/lib/format";
import { DataPanel, EmptyState } from "../shared/data-panel";
import { FilterBar } from "../shared/filter-bar";
import { ListPagination } from "../shared/list-pagination";
import { PageHeader } from "../shared/page-header";
import { StatusBadge } from "../shared/status-badge";
import { UsageMeter } from "../shared/usage-meter";
import { getViewer } from "../shared/viewer";
import type { SearchParams } from "./types";
import { WorkspaceLimitsAction } from "./workspace-actions";

const BASE = "/admin/workspaces";

/**
 * WS-014/015/016: workspace là không gian của giáo viên, tách khỏi tài khoản.
 * Trang này chỉ quản lý hạn mức và theo dõi trạng thái/dung lượng.
 */
export async function WorkspacesScreen({ params }: { params: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const result = await searchWorkspaces(actor, {
    query: params.q,
    status: params.status,
    usage: params.usage,
    sort: params.sort,
    page: Number(params.page ?? 1),
  });
  return (
    <>
      <PageHeader
        title={t("navWorkspaces")}
        description={t("workspacePageDescription")}
      />
      <DataPanel>
        <FilterBar
          basePath={BASE}
          fields={[
            {
              type: "search",
              name: "q",
              label: t("workspaceSearch"),
              value: params.q,
            },
            {
              type: "select",
              name: "status",
              label: t("teacherStatusColumn"),
              value: params.status,
              options: [
                { value: "", label: t("filterAll") },
                ...["ACTIVE", "LOCKED", "CLOSURE_PENDING", "ARCHIVED"].map(
                  (value) => ({ value, label: t(`status_${value}`) }),
                ),
              ],
            },
            {
              type: "select",
              name: "usage",
              label: t("workspaceUsageFilter"),
              value: params.usage,
              options: [
                { value: "", label: t("filterAll") },
                { value: "warning", label: t("workspaceUsageWarning") },
                { value: "full", label: t("workspaceUsageFull") },
              ],
            },
            {
              type: "select",
              name: "sort",
              label: t("sortBy"),
              value: params.sort,
              options: [
                { value: "", label: t("sortStorage") },
                { value: "name", label: t("sortName") },
                { value: "newest", label: t("sortNewest") },
                { value: "oldest", label: t("sortOldest") },
              ],
            },
          ]}
        />
        {result.items.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">
                  {t("teacherWorkspaceColumn")}
                </TableHead>
                <TableHead>{t("workspaceOwner")}</TableHead>
                <TableHead>{t("teacherStatusColumn")}</TableHead>
                <TableHead>{t("dashboardStorage")}</TableHead>
                <TableHead>{t("workspaceLimits")}</TableHead>
                <TableHead className="pr-4 text-right">
                  <span className="sr-only">{t("teacherActionsColumn")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((workspace) => {
                const used =
                  toNumber(workspace.usage?.readyBytes) +
                  toNumber(workspace.usage?.reservedBytes);
                return (
                  <TableRow key={workspace.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{workspace.name}</div>
                      <div className="text-xs text-muted-foreground">
                        /{workspace.slug} ·{" "}
                        {formatDate(workspace.createdAt, locale, timeZone)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>{workspace.owner.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {workspace.owner.email}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={workspace.status} />
                        {workspace.closureEffectiveAt ? (
                          <span className="text-xs text-muted-foreground">
                            {t("workspaceClosesOn", {
                              date: formatDate(
                                workspace.closureEffectiveAt,
                                locale,
                                timeZone,
                              ),
                            })}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <UsageMeter
                        ratio={workspace.usageRatio}
                        label={t("dashboardStorage")}
                        detail={`${formatBytes(used, locale)} / ${formatBytes(workspace.limits?.storageBytes, locale)} · ${formatPercent(workspace.usageRatio, locale)}`}
                      />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {workspace.limits ? (
                        <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
                          <dt>{t("limitCourses")}</dt>
                          <dd className="tabular-nums">
                            {workspace.usage?.courseCount ?? 0}/
                            {workspace.limits.courseLimit}
                          </dd>
                          <dt>{t("limitClasses")}</dt>
                          <dd className="tabular-nums">
                            {workspace.usage?.classCount ?? 0}/
                            {workspace.limits.classLimit}
                          </dd>
                          <dt>{t("limitActiveStudents")}</dt>
                          <dd className="tabular-nums">
                            {workspace.usage?.studentCount ?? 0}/
                            {workspace.limits.activeStudentLimit}
                          </dd>
                        </dl>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      {workspace.limits && workspace.status !== "ARCHIVED" ? (
                        <WorkspaceLimitsAction
                          workspace={{
                            id: workspace.id,
                            name: workspace.name,
                            slug: workspace.slug,
                            limits: {
                              storageGib: bytesToGib(
                                workspace.limits.storageBytes,
                              ),
                              courseLimit: workspace.limits.courseLimit,
                              classLimit: workspace.limits.classLimit,
                              studentsPerClass:
                                workspace.limits.studentsPerClass,
                              activeStudentLimit:
                                workspace.limits.activeStudentLimit,
                              version: workspace.limits.version,
                            },
                          }}
                        />
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <EmptyState icon={Building2} title={t("workspaceEmpty")} />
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
