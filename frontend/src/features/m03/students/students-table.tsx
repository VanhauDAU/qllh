"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Download, Tag, X } from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { toast } from "@qllh/ui/components/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { AdmissionBadge } from "@/features/m02/admissions/admission-badge";
import {
  AttendanceMeter,
  StudentAvatar,
  type AttendanceSummary,
} from "./student-parts";

export type StudentRow = {
  id: string;
  code: string;
  name: string;
  chineseName: string | null;
  email: string | null;
  joinedAt: string;
  classes: { id: string; label: string; status: string }[];
  pastClasses: number;
  tags: string[];
  attendance: AttendanceSummary | null;
};

/** Bảng học viên: chọn nhiều để gắn nhãn hoặc xuất CSV phần đã chọn. */
export function StudentsTable({
  rows,
  locale,
}: {
  rows: StudentRow[];
  locale: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const [selected, setSelected] = useState<string[]>([]);
  const [tagOpen, setTagOpen] = useState(false);
  const all = rows.length > 0 && rows.every((row) => selected.includes(row.id));

  async function exportSelected() {
    const result = await apiRequest<string>("/api/m03/students/bulk", {
      body: { action: "EXPORT", studentIds: selected },
    });
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    const url = URL.createObjectURL(
      new Blob([result.data], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "hoc-vien.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      {selected.length ? (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-primary/[0.06] px-4 py-2 text-sm backdrop-blur">
          <span className="mr-auto font-medium">
            {t("m03StudentsSelectedCount", { count: selected.length })}
          </span>
          <Button size="sm" onClick={() => setTagOpen(true)}>
            <Tag aria-hidden />
            {t("m03StudentsApplyTags")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void exportSelected()}
          >
            <Download aria-hidden />
            {t("m03StudentsExportSelected")}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("m03StudentsClearSelection")}
            onClick={() => setSelected([])}
          >
            <X aria-hidden />
          </Button>
        </div>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/30 hover:bg-muted/30">
            <TableHead className="w-10 pl-4">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                aria-label={t("m03StudentsSelectAll")}
                checked={all}
                onChange={(event) =>
                  setSelected(
                    event.target.checked ? rows.map((row) => row.id) : [],
                  )
                }
              />
            </TableHead>
            <TableHead>{t("m03StudentsStudent")}</TableHead>
            <TableHead className="hidden md:table-cell">
              {t("m03StudentsCurrentClasses")}
            </TableHead>
            <TableHead className="hidden md:table-cell">
              {t("m03AttendanceRateShort")}
            </TableHead>
            <TableHead className="hidden xl:table-cell">
              {t("m03StudentsTags")}
            </TableHead>
            <TableHead className="hidden pr-4 lg:table-cell">
              {t("m03StudentsJoined")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={row.id}
              className={cn(
                "align-top md:align-middle",
                selected.includes(row.id) && "bg-primary/[0.05]",
              )}
            >
              <TableCell className="pt-4 pl-4 md:pt-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  aria-label={t("m03StudentsSelectRow", { name: row.name })}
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
              <TableCell className="max-w-0 py-3 whitespace-normal md:max-w-none">
                <div className="flex min-w-0 items-center gap-3">
                  <StudentAvatar name={row.name} />
                  <div className="min-w-0">
                    <Link
                      href={`/giaovien/hoc-vien/${row.id}`}
                      className="font-medium break-words hover:text-primary hover:underline"
                    >
                      {row.name}
                      {row.chineseName ? (
                        <span className="ml-1.5 font-normal text-muted-foreground">
                          {row.chineseName}
                        </span>
                      ) : null}
                    </Link>
                    <div className="truncate text-xs text-muted-foreground">
                      <span className="font-mono">{row.code}</span>
                      {row.email ? ` · ${row.email}` : null}
                    </div>
                  </div>
                </div>
                {/* Điện thoại: lớp và chuyên cần gộp dưới tên, không tràn ngang. */}
                <div className="mt-2 grid gap-1.5 pl-12 md:hidden">
                  <ClassChips row={row} />
                  <AttendanceMeter
                    summary={row.attendance}
                    locale={locale}
                    compact
                  />
                </div>
              </TableCell>
              <TableCell className="hidden whitespace-normal md:table-cell">
                <ClassChips row={row} />
              </TableCell>
              <TableCell className="hidden md:table-cell">
                <AttendanceMeter summary={row.attendance} locale={locale} />
              </TableCell>
              <TableCell className="hidden whitespace-normal xl:table-cell">
                {row.tags.length ? (
                  <div className="flex max-w-56 flex-wrap gap-1">
                    {row.tags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="outline"
                        className="font-normal"
                      >
                        {tag}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="hidden pr-4 text-muted-foreground tabular-nums lg:table-cell">
                {row.joinedAt}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ActionDialog
        open={tagOpen}
        onOpenChange={setTagOpen}
        title={t("m03StudentsTagTitle", { count: selected.length })}
        description={t("m03StudentsTagHint")}
        submitLabel={t("m03StudentsApplyTags")}
        reason={false}
        successText={t("m03StudentsTagged")}
        onSubmit={async (form) => {
          const labels = String(form.get("labels") ?? "")
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean);
          const result = await apiRequest("/api/m03/students/bulk", {
            body: { action: "TAG", studentIds: selected, labels },
          });
          if (result.ok) {
            setSelected([]);
            router.refresh();
          }
          return result;
        }}
      >
        <Field>
          <FieldLabel htmlFor="student-tags">{t("m03StudentsTags")}</FieldLabel>
          <Input
            id="student-tags"
            name="labels"
            required
            placeholder={t("m03StudentsTagPlaceholder")}
          />
          <FieldDescription>{t("m03StudentsTagFieldHint")}</FieldDescription>
        </Field>
      </ActionDialog>
    </>
  );
}

/** Lớp đang học dạng chip bấm được; lớp tạm nghỉ kèm nhãn trạng thái. */
function ClassChips({ row }: { row: StudentRow }) {
  const t = useTranslations();
  if (!row.classes.length)
    return (
      <span className="text-sm text-muted-foreground">
        {row.pastClasses
          ? t("m03StudentsOnlyPast", { count: row.pastClasses })
          : t("m03StudentsNoClass")}
      </span>
    );
  return (
    <ul className="flex flex-wrap gap-1.5">
      {row.classes.map((item) => (
        <li key={item.id} className="flex min-w-0 items-center gap-1.5">
          <Link
            href={`/giaovien/lop-hoc/${item.id}`}
            className="max-w-52 truncate rounded-md border bg-background px-2 py-0.5 text-xs font-medium hover:border-primary/50 hover:text-primary"
            title={item.label}
          >
            {item.label}
          </Link>
          {item.status !== "ACTIVE" ? (
            <AdmissionBadge kind="Membership" status={item.status} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}
