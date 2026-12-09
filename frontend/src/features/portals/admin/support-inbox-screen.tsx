import { getTranslations } from "next-intl/server";
import { LifeBuoy } from "lucide-react";
import { listSupportRequests } from "@qllh/services";
import { formatDateTime } from "@/lib/format";
import { DataPanel, EmptyState } from "../shared/data-panel";
import { FilterBar } from "../shared/filter-bar";
import { ListPagination } from "../shared/list-pagination";
import { MediaLink } from "../shared/media-link";
import { PageHeader } from "../shared/page-header";
import { StatusBadge } from "../shared/status-badge";
import { getViewer } from "../shared/viewer";
import { SupportStatusSelect } from "./support-status";
import type { SearchParams } from "./types";

const BASE = "/admin/support";

/** ADMIN-029: hộp thư hỗ trợ; chỉ hiện nội dung và ảnh người dùng đã gửi. */
export async function SupportInboxScreen({ params }: { params: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const result = await listSupportRequests(actor, {
    status: params.status,
    page: Number(params.page ?? 1),
  });
  return (
    <>
      <PageHeader
        title={t("navSupportRequests")}
        description={t("supportInboxDescription")}
      />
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
                ...["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map(
                  (value) => ({ value, label: t(`status_${value}`) }),
                ),
              ],
            },
          ]}
        />
        {result.items.length ? (
          <ul className="divide-y">
            {result.items.map((item) => (
              <li
                key={item.id}
                className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_12rem]"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium">{item.subject}</h3>
                    <StatusBadge status={item.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {item.requester.name} · {item.requester.email} ·{" "}
                    {t(`role_${item.requester.role}`)} ·{" "}
                    {formatDateTime(item.createdAt, locale, timeZone)}
                  </p>
                  <details className="group text-sm">
                    <summary className="cursor-pointer text-primary select-none">
                      {t("supportShowContent")}
                    </summary>
                    <p className="mt-2 whitespace-pre-wrap text-muted-foreground">
                      {item.content}
                    </p>
                  </details>
                  {item.attachments.length ? (
                    <div className="flex flex-wrap gap-2">
                      {item.attachments.map((attachment, index) =>
                        attachment.mediaAsset.status === "READY" ? (
                          <MediaLink
                            key={attachment.mediaAssetId}
                            assetId={attachment.mediaAssetId}
                            label={t("supportAttachmentN", { n: index + 1 })}
                          />
                        ) : (
                          <StatusBadge
                            key={attachment.mediaAssetId}
                            status={attachment.mediaAsset.status}
                          />
                        ),
                      )}
                    </div>
                  ) : null}
                </div>
                <SupportStatusSelect requestId={item.id} status={item.status} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={LifeBuoy} title={t("supportInboxEmpty")} />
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
