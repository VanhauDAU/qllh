"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRightLeft,
  CalendarDays,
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
 * Tab Tài liệu của lớp (thiết kế 12.3): tài liệu đang chia sẻ cho lớp, phiên
 * bản nào, buổi nào dùng; "Thêm từ kho" mở hộp chọn rồi hộp chia sẻ với lớp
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
        <ul className="divide-y" aria-busy={list.isFetching}>
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-start gap-3 px-4 py-3"
            >
              <FormatTile group={row.version.group} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <Link
                    href={documentHref(row.documentId)}
                    className="truncate font-medium hover:underline"
                  >
                    {row.title || row.documentName}
                  </Link>
                  <ShareStateBadge state={row.state} />
                </p>
                <p className="text-xs text-muted-foreground">
                  {[
                    versionLine(row.version),
                    row.allowDownload
                      ? t("m04LibraryShareCanDownload")
                      : t("m04LibraryShareViewOnly"),
                    t("m04LibraryStudentSharedOn", {
                      date: formatDate(row.startsAt, locale),
                    }),
                  ].join(" · ")}
                </p>
                {row.lessons.length ? (
                  <p className="mt-1.5 flex flex-wrap gap-1.5">
                    {row.lessons.map((lesson) => (
                      <span
                        key={lesson.id}
                        className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs"
                      >
                        <CalendarDays aria-hidden className="size-3" />
                        {lesson.lessonTitle || lesson.lessonCode} ·{" "}
                        {formatDate(lesson.lessonStartsAt, locale)}
                      </span>
                    ))}
                  </p>
                ) : null}
                {row.outdated &&
                row.currentNumber &&
                row.currentVersionId &&
                !readOnly ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <span className="flex-1">
                      {t("m04LibraryShareOutdated", {
                        number: row.currentNumber,
                      })}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-9 bg-background"
                      onClick={() =>
                        setDialog({
                          kind: "switch",
                          share: editable(row),
                          versionId: row.currentVersionId!,
                        })
                      }
                    >
                      <ArrowRightLeft aria-hidden />
                      {t("m04LibraryShareSwitch")}
                    </Button>
                  </div>
                ) : null}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t("m04LibraryDocumentActions", {
                    name: row.title || row.documentName,
                  })}
                  render={
                    <Button variant="ghost" size="icon" className="size-10" />
                  }
                >
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    onClick={() =>
                      preview.open(row.title || row.documentName, row.version)
                    }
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
                          setDialog({ kind: "edit", share: editable(row) })
                        }
                      >
                        <Pencil />
                        {t("m04LibraryShareEdit")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() =>
                          setDialog({ kind: "revoke", share: editable(row) })
                        }
                      >
                        <Undo2 />
                        {t("m04LibraryShareRevoke")}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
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
