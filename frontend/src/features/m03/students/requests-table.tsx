"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";

export type RequestRow = {
  id: string;
  kind: "PAUSE" | "RETURN" | "WITHDRAW";
  status: string;
  version: number;
  reason: string | null;
  reviewReason: string | null;
  requestedStart: string | null;
  expectedReturn: string | null;
  createdAt: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  classId: string;
  classLabel: string;
};

const kindLabel = {
  PAUSE: "m03StudentsRequestPause",
  RETURN: "m03StudentsRequestReturn",
  WITHDRAW: "m03StudentsRequestWithdraw",
} as const;

const statusTone: Record<string, string> = {
  PENDING:
    "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  APPROVED: "bg-accent text-accent-foreground",
  REJECTED: "bg-destructive/10 text-destructive",
};

/** Yêu cầu tạm nghỉ / quay lại / thôi học của học viên; duyệt trong hộp thoại. */
export function RequestsTable({ rows }: { rows: RequestRow[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [review, setReview] = useState<{
    row: RequestRow;
    decision: "approve" | "reject";
  } | null>(null);

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{t("m03StudentsStudent")}</TableHead>
            <TableHead>{t("m03StudentsRequestKind")}</TableHead>
            <TableHead className="hidden md:table-cell">
              {t("m03StudentsRequestReason")}
            </TableHead>
            <TableHead className="hidden lg:table-cell">
              {t("m03StudentsRequestSent")}
            </TableHead>
            <TableHead className="pr-4 text-right">
              <span className="sr-only">{t("m03StudentsActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="pl-4">
                <Link
                  href={`/giaovien/hoc-vien/${row.studentId}`}
                  className="font-medium hover:underline"
                >
                  {row.studentName}
                </Link>
                <div className="text-xs text-muted-foreground">
                  <span className="font-mono">{row.studentCode}</span> ·{" "}
                  {row.classLabel}
                </div>
              </TableCell>
              <TableCell>
                <div className="font-medium">{t(kindLabel[row.kind])}</div>
                <div className="text-xs text-muted-foreground">
                  {[
                    row.requestedStart
                      ? t("m03StudentsFromDate", { date: row.requestedStart })
                      : null,
                    row.expectedReturn
                      ? t("m03StudentsReturnDate", { date: row.expectedReturn })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </TableCell>
              <TableCell className="hidden max-w-xs text-sm whitespace-normal text-muted-foreground md:table-cell">
                {row.reason || "—"}
              </TableCell>
              <TableCell className="hidden text-muted-foreground lg:table-cell">
                {row.createdAt}
              </TableCell>
              <TableCell className="pr-4 text-right">
                {row.status === "PENDING" ? (
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      onClick={() => setReview({ row, decision: "approve" })}
                    >
                      <Check aria-hidden />
                      {t("m03StudentsApprove")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setReview({ row, decision: "reject" })}
                    >
                      <X aria-hidden />
                      {t("m03StudentsReject")}
                    </Button>
                  </div>
                ) : (
                  <Badge
                    variant="secondary"
                    className={cn(
                      "border-transparent",
                      statusTone[row.status] ??
                        "bg-muted text-muted-foreground",
                    )}
                  >
                    {t(`m03StudentsStatus_${row.status}`)}
                  </Badge>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {review ? (
        <ActionDialog
          open
          onOpenChange={(open) => !open && setReview(null)}
          title={t(
            review.decision === "approve"
              ? "m03StudentsApproveTitle"
              : "m03StudentsRejectTitle",
            {
              kind: t(kindLabel[review.row.kind]).toLowerCase(),
              name: review.row.studentName,
            },
          )}
          description={t(
            review.decision === "approve"
              ? review.row.kind === "PAUSE"
                ? "m03StudentsPauseHint"
                : review.row.kind === "RETURN"
                  ? "m03StudentsReturnHint"
                  : "m03StudentsWithdrawHint"
              : "m03StudentsRejectHint",
          )}
          submitLabel={t(
            review.decision === "approve"
              ? "m03StudentsApprove"
              : "m03StudentsReject",
          )}
          destructive={review.decision === "reject"}
          successText={t("m03StudentsReviewed")}
          onSubmit={async (form) => {
            const result = await apiRequest(
              `/api/m03/membership-requests/${review.row.id}/${review.decision}`,
              {
                body: {
                  expectedVersion: review.row.version,
                  reviewReason: String(form.get("reason") ?? ""),
                  ...(review.decision === "approve" &&
                  review.row.kind === "PAUSE"
                    ? { keepSeat: form.get("keepSeat") === "on" }
                    : {}),
                },
              },
            );
            if (result.ok) router.refresh();
            return result;
          }}
        >
          {review.decision === "approve" && review.row.kind === "PAUSE" ? (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="keepSeat"
                defaultChecked
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <span className="font-medium">{t("m03StudentsKeepSeat")}</span>
                <span className="block text-muted-foreground">
                  {t("m03StudentsKeepSeatHint")}
                </span>
              </span>
            </label>
          ) : null}
        </ActionDialog>
      ) : null}
    </>
  );
}
