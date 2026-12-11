"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRightLeft,
  CalendarDays,
  Download,
  Eye,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Plus,
  Undo2,
} from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Skeleton } from "@qllh/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { cn } from "@qllh/ui/lib/utils";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotNotice } from "@/features/mascot";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { formatDate } from "@/lib/format";
import { DocumentPicker, type PickedVersion } from "./document-picker";
import {
  EditShareDialog,
  RevokeDialog,
  SwitchDialog,
  type ShareEditable,
} from "./document-shares";
import {
  FormatTile,
  LIBRARY_BASE,
  ShareStateBadge,
  documentHref,
  useVersionLine,
  useVersionPreview,
} from "./library-parts";
import { ShareDialog } from "./share-dialog";
import type { ShareState, VersionView } from "./types";

export type ClassDocumentsTabProps = {
  classId: string;
  /** Lớp không còn mở: chỉ xem, không thêm/sửa chia sẻ. */
  readOnly: boolean;
};

type ClassShare = {
  id: string;
  documentId: string;
  documentCode: string;
  documentName: string;
  kind: "FILE" | "LINK";
  title: string | null;
  description: string | null;
  allowDownload: boolean;
  startsAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  state: ShareState;
  version: VersionView;
  currentNumber: number | null;
  currentVersionId: string | null;
  outdated: boolean;
  lessons: Array<{
    id: string;
    lessonId: string;
    lessonCode: string;
    lessonTitle: string | null;
    lessonStartsAt: string;
  }>;
  rowVersion: number;
};

/**
 * Tab Tài liệu của lớp (thiết kế 12.3): bảng chia cột — tài liệu, buổi dùng,
 * phiên bản, quyền học viên, ngày chia sẻ, trạng thái (màn hẹp gộp vào cột
 * tài liệu); "Thêm từ kho" mở hộp chọn rồi hộp chia sẻ với lớp
 * chọn sẵn. Bản cũ hơn bản hiện tại có nhắc "Đổi sang phiên bản mới".
 */
