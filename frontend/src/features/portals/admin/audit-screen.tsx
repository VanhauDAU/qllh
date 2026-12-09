import { getTranslations } from "next-intl/server";
import { ScrollText } from "lucide-react";
import { listAuditEvents } from "@qllh/services";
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
import { AUDIT_ACTIONS, auditActionKey } from "./audit-actions";
import { PageHeader } from "../shared/page-header";
import { getViewer } from "../shared/viewer";
import type { SearchParams } from "./types";

const BASE = "/admin/audit";

/** ADMIN-031: nhật ký chỉ đọc và lọc; không có thao tác sửa/xóa. */
export async function AuditScreen({ params }: { params: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const result = await listAuditEvents(actor, {
    action: params.action,
    targetType: params.targetType,
    from: params.from,
    to: params.to,
    page: Number(params.page ?? 1),
  });
  return (
    <>
      <PageHeader
        title={t("navAudit")}
        description={t("auditPageDescription")}
      />
      <DataPanel>
        <FilterBar
          basePath={BASE}
          fields={[
            {
              type: "select",
              name: "action",
              label: t("auditActionFilter"),
              value: params.action,
              options: [
                { value: "", label: t("filterAll") },
                ...AUDIT_ACTIONS.map((value) => ({
                  value,
                  label: t(auditActionKey(value)),
                })),
              ],
            },
            {
              type: "select",
              name: "targetType",
              label: t("auditTarget"),
              value: params.targetType,
              options: [
                { value: "", label: t("filterAll") },
                ...result.targetTypes.map((value) => ({
                  value,
                  label: t.has(`auditTarget_${value}`)
                    ? t(`auditTarget_${value}`)
                    : value,
                })),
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
          ]}
        />
        {result.items.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t("auditTime")}</TableHead>
                <TableHead>{t("auditAction")}</TableHead>
                <TableHead>{t("auditActor")}</TableHead>
                <TableHead>{t("auditTarget")}</TableHead>
                <TableHead className="pr-4">{t("settingReason")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((event) => (
                <TableRow key={event.id}>
                  <TableCell className="pl-4 whitespace-nowrap text-muted-foreground tabular-nums">
                    {formatDateTime(event.createdAt, locale, timeZone)}
                  </TableCell>
                  <TableCell>
                    <span className="font-medium" title={event.action}>
                      {t.has(auditActionKey(event.action))
                        ? t(auditActionKey(event.action))
                        : event.action}
                    </span>
                  </TableCell>
                  <TableCell>
                    {event.actor ? (
                      <>
                        <div>{event.actor.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {event.actor.email}
                        </div>
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        {t("auditSystem")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div>
                      {t.has(`auditTarget_${event.targetType}`)
                        ? t(`auditTarget_${event.targetType}`)
                        : event.targetType}
                    </div>
                    {event.targetId ? (
                      <div
                        className="text-xs text-muted-foreground tabular-nums"
                        title={t("auditTargetId", { id: event.targetId })}
                      >
                        #{event.targetId.slice(0, 8)}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell
                    className="max-w-64 truncate pr-4 text-muted-foreground"
                    title={event.reason ?? undefined}
                  >
                    {event.reason ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState icon={ScrollText} title={t("auditEmpty")} />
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
