"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { formatBytes, formatDate } from "@/lib/format";
import { folderOptions } from "./folder-tree";
import { FormatTile, useGroupLabel } from "./library-parts";
import type { FolderView, LibraryGroup } from "./types";

export type TrashRowView = {
  id: string;
  code: string;
  name: string;
  kind: "FILE" | "LINK";
  group: LibraryGroup | null;
  trashedAt: string;
  daysLeft: number;
  bytes: number;
  versionCount: number;
};

/**
 * Thùng rác (STORAGE-028–030): khôi phục về thư mục cũ, hoặc chọn thư mục khi
 * thư mục cũ không còn; xóa vĩnh viễn nói rõ hậu quả và dung lượng giải phóng.
 */
export function TrashList({
  rows,
  folders,
  timeZone,
  readOnly,
}: {
  rows: TrashRowView[];
  folders: FolderView[];
  timeZone: string;
  readOnly: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const errorText = useErrorText();
  const groupLabel = useGroupLabel();
  const [purging, setPurging] = useState<TrashRowView | null>(null);
  const [restoreTo, setRestoreTo] = useState<TrashRowView | null>(null);

  async function restore(row: TrashRowView, folderId?: string) {
    const result = await apiRequest(`/api/m04/documents/${row.id}/restore`, {
      body: folderId ? { folderId } : {},
    });
    if (result.ok) {
      if (!folderId)
        toast.success(t("m04LibraryRestoreDone", { name: row.name }));
      setRestoreTo(null);
      router.refresh();
      return result;
    }
    if (result.code === "FOLDER_NOT_FOUND" && !folderId) {
      setRestoreTo(row);
      return result;
    }
    if (!folderId) toast.error(errorText(result.code));
    return result;
  }

  return (
    <>
      <ul className="divide-y">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center gap-3 px-4 py-3"
          >
            <FormatTile
              group={row.group ?? (row.kind === "LINK" ? "LINK" : null)}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{row.name}</p>
              <p className="text-xs text-muted-foreground">
                {[
                  groupLabel(
                    row.group ?? (row.kind === "LINK" ? "LINK" : null),
                  ),
                  row.kind === "FILE" ? formatBytes(row.bytes, locale) : null,
                  t("m04LibraryTrashedOn", {
                    date: formatDate(row.trashedAt, locale, timeZone),
                  }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p
                className={
                  row.daysLeft <= 3
                    ? "text-xs font-medium text-destructive"
                    : "text-xs text-muted-foreground"
                }
              >
                {t("m04LibraryDaysLeft", { days: row.daysLeft })}
              </p>
            </div>
            {!readOnly ? (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="min-h-10"
                  onClick={() => void restore(row)}
                >
                  <RotateCcw aria-hidden />
                  {t("m04LibraryRestore")}
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-10 text-destructive"
                  onClick={() => setPurging(row)}
                >
                  <Trash2 aria-hidden />
                  {t("m04LibraryPurge")}
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {purging ? (
        <ActionDialog
          open
          onOpenChange={(open) => (open ? undefined : setPurging(null))}
          title={t("m04LibraryPurgeTitle", { name: purging.name })}
          description={t("m04LibraryPurgeHint", {
            versions: purging.versionCount,
            size: formatBytes(purging.bytes, locale),
          })}
          submitLabel={t("m04LibraryPurgeSubmit")}
          successText={t("m04LibraryPurgeDone", {
            name: purging.name,
          })}
          destructive
          reason={false}
          onSubmit={async () => {
            return apiRequest(`/api/m04/documents/${purging.id}/purge`, {
              body: {},
            });
          }}
        />
      ) : null}
      {restoreTo ? (
        <ActionDialog
          open
          onOpenChange={(open) => (open ? undefined : setRestoreTo(null))}
          title={t("m04LibraryRestoreChooseTitle")}
          description={t("m04LibraryRestoreChooseHint")}
          submitLabel={t("m04LibraryRestore")}
          successText={t("m04LibraryRestoreDone", { name: restoreTo.name })}
          reason={false}
          onSubmit={(form) =>
            restore(restoreTo, String(form.get("folderId") ?? ""))
          }
        >
          <Field>
            <FieldLabel htmlFor="restore-folder">
              {t("m04LibraryTargetFolder")}
            </FieldLabel>
            <NativeSelect id="restore-folder" name="folderId">
              {folderOptions(folders, t("m04LibraryAll")).map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </ActionDialog>
      ) : null}
    </>
  );
}
