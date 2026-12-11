"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { feeChoiceText } from "@/features/m02/tuition/summary";
import {
  AdmissionBadge,
  useFeeText,
} from "@/features/m02/admissions/admission-badge";
import { isCurrent, type Member } from "./types";

/**
 * Học phí (lát cắt M03): chỉ hiện phí đã chốt lúc vào lớp (`Receivable`),
 * ghi rõ "Chưa có sổ cái" — công nợ, đợt thu thuộc M06.
 */
export function FeesTab({ members }: { members: Member[] }) {
  const t = useTranslations();
  const feeText = useFeeText();
  const rows = [
    ...members.filter(isCurrent),
    ...members.filter((m) => !isCurrent(m)),
  ];
  return (
    <div className="grid gap-4">
      <p className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary/[0.05] px-4 py-3 text-sm">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          <span className="font-medium">{t("m03StudentsNoLedger")}.</span>{" "}
          <span className="text-muted-foreground">
            {t("m03StudentsNoLedgerHint")}
          </span>
        </span>
      </p>
      <DataPanel
        title={t("m03StudentsFeeSnapshot")}
        description={t("m03StudentsFeeSnapshotHint")}
      >
        {rows.length ? (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead className="pl-4">{t("m03StudentsClass")}</TableHead>
                <TableHead>{t("m03StudentsFeeSnapshot")}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {t("m03StudentsFeeChoice")}
                </TableHead>
                <TableHead className="pr-4">{t("m03StudentsStatus")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((member) => {
                const choice = member.fee
                  ? feeChoiceText(t, member.fee.policy, member.fee.choice)
                  : null;
                return (
                  <TableRow key={member.id}>
                    <TableCell className="pl-4 whitespace-normal">
                      <Link
                        href={`/giaovien/lop-hoc/${member.classId}`}
                        className="font-medium hover:text-primary hover:underline"
                      >
                        {member.className}
                      </Link>
                      <div className="font-mono text-xs text-muted-foreground">
                        {member.classCode}
                      </div>
                      {choice ? (
                        <div className="text-xs text-muted-foreground sm:hidden">
                          {choice}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-medium tabular-nums">
                      {member.fee
                        ? feeText(member.fee.originalFee, member.fee.unit)
                        : "—"}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {choice || "—"}
                    </TableCell>
                    <TableCell className="pr-4">
                      <AdmissionBadge
                        kind="Membership"
                        status={member.status}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <EmptyState
            mascot="empty"
            title={t("m03StudentsNoFees")}
            description={t("m03StudentsNoFeesHint")}
          />
        )}
      </DataPanel>
    </div>
  );
}
