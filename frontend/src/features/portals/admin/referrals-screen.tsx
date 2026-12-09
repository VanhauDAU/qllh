import { getTranslations } from "next-intl/server";
import { UserPlus } from "lucide-react";
import { listAdminTeacherReferrals } from "@qllh/services";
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
import { PageHeader } from "../shared/page-header";
import { StatusBadge } from "../shared/status-badge";
import { getViewer } from "../shared/viewer";
import { ReferralActions } from "./referral-actions";
import type { SearchParams } from "./types";

const BASE = "/admin/referrals";

/** ADMIN-005→008: lời giới thiệu giáo viên chờ duyệt và lịch sử xử lý. */
export async function ReferralsScreen({ params }: { params: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const referrals = await listAdminTeacherReferrals(actor, {
    status: params.status,
  });
  return (
    <>
      <PageHeader
        title={t("navInvitations")}
        description={t("referralPageDescription")}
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
                ...["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map(
                  (value) => ({ value, label: t(`status_${value}`) }),
                ),
              ],
            },
          ]}
        />
        {referrals.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t("referralCandidate")}</TableHead>
                <TableHead>{t("workspaceName")}</TableHead>
                <TableHead>{t("referralReferrer")}</TableHead>
                <TableHead>{t("teacherStatusColumn")}</TableHead>
                <TableHead>{t("createdAt")}</TableHead>
                <TableHead className="pr-4 text-right">
                  <span className="sr-only">{t("teacherActionsColumn")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {referrals.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="pl-4">
                    <div className="font-medium">{item.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.email} · {item.phoneE164}
                    </div>
                  </TableCell>
                  <TableCell>{item.workspaceName}</TableCell>
                  <TableCell>
                    <div>{item.referrer.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.referrer.email}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge status={item.status} />
                      {item.reason ? (
                        <span
                          className="max-w-56 truncate text-xs text-muted-foreground"
                          title={item.reason}
                        >
                          {item.reason}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDateTime(item.createdAt, locale, timeZone)}
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    {item.status === "PENDING" ? (
                      <ReferralActions
                        referral={{
                          id: item.id,
                          name: item.name,
                          email: item.email,
                          workspaceName: item.workspaceName,
                        }}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState icon={UserPlus} title={t("referralEmpty")} />
        )}
      </DataPanel>
    </>
  );
}
