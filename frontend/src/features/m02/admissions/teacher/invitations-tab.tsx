import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ListOrdered, MailPlus } from "lucide-react";
import { invitationListQuerySchema } from "@qllh/domain";
import { getWaitlist, listInvitations } from "@qllh/services";
import { buttonVariants } from "@qllh/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { formatDateTime } from "@/lib/format";
import type { SearchParams } from "@/features/portals/admin/types";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { FilterBar } from "@/features/portals/shared/filter-bar";
import { getViewer } from "@/features/portals/shared/viewer";
import { AdmissionBadge, feeText } from "../admission-badge";
import { InvitationActions } from "./invitation-actions";
import { ADMISSIONS_PATH, admissionsHref } from "./routes";
import { WaitlistPanel } from "./waitlist-panel";

const statuses = [
  "PENDING",
  "ACCEPTED",
  "DECLINED",
  "EXPIRED",
  "REVOKED",
] as const;

/** M02-06 (INVITATION-001→047): tab Lời mời của trang Tuyển sinh. */
export async function InvitationsTab({
  query,
  classes,
}: {
  query: SearchParams;
  classes: { value: string; label: string }[];
}) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const parsed = invitationListQuerySchema.safeParse({
    classId: query.classId || undefined,
    status: query.status || undefined,
    q: query.q || undefined,
    cursor: query.cursor || undefined,
  });
  const filters = parsed.success
    ? parsed.data
    : invitationListQuerySchema.parse({});
  const list = await listInvitations(actor, filters);
  return (
    <DataPanel>
      <FilterBar
        basePath={ADMISSIONS_PATH}
        hidden={{ tab: "invitations" }}
        fields={[
          {
            type: "search",
            name: "q",
            label: t("m02AdmissionsSearchInvitations"),
            value: filters.q,
          },
          {
            type: "select",
            name: "classId",
            label: t("m02AdmissionsClass"),
            value: filters.classId,
            options: [
              { value: "", label: t("m02AdmissionsAllClasses") },
              ...classes,
            ],
          },
          {
            type: "select",
            name: "status",
            label: t("m02AdmissionsStatus"),
            value: filters.status,
            options: [
              { value: "", label: t("m02AdmissionsAll") },
              ...statuses.map((value) => ({
                value,
                label: t(`m02AdmissionsStatusInvitation_${value}`),
              })),
            ],
          },
        ]}
      />
      {list.items.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">
                {t("m02AdmissionsRecipient")}
              </TableHead>
              <TableHead className="hidden md:table-cell">
                {t("m02AdmissionsClass")}
              </TableHead>
              <TableHead>{t("m02AdmissionsStatus")}</TableHead>
              <TableHead className="hidden lg:table-cell">
                {t("m02AdmissionsExpiresAt")}
              </TableHead>
              <TableHead className="pr-4 text-right">
                <span className="sr-only">{t("m02AdmissionsActions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.items.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="pl-4">
                  <div className="font-medium">
                    {row.recipientName ?? row.email}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {row.code} · {row.email} ·{" "}
                    {t(`m02AdmissionsSource_${row.source}`)}
                  </div>
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {row.classCode} · {row.className}
                  <div className="text-xs">
                    {feeText(
                      t,
                      locale,
                      row.fee,
                      row.feeUnit,
                      row.feePackageSessions,
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <AdmissionBadge kind="Invitation" status={row.status} />
                  {row.status === "PENDING" ? (
                    <div className="mt-1 text-xs text-muted-foreground">
                      {t(`m02AdmissionsDelivery_${row.deliveryStatus}`)}
                      {row.manualResendCount
                        ? ` · ${t("m02AdmissionsResentCount", { count: row.manualResendCount })}`
                        : ""}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatDateTime(row.expiresAt, locale, timeZone)}
                </TableCell>
                <TableCell className="pr-4 text-right">
                  {row.status === "PENDING" ? (
                    <InvitationActions
                      id={row.id}
                      email={row.email}
                      name={row.recipientName}
                    />
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState
          icon={MailPlus}
          title={t("m02AdmissionsNoInvitations")}
          description={t("m02AdmissionsNoInvitationsHint")}
        />
      )}
      {list.nextCursor ? (
        <div className="border-t p-3 text-center">
          <Link
            className={buttonVariants({ variant: "ghost" })}
            href={admissionsHref("invitations", {
              classId: filters.classId,
              status: filters.status,
              q: filters.q,
              cursor: list.nextCursor,
            })}
          >
            {t("m02AdmissionsLoadMore")}
          </Link>
        </div>
      ) : null}
    </DataPanel>
  );
}

/** Tab Danh sách chờ: xem và sắp thứ tự người chờ theo từng lớp. */
export async function WaitlistTab({
  classId,
  classes,
}: {
  classId?: string;
  classes: { value: string; label: string }[];
}) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const selected = classes.find((row) => row.value === classId) ?? classes[0];
  const entries = selected ? await getWaitlist(actor, selected.value) : [];
  return (
    <DataPanel>
      <FilterBar
        basePath={ADMISSIONS_PATH}
        hidden={{ tab: "waitlist" }}
        fields={[
          {
            type: "select",
            name: "classId",
            label: t("m02AdmissionsClass"),
            // Chỉ coi là đang lọc khi người dùng đã chọn lớp (mặc định lớp đầu).
            value: classId,
            options: classes,
          },
        ]}
      />
      {selected && entries.length ? (
        <WaitlistPanel
          classId={selected.value}
          entries={entries.map((entry) => ({
            entryId: entry.entryId,
            applicationId: entry.applicationId,
            position: entry.position,
            name: entry.name,
            email: entry.email,
            code: entry.code,
            level: entry.level,
            joinedAt: formatDateTime(entry.joinedAt, locale, timeZone),
          }))}
        />
      ) : (
        <EmptyState
          icon={ListOrdered}
          title={t("m02AdmissionsWaitlistEmpty")}
          description={t("m02AdmissionsWaitlistEmptyHint")}
        />
      )}
    </DataPanel>
  );
}
