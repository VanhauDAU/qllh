"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { AdmissionBadge } from "../admission-badge";
import { useBulkSummary } from "./bulk-summary";

export type ApplicationRow = {
  id: string;
  code: string | null;
  status: string;
  name: string;
  email: string;
  phone: string;
  level: string | null;
  classLabel: string;
  submittedAt: string;
  waitlistPosition: number | null;
  href: string;
  selected: boolean;
};

type BulkResult = { results: { applicationId: string; outcome: string }[] };

/** Bảng đơn có chọn nhiều để duyệt / đưa vào chờ / từ chối hàng loạt (≤50). */
export function ApplicationsTable({ rows }: { rows: ApplicationRow[] }) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const summary = useBulkSummary();
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const selectable = rows.filter(
    (row) => row.status === "PENDING" || row.status === "WAITLISTED",
  );
  const all =
    selectable.length > 0 &&
    selectable.every((row) => selected.includes(row.id));

  async function bulk(
    action: "APPROVE" | "WAITLIST" | "REJECT",
    extra: Record<string, unknown> = {},
  ) {
    const result = await apiRequest<BulkResult>("/api/m02/applications/bulk", {
      body: { action, applicationIds: selected, ...extra },
    });
    if (result.ok) {
      summary(result.data.results);
      setSelected([]);
    }
    return result;
  }

  async function run(action: "APPROVE" | "WAITLIST") {
    setPending(true);
    const result = await bulk(action);
    setPending(false);
    if (!result.ok) toast.error(errorText(result.code));
    router.refresh();
  }

  return (
    <>
      {selected.length ? (
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-4 py-2 text-sm">
          <span className="mr-auto">
            {t("m02AdmissionsSelected", { count: selected.length })}
          </span>
          <Button
            size="sm"
            disabled={pending}
            onClick={() => void run("APPROVE")}
          >
            {t("m02AdmissionsApprove")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => void run("WAITLIST")}
          >
            {t("m02AdmissionsMoveToWaitlist")}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={pending}
            onClick={() => setRejectOpen(true)}
          >
            {t("m02AdmissionsReject")}
          </Button>
        </div>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 pl-4">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                aria-label={t("m02AdmissionsSelectAll")}
                checked={all}
                disabled={!selectable.length}
                onChange={(event) =>
                  setSelected(
                    event.target.checked ? selectable.map((row) => row.id) : [],
                  )
                }
              />
            </TableHead>
            <TableHead>{t("m02AdmissionsApplicant")}</TableHead>
            <TableHead className="hidden md:table-cell">
              {t("m02AdmissionsClass")}
            </TableHead>
            <TableHead>{t("m02AdmissionsStatus")}</TableHead>
            <TableHead className="hidden pr-4 lg:table-cell">
              {t("m02AdmissionsSubmittedAt")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const canSelect =
              row.status === "PENDING" || row.status === "WAITLISTED";
            return (
              <TableRow
                key={row.id}
                className={cn(row.selected && "bg-muted/60")}
              >
                <TableCell className="pl-4">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    aria-label={t("m02AdmissionsSelectRow", { name: row.name })}
                    disabled={!canSelect}
                    checked={selected.includes(row.id)}
                    onChange={(event) =>
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, row.id]
                          : current.filter((id) => id !== row.id),
                      )
                    }
                  />
                </TableCell>
                <TableCell>
                  <Link
                    href={row.href}
                    scroll={false}
                    className="font-medium hover:underline"
                  >
                    {row.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {row.code} · {row.email}
                  </div>
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {row.classLabel}
                </TableCell>
                <TableCell>
                  <AdmissionBadge kind="Application" status={row.status} />
                  {row.waitlistPosition ? (
                    <div className="mt-1 text-xs text-muted-foreground">
                      {t("m02AdmissionsWaitlistPosition", {
                        position: row.waitlistPosition,
                      })}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell className="hidden pr-4 text-muted-foreground lg:table-cell">
                  {row.submittedAt}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <ActionDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title={t("m02AdmissionsRejectSelected", { count: selected.length })}
        description={t("m02AdmissionsRejectHint")}
        submitLabel={t("m02AdmissionsReject")}
        destructive
        reasonHint={t("m02AdmissionsInternalReasonHint")}
        onSubmit={(form) =>
          bulk("REJECT", {
            internalReason: String(form.get("reason") ?? ""),
            publicReason:
              String(form.get("publicReason") ?? "").trim() || undefined,
          })
        }
      >
        <Field>
          <FieldLabel htmlFor="bulk-public-reason">
            {t("m02AdmissionsPublicReason")}
          </FieldLabel>
          <Textarea
            id="bulk-public-reason"
            name="publicReason"
            rows={2}
            maxLength={1000}
          />
        </Field>
      </ActionDialog>
    </>
  );
}