export function ClassDocumentsTab({
  classId,
  readOnly,
}: ClassDocumentsTabProps) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const versionLine = useVersionLine();
  const preview = useVersionPreview();
  const [showPast, setShowPast] = useState(false);
  const list = useApiQuery<{ items: ClassShare[] }>(
    `/api/m04/classes/${encodeURIComponent(classId)}/shares${showPast ? "?includeRevoked=true" : ""}`,
    { keepPrevious: true },
  );
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<PickedVersion[] | null>(null);
  const [dialog, setDialog] = useState<
    | { kind: "edit" | "revoke"; share: ShareEditable }
    | { kind: "switch"; share: ShareEditable; versionId: string }
    | null
  >(null);
  const refresh = () => void list.refetch();
  const rows = list.data?.items ?? null;

  const editable = (row: ClassShare): ShareEditable => ({
    id: row.id,
    title: row.title,
    description: row.description,
    allowDownload: row.allowDownload,
    expiresAt: row.expiresAt,
    version: row.rowVersion,
    label: row.title || row.documentName,
  });

  return (
    <DataPanel
      title={t("m04LibraryClassTitle")}
      description={t("m04LibraryClassHint")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href={LIBRARY_BASE}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted"
          >
            <FolderOpen aria-hidden className="size-4" />
            {t("m04LibraryOpenLibrary")}
          </Link>
          {!readOnly ? (
            <Button className="min-h-10" onClick={() => setPicking(true)}>
              <Plus aria-hidden />
              {t("m04LibraryAddFromLibrary")}
            </Button>
          ) : null}
        </div>
      }
    >
      {readOnly ? (
        <p className="border-b bg-muted/40 px-4 py-2 text-sm text-muted-foreground">
          {t("m04LibraryClassReadOnly")}
        </p>
      ) : null}
      {!rows && list.error ? (
        <div className="p-4">
          <MascotNotice
            variant="error"
            density="compact"
            title={errorText(list.error.code)}
            action={
              <Button variant="outline" className="min-h-11" onClick={refresh}>
                {t("retry")}
              </Button>
            }
          />
        </div>
      ) : !rows ? (
        <div className="grid gap-2 p-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : rows.length ? (
        <Table aria-busy={list.isFetching}>
          <TableHeader>
            <TableRow className="bg-muted/30 hover:bg-muted/30">
              <TableHead className="pl-4">
                {t("m04LibraryClassColDocument")}
              </TableHead>
              <TableHead className="hidden md:table-cell">
                {t("m04StudentDocsColumnLesson")}
              </TableHead>
              <TableHead className="hidden lg:table-cell">
                {t("m04LibraryClassColVersion")}
              </TableHead>
              <TableHead className="hidden lg:table-cell">
                {t("m04LibraryClassColAccess")}
              </TableHead>
              <TableHead className="hidden xl:table-cell">
                {t("m04StudentDocsColumnShared")}
              </TableHead>
              <TableHead className="hidden md:table-cell">
                {t("m04LibraryClassColStatus")}
              </TableHead>
              <TableHead className="w-12 pr-4">
                <span className="sr-only">{t("m04LibraryColumnActions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const name = row.title || row.documentName;
              const canSwitch =
                row.outdated &&
                !!row.currentNumber &&
                !!row.currentVersionId &&
                !readOnly;
              const lessons = row.lessons.length ? (
                <span className="flex flex-wrap gap-1.5">
                  {row.lessons.map((lesson) => (
                    <span
                      key={lesson.id}
                      title={formatDate(lesson.lessonStartsAt, locale)}
                      className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs"
                    >
                      <CalendarDays aria-hidden className="size-3 shrink-0" />
                      <span className="truncate">
                        {lesson.lessonTitle || lesson.lessonCode}
                      </span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        · {formatDate(lesson.lessonStartsAt, locale)}
                      </span>
                    </span>
                  ))}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {t("m04LibraryClassWholeClass")}
                </span>
              );
              return (
                <TableRow
                  key={row.id}
                  className={cn(
                    "align-top",
                    (row.state === "REVOKED" || row.state === "EXPIRED") &&
                      "opacity-60",
                  )}
                >
                  {/* Màn hẹp: các cột phụ gộp vào ô này. */}
                  <TableCell className="max-w-0 py-3 pl-4 whitespace-normal md:max-w-none">
                    <div className="flex min-w-0 items-start gap-3">
                      <FormatTile group={row.version.group} />
                      <div className="min-w-0 flex-1 space-y-1">
                        <Link
                          href={documentHref(row.documentId)}
                          className="line-clamp-2 font-medium break-words hover:text-primary hover:underline"
                        >
                          {name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {versionLine(row.version, { number: false })}
                          <span className="lg:hidden">
                            {" · "}
                            {t("m04LibraryVersionNumber", {
                              number: row.version.number,
                            })}
                            {" · "}
                            {row.allowDownload
                              ? t("m04LibraryShareCanDownload")
                              : t("m04LibraryShareViewOnly")}
                          </span>
                        </p>
                        <div className="space-y-1.5 md:hidden">
                          <ShareStateBadge state={row.state} />
                          {lessons}
                        </div>
                        {canSwitch ? (
                          <button
                            type="button"
                            onClick={() =>
                              setDialog({
                                kind: "switch",
                                share: editable(row),
                                versionId: row.currentVersionId!,
                              })
                            }
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-amber-50 px-2 text-xs font-medium text-amber-900 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-ring dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70"
                          >
                            <ArrowRightLeft aria-hidden className="size-3.5" />
                            {t("m04LibraryClassSwitchTo", {
                              number: row.currentNumber!,
                            })}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden max-w-64 py-3 whitespace-normal md:table-cell">
                    {lessons}
                  </TableCell>
                  <TableCell className="hidden py-3 lg:table-cell">
                    <span className="tabular-nums">
                      {t("m04LibraryVersionNumber", {
                        number: row.version.number,
                      })}
                    </span>
                    {row.outdated && row.currentNumber ? (
                      <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">
                        {t("m04LibraryClassNewer", {
                          number: row.currentNumber,
                        })}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden py-3 lg:table-cell">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      {row.allowDownload ? (
                        <Download aria-hidden className="size-3.5" />
                      ) : (
                        <Eye aria-hidden className="size-3.5" />
                      )}
                      {row.allowDownload
                        ? t("m04LibraryShareCanDownload")
                        : t("m04LibraryShareViewOnly")}
                    </span>
                  </TableCell>
                  <TableCell className="hidden py-3 text-muted-foreground tabular-nums xl:table-cell">
                    {formatDate(row.startsAt, locale)}
                  </TableCell>
                  <TableCell className="hidden py-3 md:table-cell">
                    <ShareStateBadge state={row.state} />
                  </TableCell>
                  <TableCell className="py-2 pr-4 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={t("m04LibraryDocumentActions", { name })}
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-10"
                          />
                        }
                      >
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuItem
                          onClick={() => preview.open(name, row.version)}
                        >
                          <Eye />
                          {t("m04LibraryPreview")}
                        </DropdownMenuItem>
                        {!readOnly &&
                        row.state !== "REVOKED" &&
                        row.state !== "EXPIRED" ? (
                          <>
                            <DropdownMenuItem
                              onClick={() =>
                                setDialog({
                                  kind: "edit",
                                  share: editable(row),
                                })
                              }
                            >
                              <Pencil />
                              {t("m04LibraryShareEdit")}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() =>
                                setDialog({
                                  kind: "revoke",
                                  share: editable(row),
                                })
                              }
                            >
                              <Undo2 />
                              {t("m04LibraryShareRevoke")}
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <div className="p-4">
          <MascotNotice
            variant="empty"
            density="compact"
            title={t("m04LibraryClassEmpty")}
            description={readOnly ? undefined : t("m04LibraryClassEmptyHint")}
            action={
              readOnly ? undefined : (
                <Button className="min-h-11" onClick={() => setPicking(true)}>
                  <Plus aria-hidden />
                  {t("m04LibraryAddFromLibrary")}
                </Button>
              )
            }
          />
        </div>
      )}
      <div className="border-t px-4 py-2">
        <label className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={showPast}
            onChange={(event) => setShowPast(event.target.checked)}
          />
          {t("m04LibraryClassShowPast")}
        </label>
      </div>
      <DocumentPicker
        open={picking}
        onOpenChange={setPicking}
        multiple
        onPick={(versions) => setPicked(versions)}
      />
      {picked ? (
        <ShareDialog
          open
          onOpenChange={(open) => (open ? undefined : setPicked(null))}
          classId={classId}
          source={{
            kind: "documents",
            items: picked.map((item) => ({
              id: item.documentId,
              name: item.name,
              versionId: item.versionId,
            })),
          }}
          onDone={refresh}
        />
      ) : null}
      {dialog?.kind === "edit" ? (
        <EditShareDialog
          share={dialog.share}
          onClose={() => (setDialog(null), refresh())}
        />
      ) : null}
      {dialog?.kind === "revoke" ? (
        <RevokeDialog
          share={dialog.share}
          onClose={() => (setDialog(null), refresh())}
        />
      ) : null}
      {dialog?.kind === "switch" ? (
        <SwitchDialog
          share={dialog.share}
          versionId={dialog.versionId}
          onClose={() => (setDialog(null), refresh())}
        />
      ) : null}
      {preview.dialog}
    </DataPanel>
  );
}
