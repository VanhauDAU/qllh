import { getTranslations } from "next-intl/server";
import { Mail } from "lucide-react";
import { listEmailDeliveries } from "@qllh/services";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { formatDateTime } from "@/lib/format";
import { DataPanel, EmptyState } from "../shared/data-panel";
import { FilterBar } from "../shared/filter-bar";
import { ListPagination } from "../shared/list-pagination";
import { PageHeader } from "../shared/page-header";
import { StatusBadge } from "../shared/status-badge";
import { getViewer } from "../shared/viewer";
import type { SearchParams } from "./types";

const BASE = "/admin/email";
const STATUSES = [
  "PENDING",
  "SENT",
  "FAILED_RETRYABLE",
  "FAILED_FINAL",
  "SKIPPED",
] as const;

/** ADMIN-023: theo dõi gửi email; chỉ hiện địa chỉ đã che và mã lỗi. */
export async function EmailScreen({ params }: { params: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const result = await listEmailDeliveries(actor, {
    status: params.status,
    page: Number(params.page ?? 1),
  });
  return (
    <>
      <PageHeader
        title={t("navEmail")}
        description={t("emailPageDescription")}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {STATUSES.map((status) => (
          <div key={status} className="rounded-xl border bg-card p-4 shadow-xs">
            <StatusBadge status={status} />
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              {result.counts[status] ?? 0}
            </p>
          </div>
        ))}
      </div>
      <DataPanel>
        <FilterBar
          basePath={BASE}
          fields={[
            {
              type: "select",
              name: "status",
              label: t("teacherStatusColumn"),
              value: params.status,
              options: [
                { value: "", label: t("filterAll") },
                ...STATUSES.map((value) => ({
                  value,
                  label: t(`status_${value}`),
                })),
              ],
            },
          ]}
        />
        {result.items.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t("emailTemplate")}</TableHead>
                <TableHead>{t("emailRecipient")}</TableHead>
                <TableHead>{t("teacherStatusColumn")}</TableHead>
                <TableHead className="text-right">
                  {t("emailAttempts")}
                </TableHead>
                <TableHead>{t("emailError")}</TableHead>
                <TableHead className="pr-4">{t("emailUpdated")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="pl-4">
                    <span className="font-medium" title={item.templateKey}>
                      {t.has(
                        `emailTemplate_${item.templateKey.replace(/[.-]/g, "_")}`,
                      )
                        ? t(
                            `emailTemplate_${item.templateKey.replace(/[.-]/g, "_")}`,
                          )
                        : item.templateKey}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {item.recipientMask}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={item.status} />
                    {item.nextRetryAt && item.status === "FAILED_RETRYABLE" ? (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t("emailNextRetry", {
                          date: formatDateTime(
                            item.nextRetryAt,
                            locale,
                            timeZone,
                          ),
                        })}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {item.attempts}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {item.lastErrorCode
                      ? t.has(`err_${item.lastErrorCode}`)
                        ? t(`err_${item.lastErrorCode}`)
                        : item.lastErrorCode
                      : "—"}
                  </TableCell>
                  <TableCell className="pr-4 whitespace-nowrap text-muted-foreground tabular-nums">
                    {formatDateTime(item.updatedAt, locale, timeZone)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState icon={Mail} title={t("emailEmpty")} />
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
