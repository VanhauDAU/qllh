import { getTranslations } from "next-intl/server";
import { HardDrive } from "lucide-react";
import {
  getM04StorageHealth,
  getStorageSummary,
  searchWorkspaces,
} from "@qllh/services";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { formatBytes, formatPercent, toNumber } from "@/lib/format";
import { AdminStorageHealth } from "@/features/m04/storage/admin-storage-health";
import { DataPanel, EmptyState } from "../shared/data-panel";
import { FilterBar } from "../shared/filter-bar";
import { ListPagination } from "../shared/list-pagination";
import { PageHeader } from "../shared/page-header";
import { UsageMeter } from "../shared/usage-meter";
import { getViewer } from "../shared/viewer";
import type { SearchParams } from "./types";

const BASE = "/admin/storage";

/** ADMIN-024: chỉ thống kê theo workspace/loại/quota, không mở nội dung tệp. */
export async function StorageScreen({ params }: { params: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const [summary, health, result] = await Promise.all([
    getStorageSummary(actor),
    getM04StorageHealth(actor),
    searchWorkspaces(actor, {
      query: params.q,
      usage: params.usage,
      sort: "usage",
      page: Number(params.page ?? 1),
    }),
  ]);
  const used = toNumber(summary.readyBytes) + toNumber(summary.reservedBytes);
  const quota = toNumber(summary.quotaBytes);
  const stats = [
    {
      label: t("storageUsedTotal"),
      value: formatBytes(used, locale),
      hint: t("storageQuotaTotal", { value: formatBytes(quota, locale) }),
    },
    {
      label: t("storageMedia"),
      value: formatBytes(summary.mediaBytes, locale),
    },
    {
      label: t("storageDocuments"),
      value: formatBytes(summary.documentBytes, locale),
    },
    {
      label: t("m04StorageJournal"),
      value: formatBytes(health.journalBytes, locale),
    },
    {
      label: t("storageSubmissions"),
      value: formatBytes(summary.submissionBytes, locale),
    },
  ];
  return (
    <>
      <PageHeader
        title={t("navStorage")}
        description={t("storagePageDescription")}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border bg-card p-4 shadow-xs"
          >
            <p className="text-sm text-muted-foreground">{stat.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {stat.value}
            </p>
            {stat.hint ? (
              <p className="mt-1 text-xs text-muted-foreground">{stat.hint}</p>
            ) : null}
          </div>
        ))}
      </div>
      <AdminStorageHealth health={health} locale={locale} timeZone={timeZone} />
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
              name: "usage",
              label: t("workspaceUsageFilter"),
              value: params.usage,
              options: [
                { value: "", label: t("filterAll") },
                { value: "warning", label: t("workspaceUsageWarning") },
                { value: "full", label: t("workspaceUsageFull") },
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
                <TableHead>{t("storageUsage")}</TableHead>
                <TableHead className="text-right">
                  {t("storageMedia")}
                </TableHead>
                <TableHead className="text-right">
                  {t("storageDocuments")}
                </TableHead>
                <TableHead className="text-right">
                  {t("m04StorageJournal")}
                </TableHead>
                <TableHead className="text-right">
                  {t("storageSubmissions")}
                </TableHead>
                <TableHead className="pr-4 text-right">
                  {t("storageReserved")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((workspace) => (
                <TableRow key={workspace.id}>
                  <TableCell className="pl-4">
                    <div className="font-medium">{workspace.name}</div>
                    <div className="text-xs text-muted-foreground">
                      /{workspace.slug}
                    </div>
                  </TableCell>
                  <TableCell>
                    <UsageMeter
                      ratio={workspace.usageRatio}
                      label={t("storageUsage")}
                      detail={`${formatBytes(workspace.usage?.readyBytes, locale)} / ${formatBytes(workspace.limits?.storageBytes, locale)} · ${formatPercent(workspace.usageRatio, locale)}`}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBytes(workspace.usage?.mediaBytes, locale)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBytes(workspace.usage?.documentBytes, locale)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBytes(workspace.usage?.journalBytes, locale)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBytes(workspace.usage?.submissionBytes, locale)}
                  </TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">
                    {formatBytes(workspace.usage?.reservedBytes, locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState icon={HardDrive} title={t("workspaceEmpty")} />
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
