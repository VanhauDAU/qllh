import { getTranslations } from "next-intl/server";
import { UserPlus } from "lucide-react";
import { listOwnTeacherReferrals } from "@qllh/services";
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
import { PageHeader } from "../shared/page-header";
import { StatusBadge } from "../shared/status-badge";
import { TeacherRequestForm } from "../shared/teacher-request-form";
import { getViewer } from "../shared/viewer";

/** ADMIN-005→008 phía giáo viên: giới thiệu đồng nghiệp và theo dõi kết quả. */
export async function TeacherReferralsScreen() {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const referrals = await listOwnTeacherReferrals(actor);
  return (
    <>
      <PageHeader
        title={t("navReferTeacher")}
        description={t("teacherReferDescription")}
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <DataPanel title={t("teacherRefer")}>
          <div className="p-4">
            <TeacherRequestForm mode="referral" embedded />
          </div>
        </DataPanel>
        <DataPanel title={t("teacherReferHistory")}>
          {referrals.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">
                    {t("referralCandidate")}
                  </TableHead>
                  <TableHead>{t("teacherStatusColumn")}</TableHead>
                  <TableHead className="pr-4">{t("createdAt")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {referrals.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{item.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {item.email} · {item.workspaceName}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={item.status} />
                      {item.reason ? (
                        <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                          {item.reason}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="pr-4 text-muted-foreground">
                      {formatDateTime(item.createdAt, locale, timeZone)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState icon={UserPlus} title={t("referralEmpty")} />
          )}
        </DataPanel>
      </div>
    </>
  );
}
