"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";

type Entry = {
  entryId: string;
  applicationId: string;
  position: number;
  name: string;
  email: string;
  code: string | null;
  level: string | null;
  joinedAt: string;
};

/** INVITATION-034→036: thứ tự chờ; đổi vị trí phải ghi lý do (audit). */
export function WaitlistPanel({
  classId,
  entries,
}: {
  classId: string;
  entries: Entry[];
}) {
  const t = useTranslations();
  const [move, setMove] = useState<{
    entryId: string;
    afterEntryId: string | null;
  } | null>(null);
  const target = (index: number, direction: -1 | 1) => {
    // Đặt mục sau phần tử đứng trước vị trí mới (null = lên đầu hàng).
    const others = entries.filter((_, i) => i !== index);
    const newIndex = index + direction;
    return newIndex <= 0 ? null : others[newIndex - 1]!.entryId;
  };
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-14 pl-4">#</TableHead>
            <TableHead>{t("m02AdmissionsApplicant")}</TableHead>
            <TableHead className="hidden md:table-cell">
              {t("m02AdmissionsJoinedAt")}
            </TableHead>
            <TableHead className="pr-4 text-right">
              <span className="sr-only">{t("m02AdmissionsActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((entry, index) => (
            <TableRow key={entry.entryId}>
              <TableCell className="pl-4 tabular-nums">
                {entry.position}
              </TableCell>
              <TableCell>
                <Link
                  className="font-medium hover:underline"
                  href={`/giaovien/tuyen-sinh?tab=applications&classId=${classId}&status=WAITLISTED&id=${entry.applicationId}`}
                >
                  {entry.name}
                </Link>
                <div className="text-xs text-muted-foreground">
                  {entry.code} · {entry.email}
                </div>
              </TableCell>
              <TableCell className="hidden text-muted-foreground md:table-cell">
                {entry.joinedAt}
              </TableCell>
              <TableCell className="pr-4 text-right">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("m02AdmissionsMoveUp")}
                  disabled={index === 0}
                  onClick={() =>
                    setMove({
                      entryId: entry.entryId,
                      afterEntryId: target(index, -1),
                    })
                  }
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("m02AdmissionsMoveDown")}
                  disabled={index === entries.length - 1}
                  onClick={() =>
                    setMove({
                      entryId: entry.entryId,
                      afterEntryId: target(index, 1),
                    })
                  }
                >
                  <ArrowDown aria-hidden />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ActionDialog
        open={move !== null}
        onOpenChange={(value) => (value ? null : setMove(null))}
        title={t("m02AdmissionsReorder")}
        description={t("m02AdmissionsReorderHint")}
        submitLabel={t("m02AdmissionsReorder")}
        onSubmit={(form) =>
          apiRequest(`/api/m02/classes/${classId}/waitlist`, {
            method: "PATCH",
            body: { ...move, reason: String(form.get("reason") ?? "") },
          })
        }
      />
    </>
  );
}
