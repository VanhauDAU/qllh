import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ListOrdered, MailPlus } from "lucide-react";
import { invitationListQuerySchema } from "@qllh/domain";
import {
  getWaitlist,
  listAdmissionClasses,
  listInvitations,
} from "@qllh/services";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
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
import { PageHeader } from "@/features/portals/shared/page-header";
import { pickTab, SectionTabs } from "@/features/portals/shared/section-tabs";
import { getViewer } from "@/features/portals/shared/viewer";
import { AdmissionBadge, formatFee } from "../admission-badge";
import { InvitationActions } from "./invitation-actions";
import { InviteDialog } from "./invite-dialog";
import { WaitlistPanel } from "./waitlist-panel";

const statuses = [
  "PENDING",
  "ACCEPTED",
  "DECLINED",
  "EXPIRED",
  "REVOKED",
] as const;

/** M02-06 (INVITATION-001→047): lời mời và danh sách chờ của giáo viên. */
export async function InvitationsScreen({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const tabs = [
    { id: "invitations", label: t("m02AdmissionsInvitations"), icon: MailPlus },
    { id: "waitlist", label: t("m02AdmissionsWaitlist"), icon: ListOrdered },
  ] as const;
  const tab = pickTab(tabs, query.tab);
  const classes = await listAdmissionClasses(actor);
  const classOptions = classes.map((row) => ({
    id: row.id,
    label: `${row.code} · ${row.name}`,
    active: row.status === "ACTIVE",
    fee: formatFee(row.baseFee, locale),
  }));
  return (
    <>
      <PageHeader
        title={t("navClassInvites")}
        description={t("m02AdmissionsInvitationsDescription")}
        actions={
          <InviteDialog classes={classOptions.filter((row) => row.active)} />
        }
      />
      <SectionTabs tabs={tabs} active={tab} label={t("navClassInvites")} />
      {tab === "waitlist" ? (
        <WaitlistTab classId={query.classId} classes={classOptions} />
      ) : (
        <InvitationsTab
          query={query}
          classes={classOptions}
          actor={actor}
          locale={locale}
          timeZone={timeZone}
        />
      )}
    </>
  );
}

async function InvitationsTab({
  query,
  classes,
  actor,
  locale,
  timeZone,
}: {
  query: SearchParams;
  classes: { id: string; label: string }[];
  actor: Awaited<ReturnType<typeof getViewer>>["actor"];
  locale: string;
  timeZone: string;
}) {
  const t = await getTranslations();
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
  const more = new URLSearchParams(
    Object.entries({
      ...filters,
      cursor: list.nextCursor ?? undefined,
      limit: undefined,
    }).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && entry[1] !== "",
    ),
  ).toString();
  return (
    <DataPanel>
      <FilterBar
        basePath="/giaovien/loi-moi"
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
              ...classes.map((row) => ({ value: row.id, label: row.label })),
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
                  <div className="text-xs">{formatFee(row.fee, locale)}</div>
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
        <EmptyState icon={MailPlus} title={t("m02AdmissionsNoInvitations")} />
      )}
      {list.nextCursor ? (
        <div className="border-t p-3 text-center">
          <Link
            className={buttonVariants({ variant: "ghost" })}
            href={`/giaovien/loi-moi?${more}`}
          >
            {t("m02AdmissionsLoadMore")}
          </Link>
        </div>
      ) : null}
    </DataPanel>
  );
}

async function WaitlistTab({
  classId,
  classes,
}: {
  classId?: string;
  classes: { id: string; label: string }[];
}) {
  const t = await getTranslations();
  const { actor, locale, timeZone } = await getViewer();
  const selected = classes.find((row) => row.id === classId) ?? classes[0];
  const entries = selected ? await getWaitlist(actor, selected.id) : [];
  return (
    <DataPanel>
      <form
        action="/giaovien/loi-moi"
        method="GET"
        className="flex flex-wrap items-end gap-2 border-b p-3"
      >
        <input type="hidden" name="tab" value="waitlist" />
        <div className="grid gap-1">
          <label
            htmlFor="waitlist-class"
            className="text-xs text-muted-foreground"
          >
            {t("m02AdmissionsClass")}
          </label>
          <NativeSelect
            id="waitlist-class"
            name="classId"
            defaultValue={selected?.id}
            className="min-w-56"
          >
            {classes.map((row) => (
              <NativeSelectOption key={row.id} value={row.id}>
                {row.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          {t("m02AdmissionsView")}
        </Button>
      </form>
      {selected && entries.length ? (
        <WaitlistPanel
          classId={selected.id}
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
        />
      )}
    </DataPanel>
  );
}
